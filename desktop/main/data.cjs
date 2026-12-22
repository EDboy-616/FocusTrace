const { join } = require('node:path');
const { writeFileSync, renameSync } = require('node:fs');
const { readSummary } = require('../workers/summary-cache.cjs');
const { read } = require('./layout.cjs');

module.exports = function createDesktopData({ profile, config, root, helper, contract, testing, visible,
  completed, changed, powerMonitor, resident, managedRecording, loadSource,
  utilityProcess = require('electron').utilityProcess }) {
  const { ok, error } = contract;
  // Windows 开发/QA 也可能没有 Rust 宿主，不能仅按 resident 判断平台。
  const independent = managedRecording === false && !resident;
  let maintenance, onIdle;
  let draining, opening, paused = false;
  let child, serial = 0, closing = false;
  const requests = new Map();

  function launch() {
    const env = { ...process.env };
    // 自动化环境必须显式提供模拟服务地址，缺省不访问本机 AW。
    if (testing) env.AW_BASE = process.env.TIMETRACE_QA_AW || 'http://127.0.0.1:0';
    const worker = utilityProcess.fork(join(__dirname, '../workers/data.cjs'), [root, profile, helper, config],
      { env, serviceName: 'FocusTrace Data', stdio: 'ignore' });
    worker.on('message', ({ id, result }) => {
      requests.get(id)?.(result);
    });
    worker.once('exit', () => {
      child = null;
      // 异常退出可能发生在事务提交后、回复之前。下一次读取以重新打开的库为准。
      if (independent && !draining && !closing) last = undefined;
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
        if (!requests.size && onIdle) { onIdle(); onIdle = null; }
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
  let savedStart = independent ? prefs?.lastStart : undefined;
  const {access,setAccess} = require('../workers/access.cjs');
  let token = access(config, profile, managedRecording);
  // 读取许可独立于 Windows 采集策略。只读平台不加载组件管理器，也不读取 recording.json。
  const component = managedRecording ? require('../workers/component.cjs') : null;
  const recording = component && require('../workers/recording.cjs').create({config,resident,testing,
    authorized:()=>!!token, detect:component.detect, available:component.available});
  const enabled = () => !!token && !recording?.status().stopped && !paused && !sleeping && !demo && !closing && !maintenance;
  let acknowledged = read(join(config,'acknowledged-gap.json'))?.id;
  function display(sync) {
    if (!sync?.missing || sync.stale || sync.failure || !acknowledged || sync.channels?.gapId !== acknowledged) return sync;
    return {...sync,ok:true,missing:0,acknowledged:sync.missing};
  }
  async function catchUp() {
    if (testing || !recording || !resident || closing || !token) return;
    await recording.open();
    if (!enabled()) return;
    const generation = token;
    const requested = Date.now();
    // Do not consume an interval on a cold server. Join any in-flight sync.
    for (let i=0;i<22 && enabled() && token===generation;i++) {
      const h = await monitor.check(true,true);
      if (h?.state === 'online' && !['missing','empty'].includes(h.window) && !['missing','empty'].includes(h.afk)) {
        if (!enabled() || token!==generation) return;
        await plan.run();
        // A restarted watcher can report its previous heartbeat before the new one.
        // Keep the first result, then catch up once more if the cutoff is still old.
        if (last?.pending && Date.parse(last.at)<requested-30000) {
          for (let j=0;j<6 && enabled() && token===generation;j++) {
            await new Promise(done=>setTimeout(done,2500));
            if (!enabled() || token!==generation) return;
            const fresh=await monitor.check(true,true);
            if (Math.min(fresh?.afk,fresh?.window)>Date.parse(last.at)) {
              await plan.run();
              break;
            }
          }
        }
        return;
      }
      if (h?.state==='denied' || h?.state==='unknown') return;
      await new Promise(done=>setTimeout(done,500));
    }
  }
  function refresh() {
    if (opening || testing || !resident) return;
    opening = catchUp().catch(()=>{}).finally(()=>{ opening = null; });
  }
  const monitor = require('./monitor.cjs')({root,testing,enabled,changed,component,loadSource,
    follow: () => recording.open().then(()=>!recording.status().stopped),
    automatic: () => plan.status().automatic,
    recover() {
      if (!opening && enabled() && visible() && !plan.status().syncing) plan.run();
    },
  });
  function persist({automatic, background, minutes} = plan.status(), allow = battery) {
    // 独立入口只保存成功一轮的排期，重启时从 SQLite 读取实际截止点。
    const lastStart = resident ? plan.lastStart() : savedStart;
    writeFileSync(path + '.tmp', JSON.stringify({automatic,background,minutes,battery:allow,lastStart,lastSync:resident ? last : undefined}));
    renameSync(path + '.tmp', path);
  }
  function remember(value) {
    last = value;
    if (independent) savedStart = value?.ok ? plan.lastStart() : undefined;
    if (resident || independent) {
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
    }, persist, sync, Date.now, savedStart);
  function applyPolicy() {
    if (!enabled()) monitor.reset();
    plan.gate(!enabled(), onBattery && !battery);
  }
  applyPolicy();
  // 后台与仅前台两种策略互斥。复用同一个调度器的到期判断和在途任务。
  function checkDue() {
    if (!enabled()) return;
    plan.start();
    if (visible()) plan.foreground();
  }
  function power(event, source) {
    if (event === 'suspend') sleeping = true;
    if (event === 'resume') { sleeping = false; monitor.reset(); }
    if (typeof source === 'boolean') onBattery = source;
    else if (event === 'resume') onBattery = powerMonitor.isOnBatteryPower();
    if (event === 'on-ac' || event === 'on-battery') onBattery = event === 'on-battery';
    applyPolicy();
    if (independent) checkDue();
    else if (!resident && !sleeping) plan.start();
  }
  function status(sync) {
    sync = display(sync);
    const { syncing, next, ...preferences } = plan.status();
    return { mode:'local', authorized:!!token, recording:recording?.status(), linked:!!resident?.linked(), health:monitor.health(), ...preferences, battery, onBattery, syncing, paused, next,
      confirmedThroughMs: sync.at ? Date.parse(sync.at) : null,
      sync: { ...sync, ...preferences, paused, ...(independent && {authorized:!!token}) } };
  }
  function release() {
    if (!maintenance && !notifying && !visible() && !requests.size && !plan.status().syncing) return retire();
  }
  // 备份/换库前先关掉调度入口，等已提交的请求排空。写锁和文件校验仍由 worker 负责。
  function protect(method, input) {
    maintenance = Promise.resolve().then(async () => {
      await plan.drain();
      if (draining) await draining;
      if (requests.size) await new Promise(resolve => { onIdle = resolve; });
      const result = await call(method, input);
      if (result.ok && method === 'storage.restore') remember(undefined);
      return result;
    }).finally(() => {
      maintenance = null;
      applyPolicy();
      release();
    });
    applyPolicy();
    return maintenance;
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
    quality:()=>last?.failure ? 'failure' : last?.stale ? 'stale' : display(last)?.missing ? 'gap' : null,
    recording:()=>recording?.status(), opening:()=>recording?.idle(),
    async changeMode(action) {
      if (action==='acknowledge') {
        if (!last?.missing || !last.channels?.gapId || last.stale || last.failure) return error('UNAVAILABLE');
        acknowledged = last.channels.gapId;
        require('../workers/access.cjs').store(config,'acknowledged-gap.json',{id:acknowledged});
        completed();
        return ok(status(last));
      }
      if (!recording) return error('FORBIDDEN');
      const stopped = recording.status().stopped;
      const result = await recording.change(action);
      if (stopped !== result.stopped) applyPolicy();
      if (action) {
        monitor.reset();
        if (!result.stopped) refresh();
        completed();
      }
      return ok(result);
    },
    refreshOnOpen() {
      if (independent) checkDue();
      else if (testing) plan.opened?.();
      else refresh();
    },
    visibilityChanged() {
      if (resident) plan.publish();
      else if (independent && visible()) checkDue();
    },
    busy: () => !!(maintenance || opening || notifying || requests.size || draining || plan.status().syncing),
    pause(value) { const resume = paused && !value; paused = value; applyPolicy(); if (resume) refresh(); },
    sample(value) {
      if (demo === value) return;
      demo = value;
      applyPolicy();
      if (demo) { resident?.stopLinked(); return retire(); }
    },
    async request(method, input) {
      if (closing) return error('UNAVAILABLE');
      if (demo && method.startsWith('storage.')) return error('FORBIDDEN');
      if (independent && (method === 'storage.backup' || method === 'storage.restore'))
        return maintenance ? error('UNAVAILABLE') : protect(method, input);
      if (method === 'sync.run' && !enabled()) return error('PAUSED');
      // 撤权必须立即生效；普通读请求在换库完成后再读取新快照。
      if (maintenance && !(method === 'sync.control' && input.action === 'revoke')) {
        await maintenance;
        if (closing) return error('UNAVAILABLE');
      }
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
              if (recording) await recording.change('permission');
              if (allow) refresh();
              changed();
            }
          } else if (action === 'official') {
            if (!testing) await require('electron').shell.openExternal('https://activitywatch.net/downloads/');
          } else if (action === 'start' || action === 'install') {
            if (!recording) return error('FORBIDDEN');
            await monitor.start(action);
          } else if (action === 'check' || action === 'details') {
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
        if (maintenance) await maintenance;
        const job = method === 'sync.run' ? plan.run() :
          method === 'sync.visible' && !resident && (!independent || visible()) ? plan.foreground() : null;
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
        response.data.offline = display(last).ok === false;
        response.data.pending = !!last.pending;
      }
      return response;
    },
    async close() {
      closing = true;
      monitor.reset();
      await plan.close();
      if (maintenance) await maintenance;
      await retire();
    },
  };
};
