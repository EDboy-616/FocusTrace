import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb, runSync } from '../src/aw-importer/sync.mjs';
import { hostName } from '../src/aw-importer/source.mjs';
import { dayData } from '../src/aw-importer/day.mjs';
import { rangeData, searchTitles } from '../src/aw-importer/range.mjs';

const params = { from: '2024-02-29', to: '2024-03-01', tz: 'Asia/Shanghai' };
const iso = (ms) => new Date(ms).toISOString();

function fixture(t) {
  const db = openDb(':memory:');
  t.after(() => db.close());
  const put = db.prepare('INSERT INTO events(ts_start, ts_end, exe, window_title, host) VALUES(?,?,?,?,?)');
  const add = (s, e, app, title, host = hostName) => put.run(iso(s), iso(e), app, title, host);
  return { db, add };
}

test('范围含首尾，最多 31 个自然日，区分无记录与因时区跳日读取失败', (t) => {
  const { db } = fixture(t);
  const { days, failed } = rangeData(db, { ...params, from: '2024-01-31' });
  assert.equal(days.length, 31);
  assert.equal(days[0].date, '2024-01-31');
  assert.equal(days.at(-1).date, params.to);
  assert.ok(days.every((day) => !day.events.length && day.sampling === null));
  assert.deepEqual(failed, []);
  const apia = { from: '2011-12-29', to: '2011-12-31', tz: 'Pacific/Apia' };
  const result = rangeData(db, apia);
  assert.deepEqual(result.days.map((day) => day.date), [apia.from, apia.to]);
  assert.deepEqual(result.failed, ['2011-12-30']);
  assert.deepEqual(searchTitles(db, { ...apia, query: 'A' }), { days: [], failed: result.failed });
});

test('拒绝缺失、逆序、超过 31 日、非自然日和错误时区的请求', (t) => {
  const { db } = fixture(t);
  for (const input of [
    {},
    { from: params.from },
    { ...params, from: '2024-03-02' },
    { ...params, from: '2024-01-30' },
    { ...params, to: '2024-03-01T00:00:00' },
    { ...params, from: '2024-02-30' },
    { ...params, tz: 'Invalid/Zone' },
  ]) {
    assert.throws(() => rangeData(db, input), RangeError);
    assert.throws(() => searchTitles(db, { ...input, query: 'A' }), RangeError);
  }
});

test('范围和单日逐毫秒一致，跨午夜遮挡恢复、采样估算独立，默认不读标题', (t) => {
  const { db, add } = fixture(t);
  const midnight = Date.parse('2024-02-29T16:00Z');
  add(midnight - 120001, midnight + 180001, 'A.exe', '私密标题');
  add(midnight - 60000, midnight + 60000, 'B.exe', 'B');
  add(midnight + 181001, midnight + 240000, 'A.exe', 'A');
  const sample = db.prepare('INSERT INTO sampling(host,s,e,exe) VALUES(?,?,?,?)');
  sample.run(hostName, midnight - 120001, midnight + 240000, '');
  sample.run(hostName, midnight + 180001, midnight + 181001, 'A.exe');
  const days = rangeData(db, { ...params, titles: '1' }).days;
  assert.deepEqual(days, [params.from, params.to].map((date) => dayData(db, date, params.tz)));
  assert.equal(JSON.stringify(days).includes('私密标题'), false);
  const measured = days.map(({ events }) =>
    events.reduce((n, [s, e]) => n + Math.round(e * 60000) - Math.round(s * 60000), 0),
  );
  assert.deepEqual(measured, [120001, 239000]);
  assert.deepEqual(days.map((day) => day.overlapMs), [60000, 60000]);
  assert.deepEqual(days[1].sampling.estimates, [[180001 / 60000, 181001 / 60000, 'A.exe']]);
});

test('标题只返回本机实测命中行，先去重后匹配，跨日与时段筛选保留单日原边界', (t) => {
  const { db, add } = fixture(t);
  const midnight = Date.parse('2024-02-29T16:00Z');
  const title = 'TimeTrace — 文档';
  add(midnight - 120000, midnight + 180000, 'A.exe', title);
  add(midnight - 60000, midnight + 60000, 'B.exe', '无关内容');
  add(midnight + 180000, midnight + 240000, 'TimeTrace.exe', null);
  add(midnight + 240000, midnight + 300000, 'C.exe', 'TimeTrace 其他设备', hostName + '-other');
  const search = (query, part) => searchTitles(db, { ...params, query, part });
  const before = { date: params.from, events: [[1438, 1439, 'A.exe', title]] };
  const after = { date: params.to, events: [[1, 3, 'A.exe', title]] };
  assert.deepEqual(search('  TIMETRACE  '), { days: [before, after], failed: [] });
  assert.deepEqual(search('文档', [1, 2]).days, [after]);
  assert.deepEqual(search('文档', [1438, 1440]).days, [before]);
  assert.deepEqual(search('文档', [0, 1]).days, []);
  assert.deepEqual(search('%').days, []);
});

