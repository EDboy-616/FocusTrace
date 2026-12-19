import assert from 'node:assert/strict';
import test from 'node:test';
import { currentStart, readRange } from '../src/aw-importer/source.mjs';

const ms = (seconds) => Date.parse('2024-02-29T00:00:00Z') + Math.round(seconds * 1000);
const iso = (seconds) => new Date(ms(seconds)).toISOString();

test('实时连续计时从本地日界、最后一次恢复使用和进入当前窗口中最晚者起算', () => {
  const window = { timestamp: iso(-100), duration: 198 };
  const status = { timestamp: iso(50), duration: 49, data: { status: 'not-afk' } };
  assert.equal(currentStart(window, status, ms(0), ms(100)), ms(50));
  assert.equal(currentStart({ ...window, timestamp: iso(80), duration: 18 }, status, ms(0), ms(100)), ms(80));
  assert.equal(currentStart(window, { ...status, timestamp: iso(-10) }, ms(0), ms(100)), ms(0));
  assert.equal(currentStart(window, { ...status, data: { status: 'afk' } }, ms(0), ms(100)), null);
  assert.equal(currentStart(window, status, ms(0), ms(600)), null);
  assert.equal(currentStart(window, status, ms(0), ms(30)), null);
});

// 仅模拟按起点倒序、裁剪和分页，兼容返回或省略边界零长切片的两种响应。
function bucket(rows, zeros = false) {
  const calls = [];
  const request = async ({ start, end, limit }) => {
    calls.push({ start, end, limit });
    const left = start ? Date.parse(start) : -Infinity;
    const right = Date.parse(end);
    return rows
      .map(([id, s, e]) => ({ id, s: Math.max(ms(s), left), e: Math.min(ms(e), right) }))
      .filter(({ s, e }) => (zeros ? s <= e : s < e))
      .reverse()
      .slice(0, limit)
      .map(({ id, s, e }) => ({ id, timestamp: new Date(s).toISOString(), duration: (e - s) / 1000, data: {} }));
  };
  return { request, calls };
}
const intervals = (rows) => rows.map(({ id, s, e }) => [id, s, e]);

test('微秒起点跨毫秒时按真实终点取整，未被上游裁剪的记录不得越过查询边界', async () => {
  const request = async () => [
    { id: 1, timestamp: '2024-02-29T05:45:00.123900+05:45', duration: 1.0002, data: {} },
    { id: 2, timestamp: iso(2), duration: 20, data: {} },
  ];
  const rows = await readRange(request, ms(0.5), ms(10));
  assert.deepEqual(intervals(rows), [
    [1, ms(0.5), ms(1.124)],
    [2, ms(2), ms(10)],
  ]);
});

test('回看越过多条重叠事件时找回每个原起点，保留恰好从边界开始的新窗口', async () => {
  for (const zeros of [true, false]) {
    const { request, calls } = bucket(
      [
        [1, 0, 600],
        [2, 10, 400],
        [3, 100, 200],
        [4, 210, 290],
        [5, 300, 350],
      ],
      zeros,
    );
    const rows = await readRange(request, ms(300), ms(500), { includeStart: true });
    assert.deepEqual(intervals(rows), [
      [1, ms(0), ms(500)],
      [2, ms(10), ms(400)],
      [5, ms(300), ms(350)],
    ]);
    assert.ok(calls.length <= 6);
  }
});

test('前一页的零长切片能确认新窗口的起点，无须无限回找', async () => {
  const { request, calls } = bucket(
    [
      [1, 0, 90],
      [2, 90, 100],
    ],
    true,
  );
  const rows = await readRange(request, ms(90), ms(100), { includeStart: true });
  assert.deepEqual(intervals(rows), [[2, ms(90), ms(100)]]);
  assert.equal(calls.length, 2);
});

test('不返回零长切片的接口，真正的新窗口只探测前一毫秒', async () => {
  const { request, calls } = bucket([
    [1, 0, 50],
    [2, 60, 90],
    [3, 90, 100],
  ]);
  const rows = await readRange(request, ms(90), ms(100), { includeStart: true });
  assert.deepEqual(intervals(rows), [[3, ms(90), ms(100)]]);
  assert.equal(calls.length, 3);
  assert.equal(Date.parse(calls.at(-1).start), ms(90) - 1);
});

test('已确认跨界但后续页面缺少该 ID 时拒绝把裁剪点当作原起点', async () => {
  const { request } = bucket([
    [1, 0, 600],
    [2, 100, 200],
  ]);
  const truncated = (params) => request(params.start ? params : { ...params, limit: 1 });
  await assert.rejects(readRange(truncated, ms(300), ms(500), { includeStart: true }), /原始起点/);
});

test('按原始响应长度分页，再丢弃零长切片，同一 ID 跨页只保留一段', async () => {
  const { request, calls } = bucket(
    [
      [1, 0, 100],
      [2, 5, 10],
      [3, 25, 35],
      [4, 80, 80],
    ],
    true,
  );
  const rows = await readRange(request, ms(0), ms(100), { limit: 3 });
  assert.ok(calls.length > 1);
  assert.deepEqual(intervals(rows), [
    [1, ms(0), ms(100)],
    [2, ms(5), ms(10)],
    [3, ms(25), ms(35)],
  ]);
});

test('零时长空闲状态与折算后不足一毫秒的记录不参与裁剪', async () => {
  const states = [0, 0.0001, 0.001].map((duration, id) => ({
    id,
    timestamp: iso(0.75),
    duration,
    data: { status: 'afk' },
  }));
  const rows = await readRange(async () => states, ms(0), ms(1.5));
  assert.deepEqual(intervals(rows), [[2, ms(0.75), ms(0.751)]]);
});

test('同起点按事件 ID 稳定排序，ID 可读取且不改变原有枚举字段', async () => {
  const events = [
    [2, 10, 60],
    [10, 10, 10.2],
  ];
  for (const order of [events, events.toReversed()]) {
    const rows = await readRange(bucket(order).request, ms(0), ms(100));
    assert.deepEqual(intervals(rows), [
      [2, ms(10), ms(60)],
      [10, ms(10), ms(10.2)],
    ]);
    assert.deepEqual(rows[0], { s: ms(10), e: ms(60), data: {} });
  }
});

test('无效查询参数、非法时间戳、超出日期范围的终点和异常响应均不能静默导入', async () => {
  const good = { id: 0, timestamp: '2024-02-29T08:00:00.123456+08:00', duration: 1, data: {} };
  const request = async () => [good];
  const valid = await readRange(request, ms(0), ms(10));
  assert.deepEqual(intervals(valid), [[0, ms(0.123), ms(1.123)]]);
  await assert.rejects(readRange(request, NaN, ms(0)), RangeError);
  await assert.rejects(readRange(request, ms(0), 8.64e15 + 1), RangeError);
  await assert.rejects(readRange(request, ms(0), ms(10), { limit: 0 }), RangeError);
  await assert.rejects(
    readRange(async () => null, ms(0), ms(10)),
    /事件列表/,
  );
  for (const bad of [
    { timestamp: '2024-02-30T00:00:00Z' },
    { timestamp: '2024-02-29T00:00:00' },
    { timestamp: '2024-02-29T24:00:00Z' },
    { timestamp: 0 },
    { timestamp: '2024-02-29T00:99:00Z' },
    { duration: -1 },
    { duration: 8.64e12 },
    { id: null },
  ])
    await assert.rejects(
      readRange(async () => [{ ...good, ...bad }], ms(0), ms(10)),
      /ActivityWatch/,
    );
});
