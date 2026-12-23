'use strict';
const $ = (s) => document.querySelector(s);
const root = document.documentElement;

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
// 入场、静默刷新、减少动态效果共用同一套字形和排版。
const timeDigits = (value) => '<b>' + String(value).replace(/\d/g, '<span>$&</span>') + '</b>';
const duration = (m, big = false) => {
  if (m > 0 && m < 1) {
    const label = exactDuration(m);
    return big ? label.replace(/^\d+/, timeDigits) : label;
  }
  const n = Math.round(m),
    h = Math.floor(n / 60);
  const number = (v) => (big ? timeDigits(v) : v);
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
// 应用列表与当前版图共用一套取整结果，避免前几名相差 1%。
function appShares(nums, limit = 5) {
  if (nums.length <= limit) return shares(nums);
  const tail = nums.slice(limit - 1);
  const labels = shares([...nums.slice(0, limit - 1), sum(tail)]);
  const points = parseInt(labels.pop(), 10) || 0;
  return [...labels, ...shares(tail, points)];
}
// 这些图片仅用于示例。本机记录只使用当前设备解析出的图标。
const sampleIcons = {
  wps: 'wps',
  msedge: 'edge',
  weixin: 'weixin',
  potplayermini64: 'pot',
};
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
const allowEstimates = !window.timeTrace?.desktop?.macOS;
estimateSwitch.checked = allowEstimates && read('includeEstimates') === 'yes';
if (!allowEstimates) {
  estimateSwitch.disabled = true;
  estimateSwitch.closest('.option').hidden = true;
}
let coverage = null;
// 沿用用户原来的启动视图，此后记住最后选定的界面主题。
const savedStart = read('startup');
if (['a', 'b', 'c', 'd'].includes(savedStart)) {
  save('view', savedStart);
  save('startup', 'last');
}
const initialView = read('view');
let view = ['a', 'b', 'c', 'd'].includes(initialView) ? initialView : 'd';
const params = new URLSearchParams(location.search);
// 预加载失败时只允许示例，不尝试连接网页服务。
const desktop = location.protocol === 'timetrace:';
const sampleOnly = desktop && window.timeTrace?.mode !== 'local';
const localOnly = desktop && !sampleOnly;
let sample = !localOnly && (sampleOnly || location.protocol === 'file:' || params.has('demo'));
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
  timeline = dayClock({}),
  zone = browserZone(),
  lastToday = today(),
  offline = false,
  invalidDate = false;
let selected, gap, step, zoom, offset, trackPage;
function resetOverview() {
  selected = '';
  gap = 3;
  step = 15;
  zoom = 0;
  offset = null;
}
resetOverview();
let all = [],
  events = [],
  apps = [],
  lo = 0,
  hi = 1440,
  minutes = 0,
  request = 0,
  popup = [],
  currentDate = '';
const fullDay = () => $('#part').selectedIndex === 0;
// 记录区间为左闭右开。整点结束的记录仍属于前一格。
const lastInstant = (row) => Math.max(row.s, row.e - 1 / 60000);
// 日界和刻度使用接口返回的真实经过分钟，避免拨钟日用墙钟小时定位到错误的一圈。
function localMinute(now = Date.now()) {
  if (sample || currentDate !== today() || !data || data.date !== currentDate) return null;
  const start = data.startMs ?? Date.parse(currentDate + 'T00:00:00');
  const minute = Math.floor((now - start) / 60000);
  return minute >= lo && minute < hi ? minute : null;
}
let liveMinute = null;
function moveTimeMarkers(parent, minute) {
  for (const line of document.querySelectorAll(parent + ' .nowLine')) {
    const { from, to } = line.dataset;
    line.hidden = minute < from || minute >= to;
    if (!line.hidden) line.style.left = 100 * (minute - from) / (to - from) + '%';
  }
}
function updateClock() {
  const node = $('#liveClock');
  const now = new Date();
  // 多日波形共用当地钟点轴，只有今天这一行带实时位置。
  const wall = now.getHours() * 60 + now.getMinutes();
  moveTimeMarkers('#explore', wall);
  node.hidden = sample || currentDate !== dateKey(now);
  if (node.hidden) return;
  node.textContent = pad(now.getHours()) + ':' + pad(now.getMinutes());
  node.ariaLabel = '本机当前时间 ' + node.textContent;
}
function clip(rows, start, end) {
  return rows
    .filter((r) => r.e > start && r.s < end)
    .map((r) => ({ ...r, s: Math.max(start, r.s), e: Math.min(end, r.e) }));
}
// 总览三条时间轴共用实际经过的分钟。每条记录只分给它覆盖的格，保留空档和跨格明细。
function timeBins(rows, start, end, step) {
  const bins = [];
  for (let s = start; s < end; s += step) bins.push({ s, e: Math.min(end, s + step), rows: [] });
  for (const row of rows) {
    const first = Math.max(0, Math.floor((row.s - start) / step));
    for (let i = first; i < bins.length && bins[i].s < row.e; i++) {
      const bin = bins[i];
      bin.rows.push({ ...row, s: Math.max(bin.s, row.s), e: Math.min(bin.e, row.e) });
    }
  }
  for (const bin of bins) bin.value = total(bin.rows);
  return bins;
}
function ranked(counts) {
  return Array.from(counts, ([key, ms]) => ({ key, m: ms / 60000 })).sort((a, b) => b.m - a.m);
}
function rank(rows) {
  const counts = new Map();
  for (const r of rows) counts.set(r.key, (counts.get(r.key) || 0) + elapsedMs(r));
  return ranked(counts);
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
const appLabel = (key) => icon(key) + '<span class="name">' + esc(name(key)) + '</span>';
function icon(k) {
  const id = sample && !desktop && location.protocol !== 'file:' && Object.hasOwn(sampleIcons, k) ? sampleIcons[k] : null;
  const src = sample ? id && '/reports/day-icons/' + id + '.png' : localApps.get(k)?.src;
  const background = sample ? '' : localApps.get(k)?.background || '';
  const label = k === '其他' ? '⠿' : Array.from(name(k))[0]?.toUpperCase() || '?';
  const image = src ? `<img alt="" data-background="${esc(background)}" src="${esc(src)}">` : '';
  // 离线示例用文字和简笔图形区分应用，实际记录沿用本机图标。
  const example = sample && !src && Object.hasOwn(sampleIcons, k) && sampleIcons[k];
  const line = example && ({
    edge: 'M18 12a6 6 0 1 0-1.5 4M6 12h12',
    weixin: 'M7 15 4 16l.8-3A5.8 5.8 0 0 1 3 9c0-3 3-5 6.5-5S16 6 16 9M20 16l.7 3-3-1c-4 1-8-1-8-4.5S12 9 15.6 9s6 2 6 4.5c0 1-.6 2-1.6 2.5Z',
    pot: 'M7 5v14l12-7Z',
  })[example];
  const glyph = line
    ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"><path d="${line}"/></svg>`
    : esc(label);
  const hint = example ? ` data-example="${example}"` : '';
  return `<span class="icon" aria-hidden="true"${hint}>${glyph}${image}</span>`;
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
    const response = await requestData('/api/apps?' + query, { signal: AbortSignal.timeout(12000) });
    if (!response.ok || response.status === 204) return;
    const entries = await response.json();
    if (request !== id || sample || !Array.isArray(entries)) return;
    await dayMotion.settle($('#screen'));
    if (request !== id || sample) return;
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
      const label = ['weixin', 'wechat', 'explorer', 'windowsterminal', 'searchhost', 'wps', 'hourink'].includes(key)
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
    if (detailVisible()) drawPopup(true);
  } catch {
    // 本机服务或图标助手暂不可用时保留首字。
  }
}
function records(list, estimated = false) {
  const keys = new Map();
  return (list ?? []).map(([s, e, exe, title], sourceIndex) => {
    let key = keys.get(exe);
    if (!key) {
      const base = appBase(exe);
      key = base.toLowerCase();
      keys.set(exe, key);
      names[key] ||= base;
    }
    return { s, e, key, title, sourceIndex, estimated };
  });
}
function dayRows(dayData) {
  const original = records(dayData?.events);
  const measured = dayCompare.timeline(original);
  const estimates = allowEstimates ? records(dayData?.sampling?.estimates, true) : [];
  const combined =
    estimateSwitch.checked && estimates.length ? measured.concat(estimates).sort((a, b) => a.s - b.s) : measured;
  return { measured, estimates, combined, overlap: dayData?.overlapMs || measured !== original };
}
function byRange(list, ranges) {
  if (ranges.length === 1 && ranges[0][0] < ranges[0][1]) return clip(list, ...ranges[0]);
  return ranges.flatMap(([s, e]) => (s < e ? clip(list, s, e) : []));
}
function filterRange() {
  return periods[$('#part').selectedIndex] || [
    $('#start').valueAsNumber / 60000,
    $('#end').valueAsNumber / 60000,
  ];
}
function prepare() {
  const wallRange = filterRange();
  const ranges = periodData.span(timeline, $('#part').selectedIndex, wallRange);
  lo = ranges[0]?.[0];
  hi = ranges.at(-1)?.[1];
  liveMinute = localMinute();
  const current = dayRows(data);
  const until = dayCompare.confirmedEnd(data);
  const confirmed = (rows) => (until === null || until >= timeline.dayMinutes ? rows : clip(rows, 0, until));
  all = confirmed(current.combined);
  events = fullDay() ? all : byRange(all, ranges);
  coverage = null;
  if (allowEstimates && data.sampling && !sample) {
    const selected = (rows) => fullDay() ? confirmed(rows) : byRange(confirmed(rows), ranges);
    coverage = dayCompare.coverage(
      selected(data.sampling.active.map(([s, e]) => ({ s, e }))),
      current.combined === current.measured ? events : selected(current.measured),
      selected(current.estimates),
      estimateSwitch.checked,
    );
  }
  const match = dayCompare.match(data, previousDay, ranges, wallRange);
  const reference = dayRows(previousDay);
  if (current.overlap || reference.overlap) $('#sourceLabel').title += ' · 重叠时间只计入较晚开始的应用';
  const prior = byRange(reference.combined, match.ranges);
  if (coverage?.enabled && coverage.estimatedMs)
    $('#sourceLabel').title += ' · 含估算 ' + exactDuration(coverage.estimatedMs / 60000);
  const reason =
    until === null
      ? '还不知道记录更新到了何时，暂时无法比较'
      : previousDay && !match.ranges.length
        ? '前一天没有对应的当地时段，暂不比较'
        : '';
  comparison = { ...match, prior, minutes: total(prior), reason };
  minutes = total(events);
  apps = rank(events);
  const pts = appShares(apps.map((a) => a.m), view === 'd' ? sunAtlas.capacity() : 5);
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
  const reference = sample || currentDate !== today() ? '前一天' : '昨天';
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
  return (sample || currentDate !== today() ? '全天用时' : '今日用时') + (included ? ' · 含估算' : '');
}
const aggregate = () => sunAtlas.group(apps, 5);
function appLine({ key, index, m, pct }) {
  const title = `${esc(name(key))} · ${exactDuration(m)} · ${pct}`;
  const current = detailOrigin?.host.id === 'applications' && popup[0]?.key === key;
  return `<button class="appLine" style="--tone:${color(index)}" data-app="${index}" aria-controls="detailPane" ${current ? 'aria-current="true"' : ''} title="${title}">
    ${appLabel(key)}<i class="meter"><i style="width:${100 * m / minutes}%"></i></i>
    <span class="duration">${duration(m)}</span><span class="pct">${pct}</span></button>`;
}
// 搜索时保留列表打开时的高度，避免匹配数变化带着搜索框上下跳动。
function showList(dialog) {
  dialog.style.removeProperty('--initial-height');
  dialog.showModal();
  // 居中弹窗的高度取整会改变顶边位置，保留布局的小数像素。
  dialog.style.setProperty('--initial-height', dialog.getBoundingClientRect().height + 'px');
  dayMotion.list(dialog);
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
  result.innerHTML = list.map(appLine).join('') || '<div class="empty">没有匹配的应用</div>';
  restoreScroll(result, top);
  if (detailOrigin?.host.id === 'applications') {
    // 分栏内重新筛选会替换原按钮。返回时优先定位同一应用，已被过滤则留在搜索框。
    detailOrigin.focus = result.querySelector('[aria-current]') || $('#appSearch');
    if (!keepPosition) detailOrigin.top = 0;
  }
}
function openApps(other = false) {
  $('#applications').dataset.group = other ? 'other' : 'all';
  $('#appsTitle').textContent = other ? '其他应用' : '应用用时';
  $('#appSearch').value = '';
  drawApps();
  showList($('#applications'));
}
$('#appSearch').oninput = () => drawApps();
$('#closeApps').onclick = () => $('#applications').close();
$('#applications').onclose = () => {
  dayMotion.closed($('#applications'), () => {
    $('#appResults').replaceChildren();
    $('#appSearch').value = '';
  });
};
function periodTotals() {
  return periods.slice(1).map((part) => sum(timeline.period(part).map(([s, e]) => total(clip(all, s, e)))));
}
function options(id, label, choices, value) {
  const items = choices.map(([v, n]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${n}</option>`);
  return `<select hidden id="${id}" aria-label="${label}">${items.join('')}</select>`;
}
function extent() {
  // 空闲时坐标仍容纳当前分钟，但不延长任何一段使用记录。
  const end = Math.max(events.at(-1).e, liveMinute == null ? 0 : liveMinute + 1);
  return [Math.max(lo, Math.floor(events[0].s / 60) * 60), Math.min(hi, Math.ceil(end / 60) * 60)];
}
function nowLine(l, r, minute = liveMinute) {
  if (minute == null) return '';
  const hidden = minute < l || minute >= r;
  return `<span aria-hidden="true" class="nowLine" data-from="${l}" data-to="${r}"
    ${hidden ? 'hidden' : ''} style="left:${100 * (minute - l) / (r - l)}%"></span>`;
}
// 时间线上的短记录可能不足一个像素。按可点击的宽度分段，明细仍精确到每一条记录。
const narrowTimeline = matchMedia('(max-width: 760px)');
narrowTimeline.addEventListener('change', () => {
  if (view === 'd' && $('.timeline')) render('silent');
});
function timelineSlots(l, r, position) {
  const limit = narrowTimeline.matches ? 14 : 48;
  const step = [1, 2, 5, 10, 15, 30, 60].find((n) => (r - l) / n <= limit) ?? 120;
  let slots = '';
  for (const { s: from, e: until, rows, value } of timeBins(events, l, r, step)) {
    if (!rows.length) continue;
    const label = `${clock(from)} – ${clock(until)} · ${exactDuration(value)} · 查看明细`;
    slots += `<button class="timeHit" data-bin="${from}" data-until="${until}" aria-label="${label}"
      tabindex="${slots ? -1 : 0}" style="${position(from, until)}"></button>`;
  }
  return slots;
}
function tickStep(l, r) {
  return [15, 30, 60, 120, 180, 240].find((s) => (r - l) / s <= 7) || 240;
}
function ticks(l, r) {
  const step = tickStep(l, r);
  let out = '';
  for (let t = l; t === l || t < r - step * 0.55; t += step)
    out += '<span style="left:' + (100 * (t - l)) / (r - l) + '%">' + clock(t) + '</span>';
  return '<div class="ticks">' + out + '<span>' + clock(r) + '</span></div>';
}
// 空偏移表示重新定位。手动翻页时保留用户选择的区间，即使该应用在其中没有记录。
function trackOffset(minute) {
  return zoom ? Math.floor((minute - extent()[0]) / zoom) * zoom : 0;
}
function selectTrack(index) {
  selected = apps[index].key;
  workspace.selectApp(selected);
  const left = extent()[0] + trackPage;
  if (zoom && !events.some((e) => e.key === selected && e.e > left && e.s < left + zoom)) offset = null;
}
function syncPlan(sync) {
  if (sync.paused) return '同步已暂停';
  if (sync.automatic === false) return '自动同步已关闭';
  return (sync.background === false ? '打开时每 ' : '每 ') + (sync.minutes ?? 5) + ' 分钟同步';
}
function syncCaption(sync, disconnected) {
  if (sample) return '';
  const stamp = sync?.at && new Date(sync.at);
  const synced = stamp && Number.isFinite(+stamp)
    ? (dateKey(stamp) === today() ? '' : dateKey(stamp) + ' ') + stamp.toTimeString().slice(0, 5)
    : '';
  const confirmed = synced ? '同步至 ' + synced : '等待同步';
  if (disconnected) return '暂时读不到本机记录' + (synced ? ' · ' + confirmed : '');
  if (!sync) return confirmed;
  const parts = [confirmed, syncPlan(sync)];
  if (sync.missing) parts.push('有 ' + sync.missing + ' 段无法判断是否在用电脑，已保留原记录');
  else if (sync.stale) parts.push('还没收到新记录');
  else if (sync.ok === false) parts.push('同步未完成，显示本机已有记录');
  else if (sync.pending) parts.push('最近几条记录还在核对');
  return parts.join(' · ');
}
function showSyncStatus(sync, disconnected) {
  const caption = syncCaption(sync, disconnected);
  $('#sourceLabel').title = caption;
  $('#status').textContent = disconnected || sync?.missing || sync?.ok === false ? caption : '';
}
function updateStatus() {
  const sourceLabel = $('#sourceLabel');
  sourceLabel.dataset.source = sample ? 'sample' : !offline && (data?.sync?.ok || data?.sync?.automatic === false) ? 'local' : 'offline';
  sourceLabel.textContent = sample ? '示例数据' : offline ? (data ? '离线记录' : '未连接') : '本机记录';
  showSyncStatus(data?.sync, offline);
  if (invalidDate) $('#status').textContent = '日期或时区无效';
  if (data && timeline.repeated) sourceLabel.title += ' · 拨慢时钟后，¹ 和 ² 区分首次和再次出现的时刻';
  const zoneHint = data?.timeZone
    ? '本地时区 ' + data.timeZone + ' · 当天共 ' + exactDuration(timeline.dayMinutes)
    : '';
  $('#calendar').title = zoneHint;
  sourceLabel.title = [sourceLabel.title, zoneHint].filter(Boolean).join(' · ');
}
// 空白页沿用当前主题的标记。没有可比较的数据时不重复绘制空表格和坐标轴。
function blankState(headline, note = '', action = '') {
  const mark = $('#themeToggle svg')?.outerHTML || '';
  return `<div class="empty blankDay" role="status">${mark}<h2>${esc(headline)}</h2>
    ${note ? `<p>${esc(note)}</p>` : ''}${action}</div>`;
}
function emptyRange(model) {
  const past = model.days.filter((d) => d.status !== '未来日期');
  const failed = past.filter((d) => d.status === '读取失败');
  if (failed.length && failed.length === past.length)
    return blankState('未能读取记录', '', '<button class="link" data-reload>重试</button>');
  const pending = past.find((d) => d.status === '等待同步' || d.status === '尚未到该时段');
  const title = !failed.length && pending && past.every((d) => d.status === pending.status)
    ? pending.status : fullDay() ? '所选范围内没有使用记录' : '这个时段没有使用记录';
  let note = fullDay() ? '可以切换日期或统计周期' : '';
  if (failed.length) note = failed.map((d) => periodData.short(d.date)).join('、') + ' 读取失败';
  else if (pending && title !== pending.status) note = periodData.short(pending.date) + ' ' + pending.status;
  const action = fullDay() ? '' : '<button class="link forward" data-part="0">查看全天</button>';
  return blankState(title, note, action);
}
function emptyDay() {
  const todayEmpty = currentDate === today() && !sample;
  if (todayEmpty && fullDay() && data.sync?.authorized === false && window.timeTrace?.desktop?.macOS)
    return blankState('尚未连接 ActivityWatch','允许读取后，这里会显示本机记录。已保存的历史仍可按日期查看。',
      '<button class="link forward" data-connect>打开数据与同步</button>');
  const headline = !fullDay() ? '这个时段没有记录' : todayEmpty ? '今天还没有使用记录' : '这一天没有使用记录';
  const note = !fullDay()
    ? ''
    : todayEmpty && !offline && data.sync?.ok
      ? syncPlan(data.sync)
      : '可以切换日期，回看其他日子的记录';
  let action = '';
  if (!fullDay()) action = '<button class="link forward" data-part="0">查看全天</button>';
  else if (!sample && (data.yesterday > 0 || previousDay)) {
    const prior = previousDay ? total(dayRows(previousDay).combined) : data.yesterday;
    if (prior > 0)
      action =
        '<button class="link forward" data-previous>回看' +
        (todayEmpty ? '昨天' : '前一天') +
        ' · ' +
        duration(prior) +
        '</button>';
  }
  return blankState(headline, note, action);
}
// A native drag can overlap a sync reply, icon update or minute boundary.
let windowMoving = false, redrawAfterMove = false, refreshAfterMove = false;
function setWindowMoving(moving) {
  windowMoving = moving;
  $('#screen').toggleAttribute('data-moving', moving);
  if (moving) return;
  const draw = redrawAfterMove, read = refreshAfterMove;
  redrawAfterMove = refreshAfterMove = false;
  if (draw) render('silent');
  if (read) refresh();
}
function render(reason = 'load', action) {
  if (calendarRead === request && workspace.overview) {
    if (['part','start','end','estimates'].includes(reason)) workspace.filterChanged();
    return;
  }
  if (reason === 'silent' && windowMoving) {
    redrawAfterMove = true;
    return;
  }
  if (['part','start','end','estimates'].includes(reason)) workspace.filterChanged();
  workspace.frame();
  return dayMotion.update(reason, () => drawScreen(reason, action));
}
function drawScreen(reason, action) {
  if (!workspace.overview) return workspace.draw(reason, action);
  $('#analyze').inert = false;
  $('#analyze').disabled = true;
  const active = document.activeElement;
  const atlas = reason === 'silent' && view === 'd' && sunAtlas.capture(active);
  const focusId = $('#screen').contains(active) ? active.id : '';
  updateStatus();
  const screen = $('#screen');
  const resumeArt = dayMotion.ambient(screen);
  screen.inert = false;
  screen.removeAttribute('aria-busy');
  if (!data) {
    screen.innerHTML = invalidDate
      ? '<div class="empty">日期或时区无效，请选择其他日期或检查系统时区</div>'
      : offline
        ? '<div class="empty">暂时读不到本机记录<br><button class="link" data-retry>重新连接</button></div>'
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
  for (const field of screen.querySelectorAll('select')) pickers.sync(field);
  if (atlas) sunAtlas.restore(atlas);
  resumeArt?.();
  if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
  else if (reason === 'silent' && active.matches('[data-tide]'))
    $('[data-tide][aria-pressed=true]')?.focus({ preventScroll: true });
  else if (active.matches('[data-track]')) $('[data-track][aria-pressed="true"]')?.focus({ preventScroll: true });
  else if (active.matches('[data-move]'))
    screen.querySelector('[data-move="' + active.dataset.move + '"]')?.focus({ preventScroll: true });
  else if (active.matches('.parts button'))
    screen.querySelector('.parts [data-part="' + active.dataset.part + '"]')?.focus({ preventScroll: true });
  dayMotion.screen(screen, reason, view, 'overview', action);
}
function apiDayUrl(titles = false, date = currentDate) {
  const query = new URLSearchParams({ date, tz: zone });
  if (titles) query.set('titles', '1');
  return '/api/day?' + query;
}
// 同步截止点相同仍可能有补录。直接比较接口返回的 JSON 值，避免每分钟把整月记录转成两份长字符串。
function sameSnapshot(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameSnapshot(a[i], b[i])) return false;
    return true;
  }
  const keys = Object.keys(a);
  return !Array.isArray(b) && keys.length === Object.keys(b).length &&
    keys.every(k => Object.hasOwn(b, k) && sameSnapshot(a[k], b[k]));
}
let calendarRead;
async function loadDay(reason = 'load') {
  const silent = reason === 'silent';
  // 检查到相同快照时，让上一轮仍在下载的图标继续生效。
  const id = silent ? request : ++request;
  zone = browserZone();
  invalidDate = false;
  if (!silent) offline = false;
  currentDate = day;
  const hold = reason === 'calendar' && data && $('#screen').childElementCount;
  const direction = data?.date > day ? 'backward' : 'forward';
  calendarRead = hold && !sample ? id : null;
  if (hold) {
    // 连续换日时，上一轮尚未执行的绘图回调不能在新请求中途把图表清空。
    dayMotion.cancelTransition();
    $('#screen').inert = true;
    $('#screen').setAttribute('aria-busy', 'true');
    $('#analyze').inert = true;
  }
  if (sample) {
    data = periodData.example(day);
    const previous = periodData.example(periodData.shift(day, -1));
    previousDay = previous.events.length ? previous : null;
    previousUnavailable = false;
    timeline = dayClock(data);
    return render(reason, direction);
  }
  let loading;
  if (!silent) {
    if (hold) {
      // 标题与图形一起保留，慢请求也只在页脚提示，不清空旧内容。
      $('#status').textContent = '';
      loading = setTimeout(() => {
        if (id === request && calendarRead === id) $('#status').textContent = '正在读取 ' + day + ' 的记录…';
      }, 220);
    } else {
      data = null;
      render();
    }
  }
  try {
    const res = await requestData(apiDayUrl(), {
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    });
    if (id !== request) return;
    if (res.status === 400) {
      if (hold) throw Error('date');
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
    if (next.date !== currentDate) throw Error('date');
    if (silent && !offline && !previousUnavailable && data?.sync?.at === next.sync?.at && sameSnapshot(data, next)) return;
    // 仅在前日有记录时，读取同一时区下不含窗口标题的前日明细。
    let prior = null,
      failed = false;
    if ((next.yesterday > 0 || next.yesterdayHasEstimates) && dayCompare.confirmedEnd(next) !== null) {
      try {
        const prevDate = periodData.shift(currentDate, -1);
        const res = await requestData(apiDayUrl(false, prevDate), {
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
    if (hold) {
      const retry = $('#retryDate');
      const attempted = day;
      day = currentDate = data.date;
      workspace.follow(day);
      calendarRead = null;
      render('silent');
      retry.dataset.date = attempted;
      retry.hidden = false;
      $('#status').textContent = '未能读取 ' + attempted + '，仍显示 ' + day + '。';
      return;
    }
    offline = true;
    if (data) updateStatus();
    else render('silent');
    return;
  } finally {
    clearTimeout(loading);
    if (calendarRead === id) calendarRead = null;
  }
  await render(reason, direction);
  if (id !== request) return;
  if (silent) ++request;
  if (data.appIcons && data.events.length) void loadAppIcons(request);
}
// 长列表按块留好滚动空间。搜索和统计始终读取完整记录，拖动滑块或 End 可直接跳到末尾。
let detailsObserver;
function showRecords(container, rows, longest, at) {
  detailsObserver?.disconnect();
  detailsObserver = null;
  const scale = longest && exactDuration(longest / 60000);
  const line = (r) => {
    const time = popupClock.label(r.s, 'seconds') + ' – ' + popupClock.label(r.e, 'seconds');
    const note = r.estimated ? '同一应用的短暂空白 · 估算' : r.title;
    const info = longest
      ? `<i class="meter" aria-hidden="true" title="最长一条为 ${scale}"><i style="width:${(100 * elapsedMs(r)) / longest}%"></i></i>`
      : esc(name(r.key));
    return `<div class="line" data-at="${r.s}"><span>${time}</span>${longest ? '' : icon(r.key)}
      <span class="recordInfo">${info}${note ? '<small>' + esc(note) + '</small>' : ''}</span>
      <span>${exactDuration(r.e - r.s)}</span></div>`;
  };
  const size = 48;
  if (rows.length <= size * 2 || typeof IntersectionObserver === 'undefined') {
    container.innerHTML = rows.map(line).join('') || '<div class="empty">没有匹配记录</div>';
    return;
  }
  const chunk = (i) => rows.slice(i, i + size).map(line).join('');
  const anchor = at == null ? 0 : rows.findIndex((r) => r.s === +at);
  let html = chunk(0);
  for (let i = size; i < rows.length; i += size) {
    const count = Math.min(size, rows.length - i);
    html += i <= anchor && anchor < i + size ? chunk(i)
      : `<div data-chunk="${i}" style="--count:${count}" aria-hidden="true"></div>`;
  }
  container.innerHTML = html;
  detailsObserver = new IntersectionObserver((entries, observer) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting || !target.isConnected || observer !== detailsObserver) continue;
      observer.unobserve(target);
      target.outerHTML = chunk(+target.dataset.chunk);
    }
  }, { scrollMargin: '700px' });
  for (const block of container.querySelectorAll('[data-chunk]')) detailsObserver.observe(block);
}
function drawPopup(keepPosition = false) {
  const container = $('#entries');
  const position = keepPosition ? container.scrollTop : 0;
  const anchor = position && Array.from(container.children).find((r) => r.offsetTop + r.offsetHeight > position);
  const delta = anchor ? position - anchor.offsetTop : 0;
  const needle = $('#search').value.trim().toLowerCase();
  const moment = periodData.parseTime(needle);
  const ranges = moment && popupClock.period(moment);
  const filtered = !needle ? popup : popup.filter((r) => ranges
    ? ranges.some(([s, e]) => r.s < e && r.e > s)
    : (name(r.key) + ' ' + r.key + ' ' + popupClock.label(r.s, 'seconds') + ' ' + (r.title || ''))
        .toLowerCase().includes(needle));
  workspace.detailLinks(popup, popupDay, filtered);
  const subtotal = needle && total(filtered);
  const estimated = !needle && filtered.filter((r) => r.estimated).length;
  const longest = container.classList.contains('sameApp')
    ? popup.reduce((max, row) => Math.max(max, elapsedMs(row)), 0) : 0;
  const count = estimated ? `实测 ${popup.length - estimated} 条 · 估算 ${estimated} 条`
    : popup.length === 1 ? '' : `共 ${popup.length} 条记录`;
  $('#matches').textContent = needle
    ? `匹配 ${filtered.length} 条 · ${exactDuration(subtotal)} · 占所查记录 ${percent(subtotal, total(popup))}`
    : count + (longest ? ' · 最长 ' + exactDuration(longest / 60000) : '');
  const at = anchor ? anchor.dataset.at : undefined;
  showRecords(container, filtered, longest, at);
  const next = anchor && container.querySelector('[data-at="' + at + '"]');
  restoreScroll(container, next ? next.offsetTop + delta : position);
}
// 同一个明细区在独立打开、应用列表分栏、分析下钻之间复用。始终只保留一层模态。
let detailOrigin;
function detailVisible() {
  return $('#details').open || !!detailOrigin?.host.open;
}
function revealCurrentApp() {
  if (detailOrigin?.host.id !== 'applications') return;
  const row = $('#appResults .appLine[aria-current]');
  if (row?.offsetWidth) row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
window.addEventListener('resize', revealCurrentApp);
function clearDetails() {
  titleRequest++;
  detailsObserver?.disconnect();
  detailsObserver = null;
  popup = [];
  popupDay = popupClock = null;
  $('#detailApp').onclick = $('#detailReview').onclick = null;
  $('#entries').replaceChildren();
  $('#search').value = '';
  $('#titles').checked = false;
}
function returnToList(restore = true) {
  if (!detailOrigin) return;
  const { host, focus, scroll, top } = detailOrigin;
  detailOrigin = null;
  $('#details').append($('#detailPane'));
  host.classList.remove('withDetail');
  host.querySelector('.appLine[aria-current]')?.removeAttribute('aria-current');
  $('#close').setAttribute('aria-label', '关闭明细');
  clearDetails();
  if (restore && host.open) {
    restoreScroll(scroll, top);
    if (focus?.isConnected && focus.getClientRects().length) {
      focus.focus({ preventScroll: true });
      // 分栏切换应用或调整窗口后，原来的滚动坐标可能已看不到当前行。
      focus.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else {
      (host.querySelector('input[type=search]') || host.querySelector('button'))?.focus({ preventScroll: true });
    }
  }
}
// 原生搜索框会先消费 Esc 清空文字。这里和关闭按钮一样只返回一级。
for (const input of [$('#search'), $('#appSearch')]) {
  input.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
    event.preventDefault();
    if (detailOrigin) returnToList();
    else input.closest('dialog').close();
  });
}
for (const host of [$('#applications'), $('#analysis')]) {
  host.addEventListener('cancel', (event) => {
    if (event.defaultPrevented || detailOrigin?.host !== host) return;
    event.preventDefault();
    returnToList();
  });
  host.addEventListener('close', () => {
    if (!host.open && detailOrigin?.host === host) returnToList(false);
  });
}
function openDetails(rows, title, source = data) {
  const host = [$('#applications'), $('#analysis')].find(d => d.open);
  if (detailOrigin && host !== detailOrigin.host) returnToList(false);
  if (host) {
    const scroll = host.id === 'applications' ? $('#appResults') :
      ($('#reportTable').scrollTop ? $('#reportTable') : $('#analysisBody'));
    const focus = document.activeElement;
    detailOrigin = { host, focus, scroll, top: detailOrigin?.top ?? scroll.scrollTop };
    host.classList.add('withDetail');
    host.querySelector('.appLine[aria-current]')?.removeAttribute('aria-current');
    if (focus?.matches('.appLine')) focus.setAttribute('aria-current', 'true');
    host.append($('#detailPane'));
    $('#close').setAttribute('aria-label', host.id === 'applications' ? '返回应用列表' : '返回用时分析');
  }
  popupDay = source;
  popupClock = source === data ? timeline : dayClock(source);
  popup = rows.map((r) => ({ ...r }));
  $('#titles').checked = false;
  $('#privacy').hidden = sample || rows.every((row) => row.estimated);
  const extra = total(rows.filter((row) => row.estimated));
  $('#detailTitle').textContent =
    rows.length === 1 ? title : title + ' · ' + exactDuration(total(rows)) + (extra ? '（含估算 ' + exactDuration(extra) + '）' : '');
  $('#search').value = '';
  const single =
    rows.length > 1 && rows.every((row) => row.key === rows[0].key) && title.includes(name(rows[0].key));
  $('#entries').classList.toggle('sameApp', single);
  $('#search').placeholder = single ? '查找时刻，如 10:30' : '查找应用或时刻，如 10:30';
  $('#detailPane .searchField').hidden = rows.length === 1;
  $('#search').oninput = () => drawPopup();
  drawPopup();
  if (!host) return showList($('#details'));
  // 详情插入后才有最终列宽和可用高度。
  revealCurrentApp();
  $('#close').focus({ preventScroll: true });
  dayMotion.list($('#detailPane'));
}
let titleRequest = 0;
$('#titles').onchange = async () => {
  const id = ++titleRequest;
  if (sample) return;
  if (zone !== browserZone() || lastToday !== today()) {
    refresh();
    if (!detailVisible()) return;
  }
  const rows = popup;
  if ($('#titles').checked) {
    try {
      const res = await requestData(apiDayUrl(true, popupDay.date || currentDate), {
        cache: 'no-store',
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) throw Error();
      const full = await res.json();
      if (id !== titleRequest || popup !== rows || !detailVisible()) return;
      if (full.startMs !== popupDay.startMs || full.timeZone !== popupDay.timeZone) throw Error();
      if (full.date && full.date !== popupDay.date) throw Error();
      const titles = dayCompare.titlesFor(rows, popupDay.events, full.events);
      rows.forEach((r, i) => (r.title = titles[i]));
    } catch {
      if (id !== titleRequest || popup !== rows || !detailVisible()) return;
      $('#titles').checked = false;
      $('#matches').textContent = '标题加载失败，请重新打开明细后再试';
      return;
    }
  } else for (const r of rows) delete r.title;
  drawPopup(true);
};
$('#close').onclick = () => detailOrigin ? returnToList() : $('#details').close();
$('#details').onclose = () => {
  dayMotion.closed($('#details'), () => {
    if (!detailOrigin) clearDetails();
  });
};
estimateSwitch.onchange = () => {
  if (!allowEstimates) { estimateSwitch.checked = false; return; }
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
  if ('connect' in d) return $('#sourceLabel').click();
  if ('analysis' in d) return openAnalysis();
  if ('total' in d) return openDetails(events, '使用明细');
  if (d.view) return workspace.changeTheme(d.view);
  if ('more' in d || 'others' in d) return openApps('others' in d);
  else if ('previous' in d) {
    $('#part').selectedIndex = 0;
    return $('#prev').click();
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
    offset = trackPage + Number(d.move) * zoom;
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
function advanceAxis() {
  if (!data || !events.length || currentDate !== data.date) return;
  const next = localMinute();
  if (next === liveMinute) return;
  const [start] = extent();
  // 仅在跨格、跨小时或进出筛选范围时重建坐标。普通分钟只移动时标。
  const interval = view === 'a' ? step : 60;
  if (next == null || liveMinute == null || Math.floor(next / 60) !== Math.floor(liveMinute / 60) ||
      Math.floor((next - start) / interval) !== Math.floor((liveMinute - start) / interval)) {
    render('silent');
    return;
  }
  liveMinute = next;
  moveTimeMarkers('#screen', next);
  $('.orbitNow')?.setAttribute('transform', 'rotate(' + next * 360 / timeline.dayMinutes + ' 200 200)');
}
let deferredRefresh = false;
function readCurrent() {
  if (!workspace.overview) return workspace.refresh();
  const now = today();
  const followToday = day === lastToday || day > now;
  const reset = zone !== browserZone() || (followToday && lastToday !== now);
  if (followToday) day = now;
  lastToday = now;
  if (reset) {
    // 即使上次同步时间没变，换时区也必须重算当前日期和昨天，不能继续显示旧明细。
    if ($('#details').open) $('#details').close();
    if ($('#analysis').open) $('#analysis').close();
    if ($('#applications').open) $('#applications').close();
    workspace.follow(day);
    offset = null;
    return loadDay();
  }
  if (day === now) {
    deferredRefresh = !!document.querySelector('dialog:not(#settings)[open]');
    if (deferredRefresh) return;
    advanceAxis();
    return loadDay('silent');
  }
  if (data?.appIcons && data.events.length) {
    void loadAppIcons(request, true);
  }
}
let refreshing, queued;
function refresh() {
  if (document.hidden || sample) return;
  if (windowMoving) {
    refreshAfterMove = true;
    return;
  }
  updateClock();
  // 日期和时区变更要立即使旧请求与旧明细失效。
  if (zone !== browserZone() || lastToday !== today()) return readCurrent();
  if (refreshing) {
    queued = true;
    return refreshing;
  }
  refreshing = (async () => {
    do {
      const pending = workspace.ready;
      await pending;
      if (sample || document.hidden) return;
      if (pending !== workspace.ready) {
        queued = true;
        continue;
      }
      queued = false;
      await readCurrent();
    } while (queued);
  })().finally(() => { refreshing = null; });
  return refreshing;
}
document.addEventListener('close', () => {
  if (deferredRefresh && !document.querySelector('dialog:not(#settings)[open]')) {
    deferredRefresh = false;
    refresh();
  }
}, true);
document.addEventListener('visibilitychange', refresh);
// Let Windows finish entering a drag before refreshing an inactive window.
window.addEventListener('focus', () => {
  if (window.timeTrace?.desktop) requestAnimationFrame(() => requestAnimationFrame(refresh));
  else refresh();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) refresh();
});
// 与系统分钟边界对齐，每次重新计算，休眠、后台限速后不积累偏差。
function scheduleMinute() {
  setTimeout(() => {
    scheduleMinute();
    refresh();
  }, 60000 - Date.now() % 60000);
}
scheduleMinute();
