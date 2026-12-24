import { dayBounds, localDate } from './calendar.mjs';
import { foreground } from './timeline.mjs';
import { daySampling } from './sampling.mjs';
import { hostName } from './source.mjs';

const iso = (ms) => new Date(ms).toISOString();

// SQLite 为满足 ORDER BY，默认从最早记录一直扫描到查询结束。
// 靠近库尾时用一元 + 解除排序列对起点索引的偏好，允许按终点索引筛完再排序。
function orderHint(db, from, to) {
  const [first, last] = db
    .prepare('SELECT (SELECT MIN(ts_start) FROM events), (SELECT MAX(ts_end) FROM events)')
    .raw().get();
  return from - Date.parse(first) >= Date.parse(last) - to ? '+' : '';
}

function query(db, from, to, host, titles = false, hint = orderHint(db, from, to)) {
  return db
    .prepare(
      `SELECT ts_start,ts_end,exe ${titles ? ',window_title' : ''} FROM events
    WHERE ts_end>? AND ts_start<? AND sync_source='aw' AND host IN (?, '')
    ORDER BY ${hint}ts_start, COALESCE(aw_start,ts_start), length(aw_id), aw_id, id`,
    )
    .raw()
    .all(iso(from), iso(to), host)
    .map(([s, e, exe, title]) => ({ s: Date.parse(s), e: Date.parse(e), exe, title }));
}

// 两个有序结果集都按日向前移动，跨日记录保留到真正结束，避免每一天重新过滤整月。
function byDay(rows) {
  let i = 0, active = [], previous = -Infinity;
  return (from, to) => {
    if (to < previous) { i = 0; active = []; }
    previous = to;
    for (; i < rows.length; i++) {
      if (rows[i].s >= to) break;
      active.push(rows[i]);
    }
    active = active.filter(row => row.s < to && row.e > from);
    return active;
  };
}

// 速览已单独读取昨日。仅完整日统计需要为每一天再向前取一日。
export function createRangeReader(db, first, last, { search = false, summary = false, host = hostName, titles = search } = {}) {
  const since = bounds => search || summary ? bounds.startMs : bounds.prevStartMs;
  const from = since(first);
  const hint = orderHint(db, from, last.endMs);
  const windows = byDay(query(db, from, last.endMs, host, titles, hint));
  const samples = !search && byDay(db
    .prepare(`SELECT s,e,exe FROM sampling WHERE host=? AND s<? AND e>? ORDER BY ${hint}s,exe`)
    .all(host, last.endMs, from));
  return (date) => {
    const bounds = dayBounds(date, first.timeZone);
    const { startMs, endMs } = bounds;
    const start = since(bounds);
    const rows = windows(start, endMs);
    const { events, yesterdayMs, overlapMs } = measure(bounds, rows, titles);
    const day = { ...bounds, events };
    if (search) return day;
    const sampling = samples(start, endMs);
    day.sampling = daySampling(sampling, bounds, events);
    if (!summary) {
      day.yesterdayHasEstimates = !yesterdayMs && sampling.some(row => row.exe && row.s < startMs);
      day.overlapMs = overlapMs;
      day.yesterday = yesterdayMs / 60000;
    }
    return day;
  };
}

export function dayData(db, date, timeZone, titles = false, host = hostName) {
  const bounds = dayBounds(date, timeZone);
  return createRangeReader(db, bounds, bounds, { host, titles })(date);
}

function totalMs(rows, from, to) {
  return rows.reduce((sum, { s, e }) => sum + Math.max(0, Math.min(e, to) - Math.max(s, from)), 0);
}

function measure(bounds, rows, titles) {
  const { startMs, endMs, prevStartMs } = bounds;
  const events = [];
  let yesterdayMs = 0,
    todayMs = 0;
  for (const { s, e, exe, title } of foreground(rows)) {
    yesterdayMs += Math.max(0, Math.min(e, startMs) - Math.max(s, prevStartMs));
    const from = Math.max(s, startMs),
      to = Math.min(e, endMs);
    if (from >= to) continue;
    todayMs += to - from;
    const event = [(from - startMs) / 60000, (to - startMs) / 60000, exe];
    if (titles) event.push(title || '');
    events.push(event);
  }
  return { events, yesterdayMs, overlapMs: totalMs(rows, startMs, endMs) - todayMs };
}

// 旧版实时页也按本地日界统计，避免按 UTC 字符串分组。
export function weekData(db, now, timeZone, host = hostName) {
  const days = [];
  for (let cursor = now; days.length < 7; ) {
    const day = dayBounds(localDate(cursor, timeZone), timeZone);
    days.unshift(day);
    cursor = day.startMs - 1;
  }
  const windows = byDay([...foreground(query(db, days[0].startMs, days.at(-1).endMs, host))]);
  return days.map(({ date, startMs, endMs }) => {
    const total = totalMs(windows(startMs, endMs), startMs, endMs);
    return { date, hours: Math.round(total / 360000) / 10 };
  });
}
