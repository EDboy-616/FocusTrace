import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb, runSync } from '../src/aw-importer/sync.mjs';
import { readRange, readActivity, localBuckets } from '../src/aw-importer/source.mjs';
import { dayData, weekData } from '../src/aw-importer/day.mjs';

const origin = Date.parse('2026-12-18T23:55:00Z');
const ms = (seconds) => origin + Math.round(seconds * 1000);
const iso = (seconds) => new Date(ms(seconds)).toISOString();
const win = (s, e, app = 'A') => ({ s: ms(s), e: ms(e), data: { app, title: 'private title' } });
const afk = (s, e) => ({ s: ms(s), e: ms(e), data: { status: 'afk' } });
const active = (s, e) => ({ s: ms(s), e: ms(e), data: { status: 'not-afk' } });

// 模拟本机接口的倒序、裁剪和上限，不读开发者本地数据库。
function bucket(rows) {
  return async ({ start, end, limit }) => {
    const left = start ? Date.parse(start) : -Infinity,
      right = Date.parse(end);
    return rows
      .map(({ s, e, data }, id) => ({ id, s: Math.max(s, left), e: Math.min(e, right), data }))
      .filter((r) => r.s < r.e)
      .map(({ s, e, data, id }) => ({ id, timestamp: new Date(s).toISOString(), duration: (e - s) / 1000, data }))
      .reverse()
      .slice(0, limit);
  };
}
function setup(t) {
  const db = openDb(':memory:');
  t.after(() => db.close());
  const list = () =>
    db
      .prepare("SELECT id,ts_start,ts_end FROM events WHERE host='pc' AND sync_source='aw' ORDER BY ts_start")
      .all()
      .map((r) => [r.id, (Date.parse(r.ts_start) - origin) / 1000, (Date.parse(r.ts_end) - origin) / 1000]);
  const sync = (now, windows, states = []) =>
    runSync({ db, host: 'pc', now: ms(now), read: async () => ({ windows, states }) });
  return { db, list, sync };
}
test('连续七天未打开后从上次进度补读并去重，不能截成最近两天', async t=>{
  const {db,sync,list}=setup(t);
  await sync(100,[win(0,60)]);
  const week=7*86400;
  const windows=[win(0,60),win(380,420),win(3*86400,3*86400+600),win(week-60,week)];
  const fetch=async(start,end)=>{
    assert.ok(start<=ms(60));
    return readActivity(start,end,[bucket(windows),bucket([active(0,week)])]);
  };
  await runSync({db,host:'pc',now:ms(week+5),read:fetch});
  assert.deepEqual(list().map(row=>row.slice(1)),[[0,60],[380,420],[259200,259800],[week-60,week]]);
  const previous=list();
  await runSync({db,host:'pc',now:ms(week+10),read:(start,end)=>readActivity(start,end,[bucket(windows),bucket([active(0,week)])])});
  assert.deepEqual(list(),previous);
});
test('跨同步周期续写同一窗口，保留行 ID，重复相同快照不改写', async (t) => {
  const { sync, list } = setup(t);
  await sync(300, [win(0, 299)]);
  const id = list()[0][0];
  const next = await sync(600, [win(0, 450.321)]);
  assert.equal(next.updated, 1);
  assert.deepEqual(list(), [[id, 0, 450.321]]);
  const again = await sync(900, [win(0, 450.321)]);
  assert.equal(again.inserted + again.updated + again.removed, 0);
});
test('迟报空闲导致拆段、缩短、撤销，过滤小于一秒的碎片', async (t) => {
  const { sync, list } = setup(t);
  const ranges = () => list().map((r) => r.slice(1));
  await sync(100, [win(0, 100)]);
  await sync(200, [win(0, 100)], [afk(0.9, 10), afk(20, 25), afk(23, 30), afk(99, 101)]);
  assert.deepEqual(ranges(), [
    [10, 20],
    [30, 99],
  ]);
  await sync(300, [win(0, 15)], [afk(1, 12)]);
  assert.deepEqual(ranges(), [
    [0, 1],
    [12, 15],
  ]);
  await sync(400, [win(0, 15)], [afk(-60, 20)]);
  assert.deepEqual(list(), []);
});
test('升级合并旧库的午夜切片，不影响同起点的手工记录、其他主机、未返回的历史', async (t) => {
  const { db, sync, list } = setup(t);
  const seed = db.prepare("INSERT INTO events(ts_start,ts_end,exe,sync_source,host) VALUES(?,?,'A',?,?)");
  for (const [s, e] of [
    [-700, -600],
    [0, 300],
    [300, 320],
    [300, 320],
  ])
    seed.run(iso(s), iso(e), 'aw', 'pc');
  seed.run(iso(0), iso(1), 'manual', 'pc');
  seed.run(iso(0), iso(1), 'aw', 'other');
  db.prepare("INSERT INTO sync_state VALUES('last_end',?)").run(iso(320));
  await sync(650, [win(0, 600)]);
  assert.deepEqual(
    list().map((r) => r.slice(1)),
    [
      [-700, -600],
      [0, 600],
    ],
  );
  assert.equal(db.prepare('SELECT count(*) n FROM events WHERE ts_end=?').get(iso(1)).n, 2);
  assert.equal(dayData(db, '2026-12-19', 'UTC', false, 'pc').yesterday, 400 / 60);
});
test('网络故障和写入异常都不推进进度，不会部分提交，断线后补读', async (t) => {
  const { db, sync, list } = setup(t);
  await sync(100, [win(0, 60)]);
  const before = list();
  const progress = () => db.prepare("SELECT value FROM sync_state WHERE key='reconciled_until'").get().value;
  const failing = async () => {
    throw Error('offline');
  };
  await assert.rejects(runSync({ db, host: 'pc', now: ms(18000), read: failing }), /offline/);
  db.exec("CREATE TRIGGER reject_insert BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'full'); END;");
  await assert.rejects(sync(18001, [win(0, 90), win(100, 200)]), /full/);
  assert.equal(progress(), iso(100));
  assert.deepEqual(list(), before);
  db.exec('DROP TRIGGER reject_insert');
  await runSync({
    db,
    host: 'pc',
    now: ms(20000),
    read: async (start) => {
      assert.ok(start <= ms(100));
      return { windows: [win(0, 90), win(100, 200)], states: [] };
    },
  });
  assert.deepEqual(
    list().map((r) => r.slice(1)),
    [
      [0, 90],
      [100, 200],
    ],
  );
});
test('并行请求乱序返回时旧快照不能覆盖新结果', async (t) => {
  const { db, sync, list } = setup(t);
  await assert.rejects(
    runSync({
      db,
      host: 'pc',
      now: ms(100),
      read: async () => {
        await sync(200, [win(0, 160)]);
        return { windows: [win(0, 80)], states: [] };
      },
    }),
    /另一轮/,
  );
  assert.deepEqual(
    list().map((r) => r.slice(1)),
    [[0, 160]],
  );
});
test('长时间没有新窗口后，重放队列中较早的窗口', async (t) => {
  const { db, sync, list } = setup(t);
  await sync(300, [win(0, 20)]);
  await sync(12000, []);
  await runSync({
    db,
    host: 'pc',
    now: ms(12300),
    read: async (start) => {
      assert.ok(start <= ms(20));
      return { windows: [win(0, 80), win(90, 100)], states: [] };
    },
  });
  assert.deepEqual(
    list().map((r) => r.slice(1)),
    [
      [0, 80],
      [90, 100],
    ],
  );
});
test('达到请求上限时分批拼接，保留被查询起点截断的窗口', async () => {
  const rows = [win(-90, 10), win(12, 45), win(48, 90), win(92, 100)];
  assert.deepEqual(await readRange(bucket(rows), ms(0), ms(100), { includeStart: true, limit: 3 }), rows);
  await assert.rejects(readRange(bucket([win(0, 1), win(0, 1)]), ms(0), ms(1), { limit: 2 }), /上限/);
});
test('窗口跨越回看起点，空闲段位于更早时刻，仍应完整扣除', async (t) => {
  const { db, sync, list } = setup(t);
  await sync(3700, [win(0, 3700)], [afk(40, 46)]);
  await runSync({
    db,
    host: 'pc',
    now: ms(4000),
    read: (s, e) =>
      readActivity(s, e, [bucket([win(0, 3980)]), bucket([active(0, 40), afk(40, 70), active(70, 3980)])]),
  });
  assert.deepEqual(
    list().map((r) => r.slice(1)),
    [
      [0, 40],
      [70, 3980],
    ],
  );
  await assert.rejects(readActivity(ms(5), ms(10), [bucket([win(0, 20)]), bucket([])]), /空闲/);
});
test('跨午夜及跨时区重查，昨天和今天各取交集，不改变原始记录', async (t) => {
  const { db, sync, list } = setup(t);
  await sync(650, [win(0, 600)]);
  const today = dayData(db, '2026-12-19', 'UTC', false, 'pc');
  assert.equal(today.yesterday, 5);
  assert.deepEqual(today.events, [[0, 5, 'A']]);
  assert.deepEqual(dayData(db, '2026-12-18', 'UTC', false, 'pc').events, [[1435, 1440, 'A']]);
  const east = dayData(db, '2026-12-19', 'Asia/Kathmandu', true, 'pc');
  assert.deepEqual(east.events, [[340, 350, 'A', 'private title']]);
  assert.equal(east.yesterday, 0);
  assert.deepEqual(dayData(db, '2026-12-18', 'America/New_York', false, 'pc').events, [[1135, 1145, 'A']]);
  assert.deepEqual(weekData(db, ms(660), 'Asia/Kathmandu', 'pc').at(-1), { date: '2026-12-19', hours: 0.2 });
  assert.equal(list().length, 1);
});
test('按真实时长统计夏令时 23、25 小时及回拨后最后一小时', (t) => {
  const { db } = setup(t);
  const insert = db.prepare("INSERT INTO events(ts_start,ts_end,exe) VALUES(?,?,'A')");
  for (const [date, s, e, minutes, next] of [
    ['2026-03-08', '2026-03-08T05:00:00.000Z', '2026-03-09T04:00:00.000Z', 1380, '2026-03-09'],
    ['2026-11-01', '2026-11-01T04:00:00.000Z', '2026-11-02T05:00:00.000Z', 1500, '2026-11-02'],
  ]) {
    insert.run(s, e);
    assert.deepEqual(dayData(db, date, 'America/New_York').events, [[0, minutes, 'A']]);
    const tomorrow = dayData(db, next, 'America/New_York');
    assert.deepEqual(tomorrow.events, []);
    assert.equal(tomorrow.yesterday, minutes);
  }
});
test('拒绝将其他主机的空闲记录混入本机窗口', () => {
  const buckets = { 'aw-watcher-window_PC': { hostname: 'pc' }, 'aw-watcher-afk_other': { hostname: 'OTHER' } };
  assert.throws(() => localBuckets(buckets, 'PC'), /afk/);
  buckets['aw-watcher-afk_PC'] = { hostname: 'pc' };
  assert.deepEqual(localBuckets(buckets, 'PC'), ['aw-watcher-window_PC', 'aw-watcher-afk_PC']);
});
test('部分历史窗口缺失空闲状态时保留已扣除空闲的结果', async (t) => {
  const { db, sync, list } = setup(t);
  await sync(200, [win(0, 100)], [afk(40, 90)]);
  const result = await runSync({
    db,
    host: 'pc',
    now: ms(600),
    read: (s, e) =>
      readActivity(s, e, [bucket([win(0, 100), win(300, 400)]), bucket([afk(300, 380), active(380, 400)])]),
  });
  assert.equal(result.missing, 1);
  assert.deepEqual(
    list().map((row) => row.slice(1)),
    [
      [0, 40],
      [90, 100],
      [380, 400],
    ],
  );
});
test('首次同步为空时仍能读到稍后补回的较早记录', async (t) => {
  const { db, sync, list } = setup(t);
  await sync(13000, []);
  await runSync({
    db,
    host: 'pc',
    now: ms(13300),
    read: async (start) => {
      assert.ok(start < ms(0));
      return { windows: [win(0, 40)], states: [] };
    },
  });
  assert.equal(list().length, 1);
});
function fromBuckets(db, now, windows, states) {
  return runSync({
    db,
    host: 'pc',
    now: ms(now),
    read: (s, e) => readActivity(s, e, [bucket(windows), bucket(states)]),
  });
}

