const { utilityProcess } = require('electron');
const { join } = require('node:path');
const { writeFileSync, renameSync } = require('node:fs');
const { readSummary } = require('../workers/summary-cache.cjs');
const { read } = require('./layout.cjs');
const exit = require('./exit.cjs');

module.exports = function createDesktopData({ profile, config, root, helper, contract, testing, visible, completed, changed, powerMonitor, resident }) {
  const { ok, error } = contract;
  let draining, opening, paused = false;
  let child, serial = 0, closing = false;
  const requests = new Map();

  function launch() {
    const env = { ...process.env };
    // 自动化环境必须显式提供模拟服务地址，缺省不访问本机 AW。
    if (testing) env.AW_BASE = process.env.TIMETRACE_QA_AW || 'http://127.0.0.1:0';
    const worker = utilityProcess.fork(join(__dirname, '../workers/data.cjs'), [root, profile, helper, config],
      { env, serviceName: 'TimeTrace Data', stdio: 'ignore' });
    worker.on('message', ({ id, result }) => {
      requests.get(id)?.(result);
    });
    worker.once('exit', () => {
      child = null;
      for (const resolve of requests.values()) resolve(error('DATA_UNAVAILABLE'));
      requests.clear();
    });
    return worker;
  }
  async function call(method, input = {}) {
    if (draining) await draining;
    if (closing || requests.size >= 64) return error('UNAVAILABLE');
    try { child ??= launch(); } catch { return error('DATA_UNAVAILABLE'); }
    const id = ++serial;
    return new Promise(resolve => {
      const finish = result => {
        clearTimeout(timer);
        requests.delete(id);
        resolve(result);
      };
      const slow = ['sync.run', 'storage.backup', 'storage.verifyBackup', 'storage.restore'].includes(method);
      const timer = setTimeout(() => finish(error('TIMEOUT')), slow ? 90000 : 20000);
      requests.set(id, finish);
      try { child.postMessage({ id, method, input }); }
      catch { finish(error('DATA_UNAVAILABLE')); }
    });
  }

  const path = join(config, 'sync.json');
  const prefs = read(path);
  let battery = prefs?.battery === true, onBattery = powerMonitor.isOnBatteryPower();
  let demo = true, sleeping = false, notifying = false;
  let last = resident ? prefs?.lastSync : undefined;
  const {access,setAccess} = require('../workers/access.cjs');
  let token = access(config, profile);
  const enabled = () => !!token && !paused && !sleeping && !demo && !closing;
  const follows = () => !!resident && read(join(config,'tray.json'))?.exitMode === 'linked';
  const monitor = require('./monitor.cjs')({root,testing,enabled,changed,
    follow: () => follows() ? resident.startLinked() : null,
    automatic: () => plan.status().automatic,
    recover() {
      if (enabled() && visible() && !plan.status().syncing) plan.run();
    },
  });
  function persist({automatic, background, minutes} = plan.status(), allow = battery) {
    const lastStart = resident ? plan.lastStart() : undefined;
    writeFileSync(path + '.tmp', JSON.stringify({automatic,background,minutes,battery:allow,lastStart,lastSync:resident ? last : undefined}));
    renameSync(path + '.tmp', path);
  }
  function remember(value) {
    last = value;
    if (resident) {
      try { persist(); } catch { /* 本轮写库已完成 */ }
    }
  }
  async function sync() {
    const summaryEstimates = resident ? read(join(config,'tray.json'))?.appearance?.estimates === true : undefined;
    if (!enabled()) return error('PAUSED');
    const generation = token;
    const result = await call('sync.run', { silent: !visible(), summaryEstimates, token });
    if (!token || generation !== token) return error('FORBIDDEN');
    if (result.ok) result.data.successAt ??= last?.successAt;
    remember(result.ok ? result.data : last && { at:last.at, ok:false, failure:'storage', successAt:last.successAt });
    // 等调度器结束当前任务，再用同一数据进程刷新摘要，避免退出后又立即新建。
    notifying = true;
    setImmediate(() => {
      notifying = false;
      if (closing || generation !== token) return;
      if (!demo) completed(result.ok ? ok(status(result.data)) : result);
      release();
    });
    return result;
  }
  const plan = resident
    ? resident.createPlan({prefs, persist, sync, visible, battery:()=>battery, error})
    : require(join(root, 'src/schedule.cjs')).createPlan({
      automatic: prefs?.automatic === true, minutes: prefs?.minutes, background: prefs?.background === true,
    }, persist, sync);
  function applyPolicy() {
    if (!enabled()) monitor.reset();
    plan.gate(!enabled(), onBattery && !battery);
  }
  applyPolicy();
  function power(event, source) {
    if (event === 'suspend') sleeping = true;
    if (event === 'resume') { sleeping = false; monitor.reset(); }
    if (typeof source === 'boolean') onBattery = source;
    else if (event === 'resume') onBattery = powerMonitor.isOnBatteryPower();
    if (event === 'on-ac' || event === 'on-battery') onBattery = event === 'on-battery';
    applyPolicy();
    if (!resident && !sleeping) plan.start();
  }
  function status(sync) {
    const { syncing, next, ...preferences } = plan.status();
    return { mode:'local', authorized:!!token, linked:!!resident?.linked(), health:monitor.health(), ...preferences, battery, onBattery, syncing, paused, next,
      confirmedThroughMs: sync.at ? Date.parse(sync.at) : null, sync: { ...sync, ...preferences, paused } };
  }
  function release() {
    if (!notifying && !visible() && !requests.size && !plan.status().syncing) return retire();
  }
  // 等待 worker 将已接收的请求、数据库事务和助手收尾。此时新请求等待旧进程退出。
  function retire() {
    if (draining || !child) return draining;
    const current = child;
    draining = new Promise(resolve => {
      const timer = setTimeout(() => current.kill(), 15000);
      current.once('exit', () => { clearTimeout(timer); resolve(); });
      try { current.postMessage({ method: 'close' }); }
      catch { current.kill(); }
    }).finally(() => { draining = null; });
    return draining;
  }
  return {
    power, release, check:monitor.check, health:monitor.health, authorized:()=>!!token,
    quality:()=>last?.failure ? 'failure' : last?.stale ? 'stale' : last?.missing ? 'gap' : null,
    stoppedWatch() { if (enabled()) exit.mark(config,token); },
    opening:()=>opening,
    refreshOnOpen() {
      if (!resident) return;
      plan.opened();
      if (testing || opening || resident.linked()) return;
      const resume = exit.consume(config,token);
      if (!enabled() || (!resume && !follows())) return;
      const generation = token;
      opening = monitor.resume(()=>enabled() && token === generation)
        .catch(()=>{}).finally(()=>{ opening = null; });
    },
    visibilityChanged() { if (resident) plan.publish(); },
    busy: () => !!(opening || notifying || requests.size || draining || plan.status().syncing),
    pause(value) { paused = value; applyPolicy(); },
    sample(value) {
      if (demo === value) return;
      demo = value;
      applyPolicy();
      if (demo) { resident?.stopLinked(); return retire(); }
    },
    async request(method, input) {
      if (closing) return error('UNAVAILABLE');
      if (demo && method.startsWith('storage.')) return error('FORBIDDEN');
      if (method === 'sync.run' && !enabled()) return error('PAUSED');
      if (method.startsWith('sync.')) {
        if (method === 'sync.control') {
          const {action} = input;
          if (action === 'grant' || action === 'revoke') {
            const allow = action === 'grant';
            if (!!token !== allow) {
              token = setAccess(config,allow);
              if (!allow) {
                resident?.stopLinked();
                child?.postMessage({method:'cancel'});
              }
              if (allow && !prefs && !read(path)) {
                plan.set('background',true);
                plan.set('automatic',true);
              }
              applyPolicy();
              changed();
            }
          } else if (action === 'official') {
            if (!testing) await require('electron').shell.openExternal('https://activitywatch.net/downloads/');
          } else if (action === 'start' || action === 'install') await monitor.start(action);
          else if (action === 'check' || action === 'details') {
            const waiting = last?.failure || last?.stale;
            await monitor.check(action === 'details' || !!waiting && plan.status().automatic && !plan.status().syncing);
          }
          else return error('INVALID_ARGUMENT');
        }
        if (method === 'sync.setPreferences') {
          if (input.key === 'battery') {
            persist(plan.status(),input.value);
            battery = input.value;
            applyPolicy();
          } else plan.set(input.key, input.value);
        }
        const job = method === 'sync.run' ? plan.run() :
          method === 'sync.visible' && !resident ? plan.foreground() : null;
        const response = await (job ?? (last ? ok(last) : call('sync.getStatus')));
        if (!response.ok) return response;
        return ok(status(last?.at === response.data.at ? last : response.data));
      }
      if (resident && method === 'records.getSummary' && !demo && !child) {
        const cached = readSummary(profile, input.timeZone, input.estimates, last);
        if (cached) {
          resident.cached();
          return { ...ok(cached.data), cachedAt:cached.created };
        }
      }
      const response = await call(method, input);
      // 恢复后的同步进度以恢复进来的数据库为准，不再沿用旧进程里的最近结果。
      if (response.ok && method === 'storage.restore') remember(undefined);
      if (response.ok && response.data.sync)
        response.data.sync = status(last?.at === response.data.sync.at ? last : response.data.sync).sync;
      if (response.ok && method === 'records.getSummary' && last && last.at === response.data.through) {
        response.data.offline = last.ok === false;
        response.data.pending = !!last.pending;
      }
      return response;
    },
    async close() {
      closing = true;
      monitor.reset();
      await plan.close();
      await retire();
    },
  };
};
