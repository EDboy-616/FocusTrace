import assert from 'node:assert/strict';
import test from 'node:test';
import { preview } from '../test-support/design.mjs';

function review(theme) {
  const run = preview();
  run(`
    view = '${theme}';
    sample = true;
    const raw = [{ date: demo.date, events: [[550,624,'wps.exe'], [660,734,'msedge.exe']] }];
    const controls = {
      state: { date: demo.date, period: 'day', focus: null, key: '' },
      raw, scope: '全天', model: periodData.model(raw, 0, [0,1440], demo.date)
    };
    reviewPage.show({}, controls);
    function search(value) {
      const input = $('#reviewQuery');
      input.value = value;
      input.oninput({});
      return $('#reviewResults').innerHTML;
    }
  `);
  return run;
}

test('单日回看只列一次当前应用和时刻，短轴标注小时，原始区间可单独定位', () => {
  for (const theme of 'abcd') {
    const html = review(theme)("$('#reviewResults').innerHTML");
    assert.doesNotMatch(html, /class="reviewDate"/);
    assert.equal(html.match(/class="reviewSelection"/g)?.length, 1);
    assert.match(html, /<strong>09:10:00<\/strong>/);
    assert.match(html, /title="定位到记录起点">\s*<time>09:10:00 – 10:24:00<\/time>/);
    assert.match(html, /aria-label="上一条匹配" disabled/);
    assert.match(html, /aria-label="下一条匹配"\s*>/);
    if (theme !== 'b') assert.match(html, /data-reading="hour">09:00 – 10:00/);
    if (theme === 'c') assert.match(html, /data-reading="orbit">50%/);
  }
});

test('无命中时隐藏空列表和导航，搜索间隔时仍可查看前后两条原记录', () => {
  for (const theme of 'abcd') {
    const run = review(theme);
    const gap = run("search('10:46')");
    assert.doesNotMatch(gap, /id="reviewMatches"|class="reviewStep"|class="reviewCount"/);
    assert.match(gap, /10:46:00/);
    assert.match(gap, /此刻没有记录/);
    assert.equal(gap.match(/class="neighbor"/g)?.length, 2);
    const missing = run("search('nonexistent.exe')");
    assert.match(missing, /当前范围内没有匹配记录/);
    assert.doesNotMatch(missing, /id="reviewMatches"|class="reviewStep"|class="neighbor"/);
  }
});
