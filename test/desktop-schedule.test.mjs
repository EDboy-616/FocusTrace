import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setImmediate as flush } from 'node:timers/promises';
import createData from '../desktop/main/data.cjs';
import { setAccess } from '../desktop/workers/access.cjs';
import contract from '../shared/contracts/v1.cjs';

const minute = 60000;
const now = Date.parse('2026-12-21T23:59:30Z');
const iso = ms => new Date(ms).toISOString();

// 注入时钟、窗口状态和可控制回复顺序的数据进程。开窗与电源事件走正式入口。
function fixture(t, prefs = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'focustrace-clock-'));
  const config = join(profile, 'config');
  mkdirSync(config);
  t.after(() => rmSync(profile, {recursive:true,force:true}));
  setAccess(config,true);
  const file = join(config,'sync.json');
  writeFileSync(file,JSON.stringify({automatic:true,background:true,minutes:1,...prefs}));
  t.mock.timers.enable({apis:['Date','setTimeout'],now});
  const calls = [], updates = [];
  let child, data;
  const f = {
    visible:true, battery:false, at:null, calls, updates,
    prefs:()=>JSON.parse(readFileSync(file,'utf8')),
    syncs:()=>calls.filter(c=>c.method==='sync.run'),
    crash:()=>child.emit('exit',1),
    tick:async ms=>{t.mock.timers.tick(ms); await flush();},
    start({managedRecording=false} = {}) {
      data = createData({
        profile, config, root:resolve('.'), helper:'', contract, testing:false,
        managedRecording, resident:null, visible:()=>f.visible,
        powerMonitor:{isOnBatteryPower:()=>f.battery},
        utilityProcess:{fork(){
          child = new EventEmitter();
          const current = child;
          current.postMessage = ({id,method,input})=>{
            const reply = result=>current.emit('message',{id,result});
            calls.push({method,input,reply});
            if (method==='close') queueMicrotask(()=>current.emit('exit',0));
            if (method==='sync.getStatus') queueMicrotask(()=>reply(contract.ok({at:f.at,ok:null})));
          };
          return current;
        }},
        loadSource:async()=>({inspectService:async()=>({state:f.online?'online':'offline'})}),
        completed:result=>updates.push(result),changed(){},
      });
      data.sample(false);
      return data;
    },
    async finish(result={at:iso(Date.now()),ok:true}) {
      f.at=result.at;
      f.syncs().at(-1).reply(contract.ok(result));
      // 主进程等同步 Promise 收尾后再用 setImmediate 发布窗口通知。
      await flush();
      await flush();
    },
  };
  return f;
}

test('Windows 无常驻进程时仍由前台请求触发同步，不复用或改写独立入口的排期', async t=>{
  const f=fixture(t,{background:false,lastStart:now-1000});
  const before=f.prefs();
  const data=f.start({managedRecording:true});
  data.refreshOnOpen();
  data.visibilityChanged();
  data.power('resume');
  await f.tick(0);
  assert.equal(f.syncs().length,0);
  const job=data.request('sync.visible',{});
  await f.tick(0);
  assert.equal(f.syncs().length,1);
  await f.finish();
  const status=(await job).data;
  assert.equal(status.recording.authorized,true);
  assert.equal(status.sync.authorized,undefined);
  assert.deepEqual(f.prefs(),before);
  await data.close();
});

test('独立调度：开窗、定时、手动、跨日唤醒共用一轮，关窗仍按偏好运行', async t=>{
  const f=fixture(t), data=f.start();
  data.power('suspend');
  await f.tick(9*60*minute);
  assert.equal(f.syncs().length,0);
  data.power('resume');
  data.refreshOnOpen();
  data.visibilityChanged();
  const manual=data.request('sync.run',{});
  await f.tick(0);
  assert.equal(f.syncs().length,1);
  await f.finish();
  assert.ok((await manual).ok);
  assert.equal(f.updates.length,1);
  f.visible=false;
  data.visibilityChanged();
  await f.tick(minute-1);
  assert.equal(f.syncs().length,1);
  await f.tick(1);
  assert.equal(f.syncs().length,2);
  assert.equal(f.syncs()[1].input.silent,true);
  await f.finish();
  await data.close();
});

for (const mode of ['前台限定','电池限制']) {
  test('独立调度：'+mode+'下隐藏不读，重新显示和可见时唤醒立即补到期任务', async t=>{
    const f=fixture(t,{background:mode==='电池限制'});
    f.battery=mode==='电池限制';
    f.visible=false;
    const data=f.start();
    data.refreshOnOpen();
    // 页面在隐藏前发出的轮询可能晚于窗口隐藏事件抵达。
    assert.ok((await data.request('sync.visible',{})).ok);
    await f.tick(3*minute);
    assert.equal(f.syncs().length,0);
    f.visible=true;
    data.visibilityChanged();
    await flush();
    assert.equal(f.syncs().length,1);
    await f.finish();
    data.power('suspend');
    await f.tick(3*minute);
    data.power('resume');
    data.refreshOnOpen();
    await flush();
    assert.equal(f.syncs().length,2);
    await f.finish();
    await data.close();
  });
}

