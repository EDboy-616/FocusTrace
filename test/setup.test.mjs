import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { setup, validateLegacyTask, takeoverLegacyTask, settingsEnabled } = require('../desktop/workers/setup.cjs');

const identity = { name: 'REDMIBOOK-WORK\\WORK', sid: 'S-1-5-21-100-500', user: 'WORK' };

function taskXml({
  userId = 'REDMIBOOK-WORK\\WORK', command = '"C:\\Program Files\\nodejs\\node.exe"',
  args = 'src\\aw-importer\\live.mjs', workdir = 'D:\\AI\\GitHublocal\\TimeTrace',
  enabled = true, trigger = 'LogonTrigger', logonType = 'InteractiveToken', runLevel = 'LeastPrivilege',
  triggerEnabled = true,
} = {}) {
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <Principals><Principal id="Author"><UserId>${userId}</UserId><LogonType>${logonType}</LogonType>${runLevel ? `<RunLevel>${runLevel}</RunLevel>` : ''}</Principal></Principals>
  <Triggers><${trigger}>${triggerEnabled === null ? '' : `<Enabled>${triggerEnabled}</Enabled>`}<UserId>${userId}</UserId></${trigger}></Triggers>
  <Settings>
    <IdleSettings><StopOnIdleEnd>false</StopOnIdleEnd><RestartOnIdle>false</RestartOnIdle></IdleSettings>
    <Enabled>${enabled}</Enabled>
    <Hidden>false</Hidden>
  </Settings>
  <Actions Context="Author"><Exec><Command>${command}</Command><Arguments>${args}</Arguments><WorkingDirectory>${workdir}</WorkingDirectory></Exec></Actions>
</Task>`;
}

test('旧登录任务归属校验只接受当前用户的旧网页入口', () => {
  const good = validateLegacyTask(taskXml(), identity);
  assert.equal(good.valid, true);
  assert.equal(good.enabled, true);
  assert.equal(validateLegacyTask(taskXml({ args: '"D:\\App\\src/aw-importer/live.mjs"' }), identity).valid, true);
  assert.match(validateLegacyTask(taskXml({ userId: 'OTHER\\BOB' }), identity).reason, /其他用户/);
  assert.match(validateLegacyTask(taskXml({ args: 'other.mjs' }), identity).reason, /旧网页入口/);
  assert.match(validateLegacyTask(taskXml({ workdir: '' }), identity).reason, /工作目录/);
  assert.match(validateLegacyTask(taskXml({ command: '"C:\\Windows\\System32\\cmd.exe"' }), identity).reason, /Node/);
  assert.match(validateLegacyTask(taskXml({ trigger: 'TimeTrigger' }), identity).reason, /登录触发器/);
  assert.match(validateLegacyTask(taskXml({ logonType: 'Password' }), identity).reason, /交互登录/);
  assert.match(validateLegacyTask(taskXml({ runLevel: 'HighestAvailable' }), identity).reason, /权限/);
  const mixed = taskXml().replace('</Actions>', '<ComHandler><ClassId>extra</ClassId></ComHandler></Actions>');
  assert.match(validateLegacyTask(mixed, identity).reason, /动作数量/);
  assert.equal(validateLegacyTask(taskXml({ triggerEnabled: false }), identity).valid, false);
  // schtasks 导出的任务会省略默认值：最低权限的 RunLevel 和启用的触发器 Enabled 都可能不写。
  const exported = validateLegacyTask(taskXml({ runLevel: '', triggerEnabled: null }), identity);
  assert.equal(exported.valid, true);
  assert.equal(exported.enabled, true);
  assert.equal(settingsEnabled(taskXml({ enabled: false })), false);
  assert.equal(settingsEnabled(taskXml({ enabled: true })), true);
  assert.equal(validateLegacyTask(taskXml({ enabled: false }), identity).enabled, false);
});

function fakeMachine(xml) {
  const calls = [];
  const machine = { login: null, enabled: true, xml, calls };
  machine.exec = (file, args) => {
    calls.push([file, ...args].join(' '));
    if (file === 'schtasks.exe' && args[0] === '/Query') {
      if (!machine.xml) throw Error('找不到任务');
      return machine.xml;
    }
    if (file === 'schtasks.exe' && args[0] === '/Change') {
      machine.enabled = args.includes('/ENABLE');
      machine.xml = taskXml({ enabled: machine.enabled });
      return '';
    }
    if (file === 'reg.exe' && args[0] === 'query') {
      if (machine.login === null) return args[1] + '\r\n';
      return `HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\r\n    FocusTrace    REG_SZ    ${machine.login}\r\n`;
    }
    if (file === 'reg.exe' && args[0] === 'add') {
      machine.login = args[args.indexOf('/d') + 1];
      return '';
    }
    if (file === 'reg.exe' && args[0] === 'delete') {
      machine.login = null;
      return '';
    }
    if (file === 'whoami.exe') return '"redmibook-work\\work","S-1-5-21-100-500"\r\n';
    throw Error('unexpected ' + file + ' ' + args.join(' '));
  };
  return machine;
}

test('迁移后把已启用的旧登录任务切换为新版登录启动，并保存原状态用于回退', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-setup-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const profile = join(root, 'TimeTrace');
  mkdirSync(join(profile, 'config'), { recursive: true });
  const machine = fakeMachine(taskXml());
  const installExe = join(root, 'Apps', 'TimeTrace.exe');
  const result = await takeoverLegacyTask({
    profile, installExe, exec: machine.exec, env: { USERNAME: 'WORK', USERDOMAIN: 'REDMIBOOK-WORK' }, platform: 'win32',
  });
  assert.deepEqual(result, { found: true, valid: true, enabled: true, switched: true });
  assert.equal(machine.enabled, false);
  assert.equal(machine.login, `"${installExe}" --tray`);
  const record = JSON.parse(readFileSync(join(profile, 'config', 'legacy-task.json'), 'utf8'));
  assert.equal(record.switched, true);
  assert.match(record.originalXml, /<Enabled>true<\/Enabled>/);
  assert.deepEqual(record.loginItem, { name: 'FocusTrace', path: installExe, args: ['--tray'] });
});

test('同名登录项路径冲突时不覆盖也不停用旧任务；原任务已停用时保持关闭', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-setup-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const profile = join(root, 'TimeTrace');
  mkdirSync(join(profile, 'config'), { recursive: true });
  const installExe = join(root, 'Apps', 'TimeTrace.exe');
  const conflict = fakeMachine(taskXml());
  conflict.login = '"D:\\Other\\TimeTrace.exe" --tray';
  const blocked = await takeoverLegacyTask({
    profile, installExe, exec: conflict.exec, env: { USERNAME: 'WORK', USERDOMAIN: 'REDMIBOOK-WORK' }, platform: 'win32',
  });
  assert.equal(blocked.switched, false);
  assert.equal(blocked.conflict, 'login-item');
  assert.equal(conflict.enabled, true);
  assert.ok(!conflict.calls.some(c => c.includes('/Change')));

  const off = fakeMachine(taskXml({ enabled: false }));
  off.enabled = false;
  const kept = await takeoverLegacyTask({
    profile, installExe, exec: off.exec, env: { USERNAME: 'WORK', USERDOMAIN: 'REDMIBOOK-WORK' }, platform: 'win32',
  });
  assert.equal(kept.switched, false);
  assert.equal(kept.enabled, false);
  assert.equal(off.login, null);
  assert.equal(off.enabled, false);
});

test('旧任务无法停用或启动项回读不一致时回滚并保留旧入口', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-setup-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const profile = join(root, 'TimeTrace');
  mkdirSync(join(profile, 'config'), { recursive: true });
  const installExe = join(root, 'Apps', 'TimeTrace.exe');
  const machine = fakeMachine(taskXml());
  const broken = (file, args) => {
    if (file === 'reg.exe' && args[0] === 'add') return '';
    if (!machine.enabled && file === 'reg.exe' && args[0] === 'query') {
      return 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\r\n    FocusTrace    REG_SZ    "C:\\Wrong\\TimeTrace.exe" --tray\r\n';
    }
    return machine.exec(file, args);
  };
  const result = await takeoverLegacyTask({
    profile, installExe, exec: broken, env: { USERNAME: 'WORK', USERDOMAIN: 'REDMIBOOK-WORK' }, platform: 'win32',
  });
  assert.equal(result.switched, false);
  assert.ok(result.error);
  assert.equal(machine.enabled, true);
  assert.ok(!machine.calls.some(c => c.startsWith('reg.exe delete')));
  const record = JSON.parse(readFileSync(join(profile, 'config', 'legacy-task.json'), 'utf8'));
  assert.equal(record.switched, false);
  assert.ok(existsSync(join(profile, 'config', 'legacy-task.json')));
});

test('切换失败时保留已有登录项，无法核实原状态时不修改任务', async t => {
  const profile = mkdtempSync(join(tmpdir(), 'tt-setup-'));
  t.after(() => rmSync(profile, { recursive: true, force: true }));
  mkdirSync(join(profile, 'config'));
  const installExe = join(profile, 'TimeTrace.exe');
  const env = { USERNAME: 'WORK', USERDOMAIN: 'REDMIBOOK-WORK' };
  for (const unreadable of [false, true]) {
    const machine = fakeMachine(taskXml());
    machine.login = '"' + installExe + '" --tray';
    const exec = (file, args) => {
      if (unreadable && file === 'reg.exe') throw Error('拒绝访问');
      if (args.includes('/DISABLE')) throw Error('无法停用');
      return machine.exec(file, args);
    };
    const result = await takeoverLegacyTask({ profile, installExe, platform: 'win32', env, exec });
    assert.equal(result.switched, false);
    assert.equal(machine.login, '"' + installExe + '" --tray');
    assert.ok(!machine.calls.some(c => /^reg\.exe (add|delete)/.test(c)));
    if (unreadable) assert.equal(result.conflict, 'login-item');
    else assert.equal(result.error, '无法停用');
  }
});

test('升级完整迁移旧档案、修正入口并保留授权和备份，已有新档案时不覆盖', async t => {
  const root = mkdtempSync(join(tmpdir(),'ft-rename-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const old = join(root,'TimeTrace'), profile = join(root,'FocusTrace');
  const opts = { profile, legacy:join(root,'prototype'), installExe:join(root,'Programs','FocusTrace.exe'), deps:{platform:'test'} };
  mkdirSync(join(old,'config'),{recursive:true});
  mkdirSync(join(old,'backups'));
  writeFileSync(join(old,'config','setup.json'),JSON.stringify({version:1,installExe:'old'}));
  writeFileSync(join(old,'config','access.json'),'false');
  writeFileSync(join(old,'backups','existing'),'backup');
  assert.equal((await setup(opts)).installExe,opts.installExe);
  assert.equal(existsSync(old),false);
  assert.equal(readFileSync(join(profile,'backups','existing'),'utf8'),'backup');
  mkdirSync(join(old,'config'),{recursive:true});
  writeFileSync(join(old,'config','access.json'),'true');
  await setup(opts);
  assert.equal(readFileSync(join(profile,'config','access.json'),'utf8'),'false');
  assert.equal(readFileSync(join(old,'config','access.json'),'utf8'),'true');
});
