import assert from 'node:assert/strict';
import test from 'node:test';
import { clockMs, dayBounds, localDate } from '../src/aw-importer/calendar.mjs';

test('上海闰日按本地日期切分，边界精确到毫秒', () => {
  const zone = 'Asia/Shanghai';
  const bounds = dayBounds('2024-02-29', zone);
  assert.deepEqual(bounds, {
    date: '2024-02-29',
    timeZone: zone,
    startMs: Date.parse('2024-02-28T16:00:00Z'),
    endMs: Date.parse('2024-02-29T16:00:00Z'),
    prevStartMs: Date.parse('2024-02-27T16:00:00Z'),
    dayMinutes: 1440,
    offsets: [{ at: 0, offset: 480 }],
  });
  assert.equal(localDate(bounds.startMs - 1, zone), '2024-02-28');
  assert.equal(localDate(bounds.startMs, zone), '2024-02-29');
  assert.equal(localDate(bounds.endMs - 1, zone), '2024-02-29');
  assert.equal(localDate(bounds.endMs, zone), '2024-03-01');
  assert.equal(clockMs(bounds.date, '00:00', zone), bounds.startMs);
  assert.equal(clockMs(bounds.date, '24:00', zone), bounds.endMs);
});

test('非整小时偏移和跨年边界', () => {
  const zone = 'Asia/Kathmandu';
  const bounds = dayBounds('2026-01-01', zone);
  assert.equal(bounds.startMs, Date.parse('2025-12-31T18:15:00Z'));
  assert.deepEqual(bounds.offsets, [{ at: 0, offset: 345 }]);
  assert.equal(clockMs('2025-12-31', '24:00', zone), bounds.startMs);
  assert.equal(clockMs(bounds.date, '05:45', zone), Date.parse('2026-01-01T00:00:00Z'));
  assert.equal(localDate(0, 'America/New_York'), '1969-12-31');
});

test('纽约春季仅 23 小时，02:30 不存在，次日的前日起点须单独计算', () => {
  const zone = 'America/New_York';
  const bounds = dayBounds('2024-03-10', zone);
  assert.equal(bounds.dayMinutes, 1380);
  assert.equal(bounds.startMs, Date.parse('2024-03-10T05:00:00Z'));
  assert.equal(bounds.endMs, Date.parse('2024-03-11T04:00:00Z'));
  assert.deepEqual(bounds.offsets, [
    { at: 0, offset: -300 },
    { at: 120, offset: -240 },
  ]);
  assert.throws(() => clockMs(bounds.date, '02:30', zone), RangeError);
  assert.equal(clockMs(bounds.date, '03:00', zone) - clockMs(bounds.date, '01:59', zone), 60_000);
  assert.equal(clockMs(bounds.date, '24:00', zone), bounds.endMs);
  assert.equal(dayBounds('2024-03-11', zone).prevStartMs, bounds.startMs);
});

test('纽约秋季长达 25 小时，两次 01:30 不能被当成同一瞬间', () => {
  const zone = 'America/New_York';
  const bounds = dayBounds('2024-11-03', zone);
  assert.equal(bounds.dayMinutes, 1500);
  assert.equal(bounds.startMs, Date.parse('2024-11-03T04:00:00Z'));
  assert.equal(bounds.endMs, Date.parse('2024-11-04T05:00:00Z'));
  assert.deepEqual(bounds.offsets, [
    { at: 0, offset: -240 },
    { at: 120, offset: -300 },
  ]);
  assert.throws(() => clockMs(bounds.date, '01:30', zone), RangeError);
  assert.equal(clockMs(bounds.date, '02:00', zone) - bounds.startMs, 180 * 60_000);
  assert.equal(localDate(bounds.endMs - 1, zone), bounds.date);
  assert.equal(dayBounds('2024-11-04', zone).prevStartMs, bounds.startMs);
});

