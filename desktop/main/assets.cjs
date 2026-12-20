const files = [
  'today-v4.html', 'desktop.css', 'desktop.js', 'desktop-settings.js', 'sample.js', 'quick.html', 'quick.js', 'quick.css', 'assets/sun.ico', 'assets/jade.ico', 'assets/orbit.ico', 'assets/wave.ico', 'assets/timetrace.ico',
  'appearance', 'motion', 'comparison', 'overview-deltas', 'tide', 'journal', 'orbit',
  'sun-patterns', 'mosaic', 'transport', 'day', 'analysis', 'interaction', 'period-data', 'pickers',
  'workspace', 'runtime', 'range-charts', 'trends', 'applications', 'review-visual', 'review',
].map(name => name.includes('.') ? name : name + '.js');
for (const name of [
  'day', 'appearance', 'analysis', 'tide', 'journal', 'orbit', 'mosaic', 'dialogs', 'interaction',
  'workspace', 'pickers', 'runtime', 'range-charts', 'trends', 'applications', 'review-visual', 'review',
]) files.push(name + '.css');

const entry = 'timetrace://app/today-v4.html';
function asset(url) {
  // 自定义协议的 origin 在 Node URL 中可能为 null。只认列出的完整资源地址。
  const target = new URL(url);
  return files.find(file => target.href.split(/[?#]/, 1)[0] === 'timetrace://app/' + file);
}
module.exports = { files, entry, asset };
