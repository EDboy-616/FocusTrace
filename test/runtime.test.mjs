import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createSchedule, runtimeApi } from '../src/runtime.mjs';
import { serveData } from '../src/web-data.mjs';
import { openDb } from '../src/aw-importer/sync.mjs';

function fixture(t) {
  const db = openDb(':memory:');
  const calls = [];
  let now = 60000;
  const scheduler = () => createSchedule(db, () => calls.push(now), () => now);
  const plan = scheduler();
  t.after(() => { plan.close(); db.close(); });
  return { plan, calls, scheduler, advance(ms) { now += ms; } };
}

test('后台计划默认五分钟，手动触发合并并发请求，改间隔立即重新计算', async (t) => {
  const { plan, advance, calls } = fixture(t);
  await plan.start();
  assert.equal(plan.status().next, 360000);
  plan.set('minutes', 15);
  advance(1000);
  assert.equal(plan.status().next, 960000);
  await Promise.all([plan.run(), plan.run(), plan.foreground()]);
  assert.deepEqual(calls, [60000, 61000]);
  assert.equal(plan.status().next, 961000);
  assert.throws(() => plan.set('minutes', 0), RangeError);
  assert.throws(() => plan.set('automatic', 'false'), RangeError);
  assert.throws(() => plan.set('taskName', 'other'), RangeError);
});

test('前台模式按到期时间同步，暂停后重建调度器仍只允许手动同步', async (t) => {
  const { plan, calls, scheduler, advance } = fixture(t);
  plan.set('minutes', 1);
  plan.set('background', false);
  await plan.start();
  assert.deepEqual(calls, []);
  await plan.foreground();
  advance(59000);
  await plan.foreground();
  advance(1000);
  await Promise.all([plan.foreground(), plan.foreground()]);
  assert.deepEqual(calls, [60000, 120000]);
  plan.set('automatic', false);
  const restored = scheduler();
  t.after(restored.close);
  assert.deepEqual(restored.status(), { minutes: 1, automatic: false, background: false, syncing: false, next: null });
  await restored.start();
  await restored.foreground();
  assert.equal(calls.length, 2);
  await restored.run();
  assert.equal(calls.length, 3);
  assert.equal(restored.status().next, null);
});

test('后台只保留一个计时器，改周期撤销旧计划，关闭自动同步不再续约', async (t) => {
  const { plan, calls, advance } = fixture(t);
  const timers = new Map();
  t.mock.method(globalThis, 'setTimeout', (fn, delay) => {
    const token = {};
    timers.set(token, { fn, delay });
    return token;
  });
  t.mock.method(globalThis, 'clearTimeout', (token) => timers.delete(token));
  await plan.start();
  assert.deepEqual([...timers.values()].map((v) => v.delay), [300000]);
  advance(10000);
  plan.set('minutes', 1);
  assert.deepEqual([...timers.values()].map((v) => v.delay), [50000]);
  advance(50000);
  await [...timers.values()][0].fn();
  assert.deepEqual(calls, [60000, 120000]);
  assert.deepEqual([...timers.values()].map((v) => v.delay), [60000]);
  plan.set('background', false);
  assert.equal(timers.size, 0);
  plan.set('background', true);
  plan.set('automatic', false);
  assert.equal(timers.size, 0);
});

test('运行接口只接受本机同源 JSON，Windows 操作使用固定参数', async (t) => {
  const { plan, calls } = fixture(t);
  const ops = [];
  const handle = runtimeApi(plan, () => ({ ok: true }), async (op) => {
    ops.push(op);
    return { startup: op === 'Enable' };
  });
  const origin = 'http://localhost:5175';
  async function send(body, headers = {}, method = 'POST') {
    const req = Readable.from([Buffer.from(JSON.stringify(body))]);
    req.method = method;
    req.headers = { origin, 'x-timetrace': 'settings', 'content-type': 'application/json', ...headers };
    const result = {};
    await handle(req, {
      writeHead(code) { result.code = code; },
      end(json) { if (json) result.data = JSON.parse(json); },
    }, origin);
    return result;
  }
  const sync = { key: 'sync' };
  assert.equal((await send(sync, {}, 'GET')).code, 405);
  assert.equal((await send(sync, { origin: 'http://example.invalid' })).code, 403);
  assert.equal((await send(sync, { 'x-timetrace': '' })).code, 403);
  assert.equal((await send(sync, { 'content-type': 'text/plain' })).code, 403);
  assert.equal((await send(sync, { 'sec-fetch-site': 'cross-site' })).code, 403);
  assert.equal((await send({key:'startup', value:'Enable'})).code, 400);
  assert.equal((await send({key:'minutes', value:2})).code, 400);
  assert.equal((await send({key:'other'})).code, 400);
  assert.equal((await send({key:'a'.repeat(513)})).code, 413);
  assert.deepEqual(calls, []);
  assert.deepEqual(ops, []);
  await send({key:'task'});
  for (const key of ['startup', 'battery', 'unlimited']) {
    for (const value of [true, false]) {
      const r = await send({key, value});
      assert.equal(r.code, 200);
      if (key === 'startup') assert.equal(r.data.task.startup, value);
    }
  }
  assert.deepEqual(ops, ['Read','Enable','Disable','AllowBattery','ACOnly','Unlimited','Limit']);
  assert.equal((await send({key:'minutes', value:30})).data.minutes, 30);
  assert.ok((await send(sync)).data.sync.ok);
  assert.equal(calls.length, 1);
});

test('网页标题检索按字节限流并正确拼接跨分片中文，不接受表单或地址栏请求', async () => {
  const calls = [];
  const service = { titles(input) { calls.push(input); return { days: [] }; } };
  async function send(body, method = 'POST', type = 'application/json; charset=utf-8') {
    const bytes = Buffer.from(body);
    const req = Readable.from([bytes.subarray(0, 12), bytes.subarray(12)]);
    Object.assign(req, { method, headers: { 'content-type': type } });
    const res = { writeHead(code) { this.code = code; return this; }, end() {} };
    await serveData(req, res, new URL('http://localhost/api/titles'), service);
    return res.code;
  }
  const body = '{"query":"中文"}';
  assert.equal(await send(body, 'GET'), 405);
  assert.equal(await send(body, 'POST', 'text/plain'), 415);
  assert.equal(await send('{"query":"未完成'), 400);
  assert.equal(await send(JSON.stringify({ query: '字'.repeat(1400) })), 413);
  assert.equal(await send(body), 200);
  assert.deepEqual(calls, [{ query: '中文' }]);
});
