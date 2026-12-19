'use strict';
const $ = (s) => document.querySelector(s);
const root = document.documentElement;
function read(key) {
  try {
    return localStorage.getItem('timetrace.' + key);
  } catch {}
}
function save(key, v) {
  try {
    localStorage.setItem('timetrace.' + key, v);
  } catch {}
}
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const pad = (n) => String(n).padStart(2, '0');
const dateKey = (d) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
const today = () => dateKey(new Date());
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

// 所有统计、绘图和裁剪都用自当日开始实际经过的分钟。仅在显示时刻、读取筛选条件时换算墙钟。
function dayClock({ dayMinutes = 1440, startMs, offsets }) {
  if (!offsets?.length || !Number.isFinite(startMs)) {
    // 示例数据和旧版接口使用普通的 24 小时钟表。
    offsets = [{ at: 0, offset: 0 }];
    startMs = 0;
  }
  // 某些时区在午夜向前拨钟，当天的第一个有效时刻可能是 01:00。
  const first = offsets[0].offset;
  const startClock = new Date(startMs + first * 60000);
  const startMinute = startClock.getUTCHours() * 60 + startClock.getUTCMinutes() + startClock.getUTCSeconds() / 60;
  const segments = offsets.map(({ at, offset }, i) => ({
    start: at,
    end: offsets[i + 1]?.at ?? dayMinutes,
    shift: startMinute + offset - first,
  }));
  const contains = ({ start, end, shift }, wall) => wall >= start + shift && wall < end + shift;
  function label(m, format) {
    const segment = segments.findLast((s) => m >= s.start);
    const wall = m === dayMinutes ? 1440 : m + segment.shift;
    const seconds = Math.floor(wall * 60 + 1e-7);
    const repeat = segments.find((s) => s !== segment && contains(s, wall));
    const suffix = !repeat ? '' : repeat.start > segment.start ? '¹' : '²';
    const hour = pad(Math.floor(seconds / 3600));
    if (format === 'hour' && seconds % 3600 === 0) return hour + suffix;
    return (
      hour +
      ':' +
      pad(Math.floor(seconds / 60) % 60) +
      (format === 'seconds' ? ':' + pad(seconds % 60) : '') +
      suffix
    );
  }
  // 回拨时取开始时刻的第一次、结束时刻的最后一次。跳时区间内的边界落到下一有效时刻。
  function boundary(wall, last = false) {
    const match = last ? segments.findLast((s) => contains(s, wall)) : segments.find((s) => contains(s, wall));
    if (match) return wall - match.shift;
    return segments.find((s) => s.start + s.shift > wall)?.start ?? dayMinutes;
  }
  function period([from, to]) {
    const ranges = [];
    for (const { start, end, shift } of segments) {
      const s = Math.max(start, from - shift);
      const e = Math.min(end, to - shift);
      if (s >= e) continue;
      if (ranges.at(-1)?.[1] === s) ranges.at(-1)[1] = e;
      else ranges.push([s, e]);
    }
    return ranges;
  }
  return {
    dayMinutes,
    label,
    boundary,
    period,
    repeated: offsets.some((o, i) => i && o.offset < offsets[i - 1].offset),
  };
}
const clock = (m) => timeline.label(m);
const exactClock = (m) => timeline.label(m, 'seconds');
function exactDuration(m) {
  const seconds = Math.round(Math.round(m * 60000) / 1000);
  if (seconds < 1) return '不足1秒';
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor(seconds / 60) % 60;
  return (hours ? hours + '小时' : '') + (mins ? mins + '分' : '') + (seconds % 60 ? (seconds % 60) + '秒' : '');
}
const duration = (m, big = false) => {
  if (m > 0 && m < 1) {
    const label = exactDuration(m);
    return big ? label.replace(/^(\d+)/, '<b>$1</b>') : label;
  }
  const n = Math.round(m),
    h = Math.floor(n / 60);
  const number = (v) => (big ? '<b>' + v + '</b>' : v);
  return (h ? number(h) + '小时' : '') + (n % 60 || !h ? number(n % 60) + '分' : '');
};
const sum = (arr) => arr.reduce((s, v) => s + v, 0);
// 从 API 的相对分钟还原到整数毫秒再求和，避免累加误差影响分钟边界的取整。
const elapsedMs = (row) => Math.round(row.e * 60000) - Math.round(row.s * 60000);
const total = (list) => list.reduce((ms, row) => ms + elapsedMs(row), 0) / 60000;
const percent = (v, t) => (!t ? '—' : (v && v / t < 0.005 ? '<1' : Math.round((100 * v) / t)) + '%');
// 整组采用最大余数法，取整后总和仍为 100%。
function shares(nums) {
  const base = sum(nums);
  if (!base) return nums.map(() => '—');
  const raw = nums.map((v) => (100 * v) / base),
    floor = raw.map(Math.floor);
  const order = raw.map((v, i) => [i, v - floor[i]]).sort((a, b) => b[1] - a[1]);
  order.slice(0, 100 - sum(floor)).forEach(([i]) => floor[i]++);
  return floor.map((v, i) => (!v && nums[i] ? '&lt;1%' : v + '%'));
}
const demo = {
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
    [990, 1008, '其他'],
    [1200, 1230, 'PotPlayerMini64.exe'],
  ],
};
const names = Object.assign(Object.create(null), {
  wps: 'WPS 文字',
  msedge: 'Microsoft Edge',
  weixin: '微信',
  wechat: '微信',
  potplayermini64: 'PotPlayer',
  'workbuddy-app': 'WorkBuddy',
  explorer: '文件资源管理器',
  chrome: 'Google Chrome',
  claude: 'Claude',
  chatgpt: 'ChatGPT',
  windowsterminal: '终端',
  searchhost: 'Windows 搜索',
  code: 'Visual Studio Code',
});
const icons = {
  wps: 'wps',
  msedge: 'edge',
  weixin: 'weixin',
  wechat: 'weixin',
  potplayermini64: 'pot',
  explorer: 'explorer',
  'workbuddy-app': 'workbuddy',
  chatgpt: 'chatgpt',
  chrome: 'chrome',
};
const periods = [
  [0, 1440],
  [0, 720],
  [720, 1080],
  [1080, 1440],
];
const partNames = ['全天', '上午', '下午', '晚上'];
const sampleDate = '2026-12-19';
const initialView = appearance.startup === 'last' ? read('view') : appearance.startup;
let view = ['a', 'b', 'c', 'd'].includes(initialView) ? initialView : 'd';
let sample = location.protocol === 'file:' || new URLSearchParams(location.search).has('demo');
let day = today(),
  data = null,
  timeline = dayClock(demo),
  zone = browserZone(),
  lastToday = day,
  offline = false,
  invalidDate = false,
  selected = '',
  gap = 3,
  step = 60,
  zoom = 0,
  offset = 0,
  showAll = false;
