// Real settings, download code, NSIS wrapper and Rust update route. The only
// executable served by this fixture contains a temporary replacement engine.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {_electron} from 'playwright';

const require = createRequire(import.meta.url);
const {getMakeNsisPath} = require('app-builder-lib/out/toolsets/windows');
const desktop = fileURLToPath(new URL('../',import.meta.url));
const dir = mkdtempSync(join(tmpdir(),'ft-update-ui-'));
const env = {...process.env, LOCALAPPDATA:dir, TIMETRACE_QA:randomUUID().replaceAll('-',''),
  TIMETRACE_QA_DATA:'1', TIMETRACE_BENCH:'0', TIMETRACE_QA_AW:'http://127.0.0.1:0'};
delete env.TIMETRACE_RESIDENT_PIPE;

async function buildFixture() {
  const {path,env:vars} = await getMakeNsisPath();
  const compile = (...args)=>execFileSync(path,['/V2','/INPUTCHARSET','UTF8',...args],
    {env:{...env,...vars},windowsHide:true,cwd:dir});
  const install = join(dir,'Programs','FocusTrace');
  mkdirSync(install,{recursive:true});
  mkdirSync(join(dir,'FocusTrace','config'),{recursive:true});
  writeFileSync(join(dir,'FocusTrace','config','setup.json'),'{}');
  writeFileSync(join(install,'FocusTrace.exe'),'old version');
  // The fake engine can only write to the test directory baked into this fixture.
  for (const name of ['new','engine']) {
    const script = join(dir,name+'.nsi');
    const lines = ['Unicode true','RequestExecutionLevel user','SilentInstall silent',
      'OutFile "'+name+'.exe"','Section'];
    if (name==='engine') lines.push('  SetOutPath "'+install+'"','  File /oname=FocusTrace.exe "new.exe"');
    else lines.push('  FileOpen $0 "'+dir+'\\reopened" w','  FileClose $0');
    writeFileSync(script,lines.concat('SectionEnd').join('\n'));
    compile(script);
  }
  compile('/DVERSION=0.9.6','/DDIST='+dir,
    '/DNATIVE='+join(desktop,'../native/windows/target/release/timetrace-resident.exe'),
    join(desktop,'tools/bootstrap.nsi'));
}

function fixture(require, desktop) {
  const {BrowserWindow,app} = require('electron');
  app.setVersion('0.9.5');
  const pref = require.resolve(desktop+'/main/preferences.cjs');
  const create = require(pref);
  const {createUpdates} = require(desktop+'/main/updates.cjs');
  const name = 'FocusTrace-Setup-0.9.6-win-x64.exe';
  const file = require('node:fs').readFileSync(require('node:path').join(process.env.LOCALAPPDATA,name));
  const digest = 'sha256:'+require('node:crypto').createHash('sha256').update(file).digest('hex');
  require.cache[pref].exports = opts=>create({...opts,updates:createUpdates({
    profile:opts.profile,current:'0.9.5',
    notify:state=>BrowserWindow.getAllWindows()[0].webContents.send('window.navigate',{page:'update',state}),
    request:async url=>url.startsWith('https://api.github.com/') ?
      Response.json({tag_name:'v0.9.6',draft:false,prerelease:false,assets:[{name,state:'uploaded',size:file.length,digest}]}) :
      new Response(file),
  })});
  require(desktop+'/main/index.cjs');
}

let app;
try {
  await buildFixture();
  const entry = join(dir,'entry.cjs');
  writeFileSync(entry,'('+fixture+')(require,'+JSON.stringify(desktop)+');');
  app = await _electron.launch({args:[entry],cwd:dir,env});
  const errors=[];
  app.context().on('weberror',e=>errors.push(e.error().message));
  const p = await app.firstWindow({timeout:10000});
  p.setDefaultTimeout(10000);
  await p.waitForSelector('#settingsButton[data-update]');
  await p.click('#settingsButton');
  await p.click('#aboutTab[data-update]');
  assert.equal(await p.textContent('#updateTitle'),'发现新版本 v0.9.6');
  assert.equal(await p.textContent('#updateAction'),'下载最新版');
  if (process.env.TIMETRACE_SETTINGS_SHOTS==='1') {
    await p.waitForTimeout(400);
    await p.locator('#settings').screenshot({path:join(desktop,'dist/update-available-095.png'),scale:'css'});
  }
  assert.equal((await p.evaluate(()=>timeTrace.desktop.preferences('update-install','anything'))).ok,false);
  await p.click('#autoUpdate');
  await p.waitForSelector('#autoUpdate:not(:checked)');
  await p.click('#checkAgain');
  await p.click('#updateAction[data-action=download]');
  await p.waitForSelector('#updateAction[data-action=install]');
  assert.match(await p.textContent('#updateStatus'),/校验通过/);
  assert.equal(readFileSync(join(dir,'Programs/FocusTrace/FocusTrace.exe'),'utf8'),'old version');
  if (process.env.TIMETRACE_SETTINGS_SHOTS==='1')
    await p.locator('#settings').screenshot({path:join(desktop,'dist/update-095.png'),scale:'css'});
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(640,480));
  await p.evaluate(()=>document.querySelector('input[name=font][value=xl]').click());
  await p.waitForTimeout(300);
  assert.ok(await p.locator('#aboutSettings').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await p.click('#updateAction');
  for (let i=0;i<150 && !existsSync(join(dir,'reopened'));i++) await sleep(100);
  assert.ok(existsSync(join(dir,'reopened')),'临时新版未被重新打开');
  assert.deepEqual(errors,[]);
  console.log('更新提醒、手动检查、下载、校验、安装参数、模拟覆盖与重新启动通过');
} finally {
  await app?.close();
  assert.equal(dirname(dir),resolve(tmpdir()));
  rmSync(dir,{recursive:true,force:true,maxRetries:5});
}