test('空闲心跳落后时不预支尾部时间，状态恢复后仅补齐已确认部分', async (t) => {
  const { db, list } = setup(t);
  const rows = [win(0, 90), win(91, 120)];
  const result = await fromBuckets(db, 130, rows, [active(0, 60)]);
  assert.equal(result.at, iso(60));
  assert.equal(result.pending, true);
  assert.equal(result.missing, 0);
  assert.deepEqual(
    list().map((r) => r.slice(1)),
    [[0, 60]],
  );
  const next = await fromBuckets(db, 150, rows, [active(0, 62), afk(62, 96), active(96, 130)]);
  assert.equal(next.at, iso(120));
  assert.equal(next.pending, false);
  assert.deepEqual(
    list().map((r) => r.slice(1)),
    [
      [0, 62],
      [96, 120],
    ],
  );
});

test('空闲采集停更不能把整个后续窗口记作使用，也不能覆盖此前已裁剪的同一窗口', async (t) => {
  const { db, list } = setup(t);
  await fromBuckets(db, 110, [win(0, 100)], [active(0, 10), afk(10, 90), active(90, 100)]);
  const before = list();
  const result = await fromBuckets(db, 7200, [win(0, 100), win(160, 3760)], [active(0, 10)]);
  assert.equal(result.missing, 2);
  assert.equal(result.stale, true);
  assert.deepEqual(list(), before);
});

