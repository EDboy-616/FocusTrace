// 在系统临时目录复用打包时的 esbuild 与文件过滤器。无安装、重建、签名或网络操作。
import assert from 'node:assert/strict';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, posix, sep as pathSeparator } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createManifest, rawSync, targets } from './pack-manifest.cjs';
import { compileCode, baseConfig } from './pack-config.cjs';
import { verifyContents } from './verify-pack.cjs';

const require = createRequire(import.meta.url);
const desktop = resolve(dirname(fileURLToPath(import.meta.url)),'..');
const sync = readFileSync(resolve(desktop,'..',rawSync));

// 在宿主 Electron 中打开清单实际选出的 JS/HTML，原生依赖仍用宿主版本。
// 只在临时入口注入平台和资源目录，不给应用增加命令行开关。
async function checkUI(stage, plan) {
  const { _electron } = await import('playwright');
  const dir = dirname(stage);
  const entry = join(dir,'entry.cjs');
  const env = {...process.env,LOCALAPPDATA:dir,
    TIMETRACE_QA:randomUUID().replaceAll('-',''),TIMETRACE_QA_DATA:'0',TIMETRACE_BENCH:'0',
    TIMETRACE_QA_AW:'http://127.0.0.1:0',AW_BASE:'http://127.0.0.1:0'};
  delete env.TIMETRACE_RESIDENT_PIPE;
  writeFileSync(entry,`
    const {app} = require('electron');
    app.setPath('appData',__dirname);
    const modulePath = require('./stage/main/platform.cjs');
    const launch = modulePath.desktopLaunch;
    modulePath.desktopLaunch = options => launch({...options,platform:${JSON.stringify(plan.platform)},
      app:{isPackaged:true,getAppPath:()=>${JSON.stringify(stage)},getPath:()=>__dirname},resourcesPath:__dirname});
    require('./stage/main/index.cjs');
  `);
  const app = await _electron.launch({args:[entry],cwd:dir,env,timeout:10000});
  const errors = [];
  try {
    app.context().on('weberror',event=>errors.push(event.error().message));
    const page = await app.firstWindow({timeout:8000});
    page.setDefaultTimeout(6000);
    const qa = plan.purpose==='qa';
    await page.waitForSelector('#aboutTab',{state:'attached'});
    assert.deepEqual(await page.evaluate(()=>[timeTrace.desktop.macOS,timeTrace.mode,typeof sampleDay]),
      [plan.platform==='darwin',qa?'sample':'local',qa?'function':'undefined']);
    if (qa) {
      await page.waitForSelector('#screen .big');
      await page.evaluate(()=>workspace.fromTray('msedge'));
      await page.waitForSelector('.apProgram[data-key="msedge"][aria-pressed=true]');
      assert.equal((await app.evaluate(({app})=>app.timeTraceQA.summary())).summary.total,16560000);
    } else {
      const status = await page.evaluate(()=>timeTrace.sync.getStatus());
      assert.equal(status.data?.authorized,false,JSON.stringify({error:status.error,errors}));
      await page.waitForSelector('#screen .blankDay');
    }
    assert.deepEqual(errors,[]);
  } finally { await app.close(); }
}

const scratch = mkdtempSync(join(tmpdir(),'focustrace-manifest-'));
try {
  if (process.argv.includes('--ui')) {
    // 将宿主依赖放在六份清单之外。临时入口没有安装步骤，也不依赖 NODE_PATH。
    const binary = 'better-sqlite3/prebuilds/'+process.platform+'-'+process.arch+'.node';
    for (const path of ['better-sqlite3/package.json','better-sqlite3/lib',binary,'@js-temporal/polyfill','jsbi'])
      cpSync(join(desktop,'node_modules',path),join(scratch,'node_modules',path),{recursive:true});
  }
  for (const target of targets) for (const purpose of ['qa','release']) {
    const [platform,arch] = target.split('-');
    const plan = createManifest({platform,arch,purpose});
    const output = join(scratch,target,purpose);
    compileCode(plan,output);
    if (platform === 'win32') {
      const config = baseConfig(purpose==='release');
      for (const key of ['files','asarUnpack','extraResources','extraFiles']) assert.deepEqual(config[key],plan[key]);
    }
    const files = new Map();
    const stage = join(output,'stage');
    function add(name,source) {
      assert.ok(!files.has(name),'重复目标：'+name);
      const base = plan.asarUnpack.includes(name) ? join(output,'unpacked') : stage;
      const target = resolve(base,name);
      assert.ok(target.startsWith(base+pathSeparator),'目标超出临时目录：'+name);
      mkdirSync(dirname(target),{recursive:true});
      copyFileSync(source,target);
      files.set(name,readFileSync(target));
    }
    for (const group of plan.files) {
      if (typeof group === 'string') {
        if (!group.startsWith('!')) add(group,join(desktop,group));
        continue;
      }
      const base = group.from.startsWith('dist/') ? join(output,group.from.slice(5)) : resolve(desktop,group.from);
      for (const file of group.filter) add(posix.join(group.to,file),join(base,file));
    }
    for (const file of plan.asarUnpack) add(file,join(desktop,file));
    // Windows 助手由原构建流程另行生成，清单预检不要求存在旧的 dist 目录。
    for (const {from,to} of [...plan.extraFiles,...plan.extraResources]) {
      if (to==='LICENSE.FocusTrace.txt') add(to,resolve(desktop,from));
      if (to==='FocusTrace.ico') copyFileSync(resolve(desktop,from),join(output,to));
    }
    verifyContents(plan,files,sync);
    if (purpose==='qa') {
      // 以实际目录关系从共享契约加载示例、应用名与前日比较模块。
      assert.equal(require(join(stage,'shared/contracts/summary.cjs')).example().total,16560000);
    }
    if (process.argv.includes('--ui')) await checkUI(stage,plan);
    console.log(target,purpose,plan.runtime.length+' 个运行模块，'+files.size+' 个文件通过');
    if (process.argv.includes('--list')) console.log(JSON.stringify(plan,null,2));
  }
} finally {
  assert.equal(dirname(scratch),resolve(tmpdir()));
  rmSync(scratch,{recursive:true,force:true,maxRetries:3});
}
