const options = { automatic: true, background: true, minutes: 5 };
const valid = (key, value) =>
  key === 'minutes' ? [1, 5, 15, 30].includes(value) :
    (key === 'automatic' || key === 'background') && typeof value === 'boolean';

// 主进程管理时钟和在途任务。偏好存储由各自宿主提供。
function createPlan(saved, save, sync, now = Date.now, lastStart) {
  const prefs = { ...options };
  if (saved) {
    for (const key of Object.keys(options)) if (valid(key, saved[key])) prefs[key] = saved[key];
  }
  let timer, running, closed;
  let started = Number.isSafeInteger(lastStart) && lastStart > 0 && lastStart <= now() ? lastStart : null;
  let blocked = false, foregroundOnly = false;
  const enabled = () => !closed && !blocked && prefs.automatic;
  const background = () => enabled() && prefs.background && !foregroundOnly;
  const due = () => started == null ? 0 : started + prefs.minutes * 60000;
  function plan() {
    clearTimeout(timer);
    if (background() && !running)
      timer = setTimeout(check, Math.max(0, due() - now()));
  }
  function check() {
    if (!background()) return;
    if (started != null && now() < started) started = null;
    if (now() >= due()) return run();
    plan();
  }
  function run() {
    if (running) return running;
    if (closed || blocked) return;
    clearTimeout(timer);
    started = now();
    running = Promise.resolve().then(sync).finally(() => {
      running = null;
      plan();
    });
    return running;
  }
  function set(key, value) {
    if (!valid(key, value)) throw new RangeError('无效的同步设置');
    const next = { ...prefs, [key]: value };
    save(next);
    Object.assign(prefs, next);
    plan();
  }
  return {
    set, run,
    start: check,
    drain: () => running,
    lastStart: () => started,
    // 暂停、休眠与电池限制只改变当前运行策略，不覆盖用户偏好。
    gate(stop, visibleOnly = false) {
      blocked = stop;
      foregroundOnly = visibleOnly;
      // 休眠前已在执行的请求跨越到期点时，唤醒后不再补第二轮。
      if (running && (now() < started || now() >= due())) started = now();
      else if (started != null && now() < started) started = null;
      plan();
    },
    foreground: () => enabled() && !background() && now() >= due() ? run() : undefined,
    status: () => ({ ...prefs, syncing: !!running, next: enabled() && !running ? due() : null }),
    close() { closed = true; clearTimeout(timer); return running; },
  };
}

module.exports = { createPlan };
