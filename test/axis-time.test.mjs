import assert from 'node:assert/strict';
import test from 'node:test';
import { preview } from '../test-support/design.mjs';

test('潮汐、星轨和日轮共用分格，跨格、空档、零点和非整分钟边界保持原有裁剪精度', () => {
  const run = preview();
  const { timeBins, clip, total } = run('({ timeBins, clip, total })');
  const rows = [
    { s: 0, e: 15, key: 'a' },
    { s: 15, e: 19.00005, key: 'b' },
    { s: 31.125, e: 204.72, key: 'c', estimated: true },
    { s: 1370.01, e: 1499.99, key: 'a' },
  ];
  for (const [start, end, step] of [[5, 42, 0.25], [0, 1380, 15], [0, 1440, 5], [120, 1500, 60]]) {
    const bins = timeBins(rows, start, end, step);
    assert.equal(bins.length, Math.ceil((end - start) / step));
    for (const bin of bins) {
      const expected = clip(rows, bin.s, bin.e);
      assert.deepEqual([...bin.rows], expected);
      assert.equal(bin.value, total(expected));
    }
  }
});

function timeline() {
  const run = preview();
  run(`
    sample = false;
    day = currentDate = today();
    previousDay = null;
    const startMs = Date.parse(day + 'T00:00:00Z');
    const at = (m) => new Date(startMs + m * 60000).toISOString();
    data = {
      date: day, startMs,
      sync: { at: at(880), ok: true, minutes: 5 },
      events: [[675,690,'wps.exe'], [835,838,'msedge.exe'], [840,841.4,'wps.exe']],
    };
    timeline = dayClock(data);
    function show(minute, size = 15) {
      Date.now = () => startMs + minute * 60000;
      step = size;
      prepare();
      return overview();
    }
  `);
  return run;
}

const heading = (html) => html.match(/class="tideHeading"><strong>([^<]+)/)?.[1];

test('潮汐从 11:15 高峰跟到系统所在时间格，跨整点和空闲时不补用时', () => {
  const run = timeline();
  const first = run('show(884)');
  assert.equal(heading(first), '14:30 – 14:45');
  assert.match(first, /当前时段/);
  assert.match(first, /最后记录 <strong>14:01:24/);
  assert.match(first, /整点高峰/);
  assert.match(first, /最忙的 15 分钟/);
  assert.match(run('show(884,5)'), /最忙的 5 分钟/);
  assert.equal(run('Math.round(minutes * 60)'), 1164);
  const next = run('show(885)');
  assert.equal(heading(next), '14:45 – 15:00');
  assert.match(next, /等待同步/);
  assert.equal(heading(run('show(900)')), '15:00 – 15:15');
  assert.equal(heading(run('show(900,5)')), '15:00 – 15:05');
  assert.equal(heading(run('show(905,30)')), '15:00 – 15:30');
  assert.equal(heading(run('show(905,60)')), '15:00 – 16:00');
  assert.equal(run('Math.round(minutes * 60)'), 1164);
  assert.equal(run('events.at(-1).e'), 841.4);
  assert.match(run('distribution()'), /最后记录<\/span><strong>14:01/);
});

test('已结束时段按末条定位，整点结束、历史日和自定义起点不落入空格', () => {
  const run = timeline();
  const morning = run(`data.events.splice(1,0,[715,720,'wps.exe']); $('#part').selectedIndex=1; show(884)`);
  assert.equal(heading(morning), '11:45 – 12:00');
  assert.doesNotMatch(morning, /当前时段/);
  assert.equal(heading(run(`
    $('#part').selectedIndex=4;
    $('#start').valueAsNumber=833*60000;
    $('#end').valueAsNumber=900*60000;
    show(884)
  `)), '14:38 – 14:53');
  assert.equal(heading(run(`
    $('#part').selectedIndex=0;
    currentDate = data.date = periodData.shift(day,-1);
    show(884)
  `)), '14:00 – 14:15');
  assert.doesNotMatch(run('distribution()'), /class="nowLine"/);
});

test('拨钟日用真实经过分钟定位，重复的两个 01:30 能各自跟随', () => {
  const run = timeline();
  run(`
    data.events = [[10,12,'wps.exe']];
    data.dayMinutes = 1500;
    data.offsets = [{ at: 0, offset: 0 }, { at: 120, offset: -60 }];
    timeline = dayClock(data);
  `);
  assert.equal(heading(run('show(91)')), '01:30¹ – 01:45¹');
  assert.equal(heading(run('show(151)')), '01:30² – 01:45²');
  run('data.dayMinutes=1380; data.offsets[1].offset=60; timeline=dayClock(data)');
  assert.equal(heading(run('show(120)')), '03:00 – 03:15');
  assert.equal(run('minutes'), 2);
});

