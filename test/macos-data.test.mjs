import assert from 'node:assert/strict';
import test from 'node:test';
import { localDate } from '../src/aw-importer/calendar.mjs';
import { dayData } from '../src/aw-importer/day.mjs';
import { hostName, localBuckets, syncInterval } from '../src/aw-importer/source.mjs';
import { openDb, runSync } from '../src/aw-importer/sync.mjs';
import { createDataService } from '../src/data-service.mjs';
import { querySummary } from '../desktop/workers/summary-cache.cjs';
import { summarize } from '../shared/contracts/summary.cjs';
import { preview } from '../test-support/design.mjs';
import { active, activitySource, event, iso } from '../test-support/activity-source.mjs';

const minute = 60_000;
const tz = 'Asia/Shanghai';
const at = m => Date.parse('2026-12-18T23:58:00+08:00') + m * minute;
const first = '2026-12-18', second = '2026-12-19';
const week = { from: '2026-12-13', to: second, tz };

function memory(t) {
  const db = openDb(':memory:');
  t.after(() => db.close());
  return db;
}

function unchanged({ inserted, updated, removed }) {
  assert.deepEqual([inserted, updated, removed], [0, 0, 0]);
}

// 按桌面速览的查询路径读取同一库，不用机器的当前日期或时区。
const quick = (service, now, zone = tz) => querySummary(service, localDate, summarize, zone, false, now);

function overview(service, day) {
  const prior = service.day({ date: localDate(day.startMs - 1, day.timeZone), tz: day.timeZone });
  const prepareDay = preview()(`(current, prior) => {
    sample = false;
    currentDate = current.date;
    data = current;
    previousDay = prior;
    timeline = dayClock(current);
    prepare();
    return { total: minutes * 60000, top: apps.slice(0, 5).map(a => ({
      key: a.key, name: name(a.key), ms: a.m * 60000,
    })) };
  }`);
  return structuredClone(prepareDay(day, prior));
}

function period(service, params) {
  const { days, failed, sync } = service.range(params);
  assert.deepEqual(failed, []);
  const run = preview();
  const model = run('periodData').model(days.map(day => ({ ...day, sync })), 0, [0, 1440], params.to, Date.parse(sync.at));
  return { model, name: run('name') };
}

test('M1.1：Safari 跨午夜四分钟，空闲两分钟，两天各一分钟，重放零变更', async t => {
  const db = memory(t);
  const host = 'fixture';
  const windows = [{ id: 1, s: at(0), e: at(4), data: { app: 'Safari' } }];
  const states = [
    { s: at(0), e: at(1), data: { status: 'not-afk' } },
    { s: at(1), e: at(3), data: { status: 'afk' } },
    { s: at(3), e: at(4), data: { status: 'not-afk' } },
  ];
  const read = async () => ({ windows, samples: windows, states, through: at(4) });
  const args = { db, host, read, now: at(4) };
  assert.equal((await runSync(args)).inserted, 2);
  unchanged(await runSync(args));
  assert.deepEqual(dayData(db, first, tz, false, host).events, [[1438, 1439, 'Safari']]);
  assert.deepEqual(dayData(db, second, tz, false, host).events, [[1, 2, 'Safari']]);
});

