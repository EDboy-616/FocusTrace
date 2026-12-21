'use strict';

const demoPrior = {
  date: '2026-12-18',
  events: [
    [540, 590, 'wps.exe'],
    [590, 638, 'msedge.exe'],
    [662, 690, 'Weixin.exe'],
    [813, 850, 'msedge.exe'],
    [850, 893, 'wps.exe'],
    [915, 955, 'Weixin.exe'],
    [973, 1005, '其他'],
    [1190, 1224, 'PotPlayerMini64.exe'],
  ],
};
const demo = {
  date: '2026-12-19',
  yesterday: 312,
  events: [
    [550, 624, 'wps.exe'],
    [624, 640, 'msedge.exe'],
    [660, 684, 'Weixin.exe'],
    [684, 690, 'msedge.exe'],
    [840, 896, 'msedge.exe'],
    [896, 918, 'wps.exe'],
    [960, 968, 'wps.exe'],
    [968, 990, 'Weixin.exe'],
    // 把原示例中合并的 18 分钟分配给不同应用，便于试用展开版图。
    [990, 995, 'Code.exe'],
    [995, 999, 'Explorer.exe'],
    [999, 1002, 'Chrome.exe'],
    [1002, 1004, 'WindowsTerminal.exe'],
    [1004, 1005, 'Notepad.exe'],
    [1005, 1006, '计算器'],
    [1006, 1007, '画图'],
    [1007, 1008, '照片'],
    [1200, 1230, 'PotPlayerMini64.exe'],
  ],
};
const names = Object.assign(Object.create(null), {
  wps: 'WPS 文字',
  msedge: 'Microsoft Edge',
  weixin: '微信',
  wechat: 'WeChat',
  potplayermini64: 'PotPlayer',
  'workbuddy-app': 'WorkBuddy',
  explorer: '文件资源管理器',
  chrome: 'Google Chrome',
  claude: 'Claude',
  windowsterminal: '终端',
  searchhost: 'Windows 搜索',
  code: 'Visual Studio Code',
});
const appBase = (exe) =>
  exe
    .split(/[\\/]/)
    .at(-1)
    .replace(/\.exe$/i, '') || 'unknown';

if (typeof module !== 'undefined') module.exports = { demo, demoPrior, names, appBase };
