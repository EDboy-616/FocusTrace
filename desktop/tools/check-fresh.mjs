// 无窗口自动同步。默认只有回环模拟服务，所有轮次始终写入随机新建的 QA 库。
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { hostName } from '../../src/aw-importer/source.mjs';
import { openDb } from '../../src/aw-importer/sync.mjs';
import { seed, discardQaSnapshot } from './backup.mjs';

class Failure extends Error {}
function check(ok, message) { if (!ok) throw new Failure(message); }
const args = process.argv.slice(2);
const live = args.includes('--live-copy');
const rounds = args.includes('--once') ? 1 : Number(args.find(a => a.startsWith('--rounds='))?.slice(9) ?? 3);
const id = randomUUID().replaceAll('-', '');
const dir = join(process.env.LOCALAPPDATA, 'TimeTrace-QA-' + id);
const file = join(dir, 'data/events.db');
const json = name => JSON.parse(readFileSync(join(dir, name), 'utf8'));
const counter = fileURLToPath(new URL('fresh-memory.ps1', import.meta.url));
const iso = ms => new Date(ms).toISOString();

async function mockService() {
  const window = 'aw-watcher-window_' + hostName, afk = 'aw-watcher-afk_' + hostName;
  const data = { origin: Date.now() - 32000, cuts: [], states: 0, errors: 0 };
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    function reject() { data.errors++; res.writeHead(400).end(); }
    if (req.method !== 'GET') return reject();
    const path = decodeURIComponent(url.pathname);
    if (path === '/api/0/info') return res.end('{"version":"v0.14.4","hostname":"qa","testing":true}');
    if (path === '/api/0/buckets/') return res.end(JSON.stringify({ [window]: {}, [afk]: {} }));
    const focused = path === '/api/0/buckets/' + window + '/events';
    if (!focused && path !== '/api/0/buckets/' + afk + '/events') return reject();
    if (focused) data.cuts.push(Math.min(Date.now() - 2000, Date.parse(url.searchParams.get('end'))));
    else data.states++;
    // 同一事件不断续写，用完全相同的截止时间返回窗口与活跃状态。
    const start = Math.max(data.origin, Date.parse(url.searchParams.get('start')));
    const end = Math.min(data.cuts.at(-1), Date.parse(url.searchParams.get('end')));
    if (!Number.isFinite(start) || !Number.isFinite(end)) return reject();
    res.end(JSON.stringify(start < end ? [{
      id: 1, timestamp: iso(start), duration: (end - start) / 1000,
      data: focused ? { app:'synthetic.exe' } : { status:'not-afk' },
    }] : []));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { data, server, address: 'http://127.0.0.1:' + server.address().port };
}

async function prepare() {
  check(args.every(a => /^(--live-copy|--once|--rounds=\d+)$/.test(a)) &&
    Number.isInteger(rounds) && rounds >= 1 && rounds <= 30, '参数应为 --once 或 --rounds=1 至 30，可选 --live-copy');
  mkdirSync(dir);
  if (live) {
    // 固定来源。拒绝链接，不允许从参数、环境变量选择其他数据库。
    const source = join(process.env.LOCALAPPDATA, 'TimeTrace-Prototype041');
    const original = join(source, 'data/events.db');
    await seed(original, dir);
  } else openDb(file).close();
  writeFileSync(join(dir, 'sync.json'), JSON.stringify({ minutes:1, automatic:true, background:true, battery:true }), { flag:'wx' });
}

function events() {
  const path = join(dir,'fresh.jsonl');
  if (!existsSync(path)) return [];
  return readFileSync(path,'utf8').split('\n').filter(line => line.trimEnd().endsWith('}')).map(line => JSON.parse(line));
}