test('原始 JSON → 同步 → 日视图、近七天、标题搜索和速览，跨日用时按毫秒一致', async t => {
  const db = memory(t);
  const source = await activitySource(t);
  source.windows = [event(1, at(0), at(4), { app: 'Safari', title: '合成行程' })];
  source.states = [active(at(0), at(1)), event(2, at(1), at(3), { status: 'afk' }), active(at(3), at(4), 3)];
  const args = { db, read: source.read, now: at(4) };
  assert.equal((await runSync(args)).inserted, 2);
  unchanged(await runSync(args));
  assert.deepEqual(source.health, { window: at(4), afk: at(4) });

  const service = createDataService(db, { read: source.read });
  const { model } = period(service, week);
  assert.deepEqual(Array.from(model.days, d => d.minutes * minute), [0, 0, 0, 0, 0, minute, minute]);
  assert.equal(model.minutes * minute, 120000);
  assert.equal(model.count, 2);
  const results = service.titles({ ...week, query: '行程', app: 'safari' });
  assert.deepEqual(results.failed, []);
  assert.deepEqual(results.days.map(d => d.date), [first, second]);
  for (const [i, start] of [1438, 1].entries()) {
    const { date, events } = results.days[i];
    assert.deepEqual(events, [[start, start + 1, 'Safari', '合成行程']]);
    const day = service.day({ date, tz });
    assert.deepEqual(day.events, [[start, start + 1, 'Safari']]);
    const snapshot = quick(service, i ? at(4) : at(1));
    assert.equal(snapshot.date, date);
    assert.equal(snapshot.through, iso(at(4)));
    assert.equal(snapshot.total, minute);
    assert.equal(snapshot.hourly[i ? 0 : 23], minute);
    assert.deepEqual(snapshot.top, [{ key: 'safari', name: 'Safari', ms: minute }]);
    assert.deepEqual(overview(service, day), { total: snapshot.total, top: snapshot.top });
    assert.doesNotMatch(JSON.stringify(snapshot), /合成行程/);
  }
});

test('中文、空格、无标题、同名与 Windows 旧名：保留原始标识，搜索键和速览与页面一致', async t => {
  const db = memory(t);
  const source = await activitySource(t);
  const apps = ['中文 编辑器', 'Safari', 'Safari', 'TimeTrace.exe', '时迹', 'FocusTrace', 'HourInk.exe', 'msedge.exe'];
  source.windows = apps.map((app, i) => event(i + 1, at(2 + i), at(3 + i),
    i === 1 ? { app } : { app, title: '样例 ' + i }));
  const now = at(2 + apps.length);
  source.states = [active(at(2), now)];
  await runSync({ db, read: source.read, now });
  const service = createDataService(db, { read: source.read });
  const day = service.day({ date: second, tz }, true);
  assert.deepEqual(day.events.map(row => row[2]), apps);
  assert.equal(day.events[1][3], '');
  const { model, name } = period(service, week);
  const summary = quick(service, now);
  assert.equal(summary.total, apps.length * minute);
  assert.deepEqual(summary.top, [
    { key: 'hourink', name: 'HourInk', ms: 240000 },
    { key: 'safari', name: 'Safari', ms: 120000 },
    { key: '中文 编辑器', name: '中文 编辑器', ms: 60000 },
    { key: 'msedge', name: 'Microsoft Edge', ms: 60000 },
  ]);
  assert.deepEqual(Array.from(model.apps, ({ key, m }) => ({ key, name: name(key), ms: m * minute })), summary.top);
  assert.deepEqual(overview(service, day), { total: summary.total, top: summary.top });
  const matches = app => service.titles({ ...week, query: '样例', app }).days.flatMap(d => d.events.map(row => row[2]));
  for (const key of ['时迹', 'timetrace', 'FocusTrace.exe', 'HourInk.exe']) assert.deepEqual(matches(key), apps.slice(3, 7));
  assert.deepEqual(matches('safari'), ['Safari']);
  assert.deepEqual(matches('中文 编辑器'), ['中文 编辑器']);
  assert.deepEqual(matches('msedge'), ['msedge.exe']);
  assert.doesNotMatch(JSON.stringify(summary), /样例/);
});

