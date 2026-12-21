import assert from 'node:assert/strict';
import test from 'node:test';
import { preview } from '../test-support/design.mjs';

test('手札当天定位到有记录的最后一章末段，翻章后重绘保留阅读位置，历史日从头读', () => {
  const run = preview();
  const render = run(`
    view = 'b';
    sample = false;
    currentDate = today();
    previousDay = null;
    const midnight = date => Date.parse(date + 'T00:00:00Z');
    const now = midnight(currentDate) + 1200 * 60000;
    Date.now = () => now;
    const list = {scrollTop:0, scrollHeight:540};
    const lookup = document.querySelector;
    let book;
    document.querySelector = s => {
      if (s === '.bookPage') return book;
      if (s === '.bookBody:not([hidden]) .bookEntries') return list;
      return lookup(s);
    };
    const tasks = [];
    queueMicrotask = fn => tasks.push(fn);
    const rows = [[718, 722, 'wps.exe'], ...Array.from({length:7}, (_, i) => [730+i*10, 732+i*10, 'wps.exe'])];
    () => {
      data = { date: currentDate, startMs: midnight(currentDate), events: rows };
      timeline = dayClock(data);
      prepare();
      const html = journal();
      book = {
        dataset: {bookContext: html.match(/data-book-context="([^"]+)"/)[1]},
        querySelector: s => s === '.bookToggle[aria-expanded=true]'
          ? {dataset:{bookChapter:book.opened}} : {querySelector: () => list},
      };
      list.scrollTop = 0;
      tasks.splice(0).forEach(fn => fn());
      return html;
    }
  `);
  const check = (html, chapter, top) => {
    const opened = Array.from(html.matchAll(/aria-controls="(bookBody-\d+)" aria-expanded="true"/g), m => m[1]);
    const visible = Array.from(html.matchAll(/<section [^>]*id="(bookBody-\d+)"(?![^>]*hidden)/g), m => m[1]);
    assert.deepEqual(opened, ['bookBody-' + chapter]);
    assert.deepEqual(visible, opened);
    assert.equal(run('list.scrollTop'), top);
    const spans = Array.from(html.matchAll(/data-book-from="(\d+)" data-book-to="(\d+)"/g), m => [+m[1], +m[2]]);
    assert.deepEqual(spans, [
      [718,720], [720,722], [730,732], [740,742], [750,752], [760,762], [770,772], [780,782], [790,792],
    ]);
    assert.equal(run('minutes'), 18);
  };
  const first = render();
  check(first, 1, 540);
  assert.match(first, /aria-controls="bookBody-2" aria-expanded="false" disabled/);
  run("book.opened = '1'; list.scrollTop = 35");
  check(render(), 1, 35);
  run("book.opened = '0'; list.scrollTop = 0");
  check(render(), 0, 0);
  run("book.opened = '1'; list.scrollTop = 35");
  run('currentDate = periodData.shift(today(), -1)');
  check(render(), 0, 0);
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
