// 默认只用合成样本。--copy 仅验证已经生成的桌面副本，原有网页库不在本工具的访问路径中。
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { previewUi } from './preview.mjs';
import { existsSync } from 'node:fs';
import { _electron as electron } from 'playwright';
import Database from 'better-sqlite3';
import { openDb } from '../../src/aw-importer/sync.mjs';
import { hostName } from '../../src/aw-importer/source.mjs';
import { createDataService } from '../../src/data-service.mjs';
import { serveData } from '../../src/web-data.mjs';
import { seed, discardQaSnapshot } from './backup.mjs';
import { preview } from '../../test-support/design.mjs';

const copy = process.argv.includes('--copy');
assert.ok(!process.argv.includes('--sync'),'原型验收仅支持隔离快照');
const id = randomUUID().replaceAll('-', '');
const base = join(process.env.LOCALAPPDATA, 'TimeTrace-QA-' + id);
if (copy) await seed(join(process.env.LOCALAPPDATA,'TimeTrace-Prototype041','data/events.db'),base);
const file = join(base, 'data/events.db');
assert.equal(existsSync(file), copy);
const env = { ...process.env, TIMETRACE_QA: id, TIMETRACE_QA_DATA: '1', TIMETRACE_BENCH: '0' };
const exe = previewUi;
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const today = new Date();
today.setHours(0, 0, 0, 0);
const date = (delta = 0) => {
  const d = new Date(today);
  d.setDate(d.getDate() + delta);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
};
const month = { from: date().slice(0, 8) + '01', to: date(new Date(today.getFullYear(), today.getMonth()+1, 0).getDate() - today.getDate()) };
const week = { from: date(-6), to: date() };
const origin = +today - 60000;
const row = (s, e, app = 'explorer.exe') => ({
  s: origin + s, e: origin + e, data: { app, title: 'SyntheticQA-42' },
});
const windows = [row(0, 70000), row(71000, 105000), row(101000, 125000, 'node.exe')];
const states = [
  { s: origin, e: origin + 125000, data: { status: 'not-afk' } },
  { s: origin + 80000, e: origin + 85000, data: { status: 'afk' } },
];
const activity = { windows: windows.map((w, i) => ({ ...w, id: i + 1 })), states, through: origin + 125000 };
activity.samples = activity.windows;
let reads = 0, offline = false;
const servers = [];
async function listen(handler) {
  const server = createServer(handler);
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

let app, page, db, service, url;
const errors = [];
const matches = (a, b, label) => assert.ok(isDeepStrictEqual(a,b), label + ' 不一致');
const api = (method, input = {}) => page.evaluate(([method, input]) => {
  const [group, name] = method.split('.');
  return window.timeTrace[group][name](input);
}, [method, input]);
const request = (path, body) => page.evaluate(async ([path, body]) => {
  const res = await requestData(path, body && { body: JSON.stringify(body) });
  if (!res.ok) throw Error('desktop ' + res.status);
  return res.json();
}, [path, body]);
async function web(path, body) {
  // 受控副本只在进程内对账，真实数据不启 HTTP 服务。
  if (copy) {
    const args = Object.fromEntries(new URL(path, 'http://localhost').searchParams);
    return path.startsWith('/api/day') ? service.day(args) : service.range(args);
  }
  const res = await fetch(url + path, body && {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  assert.ok(res.ok);
  return res.json();
}
async function compare(path, body) {
  const expected = await web(path, body);
  const result = await request(path, body);
  for (const r of [expected, result]) {
    if (r.sync) r.sync = { at: r.sync.at };
    delete r.iconRevision;
  }
  matches(result, expected, '网页与桌面逐条数据');
  return result;
}
const params = args => new URLSearchParams({ tz, ...args });
async function checkOverview() {
  // 在网页脚本环境和实际渲染窗口分别计算。只断言相等，避免失败时打印私人记录。
  const run = preview();
  const days = await Promise.all([date(), date(-1)].map(d => web('/api/day?' + params({ date:d }))));
  run(`[data, previousDay] = JSON.parse(${JSON.stringify(JSON.stringify(days))});
    sample = false; currentDate = data.date; timeline = dayClock(data);
    if (!previousDay.events.length && !previousDay.sampling?.estimates?.length) previousDay = null;`);
  await page.evaluate(() => loadDay());
  for (const enabled of [false, true]) {
    const expected = JSON.parse(run(`estimateSwitch.checked = ${enabled}; prepare();
      JSON.stringify([minutes, comparison.minutes, comparison.cutoff, coverage, apps.map(a => [a.key, a.m])])`));
    const actual = await page.evaluate(value => {
      const old = estimateSwitch.checked;
      estimateSwitch.checked = value;
      prepare();
      const fields = [minutes, comparison.minutes, comparison.cutoff, coverage, apps.map(a => [a.key, a.m])];
      estimateSwitch.checked = old;
      prepare();
      return fields;
    }, enabled);
    matches(actual, expected, '总时长、昨日同期、覆盖率和排行');
    await page.evaluate(async estimates => {
      const {view,theme,font,skin,motion} = document.documentElement.dataset;
      await timeTrace.desktop.update({view,theme,font,skin,motion,estimates});
    }, enabled);
    {
      const quick = await app.evaluate(async ({app})=>(await app.timeTraceQA.summary()).summary);
      assert.ok(quick.total === Math.round(expected[0]*60000), '速览合计');
      if (quick.delta != null)
        assert.ok(quick.delta === quick.total - Math.round(expected[1]*60000),'昨日同期');
      matches(quick.top.map(a=>[a.key,a.ms]), expected[4].slice(0,5).map(([k,m])=>[k,Math.round(m*60000)]),'速览排行');
      assert.ok(quick.hourly.reduce((a,b)=>a+b,0) === quick.total,'小时分布');
    }
  }
}
async function verify() {
  const day = await compare('/api/day?' + params({ date: date() }));
  assert.ok(day.events.every(event => event.length === 3));
  const prior = await compare('/api/day?' + params({ date: date(-1) }));
  const range = await compare('/api/range?' + params(week));
  const full = await compare('/api/range?' + params(month));
  matches(range.days.at(-1).events, day.events, '单日与七日末日');
  matches(range.days.at(-2).events, prior.events, '前日记录');
  const sum = rows => rows.reduce((n, [s,e]) => n + Math.round(e*60000) - Math.round(s*60000), 0);
  assert.equal(sum(prior.events), Math.round(day.yesterday * 60000));
  assert.equal(day.sync.at, range.sync.at);
  assert.equal(day.sync.at, full.sync.at);
  const confirmed = (await api('sync.getStatus')).data.confirmedThroughMs;
  assert.equal(confirmed, day.sync.at ? Date.parse(day.sync.at) : null);
  await checkOverview();
  if (!copy) {
    assert.equal(sum(day.events), 59000);
    assert.equal(sum(prior.events), 60000);
    assert.equal(day.overlapMs, 4000);
    assert.equal(sum(day.sampling.estimates), 1000);
    const titles = await compare('/api/day?' + params({ date: date(), titles: '1' }));
    assert.ok(titles.events.every(e => e[3] === 'SyntheticQA-42'));
    const hits = await compare('/api/titles', { ...month, tz, query: 'SyntheticQA', app: 'explorer' });
    assert.ok(hits.days.length);
    for (const date of ['2026-03-08', '2026-11-01'])
      await compare('/api/day?' + params({ date, tz: 'America/New_York' }));
  }
  console.log('逐条核对通过，覆盖单日、前日、7 天、自然月、估算开关、确认截止、同期和排行，差异 0 ms');
}

try {
  if (!copy) {
    env.TIMETRACE_QA_AW = await listen((req, res) => {
      assert.equal(req.method, 'GET');
      if (offline) return res.writeHead(503).end();
      const path = new URL(req.url, 'http://localhost').pathname;
      const bucket = kind => 'aw-watcher-' + kind + '_' + hostName;
      if (path.endsWith('/info')) return res.end('{"version":"v0.14.4","hostname":"qa","testing":true}');
      if (path.endsWith('/buckets/')) return res.end(JSON.stringify({ [bucket('window')]: {}, [bucket('afk')]: {} }));
      const isWindow = path.includes('watcher-window');
      // Single-event health probes do not import any rows.
      if (isWindow && new URL(req.url,'http://localhost').searchParams.get('limit') !== '1') reads++;
      const result = (isWindow ? windows : states).map(({ s, e, data }, i) => ({
        id: i + 1, timestamp: new Date(s).toISOString(), duration: (e-s)/1000, data,
      })).reverse();
      setTimeout(() => res.end(JSON.stringify(result)), 40);
    });
    db = openDb(':memory:');
    service = createDataService(db, { read: async () => activity });
    await service.sync();
    url = await listen((req,res) => serveData(req, res, new URL(req.url, 'http://localhost'), service, service.status));
  } else {
    db = new Database(file, { readonly: true, fileMustExist: true });
    service = createDataService(db);
  }

  app = await electron.launch({ executablePath: exe, cwd: tmpdir(), env, timeout: 12000 });
  page = await app.firstWindow({ timeout: 8000 });
  page.setDefaultTimeout(8000);
  page.on('pageerror', () => errors.push('页面异常'));
  page.on('request', req => {
    if (!req.url().startsWith('timetrace://app/') &&
        !(req.resourceType() === 'image' && req.url().startsWith('blob:')))
      errors.push('非本地资源 ' + new URL(req.url()).protocol);
  });
  await page.waitForLoadState();
  if (!copy) {
    await page.waitForFunction(() => !sample && !!data);
    assert.equal((await api('sync.run')).error.code, 'PAUSED');
    assert.equal(reads,0);
    await page.click('#settingsButton');
    await page.click('#runtimeTab');
    await page.waitForSelector('#awOptions');
    assert.equal(await page.locator('#sourceTrigger, #source').count(),0);
    await page.evaluate(async () => {
      await timeTrace.sync.setPreferences({key:'automatic',value:false});
      await timeTrace.sync.control({action:'grant'});
    });
    await page.click('#closeSettings');
    await page.waitForFunction(() => !sample && !!data);
    const both = await Promise.all([api('sync.run'), api('sync.run')]);
    assert.ok(both.every(r => r.ok && r.data.sync.at));
    assert.equal(reads, 1);
    await api('sync.run');
    assert.equal(reads, 2);
    await page.reload();
  }
  await page.waitForFunction(() => !sample && !!data && !offline);
  assert.equal((await api('sync.getStatus')).data.automatic, false);
  assert.equal((await api('records.getDay', { date: date(), timeZone: tz, titles: true })).error.code, 'INVALID_ARGUMENT');
  assert.equal((await api('sync.setPreferences',{key:'startup', value:true})).error.code, 'INVALID_ARGUMENT');
  await verify();
  let icons;
  for (let i = 0; i < 45; i++) {
    icons = (await api('apps.getIcons', { date: date(), timeZone: tz })).data;
    if (!icons.pending) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.ok(icons.items.some(item => item.png.startsWith('iVBOR')));
  await page.evaluate(() => loadAppIcons(request));
  await page.waitForFunction(() => [...document.querySelectorAll('.icon img')].some(img => img.naturalWidth));
  assert.equal((await api('apps.getIcons', {date:date(),timeZone:tz,since:icons.revision})).data.unchanged, true);
  console.log('图标及版本复查通过');
  if (!copy) {
    await page.click('#settingsButton');
    await page.click('#runtimeTab');
    await page.waitForSelector('#awOptions');
    await page.waitForSelector('#serviceOptions');
    assert.ok(await page.isHidden('#startup') && await page.isHidden('#background'));
    await page.click('#automatic');
    await page.waitForFunction(() => !document.querySelector('#automatic').disabled);
    assert.ok(await page.isVisible('#syncMinutes'));
    await page.click('#backgroundTab');
    await page.click('[name=recordMode][value=linked]');
    await page.waitForSelector('#background:enabled');
    assert.ok(await page.isVisible('#background') && await page.isVisible('#desktopBattery') && await page.isDisabled('#desktopBattery'));
    await page.click('#runtimeTab');
    await page.waitForSelector('#automatic:enabled');
    const front = await api('sync.visible');
    assert.ok(front.data.automatic && !front.data.background && front.data.next > Date.now());
    assert.equal(reads, 2); // 手动同步未满一个周期
    await page.click('#automatic');
    await page.waitForFunction(() => !document.querySelector('#automatic').disabled);
    assert.ok(await page.isVisible('#syncMinutes') && await page.isDisabled('#syncMinutes button:first-child'));
    await page.click('#closeSettings');
    await app.evaluate(({app})=>app.timeTraceQA.pause());
    assert.equal((await api('sync.run')).error.code,'PAUSED');
    assert.equal((await api('sync.getStatus')).data.paused,true);
    assert.equal(reads,2);
    await app.evaluate(({app})=>app.timeTraceQA.pause());
    await app.evaluate(({app})=>app.timeTraceQA.sync());
    assert.equal(reads,3);
    offline = true;
    const failed = await api('sync.run');
    assert.equal(failed.data.sync.ok, false);
    await verify();
    console.log('重复同步、并发合并、前台计划、离线回退通过');
  }
  for (const theme of 'abcd') {
    await page.evaluate(theme => workspace.changeTheme(theme), theme);
    for (const key of ['overview','trends','apps','review']) {
      await page.click('#pages [data-page=' + key + ']');
      await page.evaluate(async () => { await workspace.ready; });
      assert.ok(await page.evaluate(key => !sample && !offline && document.documentElement.dataset.page === key &&
        !document.querySelector('[data-reload]') && !!document.querySelector(key === 'overview' ? '#screen .big' :
          key === 'trends' ? '.trends' : key === 'apps' ? '#findProgram' : '#reviewMatches'),key));
    }
  }
  if (!copy) {
    await page.click('#period [data-period=month]');
    await page.click('#reviewPrivate');
    await page.fill('#reviewQuery', 'SyntheticQA');
    await page.waitForSelector('.reviewTitle');
    assert.ok(await page.evaluate(() => !location.href.includes('SyntheticQA') &&
      !JSON.stringify(history.state).includes('SyntheticQA')));
    await page.evaluate(()=>timeTrace.desktop.closeBehavior('tray'));
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close());
    await page.waitForFunction(()=>!reviewPage.privateSearch && !document.querySelector('.reviewTitle'),null,{polling:100});
    await app.evaluate(({app})=>app.timeTraceQA.tray.emit('double-click'));
    await page.click('#pages [data-page=overview]');
    await page.waitForSelector('#screen .big');
    assert.ok(await page.evaluate(() => !reviewPage.privateSearch && !document.querySelector('.reviewTitle')));
    await page.click('#settingsButton');
    await page.click('#runtimeTab');
    await page.waitForSelector('#awOptions');
    assert.equal(await page.locator('#sourceTrigger, #source').count(),0);
    await page.click('#closeSettings');
    await page.evaluate(()=>workspace.source(true));
    assert.equal(await page.evaluate(()=>sample),false);
    assert.equal((await app.evaluate(({app})=>app.timeTraceQA.summary())).sample,false);
    await page.waitForFunction(()=>!sample && !!data && !offline);
    await page.click('#settingsButton');
    await page.click('#backgroundTab');
    await page.evaluate(()=>timeTrace.desktop.update({view:'d',theme:'light',motion:'normal',skin:'auto',font:'normal',estimates:false,memory:'low'}));
    await page.waitForTimeout(150);
    await page.click('#closeSettings');
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close());
    await new Promise(resolve=>setTimeout(resolve,500));
    assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length),0);
    const fresh=app.waitForEvent('window',{timeout:5000});
    await app.evaluate(({app})=>app.timeTraceQA.toggle());
    const q=await fresh;
    await q.waitForSelector('#amount',{timeout:4000});
    const quick=await q.evaluate(async()=> (await quickView.getSummary()).data);
    assert.ok(!quick.sample && quick.summary.total===59000);
    assert.ok(!JSON.stringify(quick).includes('SyntheticQA'));
    await q.click('#close');
    await new Promise(resolve=>setTimeout(resolve,850));
    assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length),0);
    assert.ok(await app.evaluate(({app})=>!app.getAppMetrics().some(p=>p.name==='FocusTrace Data')));
    console.log('标题检索、关窗清理、仅本机记录、无主窗口速览和数据进程回收通过');
  }
  if (copy) await page.evaluate(() => {
    const {view,theme,font,skin,motion} = document.documentElement.dataset;
    return timeTrace.desktop.update({view,theme,font,skin,motion,estimates:estimateSwitch.checked,system:read('theme')==='system'});
  });
  assert.deepEqual(errors, []);
  console.log('四主题 × 四页通过，无外部资源请求');
} finally {
  await app?.close();
  for (const server of servers) server.close();
  await service?.drain();
  db?.close();
  if (copy) discardQaSnapshot(id);
}
