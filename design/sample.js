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
  // 现有两天的基准示例保持原样。额外日期只用于离线演示，留出无记录日。
function sampleDay(date) {
  const utc = date => new Date(date+'T00:00:00Z');
  if (date === demo.date) return demo;
  if (date === demoPrior.date) return demoPrior;
  const n = Math.round((utc(sampleDate) - utc(date)) / 86400000);
  if (n < 0 || n > 25 || n === 10 || n === 17) return { date, events: [] };
  const start = 475 + ((n * 37) % 120);
  const first = n % 3 ? 'wps.exe' : 'msedge.exe';
  const next = first === 'wps.exe' ? 'msedge.exe' : 'wps.exe';
  const events = [
    [start, start + 25 + (n % 28), first],
    [start + 55, start + 83, next],
    [start + 83, start + 107, 'Weixin.exe'],
    [775 + n * 3, Math.min(875, 865 + n * 2), first],
    [875, Math.min(970, 950 + (n % 21)), next],
    [970, 981 + ((n * 11) % 48), 'Weixin.exe'],
  ];
  if (n % 2) events.push([1150, 1180 + n, 'PotPlayerMini64.exe']);
  if (n % 5 === 0) events.splice(2, 3);
  return { date, events };
}

if (typeof module !== 'undefined') module.exports = { demo, demoPrior };
