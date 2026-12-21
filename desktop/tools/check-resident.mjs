// 模拟本机只读服务，使用新建的空库。不会启用 Windows 登录启动或改变电源计划。
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {cpus,tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import { previewUi } from './preview.mjs';
import {setTimeout as wait} from 'node:timers/promises';
import {_electron} from 'playwright';
import {openDb} from '../../src/aw-importer/sync.mjs';
import {hostName} from '../../src/aw-importer/source.mjs';

const id=randomUUID().replaceAll('-','');
const profile=join(process.env.LOCALAPPDATA,'TimeTrace-QA-'+id);
mkdirSync(profile);
mkdirSync(join(profile,'data'));
const dbFile=join(profile,'data/events.db');
openDb(dbFile).close();
const exe=previewUi;
const script=fileURLToPath(new URL('resident-memory.ps1',import.meta.url));
let reads=0, offline=false, blocker, resume;
const end=Date.now()-8000;
const server=createServer(async(req,res)=>{
  assert.equal(req.method,'GET');
  if(offline) return res.writeHead(503).end();
  const path=new URL(req.url,'http://localhost').pathname;
  if(path.endsWith('/info')) return res.end('{"version":"v0.14.4","hostname":"qa","testing":true}');
  const bucket=k=>'aw-watcher-'+k+'_'+hostName;
  if(path.endsWith('/buckets/')) return res.end(JSON.stringify({[bucket('window')]:{},[bucket('afk')]:{}}));
  const window=path.includes('watcher-window');
  if(window) { reads++; if(blocker) await blocker; }
  res.end(JSON.stringify([{id:1,timestamp:new Date(end-30000).toISOString(),duration:30,
    data:window?{app:'resident-qa.exe',title:'Sample'}:{status:'not-afk'}}]));
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const env={...process.env,TIMETRACE_QA:id,TIMETRACE_QA_DATA:'1',TIMETRACE_BENCH:'0',
  TIMETRACE_QA_AW:'http://127.0.0.1:'+server.address().port};
let a;
async function until(check) {
  for(let i=0;i<100;i++) {if(await check())return;await wait(75);}
  throw Error('等待超时 '+check);
}
async function launch() {
  a=await _electron.launch({executablePath:exe,cwd:tmpdir(),args:['--tray'],env,timeout:15000});
  await until(()=>a.evaluate(({app})=>!!app.timeTraceQA));
  assert.equal(await count(),0);
}
const count=()=>a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length);
const idle=()=>a.evaluate(({app})=>!app.getAppMetrics().some(p=>p.name==='TimeTrace Data'));
const summary=()=>a.evaluate(async({app})=>{
  const s=(await app.timeTraceQA.summary()).summary;
  return [s.total,s.through,s.offline];
});
const sum=(list,key)=>list.reduce((s,r)=>s+r[key],0);
const avg=list=>list.reduce((s,r)=>s+r,0)/list.length;
const mib=n=>+(n/1048576).toFixed(2);
async function measure(label,n=8) {
  const types=await a.evaluate(({app})=>Object.fromEntries(app.getAppMetrics().map(p=>[p.pid,p.name||p.type])));
  const rows=JSON.parse(execFileSync('pwsh',['-NoProfile','-File',script,'-RootId',String(await a.evaluate(()=>process.pid)),'-Samples',String(n)],
    {windowsHide:true,encoding:'utf8'}));
  const times=[...new Set(rows.map(r=>r.at))];
  const aw=rows.filter(r=>r.name.startsWith('aw-'));
  const samples=times.map(t=>rows.filter(r=>r.at===t&&!r.name.startsWith('aw-')));
  const first=samples[0],last=samples.at(-1);
  assert.ok(first.length && last.length);
  const ws=samples.map(s=>sum(s,'private'));
  const awws=sum(aw,'private')/times.length;
  console.log(label,JSON.stringify({avg:mib(avg(ws)),max:mib(Math.max(...ws)),commit:mib(avg(samples.map(s=>sum(s,'commit')))),
    aw:mib(awws),total:mib(awws+avg(ws)),cpu:+((sum(last,'cpu')-sum(first,'cpu'))/(times.at(-1)-times[0])/100/cpus().length).toFixed(3),
    writes:sum(last,'writes')-sum(first,'writes'),processes:first.map(r=>[types[r.pid]||r.name,mib(r.private)])}));
  writeFileSync(join(profile,'memory-'+label+'.json'),JSON.stringify({types,rows}));
}
try {
  console.log('QA',profile);
  await launch();
  await wait(800);
  await measure('cold');
  assert.ok(await idle() && !reads);
  await a.close();a=null;
  writeFileSync(join(profile,'sync.json'),JSON.stringify({automatic:true,background:true,battery:true,minutes:1}));
  blocker=new Promise(resolve=>resume=resolve);
  await launch();
  await until(()=>reads===1);
  await measure('sync',4);
  await a.evaluate(({powerMonitor})=>{powerMonitor.emit('suspend');powerMonitor.emit('resume');});
  const manual=a.evaluate(({app})=>app.timeTraceQA.sync());
  await wait(150);
  resume();blocker=null;
  await manual;
  await until(idle);
  assert.equal(reads,1);
  const expected=[30000,new Date(end).toISOString(),false];
  assert.deepEqual(await summary(),expected);
  assert.equal(await count(),0);
  await measure('synced');
  offline=true;
  await a.evaluate(({app})=>app.timeTraceQA.sync());
  await until(idle);
  assert.deepEqual(await summary(),[...expected.slice(0,2),true]);
  offline=false;
  await a.evaluate(({app})=>app.timeTraceQA.sync());
  await until(idle);
  assert.deepEqual(await summary(),expected);
  const fresh=a.waitForEvent('window',{timeout:5000});
  await a.evaluate(({app})=>app.timeTraceQA.tray.emit('double-click'));
  const p=await fresh;
  p.setDefaultTimeout(6500);
  await p.waitForSelector('#screen .big');
  await p.click('#settingsButton');
  await p.click('#backgroundTab');
  await p.waitForSelector('#desktopBattery:enabled');
  assert.ok(await p.isChecked('#background'));
  assert.deepEqual(await p.evaluate(()=>timeTrace.desktop.startup('bad')),{ok:false,error:{code:'INVALID_ARGUMENT'}});
  await p.click('#memorySaver');
  await p.waitForFunction(()=>document.querySelector('#saverHint').textContent.includes('退出再打开'));
  await p.click('#memorySaver');
  await p.waitForFunction(()=>!document.querySelector('#saverHint').textContent.includes('退出再打开'));
  await p.click('#desktopStartup');
  await p.waitForSelector('#desktopStartup:checked:enabled');
  await p.click('#desktopStartup');
  await p.waitForSelector('#desktopStartup:not(:checked):enabled');
  await p.click('#desktopBattery');
  await p.waitForSelector('#desktopBattery:enabled');
  assert.equal(await p.textContent('#powerMessage'),'同步设置已保存。');
  await a.evaluate(({powerMonitor})=>powerMonitor.emit('on-battery'));
  await p.waitForFunction(()=>document.querySelector('#nextSync').textContent.includes('电池'));
  await a.evaluate(({powerMonitor})=>powerMonitor.emit('on-ac'));
  await p.waitForFunction(()=>!document.querySelector('#nextSync').textContent.includes('电池'));
  await p.locator('#settings').screenshot({path:fileURLToPath(new URL('../dist/resident-settings.png',import.meta.url)),scale:'css'});
  assert.equal(JSON.parse(readFileSync(join(profile,'sync.json'))).battery,false);
  await p.click('#closeSettings');
  await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close());
  await until(idle);
  assert.equal(await count(),1);
  await measure('hidden',4);
  await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].destroy());
  await wait(1200);
  assert.equal(await count(),0);
  await measure('released');
  assert.equal(reads,2);
  if (process.argv.includes('--interval')) {
    const start = Date.now();
    await a.evaluate(({powerMonitor}) => powerMonitor.emit('on-ac'));
    while (reads === 2 && Date.now()-start < 70000) await wait(200);
    assert.equal(reads,3);
    await until(idle);
    assert.equal(await count(),0);
    assert.deepEqual(await summary(),expected);
    await measure('interval');
    assert.equal(reads,3);
    console.log('1 分钟定时同步后无窗口、无数据进程、无重复记录');
  }
  console.log('静默启动、定时与手动合并、断线重连、唤醒、供电切换、登录开关模拟与数据回收通过');
} finally {
  resume?.();
  await a?.close();
  server.close();
}
