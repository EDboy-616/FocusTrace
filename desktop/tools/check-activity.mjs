// 只使用临时 QA 档案和模拟服务。检查实际安装包里的设置、动画和同步生命周期。
import assert from 'node:assert/strict';
import { _electron } from 'playwright';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import {fileURLToPath} from 'node:url';
import { join } from 'node:path';
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { previewUi } from './preview.mjs';
import { hostName } from '../../src/aw-importer/source.mjs';
import { openDb } from '../../src/aw-importer/sync.mjs';

const id = randomUUID().replaceAll('-','');
const profile = join(process.env.LOCALAPPDATA,'TimeTrace-QA-'+id);
mkdirSync(join(profile,'data'),{recursive:true});
const file = join(profile,'data/events.db');
openDb(file).close();
writeFileSync(join(profile,'sync.json'),JSON.stringify({automatic:false,background:true,battery:false,minutes:15}));
let end = Date.now()-2500, reads = 0, infos=0, offline=false, hold;
const start = end-60000;
const aw = createServer(async(req,res)=>{
  assert.equal(req.method,'GET');
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.endsWith('/info')) {
    infos++;
    if (offline) return res.writeHead(503).end();
    return res.end(JSON.stringify({hostname:'qa',version:'v0.14.4',testing:true}));
  }
  const key = k => 'aw-watcher-'+k+'_'+hostName;
  if (path.endsWith('/buckets/')) return res.end(JSON.stringify({[key('window')]:{},[key('afk')]:{}}));
  const window = path.includes('watcher-window');
  if (window) { reads++; if (hold) await hold.promise; }
  res.end(JSON.stringify([{id:1,timestamp:new Date(start).toISOString(),duration:(end-start)/1000,
    data:window ? {app:'QA.exe',title:'Synthetic'}:{status:'not-afk'}}]));
});
aw.listen(0,'127.0.0.1');
await once(aw,'listening');
const env={...process.env,TIMETRACE_QA:id,TIMETRACE_QA_DATA:'1',TIMETRACE_QA_AW:'http://127.0.0.1:'+aw.address().port};
let app;
const errors=[];
async function open(){
  app=await _electron.launch({executablePath:previewUi,env,cwd:tmpdir()});
  app.context().on('weberror',e=>errors.push(e.error().message));
  const p=await app.firstWindow({timeout:8000});
  p.setDefaultTimeout(7000);
  await p.waitForSelector('#awToggle',{state:'attached'});
  await p.click('#sourceLabel');
  await p.waitForSelector('#runtimeSettings');
  return p;
}
try {
  let p=await open();
  const status=text=>p.waitForFunction(value=>document.querySelector('#serviceState').textContent===value,text);
  const reply=text=>p.waitForFunction(value=>document.querySelector('#syncNow span').textContent===value,text);
  await status('已连接');
  assert.equal(reads,0);
  await p.click('#syncNow');
  await reply('已同步');
  await status('记录正常');
  await reply('立即同步');
  const snap = () => p.evaluate(()=>document.querySelector('.serviceHead canvas').toDataURL());
  const before=await snap();
  await p.waitForTimeout(350);
  assert.notEqual(await snap(),before);
  await p.locator('#settings').screenshot({path:fileURLToPath(new URL('../dist/activity-live.png',import.meta.url)),scale:'css'});
  await p.click('#syncNow');
  await reply('已是最新');
  assert.equal(reads,2);
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.waitForTimeout(250);
  const still=await snap();
  await p.waitForTimeout(250);
  assert.equal(await snap(),still);
  await p.emulateMedia({reducedMotion:'no-preference'});
  await p.click('#awToggle');
  await p.click('#awPause');
  await status('同步已暂停');
  assert.equal((await p.evaluate(()=>timeTrace.sync.run())).error.code,'PAUSED');
  await p.click('#syncNow');
  await status('记录正常');
  assert.equal((await p.evaluate(()=>timeTrace.sync.getStatus())).data.automatic,false);
  await p.locator('#settings').screenshot({path:fileURLToPath(new URL('../dist/activity-options.png',import.meta.url)),scale:'css'});
  assert.equal(await p.isVisible('#awAccess'),false);
  await p.click('#awAdvanced > summary');
  for (let i=0;i<3;i++) {
    offline=true;
    await p.waitForTimeout(1300);
    await p.click('#awCheck');
    await status('正在重连');
    await status('连接失败');
    offline=false;
    await p.waitForTimeout(1300);
    await p.click('#syncNow');
    await status('已恢复');
    await status('记录正常');
  }
  assert.equal(reads,2);
  console.log('手动模式、两种回执、减少动效、暂停恢复、三轮断线重连通过');
  const oldEnd=end;
  end+=1500;
  hold=Promise.withResolvers();
  await p.click('#syncNow');
  await reply('同步中');
  for(let i=0;i<100 && reads<3;i++) await p.waitForTimeout(25);
  assert.equal(reads,3);
  await p.click('#awAccess');
  await status('未授权');
  hold.resolve();
  await p.waitForTimeout(500);
  const count=infos;
  assert.equal((await p.evaluate(()=>timeTrace.sync.run())).error.code,'PAUSED');
  await app.close();
  const db=openDb(file);
  assert.equal(Date.parse(db.prepare("SELECT value FROM sync_state WHERE key='confirmed_until'").pluck().get()),oldEnd);
  db.close();
  p=await open();
  await status('未授权');
  await p.waitForTimeout(1300);
  assert.equal(infos,count);
  assert.equal(reads,3);
  assert.equal(JSON.parse(readFileSync(join(profile,'access.json'),'utf8')).token,null);
  await p.click('#aboutTab');
  await p.click('#replayGuide');
  await p.waitForSelector('#ftGuide:popover-open');
  await p.waitForTimeout(240);
  await p.screenshot({path:fileURLToPath(new URL('../dist/guide.png',import.meta.url)),scale:'css'});
  await p.click('#ftGuide button:first-child');
  assert.equal(await p.locator('#ftGuide').count(),0);
  assert.deepEqual(errors,[]);
  console.log('在途撤权、重启后零读取、原数据库截止不变通过');
} finally {
  hold?.resolve();
  await app?.close().catch(()=>{});
  aw.close();
  rmSync(profile,{recursive:true,force:true});
}
