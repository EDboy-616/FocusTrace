// v0.7 首次启动准备：把旧版扁平数据迁移到安装布局，校验并切换旧的 TimeTrace-live 登录任务。
// 只在没有 config/setup.json 时由外层 Rust 入口（或安装测试）调用。
const { execFileSync } = require('node:child_process');
const { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } = require('node:fs');
const { dirname, isAbsolute, join, resolve } = require('node:path');
const { migrateProfile } = require('./migrate.cjs');

const TASK_NAME = 'TimeTrace-live';
const ENTRY = 'src\\aw-importer\\live.mjs';
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const LOGIN_NAME = 'FocusTrace';

function defaultExec(file, args) {
  return execFileSync(file, args, { windowsHide: true, encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'] });
}

function decode(text) {
  return String(text || '')
    .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'").replaceAll('&amp;', '&');
}
function unquote(text) {
  return String(text || '').trim().replace(/^"+|"+$/g, '');
}
function value(block, tag) {
  return decode(blocks(block, tag)[0]).trim();
}
function blocks(xml, tag) {
  return [...String(xml || '').matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'gi'))]
    .map(match => match[1]);
}
function settingsEnabled(xml) {
  const settings = blocks(xml, 'Settings')[0] || '';
  const scrubbed = settings
    .replace(/<IdleSettings>[\s\S]*?<\/IdleSettings>/gi, '')
    .replace(/<NetworkSettings>[\s\S]*?<\/NetworkSettings>/gi, '')
    .replace(/<MaintenanceSettings>[\s\S]*?<\/MaintenanceSettings>/gi, '');
  return !/^(false|0)$/i.test(value(scrubbed, 'Enabled'));
}

// 与旧网页入口 scripts/timetrace-task.ps1 的归属检查保持一致：单动作、当前用户、交互登录、
// 最低权限、单个启用的登录触发器、动作是 node.exe 且目标为项目的 src\aw-importer\live.mjs。
function validateLegacyTask(xml, identity) {
  const owners = [identity.name, identity.sid, identity.user].filter(Boolean).map(v => v.toLowerCase());
  const plans = blocks(xml, 'Principals');
  if (plans.length !== 1) return { valid: false, reason: '缺少执行账户信息' };
  const principals = blocks(plans[0], 'Principal');
  if (principals.length !== 1) return { valid: false, reason: '执行账户数量异常' };
  const account = value(principals[0], 'UserId').toLowerCase();
  if (!account || !owners.includes(account)) return { valid: false, reason: '属于其他用户' };
  if (value(principals[0], 'LogonType') !== 'InteractiveToken') return { valid: false, reason: '登录方式不是交互登录' };
  // schtasks 导出的默认最低权限会省略 RunLevel，缺省按 LeastPrivilege 处理。
  const runLevel = value(principals[0], 'RunLevel');
  if (runLevel && runLevel !== 'LeastPrivilege') return { valid: false, reason: '权限级别不一致' };

  const triggerBlocks = blocks(xml, 'Triggers');
  if (triggerBlocks.length !== 1) return { valid: false, reason: '缺少触发器' };
  const triggers = triggerBlocks[0];
  const kinds = [...triggers.matchAll(/<(\w+Trigger)(?:\s[^>]*)?>/gi)].map(m => m[1]);
  if (kinds.length !== 1 || kinds[0].toLowerCase() !== 'logontrigger') return { valid: false, reason: '不是单一的登录触发器' };
  const trigger = blocks(triggers, 'LogonTrigger')[0] || '';
  const triggerUser = value(trigger, 'UserId');
  if (triggerUser && !owners.includes(triggerUser.toLowerCase())) return { valid: false, reason: '触发器属于其他用户' };
  if (/^(false|0)$/i.test(value(trigger, 'Enabled')))
    return { valid: false, reason: '登录触发器未启用', enabled: false };

  const actionBlocks = blocks(xml, 'Actions');
  if (actionBlocks.length !== 1) return { valid: false, reason: '缺少操作' };
  const execs = blocks(actionBlocks[0], 'Exec');
  if (execs.length !== 1 || !/^\s*<Exec(?:\s[^>]*)?>[\s\S]*<\/Exec>\s*$/i.test(actionBlocks[0]))
    return { valid: false, reason: '动作数量异常' };
  const command = unquote(value(execs[0], 'Command')).replaceAll('/', '\\');
  if (command.toLowerCase().split('\\').pop() !== 'node.exe') return { valid: false, reason: '不是由 Node 启动的旧网页入口' };
  const args = unquote(value(execs[0], 'Arguments')).replaceAll('/', '\\');
  const workdir = value(execs[0], 'WorkingDirectory').trim();
  const relative = args.toLowerCase() === ENTRY;
  if (relative) {
    if (!/^[a-z]:\\/i.test(workdir)) return { valid: false, reason: '工作目录无效' };
  } else if (!/^[a-z]:\\.*\\src\\aw-importer\\live\.mjs$/i.test(args)) {
    return { valid: false, reason: '目标不是旧网页入口' };
  }
  const enabled = settingsEnabled(xml);
  return { valid: true, enabled, details: { command, arguments: args, workingDirectory: workdir } };
}

