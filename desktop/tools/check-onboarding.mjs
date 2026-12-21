// 干净配置（尚无 events.db）首次打开：示例模式 → 切到本机记录 → 开启自动/后台同步 → 首次同步。
// 只用隔离 QA 目录和回环模拟 ActivityWatch，不接触正式数据、登录项或真实 AW。
import assert from 'node:assert/strict';
import { _electron } from 'playwright';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createServer as createPipeServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import Database from 'better-sqlite3';
import { previewUi } from './preview.mjs';
import { hostName } from '../../src/aw-importer/source.mjs';

const id = randomUUID().replaceAll('-', '');
const profile = join(process.env.LOCALAPPDATA, 'TimeTrace-QA-' + id);
const now = Date.now();
const day = new Date(now);
day.setHours(0, 0, 0, 0);
const origin = +day;
const bucket = kind => 'aw-watcher-' + kind + '_' + hostName;
const windows = [{ id: 1, timestamp: new Date(origin).toISOString(), duration: (now - origin) / 1000,
  data: { app: 'explorer.exe', title: 'SyntheticQA-42' } }];
const states = [{ id: 1, timestamp: new Date(origin).toISOString(), duration: (now - origin) / 1000,
  data: { status: 'not-afk' } }];
const aw = createServer((req, res) => {
  assert.equal(req.method, 'GET');
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path.endsWith('/info')) return res.end('{"version":"v0.14.4","hostname":"qa","testing":true}');
  if (path.endsWith('/buckets/')) return res.end(JSON.stringify({ [bucket('window')]: {}, [bucket('afk')]: {} }));
  res.end(JSON.stringify(path.includes('watcher-window') ? windows : states));
});
aw.listen(0, '127.0.0.1');
await once(aw, 'listening');
const awUrl = 'http://127.0.0.1:' + aw.address().port;