test('Mac 应用名不猜测短缺口，Windows 可执行文件仍沿用原有估算规则', async t => {
  const db = memory(t);
  const source = await activitySource(t);
  source.windows = ['Safari', 'msedge.exe'].flatMap((app, i) => [
    event(2 * i, at(2 + i), at(2 + i) + 10000, { app }),
    event(2 * i + 1, at(2 + i) + 11000, at(3 + i), { app }),
  ]);
  source.states = [active(at(2), at(4))];
  await runSync({ db, read: source.read, now: at(4) });
  const day = dayData(db, second, tz);
  assert.deepEqual(day.sampling.estimates.map(row => row[2]), ['msedge.exe']);
  assert.equal(quick(createDataService(db, { read: source.read }), at(4)).total, 118000);
});

test('主机改名或 .local 后缀不同不自动归并，精确桶优先，远端和歧义候选拒绝', () => {
  const host = 'studio.local';
  const local = { hostname: 'Studio.LOCAL' };
  const buckets = {
    'aw-watcher-window_studio': { hostname: 'studio' },
    'aw-watcher-window_old': { hostname: 'old' },
    'aw-watcher-afk_studio.local': local,
  };
  const select = () => localBuckets(buckets, host);
  assert.throws(select, /window/);
  buckets['aw-watcher-window_studio.local'] = { hostname: 'remote' };
  assert.throws(select, /window/);
  buckets['aw-watcher-window_a'] = local;
  assert.deepEqual(select(), ['aw-watcher-window_a', 'aw-watcher-afk_studio.local']);
  buckets['aw-watcher-window_b'] = local;
  assert.throws(select, /window/);
  assert.deepEqual(localBuckets(buckets, host, true), [null, 'aw-watcher-afk_studio.local']);
  buckets['aw-watcher-window_studio.local'] = local;
  assert.deepEqual(select(), ['aw-watcher-window_studio.local', 'aw-watcher-afk_studio.local']);
});

test('身份核验不读事件，服务在线仍可有缺桶、空桶、异常时间或陈旧记录', async t => {
  const source = await activitySource(t);
  assert.deepEqual(await source.inspect(false), { state: 'online', version: '0.14.5' });
  assert.deepEqual(source.requests.map(row => row.pathname), ['/api/0/info']);
  const id = 'aw-watcher-afk_fixture';
  const owner = source.buckets[id];
  delete source.buckets[id];
  const partial = await source.inspect(true);
  assert.equal(partial.state, 'online');
  assert.equal(partial.window, 'empty');
  assert.equal(partial.afk, 'missing');
  source.buckets[id] = owner;
  source.windows = [{ timestamp: 'bad-date', duration: 1 }];
  source.states = [active(at(0), at(1))];
  assert.equal((await source.inspect(true)).window, 'invalid');
  source.windows = [event(1, at(0), at(1), { app: 'Safari' })];
  const details = await source.inspect(true);
  assert.equal(details.window, at(1));
  assert.equal(details.afk, at(1));
  const db = memory(t);
  const result = await runSync({ db, read: source.read, now: at(1) + syncInterval + 1 });
  assert.equal(result.stale, true);
  assert.equal(result.at, iso(at(1)));
});

test('空闲心跳延迟时各视图只计入共同确认的时间，追平后只补一次', async t => {
  const db = memory(t);
  const source = await activitySource(t);
  source.windows = [event(1, at(2), at(5), { app: 'Safari', title: '测试页' })];
  const args = { db, read: source.read, now: at(5) };
  for (const minutes of [1, 3]) {
    const cutoff = at(2 + minutes);
    source.states = [active(at(2), cutoff)];
    const result = await runSync(args);
    assert.equal(result.pending, minutes === 1);
    assert.equal(result.at, iso(cutoff));
    const service = createDataService(db, { read: source.read });
    const day = service.day({ date: second, tz });
    const snapshot = quick(service, at(5));
    assert.equal(snapshot.through, iso(cutoff));
    assert.equal(snapshot.total, minutes * minute);
    assert.equal(overview(service, day).total, snapshot.total);
    assert.equal(period(service, week).model.minutes * minute, snapshot.total);
    const hits = service.titles({ ...week, query: '测试页' });
    assert.deepEqual(hits.days, [{ date: second, events: [[0, minutes, 'Safari', '测试页']] }]);
    unchanged(await runSync(args));
  }
});

