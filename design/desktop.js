'use strict';
(() => {
  const api = window.timeTrace?.desktop;
  if (!api) return;
  const root = document.documentElement, sheet = $('#settings');
  const caption = document.createElement('div');
  caption.id = 'caption';
  caption.innerHTML = `
    <button aria-label="最小化" data-action="minimize">─</button>
    <button aria-label="最大化或还原" data-action="maximize">□</button>
    <button aria-label="关闭窗口" data-action="close">×</button>`;
  document.querySelector('body > header').append(caption);
  caption.onclick = e => {
    if (!sheet.open && e.target.dataset.action) api.caption(e.target.dataset.action);
  };
  new MutationObserver(()=>api.caption(sheet.open?'settings':'back')).observe(sheet,{attributes:true,attributeFilter:['open']});
  const panel = document.createElement('div');
  panel.className = 'traySettings';
  panel.innerHTML = `
    <fieldset class="recordModes" aria-label="启动模式">
      <label><input type="radio" name="recordMode" value="background" disabled>
        <span><strong>仅后台记录</strong><em>推荐</em><small>登录时只启动 ActivityWatch。关闭窗口即退出 FocusTrace，记录继续，下次打开自动补齐。</small></span></label>
      <label><input type="radio" name="recordMode" value="linked" disabled>
        <span><strong>随应用启停</strong><small>登录时不启动。打开 FocusTrace 开始记录，关闭窗口收至托盘，从托盘退出时停止。</small></span></label>
      <label><input type="radio" name="recordMode" value="login" disabled>
        <span><strong>开机启动 FocusTrace</strong><small>登录时静默启动并同步，仅显示 FocusTrace 托盘。可随时速览，退出即停止记录。</small></span></label>
    </fieldset>
    <div class="option recordAction"><div><span id="recordTitle">本机记录</span>
      <small id="recordNote" role="status"></small></div>
      <button type="button" class="settingAction" id="toggleRecording" disabled>停止记录</button></div>
    <p class="settingNote" id="recordError" role="alert" hidden></p>`;
  $('#runtimeSettings').prepend(panel);
  const fields = panel.querySelector('fieldset'), toggle = $('#toggleRecording'), warning = $('#recordError');
  let state, busy = false;
  function show(p) {
    if (!p) return;
    state = p;
    for (const radio of fields.elements) {
      radio.checked = radio.value === p.mode;
      radio.disabled = busy;
    }
    root.dataset.recording = p.mode;
    toggle.textContent = p.stopped ? '恢复记录' : '停止记录';
    toggle.disabled = busy || !p.authorized || p.external;
    $('#recordTitle').textContent = p.external ? '独立采集正在运行' : p.stopped ? '记录已停止' : '本机记录';
    $('#recordNote').textContent = busy ? '正在切换，请稍候…' : p.external ?
      '当前使用独立运行的 ActivityWatch。请从它的菜单停止，再重新打开 FocusTrace。' :
      !p.authorized ? '请先在「同步」中授予读取权限。' :
      p.stopped ? '已停用自动启动，恢复后按所选模式记录。' : '暂停同步只暂停导入。停止记录会一并关闭自动启动。';
  }
  async function select(action) {
    if (busy) return;
    busy = true;
    warning.hidden = true;
    fields.disabled = toggle.disabled = true;
    if (action) $('#recordNote').textContent='正在切换，请稍候…';
    try {
      const result = await api.recording(action);
      if (!result.ok) throw Error();
      state = result.data;
      if (action) window.dispatchEvent(new Event('timetrace-sync'));
    } catch {
      warning.textContent = '操作未完成。请检查记录组件和 Windows 任务计划程序后重试。';
      warning.hidden = false;
    } finally {
      busy = fields.disabled = false;
      show(state);
    }
  }
  fields.onchange = e=>select(e.target.value);
  toggle.onclick = ()=>select(state.stopped?'resume':'stop');
  document.querySelector('.settingsPages').addEventListener('click',e=>{
    if (e.target.closest('#backgroundTab')) select();
  });
  select();
  function publish() {
    const {view,theme,motion,skin,font} = root.dataset;
    api.update({view,theme,motion,skin,font,system:root.dataset.scheme==='system',estimates:estimateSwitch.checked});
  }
  new MutationObserver(publish).observe(root, { attributes:true,
    attributeFilter:['data-source','data-view','data-theme','data-scheme','data-skin','data-font','data-motion'] });
  estimateSwitch.addEventListener('change',publish);
  const stop = api.listen(({page,key,...at}) => {
    if (page === 'back') { if (sheet.open) $('#closeSettings').click(); }
    else if (page === 'moving' || page === 'settled') {
      setWindowMoving(page === 'moving');
    } else if (page === 'settings') {
      window.focusBrand?.finish();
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
