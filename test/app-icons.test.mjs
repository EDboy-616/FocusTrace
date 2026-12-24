import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import Database from 'better-sqlite3';
import { openDb } from '../src/aw-importer/sync.mjs';
import { dayBounds } from '../src/aw-importer/calendar.mjs';
import { createIconLookup, extract, helper } from '../src/app-icons/index.mjs';

const bounds = dayBounds('2026-12-19', 'Asia/Shanghai');
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aR8AAAAASUVORK5CYII=';
function setup(t) {
  const db = openDb(':memory:');
  t.after(() => db.close());
  const insert = db.prepare(
    "INSERT INTO events(ts_start,ts_end,exe,sync_source,host,window_title) VALUES(?,?,?,?,?,'sensitive title')",
  );
  return {
    db,
    add(exe, host = 'pc', source = 'aw', at = bounds.startMs) {
      insert.run(new Date(at).toISOString(), new Date(at + 1000).toISOString(), exe, source, host);
    },
  };
}

test('批量提取只接收去重后的本机文件名，中文、大小写、前日可用，路径、标题及其他设备数据不外传', async (t) => {
  const { db, add } = setup(t);
  add('C:\\个人\\路径\\MixedCase.exe');
  add('MIXEDCASE.EXE');
  add('程序.exe', 'pc', 'aw', bounds.prevStartMs);
  add('foo.exe', 'other');
  add('manual.exe', 'pc', 'manual');
  add('other.exe', 'pc', 'aw', bounds.endMs);
  for (const invalid of [
    'aw-watcher-window.exe',
    'ActivityWatch.exe',
    'unknown',
    'NUL.exe',
    'foo:bar.exe',
    '\x00.exe',
    'x.dll',
    '<tag>.exe',
  ])
    add(invalid);
  let calls = 0;
  const lookup = createIconLookup(async (keys) => {
    calls++;
    assert.deepEqual(keys.toSorted(), ['mixedcase.exe', '程序.exe']);
    return [
      { exe: 'mixedcase.exe', name: 'Codex', png },
      { exe: '程序.exe', name: 'C:\\private\\app', png },
      { exe: 'other.exe', name: 'extra', png },
    ];
  });
  const a = await Promise.all([lookup(db, bounds, 'pc'), lookup(db, bounds, 'pc')]);
  assert.equal(calls, 1);
  assert.deepEqual(a[0], a[1]);
  assert.deepEqual(a[0].map(({ exe, name }) => [exe, name]).sort(), [
    ['mixedcase.exe', 'Codex'],
    ['程序.exe', ''],
  ]);
});

test('首次失败短暂缓存，重读遇到异常图像保留上次有效结果', async (t) => {
  const { db, add } = setup(t);
  add('Example.exe');
  let now = 0,
    calls = 0;
  const lookup = createIconLookup(
    async ([exe]) => {
      calls++;
      if (calls === 1) throw Error('unavailable');
      return [{ exe, name: 'Example', png: calls === 2 ? png : '<svg>' }];
    },
    () => now,
  );
  assert.deepEqual(await lookup(db, bounds, 'pc'), []);
  now = 290000;
  assert.deepEqual(await lookup(db, bounds, 'pc'), []);
  assert.equal(calls, 1);
  now = 300000;
  assert.equal((await lookup(db, bounds, 'pc')).length, 1);
  now += 1000000;
  assert.equal((await lookup(db, bounds, 'pc')).length, 1);
  assert.equal(calls, 2);
  now += 3600000;
  assert.equal((await lookup(db, bounds, 'pc'))[0].png, png);
  assert.equal(calls, 3);
  assert.equal(lookup.revision, 1);
});

test('没有打开页面也会补齐历史图标，重新创建服务后可复用，其他主机同名应用隔离', async (t) => {
  const { db, add } = setup(t);
  add('C:\\隐私\\App.exe');
  add('App.exe', 'other');
  add('excluded.exe', 'pc', 'manual');
  add('legacy.exe', '', 'aw', bounds.prevStartMs - 86400000);
  const batches = [];
  const warm = createIconLookup(async (keys) => {
    batches.push(keys);
    return keys.map((exe) => ({ exe, name: 'App', background: 'dark', png }));
  });
  await warm.warm(db, 'pc');
  assert.deepEqual(batches, [['app.exe', 'legacy.exe']]);
  assert.equal(warm.revision, 1);
  const serialized = JSON.stringify(db.prepare('SELECT * FROM app_icons').all());
  assert.doesNotMatch(serialized, /隐私|sensitive title|excluded\.exe/);
  let calls = 0;
  const restarted = createIconLookup(async () => {
    calls++;
    return [];
  });
  const restored = new Database(db.serialize());
  t.after(() => restored.close());
  await restarted.warm(restored, 'pc');
  assert.deepEqual(await restarted(restored, bounds, 'pc'), [
    { exe: 'app.exe', name: 'App', background: 'dark', png },
  ]);
  assert.equal(calls, 0);
  assert.deepEqual(await restarted(restored, bounds, 'other'), []);
  assert.equal(calls, 1);
});

