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

const dayClock = dayCompare.clock;
const clock = (m) => timeline.label(m);
const exactClock = (m) => timeline.label(m, 'seconds');
function exactDuration(m) {
  if (!m) return '0秒';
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
function shares(nums, units = 100) {
  const base = sum(nums);
  if (!base) return nums.map(() => '—');
  const raw = nums.map((v) => (units * v) / base),
    floor = raw.map(Math.floor);
  const order = raw.map((v, i) => [i, v - floor[i]]).sort((a, b) => b[1] - a[1]);
  order.slice(0, units - sum(floor)).forEach(([i]) => floor[i]++);
  return floor.map((v, i) => (!v && nums[i] ? '&lt;1%' : v + '%'));
}
// 展开「其他」时只分配该组的整数百分点，避免切换总览或展开列表后前四名相差 1%。
function appShares(nums) {
  if (nums.length <= 5) return shares(nums);
  const tail = nums.slice(4);
  const labels = shares([...nums.slice(0, 4), sum(tail)]);
  const points = parseInt(labels.pop(), 10) || 0;
  return [...labels, ...shares(tail, points)];
}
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
    [990, 1008, '其他'],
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
// 这些图片仅用于示例。本机记录只使用当前设备解析出的图标。
const sampleIcons = {
  wps: 'wps',
  msedge: 'edge',
  weixin: 'weixin',
  potplayermini64: 'pot',
};
const appBase = (exe) =>
  exe
    .split(/[\\/]/)
    .at(-1)
    .replace(/\.exe$/i, '') || 'unknown';
let localApps = new Map();
const periods = [
  [0, 1440],
  [0, 720],
  [720, 1080],
  [1080, 1440],
];
const partNames = ['全天', '上午', '下午', '晚上'];
const sampleDate = '2026-12-19';
const estimateSwitch = $('#includeEstimates');
estimateSwitch.checked = read('includeEstimates') === 'yes';
let coverage = null;
// 沿用用户原来的启动视图，此后记住最后选定的总览主题。
const savedStart = read('startup');
if (['a', 'b', 'c', 'd'].includes(savedStart)) {
  save('view', savedStart);
  save('startup', 'last');
}
const initialView = read('view');
let view = ['a', 'b', 'c', 'd'].includes(initialView) ? initialView : 'd';
const params = new URLSearchParams(location.search);
let sample = location.protocol === 'file:' || params.has('demo');
const requestedDay = params.get('date');
function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value > today() || value.startsWith('0000')) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value;
}
let day = validDate(requestedDay) ? requestedDay : today(),
  data = null,
  previousDay = null,
  previousUnavailable = false,
  comparison = null,
  trackRows = [],
  popupDay = null,
  popupClock = null,
  timeline = dayClock(demo),
  zone = browserZone(),
  lastToday = today(),
  offline = false,
  invalidDate = false,
  selected = '',
  gap = 3,
  step = 15,
  zoom = 0,
  offset = null;
let all = [],
  events = [],
  apps = [],
  lo = 0,
  hi = 1440,
  minutes = 0,
  request = 0,
  popup = [],
  currentDate = '';
