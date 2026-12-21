import assert from 'node:assert/strict';
import test from 'node:test';
import { preview } from '../test-support/design.mjs';

test('趋势和应用共用图表导航，切换钟点保留阅读位置，换日只复位应用记录', () => {
  const render = preview()(`
    (page) => {
      view = 'c';
      const model = periodData.model([demoPrior, demo], 0, [0,1440], demo.date);
      const list = { scrollTop: 90 };
      const panel = {
        querySelector: (s) => s === '.rcWaves' ? null : { value:'', querySelectorAll: () => [] },
        querySelectorAll: (s) => s === '.apRecords' ? [list] : [],
      };
      let action;
      const controls = {
        model, selectedDay:model.days[1], scope:'全天',
        state:{ date:demo.date, key:'msedge', period:'week', hour:10 },
        go(page, target) { action = { page, ...target }; },
        change(patch) { action = patch; },
      };
      (page === 'apps' ? showApplications : showTrends)(panel, controls);
      function click(dataset) {
        action = null;
        panel.onclick({ target:{ closest: () => ({dataset}) } });
        return action;
      }
      return { list, click };
    }
  `);
  for (const page of ['trends', 'apps']) {
    const { click, list } = render(page);
    assert.deepEqual({ ...click({ hour: '11' }) }, { hour: 11 });
    assert.equal(list.scrollTop, 90);
    const target = click({ spot: '2026-12-19', minute: '624' });
    assert.equal(target.page, 'review');
    assert.equal(target.date, '2026-12-19');
    assert.deepEqual({ ...target.focus }, { date: target.date, at: 624 });
    assert.equal(click({ openDay: '' }).page, 'overview');
    assert.deepEqual({ ...click({ day: '2026-12-18' }) }, { date: '2026-12-18', focus: null });
    assert.equal(list.scrollTop, page === 'apps' ? 0 : 90);
    // 趋势页再点一次取消突出显示，应用页仍定位到当前应用。
    assert.equal(click({ key: 'msedge' }).key, page === 'apps' ? 'msedge' : '');
  }
});

test('星轨回拨钟点累加两段但只算一天，换应用或重新读取后更新读数与回看位置', () => {
  const run = preview();
  run(`
    const date = '2024-11-03';
    const snapshot = {
      date, startMs:Date.parse(date + 'T00:00:00Z'), dayMinutes:1500,
      offsets:[{at:0,offset:0},{at:120,offset:-60}],
      events:[[60,65,'a.exe'],[80,95,'b.exe'],[125,145,'a.exe']]
    };
    const readSnapshot = () => periodData.model([snapshot], 0, [0,1440], date).days;
    let days = readSnapshot();
    const chart = (key, period = 'day') => rangeCharts({ view:'c', days, date, key, period, hour:1 });
  `);
  assert.match(run("chart('a')"), /01:00 – 02:00 · 25分/);
  assert.match(run("chart('a', 'month')"), /01:00 – 02:00 · 1 天有记录/);
  assert.match(run("chart('b')"), /data-minute="80"/);
  assert.match(run("chart('a')"), /data-minute="60"/);
  assert.match(run("snapshot.events.shift(); days = readSnapshot(); chart('a')"), /data-minute="125"/);
});