test('七天后空闲响应半途截断，旧快照和断点保留，恢复后补回早于 48 小时的记录', async t => {
  const db = memory(t);
  const source = await activitySource(t);
  let now = at(3);
  t.mock.method(Date, 'now', () => now);
  const service = createDataService(db, { read: source.read });
  const sync = () => service.sync({ warmIcons: false });
  const progress = () => db.prepare('SELECT key,value FROM sync_state ORDER BY key').all();
  source.windows = [event(1, at(2), now, { app: 'Safari' })];
  source.states = [active(at(2), now)];
  const firstSync = await sync();
  assert.equal(firstSync.ok, true);
  const before = progress();
  const day = service.day({ date: second, tz });

  now += 7 * 24 * 60 * minute;
  source.windows.push(event(2, at(4), at(6), { app: '备忘录' }),
    event(3, now - minute, now, { app: 'Safari' }));
  source.states = [active(at(2), now)];
  source.truncate = true;
  const failed = await sync();
  assert.equal(failed.ok, false);
  assert.equal(failed.failure, 'read');
  assert.equal(failed.at, firstSync.at);
  assert.equal(failed.successAt, firstSync.successAt);
  assert.deepEqual(progress(), before);
  assert.deepEqual(service.day({ date: second, tz }).events, day.events);
  assert.equal(quick(service, at(3)).offline, true);

  source.truncate = false;
  const recovered = await sync();
  assert.equal(recovered.ok, true);
  assert.equal(recovered.at, iso(now));
  assert.deepEqual(service.day({ date: second, tz }).events, [[0, 1, 'Safari'], [2, 4, '备忘录']]);
  assert.equal(quick(service, now).total, minute);
  assert.equal((await sync()).changed, false);
  assert.equal(db.prepare('SELECT COUNT(*) FROM events').pluck().get(), 3);
});

test('同一批漏记有稳定的缺口标识，新缺口改变标识，重查可以越过半小时并在补齐后停止', async t => {
  const db = memory(t);
  const source = await activitySource(t);
  const sync = () => runSync({ db, read: source.read, now: at(65) });
  const retry = () => db.prepare("SELECT value FROM sync_state WHERE key='retry_from'").pluck().get();
  source.windows = [event(1, at(2), at(3), { app: 'Safari' }),
    event(2, at(4), at(5), { app: '备忘录' }), event(3, at(64), at(65), { app: 'Safari' })];
  source.states = [active(at(4), at(65))];
  assert.equal((await sync()).missing, 1);
  const firstGap = source.health.gapId;
  assert.ok(firstGap);
  assert.equal(retry(), iso(at(2)));
  assert.deepEqual(dayData(db, second, tz).events, [[2, 3, '备忘录'], [62, 63, 'Safari']]);

  source.requests.length = 0;
  unchanged(await sync());
  assert.equal(source.health.gapId, firstGap);
  const request = source.requests.find(r => r.pathname.endsWith('window_fixture/events'));
  assert.ok(Date.parse(request.start) < at(2));

  source.states = [active(at(64), at(65))];
  assert.equal((await sync()).missing, 2);
  assert.ok(source.health.gapId);
  assert.notEqual(source.health.gapId, firstGap);
  assert.equal(retry(), iso(at(2)));
  source.states = [active(at(2), at(65))];
  const completed = await sync();
  assert.equal(completed.missing, 0);
  assert.equal(completed.inserted, 1);
  assert.equal(source.health.gapId, undefined);
  assert.equal(retry(), undefined);
  assert.deepEqual(dayData(db, second, tz).events, [[0, 1, 'Safari'], [2, 3, '备忘录'], [62, 63, 'Safari']]);
  unchanged(await sync());
});

