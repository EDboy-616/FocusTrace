import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb, runSync } from '../src/aw-importer/sync.mjs';
import { dayData } from '../src/aw-importer/day.mjs';
import { readActivity } from '../src/aw-importer/source.mjs';
import { activeRanges, estimateGaps, storeSampling } from '../src/aw-importer/sampling.mjs';

const state = (s, e, status = 'not-afk') => ({ s, e, data: { status } });
const sample = (s, e, app = 'A.exe') => ({ s, e, data: { app, title: 'text' } });
const first = sample(0, 2000);
const active = [{ s: 0, e: 20000 }];

test('增量回看切入旧间隙，迟到的异应用单次心跳会撤回旧估算', (t) => {
  const db = openDb(':memory:');
  t.after(() => db.close());
  const right = sample(3200, 6000);
  const store = (from, samples) =>
    storeSampling(db, 'pc', from, { samples, states: [state(from, 7000)], through: 6000 });
  const count = () => db.prepare("SELECT count(*) FROM sampling WHERE exe!=''").pluck().get();
  store(0, [first, right]);
  store(2300, [right]);
  assert.equal(count(), 1);
  store(2300, [sample(2400, 2400, 'B.exe'), right]);
  assert.equal(count(), 0);
});
test('只估算同一个程序、完整非空闲、至多 1.5 秒的相邻采样间隙', () => {
  const right = sample(3500, 5500, 'a.EXE');
  assert.deepEqual(estimateGaps([first, right], active), [{ s: 2000, e: 3500, exe: 'A.exe' }]);
  for (const rows of [
    [first, sample(3501, 5500)],
    [first, sample(3100, 6000, 'B.exe')],
    [first, sample(2300, 2300, 'B.exe'), right],
    [first, sample(2100, 2100), sample(2100, 2800, 'B.exe'), right],
    [sample(-5, 6000, 'B.exe'), first, right],
    [sample(0, 2000, 'unknown'), sample(2900, 5500, 'unknown')],
    [sample(0, 2000, 'unknown.exe'), sample(2900, 5500, 'unknown.exe')],
  ])
    assert.deepEqual(estimateGaps(rows, active), []);
  for (const ranges of [
    [],
    [
      { s: 0, e: 2400 },
      { s: 2401, e: 5500 },
    ],
    [{ s: 0, e: 3500 }],
    [{ s: 2001, e: 5500 }],
    activeRanges([state(0, 6000), state(2000, 2001, 'afk')]),
  ])
    assert.deepEqual(estimateGaps([first, right], ranges), []);
});

test('状态重叠时扣空闲，状态空洞不合并', () => {
  assert.deepEqual(
    activeRanges([
      state(0, 4000),
      state(500, 1500, 'afk'),
      state(1200, 2000, 'afk'),
      state(3000, 5000),
      state(5001, 6000),
    ]),
    [
      { s: 0, e: 500 },
      { s: 2000, e: 5000 },
      { s: 5001, e: 6000 },
    ],
  );
});

test('零时长心跳保留应用证据但不入实测库，迟到空闲可撤销估算', async (t) => {
  const db = openDb(':memory:');
  t.after(() => db.close());
  const start = Date.parse('2026-12-19T00:00:00Z');
  const bucket = (rows) => async () =>
    rows.map(({ s, e, data }, id) => ({
      id,
      timestamp: new Date(start + s).toISOString(),
      duration: (e - s) / 1000,
      data,
    }));
  const window = bucket([first, sample(3000, 3000), sample(4200, 6500)]);
  const sync = (n, states) =>
    runSync({ db, host: 'pc', now: start + n, read: (s, e) => readActivity(s, e, [window, bucket(states)]) });
  await sync(7000, [state(0, 7000)]);
  const day = () => dayData(db, '2026-12-19', 'UTC', false, 'pc');
  const before = day();
  assert.deepEqual(before.events, [
    [0, 2000 / 60000, 'A.exe'],
    [4200 / 60000, 6500 / 60000, 'A.exe'],
  ]);
  assert.deepEqual(before.sampling.estimates, [
    [2000 / 60000, 3000 / 60000, 'A.exe'],
    [3000 / 60000, 4200 / 60000, 'A.exe'],
  ]);
  assert.equal(dayData(db, '2026-12-19', 'UTC', false, 'other').sampling, null);
  await sync(7000, [state(0, 7000)]);
  assert.deepEqual(day(), before);
  await sync(8000, [state(0, 7000), state(2800, 3300, 'afk')]);
  assert.deepEqual(day().sampling.estimates, []);
  assert.deepEqual(day().events, before.events);
  assert.equal(db.prepare('SELECT COUNT(*) FROM events').pluck().get(), 2);
});

test('午夜切分只作用于查询结果，增量回看与整段重放一致，保留的窗口优先于估算', (t) => {
  const db = openDb(':memory:');
  t.after(() => db.close());
  const t0 = Date.parse('2026-12-19T00:00:00Z');
  const samples = [sample(t0 - 3000, t0 - 500), sample(t0 + 700, t0 + 2000)];
  const store = (from) =>
    storeSampling(db, 'pc', from, { samples, states: [state(from, t0 + 5000)], through: t0 + 2000 });
  store(t0 - 5000);
  const before = dayData(db, '2026-12-18', 'UTC', false, 'pc');
  assert.equal(Math.round((1440 - before.sampling.estimates[0][0]) * 60000), 500);
  const today = () => dayData(db, '2026-12-19', 'UTC', false, 'pc');
  assert.deepEqual(today().sampling.estimates, [[0, 700 / 60000, 'A.exe']]);
  store(t0);
  assert.deepEqual(dayData(db, '2026-12-18', 'UTC', false, 'pc'), before);
  assert.deepEqual(today().sampling.estimates, [[0, 700 / 60000, 'A.exe']]);
  const asia = dayData(db, '2026-12-19', 'Asia/Shanghai', false, 'pc');
  assert.equal(Math.round((asia.sampling.estimates[0][1] - asia.sampling.estimates[0][0]) * 60000), 1200);
  db.prepare("INSERT INTO events (ts_start,ts_end,exe,host) VALUES(?,?,'B.exe','pc')").run(
    new Date(t0).toISOString(),
    new Date(t0 + 1000).toISOString(),
  );
  assert.deepEqual(today().sampling.estimates, []);
});
