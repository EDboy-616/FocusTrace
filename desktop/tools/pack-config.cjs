// 开发候选包（dir）和安装包（NSIS）共用的 electron-builder 配置。
const { dirname, resolve } = require('node:path');
const { rmSync, readFileSync, writeFileSync } = require('node:fs');
const { files: designFiles } = require('../main/assets.cjs');

// 只压缩打包副本。各文件仍是独立的经典脚本，保留跨文件全局名、加载顺序和按需加载。
const renderer = designFiles.filter(file => /\.(js|css)$/.test(file));
const assets = designFiles.filter(file => !renderer.includes(file));
const modules = {
  main: 'index monitor layout assets bench resident window-plan native-qa data tray position material preferences',
  ipc: 'index', preload: 'index quick',
  workers: 'data storage protect summary-cache pulse access recording component migrate setup',
  'shared/contracts': 'v1 summary',
};
const runtime = Object.entries(modules).flatMap(([dir,files]) => files.split(' ').map(file => dir+'/'+file+'.cjs'));
runtime.push('src/schedule.cjs','src/data-service.mjs','src/app-icons/index.mjs',
  ...['source','calendar','day','range','timeline','sampling'].map(file => 'src/aw-importer/'+file+'.mjs'));

// 只处理列出的自有模块。保留各文件扩展名和相对路径，入口与后台任务仍可独立启动。
function prepareCode() {
  // 只有网页演示和隔离 QA 包使用示例，正式安装包不分发样本或来源切换器。
  const esbuild = require('esbuild');
  const options = {minify:true, charset:'utf8', target:'esnext'};
  esbuild.buildSync({...options,entryPoints:renderer.map(file=>resolve('../design',file)),outdir:'dist/renderer'});
  const html = readFileSync('../design/today-v4.html','utf8')
    .replace('<script defer src="sample.js"></script>', '')
    .replace(/<div class="option">\s*<label for="sourceTrigger">[\s\S]*?<\/select>\s*<\/div>/,'');
  if (html.includes('sample.js') || html.includes('sourceTrigger')) throw Error('安装版不应包括示例入口');
  writeFileSync('dist/renderer/today-v4.html',html);
  for (const ext of ['.cjs','.mjs']) {
    const entryPoints = runtime.filter(file=>file.endsWith(ext)).map(file=>({
      in: resolve(/^(src|shared)\//.test(file) ? '..' : '.',file),
      out: file.slice(0,-ext.length),
    }));
    esbuild.buildSync({...options,entryPoints,platform:'node',outdir:'dist/runtime',outExtension:{'.js':ext}});
  }
}

function makeFiles(installer) {
  return [
    'package.json',
    '!node_modules/better-sqlite3/{build,deps,src}/**/*',
    '!node_modules/better-sqlite3/prebuilds/!(win32-x64.node)',
    { from: 'dist/runtime', to: '.', filter: [...runtime] },
    { from: '../src', to: 'src', filter: ['aw-importer/sync.mjs'] },
    { from: '../design', to: 'design', filter: assets.filter(file=>!installer || file !== 'today-v4.html') },
    { from: 'dist/renderer', to: 'design', filter: installer ? [...renderer.filter(f=>f!=='sample.js'), 'today-v4.html'] : [...renderer] },
  ];
}

function baseConfig(installer = false) {
  return {
    appId: 'local.focustrace',
    productName: 'FocusTrace',
    executableName: 'FocusTrace',
    electronDist: dirname(require('electron')),
    npmRebuild: false,
    asar: true,
    asarUnpack: ['node_modules/better-sqlite3/prebuilds/win32-x64.node'],
    extraResources: [
      { from: 'icons/focustrace.ico', to: 'FocusTrace.ico' },
      { from: 'dist/helpers/Recording.exe', to: 'Recording.exe' },
      { from: 'dist/helpers/WindowsIcons.exe', to: 'WindowsIcons.exe' },
    ],
    extraFiles: [{ from: '../LICENSE', to: 'LICENSE.FocusTrace.txt' }],
    files: makeFiles(installer),
    afterPack: async ({ appOutDir }) => rmSync(resolve(appOutDir, 'resources/default_app.asar'), { force: true }),
    win: { icon: 'icons/focustrace.ico', signExecutable: false },
  };
}

module.exports = { baseConfig, prepareCode };
