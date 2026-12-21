import { dayBounds, localDate } from './calendar.mjs';
import { foreground } from './timeline.mjs';
import { daySampling } from './sampling.mjs';
import { hostName } from './source.mjs';

const iso = (ms) => new Date(ms).toISOString();

function query(db, from, to, host, titles = false) {
  return db
    .prepare(
      `SELECT ts_start,ts_end,exe ${titles ? ',window_title' : ''} FROM events
    WHERE ts_end>? AND ts_start<? AND sync_source='aw' AND host IN (?, '')
    ORDER BY ts_start, COALESCE(aw_start,ts_start), length(aw_id), aw_id, id`,
    )
    .all(iso(from), iso(to), host)
    .map((row) => ({
      s: Date.parse(row.ts_start),
      e: Date.parse(row.ts_end),
      exe: row.exe,
      title: row.window_title,
    }));
}

// 同一条 UTC 记录可以落入任意时区的两个日期，查询时按相交范围裁剪。
export function dayData(db, date, timeZone, titles = false, host = hostName) {
  const bounds = dayBounds(date, timeZone);
  const rows = query(db, bounds.prevStartMs, bounds.endMs, host, titles);
  return buildDay(db, bounds, rows, titles, host);
}

// 范围查询只做一次窗口扫描。统计还需前日数据，标题查询仅读请求范围，不取估算或前日标题。
export function createRangeReader(db, first, last, titles = false, host = hostName) {
  const rows = query(db, titles ? first.startMs : first.prevStartMs, last.endMs, host, titles);
  return (date) => {
    const bounds = dayBounds(date, first.timeZone);
    const start = titles ? bounds.startMs : bounds.prevStartMs;
    const selected = rows.filter(({ s, e }) => e > start && s < bounds.endMs);
    if (titles) return { ...bounds, events: measure(bounds, selected, true).events };
    return buildDay(db, bounds, selected, false, host);
  };
}

function measure(bounds, rows, titles) {
  const { startMs, endMs, prevStartMs } = bounds;
  const raw = rows.reduce((n, { s, e }) => n + Math.max(0, Math.min(e, endMs) - Math.max(s, startMs)), 0);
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
  return { events, yesterdayMs, overlapMs: raw - todayMs };
}

function buildDay(db, bounds, rows, titles, host) {
  const { startMs, prevStartMs } = bounds;
  const { events, yesterdayMs, overlapMs } = measure(bounds, rows, titles);
  const sampling = daySampling(db, host, bounds, events);
  const yesterdayHasEstimates =
    !yesterdayMs &&
    !!db
      .prepare("SELECT 1 FROM sampling WHERE host=? AND exe!='' AND s<? AND e>? LIMIT 1")
      .get(host, startMs, prevStartMs);
  return {
    ...bounds,
    events,
    sampling,
    yesterdayHasEstimates,
    overlapMs,
    yesterday: yesterdayMs / 60000,
  };
}

// 旧版实时页也按本地日界统计，避免按 UTC 字符串分组。
export function weekData(db, now, timeZone, host = hostName) {
  const days = [];
  for (let cursor = now; days.length < 7; ) {
    const day = dayBounds(localDate(cursor, timeZone), timeZone);
    days.unshift(day);
    cursor = day.startMs - 1;
  }
  const rows = [...foreground(query(db, days[0].startMs, days.at(-1).endMs, host))];
  return days.map(({ date, startMs, endMs }) => {
    const total = rows.reduce((sum, { s, e }) => sum + Math.max(0, Math.min(e, endMs) - Math.max(s, startMs)), 0);
    return { date, hours: Math.round(total / 360000) / 10 };
  });
}
