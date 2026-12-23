import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preview } from '../test-support/design.mjs';

test('日轮的 60 种底纹有不同的几何形状，装饰不参与焦点和读屏', () => {
  const run = preview();
  const patterns = run('Array.from({length:60}, (_,i)=>sunPatterns.draw(i))');
  const shapes = new Set();
  for (const svg of patterns) {
    assert.match(svg, /aria-hidden="true" focusable="false"/);
    assert.doesNotMatch(svg, /NaN|Infinity|undefined/);
    shapes.add([...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]).join(''));
  }
  assert.equal(shapes.size, 60);
});

test('同屏卡片使用不同类的纹样，换序和重绘时按应用保留，合并项与同名应用分开', () => {
  const run = preview();
  const { assign, draw, forApp } = run('sunPatterns');
  const rows = [{ key: '其他' }, { key: 'a' }, { key: 'b' }, { key: 'c' }, { more: true, key: '其他' }];
  const ids = [...assign(rows)];
  assert.equal(new Set(ids.map((i) => Math.floor(i / 5))).size, rows.length);
  assert.deepEqual([...assign([...rows].reverse())], [...ids].reverse());
  assert.equal(forApp('其他'), draw(ids[0]));
  assert.equal(new Set(Array.from({ length: 7 }, (_, i) => forApp('a', i))).size, 7);
});

test('超过一轮抽取后同屏撞纹或回看有多条同应用记录，仍然避重且保留原分配', () => {
  const { assign, forApp } = preview()('sunPatterns');
  const apps = Array.from({ length: 13 }, (_, i) => ({ key: String(i) }));
  const original = apps.map(({ key }) => forApp(key));
  const family = (app) => Math.floor(assign([app])[0] / 5);
  const last = apps.at(-1);
  const match = apps.find((app) => family(app) === family(last));
  assert.notEqual(match, last);
  const group = [match, last, last, match];
  const ids = assign(group);
  assert.equal(new Set(ids.map((i) => Math.floor(i / 5))).size, 4);
  assert.deepEqual(assign(group), ids);
  assert.deepEqual(apps.map(({ key }) => forApp(key)), original);
});

test('日轮总览的每张卡片均有底纹，切换时段再回全天时保持一致', () => {
  const run = preview();
  const patterns = () => [...run('distribution()').matchAll(/data-pattern="(\d+)"/g)].map((m) => m[1]);
  const all = patterns();
  assert.equal(all.length, 5);
  assert.equal(new Set(all).size, 5);
  const groups = [[0, 5, 7, 11], [1, 3, 4, 9], [2, 6, 8, 10]];
  const group = id => groups.findIndex(types => types.includes(Math.floor(id / 5)));
  assert.equal(new Set(all.slice(0, 3).map(group)).size, 3);
  const html = run('distribution()');
  assert.equal(html.match(/class="ambient sunSweep"/g)?.length, 1);
  assert.ok(html.indexOf('ambient sunSweep') < html.indexOf('class="sunSide"'));
  assert.match(html, /<svg class="ambient sunSweep"[^>]*aria-hidden="true"/);
  run("$('#part').selectedIndex=1; prepare()");
  assert.equal(patterns().length, run('aggregate().length'));
  run("$('#part').selectedIndex=0; prepare()");
  assert.deepEqual(patterns(), all);
});

test('日轮在小应用占比过低和高度集中的分布下仍用方块并展示原始占比', () => {
  const run = preview();
  for (const weights of [[100], [99, 1], [85, 14, 1], [92, 4, 3, 1], [32, 24, 22, 4, 18]]) {
    const html = run(`
      minutes = 100;
      apps = ${JSON.stringify(weights)}.map((m, index) => ({m, index, key:'app'+index, pct:m+'%'}));
      distribution()
    `);
    assert.doesNotMatch(html, /sunLinear|NaN|Infinity/);
    assert.equal(html.match(/class="sunTile"/g).length, weights.length);
    assert.equal(html.match(/class="ambient sunSweep"/g)?.length, 1);
    for (const n of weights) assert.ok(html.includes('<b>' + n + '%</b>'));
  }
});

test('日轮只合并超出可见容量的应用，组内展开沿用原排名和完整时长', () => {
  const run = preview();
  const list = run('apps');
  const { group } = run('sunAtlas');
  for (const limit of [5, 7, 9]) {
    const items = group(list, limit);
    const rest = items.at(-1);
    assert.equal(items.length, limit);
    assert.ok(rest.more);
    assert.equal(rest.index, limit - 1);
    assert.equal(rest.count, list.length - rest.index);
    assert.equal(rest.m, list.slice(rest.index).reduce((s, a) => s + a.m, 0));
    assert.deepEqual(Array.from(items.slice(0, -1), (a) => a.index),
      Array.from(list.slice(0, rest.index), (a) => a.index));
    assert.deepEqual(Array.from(items.slice(0, -1), (a) => a.pct),
      [...run('appShares')(list.map((a) => a.m), limit)].slice(0, rest.index));
    const small = list.slice(0, limit);
    assert.equal(group(small, limit), small);
  }
  const html = run('distribution()');
  assert.match(html, /data-sun-more="4" aria-expanded="false"/);
  assert.doesNotMatch(html, /data-others/);
  assert.match(html, /data-rank="5" data-tone="4"/);
  assert.match(run('overview()'), /data-others/);
});

test('日轮子图给右下角的收起块留出原位，应用过多只滚动上方', () => {
  const { layout } = preview()('sunAtlas');
  assert.deepEqual([...layout(8, 21.4, 22.6, 10.6, 7.5)], [7, 3, 1]);
  for (const [width, height, w, h] of [[52, 20, 12, 7.5], [17, 21, 8, 7.5], [42, 25, 12, 15]]) {
    const cols = (size) => Math.max(1, Math.floor((size + 0.4) / 6.9));
    for (const count of [2, 3, 7, 16, 60, 125]) {
      const [top, rows, lowerRows] = layout(count, width, height, w, h);
      assert.ok(top >= 1 && top < count);
      assert.ok(rows >= 1 && rows <= top);
      assert.ok(lowerRows >= 1 && lowerRows <= count - top);
      assert.ok(Math.ceil(top / rows) <= cols(width));
      assert.ok(Math.ceil((count - top) / lowerRows) <= cols(width - w - 0.4));
      assert.ok(lowerRows * 5 - 0.4 <= h);
    }
  }
});
