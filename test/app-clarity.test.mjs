import assert from 'node:assert/strict';
import test from 'node:test';
import { preview } from '../test-support/design.mjs';

function applications() {
  return preview()(`
    (theme, selected, empty = false) => {
      view = theme;
      const days = [
        {date:demoPrior.date, events:[[1, 5, 'other.exe']]},
        {date:demo.date, events:[[10, 20, 'wps.exe'], [21, 22, 'wps.exe']]},
      ];
      const model = periodData.model(empty ? [{date:demo.date, events:[]}] : days, 0, [0,1440], demo.date);
      const panel = {
        onclick() { throw new Error('stale click handler'); },
        querySelector(selector) {
          return selector === '.rcWaves' ? null : {value:'', querySelectorAll: () => []};
        },
        querySelectorAll: () => [],
      };
      const day = model.days[selected];
      showApplications(panel, {
        model, selectedDay:day, scope:'全天',
        state:{key:'wps', date:day.date, period:empty ? 'day' : 'week'},
        go:(page, options) => ({page, ...options}),
      });
      return {
        date:demo.date, html:panel.innerHTML, handler:panel.onclick,
        click:dataset => panel.onclick({target:{closest:() => ({dataset})}}),
      };
    }
  `);
}

test('应用页将累计用时与所选日分开，缺少记录的日期也能回看到最近的使用日', () => {
  const render = applications();
  for (const theme of 'abcd') {
    const { date, html, click } = render(theme, 0);
    assert.match(html, /近 7 天累计/);
    assert.match(html, /使用 1 天/);
    assert.doesNotMatch(html, /data-record=/);
    assert.deepEqual({ ...click({ browse: '' }) }, { page: 'review', date, focus: null });
  }
});

test('四个主题的应用记录按所选片段准确跳转，空范围没有失效按钮或旧点击事件', () => {
  const render = applications();
  for (const theme of 'abcd') {
    const { date, html, click } = render(theme, 1);
    assert.match(html, /data-record="1" data-at="21" data-stop="22"/);
    const target = click({ record: '1', at: '21', stop: '22' });
    assert.equal(target.page, 'review');
    assert.deepEqual({ ...target.focus }, { date, at: 21, from: 21, to: 22 });
    const empty = render(theme, 0, true);
    assert.doesNotMatch(empty.html, /data-record=|data-browse|data-open-day/);
    assert.equal(empty.handler, null);
  }
});
