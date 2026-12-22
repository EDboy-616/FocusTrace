// Windows 上只模拟 Mac 的平台选择，实际使用 Electron、预加载桥和数据进程。
// 测试入口只存在于临时目录，不给正式应用添加平台覆盖开关。
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright';
import { hostName } from '../../src/aw-importer/source.mjs';
import { acquireWriter } from '../workers/storage.cjs';

const dir = mkdtempSync(join(tmpdir(),'focustrace-readonly-'));
const entry = join(dir,'entry.cjs');
const main = fileURLToPath(new URL('../main/',import.meta.url));
const profile = join(dir,'FocusTrace-Dev041');
const errors = [];
let app, requests = 0, events = 0;
const firstEnd = Date.now() - 5000;
const start = firstEnd - 60000;
let end = firstEnd, offline = false, hold;
const service = createServer((req,res)=>{
  requests++;
  assert.equal(req.method,'GET');
  if (offline) return res.writeHead(503).end();
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.endsWith('/info')) return res.end(JSON.stringify({hostname:'qa',version:'0.14.5',testing:true}));
  if (path.endsWith('/buckets/')) return res.end(JSON.stringify({
    ['aw-watcher-window_'+hostName]:{}, ['aw-watcher-afk_'+hostName]:{},
  }));
  events++;
  if (hold) return hold();
  const data = path.includes('watcher-window') ? {app:'Safari'} : {status:'not-afk'};
  res.end(JSON.stringify([{id:1,timestamp:new Date(start).toISOString(),duration:(end-start)/1000,data}]));
});