test('豪勋爵岛半小时回拨和跳时', () => {
  const zone = 'Australia/Lord_Howe';
  const autumn = dayBounds('2024-04-07', zone);
  assert.equal(autumn.dayMinutes, 1470);
  assert.deepEqual(autumn.offsets, [
    { at: 0, offset: 660 },
    { at: 120, offset: 630 },
  ]);
  assert.throws(() => clockMs(autumn.date, '01:45', zone), RangeError);
  const spring = dayBounds('2024-10-06', zone);
  assert.equal(spring.dayMinutes, 1410);
  assert.deepEqual(spring.offsets, [
    { at: 0, offset: 630 },
    { at: 120, offset: 660 },
  ]);
  assert.throws(() => clockMs(spring.date, '02:15', zone), RangeError);
});

test('圣保罗跳过午夜时，日期边界仍连续，00:00 本身无法用于对账', () => {
  const zone = 'America/Sao_Paulo';
  const bounds = dayBounds('2018-11-04', zone);
  assert.equal(bounds.startMs, Date.parse('2018-11-04T03:00:00Z'));
  assert.equal(bounds.dayMinutes, 1380);
  assert.deepEqual(bounds.offsets, [{ at: 0, offset: -120 }]);
  assert.equal(dayBounds('2018-11-03', zone).endMs, bounds.startMs);
  assert.equal(clockMs('2018-11-03', '24:00', zone), bounds.startMs);
  assert.equal(clockMs(bounds.date, '01:00', zone), bounds.startMs);
  assert.throws(() => clockMs(bounds.date, '00:00', zone), RangeError);
});

test('萨摩亚整日跳过时拒绝该日期，前后日期之间不产生虚构记录', () => {
  const zone = 'Pacific/Apia';
  assert.throws(() => dayBounds('2011-12-30', zone), RangeError);
  assert.throws(() => clockMs('2011-12-30', '24:00', zone), RangeError);
  const before = dayBounds('2011-12-29', zone);
  const after = dayBounds('2011-12-31', zone);
  assert.equal(before.endMs, after.startMs);
  assert.equal(after.prevStartMs, after.startMs);
  assert.equal(localDate(before.endMs - 1, zone), before.date);
  assert.equal(localDate(before.endMs, zone), after.date);
});

test('省略时区时使用当前系统时区', () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const date = '2026-12-19';
  const bounds = dayBounds(date);
  assert.deepEqual(bounds, dayBounds(date, zone));
  assert.equal(localDate(bounds.startMs), date);
  assert.equal(clockMs(date, '24:00'), bounds.endMs);
});

test('重复读取日界仍按时区隔离，修改返回的偏移不会污染后续结果', () => {
  const date = '2024-11-03';
  const ny = dayBounds(date, 'America/New_York');
  ny.offsets[0].offset = 0;
  ny.offsets.pop();
  assert.equal(dayBounds(date, 'UTC').dayMinutes, 1440);
  assert.deepEqual(dayBounds(date, 'America/New_York').offsets, [
    { at: 0, offset: -240 }, { at: 120, offset: -300 },
  ]);
});

test('拒绝无效日期、时区、时间戳、带秒钟点和 24:00 之后的时间', () => {
  const date = '2026-12-19';
  for (const bad of ['2026-02-29', '2026-04-31', '2026-1-01', '2026-01-01T00:00', '', null, 0]) {
    assert.throws(() => dayBounds(bad, 'UTC'), RangeError);
    assert.throws(() => clockMs(bad, '12:00', 'UTC'), RangeError);
  }
  for (const bad of ['Not/AZone', '+08:00', '2026-01-01T09:00[UTC]', '', null]) {
    assert.throws(() => dayBounds(date, bad), RangeError);
    assert.throws(() => clockMs(date, '12:00', bad), RangeError);
    assert.throws(() => localDate(0, bad), RangeError);
  }
  for (const bad of ['24:01', '25:00', '02:60', '2:00', '12:14:30', '12:30Z', '', null]) {
    assert.throws(() => clockMs(date, bad, 'UTC'), RangeError);
  }
  for (const bad of [NaN, Infinity, 0.2, '0', null, 8_640_000_000_000_001]) {
    assert.throws(() => localDate(bad, 'UTC'), RangeError);
  }
});
