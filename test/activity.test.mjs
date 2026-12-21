import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, existsSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:http';
import exit from '../desktop/main/exit.cjs';
import component from '../desktop/workers/component.cjs';
import permission from '../desktop/workers/access.cjs';
import monitor from '../desktop/main/monitor.cjs';
import {openDb} from '../src/aw-importer/sync.mjs';
import {createDataService} from '../src/data-service.mjs';
import {hostName,inspectService} from '../src/aw-importer/source.mjs';
import contract from '../shared/contracts/v1.cjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'ft-onboard-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const config = join(dir,'config');
  mkdirSync(config);
  return {dir,config};
}
function installer(state='absent') {
  const calls = [];
  return {calls, async available(){return 'offline';},
    async detect(){return {state,exe:'registered'};},
    async launch(exe){calls.push(exe);},
    async verify(path){calls.push(path);},
    async install(file,args){calls.push(args);state='stopped';}};
}
test('联动模式不接管用户已有的独立实例',async()=>{
  assert.equal(exit.valid('linked'),'linked');
  const calls=[];
  const service=async stop=>{calls.push(stop);return 1;};
  assert.equal(await exit.decide('linked',async()=>({response:0}),assert.fail,service,assert.fail),true);
  assert.deepEqual(calls,[false]);
});
test('只有联动停止成功才在下次打开时恢复一次，不依赖是否记住',async t=>{
  const {config}=fixture(t);
  const id=permission.setAccess(config,true);
  const ask=async()=>({response:1,checkboxChecked:false});
  for(const mode of ['stop','ask']) {
    assert.equal(await exit.decide(mode,ask,assert.fail,async stop=>stop?0:1,()=>exit.mark(config,id)),true);
    assert.equal(exit.consume(config,id),true);
    assert.equal(exit.consume(config,id),false);
  }
  for(const state of [0,2,3]) {
    await exit.decide('stop',ask,assert.fail,async()=>state,assert.fail);
    assert.equal(exit.consume(config,id),false);
  }
  await exit.decide('keep',assert.fail,assert.fail,assert.fail,assert.fail);
  await exit.decide('stop',ask,assert.fail,async stop=>stop?2:1,assert.fail);
  await exit.decide('ask',async()=>({response:2}),assert.fail,async()=>1,assert.fail);
  assert.equal(exit.consume(config,id),false);
});
test('撤权、重新授权、损坏的恢复标记不唤起采集',t=>{
  const {config}=fixture(t);
  exit.mark(config,'one');
  assert.equal(exit.consume(config,null),false);
  exit.mark(config,'one');
  assert.equal(exit.consume(config,'two'),false);
  assert.equal(exit.consume(config,'one'),false);
  writeFileSync(join(config,'resume-watch.json'),'{');
  assert.equal(exit.consume(config,'one'),false);
});
test('恢复只允许启动已登记组件，启动前失去授权则取消',async()=>{
  const running=installer('running');
  await component.activate('start',false,null,running);
  assert.deepEqual(running.calls,[]);
  const stopped=installer('stopped');
  await component.activate('start',false,null,stopped,()=>false);
  assert.deepEqual(stopped.calls,[]);
  await component.activate('start',false,null,stopped,()=>true);
  assert.deepEqual(stopped.calls,['registered']);
  const absent=installer('absent');
  await assert.rejects(component.activate('start',false,null,absent));
  assert.deepEqual(absent.calls,[]);
});
test('重新安装只恢复官方程序，保留原授权、暂停和同步设置',async t=>{
  const {dir,config}=fixture(t), deps=installer();
  permission.setAccess(config,false);
  permission.store(config,'sync.json',{automatic:false,minutes:15});
  permission.store(config,'paused.json',true);
  await component.onboard(dir,'restore',false,'verified',deps);
  assert.equal(deps.calls.at(-1),'registered');
  assert.ok(deps.calls[1].at(-1).includes('!StartMenuEntry'));
  assert.equal(permission.access(config,dir),null);
  assert.equal(readFileSync(join(config,'paused.json'),'utf8'),'true');
  assert.deepEqual(JSON.parse(readFileSync(join(config,'sync.json'))),{automatic:false,minutes:15});
});
for(const [mode,state,replies,stopped,requests,saved,ok] of [
  ['ask',1,[2],0,[false],[],false],
  ['ask',1,[0],0,[false],['keep'],true],
  ['ask',1,[1],0,[false,true],['stop'],true],
  ['stop',1,[],0,[false,true],[],true],
  ['keep',1,[],0,[],[],true],
  ['ask',0,[],0,[false],[],true],
  ['ask',3,[],0,[false],[],true],
  ['ask',2,[0],0,[false],[],false],
  ['ask',1,[1,0],2,[false,true],[],false],
  ['stop',1,[1],2,[false,true],[],true],
]) test('退出选择、停止验证与记忆 '+[mode,state,replies,stopped].join('/'),async()=>{
  const calls=[],writes=[];
  const ask=async box=>{
    assert.ok(replies.length>0);
    assert.equal(box.buttons[box.cancelId],'取消');
    return {response:replies.shift(),checkboxChecked:true};
  };
  assert.equal(await exit.decide(mode,ask,x=>writes.push(x),async stop=>{
    calls.push(stop);
    return stop?stopped:state;
  }),ok);
  assert.deepEqual(calls,requests);
  assert.deepEqual(writes,saved);
  assert.equal(replies.length,0);
});
test('未勾选时下次仍询问，非法偏好不启用自动停止',async()=>{
  assert.equal(exit.valid('off'),'ask');
  assert.ok(await exit.decide('ask',async()=>({response:1,checkboxChecked:false}),assert.fail,async stop=>stop?0:1));
});
test('首次安装必须明确选择。示例和未知选项不访问采集程序',async t=>{
  const {dir,config}=fixture(t);
  const deps=installer();
  await component.onboard(dir,'silent',true,'file',deps);
  assert.ok(!existsSync(join(config,'access.json')));
  await component.onboard(dir,'sample',true,'file',deps);
  assert.equal(permission.access(config,dir),null);
  assert.ok(!existsSync(join(config,'sync.json')));
  assert.deepEqual(deps.calls,[]);
  assert.ok(!contract.valid('sync.control',{action:'start',path:'arbitrary'}));
  assert.ok(!contract.valid('sync.control',{action:'stop'}));
});
for (const login of [false,true]) test('首装校验、登录选项、仅启动一次 '+login,async t=>{
  const {dir,config}=fixture(t);
  const deps=installer();
  await component.onboard(dir,'install',login,'verified',deps);
  const [file,args,entry]=deps.calls;
  assert.equal(file,'verified');
  assert.ok(args.includes('/CURRENTUSER') && args.includes('/VERYSILENT'));
  assert.equal(args.at(-1),login?'/TASKS=StartMenuEntry':'/MERGETASKS=!StartMenuEntry,!desktopicon');
  assert.equal(entry,'registered');
  const token=permission.access(config,dir);
  assert.ok(token);
  assert.deepEqual(JSON.parse(readFileSync(join(config,'sync.json'))),
    {automatic:true,background:true,battery:false,minutes:5});
  await component.onboard(dir,'install',!login,'file',deps);
  assert.equal(deps.calls.length,3);
  assert.equal(permission.access(config,dir),token);
});
test('已运行、未运行、便携版与冲突均不覆盖安装',async()=>{
  for(const state of ['running','stopped','uncertain']) {
    const deps=installer(state);
    const run=component.activate('install',false,'unused',deps);
    if(state==='uncertain') await assert.rejects(run);
    else await run;
    assert.deepEqual(deps.calls,state==='stopped'?['registered']:[]);
  }
  const deps=installer();
  deps.available=async()=> 'online';
  await component.activate('install',false,'unused',deps);
  deps.available=async()=> 'unknown';
  await assert.rejects(component.activate('start',false,'unused',deps));
  assert.deepEqual(deps.calls,[]);
});
test('安装失败可重试，错误哈希不执行',async t=>{
  const {dir,config}=fixture(t);
  const path=join(dir,'invalid.exe');
  writeFileSync(path,'invalid');
  const deps=installer();
  await assert.rejects(component.onboard(dir,'install',false,path,{...deps,verify:component.verify}),/校验失败/);
  await assert.rejects(component.onboard(dir,'install',false,path,{...deps,install:async()=>{throw Error();}}));
  assert.ok(!existsSync(join(config,'access.json')));
  await component.onboard(dir,'install',false,path,deps);
  assert.ok(permission.access(config,dir));
});
test('v0.7 已准备档案保留本机模式、手动及暂停，撤权后重开仍拒绝',async t=>{
  const {dir,config}=fixture(t);
  mkdirSync(join(dir,'data'));
  writeFileSync(join(dir,'data/events.db'),'existing');
  for(const [name,value] of Object.entries({'setup.json':{},'paused.json':true,'tray.json':{sample:false},'sync.json':{automatic:false}}))
    permission.store(config,name,value);
  const deps=installer();
  await component.onboard(dir,'install',true,'unused',deps);
  assert.ok(permission.access(config,dir));
  permission.setAccess(config,false);
  assert.equal(permission.access(config,dir),null);
  assert.deepEqual(deps.calls,[]);
  assert.equal(readFileSync(join(config,'paused.json'),'utf8'),'true');
  assert.equal(JSON.parse(readFileSync(join(config,'sync.json'))).automatic,false);
});
test('授权撤回后即便立即再授权，旧响应也不能进入事务',async t=>{
  const {config,dir}=fixture(t);
  const token=permission.setAccess(config,true);
  const wait=Promise.withResolvers(), started=Promise.withResolvers();
  const source={connect:async()=>({}),watchers:async()=>[],readActivity:async()=>{
    started.resolve(); await wait.promise;
    return {windows:[],states:[],through:Date.now()};
  }};
  const db=openDb(':memory:');
  t.after(()=>db.close());
  const read=permission.guardedRead(source,()=>permission.access(config,dir)===token,AbortSignal.timeout(3000));
  const service=createDataService(db,{read});
  const job=service.sync({warmIcons:false});
  await started.promise;
  permission.setAccess(config,false);
  permission.setAccess(config,true);
  wait.resolve();
  assert.equal((await job).failure,'revoked');
  assert.equal(db.prepare("SELECT count(*) FROM sync_state WHERE key='confirmed_until'").pluck().get(),0);
});
test('同一截止点补入历史记录仍报告变化，重复读取相同事件不误报',async t=>{
  const db=openDb(':memory:');
  t.after(()=>db.close());
  const e=Date.now()-500,s=e-30000;
  const windows=[{s:s+15000,e,id:1,data:{app:'a'}}];
  const read=async()=>({windows,states:[{s,e,data:{status:'not-afk'}}],through:e});
  const service=createDataService(db,{read});
  const first=await service.sync({warmIcons:false});
  windows.unshift({s,e:s+9000,id:2,data:{app:'b'}});
  const second=await service.sync({warmIcons:false});
  assert.equal(first.at,second.at);
  assert.equal(second.changed,true);
  assert.equal((await service.sync({warmIcons:false})).changed,false);
});
test('连接检查拒绝陌生服务，合并探测，手动模式和暂停不查事件，恢复只同步一次',async t=>{
  let state='unknown',info=0,events=0,recoveries=0,enabled=true,auto=false;
  const server=createServer((req,res)=>{
    assert.equal(req.method,'GET');
    const url=new URL(req.url,'http://localhost');
    if(url.pathname.endsWith('/info')){
      info++;
      if(state==='denied') return res.writeHead(403).end();
      return res.end(JSON.stringify(state==='unknown'?{}:{hostname:'test',version:'v0.14.4',testing:true}));
    }
    if(url.pathname.endsWith('/buckets/')) return res.end(JSON.stringify({['aw-watcher-window_'+hostName]:{}}));
    events++;
    assert.equal(url.searchParams.get('limit'),'1');
    res.end(JSON.stringify([{timestamp:new Date().toISOString(),duration:1,data:{title:'SECRET'}}]));
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const address='http://127.0.0.1:'+server.address().port;
  const original=process.env.TIMETRACE_QA_AW;
  process.env.TIMETRACE_QA_AW=address;
  t.after(()=>{server.close();if(original)process.env.TIMETRACE_QA_AW=original;else delete process.env.TIMETRACE_QA_AW;});
  await assert.rejects(inspectService(address,AbortSignal.timeout(1000),true),{reason:'unknown'});
  state='denied';
  const m=monitor({root:resolve('.'),testing:true,enabled:()=>enabled,changed:()=>{},recover:()=>recoveries++,automatic:()=>auto});
  const both=await Promise.all([m.check(true),m.check(true)]);
  assert.equal(both[0].state,'denied');
  assert.equal(info,2);
  state='online';
  await m.check(true,true);
  assert.equal(events,0);
  assert.equal(recoveries,0);
  enabled=false; m.reset();
  await m.check(true,true);
  assert.equal(info,3);
  enabled=auto=true;state='denied';
  await m.check(true,true);
  state='online';
  const status=await m.check(true,true);
  assert.equal(status.afk,'missing');
  assert.ok(Number.isFinite(status.window));
  assert.ok(!JSON.stringify(status).includes('SECRET'));
  await m.check(false,true);
  assert.equal(recoveries,1);
});

test('本机 GET 只读、兼容两版接口，拒绝跳转和截断，读取过程中可以撤销', async t => {
  let mode = 'redirect';
  const paths = [];
  const server = createServer((req,res) => {
    assert.equal(req.method,'GET');
    assert.equal(req.headers['x-focustrace-check'],'1');
    paths.push(req.url);
    if (mode === 'redirect') return res.writeHead(302,{location:'/other'}).end();
    if (mode === 'fallback' && req.url === '/api/0/info') return res.writeHead(404).end();
    const body = JSON.stringify({hostname:'测试',version:'0.14.4',testing:true});
    if (mode === 'partial') {
      res.writeHead(200,{'content-length':Buffer.byteLength(body)+1,connection:'close'});
      return res.end(body);
    }
    if (mode === 'stall') return res.write('{');
    res.end(body);
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close(); server.closeAllConnections();});
  const address = 'http://127.0.0.1:'+server.address().port;
  const check = () => inspectService(address,AbortSignal.timeout(2000),false);
  await assert.rejects(check(),{reason:'unknown'});
  assert.deepEqual(paths,['/api/0/info']);
  mode='fallback';
  assert.equal((await check()).state,'online');
  assert.deepEqual(paths.slice(-2),['/api/0/info','/api/1/info']);
  mode='partial';
  await assert.rejects(check(),{reason:'unavailable'});
  mode='stall';
  const seen=once(server,'request');
  const controller=new AbortController();
  const pending=inspectService(address,controller.signal,false);
  await seen;
  controller.abort();
  await assert.rejects(pending,{name:'AbortError'});
  server.close();
  await once(server,'close');
  await assert.rejects(check(),{reason:'offline'});
});

test('超时异常使用数字代码时仍然返回可呈现的失败状态',async t=>{
  const db=openDb(':memory:');
  t.after(()=>db.close());
  const service=createDataService(db,{read:async()=>{throw new DOMException('timeout','TimeoutError');}});
  const result=await service.sync({warmIcons:false});
  assert.equal(result.failure,'read');
  assert.equal(result.at,null);
});
