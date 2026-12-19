import test from 'node:test';
import assert from 'node:assert/strict';
import { foreground } from '../src/aw-importer/timeline.mjs';

test('前台区间先到先入，较晚窗口离开后仅恢复仍在持续的应用', () => {
  const rows = [
    [0, 90, 'a'],
    [5, 10, 'b'],
    [5, 20, 'c'],
    [15, 16, 'd'],
    [20, 20, 'e'],
    [91, 150, 'f'],
  ];
  const active = [...foreground(rows.map(([s, e, key]) => ({ s, e, key })))];
  assert.deepEqual(
    active.map(({ s, e, key }) => [s, e, key]),
    [
      [0, 5, 'a'],
      [5, 15, 'c'],
      [15, 16, 'd'],
      [16, 20, 'c'],
      [20, 90, 'a'],
      [91, 150, 'f'],
    ],
  );
});

test('随机重叠、包含及间断与逐毫秒独立枚举一致', () => {
  let seed = 19;
  function rand(max) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed % max;
  }
  for (let run = 0; run < 50; run++) {
    const rows = Array.from({ length: 30 }, (_, key) => {
      const s = rand(150);
      return { s, e: s + rand(30), key };
    }).sort((a, b) => a.s - b.s);
    const active = [...foreground(rows)];
    for (let instant = 0; instant < 180; instant++) {
      const contains = ({ s, e }) => s <= instant && instant < e;
      const expected = rows.findLast(contains);
      assert.deepEqual(
        active.filter(contains).map((row) => row.key),
        expected ? [expected.key] : [],
      );
    }
  }
});
