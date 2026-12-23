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
import { previewLaunch } from './preview.mjs';
import { hostName } from '../../src/aw-importer/source.mjs';
import { openDb } from '../../src/aw-importer/sync.mjs';

const id = randomUUID().replaceAll('-','');
const profile = join(process.env.LOCALAPPDATA,'TimeTrace-QA-'+id);
mkdirSync(join(profile,'data'),{recursive:true});
const file = join(profile,'data/events.db');
openDb(file).close();
writeFileSync(join(profile,'sync.json'),JSON.stringify({automatic:false,background:true,battery:false,minutes:15}));
let end = Date.now()-2500, reads = 0, infos=0, offline=false, hold, gap=0;
const start = end-60000;
const aw = createServer(async(req,res)=>{
  assert.equal(req.method,'GET');
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.endsWith('/info')) {
    infos++;
    if (offline) return res.writeHead(503).end();
    return res.end(JSON.stringify({hostname:'qa',version:'v0.14.5',testing:true}));
  }
  const key = k => 'aw-watcher-'+k+'_'+hostName;
  if (path.endsWith('/buckets/')) return res.end(JSON.stringify({[key('window')]:{},[key('afk')]:{}}));
  const window = path.includes('watcher-window');
  if (window) { reads++; if (hold) await hold.promise; }
  const begin = window ? start : start + gap;
  res.end(JSON.stringify([{id:1,timestamp:new Date(begin).toISOString(),duration:(end-begin)/1000,
    data:window ? {app:'QA.exe',title:'Synthetic'}:{status:'not-afk'}}]));
});
aw.listen(0,'127.0.0.1');
await once(aw,'listening');
const env={...process.env,TIMETRACE_QA:id,TIMETRACE_QA_DATA:'1',TIMETRACE_QA_AW:'http://127.0.0.1:'+aw.address().port};
let app;
const errors=[];
async function open(){
  app=await _electron.launch({...previewLaunch(),env,cwd:tmpdir()});
  app.context().on('weberror',e=>errors.push(e.error().message));
  const p=await app.firstWindow({timeout:8000});
  p.setDefaultTimeout(7000);
  await p.waitForSelector('#awOptions',{state:'attached'});
  await p.click('#sourceLabel');
  await p.waitForSelector('#runtimeSettings');
  return p;
}
try {
  let p=await open();
  const status=(text,state)=>p.waitForFunction(([value,expected])=>{
    const panel=document.querySelector('.serviceHead');
    const stream=panel.querySelector('.pulseStream');
    return panel.querySelector('#serviceState').textContent===value &&
      stream?.dataset.status===expected && stream.lastElementChild.getAttribute('aria-label')===value &&
      panel.querySelector('#serviceState').hidden===(expected==='live') &&
      panel.querySelector('#serviceTime').hidden===(expected!=='live');
  },[text,state]);
  const reply=text=>p.waitForFunction(value=>document.querySelector('#syncNow span').textContent===value,text);
  await status('已连接','ready');
  assert.equal(reads,0);
  await p.click('#syncNow');
  await reply('已同步');
  await status('记录正常','live');
  await reply('立即同步');
  assert.ok(await p.evaluate(()=>{
    const rect=id=>document.querySelector(id).getBoundingClientRect();
    const bar=rect('.pulseStream'), time=rect('#serviceTime'), pause=rect('#awPause'), now=rect('#syncNow');
    return bar.width>0 && time.top>=bar.bottom && time.right<=pause.left && pause.right<=now.left &&
      Math.max(time.top,pause.top,now.top)<Math.min(time.bottom,pause.bottom,now.bottom);
  }),'确认时间、暂停和同步操作应在星流下方同一行');
  const snap = () => p.evaluate(()=>document.querySelector('.serviceHead canvas').toDataURL());
  // 按横向位置采样色带，排除透明区域与星点周围的光晕。
  const colors = () => p.evaluate(() => {
    const canvas=document.querySelector('.serviceHead canvas'), {width,height}=canvas;
    const pixels=canvas.getContext('2d').getImageData(0,0,width,height).data;
    const bands=Array.from({length:12},()=>[0,0,0]);
    for (let i=0;i<pixels.length;i+=4) {
      if (pixels[i+3]<80) continue;
      const band=bands[Math.floor((i/4%width)*bands.length/width)];
      for (let j=0;j<3;j++) band[j]+=pixels[i+j];
    }
    return bands.map(b=>Math.max(...b)===0 ? -1 : b.indexOf(Math.max(...b)));
  });
  const initial=await colors();
  const seen=new Set(initial.filter(x=>x>=0));
  assert.ok(seen.size>=2,'星流应同时呈现多种颜色');
  let changed=false;
  for (let i=0;i<8 && (!changed || seen.size<3);i++) {
    await p.waitForTimeout(250);
    const current=await colors();
    for (const v of current) if (v>=0) seen.add(v);
    changed ||= current.some((v,j)=>v>=0 && initial[j]>=0 && v!==initial[j]);
  }
  assert.equal(seen.size,3);
  assert.ok(changed,'星流在同一位置应随时间变色');
  const before=await snap();
  await p.waitForTimeout(350);
  assert.notEqual(await snap(),before);
  if (!process.argv.includes('--source') || process.env.HOURINK_CAPTURE==='1') await p.locator('#settings').screenshot({path:fileURLToPath(new URL('../dist/activity-live.png',import.meta.url)),scale:'css'});
  await p.click('#syncNow');
  await reply('已是最新');
  assert.equal(reads,2);
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.waitForTimeout(250);
  const still=await snap();
  await p.waitForTimeout(250);
  assert.equal(await snap(),still);
  await p.emulateMedia({reducedMotion:'no-preference'});
  assert.equal(await p.locator('#runtimeSettings details, #awToggle').count(),0);
  await p.click('#awPause');
  await status('同步已暂停','pause');
  assert.ok(await p.isHidden('#awPause'));
  await p.waitForTimeout(850);
  const paused=await snap();
  await p.waitForTimeout(260);
  assert.equal(await snap(),paused);
  assert.equal((await p.evaluate(()=>timeTrace.sync.run())).error.code,'PAUSED');
  await p.click('#syncNow');
  await status('记录正常','live');
  assert.equal((await p.evaluate(()=>timeTrace.sync.getStatus())).data.automatic,false);
  if (!process.argv.includes('--source') || process.env.HOURINK_CAPTURE==='1') await p.locator('#settings').screenshot({path:fileURLToPath(new URL('../dist/activity-options.png',import.meta.url)),scale:'css'});
  assert.ok(await p.isVisible('#awAccess'));
  for (let i=0;i<3;i++) {
    offline=true;
    await p.waitForTimeout(1300);
    await p.click('#awCheck');
    await status('正在重连','down');
    await status('连接失败','down');
    // Connection status can settle before the 550 ms particle transition.
    let split=await colors();
    for (let frame=0;frame<20 && (split[5]!==-1 || split[6]!==-1);frame++) {
      await p.waitForTimeout(70);
      split=await colors();
    }
    assert.deepEqual(split.slice(5,7),[-1,-1]);
    assert.ok(split[2]>=0 && split[9]>=0);
    offline=false;
    await p.waitForTimeout(1300);
    await p.click('#syncNow');
    await status('已恢复','ready');
    await status('记录正常','live');
  }
  assert.equal(reads,2);
  console.log('手动模式、两种回执、减少动效、暂停恢复、三轮断线重连通过');
  gap=5000;
  await p.evaluate(()=>timeTrace.sync.run());
  await status('历史有缺口','issue');
  await p.click('#acknowledgeGap');
  await status('记录正常','live');
  await p.evaluate(()=>timeTrace.sync.run());
  await status('记录正常','live');
  assert.equal((await p.evaluate(()=>timeTrace.sync.getStatus())).data.sync.acknowledged,1);
  end+=500;
  await p.evaluate(()=>timeTrace.sync.run());
  await status('历史有缺口','issue');
  gap=0;
  await p.evaluate(()=>timeTrace.sync.run());
  if(process.env.HOURINK_CAPTURE==='1'){
    await status('记录正常','live');
    const frames=fileURLToPath(new URL('../dist/hourink/sync/',import.meta.url));
    mkdirSync(frames,{recursive:true});
    for(let i=0;i<40;i++){
      await p.locator('#settings').screenshot({path:join(frames,i+'.png'),scale:'css'});
      await p.waitForTimeout(33);
    }
  }
  const priorReads=reads;
  console.log('历史缺口可确认，同一缺口重新同步保留对勾');
  const oldEnd=end;
  end+=1500;
  hold=Promise.withResolvers();
  await p.click('#syncNow');
  await reply('同步中');
  for(let i=0;i<100 && reads<priorReads+1;i++) await p.waitForTimeout(25);
  assert.equal(reads,priorReads+1);
  await p.click('#awAccess');
  await p.keyboard.press('Escape');
  assert.ok(await p.isVisible('#settings[open]') && await p.isHidden('.awConfirm'));
  assert.equal(await p.evaluate(()=>document.activeElement.id),'awAccess');
  await p.click('#awAccess');
  await p.click('.awConfirm button:last-child');
  await status('未授权','locked');
  assert.ok(await p.isHidden('#awPause'));
  hold.resolve();
  await p.waitForTimeout(500);
  const count=infos;
  assert.equal((await p.evaluate(()=>timeTrace.sync.run())).error.code,'PAUSED');
  await app.close();
  const db=openDb(file);
  assert.equal(Date.parse(db.prepare("SELECT value FROM sync_state WHERE key='confirmed_until'").pluck().get()),oldEnd);
  db.close();
  p=await open();
  await status('未授权','locked');
  await p.waitForTimeout(1300);
  assert.equal(infos,count);
  assert.equal(reads,priorReads+1);
  assert.equal(JSON.parse(readFileSync(join(profile,'access.json'),'utf8')).token,null);
  await p.click('#aboutTab');
  await p.click('#replayGuide');
  await p.waitForSelector('#ftGuide:popover-open');
  await p.waitForTimeout(240);
  if (!process.argv.includes('--source') || process.env.HOURINK_CAPTURE==='1') await p.screenshot({path:fileURLToPath(new URL('../dist/guide.png',import.meta.url)),scale:'css'});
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