function readLoginItem(exec) {
  let out;
  // 只有成功列出 Run 且未找到同名项，才能确定可以新增。
  try { out = exec('reg.exe', ['query', RUN_KEY]); }
  catch { return undefined; }
  if (!/^\s*FocusTrace\s+REG_/im.test(out)) return null;
  return /^\s*FocusTrace\s+REG_SZ[ \t]+(.+?)\s*$/im.exec(out)?.[1];
}

function writeRecord(path, record) {
  writeFileSync(path + '.tmp', JSON.stringify(record, null, 2));
  renameSync(path + '.tmp', path);
}

async function takeoverLegacyTask({
  profile, installExe, exec = defaultExec, env = process.env, platform = process.platform,
}) {
  if (platform !== 'win32') return { found: false, switched: false };
  let xml;
  try { xml = exec('schtasks.exe', ['/Query', '/TN', TASK_NAME, '/XML']); }
  catch { return { found: false, switched: false }; }
  let identity = { name: env.USERNAME || '', sid: '', user: env.USERNAME || '' };
  if (env.USERDOMAIN && env.USERNAME) identity.name = `${env.USERDOMAIN}\\${env.USERNAME}`;
  try {
    const out = exec('whoami.exe', ['/user', '/fo', 'csv', '/nh']);
    const match = /"(?:[^"]*)","([^"]+)"/.exec(out || '');
    if (match) identity.sid = match[1];
  } catch {}
  const checked = validateLegacyTask(xml, identity);
  const result = { found: true, valid: checked.valid, switched: false };
  if (checked.valid) result.enabled = checked.enabled;
  else result.reason = checked.reason;
  const record = { version: 1, task: TASK_NAME, at: new Date().toISOString(), enabledBefore: result.enabled };
  function save(extra = {}) {
    const { enabled, ...status } = result;
    writeRecord(join(profile, 'config', 'legacy-task.json'), { ...record, ...status, ...extra });
    return result;
  }
  if (!result.enabled) return save();

  const path = resolve(installExe);
  const expected = '"' + path + '" --tray';
  function matches(raw) {
    const parsed = /^(?:"([^"]+)"|([^\s"]+))\s+--tray$/.exec(raw);
    return !!parsed && resolve(parsed[1] || parsed[2]).toLowerCase() === path.toLowerCase();
  }
  const existing = readLoginItem(exec);
  if (existing !== null && !matches(existing)) {
    result.conflict = 'login-item';
    return save({ existing });
  }
  record.originalXml = xml;
  save({ pending: true });
  let created = false;
  try {
    exec('schtasks.exe', ['/Change', '/TN', TASK_NAME, '/DISABLE']);
    const after = exec('schtasks.exe', ['/Query', '/TN', TASK_NAME, '/XML']);
    if (settingsEnabled(after)) throw Error('旧登录任务未能停用');
    if (existing === null) {
      exec('reg.exe', ['add', RUN_KEY, '/v', LOGIN_NAME, '/t', 'REG_SZ', '/d', expected]);
      created = true;
    }
    if (!matches(readLoginItem(exec))) throw Error('新版登录启动项路径不一致');
    result.switched = true;
    return save({ disabledAt: new Date().toISOString(), loginItem: { name: LOGIN_NAME, path, args: ['--tray'] } });
  } catch (error) {
    try { exec('schtasks.exe', ['/Change', '/TN', TASK_NAME, '/ENABLE']); } catch {}
    // 已存在的同名项和切换期间由其他程序写入的值都不能删除。
    if (created && readLoginItem(exec) === expected) {
      try { exec('reg.exe', ['delete', RUN_KEY, '/v', LOGIN_NAME, '/f']); } catch {}
    }
    result.switched = false;
    result.error = error.message;
    return save();
  }
}

