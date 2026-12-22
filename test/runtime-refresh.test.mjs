import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../design/runtime.js', import.meta.url), 'utf8');
const flush = () => new Promise((resolve) => setImmediate(resolve));
const confirmed = '2026-12-19T04:05:00Z';
function state({ automatic = true, background = true, minutes = 5, syncing = false, next = 300000, ...sync } = {}) {
  const prefs = { automatic, background, minutes };
  return { ...prefs, syncing, next: automatic && !syncing ? next : null, sync: { ...prefs, at: confirmed, ok: true, ...sync } };
}

// 只运行页面脚本。模拟运行接口和墙上时钟，不启动同步服务或读取 Windows 任务。
function fixture(initial, ready = Promise.resolve()) {
  const requests = [], timers = new Map(), fields = new Map();
  let now = 60000, changes = 0;
  const field = () => ({
    addEventListener(type, fn) { this['on' + type] = fn; },
    setAttribute() {}, toggleAttribute() {}, querySelectorAll: () => [],
  });
  function $(key) {
    if (!fields.has(key)) fields.set(key, field());
    return fields.get(key);
  }
  const ui = {
    $, window: field(), document: field(), sample: false, sampleOnly: false, pickers: { close() {} },
    workspace: { ready, syncStatus: initial.sync },
    Date: class extends Date { static now() { return now; } },
    setTimeout(fn, ms) {
      const key = {};
      timers.set(key, { fn, ms });
      return key;
    },
    clearTimeout: (id) => timers.delete(id),
    AbortSignal: { timeout() {} },
    refresh() { changes++; },
    response: initial,
    async fetch(url, { body }) {
      const { key } = JSON.parse(body);
      requests.push(key);
      const result = key === 'task' ? { task: await (ui.task ?? { exists: false }) } : await ui.response;
      return { ok: !!result, json: () => structuredClone(result) };
    },
  };
  runInNewContext(script, ui);
  function delay() {
    assert.ok(timers.size <= 1);
    return [...timers.values()][0]?.ms;
  }
  async function tick(result) {
    ui.response = result;
    now += delay();
    await [...timers.values()][0].fn();
  }
  return { ui, $, requests, delay, tick, changes: () => changes };
}

test('空库授权发生变化时刷新连接入口，无需等待第一条记录',async()=>{
  const initial = state({at:null,ok:null,authorized:false});
  const f = fixture(initial);
  await flush();
  assert.equal(f.changes(),0);
  const allowed = state({at:null,ok:null,authorized:true});
  await f.tick(allowed);
  assert.equal(f.changes(),1);
  f.ui.workspace.syncStatus = allowed.sync;
  await f.tick(allowed);
  assert.equal(f.changes(),1);
  await f.tick(initial);
  assert.equal(f.changes(),2);
});

test('网页启动项未知时隐藏开关，失败后重试读取，写入失败保留已确认状态', async () => {
  const f = fixture(state());
  await flush();
  let finish;
  f.ui.task = new Promise(resolve => { finish = resolve; });
  const reading = f.$('#reloadService').onclick();
  await flush();
  assert.match(f.$('#taskState').textContent, /正在读取/);
  assert.ok(f.$('#startup').hidden);
  finish({ error:'permission' });
  await reading;
  assert.ok(f.$('#startup').hidden);
  assert.equal(f.$('#reloadService').textContent, '重试');
  f.ui.task = { exists:true, startup:true };
  await f.$('#reloadService').onclick();
  const toggle = f.$('#startup');
  assert.ok(!toggle.hidden && !toggle.disabled && toggle.checked);
  f.ui.response = { task:{ error:'unavailable' } };
  toggle.checked = false;
  const saving = toggle.onchange({ target:toggle });
  assert.ok(toggle.checked && toggle.disabled);
  await saving;
  assert.ok(toggle.checked);
  assert.match(f.$('#startupNote').textContent, /上次确认已开启/);
  assert.equal(f.$('#reloadService').textContent, '重试');
});