function span(wallRange) {
  const part = $('#part').selectedIndex;
  if (part === 0) return [[0, timeline.dayMinutes]];
  if (periods[part]) return timeline.period(wallRange);
  const [from, to] = wallRange;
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
      g.e = Math.max(g.e, e.e);
      g.list.push(e);
    }
  }
  return blocks;
}
const name = (k) => (!sample && localApps.get(k)?.name) || names[k] || k;
const color = (i) => 'var(--c' + Math.min(i, 4) + ')';
function icon(k) {
  const id = sample && location.protocol !== 'file:' && Object.hasOwn(sampleIcons, k) ? sampleIcons[k] : null;
  const src = sample ? id && '/reports/day-icons/' + id + '.png' : localApps.get(k)?.src;
  const background = sample ? '' : localApps.get(k)?.background || '';
  const label = k === '其他' ? '⠿' : Array.from(name(k))[0]?.toUpperCase() || '?';
  return (
    '<span class="icon" aria-hidden="true">' +
    esc(label) +
    (src ? '<img alt="" data-background="' + esc(background) + '" src="' + esc(src) + '">' : '') +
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
// 图标批量异步加载，重复出现的应用共享一个图片地址。取图失败不影响时间线。
async function loadAppIcons(id, checkOnly = false, attempt = 0) {
  try {
    const query = new URLSearchParams({ date: currentDate, tz: zone });
    if (checkOnly && data?.iconRevision != null) query.set('since', data.iconRevision);
    const response = await fetch('/api/apps?' + query, { signal: AbortSignal.timeout(12000) });
    if (!response.ok || response.status === 204) return;
    const entries = await response.json();
    if (request !== id || sample || !Array.isArray(entries)) return;
    if (response.headers.get('X-Icons-Pending') === '1' && attempt < 4) {
      setTimeout(
        () => {
          if (id === request && !document.hidden) void loadAppIcons(id, false, attempt + 1);
        },
        1500 * (attempt + 1),
      );
    } else if (response.headers.has('X-Icons-Revision'))
      data.iconRevision = Number(response.headers.get('X-Icons-Revision'));
    const next = new Map();
    for (const { exe, name: product, png, background } of entries) {
      const key = appBase(exe).toLowerCase();
      // 保留中文系统名和产品别名，其他应用可以用本机版本信息纠正进程名。
      const label = ['weixin', 'wechat', 'explorer', 'windowsterminal', 'searchhost', 'wps'].includes(key)
        ? ''
        : product;
      const old = localApps.get(key);
      if (old?.png === png && old?.name === label && old?.background === background) next.set(key, old);
      else {
        const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
        next.set(key, {
          name: label,
          png,
          background,
          src: URL.createObjectURL(new Blob([bytes], { type: 'image/png' })),
        });
      }
    }
    if (next.size === localApps.size && [...next].every(([key, item]) => item === localApps.get(key))) return;
    for (const [key, item] of localApps) if (next.get(key) !== item) URL.revokeObjectURL(item.src);
    localApps = next;
    render('silent');
    if ($('#analysis').open) $('#reportSort')?.onchange();
    if ($('#applications').open) drawApps(true);
    if ($('#details').open) drawPopup(true);
  } catch {
    // 本机服务或图标助手暂不可用时保留首字。
  }
}
function records(list, estimated = false) {
  return (list ?? []).map(([s, e, exe, title], sourceIndex) => {
    const base = appBase(exe);
    const key = base.toLowerCase();
    if (!names[key]) names[key] = base;
    return { s, e, key, title, sourceIndex, estimated };
  });
}
function dayRows(dayData) {
  const original = records(dayData?.events);
  const measured = dayCompare.timeline(original);
  const estimates = records(dayData?.sampling?.estimates, true);
  const combined =
    estimateSwitch.checked && estimates.length ? measured.concat(estimates).sort((a, b) => a.s - b.s) : measured;
  return { measured, estimates, combined, overlap: dayData?.overlapMs || measured !== original };
}
function byRange(list, ranges) {
  return ranges.flatMap(([s, e]) => (s < e ? clip(list, s, e) : []));
}
function prepare() {
  const wallRange = periods[$('#part').selectedIndex] || [
    $('#start').valueAsNumber / 60000,
    $('#end').valueAsNumber / 60000,
  ];
  const ranges = span(wallRange);
  lo = ranges[0]?.[0];
  hi = ranges.at(-1)?.[1];
  const current = dayRows(data);
  const until = dayCompare.confirmedEnd(data);
  const confirmed = (rows) => (until === null || until >= timeline.dayMinutes ? rows : clip(rows, 0, until));
  all = confirmed(current.combined);
  events = byRange(all, ranges);
  coverage = null;
  if (data.sampling && !sample) {
    const selected = (rows) => byRange(confirmed(rows), ranges);
    coverage = dayCompare.coverage(
      selected(data.sampling.active.map(([s, e]) => ({ s, e }))),
      selected(current.measured),
      selected(current.estimates),
      estimateSwitch.checked,
    );
  }
  const match = dayCompare.match(data, previousDay, ranges, wallRange);
  const reference = dayRows(previousDay);
  if (current.overlap || reference.overlap) $('#status').textContent += ' · 重叠时间只计入较晚开始的应用';
  const prior = byRange(reference.combined, match.ranges);
  if (coverage?.enabled && coverage.estimatedMs)
    $('#status').textContent += ' · 含估算 ' + exactDuration(coverage.estimatedMs / 60000);
  const reason =
    until === null
      ? '未确认同步截止时间，暂不比较'
      : previousDay && !match.ranges.length
        ? '前一天没有对应的当地时段，暂不比较'
        : '';
  comparison = { ...match, prior, minutes: total(prior), reason };
  minutes = total(events);
  apps = rank(events);
  const pts = appShares(apps.map((a) => a.m));
  apps.forEach((a, i) => {
    a.pct = pts[i];
    a.index = i;
  });
  const map = new Map(apps.map((a) => [a.key, a]));
  events.forEach((r) => (r.app = map.get(r.key)));
  if (!map.has(selected)) selected = apps[0]?.key || '';
}
function changeText(now, then) {
  const ms = Math.round((now - then) * 60000);
  if (!ms) return '持平';
  const magnitude = Math.abs(ms) / 60000;
  const pct = then ? (100 * magnitude) / then : 0;
  return (
    (ms > 0 ? '多' : '少') +
    duration(magnitude) +
    (then ? ' · ' + (pct < 0.05 ? '&lt;0.1' : pct.toFixed(1)) + '%' : '')
  );
}
function compareLabel(compact = false) {
  if (!comparison.minutes) return '';
  const reference = !sample && currentDate !== today() ? '前日' : '昨天';
  const label = '比' + reference + (comparison.cutoff || !fullDay() ? '同期' : '');
  const change = changeText(minutes, comparison.minutes);
  return (change === '持平' ? label.replace('比', '与') : label) + (compact ? change.split(' · ')[0] : change);
}
function scopeLabel() {
  const included = coverage?.enabled && coverage.estimatedMs;
  if (!fullDay()) {
    const part = $('#part').selectedIndex;
    const ratio = periods[part] ? shares(periodTotals())[part - 1] : percent(minutes, total(all));
    return '占全天 ' + ratio + (included ? ' · 含估算' : '');
  }
  return sample ? '示例用时' : included ? '用时（含估算）' : '已记录用时';
}
function aggregate() {
  if (apps.length <= 5) return apps;
  const a = apps.slice(0, 4);
  const rest = sum(apps.slice(4).map((x) => x.m));
  const combined = [...a, { index: 4, key: '其他', m: rest, more: true }];
  const parts = shares(combined.map((x) => x.m));
  return combined.map((x, i) => ({ ...x, pct: parts[i] }));
}
function appLine(a) {
  const key = name(a.key);
  const action = 'data-app="' + a.index + '"';
  const meter = '<i class="meter"><i style="width:' + (100 * a.m) / minutes + '%"></i></i>';
  return (
    '<button class="appLine" style="--tone:' +
    color(a.index) +
    '" ' +
    action +
    ' aria-haspopup="dialog" title="' +
    esc(key) +
    ' · ' +
    exactDuration(a.m) +
    ' · ' +
    a.pct +
    '">' +
    icon(a.key) +
    '<span class="name">' +
    esc(key) +
    '</span>' +
    meter +
    '<span class="duration">' +
    duration(a.m) +
    '</span><span class="pct">' +
    a.pct +
    '</span></button>'
  );
}
// 搜索时保留列表打开时的高度，避免匹配数变化带着搜索框上下跳动。
function showList(dialog) {
  dialog.style.removeProperty('--initial-height');
  dialog.showModal();
  dialog.style.setProperty('--initial-height', dialog.offsetHeight + 'px');
}
function drawApps(keepPosition = false) {
  const query = $('#appSearch').value.trim().toLowerCase();
  const other = $('#applications').dataset.group === 'other';
  const subset = other ? apps.slice(4) : apps;
  const list = subset.filter((a) => (name(a.key) + ' ' + a.key).toLowerCase().includes(query));
  const result = $('#appResults');
  const top = keepPosition ? result.scrollTop : 0;
  const durationSum = sum(list.map((a) => a.m));
  const ratio =
    list.length === 1 ? list[0].pct : other && !query ? aggregate().at(-1).pct : percent(durationSum, minutes);
  $('#appMatches').textContent =
    list.length +
    ' 个应用 · ' +
    (durationSum ? exactDuration(durationSum) : '0分') +
    (query || other ? ' · 占' + (fullDay() ? '全天 ' : '所选时段 ') + ratio.replace('&lt;', '<') : '');
  result.innerHTML = list.map((a) => appLine(a)).join('') || '<div class="empty">没有匹配的应用</div>';
  result.scrollTop = top;
}
function openApps(other = false) {
  $('#applications').dataset.group = other ? 'other' : 'all';
  $('#appsTitle').textContent = other ? '其他应用' : '应用用时';
  $('#appSearch').value = '';
  drawApps();
  showList($('#applications'));
  dayMotion.screen($('#applications'), 'more');
}
$('#appSearch').oninput = () => drawApps();
$('#closeApps').onclick = () => $('#applications').close();
$('#applications').onclose = () => {
  $('#appResults').replaceChildren();
  $('#appSearch').value = '';
};
function periodTotals() {
  return periods.slice(1).map((part) => sum(timeline.period(part).map(([s, e]) => total(clip(all, s, e)))));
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
function extent() {
  return [Math.max(lo, Math.floor(events[0].s / 60) * 60), Math.min(hi, Math.ceil(events.at(-1).e / 60) * 60)];
}
// 时间线上的短记录可能不足一个像素。按可点击的宽度分段，明细仍精确到每一条记录。
const narrowTimeline = matchMedia('(max-width: 760px)');
narrowTimeline.addEventListener('change', () => {
  if (view === 'd' && $('.timeline')) render('silent');
});
function timelineSlots(l, r) {
  const limit = narrowTimeline.matches ? 14 : 48;
  const step = [1, 2, 5, 10, 15, 30, 60].find((n) => (r - l) / n <= limit) ?? 120;
  let slots = '';
  let first = true;
  for (let from = l; from < r; from += step) {
    const until = Math.min(from + step, r);
    const rows = clip(events, from, until);
    if (!rows.length) continue;
    const label = clock(from) + ' – ' + clock(until) + ' · ' + exactDuration(total(rows)) + ' · 查看明细';
    slots +=
      '<button class="timeHit" data-bin="' +
      from +
      '" data-until="' +
      until +
      '" aria-label="' +
      label +
      '" tabindex="' +
      (first ? '0' : '-1') +
      '" style="left:' +
      ((from - l) / (r - l)) * 100 +
      '%;width:' +
      ((until - from) / (r - l)) * 100 +
      '%"></button>';
    first = false;
  }
  return slots;
}
function rail(list, l, r) {
  return (
    '<div class="rail" role="group" aria-label="使用时间线，可用左右方向键查看时段">' +
    clip(list, l, r)
      .map(
        (e) =>
          '<i data-tone="' +
          Math.min(4, e.app.index) +
          '" title="' +
          esc(name(e.key)) +
          ' ' +
          exactClock(e.s) +
          ' – ' +
          exactClock(e.e) +
          ' · ' +
          exactDuration(e.e - e.s) +
          (e.estimated ? ' · 估算' : '') +
          '" style="left:' +
          (100 * (e.s - l)) / (r - l) +
          '%;width:' +
          (100 * (e.e - e.s)) / (r - l) +
          '%;background:' +
          color(e.app.index) +
          '"></i>',
      )
      .join('') +
    timelineSlots(l, r) +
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
// 空偏移表示重新定位。手动翻页时保留用户选择的区间，即使该应用在其中没有记录。
function trackOffset(minute) {
  return zoom ? Math.floor((minute - extent()[0]) / zoom) * zoom : 0;
}
function selectTrack(index) {
  selected = apps[index].key;
  const left = extent()[0] + offset;
  if (zoom && !events.some((e) => e.key === selected && e.e > left && e.s < left + zoom)) offset = null;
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
      ? '上次同步 ' + synced + (data.sync.pending ? ' · 部分用时待确认' : ' · 每 5 分钟同步')
      : data.sync?.missing
        ? '有 ' + data.sync.missing + ' 段缺少空闲状态，已保留原记录'
        : data.sync?.stale
          ? '采集记录尚未更新' + lastSync
          : '同步未完成' + lastSync + ' · 显示本机已有记录';
  if (data && timeline.repeated) status.textContent += ' · 拨慢时钟后，¹ 和 ² 区分首次和再次出现的时刻';
  const zoneHint = data?.timeZone
    ? '本地时区 ' + data.timeZone + ' · 当天共 ' + exactDuration(timeline.dayMinutes)
    : '';
  $('#calendar').title = zoneHint;
  sourceLabel.title = [status.textContent, zoneHint].filter(Boolean).join(' · ');
}
function emptyDay() {
  const todayEmpty = currentDate === today() && !sample;
  const headline = !fullDay() ? '这个时段没有记录' : todayEmpty ? '今天还没有使用记录' : '这一天没有使用记录';
  const note = !fullDay()
    ? ''
    : todayEmpty && !offline && data.sync?.ok
      ? '本机记录每 5 分钟自动更新'
      : '可以切换日期，回看其他日子的记录';
  let action = '';
  if (!fullDay()) action = '<button class="link" data-part="0">查看全天　›</button>';
  else if (!sample && (data.yesterday > 0 || previousDay)) {
    const prior = previousDay ? total(dayRows(previousDay).combined) : data.yesterday;
    if (prior > 0)
      action =
        '<button class="link" data-previous>回看' +
        (todayEmpty ? '昨天' : '前一天') +
        ' · ' +
        duration(prior) +
        '　›</button>';
  }
  return (
    '<div class="empty blankDay"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="19"/><path d="M24 13v12l8 5"/></svg><h2>' +
    headline +
    '</h2>' +
    (note ? '<p>' + note + '</p>' : '') +
    action +
    '</div>'
  );
}
function render(reason = 'load') {
  const previous = root.dataset.view;
  $('#analyze').disabled = true;
  document
    .querySelectorAll('.periodPicker button')
    .forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.part === $('#part').selectedIndex)));
  const active = document.activeElement;
  const focusId = $('#screen').contains(active) ? active.id : '';
  updateStatus();
  root.dataset.view = view;
  document
    .querySelectorAll('.viewChoices [data-view]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
  // 用 UTC 对日期本身做日历运算，避免跳过整日的时区把日期标签自动改成次日。
  const d = new Date(currentDate + 'T00:00:00Z');
  $('#source').value = sample ? 'sample' : 'local';
  $('#date').value = currentDate;
  $('#date').max = today();
  $('#date').disabled = sample;
  $('.datebar').classList.toggle('example', sample);
  $('#prev').disabled = sample;
  $('#next').disabled = sample || currentDate >= today();
  $('#today').hidden = sample || currentDate === today();
  $('#dateLabel').textContent =
    (!sample && currentDate === today() ? '今天 · ' : '') +
    (d.getUTCFullYear() !== new Date().getFullYear() ? d.getUTCFullYear() + '年' : '') +
    (d.getUTCMonth() + 1) +
    '月' +
    d.getUTCDate() +
    '日　周' +
    '日一二三四五六'[d.getUTCDay()];
  $('#range').hidden = $('#part').selectedIndex !== 4;
  const screen = $('#screen');
  $('#chartTip').hidden = true;
  if (!data) {
    screen.innerHTML = invalidDate
      ? '<div class="empty">日期或时区无效，请选择其他日期或检查系统时区</div>'
      : offline
        ? '<div class="empty">没有连上本机服务<br><button class="link" data-retry>重新连接</button>　<button class="link" data-demo>使用示例数据</button></div>'
        : '<div class="empty">读取本机记录中…</div>';
    return;
  }
  prepare();
  $('#analyze').disabled = !events.length;
  screen.innerHTML =
    hi < lo || !Number.isFinite(lo + hi)
      ? '<div class="empty">请选择同一天内的有效时段</div>'
      : hi === lo && timeline.dayMinutes > 0
        ? '<div class="empty">时钟拨快，所选时段不存在</div>'
        : !events.length
          ? emptyDay()
          : { a: overview, b: journal, c: tracks, d: distribution }[view]();
  if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
  else if (active.matches('[data-track]')) $('[data-track][aria-pressed="true"]')?.focus({ preventScroll: true });
  else if (active.matches('[data-move]'))
    screen.querySelector('[data-move="' + active.dataset.move + '"]')?.focus({ preventScroll: true });
  else if (active.matches('.parts button'))
    screen.querySelector('.parts [data-part="' + active.dataset.part + '"]')?.focus({ preventScroll: true });
  dayMotion.screen(screen, reason, previous, view);
}
function apiDayUrl(titles = false, date = currentDate) {
  const query = new URLSearchParams({ date, tz: zone });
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
    previousDay = demoPrior;
    previousUnavailable = false;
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
    next.date ??= currentDate;
    if (
      silent &&
      data?.sync?.at &&
      data.sync.at === next.sync?.at &&
      data.sync.ok === next.sync?.ok &&
      data.sync.pending === next.sync?.pending &&
      data.sync.missing === next.sync?.missing &&
      data.sync.stale === next.sync?.stale &&
      data.iconRevision === next.iconRevision &&
      data.startMs === next.startMs &&
      data.timeZone === next.timeZone &&
      !offline &&
      !previousUnavailable
    )
      return;
    // 仅在前日有记录时，读取同一时区下不含窗口标题的前日明细。
    let prior = null,
      failed = false;
    if ((next.yesterday > 0 || next.yesterdayHasEstimates) && dayCompare.confirmedEnd(next) !== null) {
      const prev = new Date(currentDate + 'T00:00:00Z');
      prev.setUTCDate(prev.getUTCDate() - 1);
      try {
        const prevDate = prev.toISOString().slice(0, 10);
        const res = await fetch(apiDayUrl(false, prevDate), {
          cache: 'no-store',
          signal: AbortSignal.timeout(3500),
        });
        if (!res.ok) throw Error();
        const candidate = await res.json();
        if (
          (!candidate.events?.length && !candidate.sampling?.estimates?.length) ||
          candidate.endMs !== next.startMs ||
          candidate.timeZone !== next.timeZone
        )
          throw Error();
        candidate.date ??= prevDate;
        prior = candidate;
      } catch {
        failed = true;
      }
      if (id !== request) return;
    }
    previousDay = prior;
    previousUnavailable = failed;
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
  if (data.appIcons && data.events.length) void loadAppIcons(id);
}
function drawPopup(keepPosition = false) {
  const container = $('#entries');
  const position = keepPosition ? container.scrollTop : 0;
  const anchor = position && [...container.children].find((row) => row.offsetTop + row.offsetHeight > position);
  const delta = anchor ? position - anchor.offsetTop : 0;
  const needle = ($('#search').value || '').trim().toLowerCase();
  const moment = /^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(needle);
  const from = moment && +moment[1] * 60 + Number(moment[2]) + Number(moment[3] || 0) / 60;
  const ranges = moment ? popupClock.period([from, from + (moment[3] ? 1 / 60 : 1)]) : [];
  const filtered = popup.filter((r) =>
    moment
      ? ranges.some(([s, e]) => r.s < e && r.e > s)
      : (name(r.key) + ' ' + r.key + ' ' + popupClock.label(r.s, 'seconds') + ' ' + (r.title || ''))
          .toLowerCase()
          .includes(needle),
  );
  const subtotal = total(filtered);
  const estimatedCount = filtered.filter((r) => r.estimated).length;
  $('#matches').textContent = needle
    ? '匹配 ' +
      filtered.length +
      ' 条 · ' +
      exactDuration(subtotal) +
      ' · 占所查记录 ' +
      percent(subtotal, total(popup))
    : estimatedCount
      ? '实测 ' + (popup.length - estimatedCount) + ' 条 · 估算 ' + estimatedCount + ' 条'
      : '共 ' + popup.length + ' 条记录';
  // 单应用详情用最长一条作固定标尺，筛选后也可直接比较时长。
  const longest = container.classList.contains('sameApp')
    ? popup.reduce((max, row) => Math.max(max, elapsedMs(row)), 0)
    : 0;
  if (longest && !needle) $('#matches').textContent += ' · 最长 ' + exactDuration(longest / 60000);
  container.innerHTML =
    filtered
      .map((r) => {
        const time = popupClock.label(r.s, 'seconds') + ' – ' + popupClock.label(r.e, 'seconds');
        const note = r.estimated ? '同应用短间隙 · 估算' : r.title;
        const info = longest
          ? `<i class="meter" aria-hidden="true" title="最长一条为 ${exactDuration(longest / 60000)}"><i style="width:${(100 * elapsedMs(r)) / longest}%"></i></i>`
          : esc(name(r.key));
        return `<div class="line" data-at="${r.s}"><span>${time}</span>${longest ? '' : icon(r.key)}
          <span class="recordInfo">${info}${note ? '<small>' + esc(note) + '</small>' : ''}</span>
          <span>${exactDuration(r.e - r.s)}</span></div>`;
      })
      .join('') || '<div class="empty">没有匹配记录</div>';
  const nextAnchor = anchor && container.querySelector('[data-at="' + anchor.dataset.at + '"]');
  container.scrollTop = nextAnchor ? nextAnchor.offsetTop + delta : position;
}
function openDetails(rows, title, source = data) {
  popupDay = source;
  popupClock = source === data ? timeline : dayClock(source);
  popup = rows.map((r) => ({ ...r }));
  $('#titles').checked = false;
  $('#privacy').hidden = sample || rows.every((row) => row.estimated);
  const extra = total(rows.filter((row) => row.estimated));
  $('#detailTitle').textContent =
    title + ' · ' + exactDuration(total(rows)) + (extra ? '（含估算 ' + exactDuration(extra) + '）' : '');
  $('#search').value = '';
  const single =
    rows.length > 1 && rows.every((row) => row.key === rows[0].key) && title.includes(name(rows[0].key));
  $('#entries').classList.toggle('sameApp', single);
  $('#search').placeholder = single ? '查找时刻，如 10:30' : '查找应用或时刻，如 10:30';
  $('#details .searchField').hidden = rows.length === 1;
  $('#search').oninput = () => drawPopup();
  drawPopup();
  showList($('#details'));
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
      const res = await fetch(apiDayUrl(true, popupDay.date || currentDate), {
        cache: 'no-store',
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) throw Error();
      const full = await res.json();
      if (popup !== rows || !$('#titles').checked) return;
      if (full.startMs !== popupDay.startMs || full.timeZone !== popupDay.timeZone) throw Error();
      if (full.date && full.date !== popupDay.date) throw Error();
      const titles = dayCompare.titlesFor(rows, popupDay.events, full.events);
      rows.forEach((r, i) => (r.title = titles[i]));
    } catch {
      if (popup !== rows || !$('#titles').checked) return;
      $('#titles').checked = false;
      $('#matches').textContent = '标题加载失败，请重新打开明细后再试';
      return;
    }
  } else for (const r of rows) delete r.title;
  drawPopup(true);
};
$('#close').onclick = () => $('#details').close();
$('#details').onclose = () => {
  popup = [];
  popupDay = popupClock = null;
  $('#entries').replaceChildren();
  $('#search').value = '';
  $('#titles').checked = false;
};
function syncAddress() {
  if (location.protocol === 'file:') return;
  const url = new URL(location.href);
  if (day === today()) url.searchParams.delete('date');
  else url.searchParams.set('date', day);
  if (sample) url.searchParams.set('demo', '');
  else url.searchParams.delete('demo');
  if (url.href !== location.href) history.replaceState(null, '', url);
}
function changeDate(value) {
  if (!validDate(value)) {
    $('#date').value = currentDate;
    return;
  }
  lastToday = today();
  day = value;
  syncAddress();
  offset = null;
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
  syncAddress();
  offset = null;
  loadDay();
};
estimateSwitch.onchange = () => {
  save('includeEstimates', estimateSwitch.checked ? 'yes' : 'no');
  offset = null;
  render('estimates');
};
document.addEventListener('change', (e) => {
  const val = Number(e.target.value);
  switch (e.target.id) {
    case 'part':
    case 'start':
    case 'end':
      offset = null;
      break;
    case 'gap':
      gap = val;
      break;
    case 'step':
      step = val;
      break;
    default:
      return;
  }
  render(e.target.id);
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const d = b.dataset;
  if ('analysis' in d) return openAnalysis();
  if ('total' in d) return openDetails(events, '使用明细');
  if (d.view) {
    $('#settings').close();
    if (view === d.view) return;
    view = d.view;
    save('view', view);
    window.scrollTo(0, 0);
  } else if ('more' in d || 'others' in d) return openApps('others' in d);
  else if ('previous' in d) {
    $('#part').selectedIndex = 0;
    return $('#prev').click();
  } else if ('demo' in d) {
    sample = true;
    syncAddress();
    loadDay();
    return;
  } else if ('retry' in d) {
    loadDay();
    return;
  } else if ('part' in d) {
    const same = $('#part').selectedIndex === +d.part;
    if (same && !b.closest('.parts')) return;
    $('#part').selectedIndex = same ? 0 : +d.part;
    offset = null;
  } else if ('track' in d) {
    selectTrack(+d.track);
  } else if ('move' in d) {
    offset += Number(d.move) * zoom;
    render('move');
    if ($('[data-move="' + d.move + '"]')?.disabled) $('[data-move]:enabled')?.focus({ preventScroll: true });
    return;
  } else if ('bin' in d)
    return openDetails(clip(events, +d.bin, +d.until), clock(+d.bin) + ' – ' + clock(+d.until));
  else if ('app' in d) {
    const k = apps[d.app].key;
    return openDetails(
      events.filter((r) => r.key === k),
      name(k),
    );
  } else if ('details' in d)
    return openDetails(view === 'c' ? trackRows : events, view === 'c' ? name(selected) : '使用明细');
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
    if ($('#analysis').open) $('#analysis').close();
    if ($('#applications').open) $('#applications').close();
    syncAddress();
    offset = null;
    loadDay();
  } else if (day === now && !document.querySelector('dialog:not(#settings)[open]')) {
    loadDay(true);
  } else if (data?.appIcons && data.events.length) {
    void loadAppIcons(request, true);
  }
}
document.addEventListener('visibilitychange', refresh);
window.addEventListener('focus', () => {
  if (zone !== browserZone() || lastToday !== today()) refresh();
});
setInterval(refresh, 60000);
appearance.init();
loadDay();
