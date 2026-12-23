'use strict';
(() => {
  const api = window.timeTrace?.desktop;
  if (!api) return;
  const root = document.documentElement, sheet = $('#settings');
  const controls = api.macOS ? null : installControls();
  if (api.macOS) root.dataset.macos = '';
  new MutationObserver(()=>api.caption(sheet.open?'settings':'back')).observe(sheet,{attributes:true,attributeFilter:['open']});
  function publish() {
    const {view,theme,motion,skin,palette,font} = root.dataset;
    api.update({view,theme,motion,skin,palette,font,system:root.dataset.scheme==='system',estimates:estimateSwitch.checked});
  }
  new MutationObserver(publish).observe(root, { attributes:true,
    attributeFilter:['data-source','data-view','data-theme','data-scheme','data-skin','data-palette','data-font','data-motion'] });
  estimateSwitch.addEventListener('change',publish);
  const stop = api.listen(({page,key,...at}) => {
    if (page === 'caption' || page === 'closePrompt') controls?.(page,at);
    else if (page === 'visibility') {
      if (at.suspended) window.focusBrand?.finish(false);
      dayMotion.setWindowHidden(at.hidden);
    }
    else if (page === 'back') { if (sheet.open) $('#closeSettings').click(); }
    else if (page === 'moving' || page === 'settled') {
      setWindowMoving(page === 'moving');
    } else if (page === 'settings') {
      window.focusBrand?.finish(false);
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
  if (controls) api.caption('ready');
  window.addEventListener('pagehide',stop,{once:true});
  publish();

  function installControls() {
    const caption = document.createElement('div');
    caption.id = 'caption';
    caption.innerHTML = `
      <button aria-label="最小化" title="最小化" data-action="minimize">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8h11"/></svg></button>
      <button aria-label="最大化" title="最大化" data-action="maximize">
        <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="3" width="10" height="10" rx="1.2"/></svg></button>
      <button aria-label="关闭窗口" title="关闭窗口" data-action="close">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13"/></svg></button>`;
    document.querySelector('body > header').append(caption);
    // A cold entry starts directly under the pointer. Between neighbours, CSS
    // retargets the in-flight slide from its current position, even on reversal.
    const buttons = Array.from(caption.querySelectorAll('button'));
    function highlight(button) {
      if (!button) {
        delete caption.dataset.hot;
        return;
      }
      if (caption.dataset.hot === button.dataset.action) return;
      caption.style.setProperty('--travel', caption.dataset.hot ? '202ms' : '0ms');
      caption.style.setProperty('--slot', buttons.indexOf(button));
      caption.dataset.hot = button.dataset.action;
    }
    for (const button of buttons) {
      button.addEventListener('pointerenter', () => highlight(button));
      button.addEventListener('focus', () => {
        if (button.matches(':focus-visible')) highlight(button);
      });
    }
    caption.addEventListener('pointerleave', () => highlight(caption.querySelector(':focus-visible')));
    caption.addEventListener('pointercancel', () => highlight(null));
    caption.addEventListener('focusout', event => {
      if (!caption.contains(event.relatedTarget)) highlight(caption.querySelector('button:hover'));
    });
    window.addEventListener('blur', () => highlight(null));
    window.addEventListener('focus', () => highlight(caption.querySelector('button:hover,button:focus-visible')));
    function maximizeButton(maximized) {
      const button = caption.querySelector('[data-action=maximize]');
      button.title = maximized ? '还原' : '最大化';
      button.setAttribute('aria-label',button.title);
      button.querySelector('svg').innerHTML = maximized
        ? '<path d="M5.5 4V3a1 1 0 0 1 1-1H13a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-1"/><rect x="2" y="5.5" width="8.5" height="8.5" rx="1"/>'
        : '<rect x="3" y="3" width="10" height="10" rx="1.2"/>';
    }
    caption.onclick = e => {
      const button = e.target.closest('[data-action]');
      if (!sheet.open && button) api.caption(button.dataset.action);
    };
    const panel = document.createElement('div');
    panel.className = 'traySettings';
    panel.innerHTML = `
      <fieldset class="recordModes" aria-label="启动模式">
        <label><input type="radio" name="recordMode" value="background" disabled>
          <span><strong>仅后台记录</strong><em>推荐</em><small>登录时只启动 ActivityWatch。退出 HourInk 后继续记录，下次打开自动补齐。</small></span></label>
        <label><input type="radio" name="recordMode" value="linked" disabled>
          <span><strong>随应用启停</strong><small>登录时不启动。打开 HourInk 开始记录，最小化到托盘时继续，退出时停止。</small></span></label>
        <label><input type="radio" name="recordMode" value="login" disabled>
          <span><strong>开机启动 HourInk</strong><small>登录时静默启动并同步，仅显示 HourInk 托盘。可随时速览，退出即停止记录。</small></span></label>
      </fieldset>
      <div class="option recordAction"><div><span id="recordTitle">本机记录</span>
        <small id="recordNote" role="status"></small></div>
        <button type="button" class="settingAction" id="toggleRecording" disabled>停止记录</button></div>
      <p class="settingNote" id="recordError" role="alert" hidden></p>
      <div class="serviceGroup"><h3 id="closeHeading">关闭主窗口时</h3></div>
      <div class="choices modes" id="closeOptions" role="radiogroup" aria-labelledby="closeHeading">
        <label><input type="radio" name="closeChoice" value="ask"><span>每次询问</span></label>
        <label><input type="radio" name="closeChoice" value="tray"><span>最小化到托盘</span></label>
        <label><input type="radio" name="closeChoice" value="exit"><span>退出应用</span></label>
      </div>
      <p class="settingNote" id="closeHint" role="status"></p>`;
    $('#runtimeSettings').prepend(panel);
    const fields = panel.querySelector('fieldset'), toggle = $('#toggleRecording'), warning = $('#recordError');
    let state, busy = false;
    const prompt = document.createElement('dialog');
    prompt.id = 'closePrompt';
    prompt.setAttribute('aria-labelledby','closeQuestion');
    prompt.setAttribute('aria-describedby','closeMessage');
    prompt.innerHTML = `
      <div class="closeHeading"><svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 20h8M12 8v6m-3-3 3 3 3-3"/></svg>
        <h2 id="closeQuestion">关闭 HourInk 窗口？</h2></div>
      <p id="closeMessage"></p>
      <label class="rememberClose"><input type="checkbox" id="rememberClose">记住我的选择</label>
      <div class="closeActions">
        <button type="button" id="cancelClose">取消</button>
        <button type="button" data-choice="exit">退出应用</button>
        <button type="button" data-choice="tray" autofocus>最小化到托盘</button>
      </div>`;
    document.body.append(prompt);
    const options = $('#closeOptions'), hint = $('#closeHint');
    let savedClose, answering = false;
    function exitEffect(p) {
      if (p?.external) return '退出后，独立运行的 ActivityWatch 不受影响。';
      if (!p?.authorized || p.stopped) return '退出不会更改当前的记录设置。';
      return p.mode === 'background' ? '退出后，ActivityWatch 仍会在后台记录。' : '退出应用会同时停止由 HourInk 启动的记录。';
    }
    function showClose() {
      for (const item of options.querySelectorAll('input')) item.checked = item.value === savedClose;
      hint.textContent = savedClose === 'tray' ? '单击托盘图标查看速览，双击重新打开窗口。' :
        savedClose === 'exit' ? exitEffect(state) : '点击窗口关闭按钮或按 Alt + F4 时询问。';
    }
    async function closeChoice(choice, remember) {
      const result = await api.closeBehavior(choice, remember);
      if (!result.ok) throw Error();
      savedClose = result.data;
      showClose();
    }
    options.onchange = e => closeChoice(e.target.value).catch(()=>{
      showClose();
      hint.textContent = '保存失败，请重试。';
    });
    prompt.addEventListener('cancel',e=>{ if (answering) e.preventDefault(); });
    // The dialog's close event can arrive a frame after Escape. Clear the pending
    // choice as soon as the open attribute changes, before the next close request.
    new MutationObserver(()=>{
      if (!prompt.open) api.caption('cancelClose');
    }).observe(prompt,{attributes:true,attributeFilter:['open']});
    $('#cancelClose').onclick = ()=>{ if (!answering) prompt.close(); };
    prompt.onclick = async e => {
      const choice = e.target.dataset.choice;
      if (!choice || answering) return;
      answering = true;
      try {
        await closeChoice(choice,$('#rememberClose').checked);
        prompt.close();
      } catch {
        $('#closeMessage').textContent = '未能保存。请重试，或取消勾选「记住我的选择」。';
      } finally { answering = false; }
    };
    function show(p) {
      if (!p) return;
      state = p;
      showClose();
      for (const radio of fields.elements) {
        radio.checked = radio.value === p.mode;
        radio.disabled = busy;
      }
      root.dataset.recording = p.mode;
      toggle.textContent = p.stopped ? '恢复记录' : '停止记录';
      toggle.disabled = busy || !p.authorized || p.external;
      $('#recordTitle').textContent = p.external ? '独立采集正在运行' : p.stopped ? '记录已停止' : '本机记录';
      $('#recordNote').textContent = busy ? '正在切换，请稍候…' : p.external ?
        '当前使用独立运行的 ActivityWatch。请从它的菜单停止，再重新打开 HourInk。' :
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
    if (api.managedRecording) {
      fields.onchange = e=>select(e.target.value);
      toggle.onclick = ()=>select(state.stopped?'resume':'stop');
      document.querySelector('.settingsPages').addEventListener('click',e=>{
        if (e.target.closest('#backgroundTab')) select();
      });
      select();
    } else {
      fields.remove();
      toggle.closest('.recordAction').remove();
      warning.remove();
    }
    closeChoice().catch(()=>{hint.textContent='读取关窗设置失败，请重试。';});
    return (page,at) => {
      if (page === 'caption') maximizeButton(at.maximized);
      else if (page === 'closePrompt') {
        if (prompt.open) return;
        window.focusBrand?.finish(false);
        $('#rememberClose').checked = false;
        $('#closeMessage').textContent = '最小化到托盘后，双击托盘图标可重新打开窗口。' + exitEffect(at.recording);
        prompt.showModal();
      }
    };
  }
})();