// Read the same upper bound immediately after commit. Log ages only, never events.
async function latestAvailable(until, through) {
  process.env.AW_BASE='http://127.0.0.1:5600';
  const {watchers}=await import('../../src/aw-importer/source.mjs?fresh-check');
  const sources=await watchers();
  const stop=Date.parse(until);
  const endpoints=await Promise.all(sources.map(async get=>{
    const rows=await get({limit:8,end:until});
    if(!rows.length) return null;
    return Math.min(stop,Math.max(...rows.map(r=>Date.parse(r.timestamp)+Math.floor(r.duration*1000))));
  }));
  if (!endpoints.every(Number.isFinite)) return {noEndpoint:true};
  return {windowAgeMs:stop-endpoints[0],idleStateAgeMs:stop-endpoints[1],
    behindAvailableMs:Math.max(0,Math.min(...endpoints)-through)};
}

async function verify(index, mock, last, start, end) {
  check(start.event === 'start' && end.event === 'finish' && start.pid === end.pid && end.at >= start.at,
    '数据任务开始与完成事件不匹配');
  const prefs = json('sync.json');
  check(Number.isSafeInteger(prefs.lastStart) && prefs.lastSync?.ok === true, '同步状态未成功保存');
  const delta = last && prefs.lastStart - last.start;
  if (last) check(delta >= 59900 && delta < 65000, '后台任务未按一分钟间隔执行');
  const db = new Database(file, { readonly:true, fileMustExist:true });
  try {
    db.pragma('query_only = ON');
    const cutoff = db.prepare("SELECT value FROM sync_state WHERE key='confirmed_until'").get()?.value;
    check(cutoff && cutoff === prefs.lastSync.at, '数据库确认时间与最新同步状态不符');
    const through = Date.parse(cutoff);
    const age = end.at - through;
    check(age >= 0 && (!last || through >= last.through), '确认时间无效或倒退');
    if (mock) {
      const row = db.prepare('SELECT count(*) AS n, min(ts_start) AS first, max(ts_end) AS last FROM events').get();
      check(mock.errors === 0 && mock.cuts.length === index && mock.states === index,
        '模拟源收到不支持的方法或出现重复同步');
      check(row.n === 1 && Date.parse(row.first) === mock.origin && Date.parse(row.last) === through &&
        through === mock.cuts[index-1] && through - mock.origin >= 30000, '时长、去重或同步截止错误');
      check(age >= 2000 && age < 5000, '本轮确认的模拟数据未及时更新');
    }
    const latest=live ? await latestAvailable(
      db.prepare("SELECT value FROM sync_state WHERE key='reconciled_until'").get()?.value,through) : {};
    console.log(JSON.stringify({ ...latest,round:index, intervalMs:delta ?? null, jobMs:end.ms, lagAtFinishMs:age,
      priorLagBeforeRefreshMs:last ? end.at - last.through : null,
      syntheticTotalMs:mock ? through - mock.origin : undefined }));
    return { start:prefs.lastStart, through };
  } finally { db.close(); }
}