try {
  service.listen(0,'127.0.0.1');
  await once(service,'listening');
  const env = {...process.env, AW_BASE:'http://127.0.0.1:'+service.address().port, LOCALAPPDATA:dir};
  delete env.TIMETRACE_QA;
  delete env.TIMETRACE_RESIDENT_PIPE;
  writeFileSync(entry,`
    const { app, utilityProcess } = require('electron');
    app.setPath('appData',__dirname);
    const platform = require(${JSON.stringify(join(main,'platform.cjs'))});
    const original = platform.desktopLaunch;
    platform.desktopLaunch = options => original({...options,platform:'darwin'});
    const tray = require.resolve(${JSON.stringify(join(main,'tray.cjs'))});
    const create = require(tray);
    require.cache[tray].exports = options => app.testTray = create(options);
    const data = require.resolve(${JSON.stringify(join(main,'data.cjs'))});
    const createData = require(data);
    require.cache[data].exports = options => createData({...options,
      utilityProcess:{ fork(...args) { return app.testWorker = utilityProcess.fork(...args); } },
    });
    require(${JSON.stringify(join(main,'index.cjs'))});
  `);
  async function open() {
    app = await _electron.launch({args:[entry],env,cwd:dir});
    app.context().on('weberror',e=>errors.push(e.error().message));
    const page = await app.firstWindow({timeout:10000});
    page.setDefaultTimeout(8000);
    await page.waitForSelector('#awOptions',{state:'attached'});
    assert.equal(await app.evaluate(({app})=>app.getPath('userData')),profile);
    assert.deepEqual(await page.evaluate(()=>[timeTrace.desktop.qa,timeTrace.desktop.managedRecording,
      typeof timeTrace.desktop.recording]),[false,false,'undefined']);
    assert.equal(await page.locator('[name=recordMode], #toggleRecording').count(),0);
    assert.ok(await page.isHidden('#awInstall'));
    return page;
  }
  let page = await open();
  await page.waitForSelector('[data-connect]');
  const control = action => page.evaluate(action=>timeTrace.sync.control({action}),action);
  const status = () => page.evaluate(()=>timeTrace.sync.getStatus());
  const sync = () => page.evaluate(()=>timeTrace.sync.run());
  assert.equal((await control('install')).error.code,'FORBIDDEN');
  assert.equal((await control('start')).error.code,'FORBIDDEN');
  assert.equal((await control('details')).data.authorized,false);
  assert.equal(requests,0);
  assert.equal((await control('grant')).data.authorized,true);
  const synced = await sync();
  assert.equal(synced.data.confirmedThroughMs,end);
  assert.ok(events >= 2);
  assert.ok((await page.evaluate(()=>timeTrace.sync.setPreferences({key:'automatic',value:false}))).ok);
  assert.throws(()=>acquireWriter(profile,true,10),{code:'SQLITE_BUSY'});
  const backup = await page.evaluate(()=>timeTrace.desktop.preferences('backup'));
  assert.ok(backup.ok);
  const restore = () => page.evaluate(name=>timeTrace.desktop.preferences('restore',name),backup.data.name);
  await app.close();
  app = null;
  offline = true;
  page = await open();
  assert.equal((await status()).data.confirmedThroughMs,firstEnd);
  const opened = app.waitForEvent('window',{timeout:8000});
  await app.evaluate(({app})=>app.testTray.actions.click(0));
  const quick = await opened;
  await quick.waitForLoadState();
  await quick.evaluate(async()=>{
    window.latest = (await quickView.getSummary()).data.summary;
    quickView.listen(state=>{ window.latest = state.summary; });
  });
  await page.evaluate(()=>{
    window.updates = 0;
    timeTrace.desktop.listen(action=>{ if (action.page==='sync') window.updates++; });
  });
  async function expectUpdates(action, through, offline) {
    const previous = await page.evaluate(()=>window.updates);
    const result = await action();
    assert.ok(result.ok);
    await page.waitForFunction(n=>window.updates>n,previous);
    await quick.waitForFunction(({through,offline})=>Date.parse(window.latest?.through)===through &&
      !!window.latest.offline===offline,{through,offline},{timeout:8000});
    return result;
  }
  const failed = await expectUpdates(sync,firstEnd,true);
  assert.equal(failed.data.sync.ok,false);
  assert.equal(failed.data.confirmedThroughMs,firstEnd);
  offline = false;
  end += 4000;
  assert.equal((await expectUpdates(sync,end,false)).data.confirmedThroughMs,end);
  const cache = join(profile,'data','summary.json');
  writeFileSync(cache,'{}');
  await expectUpdates(restore,firstEnd,false);
  assert.equal(existsSync(cache),false);
  assert.equal((await status()).data.confirmedThroughMs,firstEnd);
  assert.equal((await expectUpdates(sync,end,false)).data.confirmedThroughMs,end);
  writeFileSync(join(profile,'backups',backup.data.name,'events.db'),'broken');
  assert.equal((await restore()).ok,false);
  assert.equal((await status()).data.confirmedThroughMs,end);
  assert.equal(await quick.evaluate(()=>Date.parse(window.latest.through)),end);
  await app.evaluate(({app})=>app.testTray.actions.dismiss());
  // 只中断当前临时档案的子进程，在事件请求尚未返回时检查写锁和恢复路径。
  const waiting = new Promise(resolve=>{ hold=resolve; });
  const interrupted = sync();
  const deadline = AbortSignal.timeout(8000);
  await Promise.race([waiting,once(deadline,'abort').then(()=>deadline.throwIfAborted())]);
  await app.evaluate(({app})=>app.testWorker.kill());
  hold = null;
  assert.equal((await interrupted).error.code,'DATA_UNAVAILABLE');
  assert.equal((await status()).data.confirmedThroughMs,end);
  end += 1000;
  assert.equal((await sync()).data.confirmedThroughMs,end);
  assert.equal((await control('pause')).data.paused,true);
  assert.equal((await control('resume')).data.paused,false);
  assert.equal((await control('revoke')).data.authorized,false);
  await app.close();
  app = null;
  const count = requests;
  const reopened = await open();
  assert.equal((await reopened.evaluate(()=>timeTrace.sync.getStatus())).data.authorized,false);
  assert.equal((await reopened.evaluate(()=>timeTrace.sync.run())).error.code,'PAUSED');
  assert.equal(requests,count);
  assert.equal(existsSync(join(profile,'config','recording.json')),false);
  assert.deepEqual(errors,[]);
  console.log('独立只读入口、授权、重启续读、离线重连、单写锁、备份恢复、进程中断、双窗刷新、暂停与撤权通过');
} finally {
  await app?.close().catch(()=>{});
  service.close();
  rmSync(dir,{recursive:true,force:true,maxRetries:3});
}
