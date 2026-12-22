import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import createData from '../desktop/main/data.cjs';
import { desktopLaunch } from '../desktop/main/platform.cjs';
import register from '../desktop/ipc/index.cjs';
import { entry } from '../desktop/main/assets.cjs';
import contract from '../shared/contracts/v1.cjs';

const resourcesPath = resolve('fixture','bin','win-unpacked','resources');
const appData = resolve('fixture','Application Support');
function launch(platform, isPackaged, env = {}) {
  const app = {
    isPackaged, getAppPath:()=>join(resourcesPath,'app.asar'),
    getPath(name) {
      assert.equal(name,'appData');
      assert.equal(platform,'darwin');
      return appData;
    },
  };
  return desktopLaunch({platform, app, env, resourcesPath});
}

test('Mac 启动忽略 Windows 管道与旧目录，正式、开发和 QA 档案独立',()=>{
  const qa = 'a'.repeat(32);
  const installed = launch('darwin', true, {TIMETRACE_RESIDENT_PIPE:'ignored'});
  const dev = launch('darwin', false);
  const sample = launch('darwin', true, {TIMETRACE_QA:qa});
  for (const item of [installed,dev,sample]) {
    assert.equal(item.launcher,undefined);
    assert.equal(item.pipe,undefined);
    assert.equal(item.managedRecording,false);
    assert.equal(item.macOS,true);
    assert.equal(item.helper,'');
    assert.doesNotMatch(item.icon,/\.ico$/i);
  }
  assert.equal(installed.profile,join(appData,'FocusTrace'));
  assert.equal(dev.profile,join(appData,'FocusTrace-Dev041'));
  assert.equal(sample.profile,join(appData,'TimeTrace-QA-'+qa));
  assert.equal(sample.config,sample.profile);
  assert.equal(installed.config,join(installed.profile,'config'));
  assert.equal(launch('darwin',true,{TIMETRACE_QA:'../bad'}).testing,false);
});

test('Windows 正式入口、常驻管道、助手、旧档案及 QA 约定不变',()=>{
  const env = {LOCALAPPDATA:resolve('fixture','Local')};
  assert.deepEqual(launch('win32',true,env),{launcher:join(resourcesPath,'../../FocusTrace.exe')});
  const installed = launch('win32',true,{...env,TIMETRACE_RESIDENT_PIPE:'pipe'});
  assert.equal(installed.pipe,'pipe');
  assert.equal(installed.profile,join(env.LOCALAPPDATA,'FocusTrace'));
  assert.equal(installed.config,join(installed.profile,'config'));
  assert.equal(installed.helper,join(resourcesPath,'WindowsIcons.exe'));
  assert.equal(installed.icon,join(resourcesPath,'FocusTrace.ico'));
  assert.equal(installed.managedRecording,true);
  assert.equal(installed.macOS,false);
  const dev = launch('win32',false,env);
  assert.equal(dev.profile,join(env.LOCALAPPDATA,'FocusTrace-Dev041'));
  assert.equal(dev.helper,resolve('node_modules/.cache/timetrace/WindowsIcons.exe'));
  const id = 'b'.repeat(32);
  const qa = launch('win32',true,{...env,TIMETRACE_QA:id});
  assert.equal(qa.launcher,undefined);
  assert.equal(qa.config,join(env.LOCALAPPDATA,'TimeTrace-QA-'+id));
  assert.equal(qa.managedRecording,true);
});

function fixture(t) {
  const profile = mkdtempSync(join(tmpdir(), 'focustrace-platform-'));
  const config = join(profile, 'config');
  mkdirSync(config);
  t.after(() => rmSync(profile, { recursive:true, force:true }));
  const requests = [];
  let worker;
  const utilityProcess = {
    fork() {
      const child = new EventEmitter();
      child.postMessage = ({id, method, input}) => {
        if (method === 'close') return queueMicrotask(() => child.emit('exit'));
        requests.push(method);
        if (method === 'cancel') return;
        const reply = data => child.emit('message', {id, result:contract.ok(data)});
        if (method === 'sync.getStatus') queueMicrotask(() => reply({at:null}));
        else if (method === 'sync.run') child.pending = {reply, input};
        else assert.fail(method);
      };
      worker = child;
      return child;
    },
  };
  // 只推进显式触发的操作，禁用后台计时和真实读取。
  t.mock.timers.enable({apis:['setTimeout','Date'], now:Date.UTC(2026,11,22)});
  const start = (platform = 'darwin') => {
    const data = createData({
      profile, config, root:resolve('.'), helper:'', contract, testing:false, resident:null,
      managedRecording:launch(platform,false,{LOCALAPPDATA:profile}).managedRecording, utilityProcess,
      loadSource:async()=>({async inspectService() {
        requests.push('inspect');
        throw Object.assign(Error('fixture'),{reason:'offline'});
      }}),
      visible:()=>true, powerMonitor:{isOnBatteryPower:()=>false},
      changed() {}, completed() {},
    });
    data.sample(false);
    return data;
  };
  const token = () => JSON.parse(readFileSync(join(config,'access.json'),'utf8')).token;
  return { profile, config, start, token, requests, pending:()=>worker.pending };
}
const control = (data, action) => data.request('sync.control',{action});

