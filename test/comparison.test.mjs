import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { dayBounds } from '../src/aw-importer/calendar.mjs';

const script = readFileSync(new URL('../design/comparison.js', import.meta.url), 'utf8');
const { clock, match, timeline, confirmedEnd, titlesFor, coverage } = runInNewContext(script + '\ndayCompare', {});

test('实测覆盖率与估算开关无关，明细标题不会串到估算片段', () => {
  const rows = [
    { s: 0, e: 2.5 },
    { s: 4, e: 5 },
  ];
  const measured = [
    { s: 0, e: 2 },
    { s: 2.25, e: 4.5 },
  ];
  for (const enabled of [true, false]) {
    assert.deepEqual(
      { ...coverage(rows, measured, [{ s: 2, e: 2.25 }], enabled) },
      {
        activeMs: 210000,
        measuredMs: 165000,
        estimatedMs: 15000,
        enabled,
      },
    );
  }
  assert.equal(coverage([], [], [], false), null);
  assert.equal(
    titlesFor([{ estimated: true, sourceIndex: 0 }], [[0, 1, 'A']], [[0, 1, 'A', 'private']])[0],
    undefined,
  );
});

test('重叠时间只计一次，短窗口结束后接回原窗口，输入数据保持原样', () => {
  const rows = [
    { s: 0, e: 60, key: 'A', original: 0 },
    { s: 10, e: 15, key: 'B', original: 10 },
    { s: 50, e: 65, key: 'C', original: 50 },
  ];
  const original = structuredClone(rows);
  const actual = structuredClone(timeline(rows));
  assert.deepEqual(
    actual.map((r) => [r.s, r.e, r.key, r.original]),
    [
      [0, 10, 'A', 0],
      [10, 15, 'B', 10],
      [15, 50, 'A', 0],
      [50, 65, 'C', 50],
    ],
  );
  assert.equal(
    actual.reduce((v, r) => v + r.e - r.s, 0),
    65,
  );
  assert.deepEqual(original, rows);
  assert.equal(timeline(actual), actual);
});

test('裁到午夜后起点相同的记录仍按来源取标题，前后快照变化时拒绝错配', () => {
  const snapshot = [
    [0, 60, 'A.exe'],
    [0, 30, 'B.exe'],
  ];
  const rows = timeline(snapshot.map(([s, e, key], sourceIndex) => ({ s, e, key, sourceIndex })));
  const full = snapshot.map((row, i) => [...row, i ? '标题 B' : '标题 A']);
  assert.deepEqual(Array.from(titlesFor(rows, snapshot, full)), ['标题 B', '标题 A']);
  for (const changed of [
    [1, 60, 'A.exe'],
    [0, 61, 'A.exe'],
    [0, 60, 'C.exe'],
  ]) {
    assert.throws(() => titlesFor(rows, snapshot, [changed, full[1]]), /记录已更新/);
  }
  assert.throws(() => titlesFor(rows, snapshot, []), /记录已更新/);
});

// 将 VM 返回的对象移入本测试的上下文再比较原型。
function check(current, prior, selected, ranges, cutoff = '') {
  assert.deepEqual(structuredClone(match(current, prior, selected)), { ranges, cutoff });
}

const ny = 'America/New_York';
const today = dayBounds('2024-03-01', 'Asia/Shanghai');
const prior = dayBounds('2024-02-29', 'Asia/Shanghai');
const all = [[0, 1440]];
const synced = (day, at) => ({ ...day, sync: { at, ok: true } });

test('经典脚本无需浏览器环境，示例数据按普通日期比较，空前日或空筛选不抛错', () => {
  const demo = { events: [] };
  const ranges = [
    [540, 600],
    [720, 780],
  ];
  check(demo, demo, ranges, ranges);
  check(demo, null, ranges, []);
  check(today, prior, [], []);
  assert.equal(clock(demo).label(1440), '24:00');
  assert.equal(clock(demo).label(60, 'hour'), '01');
});

test('当天截至同步时刻，截止文案显示当地钟点，真实比较精确到毫秒', () => {
  const day = synced(today, '2024-03-01T02:00:30.123Z');
  const end = 600 + 30123 / 60000;
  assert.equal(confirmedEnd(day), end);
  check(day, prior, all, [[0, end]], '10:00');
  check(day, prior, [[540, 720]], [[540, end]], '10:00');
  check(day, prior, [[0, 540]], [[0, 540]]);
  check(day, prior, [[720, 1080]], []);
  check(
    day,
    prior,
    [
      [0, 540],
      [720, 1080],
    ],
    [[0, 540]],
  );
  check(day, null, all, [], '10:00');
  check({ ...day, sync: { ...day.sync, ok: false } }, prior, all, [[0, end]], '10:00');
});

