import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createUpdates,latest,newer} from '../desktop/main/updates.cjs';

const bytes = Buffer.from('synthetic installer');
const name = 'FocusTrace-Setup-0.10.0-win-x64.exe';
const asset = {name,state:'uploaded',size:bytes.length,digest:'sha256:'+createHash('sha256').update(bytes).digest('hex')};
const release = {draft:false,prerelease:false,tag_name:'v0.10.0',assets:[asset]};
const github = 'https://api.github.com/repos/EDboy-616/FocusTrace/releases/latest';
const download = 'https://github.com/EDboy-616/FocusTrace/releases/download/v0.10.0/'+name;
const cdn = 'https://release-assets.githubusercontent.com/path';

async function fixture(t) {
  const profile = await mkdtemp(join(tmpdir(),'ft-updates-'));
  t.after(()=>rm(profile,{recursive:true,force:true,maxRetries:3}));
  const f = {dir:join(profile,'updates'),calls:[],starts:[],states:[],time:Date.now(),release,cdn,bytes};
  f.open = (current='0.9.5')=>createUpdates({
    profile,current,notify:s=>f.states.push(s),now:()=>f.time,start:async path=>f.starts.push(path),
    request:async(url,options)=>{
      f.calls.push(url);
      if (url===github) {
        assert.equal(options.redirect,'error');
        return Response.json(f.release);
      }
      assert.equal(options.redirect,'manual');
      if (url===download) return Response.redirect(f.cdn);
      assert.equal(url,cdn);
      return new Response(f.bytes);
    },
  });
  f.service = f.open();
  return f;
}

test('按数字比较三段正式版，拒绝降级、预发布和不完整安装包',async()=>{
  assert.equal(newer('0.10.0','0.9.20'),true);
  for (const v of ['0.9.4','0.9.5','0.9.6-beta','0.10','../1.0.0','1.00.0'])
    assert.equal(newer(v,'0.9.5'),false);
  assert.equal(await latest('1.0.0',async()=>Response.json(release)),null);
  for (const patch of [{draft:true},{prerelease:true},{tag_name:'v1.0.1-rc.1'},{assets:[]},
    ...[{digest:null},{name:name+'.sha256'},{state:'new'},{size:2**31}].map(p=>({assets:[{...asset,...p}]}))])
    await assert.rejects(latest('0.9.5',async()=>Response.json({...release,...patch})));
});

test('自动检查限频、保存开关，关闭后允许手动检查，检查不下载',async t=>{
  const f = await fixture(t);
  const {run} = f.service;
  await Promise.all([run('due'),run('due')]);
  assert.equal((await run('state')).phase,'available');
  await f.open().run('due');
  assert.deepEqual(f.calls,[github]);
  await run('automatic',false);
  f.time+=86400000;
  const next = f.open();
  assert.equal((await next.run('due')).automatic,false);
  assert.deepEqual(f.calls,[github]);
  await next.run('check');
  assert.deepEqual(f.calls,[github,github]);
  await next.run('automatic',true);
  f.time+=86400000;
  await next.run('due');
  assert.deepEqual(f.calls,[github,github,github]);
});

test('下载、重开后再校验、明确重启、升级后清理缓存',async t=>{
  const f = await fixture(t);
  await f.service.run('check');
  await Promise.all([f.service.run('download'),f.service.run('download')]);
  assert.deepEqual(f.calls,[github,download,cdn]);
  assert.deepEqual(f.starts,[]);
  assert.ok(f.states.some(s=>s.phase==='downloading' && s.percent===100));
  const file = join(f.dir,name);
  assert.deepEqual(await readFile(file),bytes);
  const next = f.open();
  assert.equal((await next.run('install')).phase,'cached');
  assert.deepEqual(f.starts,[]);
  assert.equal((await next.run('download')).phase,'ready');
  assert.deepEqual(f.calls,[github,download,cdn,github]);
  await Promise.all([next.run('install'),next.run('install')]);
  assert.deepEqual(f.starts,[file]);
  assert.equal((await f.open('0.10.0').run('state')).version,null);
  assert.deepEqual(await readdir(f.dir),['release.json']);
});

test('拒绝外部重定向、下载篡改、截断和已校验后被替换的文件',async t=>{
  const f = await fixture(t);
  const {run} = f.service;
  await run('check');
  f.cdn='https://release-assets.githubusercontent.com.example.org/a';
  assert.equal((await run('download')).phase,'downloadFailed');
  assert.deepEqual(f.calls,[github,download]);
  f.cdn=cdn;
  for (const bad of [Buffer.alloc(bytes.length),bytes.subarray(1),Buffer.concat([bytes,bytes])]) {
    f.bytes=bad;
    assert.equal((await run('download')).phase,'checksum');
    assert.deepEqual(await readdir(f.dir),['release.json']);
  }
  f.bytes=bytes;
  assert.equal((await run('download')).phase,'ready');
  await writeFile(join(f.dir,name),Buffer.alloc(bytes.length));
  assert.equal((await run('install')).phase,'checksum');
  assert.deepEqual(f.starts,[]);
});

test('取消下载清理临时文件，网络错误不显示已是最新版',async t=>{
  const f = await fixture(t);
  const {run} = f.service;
  await run('check');
  f.bytes=new ReadableStream({start(c){c.enqueue(bytes.subarray(0,4));}});
  const job=run('download');
  await new Promise(resolve=>setImmediate(resolve));
  await run('cancel');
  assert.equal((await job).phase,'available');
  assert.deepEqual(await readdir(f.dir),['release.json']);
  f.release=null;
  assert.equal((await run('check')).phase,'checkFailed');
  assert.deepEqual(f.starts,[]);
});
