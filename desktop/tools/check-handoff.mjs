// 用真实时钟检查 Rust 托盘、无窗口任务和 Electron 之间的调度交接。只允许随机新库和模拟 GET。
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { hostName } from '../../src/aw-importer/source.mjs';
import { openDb } from '../../src/aw-importer/sync.mjs';

const id = randomUUID().replaceAll('-', '');
const dir = join(process.env.LOCALAPPDATA, 'TimeTrace-QA-' + id);
const dbFile = join(dir, 'data/events.db');
const settings = join(dir, 'sync.json');
const script = fileURLToPath(new URL('handoff-host.ps1', import.meta.url));
const iso = ms => new Date(ms).toISOString();
const prefs = () => JSON.parse(readFileSync(settings, 'utf8'));
class Failure extends Error {}
function check(ok, message) { if (!ok) throw new Failure(message); }
function events(name = 'native') {
  const path = join(dir, name + '.jsonl');
  if (!existsSync(path)) return [];
  const lines = readFileSync(path, 'utf8').split('\n');
  const entries = lines.slice(0,-1).map(line => JSON.parse(line));
  check(!entries.some(e => e.event === 'error'), name + ' 报告错误');
  return entries;
}

// 同一条前台记录持续增长。先暂停响应，待测试确认用户点击或已看到旧值再放行。
function mockService() {
  const win = 'aw-watcher-window_' + hostName, afk = 'aw-watcher-afk_' + hostName;
  const mock = { calls:0, cuts:[], states:0, offline:false, failures:0, invalid:0 };
  let gate;
  mock.hold = () => { gate = new Promise(resolve => { mock.release = resolve; }); };
  mock.server = createServer(async (req, res) => {
    const reject = () => { mock.invalid++; res.writeHead(400).end(); };
    if (req.method !== 'GET') return reject();
    const url = new URL(req.url, 'http://127.0.0.1');
    const path = decodeURIComponent(url.pathname);
    if (path === '/api/0/info' && !req.headers['x-focustrace-check']) mock.calls++;
    if (mock.offline && ['/api/0/info','/api/1/info'].includes(path)) {
      if (path === '/api/0/info' && !req.headers['x-focustrace-check']) mock.failures++;
      return res.writeHead(503).end();
    }
    if (path === '/api/0/info') return res.end('{"version":"v0.14.4","hostname":"qa","testing":true}');
    if (path === '/api/0/buckets/') return res.end(JSON.stringify({[win]:{}, [afk]:{}}));
    const focus = path === '/api/0/buckets/' + win + '/events';
    if (!focus && path !== '/api/0/buckets/' + afk + '/events') return reject();
    const end = Date.parse(url.searchParams.get('end')) - 2000;
    mock.origin ??= end - 58000;
    if (!Number.isFinite(end) || Date.parse(url.searchParams.get('start')) > mock.origin) return reject();
    if (focus) {
      mock.cuts.push(end);
      await gate;
    } else {
      if (end !== mock.cuts.at(-1)) return reject();
      mock.states++;
    }
    res.end(JSON.stringify([{ id:1, timestamp:iso(mock.origin), duration:(end - mock.origin)/1000,
      data:focus ? { app:'synthetic.exe' } : { status:'not-afk' } }]));
  });
  return mock;
}

function verify(mock, calls, jobs, success = true) {
  const {lastStart, lastSync} = prefs();
  const through = mock.cuts.at(-1);
  check(Number.isSafeInteger(lastStart) && lastSync?.ok === success && lastSync.at === iso(through),
    '同步状态或确认截止不一致');
  check(mock.calls === calls && !mock.invalid && mock.states === mock.cuts.length &&
    mock.cuts.length + mock.failures === calls, '同一轮重复同步或模拟接口调用异常');
  const log = events('fresh');
  check(log.length === 2*jobs && log.every((e,i) => i%2 ? e.event === 'finish' &&
    e.pid === log[i-1].pid : e.event === 'start'), '无窗口任务次数或状态不符');
  const db = new Database(dbFile, {readonly:true, fileMustExist:true});
  try {
    const row = db.prepare('SELECT count(*) AS n, min(ts_start) AS first, max(ts_end) AS last FROM events').get();
    const cutoff = db.prepare("SELECT value FROM sync_state WHERE key='confirmed_until'").get();
    check(row.n === 1 && row.first === iso(mock.origin) && row.last === iso(through) &&
      cutoff?.value === row.last, '记录发生重复、截断或确认截止与数据库不一致');
  } finally { db.close(); }
  return { lastStart, through };
}

