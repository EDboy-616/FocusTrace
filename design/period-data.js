'use strict';

// 日期选择按当地日历推进。实际用时由每一天自己的时区偏移和确认截止点决定。
const periodData = (() => {
  const utc = (date) => new Date(date + 'T00:00:00Z');
  const iso = (d) => d.toISOString().slice(0, 10);
  function shift(date, days) {
    const d = utc(date);
    d.setUTCDate(d.getUTCDate() + days);
    return iso(d);
  }
  function month(date, n) {
    const d = utc(date);
    const number = d.getUTCDate();
    d.setUTCMonth(d.getUTCMonth() + n, 1);
    const end = utc(iso(d));
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
    d.setUTCDate(Math.min(number, end.getUTCDate()));
    return iso(d);
  }
  function limits(date, period) {
    if (period === 'week') return [shift(date, -6), date];
    if (period === 'month') {
      const first = date.slice(0, 8) + '01';
      return [first, shift(month(first, 1), -1)];
    }
    return [date, date];
  }
  function dates([from, to]) {
    const result = [];
    for (let cursor = from; cursor <= to && result.length < 31; cursor = shift(cursor, 1))
      result.push(cursor);
    return result;
  }

  // 现有两天的基准示例保持原样。额外日期只用于离线演示，留出无记录日。
  function example(date) {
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

  function span(clock, part, wall) {
    if (!part) return [[0, clock.dayMinutes]];
    if (part !== 4) return clock.period(wall);
    const [from, to] = wall;
    if (!Number.isFinite(from + to)) return [];
    // 回拨日可从 01:30¹ 一直取到 01:30²。
    const start = clock.boundary(from),
      end = clock.boundary(to, true);
    return from >= to && start >= end ? [] : [[start, end]];
  }

  function dayModel(raw, part, wall, now, limit) {
    const { date } = raw;
    const clock = dayClock(raw);
    const ranges = span(clock, part, wall).filter(([s, e]) => s < e);
    const until = dayCompare.confirmedEnd(raw);
    let status = '',
      note = '';
    const future = date > limit;
    const combined = future ? [] : dayRows(raw).combined;
    const whole = until == null || until >= clock.dayMinutes ? combined : clip(combined, 0, until);
    const original = whole.map((row, index) => ({ ...row, index }));
    const rows = byRange(original, ranges);
    const afterNow = raw.startMs + ranges[0]?.[0] * 60000 > now;
    if (future) status = '未来日期';
    else if (raw.failed) status = '读取失败';
    else if (!ranges.length) status = '时段无效';
    else if (afterNow) status = '尚未到该时段';
    else if (!rows.length) status = until == null || until < ranges.at(-1)[1] ? '等待同步' : '无记录';
    if (rows.length && until == null) note = '更新时间待确认';
    else if (rows.length && until < ranges.at(-1)[1]) note = '截至 ' + clock.label(until);
    return { date, clock, original, rows, minutes: total(rows), apps: rank(rows), status, note, ranges };
  }

  function model(snapshot, part, wall, limit, now = Date.now()) {
    const days = snapshot.map((d) => dayModel(d, part, wall, now, limit));
    const rows = days.flatMap((d) => d.rows);
    return {
      days,
      apps: rank(rows),
      minutes: total(rows),
      count: days.filter((d) => d.rows.length).length,
      estimated: total(rows.filter((r) => r.estimated)),
    };
  }
  const short = (date) => +date.slice(5, 7) + '月' + +date.slice(8) + '日';
  const weekday = (date) => '周' + '日一二三四五六'[utc(date).getUTCDay()];
  // 历年范围只写一次相同的年份，跨年时保留两端完整日期。
  function dateCaption([from, to], period, reference) {
    const year = from.slice(0, 4);
    const prior = year !== reference.slice(0, 4);
    if (period === 'month') return year + '年' + +from.slice(5, 7) + '月';
    if (period === 'day') return (prior ? year + '年' : '') + short(from) + '　' + weekday(from);
    const md = (d) => +d.slice(5, 7) + '/' + +d.slice(8);
    if (year !== to.slice(0, 4))
      return year + '/' + md(from) + ' – ' + to.slice(0, 4) + '/' + md(to);
    if (prior) return year + '/' + md(from) + ' – ' + md(to);
    return short(from) + ' – ' + (from.slice(5, 7) === to.slice(5, 7) ? +to.slice(8) + '日' : short(to));
  }
  return { shift, month, limits, dates, example, span, model, short, weekday, dateCaption };
})();
