import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { preview } from '../test-support/design.mjs';
import { dayBounds } from '../src/aw-importer/calendar.mjs';
import contract from '../shared/contracts/v1.cjs';
import assets from '../desktop/main/assets.cjs';
import layoutModule from '../desktop/main/layout.cjs';

const { layout } = layoutModule;
const normal = { id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
const small = { id: 2, workArea: { x: -600, y: -12, width: 600, height: 410 } };

test('桌面按工作区 DIP 居中，恢复正常边界和最大化，拔屏或非法状态回退', () => {
  const first = layout(null, [normal], normal);
  assert.deepEqual(first.bounds, { x: 320, y: 110, width: 1280, height: 820 });
  assert.deepEqual(layout({ bounds: {} }, [normal], normal), first);
  const old = { bounds: { x: -999, y: -600, width: 850, height: 540 }, displayId: 2, maximized: true };
  assert.deepEqual(layout(old, [normal, small], normal).bounds, small.workArea);
  assert.deepEqual(layout(old, [normal], normal), {
    bounds: { x: 535, y: 250, width: 850, height: 540 }, minWidth: 760, minHeight: 520, maximized: true,
  });
  old.displayId = 1;
  assert.deepEqual(layout(old, [normal], normal).bounds, { x: 0, y: 0, width: 850, height: 540 });
  assert.equal(layout(old, [normal], normal, true).minWidth, 640);
});

test('资源协议只读正式页面与明列的静态文件，拒绝其他来源和本机路径', () => {
  const { asset, files, entry } = assets;
  assert.equal(asset(entry + '?demo=&page=review'), 'today-v4.html');
  for (const file of files) {
    assert.equal(asset('timetrace://app/' + file), file);
    assert.ok(readFileSync(new URL('../design/' + file, import.meta.url)).length);
  }
  for (const path of ['api/day', 'reports/day-icons/wps.png', 'day.js/../package.json', '%2fday.js', 'today.html'])
    assert.equal(asset('timetrace://app/' + path), undefined);
  for (const origin of ['file:', 'http://localhost:5175', 'timetrace://host', 'timetrace://user@app'])
    assert.equal(asset(origin + '/day.js'), undefined);
});

test('所有随桌面发布的下拉框默认隐藏原生外观，防止漏接主题菜单', () => {
  for (const file of assets.files.filter(name => /\.(html|js)$/.test(name))) {
    const source = readFileSync(new URL('../design/' + file, import.meta.url), 'utf8');
    for (const [tag] of source.matchAll(/<select\b[^>]*>/gi))
      assert.match(tag, /\shidden[\s>]/, file + ' 需要使用 pickers.sync 生成主题菜单');
  }
});

test('v1 单日按网页原样例输出 UTC 毫秒，不携带标题，区分无记录与非法日期', () => {
  const run = preview();
  const sample = date => run('periodData.example(' + JSON.stringify(date) + ')');
  const get = (date, timeZone = 'Asia/Shanghai') => contract.getDay({ date, timeZone }, dayBounds, sample);
  const result = get('2026-12-19').data;
  assert.equal(result.events.length, 17);
  assert.equal(result.events.reduce((n, e) => n + e.endMs - e.startMs, 0), 276 * 60000);
  assert.deepEqual(result.events[0], {
    app: 'wps.exe', startMs: Date.UTC(2026, 11, 19, 1, 10), endMs: Date.UTC(2026, 11, 19, 2, 24),
  });
  assert.equal(get('2026-12-09').data.events.length, 0);
  assert.equal(get('2026-03-08', 'America/New_York').data.dayMinutes, 1380);
  assert.equal(get('2026-11-01', 'America/New_York').data.dayMinutes, 1500);
  assert.equal(get('2026-02-30').error.code, 'INVALID_ARGUMENT');
  assert.equal(get('2026-12-19', 'xyz').error.code, 'INVALID_ARGUMENT');
});

test('v1 示例状态与唤醒只接受空参数，拒绝额外指令', () => {
  let calls = 0;
  const dispatch = (name, input) => contract.dispatch(name, input, () => calls++);
  assert.deepEqual(dispatch('sync.getStatus', {}), {
    ok: true, data: { mode: 'sample', syncing: false, confirmedThroughMs: null },
  });
  for (const input of [null, 1, [], { path: 'file' }])
    assert.equal(dispatch('window.openMain', input).error.code, 'INVALID_ARGUMENT');
  assert.equal(dispatch('sync.run', {}).error.code, 'UNAVAILABLE');
  assert.deepEqual(dispatch('window.openMain', {}), { ok: true, data: { visible: true } });
  assert.equal(calls, 1);
});
