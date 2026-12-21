// Synthetic records, no system login changes, clipboard writes or real AW calls.
import assert from 'node:assert/strict';
import { _electron } from 'playwright';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, readdirSync } from 'node:fs';
import { previewUi } from './preview.mjs';

const id = randomUUID().replaceAll('-','');
const profile = join(process.env.LOCALAPPDATA,'TimeTrace-QA-'+id);
execFileSync(process.execPath,[fileURLToPath(new URL('native-fixture.mjs',import.meta.url)),id],{windowsHide:true});
const pipe = '\\\\.\\pipe\\TimeTrace-041-'+process.pid+'-'+Date.now();
const env = {...process.env,TIMETRACE_QA:id,TIMETRACE_QA_DATA:'1',TIMETRACE_QA_AW:'http://127.0.0.1:0',
  TIMETRACE_RESIDENT_PIPE:pipe,TIMETRACE_INITIAL:'1 '+Date.now()+' dismiss',TIMETRACE_BENCH:'0'};
const server = createServer();
server.listen(pipe);
await once(server,'listening');
const socket = once(server,'connection').then(([s])=>{s.on('error',()=>{});return s.resume();});
const errors=[];
let app;
try {
  app=await _electron.launch({executablePath:previewUi,args:['--tray'],env,cwd:tmpdir()});
  app.context().on('weberror',e=>{errors.push(e.error().message); console.error(e.error());});
  await app.evaluate(async ({app})=>{
    await app.whenReady();
    app.on('browser-window-created',(_,win)=>{
      win.setOpacity(0);
      win.setIgnoreMouseEvents(true);
      win.setSkipTaskbar(true);
      win.show=()=>win.showInactive();
      win.focus=()=>{};
    });
  });
  (await socket).write('2 '+Date.now()+' main\n');
  const p=await app.firstWindow({timeout:8000});
  p.setDefaultTimeout(4500);
  const click = s => p.click(s);
  const shot = async name => {
    if (process.env.TIMETRACE_SETTINGS_SHOTS==='1') {
      await p.waitForTimeout(250);
      await p.screenshot({path:join(tmpdir(),'tt-settings-'+name+'.png'),scale:'css'});
    }
  };
  await p.waitForSelector('#screen .big');
  await p.waitForSelector('#aboutTab',{state:'attached'});
  assert.equal(await p.evaluate(()=>sample),false);
  assert.ok(await p.isHidden('main footer'));
  await shot('bar');
  for(const i of [2,3,4,1]) {
    await p.keyboard.press('Control+'+i);
    await p.waitForFunction(n=>document.querySelectorAll('#pages button')[n-1].hasAttribute('aria-current'),i);
  }
  await p.keyboard.press('Control+Comma');
  await p.waitForSelector('#settings[open]');
  assert.equal(await p.locator('#displaySettings small:visible').count(),0);
  await shot('appearance');
  await p.waitForFunction(()=>document.querySelector('#settings').getBoundingClientRect().right<=innerWidth+1);
  assert.equal(await p.locator('#settings details').count(),0);
  assert.equal(await p.textContent('#settingsTitle'),'外观与显示');
  assert.ok(await p.isVisible('main'));
  assert.ok(await p.evaluate(()=>getComputedStyle(document.querySelector('#settings'),'::backdrop').backdropFilter.includes('blur')));
  await p.mouse.click(10,220);
  await p.waitForSelector('#settings[open]',{state:'detached'});
  assert.equal(await p.evaluate(()=>document.activeElement.id),'settingsButton');
  await click('#settingsButton');
  const skin = () => p.getAttribute('html','data-skin');
  let prior = await skin();
  for (let i=0; i<3; i++) {
    await click('#randomSkin');
    const selected = await skin();
    assert.notEqual(selected,prior);
    prior = selected;
    assert.equal('h' + await p.inputValue('#accentHue'),selected);
    assert.equal(await p.locator('#hueMarks i').count(),3);
  }
  const selected = await skin();
  await click('.schemeSettings [data-scheme=dark]');
  await p.waitForSelector('html[data-theme=dark]');
  assert.equal(await skin(),selected);
  await click('#backgroundTab');
  await p.waitForSelector('#retainTray:enabled');
  assert.ok(await p.isHidden('#desktopStartup'));
  await p.waitForSelector('#exitMode:enabled',{state:'attached'});
  for (const [index,mode] of [[3,'stop'],[2,'keep'],[4,'linked'],[1,'ask']]) {
    await click('#exitModeTrigger');
    await p.waitForSelector('#exitModeTriggerPanel:popover-open');
    await click('#exitModeTriggerPanel [role=option]:nth-child('+index+')');
    await p.waitForFunction(value=>document.querySelector('#exitMode').value===value,mode);
    assert.equal((await app.evaluate(({app})=>app.timeTraceQA.exitMode())),mode);
    assert.ok(await p.isHidden('#exitHint'));
    assert.equal(!!(await p.getAttribute('#exitModeTrigger','title')),['stop','linked'].includes(mode));
    if(mode==='linked') await shot('linked');
  }
  await p.focus('#backgroundTab');
  await p.waitForSelector('#powerSection');
  assert.ok(await p.isVisible('#background') && await p.isDisabled('#background'));
  assert.ok(await p.isVisible('#desktopBattery') && await p.isDisabled('#desktopBattery'));
  await shot('background');
  await p.keyboard.press('ArrowDown');
  await p.waitForSelector('#awOptions');
  await p.waitForSelector('#automatic:enabled');
  await shot('data');
  const saved = async selector => {
    await click(selector);
    await p.waitForSelector(selector+':enabled');
  };
  await saved('#automatic');
  await saved('[data-minutes="15"]');
  await click('#backgroundTab');
  await p.waitForSelector('#background:enabled');
  await saved('#background');
  await saved('#desktopBattery');
  await click('#runtimeTab');
  await p.waitForSelector('#automatic:enabled');
  assert.equal(await p.getAttribute('[data-minutes="15"]','aria-pressed'),'true');
  await click('#backgroundTab');
  await p.waitForSelector('#desktopBattery:enabled');
  assert.ok(await p.isChecked('#desktopBattery'));
  await click('#runtimeTab');
  await p.waitForSelector('#syncNow:enabled');
  await click('#syncNow');
  (await socket).write('sync '+Date.now()+' manual\njoin\n');
  await p.waitForFunction(()=>document.querySelector('#awState').textContent === '请检查本机连接，或重新启动 ActivityWatch。');
  assert.match(await p.getAttribute('#awStopHint','title'), /独立运行.*Quit ActivityWatch/);
  await saved('#automatic');
  assert.ok(await p.isVisible('#syncMinutes') && await p.isDisabled('#syncMinutes button:first-child'));
  const summary = () => app.evaluate(async ({app}) => (await app.timeTraceQA.summary()).summary);
  assert.equal((await summary()).offline, true);
  await click('#privacyTab');
  await p.waitForSelector('#createBackup:enabled');
  assert.ok(await p.isHidden('#storageHint'));
  assert.ok(await p.isVisible('#dbPath'));
  await click('#createBackup');
  await p.waitForFunction(()=>document.querySelector('#storageMessage').textContent.includes('通过校验'));
  const dir = join(profile,'backups');
  const files = readdirSync(dir);
  assert.equal(files.length,1);
  assert.ok(existsSync(join(dir,files[0],'events.db')));
  await shot('privacy');
  await p.waitForSelector('#backupList .backupItem');
  assert.equal(await p.locator('#backupList .backupItem').count(),1);
  assert.match(await p.textContent('#backupList .backupItem'),/手动备份/);
  assert.match(await p.textContent('#backupList .backupItem'),/创建时已校验/);
  await click('#backupList [data-backup-action="verify"]');
  await p.waitForFunction(()=>document.querySelector('#storageMessage').textContent.includes('备份校验通过'));
  await click('#backupList [data-backup-action="restore"]');
  await p.waitForSelector('#backupList .backupConfirm');
  assert.equal(await p.evaluate(()=>document.activeElement.dataset.backupAction),'cancel');
  await p.keyboard.press('Escape');
  assert.ok(await p.isVisible('#settings[open]'));
  await p.waitForSelector('#backupList .backupConfirm',{state:'detached'});
  assert.equal(await p.evaluate(()=>document.activeElement.dataset.backupAction),'restore');
  assert.equal((await p.evaluate(()=>timeTrace.desktop.preferences('restore','../x'))).error.code,'INVALID_ARGUMENT');
  assert.equal((await p.evaluate(()=>timeTrace.desktop.preferences('verify-backup','manual-x'))).error.code,'INVALID_ARGUMENT');
  await click('#backupList [data-backup-action="restore"]');
  await p.waitForSelector('#backupList .backupConfirm');
  await shot('backup-confirm');
  await click('#backupList [data-backup-action="confirm"]');
  await p.waitForFunction(()=>document.querySelector('#ft-notice')?.textContent.includes('已从备份恢复'),null,{timeout:20000});
  await p.waitForSelector('#screen .big');
  assert.equal((await summary()).offline, false, '恢复后应立即丢弃内存中已缓存的离线状态');
  await p.waitForSelector('#aboutTab',{state:'attached'});
  assert.equal(await p.evaluate(()=>sample),false);
  assert.equal(readdirSync(dir).length,2);
  assert.ok(existsSync(join(dir,readdirSync(dir).find(name=>name.startsWith('before-restore-'))||'', 'backup.json')));
  await p.keyboard.press('Control+Comma');
  await p.waitForSelector('#settings[open]');
  await click('#privacyTab');
  await p.waitForSelector('#backupList .backupItem');
  assert.equal(await p.locator('#backupList .backupItem').count(),2);
  assert.match(await p.textContent('#backupList'),/恢复前自动备份/);
  await click('#aboutTab');
  await p.waitForFunction(()=>document.querySelector('#diagnostics').textContent.includes('Windows'));
  assert.doesNotMatch(await p.textContent('#diagnostics'),/Fixture|\\|\.exe/);
  assert.equal((await p.evaluate(()=>timeTrace.desktop.preferences({path:'test'}))).error.code,'INVALID_ARGUMENT');
  await shot('about');
  await p.keyboard.press('Escape');
  await click('#sourceLabel');
  await p.waitForSelector('#runtimeSettings');
  await p.waitForSelector('#awOptions');
  await click('#sourceTrigger');
  await click('#sourceTriggerPanel [role=option]:last-child');
  await p.waitForFunction(()=>sample);
  await click('#privacyTab');
  assert.ok(await p.isDisabled('#createBackup'));
  assert.equal(await p.textContent('#dbPath'),'');
  assert.equal((await p.evaluate(()=>timeTrace.desktop.preferences('backup'))).error.code,'FORBIDDEN');
  assert.equal((await p.evaluate(()=>timeTrace.desktop.preferences('backups'))).error.code,'FORBIDDEN');
  assert.equal((await p.evaluate(()=>timeTrace.desktop.preferences('restore','manual-2020-01-01T00-00-00-000Z-aaaaaa'))).error.code,'FORBIDDEN');
  await click('#runtimeTab');
  await click('#sourceTrigger');
  await click('#sourceTriggerPanel [role=option]:first-child');
  await p.waitForSelector('#automatic:enabled');
  await click('#closeSettings');
  (await socket).write('3 '+Date.now()+' settings\n');
  await p.waitForSelector('#backgroundSettings');
  console.log('Settings actions passed');
  for (const size of [[640,480],[800,570],[1280,800]]) {
    await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setContentSize(...size),size);
    await p.waitForTimeout(250);
    const issues = await p.evaluate(async()=>{
      const issues=[];
      for (const view of 'abcd') {
        await workspace.changeTheme(view);
        for (const font of ['normal','xl']) {
          document.querySelector('input[name=font][value='+font+']').click();
          for (const tab of document.querySelectorAll('.settingsPages button')) {
            tab.click();
            const body=document.querySelector('.sheetBody:not([hidden])');
            const r=document.querySelector('#settings').getBoundingClientRect();
            if (tab.id==='backgroundTab') {
              const trigger = document.querySelector('#exitModeTrigger');
              trigger.scrollIntoView({block:'nearest'});
              trigger.click();
              const panel = document.querySelector('#exitModeTriggerPanel');
              const menu = panel.getBoundingClientRect(), field = trigger.getBoundingClientRect();
              if (!panel.matches(':popover-open') || menu.right>r.right+1 || menu.bottom>r.bottom+1 ||
                  menu.left<r.left-1 || menu.top<r.top-1 || menu.width<field.width-1 ||
                  panel.scrollWidth>panel.clientWidth+1)
                issues.push([view,font,'exitMode',menu.x,menu.y,menu.width,menu.height]);
              pickers.close();
            }
            if(r.top<55 || r.bottom>innerHeight+1 || body.scrollWidth>body.clientWidth+1 ||
               !body.clientHeight || document.querySelectorAll('.sheetBody:not([hidden])').length!==1)
              issues.push([view,font,body.id,r.top,r.bottom,body.clientWidth,body.scrollWidth]);
          }
        }
      }
      return issues;
    });
    console.log(size,issues);
    assert.deepEqual(issues,[]);
    if(size[0]===640) await shot('compact');
  }
  await click('#appearanceTab');
  await click('#resetWindow');
  await p.waitForFunction(()=>document.querySelector('#windowHint').textContent.startsWith('已'));
  assert.deepEqual(errors,[]);
  console.log('Window layout and 120 settings checks passed');
} finally {
  await app?.close();
  server.close();
}
