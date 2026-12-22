// 只读核对本机两份记录，不调用同步、不访问数据库、不保存窗口标题。
import { dayBounds, clockMs } from '../src/aw-importer/calendar.mjs';
import { watchers, readRange } from '../src/aw-importer/source.mjs';
const usage =
  '用法为 node scripts/check-day.mjs YYYY-MM-DD [HH:mm] [--tz=Asia/Shanghai]，省略时间则检查完整的一天。';
const timeTrace = 'http://127.0.0.1:5175';

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'error' });
  if (!response.ok) throw Error('本机接口返回 HTTP ' + response.status);
  return response.json();
}

// 从整段窗口中扣除空闲，按同步口径先去掉不足一秒的片段，再裁到核对范围。
function activeWindows(windows, states) {
  const idle = states.filter((r) => r.status !== 'not-afk').sort((a, b) => a.s - b.s);
  const rows = [];
  for (const { s, e, app } of windows) {
    let cursor = s;
    for (const pause of idle) {
      if (pause.s >= e) break;
      if (pause.s - cursor >= 1000) rows.push([cursor, pause.s, app]);
      cursor = Math.max(cursor, pause.e);
      if (cursor >= e) break;
    }
    if (e - cursor >= 1000) rows.push([cursor, e, app]);
  }
  return rows.sort((a, b) => a[0] - b[0]);
}

// 和服务端的栈实现独立核对。按所有边界扫描，当前仍有效且开始最晚的一段获归属。
function unique(rows) {
  const edges = rows
    .flatMap(([s, e], i) => [
      [s, i, true],
      [e, i, false],
    ])
    .sort((a, b) => a[0] - b[0]);
  const active = new Set();
  const result = [];
  let prev, owner;
  for (const [at, i, enter] of edges) {
    if (prev < at && active.size) {
      const latest = Math.max(...active);
      if (latest === owner && result.at(-1)[1] === prev) result.at(-1)[1] = at;
      else result.push([prev, at, rows[latest][2]]);
      owner = latest;
    }
    if (enter) active.add(i);
    else active.delete(i);
    prev = at;
  }
  return result;
}

function unionMs(ranges) {
  let cursor = -Infinity,
    ms = 0;
  for (const [s, e] of ranges) {
    ms += Math.max(0, e - Math.max(cursor, s));
    cursor = Math.max(cursor, e);
  }
  return ms;
}

