import assert from 'node:assert/strict';
import test from 'node:test';
import { dayBounds } from '../src/aw-importer/calendar.mjs';
import { preview } from '../test-support/design.mjs';

test('近七天以所选日收尾，自然月覆盖闰日，跨月翻页夹取有效日期', () => {
  const { limits, dates, month } = preview()('periodData');
  assert.deepEqual([...limits('2026-01-03', 'week')], ['2025-12-28', '2026-01-03']);
  assert.deepEqual([...limits('2024-02-17', 'month')], ['2024-02-01', '2024-02-29']);
  assert.equal(month('2024-01-31', 1), '2024-02-29');
  assert.equal(month('2025-03-31', -1), '2025-02-28');
  assert.equal(month('2025-12-19', 1), '2026-01-19');
  assert.equal(dates(limits('2026-12-19', 'month')).length, 31);
  assert.deepEqual([...dates(limits('2026-12-19', 'day'))], ['2026-12-19']);
});

test('工具栏可区分本年、历年和跨年的七天范围', () => {
  const { dateCaption, limits } = preview()('periodData');
  const caption = (date, period = 'week') => dateCaption(limits(date, period), period, '2026-12-19');
  assert.equal(caption('2026-12-19'), '12月13日 – 19日');
  assert.equal(caption('2026-12-03'), '11月27日 – 12月3日');
  assert.equal(caption('2025-12-03'), '2025/11/27 – 12/3');
  assert.equal(caption('2026-01-03'), '2025/12/28 – 2026/1/3');
  assert.equal(caption('2024-02-29', 'day'), '2024年2月29日　周四');
  assert.equal(caption('2024-02-29', 'month'), '2024年2月');
});

test('两天示例沿用总览原记录，各应用与两日合计一致', () => {
  const run = preview();
  const { example, model } = run('periodData');
  const first = example('2026-12-18');
  const second = example('2026-12-19');
  assert.equal(first, run('demoPrior'));
  assert.equal(second, run('demo'));
  const { minutes, apps, days } = model([first, second], 0, [0, 1440], second.date);
  assert.deepEqual(
    Array.from(days, (d) => d.minutes),
    [312, 276],
  );
  assert.equal(minutes, 588);
  assert.equal(apps.find((a) => a.key === 'msedge').m, 163);
  assert.equal(
    apps.reduce((sum, a) => sum + a.m, 0),
    minutes,
  );
});

test('示例月每天与实际总览 prepare 逐日对账，未来日期和空日不计入记录天数', () => {
  const run = preview();
  const { dates, limits, example, model } = run('periodData');
  const end = run('sampleDate');
  const snapshot = dates(limits(end, 'month')).map(example);
  const month = model(snapshot, 4, [630, 915], end);
  run(
    `$('#part').selectedIndex = 4; $('#start').valueAsNumber = 630 * 60000; $('#end').valueAsNumber = 915 * 60000`,
  );
  for (const day of month.days) {
    run(`data = periodData.example('${day.date}'); timeline = dayClock(data); prepare()`);
    assert.equal(day.minutes, run('minutes'), day.date);
    assert.deepEqual(structuredClone(day.apps), structuredClone(run('rank(events)')), day.date);
  }
  assert.equal(month.days.find((d) => d.date === '2026-12-09').status, '无记录');
  assert.equal(month.days.at(-1).status, '未来日期');
  assert.equal(month.count, month.days.filter((d) => d.minutes > 0).length);
  assert.equal(
    month.minutes,
    month.days.reduce((sum, d) => sum + d.minutes, 0),
  );
});

test('跨午夜两段按同一应用汇总，重叠去重、截止裁剪与估算均使用单日口径', () => {
  const run = preview();
  const { model } = run('periodData');
  const first = dayBounds('2024-02-29', 'Asia/Shanghai');
  const second = dayBounds('2024-03-01', 'Asia/Shanghai');
  const sync = { at: '2024-03-01T00:04:30+08:00' };
  const snapshot = [
    { ...first, sync, events: [[1438, 1440, 'Edge.exe']] },
    {
      ...second,
      sync,
      events: [
        [0, 2, 'edge.EXE'],
        [1, 1.5, 'wps.exe'],
        [2 + 1 / 60, 6, 'Edge.exe'],
      ],
      sampling: { estimates: [[2, 2 + 1 / 60, 'edge.exe']] },
    },
  ];
  const measured = model(snapshot, 0, [0, 1440], second.date);
  assert.equal(measured.minutes, 6.5 - 1 / 60);
  assert.equal(measured.estimated, 0);
  assert.equal(measured.days[1].note, '截至 00:04');
  run('estimateSwitch.checked = true');
  const included = model(snapshot, 0, [0, 1440], second.date);
  assert.equal(included.minutes, 6.5);
  assert.equal(included.estimated, 1 / 60);
  assert.deepEqual(structuredClone(included.apps), [
    { key: 'edge', m: 6 },
    { key: 'wps', m: 0.5 },
  ]);
  const partial = model(snapshot, 4, [3, 5], second.date).days[1];
  assert.equal(partial.minutes, 1.5);
  assert.equal(partial.original[partial.rows[0].index].s, 2 + 1 / 60);
});

test('按真实日长聚合，夏令时回拨的两个同名时刻之间保留一小时', () => {
  const { model } = preview()('periodData');
  const days = ['2024-03-10', '2024-11-03'].map((date) => {
    const day = dayBounds(date, 'America/New_York');
    return { ...day, events: [[0, day.dayMinutes, 'a.exe']] };
  });
  const full = model(days, 0, [0, 1440], days[1].date);
  assert.deepEqual(
    Array.from(full.days, (d) => d.minutes),
    [1380, 1500],
  );
  const repeat = model(days, 4, [90, 90], days[1].date);
  assert.equal(repeat.days[0].status, '时段无效');
  assert.equal(repeat.days[1].minutes, 60);
  assert.equal(repeat.count, 1);
});

test('未到、等待同步、读取失败、未知截止各自保留状态', () => {
  const { model } = preview()('periodData');
  const day = dayBounds('2026-12-19', 'Asia/Shanghai');
  const pending = { ...day, events: [], sync: { at: '2026-12-19T09:30:00+08:00' } };
  const now = Date.parse('2026-12-19T10:00:00+08:00');
  assert.equal(model([pending], 1, [0, 720], day.date, now).days[0].status, '等待同步');
  assert.equal(model([pending], 2, [720, 1080], day.date, now).days[0].status, '尚未到该时段');
  const failed = { date: '2026-12-18', failed: true };
  const unknown = { ...day, events: [[550, 570, 'a.exe']], sync: { at: null } };
  const snapshot = model([failed, unknown], 0, [0, 1440], day.date, now);
  assert.equal(snapshot.days[0].status, '读取失败');
  assert.equal(snapshot.days[1].note, '更新时间待确认');
  assert.equal(snapshot.minutes, 20);
});
