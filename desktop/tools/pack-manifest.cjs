// 只描述打包输入，不启动 Electron、编译助手或运行安装器。
const { filesFor, pageIcon } = require('../main/assets.cjs');

const targets = ['win32-x64','darwin-arm64','darwin-x64'];
const rawSync = 'src/aw-importer/sync.mjs';

function createManifest({platform, arch, purpose}) {
  const target = platform + '-' + arch;
  if (typeof platform !== 'string' || typeof arch !== 'string' || !targets.includes(target) || !['release','qa'].includes(purpose))
    throw Error('不支持的打包目标或用途：'+target+' / '+purpose);
  const windows = platform === 'win32';
  const modules = {
    main: ['identity','index','platform','monitor','layout','assets','bench',
      ...(windows ? ['resident','window-plan','native-qa','updates'] : []),
      'data','tray','position','material','preferences'],
    ipc: ['index'], preload: ['index','quick'],
    workers: ['data','storage','protect','summary-cache',...(windows ? ['pulse'] : []),'access',
      ...(windows ? ['recording','component','migrate','setup'] : [])],
    'shared/contracts': ['v1','summary'],
  };
  const runtime = Object.entries(modules).flatMap(([dir,names]) => names.map(name=>dir+'/'+name+'.cjs'));
  runtime.push('src/schedule.cjs','src/data-service.mjs','src/app-icons/index.mjs',
    ...['source','calendar','day','range','timeline','sampling'].map(name=>'src/aw-importer/'+name+'.mjs'));

  const design = filesFor({platform,purpose});
  const renderer = design.filter(file=>/\.(js|css)$/.test(file));
  const assets = design.filter(file=>!renderer.includes(file));
  const native = 'node_modules/better-sqlite3/prebuilds/'+target+'.node';
  // Windows QA 直接读原 HTML。其余目标用去示例或替换图标后的副本。
  const rewrite = !windows || purpose === 'release';
  const license = {from:'../LICENSE',to:'LICENSE.HourInk.txt'};
  const files = [
    'package.json',
    '!node_modules/better-sqlite3/{build,deps,src}/**/*',
    '!node_modules/better-sqlite3/prebuilds/!('+target+'.node)',
    {from:'dist/runtime',to:'.',filter:runtime},
    {from:'../src',to:'src',filter:[rawSync.slice('src/'.length)]},
    {from:'../design',to:'design',filter:assets.filter(file=>!rewrite || file!=='today-v4.html')},
    {from:'dist/renderer',to:'design',filter:rewrite ? [...renderer,'today-v4.html'] : renderer},
  ];
  const extraResources = windows ? [
    {from:'icons/hourink.ico',to:'HourInk.ico'},
    {from:'dist/helpers/Recording.exe',to:'Recording.exe'},
    {from:'dist/helpers/WindowsIcons.exe',to:'WindowsIcons.exe'},
  ] : [license];
  return {platform,arch,purpose,runtime,renderer,files,asarUnpack:[native],
    extraResources,extraFiles:windows ? [license] : []};
}

function mainHTML(source, {platform,purpose}) {
  let html = pageIcon(source,platform);
  if (purpose === 'release') {
    html = html.replace('<script defer src="sample.js"></script>', '')
      .replace(/<div class="option">\s*<label for="sourceTrigger">[\s\S]*?<\/select>\s*<\/div>/,'');
    if (/sample\.js|sourceTrigger|id=["']source["']/.test(html)) throw Error('正式包不应包括示例入口');
  }
  return html;
}

module.exports = { createManifest, mainHTML, rawSync, targets };
