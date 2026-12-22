'use strict';

const names = Object.assign(Object.create(null), {
  focustrace: 'FocusTrace',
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
    .replace(/\.exe$/i, '')
    .replace(/^(?:timetrace|focustrace|时迹)$/i, 'FocusTrace') || 'unknown';

if (typeof module !== 'undefined') module.exports = { names, appBase };
