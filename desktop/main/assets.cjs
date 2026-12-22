const catalogue = [
  'today-v4.html', 'desktop.css', 'sync-pulse.css', 'desktop.js', 'desktop-settings.js', 'sync-stardust.js', 'activity.js', 'guide.js', 'app-names.js', 'sample.js', 'quick.html', 'quick.js', 'quick.css', 'assets/timetrace.ico',
  'appearance', 'motion', 'brand', 'comparison', 'overview-deltas', 'tide', 'journal', 'orbit',
  'sun-patterns', 'mosaic', 'transport', 'day', 'analysis', 'interaction', 'period-data', 'pickers',
  'workspace', 'runtime', 'range-charts', 'trends', 'applications', 'review-visual', 'review',
].map(name => name.includes('.') ? name : name + '.js');
for (const name of [
  'day', 'appearance', 'brand', 'analysis', 'tide', 'journal', 'orbit', 'mosaic', 'dialogs', 'interaction',
  'workspace', 'pickers', 'runtime', 'range-charts', 'trends', 'applications', 'review-visual', 'review',
]) catalogue.push(name + '.css');

const macIcon = 'assets/focustrace.png';
function filesFor({platform, purpose}) {
  return catalogue.filter(file => purpose === 'qa' || file !== 'sample.js')
    .map(file => platform === 'darwin' && file === 'assets/timetrace.ico' ? macIcon : file);
}

// 开发入口直接加载源码，打包副本也要使用同一图标路径。
function pageIcon(html, platform) {
  return platform === 'darwin' ? html.replace('assets/timetrace.ico',macIcon) : html;
}
const desktopHead = '<link rel="stylesheet" href="desktop.css"><link rel="stylesheet" href="sync-pulse.css"><script defer src="desktop.js"></script><script defer src="desktop-settings.js"></script><script defer src="sync-stardust.js"></script><script defer src="activity.js"></script><script defer src="guide.js"></script>';

const entry = 'timetrace://app/today-v4.html';
const files = filesFor({platform:process.platform, purpose:'qa'});
function resolver(list) {
  const resources = new Map(list.map(file => ['timetrace://app/' + file, file]));
  // 自定义协议的 origin 在 Node URL 中可能为 null。只认列出的完整资源地址。
  return url => resources.get(URL.parse(url)?.href.split(/[?#]/, 1)[0]);
}
const asset = resolver(files);
module.exports = { files, entry, asset, resolver, filesFor, macIcon, pageIcon, desktopHead };
