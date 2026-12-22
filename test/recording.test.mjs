import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import recording from '../desktop/workers/recording.cjs';

function fixture(t, owner='') {
  const config=mkdtempSync(join(tmpdir(),'ft-mode-'));
  t.after(()=>rmSync(config,{recursive:true,force:true}));
  let installed='linked', granted=true;
  const calls=[];
  const api=recording.create({
    config,authorized:()=>granted,
    resident:{
      linked:()=>owner==='linked',
      stopLinked(){assert.equal(owner,'linked');owner='';},
      async startLinked(){assert.equal(owner,'');owner='linked';return true;},
    },
    available:async()=>owner?'online':'offline',
    detect:async()=>({state:owner?'running':'stopped'}),
    command:async action=>{
      calls.push(action);
      if(action==='query') return owner==='task'?'running':installed;
      if(action==='start') {
        assert.equal(installed,'background');
        assert.equal(owner,'');
        owner='task';
      } else {
        installed=action;
        if(action!=='background' && owner==='task') owner='';
      }
    },
  });
  return {api,config,calls,active:()=>[installed,owner],revoke(){granted=false;}};
}

test('三种模式切换串行生效，停止与恢复单独保存，撤权不再启动',async t=>{
  const f=fixture(t);
  assert.equal(f.api.status().mode,'background');
  await f.api.change('background');
  assert.deepEqual(f.active(),['background','task']);
  await f.api.open();
  assert.equal(f.calls.filter(c=>c==='start').length,1);
  await f.api.change('linked');
  assert.deepEqual(f.active(),['linked','linked']);
  await f.api.change('login');
  assert.deepEqual(f.active(),['login','linked']);
  await f.api.change('stop');
  assert.deepEqual(f.active(),['off','']);
  await f.api.change('background');
  assert.deepEqual(recording.load(f.config),{mode:'background',stopped:true});
  await f.api.change('resume');
  assert.deepEqual(f.active(),['background','task']);
  await Promise.all(['linked','background','login'].map(m=>f.api.change(m)));
  assert.deepEqual(f.active(),['login','linked']);
  f.revoke();
  await f.api.change('permission');
  assert.deepEqual(f.active(),['off','']);
  await assert.rejects(f.api.change('resume'));
});

test('已运行的独立实例不接管、不关闭，未知模式不执行系统操作',async t=>{
  const f=fixture(t,'external');
  await assert.rejects(f.api.change('other'));
  assert.deepEqual(f.calls,[]);
  for(const m of ['login','linked','background','stop']) {
    await f.api.change(m);
    assert.equal(f.active()[1],'external');
  }
  assert.ok(!f.calls.includes('start'));
});

test('安装时复用外部实例，外部退出后首次打开补建独立任务',async t=>{
  const f=fixture(t);
  await f.api.open();
  assert.deepEqual(f.active(),['background','task']);
});

test('旧版桥接登录偏好，干净档案默认后台记录，禁用的任务不重启',()=>{
  assert.equal(recording.migrate({},'linked',true).mode,'background');
  assert.equal(recording.migrate({exitMode:'linked'},'linked',false).mode,'linked');
  assert.equal(recording.migrate({exitMode:'linked'},'login',false).mode,'login');
  assert.equal(recording.migrate({},'disabled',false).stopped,true);
});
