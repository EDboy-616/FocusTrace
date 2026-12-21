'use strict';

// 运行设置属于本机服务，所有开关以服务或任务计划程序的回读值为准。
(() => {
  const sheet = $('#settings');
  const panel = $('#runtimeSettings');
  const syncKeys = ['automatic', 'background'];
  const taskKeys = ['startup', 'battery', 'unlimited'];
  const minutes = [...panel.querySelectorAll('[data-minutes]')];
  const message = $('#serviceMessage');
  const local = window.timeTrace?.mode === 'local';
  if (local) {
    const background = $('#background').closest('label');
    background.querySelector('small').textContent = '窗口最小化或隐藏到托盘后，仍按上面的间隔同步。';
    background.insertAdjacentHTML('afterend', '<label class="option" hidden>' +
      '<span>用电池时也在后台同步<small>关闭后，使用电池时只在查看记录时自动同步。</small></span>' +
      '<input type="checkbox" role="switch" id="desktopBattery" disabled></label>');
    $('#desktopBattery').onchange = e => change('battery',e.target.checked);
    $('#taskState').closest('.serviceGroup').hidden = true;
    $('#startup').closest('label').hidden = true;

  }
  function clockText(stamp) {
    const date = new Date(stamp);
    return date.toDateString() === new Date().toDateString()
      ? date.toLocaleTimeString('zh-CN', { hourCycle: 'h23' })
      : date.toLocaleString('zh-CN', { hourCycle: 'h23' });
  }
  const errors = {
    conflict: '已有同名的启动项，FocusTrace 没有修改它。',
    permission: '当前账户没有权限更改自动启动设置。',
    platform: '只有 Windows 支持自动启动。',
    pwsh: '需要在本机安装 PowerShell 7。',
    unavailable: '暂时读不到自动启动设置，请检查权限后刷新。',
  };
  let status, task, taskError, observed, timer, pending;
  let checking = false;
  const paused = () => sample || document.hidden || !!pending;

  async function request(key, value) {
    if (local) {
      if (sample) throw Error('sample');
      const api = window.timeTrace.sync;
      const result = await (key === 'sync' ? api.run() : key === 'visible' ? api.visible() :
        key === 'status' ? api.getStatus() : api.setPreferences({ key, value }));
      if (!result.ok) throw Error('runtime');
      return result.data;
    }
    const result = await fetch('/api/runtime', {
      method: 'POST', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-TimeTrace': 'settings' },
      body: JSON.stringify({ key, value }),
      signal: AbortSignal.timeout(key === 'sync' ? 90000 : 20000),
    });
    if (!result.ok) throw Error('runtime');
    return result.json();
  }

  // 运行面板可临时清空 status，仍保留上一次成功回读的计划用于判断是否完成了一轮。
  function observe(result, force = false) {
    const previous = observed;
    status = observed = result;
    // 采集器补回较早的记录时，确认截止可能不变。下次计划和运行状态也能标识完成。
    const completed = previous && !result.syncing && (previous.syncing || previous.next !== result.next);
    const differs = (before) => ['at', 'ok', 'missing', 'stale', 'pending', 'automatic', 'background', 'minutes']
      .some((k) => before?.[k] !== result.sync?.[k]);
    // 窗口恢复和分钟兜底也会读数据，已经显示新状态时不再重复请求。
    const changed = !previous || differs(previous.sync);
    const needsRead = changed ? differs(workspace.syncStatus) : completed;
    if (force || needsRead) refresh();
  }

  // 由服务决定何时同步。临近计划时在到期后复查，运行中短暂跟进，空闲时兼顾其他窗口的操作。
  function plan() {
    clearTimeout(timer);
    // Rust 常驻版由托盘统一排期，完成时会通知窗口，页面不再轮询到期时间。
    if (paused() || checking || window.timeTrace?.desktop?.prototype) return;
    const wait = status?.syncing ? 1000 :
      status?.automatic && Number.isFinite(status.next) ? status.next - Date.now() + 250 : 30000;
    timer = setTimeout(visible, Math.min(30000, Math.max(500, wait)));
  }

  function setSwitch(key, checked, disabled) {
    const input = $('#' + key);
    input.checked = !!checked;
    input.disabled = disabled;
  }

  function show() {
    const loading = pending === 'status';
    const available = !sample && status;
    const sync = status?.sync;
    const locked = !!pending || !available;
    $('#serviceOptions').hidden = !available || status.authorized === false;
    if (window.timeTrace?.desktop && !sampleOnly) $('#sourceTrigger').disabled = !!pending;
    if (window.activityPanel) window.activityPanel.render(available || null,pending);
    else {
      $('#reloadService').disabled = !!pending;
      $('#reloadService').textContent = !loading && (taskError || !available) ? '重试' : '刷新状态';
      $('#chooseSource').hidden = sampleOnly || !sample;
      $('#syncNow').hidden = sample;
      $('#syncNow').disabled = locked || status.syncing || status.paused;
      $('#serviceState').toggleAttribute('data-offline', !available);
      $('#serviceState').textContent = sample ? '示例模式' : loading ? '正在查看同步状态' :
        !available ? (local ? '暂时读不到本机记录' : '未连接到 FocusTrace') :
        status.paused ? '同步已暂停' : status.syncing ? '正在同步' : local ? '本机记录' : '已连接到 FocusTrace';
      $('#serviceTime').textContent = sampleOnly ? '当前版本只展示示例，不会读取本机记录。' :
        sample ? '切换到本机记录后，可以设置自动同步。' :
        !available ? (loading ? '' : local ? '请稍后刷新再试。' : '请先启动 FocusTrace，再刷新。') :
        status.paused ? 'ActivityWatch 仍在采集。右键单击托盘图标，选择「恢复同步」后可补入记录。' :
        (sync.ok === false ? '上次同步未完成' : sync.at ? '记录更新到 ' + clockText(sync.at) : '暂无同步记录');
    }
    if (window.timeTrace?.desktop && $('#backgroundSettings')) {
      $('#backgroundOptions').hidden = !available || !status.automatic;
      $('#powerHint').textContent = sample ? '正在查看示例数据，后台同步已停用。' :
        !available ? (loading ? '正在读取电源策略…' : '暂时无法读取同步策略。') :
        !status.automatic ? '在「数据与同步」开启自动同步后，可设置后台和电池策略。' :
        status.paused ? '同步已暂停。可从托盘菜单恢复。' :
        status.onBattery ? '当前使用电池供电。' : '当前已接通电源。';
      $('#powerMessage').textContent = message.textContent;
    }
    if (!available) return;
    $('#nextSync').textContent = status.paused ? '已暂停' : !status.automatic ? '仅手动同步' : status.syncing ? '' :
      local && status.background && status.onBattery && !status.battery ? '电池供电，仅查看时同步' :
      !status.background ? '查看记录时同步' :
      status.next > Date.now() ? '下次 ' + clockText(status.next) : '等待同步';
    setSwitch('automatic', status.automatic, locked);
    $('#syncMinutes').hidden = !status.automatic;
    setSwitch('background', status.background, locked || !status.automatic);
    if (local) {
      $('#background').closest('label').hidden = !status.automatic;
      $('#desktopBattery').closest('label').hidden = !status.automatic || !status.background;
      setSwitch('desktopBattery',status.battery,locked);
    }
    for (const button of minutes) {
      button.setAttribute('aria-pressed', +button.dataset.minutes === status.minutes);
      button.disabled = locked || !status.automatic;
    }
    if (local) return;
    $('#taskState').textContent = loading ? '正在读取…' : taskKeys.includes(pending) ? '正在保存…' :
      taskError ? '待确认' : !task ? '未读取' : !task.exists ? '未创建' :
      task.running ? '运行中' : task.startup ? '已就绪' : '已停用';
    $('#startupNote').textContent = loading ? '正在读取 Windows 启动设置…' :
      taskError ? (errors[taskError] || errors.unavailable) +
        (task ? '上次确认' + (task.startup ? '已开启。' : '已关闭。') : '') :
      task?.exists === false ? '开启后，登录此账户就会自动启动 FocusTrace。' :
      '关闭后下次登录不再自动启动，FocusTrace 现在仍会运行。';
    $('#startup').hidden = !task;
    $('#taskOptions').hidden = !task?.exists;
    $('#limitNote').textContent = task?.unlimited ? '关闭后，连续运行 72 小时会停止。' :
      '当前最多连续运行 ' + (task?.hours ?? 72) + ' 小时。';
    for (const key of taskKeys) setSwitch(key, task?.[key], locked || !task || !!taskError);
  }

  function confirmTask(result) {
    const state = result?.task;
    taskError = state?.error || (!state || (state.exists !== false && typeof state.startup !== 'boolean')
      ? 'unavailable' : null);
    if (!taskError) task = state;
  }

  async function reload() {
    try {
      observe(await request('status'));
    } catch {
      status = null;
      message.textContent = '暂时读不到设置，请稍后刷新。';
      return;
    }
    show();
    if (local) return;
    try {
      confirmTask(await request('task'));
    } catch {
      taskError = 'unavailable';
    }
  }

  // 面板操作串行执行，回读期间保留原有选项的高度，避免小窗口滚回顶部。
  async function change(key, value) {
    if (pending || (key !== 'status' && (sample || !status))) return;
    message.textContent = key === 'status' ? '' : key === 'sync' ? '正在获取本机记录…' : '正在保存…';
    if (sample) return show();
    pending = key;
    if (key === 'sync') window.focusBrand?.syncStart();
    show();
    try {
      if (key === 'status') return await reload();
      const result = await request(key, value);
      if (key === 'sync') window.focusBrand?.syncDone(local ? !!result.sync.successAt && !result.sync.failure : !!result.sync.ok, result.sync.changed);
      if (local && result.authorized === false && key === 'sync') return;
      if (!local && taskKeys.includes(key)) {
        confirmTask(result);
        message.textContent = taskError ? '没能确认自动启动设置，请重试。' : task[key] !== value ?
          '设置未生效，请刷新后再试。' : '自动启动设置已保存。';
      } else {
        observe(result, true);
        message.textContent = key !== 'sync' ? '同步设置已保存。' :
          status.sync.failure === 'storage' ? '写入失败，已保留原记录。请检查磁盘和权限。' :
          status.sync.missing ? '已同步，部分历史时段缺少记录。' :
          status.sync.stale ? '已同步，采集记录暂未更新。' :
          !status.sync.ok ? '同步未完成，请确认 ActivityWatch 正在运行。' :
          status.sync.pending ? '已同步，最近几条记录还在核对。' : '同步完成。';
      }
    } catch {
      if (!local && taskKeys.includes(key)) taskError = 'unavailable';
      if (key === 'sync') window.focusBrand?.syncDone(false);
      message.textContent = status?.authorized === false ? '已停止读取，已存记录保留。' : '暂时无法确认是否成功，请刷新查看。';
    } finally {
      pending = null;
      show();
      plan();
    }
  }

  function switchPage(tab) {
    pickers.close();
    let moved = false;
    for (const button of sheet.querySelectorAll('.settingsPages button')) {
      const active = button === tab;
      if (active && button.getAttribute('aria-pressed') !== 'true') moved = true;
      button.setAttribute('aria-pressed',active);
      const body = document.getElementById(button.getAttribute('aria-controls'));
      body.hidden = !active;
      if (active) body.scrollTop = 0;
    }
    // 切换分类时新内容原位淡入；只动透明度与极小位移，不影响布局测量。
    if (moved) {
      const body = document.getElementById(tab.getAttribute('aria-controls'));
      if (body && document.documentElement.dataset.motion !== 'reduce' &&
          typeof body.animate === 'function' && typeof Element !== 'undefined')
        body.animate([{ opacity: 0.35, translate: '0 4px' }, { opacity: 1, translate: '0 0' }],
          { duration: 190, easing: 'cubic-bezier(.2,.78,.2,1)' });
    }
    $('#resetSettings').hidden = tab.id !== 'appearanceTab';
    const service = tab.id === 'runtimeTab' || tab.id === 'backgroundTab';
    $('#reloadService').hidden = local || !service || sample;
    if (service) change('status');
  }
  $('#settingsButton').addEventListener('click', () => {
    if (sheet.open) switchPage($('#appearanceTab'));
  });
  $('.settingsPages').addEventListener('click', event => {
    const tab = event.target.closest('button');
    if (tab) switchPage(tab);
  });
  $('#chooseSource').onclick = () => {
    if (!window.timeTrace?.desktop) switchPage($('#appearanceTab'));
    const trigger = $('#sourceTrigger');
    trigger.focus();
    trigger.click();
  };
  $('#reloadService').onclick = () => change('status');
  $('#syncNow').onclick = () => window.activityPanel ? window.activityPanel.primary() : change('sync');
  if (local) window.activityRuntime = {
    run:() => change('sync'),
    update(result) {
      if (sample || (pending && pending !== 'sync')) return;
      observe(result);
      show();
    },
    current:()=>status,
  };
  for (const key of [...syncKeys, ...taskKeys]) $('#' + key).onchange = (e) => change(key, e.target.checked);
  for (const button of minutes) button.onclick = () => change('minutes', +button.dataset.minutes);

  // 多个窗口只共享一个服务端调度器。页面不可见时不发起前台同步。
  async function visible() {
    clearTimeout(timer);
    if (paused() || checking) return;
    checking = true;
    const previous = observed;
    const stale = () => paused() || previous !== observed;
    try {
      // 首屏先展示已读取的快照，再核对服务状态，避免启动时两次读取互相取消。
      if (!previous) await workspace.ready;
      if (stale()) return;
      const started = Date.now();
      const result = await request('visible');
      if (stale()) return;
      // 仅前台模式首次 visible 即可触发同步，可能尚无上一轮 next 可比较。
      const ran = !previous && result.automatic && !result.background &&
        Number.isFinite(result.next) && result.next - result.minutes * 60000 >= started;
      const reconnected = previous && !status;
      observe(result, ran || reconnected);
      if (local && !sheet.open) window.activityPanel?.render(status,pending);
      if (sheet.open && (!panel.hidden || $('#backgroundSettings')?.hidden === false)) show();
    } catch {
      if (!stale()) {
        status = null;
        if (sheet.open && (!panel.hidden || $('#backgroundSettings')?.hidden === false)) show();
      }
    } finally {
      checking = false;
      plan();
    }
  }
  window.addEventListener('timetrace-sync', visible);
  document.addEventListener('visibilitychange', visible);
  window.addEventListener('focus', visible);
  window.addEventListener('popstate', visible);
  $('#source').addEventListener('change', () => {
    if (sheet.open && !panel.hidden) {
      status = null;
      $('#reloadService').hidden = local || sample;
      change('status');
    }
    visible();
  });
  visible();
})();
