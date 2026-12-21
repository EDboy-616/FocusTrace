import {localDate} from '../src/aw-importer/calendar.mjs';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {existsSync, mkdtempSync, mkdirSync, writeFileSync, linkSync, rmSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openDb} from '../src/aw-importer/sync.mjs';
import {createDataService} from '../src/data-service.mjs';
const require=createRequire(import.meta.url);
const {createPlan}=require('../src/schedule.cjs');
const startup=require('../desktop/main/startup.cjs');
const contract=require('../shared/contracts/v1.cjs');

function clock(t, elapsed) {
  let now=Date.parse('2026-12-19T23:59:50Z'), count=0, resolve;
  const timers=new Map();
  t.mock.method(globalThis,'setTimeout',(fn,delay)=>{
    const key={};
    timers.set(key,{fn,delay});
    return key;
  });
  t.mock.method(globalThis,'clearTimeout',key=>timers.delete(key));
  const plan=createPlan({automatic:true,background:true,minutes:1},()=>{},()=>{
    count++;
    return new Promise(done=>resolve=done);
  },()=>now,elapsed==null ? undefined : now-elapsed);
  t.after(()=>{ plan.close(); });
  return {plan,timers,advance(ms){now+=ms;},calls:()=>count, async finish(job){
    await Promise.resolve();
    resolve();
    await job;
  }};
}

test('休眠跨日后只补一轮，定时、手动和唤醒同一时刻共用任务',async t=>{
  const f=clock(t),{plan,timers}=f;
  await f.finish(plan.start());
  const due=[...timers.values()][0];
  plan.gate(true);
  assert.equal(timers.size,0);
  f.advance(9*3600000);
  assert.equal(due.fn(),undefined);
  assert.equal(plan.status().next,null);
  plan.gate(false);
  const wake=plan.start();
  assert.equal(wake,plan.run());
  assert.equal(due.fn(),undefined);
  await f.finish(wake);
  assert.equal(f.calls(),2);
  assert.equal(timers.size,1);
  assert.equal([...timers.values()][0].delay,60000);
  assert.equal(plan.start(),undefined);
});

test('暂停和关闭阻断旧定时器，电池模式保留前台同步，接电不会重复',async t=>{
  const f=clock(t),{plan,timers}=f;
  await f.finish(plan.start());
  const stale=[...timers.values()][0];
  plan.gate(false,true);
  f.advance(70000);
  assert.equal(stale.fn(),undefined);
  assert.equal(timers.size,0);
  await f.finish(plan.foreground());
  plan.gate(false);
  assert.equal(plan.start(),undefined);
  assert.equal(plan.status().background,true);
  plan.gate(true);
  assert.equal(plan.run(),undefined);
  assert.equal(plan.foreground(),undefined);
  plan.close();
  f.advance(90000);
  plan.gate(false);
  assert.equal(stale.fn(),undefined);
  assert.equal(f.calls(),2);
});

test('休眠前正在同步，恢复后等待同一轮结束再计时',async t=>{
  const f=clock(t);
  const job=f.plan.start();
  f.plan.gate(true);
  f.advance(4*3600000);
  f.plan.gate(false);
  f.plan.start();
  await f.finish(job);
  assert.equal(f.plan.lastStart(),f.plan.status().next-60000);
  assert.equal(f.calls(),1);
  assert.equal([...f.timers.values()][0].delay,60000);
});

test('时钟回拨后按当前时间重新安排，不重放过去的任务',async t=>{
  const f=clock(t);
  await f.finish(f.plan.start());
  f.advance(-3600000);
  f.plan.gate(false);
  await f.finish(f.plan.start());
  assert.equal(f.calls(),2);
  assert.equal([...f.timers.values()][0].delay,60000);
});

test('从后台交给窗口时保留上次开始时间，最多到期一次',async t=>{
  const f=clock(t,42000);
  f.plan.gate(false);
  assert.equal(f.plan.start(),undefined);
  assert.equal([...f.timers.values()][0].delay,18000);
  assert.equal(f.plan.status().next-f.plan.lastStart(),60000);
  f.advance(18000);
  const job=f.plan.start();
  assert.equal(job,f.plan.run());
  await f.finish(job);
  assert.equal(f.calls(),1);
});