for (const [platform,sample,expected] of [['win32',false,true],['win32',true,false],['darwin',false,false]]) {
  test(`${platform} 无常驻进程，旧${sample?'示例':'本机'}档案的读取许可与停止记录策略`,async t=>{
    const f = fixture(t);
    mkdirSync(join(f.profile,'data'));
    writeFileSync(join(f.profile,'data/events.db'),'');
    writeFileSync(join(f.config,'tray.json'),JSON.stringify({sample}));
    writeFileSync(join(f.config,'recording.json'),JSON.stringify({mode:'linked',stopped:true}));
    const data = f.start(platform);
    assert.equal(data.authorized(),expected);
    assert.equal(!!f.token(),expected);
    assert.equal(data.recording()?.stopped,platform==='win32' ? true : undefined);
    assert.deepEqual(await data.request('sync.run',{}),contract.error('PAUSED'));
    assert.deepEqual(f.requests,[]);
    await data.close();
  });
}

test('Mac 非 QA 入口无 Windows 宿主也可授权、重开、撤权和重新授权',async t=>{
  const f = fixture(t);
  let data = f.start();
  assert.equal(data.authorized(),false);
  assert.equal((await control(data,'grant')).data.authorized,true);
  const first = f.token();
  assert.ok(first);
  await data.close();
  data = f.start();
  assert.equal(data.authorized(),true);
  assert.equal(f.token(),first);
  assert.equal((await control(data,'revoke')).data.authorized,false);
  assert.equal(f.token(),null);
  assert.equal((await control(data,'grant')).data.authorized,true);
  assert.notEqual(f.token(),first);
  assert.equal(existsSync(join(f.config,'recording.json')),false);
  await data.close();
});

test('Mac 已有空库也不自动授权，不加载 Windows 记录设置，离线不探测组件', async t=>{
  const f = fixture(t);
  mkdirSync(join(f.profile,'data'));
  writeFileSync(join(f.profile,'data/events.db'),'');
  writeFileSync(join(f.config,'recording.json'),'invalid Windows policy');
  const data = f.start();
  assert.equal(f.token(),null);
  assert.equal((await data.request('sync.run',{})).error.code,'PAUSED');
  await data.check(true);
  assert.deepEqual(f.requests,[]);
  for (const action of ['start','install']) assert.deepEqual(await control(data,action),contract.error('FORBIDDEN'));
  for (const action of ['background','login','linked','stop','resume'])
    assert.deepEqual(await data.changeMode(action),contract.error('FORBIDDEN'));
  await control(data,'grant');
  const state = await data.check(true);
  assert.equal(state.state,'offline');
  assert.equal(state.installation,undefined);
  assert.deepEqual(f.requests,['sync.getStatus','inspect']);
  await data.close();
});

test('Mac 写入授权失败时不启用读取，不触发同步', async t=>{
  const f = fixture(t);
  mkdirSync(join(f.config,'access.json'));
  const data = f.start();
  await assert.rejects(control(data,'grant'));
  assert.equal(data.authorized(),false);
  await data.check(true);
  assert.deepEqual(f.requests,[]);
  await data.close();
});

test('Mac 撤权时取消在途同步，再次授权后丢弃旧结果，新缺口仍能确认', async t=>{
  const f = fixture(t), data = f.start();
  await control(data,'grant');
  const job = data.request('sync.run',{});
  await Promise.resolve();
  const old = f.pending();
  assert.equal(old.input.token,f.token());
  await control(data,'revoke');
  assert.ok(f.requests.includes('cancel'));
  await control(data,'grant');
  assert.notEqual(f.token(),old.input.token);
  old.reply({at:'2026-12-21T00:00:00Z',ok:true});
  assert.deepEqual(await job,contract.error('FORBIDDEN'));
  assert.equal((await data.request('sync.getStatus',{})).data.confirmedThroughMs,null);
  const next = data.request('sync.run',{});
  await Promise.resolve();
  f.pending().reply({at:'2026-12-22T00:00:00Z',missing:1,channels:{gapId:'one'}});
  assert.equal((await next).data.sync.missing,1);
  assert.equal((await data.changeMode('acknowledge')).data.sync.acknowledged,1);
  await data.close();
});

