import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { navigationPreview } from '../test-support/design.mjs';

const charts = ['range-charts', 'trends', 'applications', 'review-visual', 'review'];
const files = charts.flatMap((name) => [name + '.css', name + '.js']);

// 只模拟浏览器插入资源和派发加载事件。切页、等待、重试、图表绘制都使用正式脚本。
function lazyPreview() {
  const requests = [];
  let retry;
  const run = navigationPreview({
    defer: charts,
    setup(run) {
      run(`
        params.delete('page');
        params.delete('period');
        view = 'a';
        root.dataset.motion = 'reduce';
        $('#part').selectedIndex = 0;
        $('#findProgram').value = '';
        const recordFrame = render;
        render = (reason, action) => {
          recordFrame(reason);
          if (!workspace.overview) workspace.draw(reason, action);
        };
      `);
      const doc = run('document');
      const panel = doc.querySelector('#explore');
      panel.contains = () => false;
      panel.querySelector = (s) => s === '.programList' ? { querySelectorAll: () => [] } : doc.querySelector(s);
      panel.addEventListener = (type, handler) => {
        if (type === 'click') retry = () => handler({ target: { closest: (s) => s === '[data-reload]' } });
      };
      doc.createElement = (tag) => ({ tag, remove() { this.removed = true; } });
      doc.head = {
        insertBefore(node, anchor) {
          requests.push({ node, anchor, url: node.href || node.src });
        },
      };
    },
  });
  function complete({ node, url }) {
    assert.ok(files.includes(url));
    const source = readFileSync(new URL('../design/' + url, import.meta.url), 'utf8');
    if (node.src) run(source);
    node.onload();
  }
  return {
    run, requests, complete,
    open: (page) => run(`tab('${page}'); workspace.ready`),
    html: () => run("$('#explore').innerHTML"),
    reload() {
      retry();
      return run('workspace.ready');
    },
  };
}

test('总览不请求图表，首次切换趋势等待全部样式与脚本，随后应用页直接复用', async () => {
  const entry = readFileSync(new URL('../design/today-v4.html', import.meta.url), 'utf8');
  const initial = [...entry.matchAll(/(?:src|href)=["'](?:\.\/)?([^"']+)/g)].map((match) => match[1]);
  assert.deepEqual(initial.filter((url) => files.includes(url)), []);
  const { run, requests, complete, open, html } = lazyPreview();
  await run('workspace.ready');
  assert.equal(run('workspace.overview'), true);
  assert.equal(run('typeof reviewPage'), 'undefined');
  assert.equal(requests.length, 0);
  const pending = open('trends');
  assert.match(html(), /载入图表中/);
  assert.deepEqual(requests.map((r) => r.url), files);
  for (const { node, anchor, url } of requests) {
    assert.equal(anchor, run(`$('link[href="pickers.css"]')`));
    if (url.endsWith('.js')) {
      assert.equal(node.tag, 'script');
      assert.equal(node.async, false);
    } else {
      assert.equal(node.tag, 'link');
      assert.equal(node.rel, 'stylesheet');
    }
  }
  const [lastStyle, ...others] = requests;
  others.forEach(complete);
  await setImmediate();
  assert.match(html(), /载入图表中/);
  complete(lastStyle);
  await pending;
  assert.match(html(), /class="trSea tide"/);
  assert.match(html(), /class="rcWaves/);
  await open('apps');
  assert.match(html(), /class="apSurf tide"/);
  assert.equal(requests.length, files.length);
});

test('加载期间返回总览，迟到的图表不会重绘或覆盖当前页面', async () => {
  const { run, requests, complete, open, html } = lazyPreview();
  const pending = open('trends');
  await open('overview');
  const count = run('frames.length');
  requests.forEach(complete);
  await pending;
  assert.equal(run('frames.length'), count);
  assert.equal(run('workspace.overview'), true);
  assert.equal(html(), '');
  await open('apps');
  assert.match(html(), /class="apSurf tide"/);
  assert.equal(requests.length, files.length);
});

test('趋势尚在加载时切到应用，只请求一组资源且只绘制最后选中的页面', async () => {
  const { run, requests, complete, open, html } = lazyPreview();
  const trends = open('trends');
  const apps = open('apps');
  const count = run('frames.length');
  assert.deepEqual(requests.map((r) => r.url), files);
  requests.forEach(complete);
  await Promise.all([trends, apps]);
  assert.equal(run('frames.length'), count + 1);
  assert.match(html(), /class="apSurf tide"/);
});

for (const failed of ['trends.js', 'range-charts.css']) {
  test(`图表资源 ${failed} 加载失败后可重试，不重复请求其他资源`, async () => {
    const { requests, complete, open, html, reload } = lazyPreview();
    const pending = open('trends');
    const index = requests.findIndex((r) => r.url === failed);
    requests.slice(0, index).forEach(complete);
    const bad = requests[index];
    bad.node.onerror();
    await pending;
    assert.equal(bad.node.removed, true);
    assert.match(html(), /页面资源加载失败[\s\S]*data-reload>重试/);
    const retry = reload();
    assert.match(html(), /载入图表中/);
    assert.deepEqual(requests.map((r) => r.url), [...files, failed]);
    requests.slice(index + 1).forEach(complete);
    await retry;
    assert.match(html(), /class="trSea tide"/);
  });
}