test('独立调度：关闭自动时只允许手动，暂停允许在途写完，恢复不重复，下轮退出等收尾', async t=>{
  const f=fixture(t,{automatic:false}), data=f.start();
  data.refreshOnOpen();
  data.power('resume');
  await f.tick(2*minute);
  assert.equal(f.syncs().length,0);
  const job=data.request('sync.run',{});
  await flush();
  data.pause(true);
  await f.finish();
  assert.ok((await job).ok);
  await data.request('sync.setPreferences',{key:'automatic',value:true});
  data.power('resume');
  await f.tick(2*minute);
  assert.equal((await data.request('sync.run',{})).error.code,'PAUSED');
  assert.equal(f.syncs().length,1);
  data.pause(false);
  data.refreshOnOpen();
  await f.tick(0);
  assert.equal(f.syncs().length,2);
  const close=data.close();
  assert.equal(f.calls.at(-1).method,'sync.run');
  await f.finish();
  await close;
  assert.equal(f.calls.at(-1).method,'close');
  await f.tick(2*minute);
  assert.equal(f.syncs().length,2);
});

test('独立调度：重开保留排期，进度取数据库，未到期不补跑，过期只追赶一次',async t=>{
  const f=fixture(t);
  let data=f.start();
  await f.tick(0);
  await f.finish();
  await data.close();
  assert.equal(f.prefs().lastStart,now);
  assert.equal(f.prefs().lastSync,undefined);
  f.at=iso(now-2*minute);
  await f.tick(40000);
  data=f.start();
  data.refreshOnOpen();
  const status=(await data.request('sync.getStatus',{})).data;
  assert.equal(status.sync.at,f.at);
  assert.equal(status.next,now+minute);
  await data.request('sync.setPreferences',{key:'battery',value:true});
  assert.equal(f.prefs().lastStart,now);
  await f.tick(19999);
  assert.equal(f.syncs().length,1);
  await f.tick(1);
  await f.finish();
  await data.close();
  await f.tick(3*minute);
  data=f.start();
  data.refreshOnOpen();
  data.power('resume');
  await f.tick(0);
  assert.equal(f.syncs().length,3);
  await f.finish();
  await data.close();
});

test('独立调度：重连触发一次补读，跨休眠的在途任务不会在唤醒后重复',async t=>{
  const f=fixture(t), data=f.start();
  await f.tick(0);
  await f.finish({ok:false,failure:'offline',at:iso(now-minute)});
  await data.check();
  f.online=true;
  await f.tick(1500);
  await data.check();
  await flush();
  assert.equal(f.syncs().length,2);
  data.power('suspend');
  await f.tick(minute+1000);
  data.power('resume');
  await f.finish();
  await f.tick(0);
  assert.equal(f.syncs().length,2);
  assert.equal(f.updates.at(-1).data.next,Date.now()+minute);
  assert.equal(f.updates.at(-1).data.confirmedThroughMs,Date.now());
  await data.close();
});

test('独立调度：备份等已有查询结束，失败后放行等待读取和到期同步',async t=>{
  const f=fixture(t), data=f.start();
  const read=data.request('storage.inspect',{});
  const backup=data.request('storage.backup',{});
  const status=data.request('sync.getStatus',{});
  await f.tick(0);
  assert.deepEqual(f.calls.map(c=>c.method),['storage.inspect']);
  f.calls[0].reply(contract.ok({icons:0}));
  assert.ok((await read).ok);
  await flush();
  assert.deepEqual(f.calls.map(c=>c.method),['storage.inspect','storage.backup']);
  f.calls[1].reply(contract.error('DATA_UNAVAILABLE'));
  assert.equal((await backup).ok,false);
  assert.ok((await status).ok);
  await f.tick(0);
  assert.equal(f.syncs().length,1);
  await f.finish();
  await data.close();
});

test('独立调度：同步中恢复等待写入收尾，阻止重叠操作，从恢复库回读并恢复排期',async t=>{
  const f=fixture(t), data=f.start();
  await f.tick(0);
  const restore=data.request('storage.restore',{name:'fixture'});
  await flush();
  assert.deepEqual(f.calls.map(c=>c.method),['sync.run']);
  assert.equal((await data.request('storage.backup',{})).ok,false);
  await f.finish();
  const task=f.calls.at(-1);
  assert.equal(task.method,'storage.restore');
  await f.tick(minute+1);
  data.power('resume');
  assert.equal((await data.request('sync.run',{})).ok,false);
  assert.equal(f.syncs().length,1);
  f.at=iso(now-minute);
  task.reply(contract.ok({confirmedUntil:f.at}));
  assert.ok((await restore).ok);
  assert.equal((await data.request('sync.getStatus',{})).data.sync.at,f.at);
  await f.tick(0);
  assert.equal(f.syncs().length,2);
  await f.finish();
  await data.close();
});

test('独立调度：进程退出结束在途请求，重读实际断点后可继续同步',async t=>{
  const f=fixture(t), data=f.start();
  await f.tick(0);
  await f.finish();
  const job=data.request('sync.run',{});
  const read=data.request('records.getDay',{});
  await flush();
  f.crash();
  assert.deepEqual(await job,contract.error('DATA_UNAVAILABLE'));
  assert.deepEqual(await read,contract.error('DATA_UNAVAILABLE'));
  f.at=iso(now+1000);
  assert.equal((await data.request('sync.getStatus',{})).data.sync.at,f.at);
  const next=data.request('sync.run',{});
  await flush();
  await f.finish();
  assert.ok((await next).ok);
  await data.close();
});