test('同步失败沿用已确认的截止时间。无截止点时不与前日全天比较，完整示例不受影响', () => {
  const failed = { ...today, sync: { ok: false, at: '2024-03-01T00:40:00+08:00' } };
  assert.equal(confirmedEnd(failed), 40);
  check(failed, prior, all, [[0, 40]], '00:40');
  const unknown = { ...today, sync: { ok: false, at: null } };
  assert.equal(confirmedEnd(unknown), null);
  check(unknown, prior, all, []);
  assert.equal(confirmedEnd({ events: [] }), 1440);
});

test('筛选与日期采用左闭右开边界，跨过日末后以完整历史时段比较', () => {
  const day = synced(today, '2024-03-01T10:00:00+08:00');
  check(day, prior, [[540, 600]], [[540, 600]]);
  check(day, prior, [[600, 720]], [], '10:00');
  check(synced(today, '2024-02-29T15:59:59Z'), prior, all, []);
  check(synced(today, '2024-02-29T16:00:00Z'), prior, all, [], '00:00');
  check(synced(today, '2024-03-01T16:00:00Z'), prior, all, all);
  check(synced(today, '2024-03-02T16:00:00Z'), prior, [[720, 1080]], [[720, 1080]]);
});

test('春季跳时按当地 03:30 截止，前一天的相同钟点已实际经过 210 分钟', () => {
  const short = dayBounds('2024-03-10', ny);
  const before = dayBounds('2024-03-09', ny);
  const next = dayBounds('2024-03-11', ny);
  const day = synced(short, '2024-03-10T07:30:00Z');
  check(day, before, [[0, 1380]], [[0, 210]], '03:30');
  check(short, before, [[0, 1380]], all);
  check(next, short, all, [[0, 1380]]);
  check(next, short, [[120, 180]], []);
  check(next, short, [[150, 210]], [[120, 150]]);
  assert.equal(clock(short).label(120), '03:00');
  assert.equal(clock(short).label(1380), '24:00');
});

test('秋季回拨区分两次 01:30，映射至普通日时不重复统计', () => {
  const long = dayBounds('2024-11-03', ny);
  const before = dayBounds('2024-11-02', ny);
  const next = dayBounds('2024-11-04', ny);
  const timeline = clock(long);
  assert.equal(timeline.repeated, true);
  assert.equal(timeline.label(90, 'seconds'), '01:30:00¹');
  assert.equal(timeline.label(150, 'seconds'), '01:30:00²');
  assert.equal(timeline.label(1500), '24:00');
  check(synced(long, '2024-11-03T05:30:00Z'), before, [[0, 1500]], [[0, 90]], '01:30¹');
  check(synced(long, '2024-11-03T06:30:00Z'), before, [[0, 1500]], [[0, 90]], '01:30²');
  check(long, before, timeline.period([75, 105]), [[75, 105]]);
  check(long, before, [[90, 150]], []);
  check(long, before, [[105, 135]], []);
  check(long, before, [[0, 1500]], all);
  check(next, long, all, [[0, 1500]]);
  check(next, long, [[75, 105]], [[75, 165]]);
});

test('半小时跳时与午夜跳时保留各自日界，不能固定平移 24 小时', () => {
  const island = 'Australia/Lord_Howe';
  const short = dayBounds('2024-10-06', island);
  check(short, dayBounds('2024-10-05', island), [[150, 210]], [[180, 240]]);
  const br = 'America/Sao_Paulo';
  const late = dayBounds('2018-11-04', br);
  const before = dayBounds('2018-11-03', br);
  assert.equal(clock(late).label(0), '01:00');
  check(late, before, [[0, 1380]], all);
  check(late, before, [[0, 60]], [[60, 120]]);
  assert.deepEqual(structuredClone(match(late, before, [[0, 60]], [60, 120])).ranges, [[60, 120]]);
  assert.deepEqual(structuredClone(match(late, before, [[0, 660]], [0, 720])).ranges, [[0, 720]]);
  check(late, before, [[60, 180]], [[120, 240]]);
  check(dayBounds('2018-11-05', br), late, [[0, 60]], []);
});

test('历史午夜回拨到前日的部分标明日期，早中晚合计仍覆盖整段日界', () => {
  const day = dayBounds('2009-11-01', 'America/Goose_Bay');
  const local = clock(day);
  assert.equal(local.label(0), '00:00¹');
  assert.equal(local.label(1), '前日 23:01');
  assert.equal(local.label(60), '00:00²');
  assert.equal(local.label(1441), '23:01');
  assert.equal(local.boundary(1381), 1441);
  const periods = [
    [0, 720],
    [720, 1080],
    [1080, 1440],
  ];
  const totals = periods.map((p) => local.period(p).reduce((sum, [s, e]) => sum + e - s, 0));
  assert.deepEqual(totals, [721, 360, 419]);
  assert.equal(
    totals.reduce((a, b) => a + b),
    day.dayMinutes,
  );
});