test('首屏等待数据后再核对确认时间，初次读取期间完成的同步只补刷一次', async () => {
  let release;
  const f = fixture(state(), new Promise((resolve) => { release = resolve; }));
  await flush();
  assert.deepEqual(f.requests, []);
  f.ui.response = state({ at: '2026-12-19T04:10:00Z' });
  release();
  await flush();
  assert.equal(f.changes(), 1);
  assert.equal(f.delay(), 30000);
  await f.tick(f.ui.response);
  assert.equal(f.changes(), 1);
  assert.deepEqual(f.requests, ['visible', 'visible']);
});

test('后台到期复查，慢同步短轮询，确认截止未变时也识别两次检查之间已经完成的同步', async () => {
  const f = fixture(state({ next: 71000 }));
  await flush();
  assert.equal(f.changes(), 0);
  assert.equal(f.delay(), 11250);
  await f.tick(state({ syncing: true }));
  assert.equal(f.delay(), 1000);
  assert.equal(f.changes(), 0);
  await f.tick(state({ next: 371000 }));
  assert.equal(f.changes(), 1);
  await f.tick(state({ next: 671000 }));
  assert.equal(f.changes(), 2);
  await f.tick(state({ next: 671000, pending: true }));
  assert.equal(f.changes(), 3);
  await f.tick(state({ next: 671000, pending: true }));
  assert.equal(f.changes(), 3);
});

test('页面先拿到新快照时不重复刷新，失联恢复时即使截止不变也重新读取', async () => {
  const f = fixture(state());
  await flush();
  const fresh = state({ at: '2026-12-19T04:10:00Z', next: 600000 });
  f.ui.workspace.syncStatus = fresh.sync;
  await f.tick(fresh);
  assert.equal(f.changes(), 0);
  await f.tick(null);
  await f.tick(fresh);
  assert.equal(f.changes(), 1);
});

test('仅前台模式首次到期即检查，隐藏和示例模式暂停，恢复可见与聚焦合并一次', async () => {
  const f = fixture(state({ background: false, minutes: 1, next: 120000 }));
  await flush();
  assert.equal(f.changes(), 1);
  f.ui.document.hidden = true;
  await f.ui.document.onvisibilitychange();
  assert.equal(f.delay(), undefined);
  f.ui.document.hidden = false;
  await Promise.all([f.ui.document.onvisibilitychange(), f.ui.window.onfocus()]);
  assert.deepEqual(f.requests, ['visible', 'visible']);
  assert.equal(f.changes(), 1);
  f.ui.sample = true;
  await f.$('#source').onchange();
  assert.equal(f.delay(), undefined);
  f.ui.sample = false;
  await f.ui.window.onpopstate();
  assert.equal(f.requests.length, 3);
  assert.equal(f.delay(), 30000);
});

test('手动模式不主动触发同步，立即同步成功与重启自动计划均立即刷新并重算检查时间', async () => {
  const f = fixture(state({ automatic: false }));
  await flush();
  await f.$('#reloadService').onclick();
  assert.deepEqual(f.requests, ['visible', 'status', 'task']);
  assert.equal(f.changes(), 0);
  await f.$('#syncNow').onclick();
  assert.equal(f.changes(), 1);
  assert.equal(f.$('#serviceMessage').textContent, '同步完成。');
  f.ui.response = state({ next: 65000 });
  await f.$('#automatic').onchange({ target: { checked: true } });
  assert.equal(f.changes(), 2);
  assert.equal(f.delay(), 5250);
});

test('迟到的检查结果不能覆盖更新后的设置，请求失败后仍能恢复轮询', async () => {
  const f = fixture(state());
  await flush();
  let finish;
  f.ui.response = new Promise((resolve) => { finish = resolve; });
  const pending = f.ui.window.onfocus();
  f.ui.response = state({ next: 62000, minutes: 1 });
  await f.$('#reloadService').onclick();
  finish(state());
  await pending;
  assert.equal(f.changes(), 1);
  assert.equal(f.delay(), 2250);
  await f.tick(null);
  assert.equal(f.delay(), 30000);
  await f.tick(state({ next: 122000, minutes: 1 }));
  assert.equal(f.changes(), 2);
});