test('每轮补一批，超过 96 个的历史不会被截断，新增应用优先补抓', async (t) => {
  const { db, add } = setup(t);
  for (let i = 0; i < 196; i++) add('app' + i + '.exe', 'pc', 'aw', bounds.startMs + i * 1000);
  const batches = [];
  const lookup = createIconLookup(
    async (keys) => {
      batches.push(keys);
      return keys.map((exe) => ({ exe, png }));
    },
    () => bounds.endMs,
  );
  await lookup.warm(db, 'pc');
  assert.equal(batches[0][0], 'app195.exe');
  add('latest.exe', 'pc', 'aw', bounds.endMs - 3600000);
  await lookup.warm(db, 'pc');
  await lookup.warm(db, 'pc');
  assert.equal(batches[1][0], 'latest.exe');
  assert.deepEqual(
    batches.map((b) => b.length),
    [96, 96, 5],
  );
  assert.equal(new Set(batches.flat()).size, 197);
  assert.equal((await lookup(db, bounds, 'pc')).length, 197);
  assert.equal(batches.length, 3);
});

test('失败逐轮退避，使用过的缺图应用提前重试，成功图可更新且内容未变时版本不动', async (t) => {
  const { db, add } = setup(t);
  const minute = 60000;
  let now = bounds.startMs;
  add('active.exe');
  add('missing.exe');
  const calls = [];
  const lookup = createIconLookup(
    async (keys) => {
      calls.push(keys);
      return calls.length < 3
        ? []
        : keys.map((exe) => ({ exe, name: calls.length === 3 ? 'Version 1' : 'Version 2', png }));
    },
    () => now,
  );
  await lookup.warm(db, 'pc');
  now += 5 * minute;
  await lookup.warm(db, 'pc');
  now += 5 * minute;
  await lookup.warm(db, 'pc');
  assert.equal(calls.length, 2);
  add('active.exe', 'pc', 'aw', now - 1000);
  await lookup.warm(db, 'pc');
  assert.deepEqual(calls[2], ['active.exe']);
  assert.equal(lookup.revision, 1);
  assert.equal((await lookup(db, bounds, 'pc'))[0].name, 'Version 1');
  now += 60 * minute;
  add('active.exe', 'pc', 'aw', now - 1000);
  await lookup.warm(db, 'pc');
  assert.deepEqual(calls[3], ['active.exe', 'missing.exe']);
  assert.equal((await lookup(db, bounds, 'pc'))[0].name, 'Version 2');
  assert.equal(lookup.revision, 2);
  now += 24 * 60 * minute;
  await lookup.warm(db, 'pc');
  assert.equal(calls.length, 5);
  assert.equal(lookup.revision, 2);
});

test('后台任务不会阻塞页面读缓存，并发补抓只启一个助手，超时后继续沿用已有图', async (t) => {
  const { db, add } = setup(t);
  add('foo.exe');
  let now = bounds.endMs;
  let calls = 0;
  const pending = Promise.withResolvers();
  const lookup = createIconLookup(
    async ([exe]) => {
      calls++;
      if (calls > 1) return pending.promise;
      return [{ exe, png }];
    },
    () => now,
  );
  await lookup.warm(db, 'pc');
  now += 86400000;
  const tasks = [lookup.warm(db, 'pc'), lookup.warm(db, 'pc')];
  assert.equal(calls, 2);
  const cached = await lookup(db, bounds, 'pc');
  assert.equal(cached[0].png, png);
  pending.reject(Error('timeout'));
  await Promise.all(tasks);
  assert.deepEqual(await lookup(db, bounds, 'pc'), cached);
  assert.equal(calls, 2);
  assert.equal(lookup.revision, 1);
});

test('大量未命中会错峰重试，系统时钟回调不会长时间冻结补抓', async (t) => {
  const { db, add } = setup(t);
  const batches = [];
  let now = bounds.endMs;
  for (let i = 0; i < 24; i++) add('not-found-' + i + '.exe');
  const lookup = createIconLookup(
    async (keys) => {
      batches.push(keys);
      return [];
    },
    () => now,
  );
  await lookup.warm(db, 'pc');
  now += 5 * 60000;
  await lookup.warm(db, 'pc');
  now += 10 * 60000;
  await lookup.warm(db, 'pc');
  now += 20 * 60000;
  await lookup.warm(db, 'pc');
  assert.ok(batches[3].length > 0 && batches[3].length < 24);
  now = bounds.startMs;
  await lookup.warm(db, 'pc');
  assert.equal(batches[4].length, 24);
});

test('缓存不可用时后台任务和页面可降级，事件数据不受影响', async (t) => {
  const { db, add } = setup(t);
  add('foo.exe');
  db.pragma('query_only = ON');
  const lookup = createIconLookup(async () => []);
  await lookup.warm(db, 'pc');
  assert.deepEqual(await lookup(db, bounds, 'pc'), []);
  assert.equal(db.prepare('SELECT COUNT(*) FROM events').pluck().get(), 1);
});

test(
  'Windows 助手从本机 Explorer 读取图标，找不到的应用不借用其图标',
  { skip: process.platform !== 'win32' || !existsSync(helper) },
  async (t) => {
    const live = await extract(['explorer.exe']);
    assert.equal(live.length, 1);
    const { db, add } = setup(t);
    add('EXPLORER.exe');
    add('timetrace-不存在的应用-例子.exe');
    const entries = await createIconLookup()(db, bounds, 'pc');
    assert.deepEqual(
      entries.map((e) => e.exe),
      ['explorer.exe'],
    );
    const data = Buffer.from(entries[0].png, 'base64');
    assert.deepEqual(entries[0], live[0], '直接命中和混合批次的图标、名称与背景应一致');
    assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(data.readUInt32BE(16), 64);
    assert.equal(data.readUInt32BE(20), 64);
  },
);