test('只读模式确认缺口只隐藏本次提示，继续同步，遇到新缺口重新提示', async t=>{
  const f = fixture(t), data = f.start();
  await control(data,'grant');
  async function sync(gapId) {
    const job = data.request('sync.run',{});
    await Promise.resolve();
    f.pending().reply({at:'2026-12-22T00:00:00Z',missing:1,channels:{gapId}});
    return (await job).data.sync;
  }
  assert.equal((await sync('one')).missing,1);
  assert.equal(data.quality(),'gap');
  assert.equal((await data.changeMode('acknowledge')).ok,true);
  const same = await sync('one');
  assert.equal(same.missing,0);
  assert.equal(same.acknowledged,1);
  assert.equal(data.quality(),null);
  const changed = await sync('two');
  assert.equal(changed.missing,1);
  assert.equal(changed.acknowledged,undefined);
  assert.equal(data.quality(),'gap');
  assert.equal(f.requests.filter(method=>method==='sync.run').length,3);
  await data.close();
});

function handlers(managedRecording) {
  const frame = {url:entry};
  const win = {webContents:{mainFrame:frame}};
  const event = {sender:win.webContents,senderFrame:frame};
  const calls = [], map = new Map();
  const ipc = {on(){},handle:(method,fn)=>map.set(method,fn)};
  const data = {request:(method,input)=>calls.push([method,input])};
  const tray = {mode:action=>calls.push(action), demo:()=>false, release(){},
    actions:{pause:value=>calls.push(value)}};
  register(contract,()=>win,()=>{},data,tray,null,managedRecording,ipc);
  return {calls, send:(method,arg,override)=>map.get(method)({...event,...override},arg)};
}

test('Mac IPC 拒绝组件管理及非主帧请求，允许暂停、恢复、授权和缺口确认',async()=>{
  const {send,calls} = handlers(false);
  const forbidden = contract.error('FORBIDDEN');
  for (const action of [undefined,'background','linked','login','stop','resume'])
    assert.deepEqual(await send('window.recording',action),forbidden);
  for (const action of ['start','install'])
    assert.deepEqual(await send('sync.control',{action}),forbidden);
  assert.deepEqual(await send('sync.control',{action:'grant'},{senderFrame:{url:entry}}),forbidden);
  assert.deepEqual(await send('window.recording','acknowledge',{sender:{}}),forbidden);
  assert.deepEqual(await send('sync.control',{action:'grant',extra:1}),contract.error('INVALID_ARGUMENT'));
  assert.deepEqual(calls,[]);
  await send('window.recording','acknowledge');
  for (const action of ['pause','resume','grant','revoke']) await send('sync.control',{action});
  assert.deepEqual(calls,['acknowledge',true,['sync.getStatus',{}],false,['sync.getStatus',{}],
    ['sync.control',{action:'grant'}],['sync.control',{action:'revoke'}]]);
});

test('Windows IPC 按原约定转交合法请求，测试只记录动作，不执行系统操作',async()=>{
  const {send,calls} = handlers(true);
  const actions = [undefined,'background','linked','login','stop','resume','acknowledge'];
  for (const action of actions) await send('window.recording',action);
  for (const action of ['start','install']) await send('sync.control',{action});
  assert.deepEqual(calls,[...actions,['sync.control',{action:'start'}],['sync.control',{action:'install'}]]);
});

test('只读预加载桥不暴露记录模式，也不会发送组件控制请求',async()=>{
  const calls = [];
  let api;
  const electron = {contextBridge:{exposeInMainWorld:(_,value)=>{api=value;}},
    ipcRenderer:{invoke:(...args)=>calls.push(args)}};
  runInNewContext(readFileSync('desktop/preload/index.cjs','utf8'), {
    require:()=>electron, process:{argv:['--timetrace-local']}, window:{addEventListener(){}},
  });
  assert.equal(api.desktop.recording,undefined);
  assert.equal(api.desktop.managedRecording,false);
  for (const action of ['start','install']) assert.equal((await api.sync.control({action})).error.code,'FORBIDDEN');
  await api.desktop.acknowledgeGap();
  assert.deepEqual(calls,[['window.recording','acknowledge']]);
});
