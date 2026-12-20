import assert from 'node:assert/strict';
import test from 'node:test';
import { preview } from '../test-support/design.mjs';

test('手札按章节比较，星轨跟随所选应用和全局时段，缩放不改变应用总量', () => {
  const run = preview();
  assert.match(run('journal()'), /下午<\/h2>[\s\S]*?比前一天同期少26分/);
  assert.match(run("selected = 'msedge'; tracks()"), /比前一天同期少7分/);
  assert.match(run("$('#part').selectedIndex = 1; prepare(); zoom = 60; tracks()"), /比前一天同期少26分/);
});

test('日轮按应用取增减，不把示例的「其他」当作应用，保留只在前日出现的应用', () => {
  const run = preview();
  const html = run('distribution()');
  assert.match(html, /WPS 文字 \+11分/);
  assert.match(html, /微信 −22分/);
  run(`data = { ...demo, events: [[540, 560, '其他'], [560, 570, 'wps.exe']] };
    previousDay = { ...demoPrior, events: [[540, 561, 'Weixin.exe']] }; prepare()`);
  const changes = run('distribution()');
  assert.match(changes, /WPS 文字 \+10分/);
  assert.match(changes, /微信 −21分/);
  assert.doesNotMatch(changes, /其他 \+20分/);
});

test('潮汐与手札对齐自定义时段，截止落在格内时两天都只统计到该时刻', () => {
  const run = preview();
  run(`$('#part').selectedIndex = 4; $('#start').valueAsNumber = 630 * 60000;
    $('#end').valueAsNumber = 645 * 60000; prepare()`);
  assert.match(run('overview()'), /前一天同期 8分 · 多2分/);
  assert.match(run('journal()'), /比前一天同期多2分/);
  run(`data = { ...demo, startMs: Date.parse('2026-12-19T00:00Z'),
    sync: { at: '2026-12-19T10:35:30Z', pending: true } }; prepare()`);
  assert.match(run('overview()'), /前一天同期 5分30秒 · 持平/);
  assert.match(run('journal()'), /与前一天同期持平/);
  assert.equal(run('comparison.minutes'), 5.5);
  assert.equal(run('overviewDeltas.byApp()[0].delta'), 0);
});

test('前一天不可用、没有同期记录或无确认截止时，所有主题隐藏增减', () => {
  const run = preview();
  for (const setup of [
    'previousDay = null',
    'previousDay = { ...demoPrior, events: [] }',
    'previousDay = demoPrior; data = { ...demo, sync: { ok: false, at: null } }',
  ]) {
    run(setup + '; prepare()');
    for (const view of ['overview', 'journal', 'tracks', 'distribution']) {
      assert.doesNotMatch(run(view + '()'), /前一天同期/, view);
    }
  }
});
