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
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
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
  await p.waitForSelector('[name=recordMode]:enabled');
  assert.equal(await p.locator('#desktopStartup,#exitMode,#retainTray').count(),0);
  assert.equal(await p.textContent('#closeSettings'),'返回');
  assert.ok(await p.isHidden('#caption'));
  await p.mouse.click((await p.evaluate(()=>innerWidth))-8,9);
  assert.ok(await p.isVisible('#settings[open]'));
  assert.equal(await p.locator('[name=recordMode]').count(),3);
  for (const mode of ['linked','login','background','linked']) {
    await click('[name=recordMode][value='+mode+']');
    await p.waitForSelector('html[data-recording='+mode+'] [name=recordMode]:enabled');
    assert.equal(await p.locator('[name=recordMode]:checked').count(),1);
    assert.equal(await p.isHidden('#powerSection'),mode==='background');
    if(mode==='linked') await shot('linked');
  }
  await click('#toggleRecording');
  await p.waitForFunction(()=>document.querySelector('#toggleRecording').textContent==='恢复记录');
  await click('#toggleRecording');
  await p.waitForFunction(()=>document.querySelector('#toggleRecording').textContent==='停止记录');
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
  assert.match(await p.getAttribute('#awStopHint','title'), /暂停同步不影响采集/);
  await saved('#automatic');
  assert.ok(await p.isVisible('#syncMinutes') && await p.isDisabled('#syncMinutes button:first-child'));
  const summary = () => app.evaluate(async ({app}) => (await app.timeTraceQA.summary()).summary);
  assert.equal((await summary()).offline, true);
  await click('#privacyTab');
  await p.waitForSelector('#createBackup:enabled');
  assert.ok(await p.isHidden('#storageHint'));
  assert.ok(await p.isHidden('#dbPath') && await p.isHidden('#backupsPath'));
  await click('#showPaths');
  assert.equal(await p.getAttribute('#showPaths','aria-expanded'),'true');
  assert.ok(await p.isVisible('#dbPath'));
  assert.equal(await p.textContent('#dbPath'),join(profile,'data','events.db'));
  assert.match(await p.textContent('#storageUsage'),/MB · \d+ 个缓存图标/);
  const dir = join(profile,'backups');
  assert.equal(await p.textContent('#backupsPath'),dir);
  await shot('paths');
  await p.keyboard.press('Space');
  assert.ok(await p.isHidden('#storagePaths'));
  await click('#openData');
  await p.waitForFunction(()=>document.querySelector('#storageMessage').textContent.includes('已打开数据目录'));
  await click('#openBackups');
  await p.waitForFunction(()=>document.querySelector('#storageMessage').textContent.includes('已打开备份目录'));
  await p.waitForSelector('#autoBackup:enabled');
  assert.ok(!await p.isChecked('#autoBackup'));
  assert.ok(await p.isHidden('#retention'));
  assert.ok(await p.isDisabled('#backupKeep [data-keep="3"][aria-pressed=true]'));
  await click('#autoBackup');
  await p.waitForSelector('#autoBackup:enabled:checked');
  assert.ok(await p.isVisible('#retention'));
  await shot('retention');
  for (const count of [2,1,3,2]) {
    await click('[data-keep="'+count+'"]');
    await p.waitForSelector('[data-keep="'+count+'"][aria-pressed=true]:enabled');
    assert.deepEqual(JSON.parse(readFileSync(join(profile,'backups.json'),'utf8')),
      {enabled:true,keep:count,lastAutoBackupAt:null});
  }
  await click('#autoBackup');
  await p.waitForSelector('#autoBackup:enabled:not(:checked)');
  assert.ok(await p.isHidden('#retention'));
  assert.ok(await p.isDisabled('[data-keep="2"]'));
  assert.equal((await p.evaluate(()=>timeTrace.desktop.preferences('backup-settings',{enabled:true,keep:4}))).error.code,'INVALID_ARGUMENT');
  assert.equal((await p.evaluate(()=>timeTrace.desktop.preferences('delete-backup','../x'))).error.code,'INVALID_ARGUMENT');
  await click('#createBackup');
  await p.waitForFunction(()=>document.querySelector('#storageMessage').textContent.includes('通过校验'));
  const files = readdirSync(dir);
  assert.equal(files.length,1);
  assert.ok(existsSync(join(dir,files[0],'events.db')));
  await shot('privacy');
  await p.waitForSelector('#backupList .backupItem');
  assert.equal(await p.locator('#backupList .backupItem').count(),1);
  assert.equal(await p.textContent('#backupList .backupKind'),'手动');
  assert.match(await p.textContent('#backupList .backupItem'),/创建时已校验/);
  await click('#backupList [data-backup-action="delete"]');
  const entry = await p.locator('#backupList .backupItem').elementHandle();
  assert.equal(await p.textContent('.backupConfirm [data-backup-action="confirm"]'),'确认删除');
  assert.equal(await p.evaluate(()=>document.activeElement.dataset.backupAction),'cancel');
  await click('.backupConfirm [data-backup-action="cancel"]');
  assert.equal(await p.evaluate(()=>document.activeElement.dataset.backupAction),'delete');
  assert.ok(await entry.evaluate(el=>el.isConnected));
  assert.ok(existsSync(join(dir,files[0],'events.db')));
  await click('#backupList [data-backup-action="verify"]');
  await p.waitForFunction(()=>document.querySelector('#storageMessage').textContent.includes('备份校验通过'));
  assert.ok(await entry.evaluate(el=>el.isConnected));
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
  assert.ok((await p.locator('#backupList .backupKind').allTextContents()).includes('恢复前'));
  assert.equal(await p.getAttribute('[data-keep="2"]','aria-pressed'),'true');
  assert.ok(!await p.isChecked('#autoBackup'));
  const damaged = 'auto-2020-01-01T00-00-00-000Z-abc123';
  mkdirSync(join(dir,damaged));
  writeFileSync(join(dir,damaged,'backup.json'),'{');
  await click('#privacyTab');
  const broken = '[data-backup-item="'+damaged+'"]';
  await p.waitForSelector(broken);
  assert.equal(await p.textContent(broken+' .backupKind'),'自动');
  assert.match(await p.textContent(broken),/已损坏/);
  assert.equal(await p.locator(broken+' button').count(),1);
  for (const name of [damaged,files[0]]) {
    const item = '[data-backup-item="'+name+'"]';
    await click(item+' [data-backup-action="delete"]');
    await p.keyboard.press('Escape');
    await p.waitForSelector(item+' [data-backup-action="delete"]');
    assert.ok(existsSync(join(dir,name)));
    await click(item+' [data-backup-action="delete"]');
    await click(item+' [data-backup-action="confirm"]');
    await p.waitForSelector(item,{state:'detached'});
    assert.ok(!existsSync(join(dir,name)));
  }
  assert.equal(readdirSync(dir).length,1);
  writeFileSync(join(profile,'backups.json'),'{');
  await click('#privacyTab');
  await p.waitForSelector('#backupWarning:visible');
  assert.match(await p.textContent('#backupWarning'),/设置已损坏/);
  assert.ok(!await p.isChecked('#autoBackup'));
  await click('#autoBackup');
  await p.waitForSelector('#autoBackup:checked:enabled');
  assert.ok(await p.isHidden('#backupWarning'));
  await click('#aboutTab');
  await p.waitForFunction(()=>document.querySelector('#diagnostics').textContent.includes('Windows'));
  assert.ok(await p.isHidden('#diagnostics'));
  await click('[aria-controls=diagnostics]');
  assert.ok(await p.isVisible('#diagnostics'));
  assert.doesNotMatch(await p.textContent('#diagnostics'),/Fixture|\\|\.exe/);
  assert.equal((await p.evaluate(()=>timeTrace.desktop.preferences({path:'test'}))).error.code,'INVALID_ARGUMENT');
  await shot('about');
  await p.keyboard.press('Escape');
  await click('#sourceLabel');
  await p.waitForSelector('#runtimeSettings');
  await p.waitForSelector('#awOptions');
  assert.equal(await p.locator('#sourceTrigger, #source').count(),0);
  assert.equal(await p.evaluate(()=>sample),false);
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
        for (const font of ['normal','large','xl']) {
          document.querySelector('input[name=font][value='+font+']').click();
          for (const tab of document.querySelectorAll('.settingsPages button')) {
            tab.click();
            if (tab.id==='privacyTab') {
              const deadline = performance.now()+5000;
              while (document.querySelector('#backupList').inert) {
                if (performance.now()>deadline) throw Error('存储页读取超时');
                await new Promise(requestAnimationFrame);
              }
              if (!document.querySelector('#autoBackup').checked) issues.push([view,font,'backup-settings']);
              if (document.querySelector('#storagePaths').hidden) document.querySelector('#showPaths').click();
            }
            const body=document.querySelector('.sheetBody:not([hidden])');
            const r=document.querySelector('#settings').getBoundingClientRect();
            if (tab.id==='backgroundTab') {
              for (const card of body.querySelectorAll('.recordModes label'))
                if(card.scrollWidth>card.clientWidth+1) issues.push([view,font,'card']);
            }
            if(Math.abs(r.top)>1 || Math.abs(r.right-innerWidth)>1 || r.bottom>innerHeight+1 || body.scrollWidth>body.clientWidth+1 ||
               !body.clientHeight || document.querySelectorAll('.sheetBody:not([hidden])').length!==1)
              issues.push([view,font,body.id,r.top,r.bottom,body.clientWidth,body.scrollWidth]);
          }
        }
      }
      return issues;
    });
    console.log(size,issues);
    assert.deepEqual(issues,[]);
    if(size[0]===640) {
      await shot('compact');
      await click('#privacyTab');
      await p.waitForSelector('#createBackup:enabled');
      await click('#showPaths');
      await shot('storage-small');
      await click('#backupList [data-backup-action=restore]');
      for (const scheme of ['light','dark']) {
        await p.evaluate(s=>document.querySelector('.schemeSettings [data-scheme='+s+']').click(),scheme);
        await p.waitForFunction(s=>document.documentElement.dataset.theme===s,scheme);
        for (const view of 'abcd') {
          await p.evaluate(view=>workspace.changeTheme(view),view);
          await p.locator('.backupConfirm').scrollIntoViewIfNeeded();
          assert.ok(await p.evaluate(()=>{
            const body = document.querySelector('#privacySettings');
            return body.scrollWidth<=body.clientWidth+1 &&
              [...body.querySelectorAll('.backupConfirm button')].every(b=>b.clientWidth && b.scrollWidth<=b.clientWidth+1);
          }),scheme+view);
        }
        await shot('confirm-small-'+scheme);
      }
      await p.keyboard.press('Escape');
      assert.ok(await p.isVisible('#settings[open]'));
      await click('#showPaths');
    }
  }
  await click('#appearanceTab');
  await click('#resetWindow');
  await p.waitForFunction(()=>document.querySelector('#windowHint').textContent.startsWith('已'));
  assert.deepEqual(errors,[]);
  console.log('Window layout and 180 settings checks passed');
} finally {
  await app?.close();
  server.close();
}