async function check(...argv) {
  const args = argv.filter((a) => !a.startsWith('--tz='));
  if (args.length < 1 || args.length > 2 || argv.length - args.length > 1) throw Error(usage);
  const [date, until = '24:00'] = args;
  const tz = argv.find((a) => a.startsWith('--tz='))?.slice(5);
  const { startMs: start, endMs, timeZone } = dayBounds(date, tz);
  const end = clockMs(date, until, timeZone);
  if (end <= start) throw Error(usage);
  const day = await get(timeTrace + '/api/day?' + new URLSearchParams({ date, tz: timeZone }));
  if (day.startMs !== start || day.endMs !== endMs) throw Error('服务和核对工具的日期边界不一致。');
  if (!day.sync?.ok || !(Date.parse(day.sync.at) >= end)) throw Error('截止时间还没有成功同步，请选更早的时间。');
  const [window, afk] = await watchers();
  // 在两端多取一个候选间隙，保留只有一次心跳的采样点，实测仍只计正时长。
  const raw = await readRange(window, start - 1501, end + 1501, { includeStart: true, includePoints: true });
  const windows = raw.map(({ s, e, data }) => ({ s, e, app: data.app || 'unknown' }));
  const states = (await readRange(afk, Math.min(start, raw[0]?.s ?? start), end + 1501)).map(({ s, e, data }) => ({
    s,
    e,
    status: data.status,
  }));
  if ((windows.length && !states.length) || states.some((r) => !['afk', 'not-afk'].includes(r.status)))
    throw Error('空闲状态缺失或无效。');
  function clip(rows) {
    return rows
      .map(([s, e, app]) => [Math.max(start, Math.trunc(s)), Math.min(end, Math.trunc(e)), app])
      .filter(([s, e]) => s < e);
  }
  const expected = clip(unique(activeWindows(windows, states)));
  const actual = clip(
    day.events.map(([s, e, app]) => [start + Math.round(s * 60000), start + Math.round(e * 60000), app]),
  );
  const total = (rows) => rows.reduce((ms, [s, e]) => ms + e - s, 0);
  const delta = total(actual) - total(expected);
  // 按应用、开始和结束时间逐段匹配，连重复出现的相同记录也逐一计数。
  const unmatched = new Map();
  for (const row of expected) {
    const key = JSON.stringify(row);
    unmatched.set(key, (unmatched.get(key) || 0) + 1);
  }
  let matches = 0;
  for (const row of actual) {
    const key = JSON.stringify(row);
    if (!unmatched.get(key)) continue;
    unmatched.set(key, unmatched.get(key) - 1);
    matches++;
  }
  console.log(date + ' 日界 – ' + until + '（' + timeZone + '）');
  for (const [name, rows] of [
    ['ActivityWatch 重算', expected],
    ['FocusTrace 已同步', actual],
  ])
    console.log(name, rows.length + ' 段', (total(rows) / 1000).toFixed(3) + ' 秒');
  console.log(
    '时长差（FocusTrace 减去重算值）',
    (delta / 1000).toFixed(3) + ' 秒',
    total(expected) ? ((100 * delta) / total(expected)).toFixed(2) + '%' : '',
  );
  console.log('完全匹配', matches + ' 段');
  // 另一项独立指标。状态为非空闲时，前台窗口采样之间仍可能存在空隙。
  // 先去掉明确空闲，再计算无窗口归属的区间，不把推测时间补到任一应用。
  const intervals = clip(states.map((r) => [r.s, r.e, r.status]));
  const idle = intervals.filter((r) => r[2] === 'afk');
  const activeMs = unionMs(intervals) - unionMs(idle);
  const withWindows = (ranges) => unionMs([...ranges, ...expected].sort((a, b) => a[0] - b[0]));
  const unassigned = withWindows(intervals) - withWindows(idle);
  if (activeMs)
    console.log(
      '非空闲记录中的有效窗口覆盖率',
      ((100 * (activeMs - unassigned)) / activeMs).toFixed(2) + '%',
      '（未归属约',
      (unassigned / 1000).toFixed(3),
      '秒）',
    );
  if (day.sampling && activeMs) {
    const fromDay = (rows) =>
      clip(rows.map(([s, e, app]) => [start + Math.round(s * 60000), start + Math.round(e * 60000), app]));
    const spans = fromDay(day.sampling.active);
    const estimates = fromDay(day.sampling.estimates);
    const extra = total(estimates);
    const plus = (a, b) => unionMs([...a, ...b].sort((x, y) => x[0] - y[0]));
    if (
      unionMs(spans) !== activeMs ||
      plus(spans, idle) !== unionMs(intervals) ||
      plus(spans, estimates) !== activeMs ||
      plus(actual, estimates) !== total(actual) + extra
    )
      throw Error('估算区间与实测重叠，或非空闲范围与上游不一致。');
    const pairs = new Set();
    for (let i = 1; i < windows.length; i++) {
      const left = windows[i - 1],
        right = windows[i];
      if (right.s > left.e && right.s - left.e <= 1500 && left.app.toLowerCase() === right.app.toLowerCase())
        pairs.add(JSON.stringify([Math.max(left.e, start), Math.min(right.s, end), left.app]));
    }
    if (estimates.some((r) => !pairs.has(JSON.stringify(r)))) throw Error('存在无相邻同应用采样点支持的估算。');
    console.log(
      '另列同应用估算',
      estimates.length + ' 段',
      (extra / 1000).toFixed(3) + ' 秒',
      '含估算覆盖率',
      (((activeMs - unassigned + extra) * 100) / activeMs).toFixed(2) + '%',
      '剩余未归属',
      ((unassigned - extra) / 1000).toFixed(3) + ' 秒',
    );
  }
  if (!expected.length && !actual.length) throw Error('两侧均无记录，无法验证精度。');
  if (matches !== expected.length || matches !== actual.length) process.exitCode = 1;
}
check(...process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 2;
});
