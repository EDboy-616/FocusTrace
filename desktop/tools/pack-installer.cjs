// v0.7 安装包构建：electron-builder + NSIS（当前用户安装，无需管理员）。
// 分两步：
// 1) 先用 dir 目标打出普通 Electron 包（让 electron-builder 自己完成校验、图标与元数据写入）；
// 2) 把目录重排成和 v0.5.3 一致的布局：根目录的 TimeTrace.exe 是外层 Rust 入口，
//    win-unpacked/ 里是 Electron 界面程序；再用 prepackaged 方式交给 NSIS 打包，避免第二次重排文件。
const { build, Platform, Arch } = require('electron-builder');
const { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { execFileSync } = require('node:child_process');
const { version } = require('../package.json');
const { baseConfig } = require('./pack-config.cjs');

const output = process.env.TIMETRACE_STAGE === '1' ? 'dist/candidate' : 'dist';
const native = resolve('../native/windows');
const rustExe = join(native, 'target/release/timetrace-resident.exe');
if (!existsSync(rustExe)) throw Error('找不到 Rust 可执行文件：先运行 npm --prefix desktop run pack 或 pack:installer');

const outDir = `${output}/v${version}/installer`;
const flat = resolve(outDir, 'win-unpacked');
// 每次 build 都用全新配置对象：electron-builder 会原地改写 files 等数组，复用一个对象会让第二次 build 崩掉。
const buildConfig = () => ({
  ...baseConfig(),
  directories: { output: outDir },
  artifactName: 'FocusTrace-Setup-${version}-win-x64.${ext}',
});
const nsis = {
  oneClick: false,
  perMachine: false,
  allowElevation: false,
  allowToChangeInstallationDirectory: false,
  createDesktopShortcut: true,
  createStartMenuShortcut: true,
  shortcutName: '时迹',
  deleteAppDataOnUninstall: false,
  runAfterFinish: true,
  packElevateHelper: false,
  include: resolve(__dirname, 'installer.nsh'),
};

async function main() {
  execFileSync(process.execPath, [resolve('../scripts/build-icons.mjs'), '--desktop'], { stdio: 'inherit' });
  rmSync(resolve(outDir), { recursive: true, force: true });
  await build({ targets: Platform.WINDOWS.createTarget('dir', Arch.x64), config: buildConfig() });

  const inner = join(flat, 'win-unpacked');
  mkdirSync(inner, { recursive: true });
  for (const name of readdirSync(flat)) {
    if (name === 'win-unpacked') continue;
    renameSync(join(flat, name), join(inner, name));
  }
  const defaultApp = join(inner, 'resources', 'default_app.asar');
  if (existsSync(defaultApp)) rmSync(defaultApp, { force: true });
  copyFileSync(rustExe, join(flat, 'TimeTrace.exe'));

  await build({
    prepackaged: flat,
    targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
    config: { ...buildConfig(), nsis },
  });
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});