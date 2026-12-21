import assert from 'node:assert/strict';
import test from 'node:test';
import { preview } from '../test-support/design.mjs';

test('手札当天折叠后仍可见末段，展开中间记录不乱序、不重复', () => {
  const run = preview();
  const render = run(`
    sample = false;
    currentDate = today();
    (count) => {
      data = { date: currentDate, events: Array.from({length: count}, (_, i) => [i * 10, i * 10 + 2, 'wps.exe']) };
      prepare();
      return journal();
    }
  `);
  const starts = (html) => Array.from(html.matchAll(/data-book-from="(\d+)"/g), (m) => Number(m[1]));
  const visible = (html) => starts(html.replace(/<details[\s\S]*?<\/details>/g, ''));
  assert.deepEqual(visible(render(5)), [0, 10, 20, 30, 40]);
  const six = render(6);
  assert.match(six, /展开中间 2 段/);
  assert.deepEqual(visible(six), [0, 10, 20, 50]);
  assert.deepEqual(starts(six), [0, 10, 20, 30, 40, 50]);
  assert.deepEqual(visible(render(7)), [0, 10, 20, 60]);
  run('currentDate = periodData.shift(today(), -1)');
  assert.deepEqual(visible(render(7)), [0, 10, 20, 30]);
});

test('应用页四个主题均将本机当天记录定位到末端，保留原始记录序号、时段与历史日顺序', () => {
  const run = preview();
  const render = run(`
    (theme, mode) => {
      sample = mode === 'demo';
      view = theme;
      const date = mode === 'history' ? periodData.shift(today(), -1) : today();
      const data = { date, events: [[2,4,'wps.exe'],[5,6,'other.exe'],[8,12,'wps.exe']] };
      const model = periodData.model([data], 0, [0,1440], today());
      const list = {scrollHeight:540, scrollTop:0};
      const panel = {
        querySelector(selector) {
          return selector === '.rcWaves' ? null : { value:'', querySelectorAll: () => [] };
        },
        querySelectorAll(selector) {
          return selector === '[data-follow-latest]' && this.innerHTML.includes('data-follow-latest') ? [list] : [];
        },
      };
      showApplications(panel, {state:{date,period:'day',key:'wps'},model,selectedDay:model.days[0],scope:'全天'});
      return {top:list.scrollTop, html:panel.innerHTML};
    }
  `);
  for (const theme of 'abcd') {
    for (const mode of ['today', 'history', 'demo']) {
      const { top, html } = render(theme, mode);
      assert.equal(top, mode === 'today' ? 540 : 0);
      assert.match(html, /data-record="0" data-at="2" data-stop="4"[\s\S]*data-record="2" data-at="8" data-stop="12"/);
    }
  }
});