test('星轨自动缩放跟随末条，手动位置保持；钟点和日轮时标分别取记录时间与当前时间', () => {
  const run = timeline();
  run(`show(884); view = 'c'; zoom = 60; selected = 'wps'; tracks()`);
  assert.equal(run('trackRows.at(-1).e'), 841.4);
  assert.equal(run('offset'), null);
  assert.match(run('tracks()'), /14:00 – 15:00/);
  run(`offset=trackOffset(675); data.events.push([895,900,'wps.exe']); data.sync.at=at(907); show(907)`);
  assert.match(run('tracks()'), /11:00 – 12:00/);
  assert.match(run('offset=null; tracks()'), /14:00 – 15:00/);
  assert.match(run('distribution()'), /class="nowLine" data-from="660" data-to="960"/);
  const chart = run(`
    function byHour(hour) {
      const model = periodData.model([data], 0, [0,1440], day);
      return rangeCharts({ view, ...model, period: 'day', date: day, key: selected, hour });
    }
    byHour(null)
  `);
  assert.match(chart, /aria-pressed="true" data-hour="14"/);
  assert.match(run('byHour(11)'), /aria-pressed="true" data-hour="11"/);
});

test('确认截止不变的补录仍刷新，同一快照不重复绘制，离线恢复后清除离线状态', async () => {
  const run = timeline();
  run(`
    const AbortSignal = { timeout() {} };
    let paints = 0;
    const fetch = async () => ({ok:true, json: async () => JSON.parse(JSON.stringify(snapshot))});
    const snapshot = JSON.parse(JSON.stringify(data));
    render = () => { paints++; prepare() };
    show(884);
  `);
  await run("loadDay('silent')");
  assert.equal(run('paints'), 0);
  await run("snapshot.events.push([862,864,'wps.exe']); loadDay('silent')");
  assert.equal(run('paints'), 1);
  assert.equal(run('events.at(-1).e'), 864);
  await run("offline=true; loadDay('silent')");
  assert.equal(run('offline'), false);
  assert.equal(run('paints'), 2);
});

test('日历连续换日保留原图，慢请求才给提示，过期请求不覆盖新日期', async () => {
  const run = timeline();
  run(`
    const workspace = {frame() {}}, AbortSignal = {timeout() {}};
    const pending = [], timers = [], paints = [];
    const fetch = () => new Promise(resolve => pending.push(date =>
      resolve({ok:true, json:async () => ({date, startMs, events:[]})})));
    setTimeout = callback => timers.push(callback);
    clearTimeout = token => { if (token) timers[token-1] = null; };
    Object.assign($('#screen'), {childElementCount:1, setAttribute() {}});
    render = () => paints.push(data?.date ?? '加载');
    const first = loadDay('calendar');
    day = '2026-12-17';
    const second = loadDay('calendar');
    timers[0]();
  `);
  assert.equal(run('paints.length'), 0);
  assert.equal(run("$('#screen').inert && $('#analyze').inert"), true);
  await run("pending[1]('2026-12-17'); second");
  assert.equal(run('timers[1]'), null);
  await run("pending[0]('2026-12-18'); first");
  assert.deepEqual([...run('paints')], ['2026-12-17']);
  await run("day = '2026-12-16'; const third = loadDay('calendar'); timers[2](); pending[2](day); third");
  assert.deepEqual([...run('paints')], ['2026-12-17', '2026-12-16']);
  assert.match(run("$('#status').textContent"), /正在读取 2026-12-16/);
});

test('换日读取失败后保留原日期与记录并可重试', async () => {
  const run = timeline();
  await run(`
    const workspace = {follow(date) { this.date = date }};
    const AbortSignal = { timeout() {} };
    const fetch = async () => ({ok:false,status:503});
    Object.assign($('#screen'), {childElementCount:1, setAttribute() {}});
    $('#retryDate').dataset = {};
    const before = data;
    render = () => {};
    day = '2026-12-17';
    loadDay('calendar');
  `);
  assert.equal(run('data === before && currentDate === before.date && workspace.date === before.date'), true);
  assert.equal(run("$('#retryDate').dataset.date"), '2026-12-17');
  assert.equal(run("$('#retryDate').hidden"), false);
});
