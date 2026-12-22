// 开发候选包（dir）和安装包（NSIS）共用的 electron-builder 配置。
const { dirname, resolve } = require('node:path');
const { rmSync, readFileSync, writeFileSync } = require('node:fs');
const { createManifest, mainHTML } = require('./pack-manifest.cjs');
const {product,appId} = require('../main/identity.cjs');
const desktop = resolve(__dirname,'..');
const windows = purpose => createManifest({platform:'win32',arch:'x64',purpose});

// 只处理列出的自有模块。保留各文件扩展名和相对路径，入口与后台任务仍可独立启动。
function compileCode(manifest, outdir) {
  const {renderer,runtime} = manifest;
  const esbuild = require('esbuild');
  const options = {minify:true, charset:'utf8', target:'esnext'};
  esbuild.buildSync({...options,entryPoints:renderer.map(file=>resolve(desktop,'../design',file)),outdir:outdir+'/renderer'});
  const source = readFileSync(resolve(desktop,'../design/today-v4.html'),'utf8');
  writeFileSync(outdir+'/renderer/today-v4.html',mainHTML(source,manifest));
  for (const ext of ['.cjs','.mjs']) {
    const entryPoints = runtime.filter(file=>file.endsWith(ext)).map(file=>({
      in: resolve(desktop,/^(src|shared)\//.test(file) ? '..' : '.',file),
      out: file.slice(0,-ext.length),
    }));
    esbuild.buildSync({...options,entryPoints,platform:'node',outdir:outdir+'/runtime',outExtension:{'.js':ext}});
  }
}

function prepareCode() {
  // 两个 Windows 入口共用 dist。QA 用原始 HTML，正式包用去示例的副本。
  compileCode({...windows('release'),renderer:windows('qa').renderer},'dist');
}

function baseConfig(installer = false) {
  const {files,asarUnpack,extraResources,extraFiles} = windows(installer ? 'release' : 'qa');
  return {
    appId,
    productName: product,
    executableName: product,
    electronDist: dirname(require('electron')),
    npmRebuild: false,
    asar: true,
    asarUnpack, extraResources, extraFiles, files,
    afterPack: async ({ appOutDir }) => rmSync(resolve(appOutDir, 'resources/default_app.asar'), { force: true }),
    win: { icon: 'icons/hourink.ico', signExecutable: false },
  };
}

module.exports = { baseConfig, prepareCode, compileCode };