test('恢复的排期受暂停限制，且忽略回拨前的未来时间',async t=>{
  const f=clock(t,-3600000);
  assert.equal(f.plan.lastStart(),null);
  f.plan.gate(true);
  assert.equal(f.plan.start(),undefined);
  assert.equal(f.timers.size,0);
  f.plan.gate(false);
  await f.finish(f.plan.start());
  assert.equal(f.calls(),1);
});

test('窗口和后台拒绝指向其他文件的库和事务日志，后台不生成空库',t=>{
  const {databaseFile}=require('../desktop/workers/storage.cjs');
  const root=mkdtempSync(join(tmpdir(),'timetrace-storage-test-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const other=join(root,'unrelated');
  writeFileSync(other,'unchanged');
  for(const ext of ['','-wal','-shm','-journal']){
    const profile=join(root,'qa'+ext);
    mkdirSync(profile);
    assert.throws(()=>databaseFile(profile,true));
    const db=databaseFile(profile);
    if(ext) writeFileSync(db,'');
    linkSync(other,db+ext);
    assert.throws(()=>databaseFile(profile,true),/unsafe storage/);
    assert.throws(()=>databaseFile(profile),/unsafe storage/);
  }
  assert.equal(readFileSync(other,'utf8'),'unchanged');
});

test('跨进程互斥，持有者异常退出后恢复已提交的记录并回滚在途事务',t=>{
  const path=require.resolve('../desktop/workers/storage.cjs');
  const {acquireWriter,databaseFile}=require(path);
  const dir=mkdtempSync(join(tmpdir(),'timetrace-writer-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=databaseFile(dir);
  const dirty=join(dir,'data/writer.dirty');
  openDb(file).close();
  const owner=acquireWriter(dir,true);
  try {
    assert.equal(owner.recovered,false);
    assert.throws(()=>acquireWriter(dir,true,10),{code:'SQLITE_BUSY'});
  } finally { owner.release(true); }
  assert.equal(existsSync(dirty),false);
  const crash=spawnSync(process.execPath,['-e',`
    const writer=require(process.argv[1]).acquireWriter(process.argv[2],true);
    const db=require('better-sqlite3')(writer.file);
    db.exec("INSERT INTO sync_state VALUES('qa','committed'); BEGIN; UPDATE sync_state SET value='incomplete'");
    process.exit(27);
  `,path,dir],{windowsHide:true,encoding:'utf8'});
  assert.equal(crash.status,27,crash.stderr);
  assert.equal(existsSync(dirty),true);
  const next=acquireWriter(dir,true);
  try {
    assert.equal(next.recovered,true);
    const db=openDb(next.file);
    try { assert.equal(db.prepare("SELECT value FROM sync_state WHERE key='qa'").pluck().get(),'committed'); }
    finally { db.close(); }
  } finally { next.release(true); }
  assert.equal(existsSync(dirty),false);
});

test('异常后缺失、空白或损坏的库拒绝续写，不覆盖原文件',t=>{
  const {acquireWriter,databaseFile}=require('../desktop/workers/storage.cjs');
  const dir=mkdtempSync(join(tmpdir(),'timetrace-bad-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=databaseFile(dir);
  acquireWriter(dir).release(false);
  assert.throws(()=>acquireWriter(dir));
  assert.equal(existsSync(file),false);
  for (const content of ['', 'broken snapshot']) {
    writeFileSync(file,content);
    assert.throws(()=>acquireWriter(dir));
    assert.equal(readFileSync(file,'utf8'),content);
    assert.equal(existsSync(join(dir,'data/writer.dirty')),true);
  }
});

test('速览只持久化无标题汇总，过期、跨日、时区、来源、估算、截止或写入状态变化时回查',t=>{
  const {warmSummary,readSummary,ttl}=require('../desktop/workers/summary-cache.cjs');
  const {summarize}=require('../shared/contracts/summary.cjs');
  const dir=mkdtempSync(join(tmpdir(),'timetrace-summary-'));
  const db=openDb(join(dir,'data/events.db'));
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
  const now=Date.now(), at=new Date(now).toISOString();
  db.prepare("INSERT INTO sync_state VALUES('confirmed_until',?)").run(at);
  db.prepare('INSERT INTO events(ts_start,ts_end,exe,window_title,url_domain) VALUES(?,?,?,?,?)')
    .run(new Date(now-12345).toISOString(),at,'sample.exe','private-title','private-domain');
  const service=createDataService(db);
  const tz=Intl.DateTimeFormat().resolvedOptions().timeZone;
  warmSummary(dir, service, localDate, summarize, false);
  const file=join(dir,'data/summary.json');
  const raw=readFileSync(file,'utf8'), entry=JSON.parse(raw);
  assert.doesNotMatch(raw,/private-|window_title|url_domain|events/);
  const last={at,ok:true};
  const read=(time=entry.created)=>readSummary(dir,tz,false,last,time);
  const current=read();
  assert.equal(current.created,entry.created);
  assert.equal(current.data.through,at);
  assert.equal(current.data.offline,false);
  assert.equal(readSummary(dir,tz,false,{at,ok:false}).data.offline,true);
  assert.equal(readSummary(dir,tz,true,last),null);
  assert.equal(readSummary(dir,tz==='UTC'?'Asia/Shanghai':'UTC',false,last),null);
  assert.equal(readSummary(dir,tz,false,{at:new Date(now-1).toISOString()}),null);
  assert.equal(read(entry.created+ttl),null);
  assert.equal(read(entry.created-1),null);
  for(const patch of [{source:'demo'}, {value:{...entry.value,date:'2001-01-01'}},
    {value:{...entry.value,hourly:['invalid']}}]) {
    writeFileSync(file,JSON.stringify({...entry,...patch}));
    assert.equal(read(),null);
  }
  writeFileSync(file,raw);
  writeFileSync(join(dir,'data/writer.dirty'),'1');
  assert.equal(read(),null);
});

test('后台同步无需预热图标，前台同步保持原有行为',async t=>{
  const db=openDb(':memory:');
  t.after(()=>db.close());
  let warmed=0;
  const s=createDataService(db,{icons:{warm(){warmed++;}},read:async()=>({windows:[],states:[],through:null})});
  await s.sync({warmIcons:false});
  assert.equal(warmed,0);
  await s.sync();
  await s.drain();
  assert.equal(warmed,1);
});

test('登录启动只允许开关，QA 隔离模式完全不调用 Windows',async ()=>{
  const fake={getLoginItemSettings(){assert.fail()},setLoginItemSettings(){assert.fail()}};
  const change=startup(fake,true,contract);
  assert.deepEqual((await change()),contract.ok({enabled:false}));
  assert.deepEqual((await change({path:'other'})),contract.error('INVALID_ARGUMENT'));
  assert.equal((await change(true)).data.enabled,true);
  assert.equal((await change()).data.enabled,true);
  assert.equal((await change(false)).data.enabled,false);
});

test('登录启动固定路径和静默参数，写后回读，异路径冲突拒绝覆盖',{skip:process.platform!=='win32'},async ()=>{
  let items=[],written;
  const fake={isPackaged:true,getLoginItemSettings:()=>({launchItems:items}),setLoginItemSettings(opts){
    written=opts;
    items=opts.openAtLogin?[{...opts,scope:'user'}]:[];
  }};
  const change=startup(fake,false,contract);
  assert.equal((await change(true)).data.enabled,true);
  assert.equal(written.path,process.execPath);
  assert.deepEqual(written.args,['--tray']);
  assert.equal((await change(false)).data.enabled,false);
  items=[{...written,scope:'user',path:'another.exe',enabled:true}];
  written=null;
  assert.equal((await change(false)).ok,false);
  assert.equal(written,null);
});


test('安装器静默参数被 Electron 省略时必须核对完整命令行', {skip:process.platform!=='win32'}, async () => {
  const path = 'C:/应用/Focus Trace/TimeTrace.exe';
  let item = {name:'FocusTrace',scope:'user',path,args:[],enabled:true};
  let exact = false, writes = 0;
  const change = startup({
    isPackaged:true, getLoginItemSettings:()=>({launchItems:item ? [item] : []}),
    setLoginItemSettings(options) {
      writes++;
      item = options.openAtLogin ? {...options,scope:'user',args:[]} : null;
    }
  },false,contract,{path,matchesRun:async exe => exe===path && exact});
  assert.equal((await change(false)).ok,false);
  assert.equal(writes,0);
  exact = true;
  assert.equal((await change()).data.enabled,true);
  assert.equal((await change(false)).data.enabled,false);
  assert.equal((await change(true)).data.enabled,true);
  item.args = ['--other'];
  assert.equal((await change(false)).ok,false);
  assert.equal(writes,2);
});

const windowPlan = require('../desktop/main/window-plan.cjs');
test('Rust 常驻界面只上报状态，手动请求和在途定时同步共用结果', async t => {
  const sent = [], saved = [];
  const job = Promise.withResolvers();
  let calls = 0, visible = false;
  t.mock.method(globalThis,'setTimeout',()=>assert.fail('界面不应另设同步定时器'));
  const plan = windowPlan({
    prefs:{automatic:true,background:false,minutes:5}, persist:p=>saved.push(p),
    visible:()=>visible, battery:()=>false, error:contract.error,
    sync:()=>{ calls++; return job.promise; },
  }, line=>sent.push(line));
  plan.gate(false);
  plan.set('minutes',1);
  visible = true;
  plan.publish();
  plan.opened();
  assert.equal(calls,0);
  assert.deepEqual(saved,[{automatic:true,background:false,minutes:1}]);
  assert.equal(sent.pop(),'opened');
  assert.deepEqual(JSON.parse(sent.pop().slice(7)),{...saved[0],blocked:false,visible:true,battery:false,lastStart:0});
  const manual = plan.run();
  assert.equal(plan.run(),manual);
  assert.equal(sent.pop(),'manual');
  // 定时命令与手动申请交错，即使完成回执迟到，也必须返回相同的结果。
  plan.receive('sync 100000 visible');
  plan.receive('sync 100001 visible');
  await Promise.resolve();
  assert.equal(calls,1);
  assert.equal(plan.status().syncing,true);
  assert.equal(plan.lastStart(),100000);
  const inFlight = plan.run();
  job.resolve({ok:true});
  await inFlight;
  assert.equal(sent.pop(),'finished');
  assert.equal(JSON.parse(sent.pop().slice(7)).lastStart,100000);
  plan.receive('join');
  assert.deepEqual(await manual,{ok:true});
  assert.equal(plan.status().next,160000);
  plan.receive('anchor 800000');
  assert.equal(plan.status().next,860000);
  visible = false;
  plan.receive('sync 860000 visible');
  assert.equal(sent.pop(),'skipped');
  assert.equal(plan.lastStart(),800000);
  await plan.close();
});
test('常驻界面拒绝暂停后迟到的同步，退出会结束等待中的手动申请',async()=>{
  const sent=[];
  const plan=windowPlan({visible:()=>true,battery:()=>true,error:contract.error,
    sync:()=>assert.fail('暂停时不应写库')},line=>sent.push(line));
  plan.gate(true);
  plan.receive('sync 100000 visible');
  assert.equal(sent.at(-1),'skipped');
  assert.deepEqual(await plan.run(),contract.error('PAUSED'));
  plan.gate(false);
  const pending=plan.run();
  await plan.close();
  assert.deepEqual(await pending,contract.error('UNAVAILABLE'));
});

test('无窗口同步跨睡眠或系统时间回拨时重新计时，普通任务保留原节奏',()=>{
  for (const minutes of [1,5,15,30]) {
    const start=100000, due=start+minutes*60000;
    assert.equal(windowPlan.anchor(start,due-1,minutes),start);
    assert.equal(windowPlan.anchor(start,due,minutes),due);
    assert.equal(windowPlan.anchor(start,due+3600000,minutes),due+3600000);
    assert.equal(windowPlan.anchor(start,start-1,minutes),start-1);
  }
});