let all = [],
  events = [],
  apps = [],
  groups = [],
  lo = 0,
  hi = 1440,
  minutes = 0,
  request = 0,
  popup = [],
  currentDate = '';
function span() {
  const part = $('#part').selectedIndex;
  if (part === 0) return [[0, timeline.dayMinutes]];
  if (periods[part]) return timeline.period(periods[part]);
  const value = (id) => $(id).valueAsNumber / 60000;
  const from = value('#start'),
    to = value('#end');
  if (!Number.isFinite(from + to)) return [];
  const start = timeline.boundary(from),
    end = timeline.boundary(to, true);
  // 例如回拨日的 01:30¹ 到 01:30² 仍有实际时长。
  if (from >= to && start >= end) return [];
  return [[start, end]];
}
const fullDay = () => $('#part').selectedIndex === 0;
function clip(rows, start, end) {
  return rows
    .filter((r) => r.e > start && r.s < end)
    .map((r) => ({ ...r, s: Math.max(start, r.s), e: Math.min(end, r.e) }));
}
function rank(rows) {
  const counts = new Map();
  for (const r of rows) counts.set(r.key, (counts.get(r.key) || 0) + elapsedMs(r));
  return Array.from(counts, ([key, ms]) => ({ key, m: ms / 60000 })).sort((a, b) => b.m - a.m);
}
function sessions(rows, limit) {
  const blocks = [];
  for (const e of rows) {
    const g = blocks.at(-1);
    if (!g || e.s - g.e > limit) blocks.push({ s: e.s, e: e.e, list: [e] });
    else {
      g.e = e.e;
      g.list.push(e);
    }
  }
  return blocks;
}
const name = (k) => names[k] || k;
const color = (i) => 'var(--c' + Math.min(i, 4) + ')';
function icon(k) {
  const id = Object.hasOwn(icons, k) ? icons[k] : null,
    label = k === '其他' ? '⠿' : name(k).slice(0, 1).toUpperCase();
  return (
    '<span class="icon" aria-hidden="true">' +
    esc(label) +
    (id ? '<img alt="" src="/reports/day-icons/' + id + '.png">' : '') +
    '</span>'
  );
}
document.addEventListener(
  'error',
  (e) => {
    if (e.target.matches?.('.icon img')) e.target.remove();
  },
  true,
);
function prepare() {
  const ranges = span();
  lo = ranges[0]?.[0];
  hi = ranges.at(-1)?.[1];
  all = data.events.map(([s, e, exe, title]) => {
    const key = exe.replace(/\.exe$/i, '').toLowerCase();
    if (!names[key]) names[key] = exe.replace(/\.exe$/i, '');
    return { s, e, key, title, original: s };
  });
  events = ranges.flatMap(([s, e]) => (s < e ? clip(all, s, e) : []));
  minutes = total(events);
  apps = rank(events);
  const pts = shares(apps.map((a) => a.m));
  apps.forEach((a, i) => {
    a.pct = pts[i];
    a.index = i;
  });
  const map = new Map(apps.map((a) => [a.key, a]));
  events.forEach((r) => (r.app = map.get(r.key)));
  groups = sessions(events, gap);
  if (!map.has(selected)) selected = apps[0]?.key || '';
}
function summary() {
  const delta = minutes - data.yesterday;
  const diff =
    fullDay() && data.yesterday > 0
      ? Math.round(delta) === 0
        ? '与昨天持平'
        : '比昨天' +
          (delta > 0 ? '多' : '少') +
          duration(Math.abs(delta)) +
          '（' +
          Math.abs((100 * delta) / data.yesterday).toFixed(1) +
          '%）'
      : fullDay()
        ? ''
        : '占全天 ' + percent(minutes, total(all));
  return (
    '<div class="summary"><div class="big">' +
    duration(minutes, true) +
    '</div><div class="sub">' +
    (diff ? '<strong>' + diff + '</strong>' : '') +
    '<span>' +
    (sample ? '示例用时' : '本机同步用时') +
    '</span></div></div>'
  );
}
function heading(title, extra = '') {
  return '<div class="row"><h2>' + title + '</h2>' + extra + '</div>';
}
function aggregate() {
  if (apps.length <= 5) return apps;
  const a = apps.slice(0, 4);
  const rest = sum(apps.slice(4).map((x) => x.m));
  const remainder = 100 - sum(a.map((x) => parseInt(x.pct) || 0));
  return [...a, { index: 4, key: '其他', m: rest, pct: remainder ? remainder + '%' : '&lt;1%', more: true }];
}
function appList(limit = 5, bars = true) {
  const list = showAll ? apps : limit === 3 ? apps.slice(0, 3) : aggregate();
  return (
    list
      .map(
        (a) =>
          '<button class="appLine" style="--tone:' +
          color(a.index) +
          '" ' +
          (a.more ? 'data-more' : 'data-app="' + a.index + '"') +
          '>' +
          (!bars && view === 'd' ? '<i class="dot"></i>' : '') +
          icon(a.key) +
          '<span class="name">' +
          esc(name(a.key)) +
          '</span>' +
          (bars ? '<i class="meter"><i style="width:' + (100 * a.m) / apps[0].m + '%"></i></i>' : '') +
          '<span class="duration">' +
          duration(a.m) +
          '</span><span class="pct">' +
          a.pct +
          '</span></button>',
      )
      .join('') +
    (apps.length > limit
      ? '<button class="link" data-more>' +
        (showAll ? '收起' : '查看全部 ' + apps.length + ' 个应用') +
        '</button>'
      : '')
  );
}
function periodTotals() {
  return periods.slice(1).map((part) => sum(timeline.period(part).map(([s, e]) => total(clip(events, s, e)))));
}
function dayParts(vals = periodTotals()) {
  const p = shares(vals);
  return (
    '<div class="parts">' +
    vals
      .map(
        (v, i) =>
          '<button data-part="' +
          (i + 1) +
          '" ' +
          (!v ? 'disabled' : '') +
          '><span>' +
          partNames[i + 1] +
          '</span><strong>' +
          duration(v) +
          '</strong><em>' +
          p[i] +
          '</em></button>',
      )
      .join('') +
    '</div>'
  );
}
function options(id, label, choices, value) {
  return (
    '<select id="' +
    id +
    '" aria-label="' +
    label +
    '">' +
    choices
      .map(([v, n]) => '<option value="' + v + '" ' + (v === value ? 'selected' : '') + '>' + n + '</option>')
      .join('') +
    '</select>'
  );
}
function sessionRows(journal = false) {
  const p = shares(groups.map((g) => total(g.list))),
    longest = Math.max(...groups.map((g) => total(g.list)));
  return groups
    .map((g, i) => {
      const ranked = rank(g.list),
        key = ranked[0].key,
        rest = ranked
          .slice(1, 3)
          .map((r) => esc(name(r.key)))
          .join('、');
      const pause = i ? g.s - groups[i - 1].e : 0;
      return (
        (journal && pause >= 60 ? '<div class="pause">间隔 ' + duration(pause) + '</div>' : '') +
        '<button class="session" data-group="' +
        i +
        '"><span class="when">' +
        clock(g.s) +
        '<em>' +
        clock(g.e) +
        '</em></span>' +
        icon(key) +
        '<span class="name">' +
        esc(name(key)) +
        (journal ? '<small>' + rest + (ranked.length > 3 ? ' 等' : '') + '</small>' : '') +
        '</span><span class="duration">' +
        duration(total(g.list)) +
        (journal && longest === total(g.list) ? '<small>最长一段</small>' : '') +
        '</span><em>' +
        p[i] +
        '</em><span class="arrow">›</span></button>'
      );
    })
    .join('');
}
function extent() {
  return [Math.max(lo, Math.floor(events[0].s / 60) * 60), Math.min(hi, Math.ceil(events.at(-1).e / 60) * 60)];
}
function columns() {
  const [l, r] = extent(),
    cols = [];
  let compact = true;
  for (let t = l; t < r; t += step) {
    const rows = clip(events, t, t + step);
    const title = clock(t) + ' · ' + duration(total(rows));
    const label = timeline.label(t, step === 60 ? 'hour' : '');
    if (label.includes(':')) compact = false;
    cols.push(
      '<button class="bin" title="' +
        title +
        '" aria-label="' +
        title +
        '" data-bin="' +
        t +
        '" ' +
        (!rows.length ? 'disabled' : '') +
        '><span class="stack">' +
        rank(rows)
          .map(
            (a) =>
              '<i style="height:' +
              (100 * a.m) / step +
              '%;background:' +
              color(apps.findIndex((b) => b.key === a.key)) +
              '"></i>',
          )
          .join('') +
        '</span><small>' +
        label +
        '</small></button>',
    );
  }
  return (
    '<div class="hist"><div class="scale"><span>' +
    step +
    '分</span><span>' +
    step / 2 +
    '分</span><span>0</span></div><div class="bins' +
    (compact ? ' hourly' : '') +
    '">' +
    cols.join('') +
    '</div></div>'
  );
}
function overview() {
  return (
    summary() +
    '<div class="row legend">' +
    options(
      'step',
      '统计粒度',
      [
        [60, '按小时'],
        [30, '每 30 分钟'],
        [15, '每 15 分钟'],
      ],
      step,
    ) +
    '<div>' +
    aggregate()
      .map((a) => '<span style="--tone:' + color(a.index) + '"><i class="dot"></i>' + esc(name(a.key)) + '</span>')
      .join('') +
    '</div></div>' +
    columns() +
    '<div class="halves"><section>' +
    heading('应用用时', fullDay() ? '占全天' : '占所选时段') +
    appList() +
    '</section><section>' +
    heading('使用时段', '共 ' + groups.length + ' 段') +
    sessionRows() +
    '</section></div>'
  );
}
function journal() {
  const vals = periodTotals();
  return (
    '<div class="journal"><aside>' +
    summary() +
    '<div class="stripe">' +
    vals.map((v, i) => '<i style="width:' + (100 * v) / minutes + '%;background:' + color(i) + '"></i>').join('') +
    '</div>' +
    dayParts(vals) +
    heading('用时最多') +
    appList(3, false) +
    '</aside><section>' +
    heading(
      currentDate === today() || sample ? '今天的足迹' : '当天的足迹',
      '<button class="link" data-details>查找记录</button>',
    ) +
    '<div class="row grouping">共 ' +
    groups.length +
    ' 段' +
    options(
      'gap',
      '合并间隔',
      [
        [0, '只合并相连记录'],
        [3, '间隔 3 分内合并'],
        [5, '间隔 5 分内合并'],
        [10, '间隔 10 分内合并'],
        [30, '间隔 30 分内合并'],
        [60, '间隔 60 分内合并'],
      ],
      gap,
    ) +
    '</div>' +
    sessionRows(true) +
    '</section></div>'
  );
}
function rail(list, l, r) {
  return (
    '<div class="rail">' +
    clip(list, l, r)
      .map(
        (e) =>
          '<i title="' +
          esc(name(e.key)) +
          ' ' +
          exactClock(e.s) +
          ' – ' +
          exactClock(e.e) +
          '" style="left:' +
          (100 * (e.s - l)) / (r - l) +
          '%;width:' +
          (100 * (e.e - e.s)) / (r - l) +
          '%;background:' +
          color(e.app.index) +
          '"></i>',
      )
      .join('') +
    '</div>'
  );
}
function tickStep(l, r) {
  return [15, 30, 60, 120, 180, 240].find((s) => (r - l) / s <= 7) || 240;
}
function ticks(l, r) {
  const step = tickStep(l, r);
  let out = '';
  for (let t = l; t < r - step * 0.55; t += step)
    out += '<span style="left:' + (100 * (t - l)) / (r - l) + '%">' + clock(t) + '</span>';
  return '<div class="ticks">' + out + '<span>' + clock(r) + '</span></div>';
}
function tracks() {
  const [start, end] = extent(),
    width = zoom ? Math.min(end - start, zoom) : end - start;
  const l = Math.max(start, Math.min(end - width, start + offset)),
    r = l + width;
  offset = l - start;
  const a = apps.find((a) => a.key === selected);
  const rows = events.filter((e) => e.key === a.key);
  const p = shares(rows.map((e) => e.e - e.s));
  const featured = rows
    .map((e, i) => ({ e, i }))
    .sort((a, b) => b.e.e - b.e.s - (a.e.e - a.e.s))
    .slice(0, 5)
    .sort((a, b) => a.i - b.i);
  const byApp = apps.map((a) => []);
  for (const e of events) byApp[e.app.index].push(e);
  const menu =
    options(
      'trackApp',
      '选择应用',
      apps.map((x) => [x.index, esc(name(x.key))]),
      a.index,
    ) +
    options(
      'zoom',
      '时间轴范围',
      [
        [0, '整个时段'],
        [360, '6 小时'],
        [60, '1 小时'],
      ],
      zoom,
    );
  return (
    '<div class="row trackHead">' +
    summary() +
    '<div>' +
    (width < end - start
      ? '<button data-move="-1" aria-label="上一段" ' +
        (l === start ? 'disabled' : '') +
        '>‹</button> ' +
        clock(l) +
        ' – ' +
        clock(r) +
        ' <button data-move="1" aria-label="下一段" ' +
        (r === end ? 'disabled' : '') +
        '>›</button> '
      : '') +
    menu +
    '</div></div>' +
    '<div class="trackScroll"><div class="trackGrid" style="--tick:' +
    (100 * tickStep(l, r)) / (r - l) +
    '%"><div class="track"><strong>应用</strong>' +
    ticks(l, r) +
    '<span>合计</span><span>' +
    (fullDay() ? '占全天' : '时段占比') +
    '</span></div>' +
    apps
      .map(
        (x, i) =>
          '<button class="track" data-track="' +
          i +
          '" aria-pressed="' +
          (x === a) +
          '"><span class="name">' +
          icon(x.key) +
          '<strong>' +
          esc(name(x.key)) +
          '</strong></span>' +
          rail(byApp[i], l, r) +
          '<span>' +
          duration(x.m) +
          '</span><span>' +
          x.pct +
          '</span></button>',
      )
      .join('') +
    '</div></div>' +
    '<section class="selection">' +
    heading(icon(a.key) + esc(name(a.key)), '<button class="link" data-details>查看明细</button>') +
    '<div class="row meta"><span>共 ' +
    rows.length +
    ' 段 · ' +
    (rows.length > 5 ? '显示最长的 5 段' : '最长 ' + duration(Math.max(...rows.map((e) => e.e - e.s)))) +
    '</span><span>占该应用用时</span></div>' +
    featured
      .map(
        ({ e, i }) =>
          '<button class="piece" style="--tone:' +
          color(a.index) +
          '" data-piece="' +
          i +
          '"><span>' +
          exactClock(e.s) +
          ' – ' +
          exactClock(e.e) +
          '</span><i class="meter"><i style="width:' +
          (100 * (e.e - e.s)) / a.m +
          '%"></i></i><span>' +
          exactDuration(e.e - e.s) +
          '</span><em>' +
          p[i] +
          '</em></button>',
      )
      .join('') +
    '</section>'
  );
}
function distribution() {
  let pos = 0;
  const stops = aggregate().map((a) => {
    const from = pos;
    pos += (a.m / minutes) * 100;
    const gap = Math.min(0.24, (pos - from) * 0.1);
    return color(a.index) + ' ' + from + '% ' + (pos - gap) + '%,var(--bg) ' + (pos - gap) + '% ' + pos + '%';
  });
  const [l, r] = extent();
  return (
    '<div class="distribution"><div class="ring" style="--segments:conic-gradient(' +
    stops.join(',') +
    ')"><div><div class="big">' +
    duration(minutes, true) +
    '</div><span>' +
    (sample ? '示例用时' : '本机同步用时') +
    '</span></div></div>' +
    '<section>' +
    heading('应用用时', fullDay() ? '占全天' : '占所选时段') +
    appList(5, false) +
    '</section></div>' +
    '<section class="timeline">' +
    heading(
      (currentDate === today() || sample ? '今日' : '当天') + '时间线 <small>共 ' + groups.length + ' 段</small>',
      '<button data-details class="link">查看明细　›</button>',
    ) +
    rail(events, l, r) +
    ticks(l, r) +
    dayParts() +
    '</section>'
  );
}
function updateStatus() {
  const stamp = data?.sync?.at && new Date(data.sync.at);
  const synced = stamp
    ? (dateKey(stamp) === today() ? '' : dateKey(stamp) + ' ') + stamp.toTimeString().slice(0, 5)
    : '';
  const lastSync = synced ? ' · 上次同步 ' + synced : '';
  const sourceLabel = $('#sourceLabel');
  sourceLabel.dataset.source = sample ? 'sample' : !offline && data?.sync?.ok ? 'local' : 'offline';
  sourceLabel.textContent = sample ? '示例数据' : offline ? (data ? '离线记录' : '未连接') : '本机记录';
  const status = $('#status');
  if (sample) status.textContent = '示例数据 · 仅供预览';
  else if (invalidDate) status.textContent = '日期或时区无效';
  else if (offline) status.textContent = '本机服务不可用' + lastSync;
  else if (!data) status.textContent = '';
  else
    status.textContent = data.sync?.ok
      ? '上次同步 ' + synced + ' · 每 5 分钟同步'
      : data.sync?.missing
        ? '有 ' + data.sync.missing + ' 段缺少空闲状态，已保留原记录'
        : '同步未完成' + lastSync + ' · 显示本机已有记录';
  if (data && timeline.repeated) status.textContent += ' · 拨慢时钟后，¹ 和 ² 区分首次和再次出现的时刻';
  const zoneHint = data?.timeZone
    ? '本地时区 ' + data.timeZone + ' · 当天共 ' + exactDuration(timeline.dayMinutes)
    : '';
  $('#calendar').title = zoneHint;
  sourceLabel.title = [status.textContent, zoneHint].filter(Boolean).join(' · ');
}
function render(reason = 'load') {
  const previous = root.dataset.view;
  const scroll = $('.trackScroll');
  const scrollTop = scroll?.scrollTop;
  const binOffset = ['silent', 'more', 'gap'].includes(reason) ? $('.bins')?.scrollLeft : 0;
  const active = document.activeElement;
  const focusId = $('#screen').contains(active) ? active.id : '';
  updateStatus();
  root.dataset.view = view;
  document
    .querySelectorAll('nav button')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
  // 用 UTC 对日期本身做日历运算，避免跳过整日的时区把日期标签自动改成次日。
  const d = new Date(currentDate + 'T00:00:00Z');
  $('#source').value = sample ? 'sample' : 'local';
  $('#date').value = currentDate;
  $('#date').max = today();
  $('#date').disabled = sample;
  $('#prev').disabled = sample;
  $('#next').disabled = sample || currentDate >= today();
  $('#today').hidden = sample || currentDate === today();
  $('#dateLabel').textContent =
    (!sample && currentDate === today() ? '今天 · ' : '') +
    (d.getUTCMonth() + 1) +
    '月' +
    d.getUTCDate() +
    '日 周' +
    '日一二三四五六'[d.getUTCDay()];
  $('#range').hidden = $('#part').selectedIndex !== 4;
  const screen = $('#screen');
  if (!data) {
    screen.innerHTML = invalidDate
      ? '<div class="empty">日期或时区无效，请选择其他日期或检查系统时区</div>'
      : offline
        ? '<div class="empty">没有连上本机服务<br><button class="link" data-retry>重新连接</button>　<button class="link" data-demo>使用示例数据</button></div>'
        : '<div class="empty">读取本机记录中…</div>';
    return;
  }
  prepare();
  screen.innerHTML =
    hi < lo || !Number.isFinite(lo + hi)
      ? '<div class="empty">请选择同一天内的有效时段</div>'
      : hi === lo && timeline.dayMinutes > 0
        ? '<div class="empty">时钟拨快，所选时段不存在</div>'
        : !events.length
          ? '<div class="empty">这段时间没有记录<br><button class="link" data-part="0">查看全天</button>　<button class="link" data-demo>使用示例数据</button></div>'
          : { a: overview, b: journal, c: tracks, d: distribution }[view]();
  if (scrollTop && $('.trackScroll')) $('.trackScroll').scrollTop = scrollTop;
  if (binOffset && $('.bins')) $('.bins').scrollLeft = binOffset;
  if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
  else if (active.matches('[data-track]')) $('.track[aria-pressed="true"]')?.focus({ preventScroll: true });
  else if (active.matches('[data-move]'))
    screen.querySelector('[data-move="' + active.dataset.move + '"]')?.focus({ preventScroll: true });
  else if (active.matches('[data-more]'))
    screen.querySelector('button.link[data-more]')?.focus({ preventScroll: true });
  dayMotion.screen(screen, reason, previous, view);
}
function apiDayUrl(titles = false) {
  const query = new URLSearchParams({ date: currentDate, tz: zone });
  if (titles) query.set('titles', '1');
  return '/api/day?' + query;
}
async function loadDay(silent = false) {
  const id = ++request;
  zone = browserZone();
  invalidDate = false;
  if (!silent) offline = false;
  currentDate = sample ? sampleDate : day;
  if (sample) {
    data = demo;
    timeline = dayClock(demo);
    render();
    return;
  }
  if (!silent) {
    data = null;
    render();
  }
  try {
    const res = await fetch(apiDayUrl(), {
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    });
    if (id !== request) return;
    if (res.status === 400) {
      data = null;
      offline = false;
      invalidDate = true;
      render('silent');
      return;
    }
    if (!res.ok) throw Error();
    const next = await res.json();
    if (id !== request) return;
    if (
      silent &&
      data?.sync?.at &&
      data.sync.at === next.sync?.at &&
      data.sync.ok === next.sync?.ok &&
      data.startMs === next.startMs &&
      data.timeZone === next.timeZone &&
      !offline
    )
      return;
    offline = false;
    data = next;
    timeline = dayClock(next);
  } catch {
    if (id !== request) return;
    offline = true;
    if (data) updateStatus();
    else render('silent');
    return;
  }
  render(silent ? 'silent' : 'load');
}
function drawPopup() {
  const needle = ($('#search').value || '').trim().toLowerCase();
  const filtered = popup.filter((r) =>
    (name(r.key) + ' ' + exactClock(r.s) + ' ' + (r.title || '')).toLowerCase().includes(needle),
  );
  $('#entries').innerHTML =
    filtered
      .map(
        (r) =>
          '<div class="line"><span>' +
          exactClock(r.s) +
          ' – ' +
          exactClock(r.e) +
          '</span>' +
          icon(r.key) +
          '<span>' +
          esc(name(r.key)) +
          (r.title ? '<small>' + esc(r.title) + '</small>' : '') +
          '</span><span>' +
          exactDuration(r.e - r.s) +
          '</span></div>',
      )
      .join('') || '<div class="empty">没有匹配记录</div>';
}
function openDetails(rows, title) {
  popup = rows.map((r) => ({ ...r }));
  $('#titles').checked = false;
  $('#privacy').hidden = sample;
  $('#detailTitle').textContent = title + ' · ' + exactDuration(total(rows));
  $('#detailBody').innerHTML =
    '<input type="search" id="search" placeholder="查找应用或时间" aria-label="查找记录"><div id="entries"></div>';
  $('#search').oninput = drawPopup;
  drawPopup();
  $('#details').showModal();
  dayMotion.details($('#details'));
}
$('#titles').onchange = async () => {
  if (zone !== browserZone() || lastToday !== today()) {
    refresh();
    if (!$('#details').open) return;
  }
  const rows = popup;
  if ($('#titles').checked) {
    try {
      const res = await fetch(apiDayUrl(true), {
        cache: 'no-store',
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) throw Error();
      const full = await res.json();
      if (popup !== rows || !$('#titles').checked) return;
      if (full.startMs !== data?.startMs || full.timeZone !== data?.timeZone) throw Error();
      const titles = new Map(full.events.map((r) => [r[0], r[3]]));
      for (const r of rows) r.title = titles.get(r.original ?? r.s);
    } catch {
      if (popup === rows) {
        $('#titles').checked = false;
        $('#detailTitle').textContent = '标题加载失败，请重试';
      }
    }
  } else for (const r of rows) delete r.title;
  drawPopup();
};
$('#close').onclick = () => $('#details').close();
$('#details').onclose = () => {
  popup = [];
  $('#detailBody').replaceChildren();
  $('#titles').checked = false;
};
function changeDate(value) {
  if (!value || value > today()) return;
  lastToday = today();
  day = value;
  offset = 0;
  loadDay();
}
for (const [button, n] of [
  ['#prev', -1],
  ['#next', 1],
])
  $(button).onclick = () => {
    const d = new Date(day + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    changeDate(d.toISOString().slice(0, 10));
  };
$('#today').onclick = () => changeDate(today());
$('#date').onchange = (e) => changeDate(e.target.value);
$('#source').onchange = (e) => {
  sample = e.target.value === 'sample';
  offset = 0;
  loadDay();
};
document.addEventListener('change', (e) => {
  const val = Number(e.target.value);
  switch (e.target.id) {
    case 'part':
    case 'start':
    case 'end':
      offset = 0;
      break;
    case 'gap':
      gap = val;
      break;
    case 'step':
      step = val;
      break;
    case 'trackApp':
      selected = apps[val].key;
      break;
    case 'zoom':
      zoom = val;
      offset = 0;
      break;
    default:
      return;
  }
  render(e.target.id);
  if (e.target.id === 'trackApp')
    $('.track[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.view) {
    if (view === d.view) return;
    view = d.view;
    save('view', view);
    showAll = false;
  } else if ('more' in d) showAll = !showAll;
  else if ('demo' in d) {
    sample = true;
    loadDay();
    return;
  } else if ('retry' in d) {
    loadDay();
    return;
  } else if ('part' in d) {
    $('#part').selectedIndex = +d.part;
    offset = 0;
  } else if ('track' in d) {
    selected = apps[d.track].key;
  } else if ('move' in d) {
    offset += Number(d.move) * zoom;
  } else if ('bin' in d) return openDetails(clip(events, +d.bin, +d.bin + step), clock(+d.bin) + ' 明细');
  else if ('app' in d) {
    const k = apps[d.app].key;
    return openDetails(
      events.filter((r) => r.key === k),
      name(k),
    );
  } else if ('group' in d) {
    const g = groups[d.group];
    return openDetails(g.list, clock(g.s) + ' – ' + clock(g.e));
  } else if ('piece' in d) return openDetails([events.filter((r) => r.key === selected)[d.piece]], name(selected));
  else if ('details' in d)
    return openDetails(
      view === 'c' ? events.filter((r) => r.key === selected) : events,
      view === 'c' ? name(selected) : '使用明细',
    );
  else return;
  render(Object.keys(d)[0]);
});
function refresh() {
  if (document.hidden) return;
  const now = today();
  const followToday = day === lastToday || day > now;
  const reset = zone !== browserZone() || (followToday && lastToday !== now);
  if (followToday) day = now;
  lastToday = now;
  if (sample) return;
  if (reset) {
    // 即使上次同步时间没变，换时区也必须重算当前日期和昨天，不能继续显示旧明细。
    if ($('#details').open) $('#details').close();
    offset = 0;
    loadDay();
  } else if (day === now && !$('#details').open) {
    loadDay(true);
  }
}
document.addEventListener('visibilitychange', refresh);
window.addEventListener('focus', () => {
  if (zone !== browserZone() || lastToday !== today()) refresh();
});
setInterval(refresh, 60000);
appearance.init();
loadDay();