test('速览只取两日，保留跨入昨日的窗口、跨午夜重叠和估算', t => {
  const db = memory(t);
  const midnight = at(2), yesterday = midnight - 1440 * minute;
  const put = db.prepare('INSERT INTO events(ts_start,ts_end,exe) VALUES(?,?,?)');
  put.run(iso(yesterday - minute), iso(yesterday + minute), 'one.exe');
  put.run(iso(midnight - minute), iso(midnight + minute), 'two.exe');
  put.run(iso(midnight - 1000), iso(midnight + 1000), 'three.exe');
  const sample = db.prepare('INSERT INTO sampling(host,s,e,exe) VALUES(?,?,?,?)');
  sample.run(hostName, yesterday - minute, at(10), '');
  sample.run(hostName, yesterday + minute, yesterday + minute + 500, 'one.exe');
  sample.run(hostName, at(3), at(3) + 800, 'two.exe');
  db.prepare("INSERT INTO sync_state VALUES('confirmed_until',?)").run(iso(at(8)));
  const service = createDataService(db);
  const prior = service.day({ date:first, tz }), current = service.day({ date:second, tz });
  for (const estimates of [false, true]) {
    const result = querySummary(service, localDate, summarize, tz, estimates, at(9));
    assert.deepEqual(result, summarize(current, prior, estimates));
    assert.equal(result.total, minute + (estimates ? 800 : 0));
    assert.equal(result.delta, estimates ? 300 : 0);
  }
});

test('速览共用一组只读查询，在跳过整个自然日时与两次单日读取一致', t => {
  const db = memory(t), zone = 'Pacific/Apia', now = Date.parse('2011-12-31T12:00:00+14:00');
  const date = localDate(now,zone);
  db.prepare("INSERT INTO events(ts_start,ts_end,exe,host,sync_source) VALUES(?,?,?,'','aw')")
    .run('2011-12-30T09:58:00Z','2011-12-30T10:02:00Z','editor.exe');
  const service = createDataService(db);
  const current = service.day({date,tz:zone});
  const prior = service.day({date:localDate(current.startMs-1,zone),tz:zone});
  assert.equal(prior.date,'2011-12-29');
  assert.equal(current.events.length,1);
  const query = t.mock.method(db,'prepare');
  for (const estimates of [false,true]) {
    query.mock.resetCalls();
    assert.deepEqual(querySummary(service,localDate,summarize,zone,estimates,now),summarize(current,prior,estimates));
    assert.equal(query.mock.calls.filter(c=>/SELECT/i.test(c.arguments[0])).length,3);
  }
});

for (const [date, midnight, hours] of [
  ['2026-03-08', '2026-03-08T00:00:00-08:00', 23],
  ['2026-11-01', '2026-11-01T00:00:00-07:00', 25],
]) {
  test('洛杉矶 ' + hours + ' 小时日：日视图、区间与速览按实际时长计数', async t => {
    const db = memory(t);
    const source = await activitySource(t);
    const zone = 'America/Los_Angeles';
    const start = Date.parse(midnight), end = start + hours * 3600000;
    source.windows = [event(1, start, end, { app: 'Safari' })];
    source.states = [active(start, end)];
    await runSync({ db, read: source.read, now: end });
    const service = createDataService(db, { read: source.read });
    const day = service.day({ date, tz: zone });
    assert.deepEqual(day.events, [[0, hours * 60, 'Safari']]);
    const { model } = period(service, { from: date, to: date, tz: zone });
    assert.equal(model.minutes * minute, end - start);
    const snapshot = quick(service, end - 1, zone);
    assert.equal(snapshot.total, end - start);
    assert.equal(overview(service, day).total, end - start);
    assert.equal(snapshot.hourly[hours === 23 ? 2 : 1], hours === 23 ? 0 : 7200000);
    assert.equal(snapshot.hourly.reduce((a, b) => a + b, 0), end - start);
  });
}
