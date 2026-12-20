'use strict';

// 经典脚本，直接打开示例 HTML 时也可使用。钟点和日界只取自接口，独立于浏览器时区。
const dayCompare = (() => {
  const pad = (n) => String(n).padStart(2, '0');

  // 所有统计、绘图和裁剪都用自当日开始实际经过的分钟。仅在显示时刻、读取筛选条件时换算墙钟。
  function clock({ dayMinutes = 1440, startMs, offsets }) {
    if (!offsets?.length || !Number.isFinite(startMs)) {
      // 示例数据和旧版接口使用普通的 24 小时钟表。
      offsets = [{ at: 0, offset: 0 }];
      startMs = 0;
    }
    // 某些时区在午夜向前拨钟，当天的第一个有效时刻可能是 01:00。
    const first = offsets[0].offset;
    const startClock = new Date(startMs + first * 60000);
    const startMinute =
      startClock.getUTCHours() * 60 + startClock.getUTCMinutes() + startClock.getUTCSeconds() / 60;
    const segments = [];
    offsets.forEach(({ at, offset }, i) => {
      const end = offsets[i + 1]?.at ?? dayMinutes;
      const shift = startMinute + offset - first;
      // 部分历史时区在 00:01 回拨至前一天。保留接口的连续日界，单独标出跨回前日的片段。
      if (at + shift < 0) {
        const midnight = Math.min(end, -shift);
        segments.push({ start: at, end: midnight, shift: shift + 1440, previous: true });
        at = midnight;
      }
      if (at < end) segments.push({ start: at, end, shift });
    });
    const contains = ({ start, end, shift }, wall) => wall >= start + shift && wall < end + shift;
    const segmentAt = (m) => segments.findLast((s) => m >= s.start);
    const wallMinute = (m) => (m === dayMinutes ? 1440 : m + segmentAt(m).shift);
    function label(m, format) {
      const segment = segmentAt(m);
      const wall = wallMinute(m);
      const seconds = Math.floor(wall * 60 + 1e-7);
      const repeat = segments.find((s) => s !== segment && s.previous === segment.previous && contains(s, wall));
      const suffix = !repeat ? '' : repeat.start > segment.start ? '¹' : '²';
      const hour = (segment.previous ? '前日 ' : '') + pad(Math.floor(seconds / 3600));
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
      const here = (s) => !s.previous && contains(s, wall);
      const match = last ? segments.findLast(here) : segments.find(here);
      if (match) return wall - match.shift;
      return segments.find((s) => !s.previous && s.start + s.shift > wall)?.start ?? dayMinutes;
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
      wallMinute,
      repeated: offsets.some((o, i) => i && o.offset < offsets[i - 1].offset),
    };
  }

  // 没有 sync 的示例按完整日展示。同步失败且没有已确认的截止点时，保留本机记录但不做同期比较。
  function confirmedEnd({ dayMinutes = 1440, startMs, date, sync }) {
    if (sync === undefined) return dayMinutes;
    const at = Date.parse(sync?.at);
    // 旧接口没有 startMs，使用请求日期的本地零点。
    const start = startMs ?? Date.parse(date + 'T00:00:00');
    if (!Number.isFinite(at) || !Number.isFinite(start)) return null;
    return Math.min(dayMinutes, (at - start) / 60000);
  }

  function match(current, prior, ranges, wallRange) {
    const source = clock(current);
    const target = prior && clock(prior);
    const until = confirmedEnd(current);
    if (until === null) return { ranges: [], cutoff: '' };
    const selected = [];
    let cutoff = '';
    for (const [from, to] of ranges) {
      const start = Math.max(0, from);
      const end = Math.min(source.dayMinutes, to);
      if (start <= until && until < end) cutoff = source.label(until);
      if (!target || start >= Math.min(end, until)) continue;
      // 午夜可能被跳过。全天从各自日界开始，自定义时段保留用户输入的当地钟点。
      const whole = start === 0 && end === source.dayMinutes;
      const fromWall = wallRange?.[0] ?? (whole ? 0 : source.wallMinute(start));
      const toWall = until < end ? source.wallMinute(until) : (wallRange?.[1] ?? source.wallMinute(end));
      const s = target.boundary(fromWall);
      const e = target.boundary(toWall, true);
      if (s < e) selected.push([s, e]);
    }
    // 回拨日的多个真实区间可能映射到前日的同一时段，只统计一次。
    const merged = [];
    for (const [s, e] of selected.sort((a, b) => a[0] - b[0])) {
      const last = merged.at(-1);
      if (last && s <= last[1]) last[1] = Math.max(last[1], e);
      else merged.push([s, e]);
    }
    return { ranges: merged, cutoff };
  }

  // 接口按起点排序。重叠部分在页面只计一次，保留原始行号供明细读取标题。
  // 新窗口开始后优先展示它，结束时若原窗口仍然继续，就接回原窗口。
  function timeline(rows) {
    if (!rows.some((row, i) => i > 0 && rows[i - 1].e > row.s)) return rows;
    const result = [],
      active = [];
    let cursor = rows[0].s;
    function until(limit) {
      while (active.length && cursor < limit) {
        const row = active.at(-1);
        const end = Math.min(limit, row.e);
        if (cursor < end) {
          result.push({ ...row, s: cursor, e: end });
          cursor = end;
        }
        if (row.e <= cursor) active.pop();
      }
    }
    for (const row of rows) {
      until(row.s);
      cursor = row.s;
      active.push(row);
    }
    until(Infinity);
    return result;
  }

  // 切日可能让不同窗口都从 00:00 开始。按原始行号取标题，并核对裁剪前的时间与应用。
  function titlesFor(rows, snapshot, full) {
    return rows.map(({ sourceIndex, estimated }) => {
      if (estimated) return undefined;
      const original = snapshot[sourceIndex];
      const row = full[sourceIndex];
      if (!original || !row || original[0] !== row[0] || original[1] !== row[1] || original[2] !== row[2])
        throw Error('记录已更新');
      return row[3];
    });
  }
  // 仅用非空闲区间与实测片段的交集计算覆盖率，独立于是否显示估算。
  // 三组输入都已按所选范围裁剪、去重、排序，毫秒边界各取整一次。
  function coverage(active, measured, estimates, enabled) {
    const ms = (m) => Math.round(m * 60000);
    const activeMs = active.reduce((n, r) => n + ms(r.e) - ms(r.s), 0);
    if (!activeMs) return null;
    function intersection(rows) {
      let i = 0,
        total = 0;
      for (const row of rows) {
        while (i < active.length && active[i].e <= row.s) i++;
        for (let j = i; j < active.length && active[j].s < row.e; j++)
          total += ms(Math.min(row.e, active[j].e)) - ms(Math.max(row.s, active[j].s));
      }
      return total;
    }
    return { activeMs, measuredMs: intersection(measured), estimatedMs: intersection(estimates), enabled };
  }
  return { clock, match, timeline, confirmedEnd, titlesFor, coverage };
})();

if (typeof module !== 'undefined') module.exports = dayCompare;