async function setup({ profile, legacy, installExe, timeZone, deps = {} }) {
  if (typeof profile !== 'string' || typeof legacy !== 'string' || !isAbsolute(profile) || !isAbsolute(legacy))
    throw Error('首次启动准备需要绝对路径');
  const target = resolve(profile);
  const source = resolve(legacy);
  if (target.toLowerCase() === source.toLowerCase()) throw Error('新数据目录不能与旧数据目录相同');
  const exe = resolve(installExe || join(dirname(process.execPath), '..', 'FocusTrace.exe'));
  // v0.7–0.8 installed profiles already contain the full layout, including backups.
  // Rename on the same volume after the old resident has stopped. Never merge two profiles.
  const old = join(dirname(target),'TimeTrace');
  if (target === join(dirname(target),'FocusTrace') && !existsSync(target) &&
      ['config/setup.json','config/access.json','config/tray.json','data/events.db'].some(name=>existsSync(join(old,name)))) {
    if (!lstatSync(old).isDirectory()) throw Error('旧档案位置不是本机目录');
    renameSync(old,target);
  }
  const marker = join(target, 'config', 'setup.json');
  if (existsSync(marker)) {
    const record = JSON.parse(readFileSync(marker, 'utf8'));
    if (record.installExe !== exe) {
      record.installExe = exe;
      writeRecord(marker,record);
    }
    return record;
  }
  let migration = null;
  if (existsSync(join(source, 'data', 'events.db')) && !existsSync(join(target, 'data', 'events.db')))
    migration = await migrateProfile({ source, target, ...(timeZone ? { timeZone } : {}) });
  for (const name of ['config', 'data', 'backups', 'logs', 'cache', 'updates'])
    mkdirSync(join(target, name), { recursive: true });
  const legacyTask = await takeoverLegacyTask({ profile: target, installExe: exe, ...deps });
  const record = {
    version: 1,
    at: new Date().toISOString(),
    installExe: exe,
    migrated: !!migration,
    migration: migration ? {
      events: migration.events, sampling: migration.sampling,
      daysCompared: migration.daysCompared, preferences: migration.preferences,
    } : null,
    legacyTask,
    loginItem: legacyTask.switched ? 'enabled' : legacyTask.found && legacyTask.valid && legacyTask.enabled ? 'unchanged' : 'off',
  };
  writeRecord(marker, record);
  return record;
}

module.exports = { setup, validateLegacyTask, takeoverLegacyTask, settingsEnabled, TASK_NAME, LOGIN_NAME };

if (require.main === module) {
  const arg = name => {
    const index = process.argv.indexOf(name);
    return index > 0 ? process.argv[index + 1] : undefined;
  };
  setup({
    profile: arg('--profile'),
    legacy: arg('--legacy'),
    installExe: arg('--install-exe'),
    timeZone: arg('--time-zone') || undefined,
  }).then(() => { process.exitCode = 0; }).catch(error => {
    console.error(error && error.message ? error.message : String(error));
    process.exitCode = 1;
  });
}
