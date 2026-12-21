const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const component = require('../workers/component.cjs');

// 主窗口和速览只共用一份最新检查。调度由可见窗口驱动，不常驻计时器。
module.exports = function monitor({root, testing, enabled, changed, recover, automatic, follow}) {
  const address = testing ? process.env.TIMETRACE_QA_AW || 'http://127.0.0.1:0' : undefined;
  let waiting = false, found, detected = 0;
  let job, controller, starting, state, lost = 0, warm = Date.now(), retryAt = 0;
  function reset() {
    controller?.abort();
    job = controller = state = null;
    retryAt = 0;
    warm = Date.now();
    lost = 0;
    waiting = false;
    changed();
  }
  async function inspect(signal, details) {
    const source = await import(pathToFileURL(join(root,'src/aw-importer/source.mjs')).href);
    signal.throwIfAborted();
    try { return await source.inspectService(address, signal, details && automatic()); }
    catch (e) {
      const reason = e.reason || 'unavailable';
      if (reason !== 'offline' || testing || signal.aborted) return {state:reason};
      if (!found || Date.now()-detected > 8000) {
        found = await component.detect();
        detected = Date.now();
      }
      return {state:reason, installation:found.state};
    }
  }
  function check(details = false, force = false) {
    if (!enabled()) return Promise.resolve();
    if (job) return job;
    if (!force && state && Date.now()-state.checked < 1200 && (!details || state.details))
      return Promise.resolve(state);
    const current = controller = new AbortController();
    const signal = AbortSignal.any([current.signal,AbortSignal.timeout(3500)]);
    job = inspect(signal,details).then(result => {
      if (current !== controller || !enabled()) return;
      const now = Date.now();
      const online = result.state === 'online';
      const restored = online && !!lost;
      const previous = state;
      if (online) {
        lost = 0;
        retryAt = 0;
        if (restored) warm = now;
      } else lost ||= now;
      state = {...(online && previous?.state === 'online' ? previous : {}), ...result,
        details, checked:now, since:lost || warm, retryAt, restored:restored ? now : previous?.restored};
      changed();
      const ready = Number.isFinite(result.window) && Number.isFinite(result.afk);
      const first = waiting && ready;
      if (details && online) waiting = !ready;
      if ((restored || first) && automatic()) recover();
      return state;
    }).finally(() => { if (controller === current) job = null; });
    return job;
  }
  async function resume(valid) {
    const status = await check();
    if (status?.installation !== 'stopped' || !valid()) return;
    // 仅接续已登记的当前用户经典版，不下载、不安装、不干预其他实例。
    if (await require('./exit.cjs').watch(false) !== 0 || !valid()) return;
    return start('start',valid);
  }
  async function start(action, valid = enabled) {
    if (testing || !valid()) throw Error('unavailable');
    if (starting) return starting;
    if (Date.now() < retryAt) return;
    const expected = action === 'start' ? 'stopped' : 'absent';
    if (state?.installation !== expected) throw Error('状态已变更');
    const linked = action === 'start' && follow?.();
    const launch = linked ? linked.then(ok=>{ if (!ok) throw Error('无法联动启动'); }) :
      component.activate(action,false,join(process.resourcesPath,component.name),undefined,valid);
    starting = launch
      .then(() => {
        if (!valid()) return;
        detected = 0;
        retryAt = Date.now()+20000;
        lost = Date.now();
        return check(false,true);
      }).finally(() => { starting = null; });
    return starting;
  }
  return {check, reset, start, resume, health:()=>state};
};
