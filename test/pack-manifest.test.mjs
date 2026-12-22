import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { createManifest, mainHTML, rawSync } from '../desktop/tools/pack-manifest.cjs';
import { verifyContents } from '../desktop/tools/verify-pack.cjs';
import { filesFor } from '../desktop/main/assets.cjs';

const source = path=>readFileSync(new URL('../'+path,import.meta.url));
const sync = source('src/aw-importer/sync.mjs');
const mac = {platform:'darwin',arch:'arm64',purpose:'release'};

// 单测只构造文件头，不依赖另一平台的工具链。check-pack.mjs 另验实际预编译件。
function header({platform,arch}) {
  const bytes = Buffer.alloc(128);
  if (platform==='win32') {
    bytes.write('MZ');
    bytes.writeUInt32LE(64,60);
    bytes.write('PE',64);
    bytes.writeUInt16LE(0x8664,68);
  } else {
    bytes.writeUInt32LE(0xfeedfacf);
    bytes.writeUInt32LE(arch==='arm64'?0x0100000c:0x01000007,4);
  }
  return bytes;
}

function fixture(options=mac) {
  const plan = createManifest(options);
  const files = new Map([['package.json',source('desktop/package.json')],['LICENSE.FocusTrace.txt',source('LICENSE')],
    [plan.asarUnpack[0],header(plan)]]);
  for (const group of plan.files.filter(item=>typeof item!=='string')) {
    for (const file of group.filter) {
      const path = posix.join(group.to,file);
      let content = source(/^(design|src|shared)\//.test(path) ? path : 'desktop/'+path);
      if (path==='design/today-v4.html' && group.from==='dist/renderer')
        content = Buffer.from(mainHTML(content.toString(),plan));
      assert.ok(!files.has(path),path);
      files.set(path,content);
    }
  }
  return {plan,files};
}

for (const [platform,arch] of [['win32','x64'],['darwin','arm64'],['darwin','x64']]) {
  for (const purpose of ['qa','release']) test('桌面清单 '+platform+'-'+arch+' '+purpose+' 的运行模块、原始导入器与页面依赖',()=>{
    const {plan,files} = fixture({platform,arch,purpose});
    verifyContents(plan,files,sync);
    assert.equal(rawSync,'src/aw-importer/sync.mjs');
    assert.ok(!plan.runtime.includes(rawSync));
    assert.deepEqual(plan.files.find(g=>g.from==='../src').filter,['aw-importer/sync.mjs']);
    assert.ok(plan.files.includes('!node_modules/better-sqlite3/prebuilds/!('+platform+'-'+arch+'.node)'));
    assert.equal(files.has('design/sample.js'),purpose==='qa');
    assert.equal(files.has('design/assets/focustrace.png'),platform==='darwin');
    assert.equal(files.has('design/assets/timetrace.ico'),platform==='win32');
    for (const path of ['main/index.cjs','main/platform.cjs','ipc/index.cjs','preload/index.cjs','preload/quick.cjs',
      'workers/data.cjs','workers/access.cjs','workers/storage.cjs','workers/protect.cjs','workers/summary-cache.cjs',
      'shared/contracts/v1.cjs','shared/contracts/summary.cjs','src/schedule.cjs','src/data-service.mjs'])
      assert.ok(files.has(path),path);
    for (const file of plan.runtime.concat(rawSync)) {
      const code = files.get(file).toString();
      for (const [,ref] of code.matchAll(/(?:require\(|\bfrom\s+)['"](\.[^'"]+\.[cm]?js)['"]/g)) {
        const path = posix.join(posix.dirname(file),ref);
        if (platform==='darwin' && ['main/updates.cjs','main/resident.cjs','workers/component.cjs','workers/recording.cjs'].includes(path)) continue;
        if (purpose==='release' && path==='design/sample.js') continue;
        assert.ok(files.has(path),file+' -> '+path);
      }
      if (file==='workers/data.cjs') for (const [,ref] of code.matchAll(/await load\('([^']+)'\)/g))
        assert.ok(files.has('src/'+ref),ref);
    }
  });
}

test('Windows 保持原助手、许可位置与 QA/正式 HTML 分流，重复生成配置互不污染',()=>{
  const options = {platform:'win32',arch:'x64',purpose:'release'};
  const first = createManifest(options);
  const next = createManifest(options);
  assert.deepEqual(first.extraResources.map(f=>f.to),['FocusTrace.ico','Recording.exe','WindowsIcons.exe']);
  assert.deepEqual(first.extraFiles,[{from:'../LICENSE',to:'LICENSE.FocusTrace.txt'}]);
  for (const path of ['main/updates.cjs','main/resident.cjs','main/native-qa.cjs','main/window-plan.cjs','workers/recording.cjs',
    'workers/migrate.cjs','workers/pulse.cjs','workers/component.cjs','workers/setup.cjs'])
    assert.ok(first.runtime.includes(path));
  first.files.find(g=>g.from==='dist/runtime').filter.length=0;
  first.extraResources.pop();
  assert.deepEqual(next,createManifest(options));
  const qa = createManifest({...options,purpose:'qa'});
  assert.ok(qa.files.find(g=>g.from==='../design').filter.includes('today-v4.html'));
  assert.ok(next.files.find(g=>g.from==='dist/renderer').filter.includes('today-v4.html'));
  assert.ok(!next.files.find(g=>g.from==='dist/renderer').filter.includes('sample.js'));
  assert.ok(source('desktop/tools/LICENSE.ActivityWatch.txt').length);
  assert.match(source('desktop/tools/ActivityWatch.txt').toString(),/MPL 2\.0|Mozilla Public License 2\.0/);
});

test('两个 Mac 架构都排除 Windows 外壳、启动迁移、助手、安装器及其构建步骤',()=>{
  for (const arch of ['arm64','x64']) for (const purpose of ['qa','release']) {
    const plan=createManifest({...mac,arch,purpose});
    assert.deepEqual(plan.extraResources,[{from:'../LICENSE',to:'LICENSE.FocusTrace.txt'}]);
    assert.deepEqual(plan.extraFiles,[]);
    assert.doesNotMatch(JSON.stringify(plan),/\.exe|\.ico|\.nsi|win32|native-qa|resident|window-plan|workers\/(?:pulse|recording|component|migrate|setup)|startup\.cjs|activitywatch|afterPack|cargo/i);
  }
});

test('拒绝未知目标、用途和未经验证的架构组合',()=>{
  for (const input of [{platform:'linux'},{platform:'win32',arch:'arm64'},{arch:'universal'},{purpose:'dev'},{purpose:undefined}])
    assert.throws(()=>createManifest({...mac,...input}),/不支持/);
});

test('缺少主进程、预加载、数据进程、动态资源、许可或修改原始 sync.mjs 都不能通过',()=>{
  const {plan,files}=fixture();
  for (const path of ['main/index.cjs','preload/quick.cjs','workers/data.cjs','design/review.js',
    'design/range-charts.css','design/tide.css','LICENSE.FocusTrace.txt']) {
    const copy=new Map(files);
    copy.delete(path);
    assert.throws(()=>verifyContents(plan,copy,sync),/缺少文件/);
  }
  files.set(rawSync,Buffer.concat([sync,Buffer.from('\n')]));
  assert.throws(()=>verifyContents(plan,files,sync),/逐字节/);
});

test('文件名正确但二进制架构不符、损坏或解包清单错配均被拒绝',()=>{
  const {plan,files}=fixture();
  for (const bytes of [header({...mac,arch:'x64'}),header({platform:'win32'}),Buffer.from('broken')]) {
    files.set(plan.asarUnpack[0],bytes);
    assert.throws(()=>verifyContents(plan,files,sync),/架构不符/);
  }
  plan.arch='x64';
  assert.throws(()=>verifyContents(plan,files,sync),/配置/);
});

test('Mac 拒绝夹带 Windows 文件、个人数据库、日志、证书和额外示例',()=>{
  const {plan,files}=fixture();
  for (const path of ['FocusTrace.exe','workers/component.cjs','resources/Recording.exe','WindowsIcons.exe',
    'ActivityWatch-setup.exe','data/events.db','backups/demo/events.db-wal','profile/trace.log','key.p12','design/sample.js']) {
    const copy=new Map(files);
    copy.set(path,Buffer.from('fixture'));
    assert.throws(()=>verifyContents(plan,copy,sync),/未声明/);
  }
  plan.extraResources.push({from:'dist/helpers/Recording.exe',to:'Recording.exe'});
  assert.throws(()=>verifyContents(plan,files,sync),/配置/);
});

test('拒绝页面悬空引用、按需脚本失配和正式版恢复来源切换器',()=>{
  const {plan,files}=fixture();
  for (const [name,text,error] of [['quick.html','<script src="other.js"></script>',/页面资源缺失/],
    ['today-v4.html','<select id="source">',/选择器/],['workspace.js','',/按需加载/]]) {
    const copy=new Map(files);
    copy.set('design/'+name,Buffer.from(text ? files.get('design/'+name)+text : 'void 0'));
    assert.throws(()=>verifyContents(plan,copy,sync),error);
  }
  assert.ok(!filesFor(mac).includes('sample.js'));
});
