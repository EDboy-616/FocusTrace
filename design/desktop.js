'use strict';
(() => {
  const api = window.timeTrace?.desktop;
  if (!api) return;
  const panel = document.createElement('div');
  panel.className = 'traySettings';
  panel.innerHTML = `<div class="serviceGroup"><h3>窗口与内存</h3></div>
    <label class="option"><span>关闭窗口后保留托盘图标</span>
    <input id="retainTray" type="checkbox" role="switch" disabled></label>
    <div class="option memoryChoice" id="exitOption">
      <label for="exitModeTrigger">退出 FocusTrace 时</label>
      <select id="exitMode" aria-label="退出 FocusTrace 时" hidden disabled>
        <option value="ask">每次询问</option>
        <option value="keep">继续记录</option>
        <option value="stop">停止记录</option>
        <option value="linked">随应用启停</option>
      </select>
      <small id="exitHint" hidden></small>
    </div>
    <div class="option memoryChoice">
      <label for="trayMemoryTrigger">快速重开</label>
      <select id="trayMemory" aria-label="快速重开" hidden disabled>
        <option value="low">不保留</option><option value="balanced" selected>保留 1 分钟</option>
        <option value="fast">保留 5 分钟</option>
      </select>
      <small id="memoryHint"></small>
    </div>
    <label class="option"><span>省内存模式<small id="saverHint"></small></span>
      <input id="memorySaver" type="checkbox" role="switch" disabled></label>`;
  $('#runtimeSettings').prepend(panel);
  const retain = $('#retainTray'), memory = $('#trayMemory');
  const saver = $('#memorySaver'), exitMode = $('#exitMode');
  $('#exitOption').hidden = !api.prototype;
  const login = document.createElement('div');
  login.className = 'option';
  login.innerHTML = `<div><label for="desktopStartup" title="登录后只显示托盘图标">登录 Windows 后启动 FocusTrace</label>
    <small id="loginHint" role="status">正在读取启动项…</small></div>
    <div class="loginControls">
      <button type="button" class="settingAction" id="retryLogin" hidden>重试</button>
      <input id="desktopStartup" type="checkbox" role="switch" aria-describedby="loginHint" hidden disabled>
    </div>`;
  panel.after(login);
  const startup = $('#desktopStartup'), retry = $('#retryLogin'), hint = $('#loginHint');
  let checkingLogin = false, knownLogin, retryValue;
  async function inspect(value) {
    const result = await api.startup(value);
    if (!result.ok || typeof result.data?.enabled !== 'boolean') throw Error('startup');
    return result.data.enabled;
  }
  async function setLogin(value) {
    if (checkingLogin) return;
    const writing = value !== undefined;
    checkingLogin = true;
    startup.disabled = retry.disabled = true;
    startup.checked = !!knownLogin;
    hint.textContent = writing ? '正在保存启动设置…' : '正在读取启动项…';
    try {
      // 桌面端写入后回读系统启动项。回执丢失时再查询一次，不自动重复写入。
      try { knownLogin = await inspect(value); }
      catch (error) {
        if (!writing) throw error;
        knownLogin = await inspect();
      }
      if (writing && knownLogin !== value) throw Error('startup');
      retry.hidden = true;
      hint.textContent = '';
    } catch {
      retryValue = value;
      retry.hidden = false;
      hint.textContent = (writing ? '未能确认保存结果。' : '无法读取启动项。') +
        (knownLogin === undefined ? '请重试。' : '上次确认' + (knownLogin ? '已开启。' : '已关闭。'));
    } finally {
      startup.checked = !!knownLogin;
      startup.hidden = startup.disabled = knownLogin === undefined;
      retry.disabled = false;
      checkingLogin = false;
    }
  }
  startup.onchange = () => setLogin(startup.checked);
  retry.onclick = () => setLogin(retryValue);
  if (api.prototype) {
    // 独立原型不接管 Windows 启动项，所有界面沿用硬件加速；安装版只接管登录启动。
    if (!api.installed) login.hidden = true;
    saver.closest('label').hidden = memory.closest('.memoryChoice').hidden = true;
  }
  if (!login.hidden) {
    // 窗口可能长驻，用户也可以从 Windows 任务管理器调整启动项。
    document.querySelector('.settingsPages').addEventListener('click', e => {
      if (e.target.closest('#backgroundTab')) setLogin();
    });
  }
  const root = document.documentElement;
  let linked = false;
  function reflect() {
    retain.title = retain.checked ? '单击看速览，双击打开主窗口' : '关闭窗口即退出 FocusTrace';
    memory.disabled = retain.disabled || !retain.checked;
    pickers.sync(memory);
    pickers.sync(exitMode);
    const hint = $('#exitHint');
    hint.textContent = linked && exitMode.value !== 'linked' ? '本次退出会停止记录，新选项下次打开时生效。' : '';
    $('#exitModeTrigger').title = exitMode.value === 'linked'
      ? 'ActivityWatch 随 FocusTrace 启停，退出即停止记录'
      : exitMode.value === 'stop' ? '下次打开时自动恢复记录' : '';
    hint.hidden = !hint.textContent;
    $('#trayMemoryTrigger').setAttribute('aria-describedby','memoryHint');
    $('#memoryHint').textContent = !retain.checked ? '保留图标后才能使用快速重开。'
      : '';
  }
  reflect();
  let seq = 0;
  async function publish(write = false) {
    const token = ++seq;
    const { view, theme, motion, skin, font } = root.dataset;
    const result = await api.update({ view, theme, motion, skin, font, system: root.dataset.scheme === 'system',
      estimates: estimateSwitch.checked, ...(write ? { exitMode:exitMode.value, retain:retain.checked, memory:memory.value, saver:saver.checked } : {}) });
    if (seq !== token || !result.ok) return;
    retain.disabled = false;
    retain.checked = result.data.retain;
    linked = result.data.linked;
    exitMode.disabled = false;
    exitMode.value = result.data.exitMode || 'ask';
    memory.value = result.data.memory;
    saver.disabled = false;
    saver.checked = result.data.saver;
    $('#saverHint').textContent = result.data.restart
      ? '从托盘退出再打开 FocusTrace，设置就会生效。'
      : '';
    reflect();
  }
  panel.onchange = () => { reflect(); publish(true); };
  new MutationObserver(() => publish()).observe(root, { attributes:true,
    attributeFilter:['data-source','data-view','data-theme','data-scheme','data-skin','data-font','data-motion'] });
  estimateSwitch.addEventListener('change', () => publish());
  const stop = api.listen(({page,key,...at}) => {
    if (page === 'moving' || page === 'settled') {
      setWindowMoving(page === 'moving');
    } else if (page === 'settings') {
      for (const d of document.querySelectorAll('dialog[open]')) d.close();
      $('#settingsButton').click();
      $('#backgroundTab').click();
    } else if (page === 'sync') {
      window.dispatchEvent(new Event('timetrace-sync'));
      refresh();
    } else if (page === 'park') {
      for (const d of document.querySelectorAll('dialog[open]')) d.close();
      if (typeof reviewPage !== 'undefined' && reviewPage.privateSearch) {
        reviewPage.clear();
        workspace.draw('local');
      }
    } else if (page === 'overview' || page === 'apps') workspace.fromTray(key);
    else if (page === 'quick') window.focusBrand?.openQuick(at);
  });
  window.addEventListener('pagehide',stop,{once:true});
  publish();
})();
