import assert from 'node:assert/strict';
import test from 'node:test';
import { preview } from '../test-support/design.mjs';

function panel() {
  const run = preview();
  run(`document.documentElement.dataset.motion = 'reduce';
    $('#analysis').showModal = function () { this.open = true; };
    Object.assign($('#reportSort'), {
      value: 'delta', id: 'reportSort', getAttribute() {}, selectedOptions: [{ text: '按变化幅度' }]
    });`);
  return run;
}

test('分析表按当天用时重排，前一天独有的应用仍指向同一条明细', () => {
  const run = panel();
  run(`data = { ...demo, events: [[540, 560, 'wps.exe'], [565, 570, 'Weixin.exe']] };
    previousDay = { ...demoPrior, events: [[540, 562, 'wps.exe'], [565, 575, 'msedge.exe']] };
    prepare(); openAnalysis();`);
  const first = run("$('#reportTable').innerHTML");
  const prior = first.match(/data-inspect="\d+" data-day="prior"\s+title="[^"]+ · Microsoft Edge · 10分"/);
  assert.ok(prior && prior.index < first.indexOf('WPS 文字'));
  run("$('#reportSort').value = 'time'; $('#reportSort').onchange()");
  const sorted = run("$('#reportTable').innerHTML");
  assert.ok(sorted.indexOf(prior[0]) > sorted.indexOf('WPS 文字'));
});

test('无前日对照时显示高峰，估算时间计入用时但不增加实测条数，快速重开仍保留报告', () => {
  const run = panel();
  run(`previousDay = null;
    data = { ...demo, events: [[540, 550, 'wps.exe'], [550.01, 560, 'wps.exe']],
      sampling: { active: [[540, 560]], estimates: [[550, 550.01, 'wps.exe']] } };
    estimateSwitch.checked = true;
    prepare(); openAnalysis();
    $('#analysisBody').replaceChildren = function () { this.innerHTML = ''; };
    $('#analysis').onclose();`);
  assert.match(run("$('#analysisBody').innerHTML"), /09:00 – 10:00 · 20分/);
  assert.match(run("$('#analysisRange').textContent"), /含估算/);
  assert.match(run("$('#reportTable').innerHTML"), /<span>2<\/span>\s*<button[^>]*>20分<\/button><strong>100%/);
  run("$('#analysis').open = false; $('#analysis').onclose()");
  assert.equal(run("$('#analysisBody').innerHTML"), '');
});