test('整月读取只查一次采样，实测为空也保留跨日估算和昨日提示，标题检索不查采样', (t) => {
  const { db } = fixture(t);
  const midnight = Date.parse('2024-03-01T00:00Z');
  const add = db.prepare('INSERT INTO sampling(host,s,e,exe) VALUES(?,?,?,?)');
  add.run(hostName, midnight - 60000, midnight + 60000, '');
  add.run(hostName, midnight - 500, midnight + 500, 'A.exe');
  const prepare = t.mock.method(db, 'prepare');
  const month = { from: '2024-03-01', to: '2024-03-31', tz: 'UTC' };
  const { days } = rangeData(db, month);
  assert.deepEqual(days[0].sampling.estimates, [[0, 500 / 60000, 'A.exe']]);
  assert.deepEqual(days.slice(0, 3).map(day => day.yesterdayHasEstimates), [true, true, false]);
  assert.equal(days[1].sampling, null);
  searchTitles(db, { ...month, query: 'A' });
  assert.equal(prepare.mock.calls.filter(call => /FROM sampling/i.test(call.arguments[0])).length, 1);
});

test('按应用检索只返回所选程序的匹配标题，保留路径和被其他程序遮挡的间隔', (t) => {
  const { db, add } = fixture(t);
  const s = Date.parse('2024-02-29T16:00Z');
  const exe = 'C:\\Tools\\Note.EXE';
  add(s, s + 180000, exe, '文档 1');
  add(s + 60000, s + 120000, 'NoteHelper.exe', '文档 2');
  add(s + 180000, s + 240000, 'D:/Apps/nOtE.exe', '文档 3');
  const search = (app, part) => searchTitles(db, { ...params, query: '文档', app, part }).days;
  assert.deepEqual(search('note'), [
    {
      date: params.to,
      events: [[0, 1, exe, '文档 1'], [2, 3, exe, '文档 1'], [3, 4, 'D:/Apps/nOtE.exe', '文档 3']],
    },
  ]);
  assert.deepEqual(search('note', [1, 2]), []);
  assert.deepEqual(search('not'), []);
  assert.deepEqual(search(''), search(undefined));
  assert.equal(search('')[0].events.length, 4);
  for (const invalid of [null, false, 0, []]) assert.throws(() => search(invalid), RangeError);
});

test('标题查询拒绝空关键词或无效时段', (t) => {
  const { db } = fixture(t);
  for (const query of ['', '  ', null, false, 1, [], undefined])
    assert.throws(() => searchTitles(db, { ...params, query }), RangeError);
  for (const part of [null, 'all', [], [0], [-1, 10], [10, 10], [10, 1], [0, 0.5], [0, 1441]])
    assert.throws(() => searchTitles(db, { ...params, query: 'A', part }), RangeError);
});

test('只匹配已经保存的标题，截断后的关键词和估算片段不产生命中', async (t) => {
  const { db } = fixture(t);
  const s = Date.parse('2024-02-29T03:00Z');
  const e = s + 60000;
  const prefix = '文档'.repeat(90);
  await runSync({
    db,
    now: e,
    read: async () => ({
      windows: [{ s, e, id: 1, data: { app: 'A.exe', title: prefix + '末尾' } }],
      states: [{ s, e, data: { status: 'not-afk' } }],
      through: e,
    }),
  });
  const sample = db.prepare('INSERT INTO sampling(host,s,e,exe) VALUES(?,?,?,?)');
  sample.run(hostName, s, e + 2000, '');
  sample.run(hostName, e, e + 1000, 'A.exe');
  assert.deepEqual(searchTitles(db, { ...params, query: '末尾' }).days, []);
  assert.deepEqual(searchTitles(db, { ...params, query: '文档' }).days, [
    { date: params.from, events: [[660, 661, 'A.exe', prefix]] },
  ]);
});

test('跨回拨日与查询首尾的长窗口，逐天结果和独立单日请求一致', (t) => {
  const { db, add } = fixture(t);
  const input = { from: '2024-11-02', to: '2024-11-05', tz: 'America/New_York' };
  add(Date.parse('2024-11-01T03:00Z'), Date.parse('2024-11-06T06:00Z'), 'A', 'A title');
  add(Date.parse('2024-11-02T02:00Z'), Date.parse('2024-11-02T04:01Z'), 'B', 'B title');
  add(Date.parse('2024-11-03T03:59Z'), Date.parse('2024-11-04T05:01Z'), 'C', 'C title');
  add(Date.parse('2024-11-03T05:59Z'), Date.parse('2024-11-03T06:01Z'), 'D', 'D title');
  const { days } = rangeData(db, input);
  assert.equal(days.length, 4);
  assert.deepEqual(days, days.map(({ date }) => dayData(db, date, input.tz)));
  assert.deepEqual(
    searchTitles(db, { ...input, query: 'title' }).days,
    days.map(({ date }) => ({ date, events: dayData(db, date, input.tz, true).events })),
  );
});

test('纽约春季跳过的钟点不匹配，秋季重复时段包住两次本地 01:30', (t) => {
  const { db, add } = fixture(t);
  const search = (date, part) => {
    const input = { from: date, to: date, tz: 'America/New_York' };
    const { days } = searchTitles(db, { ...input, query: '记录', part });
    return [rangeData(db, input).days[0].dayMinutes, days[0]?.events ?? []];
  };
  const spring = Date.parse('2024-03-10T07:00Z');
  add(spring - 60000, spring + 60000, 'A', '记录');
  assert.deepEqual(search('2024-03-10', [120, 180]), [1380, []]);
  assert.deepEqual(search('2024-03-10', [150, 181]), [1380, [[119, 121, 'A', '记录']]]);
  for (const hour of ['05', '06']) {
    const start = Date.parse('2024-11-03T' + hour + ':30Z');
    add(start, start + 60000, 'A', '记录');
  }
  assert.deepEqual(search('2024-11-03', [90, 91]), [
    1500,
    [[90, 91, 'A', '记录'], [150, 151, 'A', '记录']],
  ]);
});