// 使用同一隔离档案重启到示例模式，连已知名称的备份也不能访问。
const demo = await _electron.launch({executablePath:previewUi, cwd:tmpdir(),
  env:{...process.env,TIMETRACE_QA:id,TIMETRACE_QA_DATA:'0',TIMETRACE_BENCH:'0'}});
try {
  const p = await demo.firstWindow({timeout:8000});
  p.setDefaultTimeout(4500);
  await p.waitForSelector('#privacyTab',{state:'attached'});
  assert.ok(await p.evaluate(()=>sample));
  await p.keyboard.press('Control+Comma');
  await p.click('#privacyTab');
  for (const id of ['createBackup','autoBackup','showPaths','openData','openBackups']) assert.ok(await p.isDisabled('#'+id));
  assert.equal(await p.textContent('#backupsPath'),'');
  assert.equal(await p.locator('#backupList button').count(),0);
  const dir = join(profile,'backups'), [name] = readdirSync(dir);
  for (const action of ['storage','backups','open-data','open-backups','backup','verify-backup','restore','delete-backup','backup-settings']) {
    const result = await p.evaluate(([a,n])=>timeTrace.desktop.preferences(a,a==='backup-settings'?{enabled:true,keep:1}:n),[action,name]);
    assert.equal(result.error.code,'FORBIDDEN',action);
  }
  assert.ok(existsSync(join(dir,name,'events.db')));
  console.log('示例模式已拒绝存储和备份操作');
} finally {
  await demo.close();
}