const pipe = '\\\\.\\pipe\\TimeTrace-041-' + process.pid + '-' + Date.now();
const env = {
  ...process.env, TIMETRACE_STAGE: '1', TIMETRACE_QA: id, TIMETRACE_QA_DATA: '1', TIMETRACE_QA_GUIDE:'1', TIMETRACE_QA_INTRO:'1',
  TIMETRACE_QA_AW: awUrl, TIMETRACE_RESIDENT_PIPE: pipe,
  TIMETRACE_INITIAL: '1 ' + Date.now() + ' dismiss', TIMETRACE_BENCH: '0',
};
const pipeServer = createPipeServer();
pipeServer.listen(pipe);
await once(pipeServer, 'listening');
const socket = once(pipeServer, 'connection').then(([s]) => { s.on('error', () => {}); return s.resume(); });
const errors = [];
let app;
try {
  app = await _electron.launch({ executablePath: previewUi, args: ['--tray'], env, cwd: tmpdir() });
  app.context().on('weberror', e => { errors.push(e.error().message); console.error(e.error()); });
  await app.evaluate(async ({ app }) => {
    await app.whenReady();
    app.on('browser-window-created', (_, win) => {
      win.setOpacity(0);
      win.setIgnoreMouseEvents(true);
      win.setSkipTaskbar(true);
      win.show = () => win.showInactive();
      win.focus = () => {};
    });
  });
  (await socket).write('2 ' + Date.now() + ' main\n');
  const p = await app.firstWindow({ timeout: 8000 });
  p.setDefaultTimeout(8000);
  p.on('pageerror', error => console.error(error));
  await p.waitForSelector('#screen .big');
  await p.waitForSelector('#aboutTab', { state: 'attached' });
  assert.equal(await p.evaluate(() => timeTrace.mode), 'local');
  assert.equal(await p.evaluate(() => sample), true);
  assert.equal(await p.textContent('#sourceLabel'), '示例数据');
  assert.equal(JSON.parse(readFileSync(join(profile, 'tray.json'), 'utf8')).sample, true);
  assert.equal(existsSync(join(profile, 'data', 'events.db')), false);

  await p.waitForSelector('#ftGuide:popover-open');
  assert.match(await p.textContent('#guideTitle'),/示例/);
  await p.click('#ftGuide button:last-child');
  assert.match(await p.textContent('#guideTitle'),/同步/);
  await p.click('#ftGuide button:last-child');
  await p.reload();
  await p.waitForSelector('#screen .big');
  await p.waitForTimeout(250);
  assert.equal(await p.locator('#ftGuide').count(),0);
  assert.equal(existsSync(join(profile,'data/events.db')),false);
  await p.click('#sourceLabel');
  await p.waitForSelector('#settings[open]');
  await p.waitForSelector('#runtimeSettings');
  await p.waitForSelector('#awOptions');
  await p.click('#sourceTrigger');
  await p.waitForSelector('#sourceTriggerPanel [role=option]');
  assert.deepEqual(await p.locator('#sourceTriggerPanel [role=option]').allTextContents(), ['本机记录', '示例数据']);
  await p.click('#sourceTriggerPanel [role=option]:first-child');
  await p.waitForFunction(() => sample === false);
  await p.waitForFunction(()=>document.querySelector('#serviceState').textContent==='未授权');
  await p.click('#syncNow');
  await p.click('.awConfirm button:last-child');
  await p.waitForFunction(async () => (await timeTrace.sync.getStatus()).data.authorized);
  await p.waitForFunction(() => document.querySelector('#automatic')?.matches(':enabled'));
  await p.waitForFunction(() => !document.querySelector('#screen').textContent.includes('读取本机记录中'));
  assert.equal(await p.evaluate(() => document.documentElement.dataset.source), 'local');
  assert.equal(await p.textContent('#sourceLabel'), '本机记录');
  await p.waitForFunction(() => document.querySelector('#serviceState').textContent==='已连接');
  assert.equal(JSON.parse(readFileSync(join(profile, 'tray.json'), 'utf8')).sample, false);
  assert.equal(existsSync(join(profile, 'data', 'events.db')), true);

  const automatic = p.locator('#automatic');
  if (!(await automatic.isChecked())) await automatic.click();
  await p.click('[data-minutes="1"]');
  await p.click('#backgroundTab');
  await p.waitForSelector('#background:enabled');
  const background = p.locator('#background');
  if (!(await background.isChecked())) await background.click();
  await p.waitForTimeout(300);
  const prefs = JSON.parse(readFileSync(join(profile, 'sync.json'), 'utf8'));
  assert.equal(prefs.automatic, true);
  assert.equal(prefs.background, true);
  assert.equal(prefs.minutes, 1);

  await p.click('#runtimeTab');
  await p.waitForSelector('#syncNow:enabled');
  await p.click('#syncNow');
  await p.waitForTimeout(100);
  (await socket).write('sync ' + Date.now() + ' manual\njoin\n');
  const status = await p.evaluate(async () => {
    const end = Date.now() + 15000;
    let result;
    while (Date.now() < end) {
      result = await timeTrace.sync.getStatus();
      if (result?.ok && result.data?.sync?.at && !result.data.syncing) return result;
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    return result;
  });
  assert.equal(status.ok, true);
  assert.equal(status.data.syncing, false);
  assert.equal(status.data.sync.ok, true);
  assert.ok(status.data.sync.at);
  await p.waitForFunction(() => document.querySelector('#screen .big'));
  assert.equal(await p.getAttribute('#sourceLabel', 'data-source'), 'local');
  assert.match(await p.textContent('#serviceTime'), /已确认至/);
  const db = new Database(join(profile, 'data', 'events.db'), { readonly: true });
  try {
    const row = db.prepare('SELECT COUNT(*) c, MAX(ts_end) e FROM events').get();
    assert.ok(row.c >= 1);
    assert.ok(Date.parse(row.e) > origin);
  } finally { db.close(); }
  assert.deepEqual(errors, []);
  console.log('干净配置首次使用路径与首次同步通过');
} finally {
  try { await app?.close(); } catch {}
  pipeServer.close();
  aw.close();
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}