test('跳过部分缺失状态的历史窗口，下轮越过常规回看起点补查，恢复后清除缺口', async (t) => {
  const { db, list } = setup(t);
  const rows = [win(0, 100), win(3500, 3600)];
  const partial = await fromBuckets(db, 3610, rows, [active(0, 20), active(80, 100), active(3500, 3600)]);
  assert.equal(partial.missing, 1);
  assert.deepEqual(
    list().map((r) => r.slice(1)),
    [[3500, 3600]],
  );
  const complete = await fromBuckets(db, 4000, rows, [
    active(0, 20),
    afk(20, 80),
    active(80, 100),
    active(3500, 3600),
  ]);
  assert.equal(complete.missing, 0);
  assert.deepEqual(
    list().map((r) => r.slice(1)),
    [
      [0, 20],
      [80, 100],
      [3500, 3600],
    ],
  );
  assert.equal(db.prepare("SELECT * FROM sync_state WHERE key='retry_from'").get(), undefined);
});

test('同一毫秒不同事件 ID 独立续写，重叠部分按 ID 稳定裁剪，短片段不会撤销长窗口', async (t) => {
  const { db, list } = setup(t);
  const rows = [win(0, 60, 'A'), win(0, 0.2, 'B'), win(0, 20, 'C')];
  await fromBuckets(db, 80, rows, [active(0, 80)]);
  assert.equal(list().length, 2);
  const again = await fromBuckets(db, 120, rows, [active(0, 120)]);
  assert.equal(again.updated + again.inserted + again.removed, 0);
  const day = dayData(db, '2026-12-18', 'UTC', false, 'pc');
  assert.deepEqual(day.events, [
    [1435, 1435 + 1 / 3, 'C'],
    [1435 + 1 / 3, 1436, 'A'],
  ]);
  assert.equal(day.overlapMs, 20000);
});

test('跨午夜的重叠窗口先按原始起点排序，日合计、昨日、周统计、标题一致', async (t) => {
  const { db, sync } = setup(t);
  const a = win(-1500, 3900, 'A'),
    b = win(-300, 2100, 'B');
  a.data.title = 'A title';
  b.data.title = 'B title';
  await sync(7200, [a, b]);
  const current = dayData(db, '2026-12-19', 'UTC', true, 'pc');
  assert.equal(current.yesterday, 30);
  assert.equal(current.overlapMs, 1800000);
  assert.deepEqual(current.events, [
    [0, 30, 'B', 'B title'],
    [30, 60, 'A', 'A title'],
  ]);
  assert.equal(dayData(db, '2026-12-20', 'UTC', false, 'pc').yesterday, 60);
  assert.equal(weekData(db, ms(7200), 'UTC', 'pc').at(-1).hours, 1);
});