// 检查实际呈现的文本，不用额外的摘要查询替代画面验证。
function rendered(mock, entry, through, offline) {
  const stamp = new Date(through), now = new Date(entry.at);
  const prefix = stamp.toDateString() === now.toDateString() ? '' : (stamp.getMonth()+1)+'/'+stamp.getDate()+' ';
  const time = stamp.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const ms = Math.max(0, through - Math.max(mock.origin, now.setHours(0,0,0,0)));
  const amount = ms && ms < 60000 ? Math.round(ms/1000)+'秒' : Math.round(ms/60000)+'分';
  return entry.amount === amount && entry.state === (offline ? '离线 · ' : '更新到 ') + prefix + time;
}

// Attach the packaged UI to a test parent without creating any visible windows.
// A late command crossing suspend must be rejected even before the next policy.
async function checkPowerPipe(env) {
  const {createServer} = await import('node:net');
  const {_electron} = await import('playwright');
  const {previewUi} = await import('./preview.mjs');
  const pipe = '\\\\.\\pipe\\TimeTrace-041-'+process.pid+'-'+Date.now();
  let client, app;
  const answers = [];
  const server = createServer(socket=>{
    client = socket;
    socket.on('error',()=>{});
    createInterface({input:socket}).on('line',line=>answers.push(line));
  });
  server.listen(pipe);
  await once(server,'listening');
  const expect = async predicate=>{
    for (let i=0;i<160;i++) {
      while (answers.length) if (predicate(answers.shift())) return;
      await wait(25);
    }
    throw new Failure('界面进程没有按电源通知更新排期');
  };
  const policy = blocked=>expect(line=>line.startsWith('policy ') &&
    JSON.parse(line.slice(7)).blocked===blocked);
  try {
    app = await _electron.launch({executablePath:previewUi,cwd:dir,timeout:10000,
      env:{...env,TIMETRACE_RESIDENT_PIPE:pipe,TIMETRACE_INITIAL:'1 '+Date.now()+' dismiss'}});
    await policy(false);
    client.write('system suspend ac\nsync '+Date.now()+' auto\n');
    await policy(true);
    await expect(line=>line==='skipped');
    client.write('system source battery\n');
    await policy(true);
    client.write('system wake battery\n');
    await policy(false);
    client.write('system clock ac\n');
    await policy(false);
    check(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length===0),'电源通知唤起了窗口');
    console.log('打包界面收到睡眠、供电、唤醒、时间变化消息，拒绝迟到任务，全程零窗口');
  } finally {
    client?.destroy();
    server.close();
    await app?.close().catch(()=>{});
  }
}

