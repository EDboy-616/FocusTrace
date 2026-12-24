import { Temporal, dayBounds } from './calendar.mjs';
import { createRangeReader } from './day.mjs';

// 按自然日递增，不能用固定 24 小时跨过夏令时。先校验两端，避免无效请求被误报为无记录。
function readDays(db, { from, to, tz }, titles, select) {
  const first = dayBounds(from, tz);
  const last = dayBounds(to, first.timeZone);
  const start = Temporal.PlainDate.from(from);
  const count = start.until(to).days + 1;
  if (count < 1 || count > 31) throw new RangeError('请选择 1 至 31 个自然日。');

  // 一次只读事务保证各天来自同一快照。沿用单日去重、切日、采样及前日统计口径。
  return db.transaction(() => {
    const read = createRangeReader(db, first, last, { search: titles });
    const days = [];
    const failed = [];
    for (let i = 0; i < count; i++) {
      const date = start.add({ days: i }).toString();
      let day;
      try {
        day = read(date);
      } catch {
        // 例如时区调整跳过整个日期。读取失败的日期不能计为零用时。
        failed.push(date);
        continue;
      }
      const result = select(day);
      if (result) days.push(result);
    }
    return { days, failed };
  })();
}

export function rangeData(db, params) {
  return readDays(db, params, false, (day) => day);
}

// 与单日自定义时段一致，回拨取起点首次、终点末次，跳时取下一可用时刻。
function boundary({ date, startMs, offsets, dayMinutes }, wall, last) {
  const origin = (startMs - Date.parse(date + 'T00:00:00Z')) / 60000;
  let found;
  let next = dayMinutes;
  for (const [i, { at, offset }] of offsets.entries()) {
    const minute = wall - origin - offset;
    if (minute < at) next = Math.min(next, at);
    else if (minute < (offsets[i + 1]?.at ?? dayMinutes)) {
      if (!last) return minute;
      found = minute;
    }
  }
  return found ?? next;
}

// 和 design/day.js 的 appBase + records 保持一致。筛选用程序标识，返回仍保留原始 exe。
function appKey(exe) {
  const key = exe.split(/[\\/]/).at(-1).replace(/\.exe$/i, '').toLowerCase() || 'unknown';
  return ['timetrace','时迹','focustrace'].includes(key) ? 'hourink' : key;
}

export function searchTitles(db, params) {
  const { query, part, app = '' } = params ?? {};
  if (typeof query !== 'string' || !query.trim()) throw new RangeError('请输入标题关键词。');
  if (typeof app !== 'string') throw new RangeError('请选择有效应用。');
  if (
    part !== undefined &&
    (!Array.isArray(part) ||
      part.length !== 2 ||
      !part.every(Number.isInteger) ||
      part[0] < 0 ||
      part[0] >= part[1] ||
      part[1] > 1440)
  )
    throw new RangeError('请选择有效时段。');

  const needle = query.trim().toLowerCase();
  const selected = app && appKey(app);
  return readDays(db, params, true, (day) => {
    const start = part ? boundary(day, part[0], false) : 0;
    const end = part ? boundary(day, part[1], true) : day.dayMinutes;
    if (start >= end) return;
    // 完整时间线先消除重叠，再匹配标题。保留单日原始边界供客户端核对快照。
    const events = day.events.filter(
      ([s, e, exe, title]) =>
        s < end && e > start && (!selected || appKey(exe) === selected) && title.toLowerCase().includes(needle),
    );
    if (events.length) return { date: day.date, events };
  });
}
