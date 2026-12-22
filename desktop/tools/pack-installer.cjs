// v0.8 安装包构建：electron-builder + NSIS（当前用户安装，无需管理员）。
// 分两步：
// 1) 先用 dir 目标打出普通 Electron 包（让 electron-builder 自己完成校验、图标与元数据写入）；
// 2) 把目录重排成和 v0.5.3 一致的布局：根目录的 HourInk.exe 是外层 Rust 入口，
//    win-unpacked/ 里是 Electron 界面程序；再用 prepackaged 方式交给 NSIS 打包，避免第二次重排文件。
const { build, Platform, Arch } = require('electron-builder');
const { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { execFileSync } = require('node:child_process');
const aw = require('../workers/component.cjs');
const { version } = require('../package.json');
const { baseConfig, prepareCode } = require('./pack-config.cjs');

const output = process.env.TIMETRACE_STAGE === '1' ? 'dist/candidate' : 'dist';
const native = resolve('../native/windows');
const rustExe = join(native, 'target/release/timetrace-resident.exe');
if (!existsSync(rustExe)) throw Error('找不到 Rust 可执行文件：先运行 npm --prefix desktop run pack 或 pack:installer');

const outDir = `${output}/v${version}/installer`;
const flat = resolve(outDir, 'win-unpacked');
// 每次 build 都用全新配置对象：electron-builder 会原地改写 files 等数组，复用一个对象会让第二次 build 崩掉。
const buildConfig = () => ({
  ...baseConfig(true),
  directories: { output: outDir },
  artifactName: 'engine.${ext}',
});
const nsis = {
  // Preserve the existing uninstall and upgrade identity across the product rename.
  guid: 'f037ff6d-385e-5c1d-9d9b-e601e216970b',
  oneClick: false,
  language: '2052',
  installerLanguages: ['zh_CN'],
  perMachine: false,
  allowElevation: false,
  allowToChangeInstallationDirectory: false,
  createDesktopShortcut: true,
  createStartMenuShortcut: true,
  shortcutName: 'HourInk',
  deleteAppDataOnUninstall: false,
  runAfterFinish: false,
  packElevateHelper: false,
  include: resolve(__dirname, 'installer.nsh'),
};

async function main() {
  const component = resolve('dist/upstream', aw.name);
  if (!existsSync(component)) {
    mkdirSync(resolve('dist/upstream'),{recursive:true});
    execFileSync('curl.exe',['-fsSL','--retry','3',aw.release,'-o',component],{windowsHide:true});
  }
  await aw.verify(component);
  execFileSync(process.execPath, [resolve('../scripts/build-icons.mjs'), '--desktop'], { stdio: 'inherit' });
  prepareCode();
  rmSync(resolve(outDir), { recursive: true, force: true });
  await build({ targets: Platform.WINDOWS.createTarget('dir', Arch.x64), config: buildConfig() });

  const inner = join(flat, 'win-unpacked');
  mkdirSync(inner, { recursive: true });
  for (const name of readdirSync(flat)) {
    if (name === 'win-unpacked') continue;
    renameSync(join(flat, name), join(inner, name));
  }
  copyFileSync(rustExe, join(flat, 'HourInk.exe'));
  copyFileSync(component,join(inner,'resources',aw.name));
  await aw.verify(join(inner,'resources',aw.name));
  for (const file of ['ActivityWatch.txt','LICENSE.ActivityWatch.txt'])
    copyFileSync(join(__dirname,file),join(flat,file));

  const { getMakeNsisPath } = require('app-builder-lib/out/toolsets/windows');
  const tool = await getMakeNsisPath();
  require('./notices.cjs')(flat,tool.env.NSISDIR);
  await build({
    prepackaged: flat,
    targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
    config: { ...buildConfig(), nsis },
  });
  execFileSync(tool.path, ['/V2', '/INPUTCHARSET','UTF8', '/DVERSION='+version,
    '/DDIST='+resolve(outDir), '/DNATIVE='+rustExe, resolve(__dirname,'bootstrap.nsi')],
    { env:{...process.env,...tool.env}, windowsHide:true, stdio:'inherit' });
  const artifact = resolve(outDir,'HourInk-Setup-'+version+'-win-x64.exe');
  const digest = require('node:crypto').createHash('sha256');
  for await (const chunk of require('node:fs').createReadStream(artifact)) digest.update(chunk);
  require('node:fs').writeFileSync(artifact+'.sha256',digest.digest('hex')+'  '+require('node:path').basename(artifact)+'\n');
  // v0.9.5 accepts only this exact historical asset name. Both files have identical bytes.
  const alias=artifact.replace('HourInk-Setup-', 'FocusTrace-Setup-');
  copyFileSync(artifact,alias);
  require('node:fs').writeFileSync(alias+'.sha256',require('node:fs').readFileSync(artifact+'.sha256','utf8').replace('HourInk-Setup-', 'FocusTrace-Setup-'));
  for (const name of ['engine.exe','engine.exe.blockmap']) rmSync(join(outDir,name),{force:true});
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});