async function run() {
  const stalled = process.argv.length === 3 && process.argv[2]==='--stall';
  const windowed = process.argv.length === 3 && process.argv[2]==='--window';
  const menu = process.argv.length === 3 && process.argv[2]==='--menu';
  const restart = process.argv.length === 3 && process.argv[2]==='--restart';
  const power = process.argv.length === 3 && process.argv[2]==='--power';
  check(power || restart || stalled || windowed || menu || process.argv.length === 2, '该测试不接受外部数据库或服务参数');
  mkdirSync(dir);
  // 已有库和托盘配置的隔离档案须明确选择本机记录，才能沿用原有读取授权。
  writeFileSync(join(dir,'tray.json'),JSON.stringify({closeAction:'tray',sample:false}));
  openDb(dbFile).close();
  const initial = {automatic:true, background:!windowed, battery:true, minutes:1};
  if (menu) initial.automatic = false;
  if (power) Object.assign(initial,{battery:false,lastStart:Date.now()});
  if (windowed) initial.lastStart = Date.now()-48000;
  writeFileSync(settings, JSON.stringify(initial), {flag:'wx'});
  const mock = mockService();
  mock.hold();
  mock.server.listen(0,'127.0.0.1');
  await once(mock.server,'listening');
  const base = 'http://127.0.0.1:' + mock.server.address().port;
  const env = { ...process.env, TIMETRACE_QA:id, TIMETRACE_QA_DATA:'1', TIMETRACE_QA_HANDOFF:'1',
    TIMETRACE_QA_AW:base, AW_BASE:base, TIMETRACE_BENCH:'0', TIMETRACE_IDLE_BENCH:'0' };
  delete env.ELECTRON_RUN_AS_NODE;
  const driver = spawn('pwsh',['-NoProfile','-File',script,'-Identity',id],{env, windowsHide:true, stdio:'pipe'});
  const done = once(driver,'close').then(([code])=>code).catch(()=>-1);
  const replies = [];
  createInterface({input:driver.stdout}).on('line',line=>replies.push(line));
  driver.stderr.resume();
  driver.stdin.on('error',()=>{}); // 提前结束由退出码和等待超时统一处理。
  async function until(fn, label, timeout = 10000) {
    const due = Date.now()+timeout;
    for (;;) {
      check(driver.exitCode === null && driver.pid, '测试驱动提前退出，阶段 ' + label);
      const result = fn();
      if (result) return result;
      check(Date.now() < due, '等待超时，阶段 ' + label);
      await wait(35);
    }
  }
  async function send(key) {
    driver.stdin.write(key+'\n');
    check(await until(()=>replies.shift(), '托盘命令') === 'ok', '测试命令未送达');
  }
  const event = (from,name,match = ()=>true) => until(() =>
    events().slice(from).find(e=>e.event===name && match(e)),name);
  const card = (from, through, offline = false) =>
    event(from,'quick-state',e=>rendered(mock,e,through,offline));
  async function retire(from, main = false) {
    await send(main ? 4 : 3);
    const closed = await event(from,main?'closed-main':'closed-card');
    const exit = await event(from,'exit');
    check(closed.pid === exit.pid && exit.at >= closed.at, '界面未按顺序退出');
    const list = events().slice(from).flatMap(e=>[e.pid,...(e.processes || [])]);
    await send('retired '+[...new Set(list)].join(' '));
  }
  const afterCooldown = start => wait(Math.max(0,start+15300-Date.now()));
  try {
    console.log('QA',id,'模拟同步交接');
    check(await until(()=>replies.shift(),'启动托盘',18000)==='ready','托盘未就绪');
    if (power) {
      await powerCycle();
    } else if (restart) {
      await until(()=>mock.cuts.length===1,'旧托盘任务等待响应');
      const dirty=join(dir,'data/writer.dirty');
      check(existsSync(dirty),'任务没有持有写入标记');
      await send('restart');
      await wait(650);
      check(mock.calls===1 && events('fresh').length===1,'新托盘与旧任务同时同步');
      mock.release();
      await until(()=>events('fresh').length===2 && !existsSync(dirty),'交接完成');
      await wait(550);
      verify(mock,1,1);
      check(!events().length,'重启意外打开窗口');
      await send(16);
      await until(()=>events('fresh').length===4 && !existsSync(dirty),'重启后手动更新');
      const next=verify(mock,2,2);
      const summary=join(dir,'data/summary.json');
      check(existsSync(summary),'无窗口同步未生成速览摘要');
      await send(1);
      await card(0,next.through);
      await event(0,'summary-cache');
      await retire(0);
      const from=events().length;
      writeFileSync(summary,'{');
      await send(1);
      await card(from,next.through);
      check(!events().slice(from).some(e=>e.event==='summary-cache'),'误用损坏的缓存');
      await retire(from);
      verify(mock,2,2);
      console.log('速览冷启动命中无标题摘要，损坏后回查快照，显示的时间与截止一致');
      console.log('托盘异常重启时等待旧任务，未重复取数或写入，后续手动同步通过');
    } else if (menu) {
      const flag=join(dir,'paused.json');
      const paused=()=>existsSync(flag) && JSON.parse(readFileSync(flag,'utf8'));
      const toggle=async value=>{
        await send(value ? 17 : 18);
        await until(()=>existsSync(flag) && paused()===value,'菜单暂停状态');
      };
      await toggle(true);
      await send(16);
      await wait(450);
      check(mock.calls===0 && !events().length,'暂停时响应了立即同步');
      await toggle(false);
      await send(16);
      await until(()=>mock.cuts.length===1,'关闭自动同步时无窗口手动更新');
      await send(16);
      await toggle(true);
      mock.release();
      await until(()=>events('fresh').length===2,'暂停前任务收尾');
      verify(mock,1,1);
      check(!events().length && paused(),'手动同步唤醒了界面或丢失暂停状态');
      await send(7);
      await event(0,'main');
      await send(16);
      await wait(500);
      check(mock.calls===1,'暂停未保留到主窗口');
      await toggle(false);
      await until(()=>JSON.parse(readFileSync(join(dir,'tray.json'),'utf8')).paused===false,'窗口恢复');
      await send(16);
      await until(()=>mock.cuts.length===2 && prefs().lastSync?.at===iso(mock.cuts[1]),'有窗口时手动更新');
      verify(mock,2,1);
      await toggle(true);
      await until(()=>JSON.parse(readFileSync(join(dir,'tray.json'),'utf8')).paused===true,'窗口暂停');
      await retire(0,true);
      check(paused() && !prefs().automatic,'窗口销毁后丢失暂停或改变了自动设置');
      writeFileSync(settings,JSON.stringify({...prefs(),automatic:true,lastStart:Date.now()-65000}));
      await toggle(false);
      await until(()=>events('fresh').length===4,'恢复已到期自动同步');
      verify(mock,3,2);
      check(!paused() && prefs().automatic,'恢复未保留原有偏好');
      console.log('托盘三项命令通过，暂停跨窗口、在途收尾、手动合并、关闭自动时手动同步、恢复到期补一次');
    } else if (windowed) {
      await send(7);
      await event(0,'main');
      await send(13);
      const hidden = await event(0,'minimized');
      check(events().filter(e=>e.event==='policy').at(-1)?.visible===false,'最小化未通知排期');
      check(hidden.at < initial.lastStart + 60000, '测试启动过慢，未能在到期前最小化');
      await wait(Math.max(0,initial.lastStart+61000-Date.now()));
      check(mock.calls===0, '仅前台模式最小化时不应同步');
      await send(7);
      await until(()=>mock.cuts.length===1,'恢复主窗口后补同步');
      await send(14);
      await wait(350);
      check(!events().some(e=>e.event==='sync-now') && mock.calls===1,'手动请求没有等待同一项任务');
      mock.release();
      await event(0,'sync-now');
      const first = verify(mock,1,0);
      await send(15);
      await event(0,'background-on');
      check(prefs().background===true,'未保存后台同步偏好');
      const from = events().length;
      await send(13);
      await event(from,'minimized');
      mock.hold();
      await until(()=>mock.cuts.length===2,'最小化时 Rust 定时任务',65000);
      await send(7);
      await send(4);
      await event(from,'closed-main');
      await wait(2200);
      check(!events().some(e=>e.event==='exit') && mock.calls===2,'关窗打断了在途任务或唤醒触发了重复请求');
      mock.release();
      await event(from,'exit');
      const second=verify(mock,2,0);
      const elapsed=second.lastStart-first.lastStart;
      check(elapsed>=60000 && elapsed<65000,'切换偏好后没有沿用同一截止时间');
      const reopened = events().length;
      await send(7);
      await event(reopened,'main');
      await send(14);
      await event(reopened,'sync-now');
      await retire(reopened,true);
      check(verify(mock,3,0).through>second.through,'手动立即同步未触发新任务');
      console.log('前台限制、恢复补同步、手动合并、后台开关、最小化定时、关窗收尾与主动同步通过，间隔',elapsed,'ms');
    } else await background();
  } finally {
    mock.release();
    driver.stdin.end();
    await done;
    mock.server.close();
  }
  check(await done===0,'托盘未正常退出');
  if (power) await checkPowerPipe(env);

  async function powerCycle() {
    const signal = async (...keys) => { for (const key of keys) await send(key); };
    const due = (battery=false) => writeFileSync(settings,JSON.stringify({
      ...prefs(), battery, lastStart:Date.now()-3*3600000,
    }));
    async function quiet(n, label) {
      await wait(500);
      check(mock.calls===n && events('fresh').length===2*n && !events().length,label);
    }
    async function finished(n) {
      await until(()=>events('fresh').length===2*n && !existsSync(join(dir,'data/writer.dirty')),'完成后台任务 '+n);
      await quiet(n,'重复启动或意外创建界面');
      verify(mock,n,n);
    }
    await signal('login','login');
    await quiet(0,'登录启动时出现窗口或过早同步');
    console.log('静默登录启动与两次重复启动通过，保持原托盘、无界面和数据子进程');
    await signal('sleep',20);
    due();
    await signal('clock','due','source',16);
    await quiet(0,'睡眠时未阻止计时、供电变化或手动更新');
    await signal(19,'source','wake','resume','due');
    await quiet(0,'禁止电池后台同步时误触发任务');
    await signal(20,'source');
    await until(()=>mock.cuts.length===1,'恢复接电后执行到期任务');
    await signal('sleep','wake','resume','source','clock','due');
    await wait(250);
    check(mock.calls===1,'在途唤醒启动了额外的任务');
    mock.release();
    await finished(1);
    console.log('睡眠拦截、禁止电池后台更新、模拟接电补查与在途唤醒合并通过');
    await signal('sleep',19,'source');
    due(true);
    await signal('clock','due');
    await quiet(1,'允许电池更新时越过睡眠限制');
    await signal('wake','resume','due','clock');
    await finished(2);
    console.log('允许电池后台更新时，跨过多轮到期仅补一次');
    await send(17);
    await until(()=>existsSync(join(dir,'paused.json')) && JSON.parse(readFileSync(join(dir,'paused.json'),'utf8')),'暂停落盘');
    due();
    await signal('restart','login','sleep','wake','resume','clock','source');
    await quiet(2,'暂停在重启和唤醒后失效');
    // No override after restart. Check the OS power source before expecting a run.
    driver.stdin.write('line-status\n');
    const source = await until(()=>replies.shift(),'读取系统供电状态');
    check(['Online','Offline'].includes(source),'无法确认 Windows 供电状态');
    await send(18);
    if (source==='Offline') {
      await quiet(2,'实机电池模式下未遵守后台限制');
      due(true);
      await send('source');
    }
    await finished(3);
    console.log('暂停跨托盘重启与唤醒保留，实机供电策略通过，Windows 电源状态',source);
  }

  async function background() {
    await until(()=>mock.cuts.length,'首轮无窗口任务');
    await send(1);
    await wait(300);
    check(events('fresh').length===1 && mock.calls===1 && !events().length, '后台任务尚未完成就启动第二项任务');
    if (stalled) {
      // 不释放已在进行的 GET，验证超时只影响读取，托盘仍能响应排队的点击。
      const shown = await event(0,'quick');
      await event(0,'quick-state', e=>e.state==='离线');
      const job = events('fresh');
      check(job.length === 2 && job[1].event === 'finish' && job[1].ms >= 4900 && job[1].ms < 7500 &&
        shown.at >= job[1].at && shown.at-job[1].at < 3000 && mock.calls===1, '超时后未及时让出界面');
      check(prefs().lastSync?.ok===false && prefs().lastSync.at===null,'超时误报已更新');
      await retire(0);
      const db = new Database(dbFile, {readonly:true,fileMustExist:true});
      try {
        check(db.prepare('SELECT count(*) AS n FROM events').get().n===0 &&
          !db.prepare("SELECT 1 FROM sync_state WHERE key='confirmed_until'").get(),'超时错误推进了记录');
      } finally { db.close(); }
      console.log('超时后打开速览并显示离线，确认截止未变化。后台等待',job[1].ms,'ms');
    } else {
      mock.release();
      await event(0,'quick');
      await card(0,mock.cuts[0]);
      await send(10);
      await event(0,'overview');
      await retire(0,true);
      const first = verify(mock,1,1);
      console.log('后台同步过程中点击，速览和总览共用本轮结果，界面已退出');

      await afterCooldown(first.lastStart);
      let from = events().length;
      mock.hold();
      await send(1);
      await until(()=>mock.cuts.length===2,'打开速览主动更新');
      const before = await card(from,first.through);
      mock.release();
      const after = await card(from,mock.cuts[1]);
      check(before.pid===after.pid && after.amount!==before.amount,'速览未原地更新');
      await retire(from);
      const second = verify(mock,2,1);
      const delta = second.lastStart-first.lastStart;
      check(delta>=15000 && delta<60000,'主动更新未在一分钟到期前执行');
      console.log('速览先显示上次记录，再原地更新，距上轮',delta,'ms');

      from = events().length;
      await until(()=>events('fresh').length===4,'一分钟后台任务',72000);
      check(events().length===from,'无窗口同步意外唤起了界面');
      const scheduled = verify(mock,3,2);
      const interval = scheduled.lastStart-second.lastStart;
      check(interval>=59900 && interval<65000 && scheduled.through>second.through,
        '后台没有从上次主动更新重新计算间隔');
      console.log('界面退出后按时完成一次后台更新，间隔',interval,'ms');

      await afterCooldown(scheduled.lastStart);
      mock.offline = true;
      await send(7);
      await event(from,'main');
      await until(()=>prefs().lastSync?.ok===false,'前台离线');
      const failed = verify(mock,4,2,false);
      check(mock.failures===1 && failed.through===scheduled.through,'离线时改变了确认截止');
      await send(1);
      await card(from,scheduled.through,true);
      await send(3);
      await event(from,'closed-card');
      await retire(from,true);
      verify(mock,4,2,false);
      console.log('断线时保留上次记录，主窗口与速览未重复请求');

      mock.offline = false;
      mock.hold();
      await afterCooldown(failed.lastStart);
      from = events().length;
      await send(1);
      await until(()=>mock.cuts.length===4,'恢复连接');
      await card(from,failed.through,true);
      mock.release();
      await card(from,mock.cuts[3]);
      await retire(from);
      const recovered = verify(mock,5,2);
      check(recovered.through>scheduled.through,'恢复后数据未推进');
      console.log('重连后速览、记录时长与最新确认截止一致，5 次任务含 1 次模拟断线');
    }
  }
}

run().catch(error=>{
  console.error(error instanceof Failure ? error.message : '未能完成交接验证，请检查测试程序');
  process.exitCode=1;
});
