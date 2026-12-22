const files = [
  'today-v4.html', 'desktop.css', 'sync-pulse.css', 'desktop.js', 'desktop-settings.js', 'sync-stardust.js', 'activity.js', 'guide.js', 'app-names.js', 'sample.js', 'quick.html', 'quick.js', 'quick.css', 'assets/timetrace.ico',
  'appearance', 'motion', 'brand', 'comparison', 'overview-deltas', 'tide', 'journal', 'orbit',
  'sun-patterns', 'mosaic', 'transport', 'day', 'analysis', 'interaction', 'period-data', 'pickers',
  'workspace', 'runtime', 'range-charts', 'trends', 'applications', 'review-visual', 'review',
].map(name => name.includes('.') ? name : name + '.js');
for (const name of [
  'day', 'appearance', 'brand', 'analysis', 'tide', 'journal', 'orbit', 'mosaic', 'dialogs', 'interaction',
  'workspace', 'pickers', 'runtime', 'range-charts', 'trends', 'applications', 'review-visual', 'review',
]) files.push(name + '.css');

const entry = 'timetrace://app/today-v4.html';
const resources = new Map(files.map(file => ['timetrace://app/' + file, file]));
function asset(url) {
  // 自定义协议的 origin 在 Node URL 中可能为 null。只认列出的完整资源地址。
  return resources.get(URL.parse(url)?.href.split(/[?#]/, 1)[0]);
}
module.exports = { files, entry, asset };