function memory(jobs) {
  const samples = json('fresh-samples.json');
  check(samples.length > 3 && samples.every(s => s.host > 0 && !s.visible), '出现可见窗口或缺少工作集样本');
  check(!existsSync(join(dir,'native.jsonl')), '检测到界面启动');
  check(samples.at(-1).children.length === 0, '任务结束后仍有子进程');
  const covered = jobs.filter(job => samples.some(s => s.jobs > 0 && s.children.includes(job.pid)));
  check(covered.length === jobs.length, '未捕获到全部后台任务，请复测峰值');
  const span = samples.at(-1).at - samples[0].at;
  const mib = n => +(n / 1048576).toFixed(3);
  // 空闲与执行时采样密度不同，按相邻样本的时间跨度加权。
  const avg = (read, rows = samples) => mib(rows.slice(1).reduce((sum, s, i) => sum +
    (s.at - rows[i].at) * (read(s) + read(rows[i])) / 2, 0) / (rows.at(-1).at - rows[0].at));
  const peak = read => mib(samples.reduce((n,s) => Math.max(n,read(s)),0));
  const app = s => s.host + s.jobs, total = s => app(s) + s.aw;
  const summary = { spanMs:span, samples:samples.length, withJobs:samples.filter(s=>s.jobs>0).length,
    hostAvgMiB:avg(s=>s.host), appAvgMiB:avg(app), appPeakMiB:peak(app), commitAvgMiB:avg(s=>s.commit),
    awAvgMiB:avg(s=>s.aw), combinedAvgMiB:avg(total), combinedPeakMiB:peak(total) };
  // 额外排除首次启动，以第一轮和最后一轮释放后的时刻为界，比较完整分钟周期。
  if (jobs.length > 1) {
    const released = job => samples.findIndex(s => s.at >= job.at && s.children.length === 0);
    const steady = samples.slice(released(jobs[0]), released(jobs.at(-1))+1);
    check(steady.length > 1, '未捕获到完整同步周期');
    summary.steadySpanMs = steady.at(-1).at - steady[0].at;
    summary.steadyAppMiB = avg(app,steady);
    summary.steadyCombinedMiB = avg(total,steady);
  }
  const cost = json('fresh-cost.json');
  const runs = cost.processes.filter(p=>p.role==='job');
  check(cost.spanMs > 0 && jobs.every(job => runs.some(p=>p.pid===job.pid)) && runs.length===jobs.length,
    '未完整记录每个数据任务的 CPU 和写入计数');
  // 含启动/退出和 QA 事件日志，进程写入量包括管道等非磁盘写入。
  summary.cpuMs = cost.cpuMs;
  summary.oneCorePercent = +(100*cost.cpuMs/cost.spanMs).toFixed(4);
  summary.writeBytes = cost.writeBytes;
  summary.workerMeanMs = +(runs.reduce((n,p)=>n+p.durationMs,0)/runs.length).toFixed(1);
  console.log(JSON.stringify(summary));
}

async function run() {
  await prepare();
  const mock = live ? null : await mockService();
  const base = mock?.address ?? 'http://127.0.0.1:5600';
  const env = { ...process.env, TIMETRACE_QA:id, TIMETRACE_QA_DATA:'1', TIMETRACE_QA_AW:base,
    TIMETRACE_BENCH:'0', TIMETRACE_IDLE_BENCH:'0', AW_BASE:base };
  const child = spawn('pwsh', ['-NoProfile','-File',counter,'-Identity',id,'-Rounds',String(rounds),
    '-DriverId',String(process.pid)], { env, windowsHide:true, stdio:'ignore' });
  const finished = once(child,'close').then(([code])=>code).catch(()=>-1);
  console.log('QA',id,live?'隔离快照':'合成库',rounds,'轮');
  const jobs = [];
  try {
    let last;
    for (let i=1; i<=rounds; i++) {
      const deadline = Date.now() + (i===1 ? 40000 : 90000);
      for (;;) {
        check(child.exitCode === null && child.pid, '采样脚本或托盘提前退出');
        const list = events();
        check(!list.some(e => e.event === 'error'), '后台数据进程未能完成同步');
        check(list.length <= 2*i, '检测到额外数据任务');
        if (list.length === 2*i) {
          last = await verify(i,mock?.data,last,list.at(-2),list.at(-1));
          jobs.push(list.at(-2));
          break;
        }
        check(Date.now() < deadline, '等待后台同步超时');
        await wait(100);
      }
    }
    await wait(850);
    check(events().length === rounds*2, '任务结束后发生重复同步');
  } finally {
    writeFileSync(join(dir,'fresh.stop'),'');
    await finished;
    mock?.server.close();
  }
  check(await finished === 0, '无法完成采样或退出 QA 托盘');
  try { memory(jobs); } finally { if (live) discardQaSnapshot(id); }
}

run().catch(error => {
  // 避免意外输出数据库路径、标题、应用名及 API 响应。
  console.error(error instanceof Failure ? error.message : '后台验证未完成，请检查隔离库和测试程序');
  process.exitCode = 1;
});
