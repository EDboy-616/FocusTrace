'use strict';
(() => {
  const api = window.timeTrace?.desktop;
  if (!api) return;
  try {
    const notice = sessionStorage.getItem('timetrace.restoreNotice');
    if (notice) {
      sessionStorage.removeItem('timetrace.restoreNotice');
      requestAnimationFrame(() => window.focusBrand?.notice?.(notice));
    }
  } catch {}
  const sheet = $('#settings'), nav = sheet.querySelector('.settingsPages');
  const tabs = [
    ['appearance','外观','外观与显示','M4 4h16v12H4zM12 16v4m-4 0h8M7 8h5'],
    ['background','启动','启动与后台','M12 2v10M6.3 5.8a9 9 0 1 0 11.4 0'],
    ['runtime','同步','数据与同步','M4 10a8 8 0 0 1 14-4l2 3m0-5v5h-5M20 14a8 8 0 0 1-14 4l-2-3m0 5v-5h5'],
    ['privacy','存储','存储与备份','M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM9 12l2 2 4-5'],
    ['about','关于','关于与诊断','M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.5']
  ];
  for (const [key,short,label,path] of tabs) {
    const id = key + 'Tab', panelId = key === 'appearance' ? 'displaySettings' : key + 'Settings';
    const tab = $('#'+id) || document.createElement('button');
    tab.id = id;
    tab.title = label;
    tab.setAttribute('aria-label', label);
    tab.innerHTML = '<svg class="uiIcon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>'+short;
    tab.setAttribute('aria-controls',panelId);
    tab.setAttribute('aria-pressed',key === 'appearance');
    nav.append(tab);
    if (!$('#'+panelId)) sheet.insertAdjacentHTML('beforeend',
      '<section class="sheetBody" id="'+panelId+'" hidden></section>');
    $('#'+panelId).setAttribute('aria-label',label);
  }
  nav.addEventListener('keydown', e => {
    const buttons = [...nav.children], i = buttons.indexOf(e.target), n = buttons.length;
    const next = {ArrowUp:i-1,ArrowLeft:i-1,ArrowDown:i+1,ArrowRight:i+1,Home:0,End:n-1}[e.key];
    if (i < 0 || !Number.isInteger(next)) return;
    e.preventDefault();
    const button = buttons[(next+n)%n];
    button.focus();
    button.click();
  });

  $('#displaySettings').insertAdjacentHTML('beforeend',`
    <div class="option"><span>窗口位置与大小<small id="windowHint" role="status"></small></span>
    <button class="settingAction" id="resetWindow">重置窗口</button></div>`);
  const background = $('#backgroundSettings');
  background.innerHTML = `${api.managedRecording ? '<div class="serviceGroup"><h3>启动模式</h3></div>' : ''}
    <div id="powerSection"><div class="serviceGroup"><h3>同步策略</h3></div>
    <p class="settingNote" id="powerHint"></p><div id="backgroundOptions" hidden></div>
    <div class="serviceMessage" role="status" id="powerMessage"></div></div>`;
  if (!api.macOS) $('#powerSection').before($('.traySettings'));
  else {
    background.insertAdjacentHTML('afterbegin',`
      <div class="serviceGroup"><h3>窗口与登录</h3></div>
      <p class="settingNote">关闭窗口后可从菜单栏打开速览。暂停同步只会暂停导入，退出 HourInk 不会关闭 ActivityWatch。</p>
      <label class="option" hidden><span>登录时打开 HourInk<small role="status" id="loginHint"></small></span>
        <input type="checkbox" role="switch" id="loginItem" disabled></label>`);
    const login = $('#loginItem'), note = $('#loginHint');
    // 仅显示系统能回读的状态。失焦后返回时再次核对，不能用本地偏好推断。
    let reading = 0, writing = false;
    async function refreshLogin(change) {
      if (writing) return;
      const id = ++reading;
      writing = typeof change === 'boolean';
      login.disabled = true;
      const result = await request('login-item',change);
      if (id !== reading) return;
      writing = false;
      const state = result.ok && result.data?.state;
      const known = ['enabled','disabled','pending','denied'].includes(state);
      login.closest('label').hidden = !known;
      login.checked = state === 'enabled';
      login.disabled = !known || state === 'pending' || state === 'denied';
      note.textContent = state === 'pending' ? '等待系统批准，请在系统设置中查看登录项。' :
        state === 'denied' ? '系统未允许启动，请检查登录项设置。' :
        typeof change === 'boolean' && login.checked !== change ? '设置未生效，已显示系统当前状态。' : '';
    }
    login.onchange = () => refreshLogin(login.checked);
    $('#backgroundTab').addEventListener('click',()=>refreshLogin());
    window.addEventListener('focus',()=>{ if (sheet.open && !background.hidden) refreshLogin(); });
  }
  for (const id of ['#background','#desktopBattery']) if ($(id)) $('#backgroundOptions').append($(id).closest('label'));
  $('#privacySettings').innerHTML = `
    <div class="serviceGroup"><h3>本机存储</h3><span id="dbSize"></span></div>
    <div class="option"><div><span>数据位置</span><small id="storageHint"></small>
      <div id="dbLocation" hidden><small id="dbPath"></small></div></div>
      <button class="settingAction" id="openData">打开目录</button></div>

    <div class="option" id="iconUsage" hidden><span>已缓存应用图标</span><span id="iconCount"></span></div>

    <div class="serviceGroup"><h3>备份与恢复</h3></div>
    <div class="settingActions"><button class="settingAction" id="createBackup" title="备份包含记录、窗口标题和图标">创建备份</button>
      <button class="settingAction" id="openBackups">打开备份目录</button></div>
    <div class="serviceMessage" role="status" id="storageMessage"></div>
    <div id="backupList" class="backupList" role="region" aria-label="备份列表"></div>`;
  $('#aboutSettings').innerHTML = `
    <div class="product">
      <div class="productName"><div class="lockup" role="img" aria-label="HourInk">${$('#identity').innerHTML}</div>
        <span id="version"></span></div>
    </div>
    <section id="softwareUpdate" hidden>
      <div class="option"><span><strong id="updateTitle">版本更新</strong>
        <small id="updateStatus" role="status"></small></span>
        <button class="settingAction" id="updateAction">检查更新</button></div>
      <progress id="updateProgress" aria-label="下载进度" max="100" hidden></progress>
      <label class="option"><span>自动检查更新<small>打开主窗口时每天检查一次 GitHub，不会自动下载。</small></span>
        <input type="checkbox" role="switch" id="autoUpdate"></label>
    </section>
    <div class="option"><span id="releaseLabel">版本更新</span>
      <div class="settingActions"><button class="settingAction" id="checkAgain" hidden>检查更新</button>
        <button class="settingAction" id="updates">查看发布页 ↗</button></div></div>
    <div class="serviceMessage" role="status" id="aboutMessage"></div>
    <div class="option"><span>使用入门</span><button class="settingAction" id="replayGuide">重看引导</button></div>
    <section><div class="serviceGroup"><h3>开源许可与组件</h3></div>
      <p class="settingNote">HourInk · MIT · © 2026 EDboy-616<br>ActivityWatch · MPL 2.0 · © ActivityWatch contributors<br>HourInk 独立开发，未经 ActivityWatch 官方背书。<br>Windows 版随附官方原版 0.14.5，源码获取方式见安装目录 ActivityWatch.txt，其他许可见 THIRD-PARTY.txt。</p>
    </section>
    <section><div class="serviceGroup"><h3>诊断信息</h3></div>
      <div class="option"><span><small id="diagnostics"></small></span>
        <button class="settingAction" id="copyDiagnostic" title="仅复制版本、显示环境与连接状态">复制信息</button></div>
      <div class="serviceMessage" role="status" id="copyMessage"></div>
    </section>`;

  const request = (action, arg) => api.preferences(action, arg).catch(()=>({ok:false}));
  const backupTime = iso => {
    const date = new Date(iso);
    return Number.isFinite(date.getTime())
      ? `${dateKey(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}` : '';
  };
  let backups = [], pendingRestore = '', busy = false;
  sheet.addEventListener('cancel', event => {
    if (pendingRestore && !$('#privacySettings').hidden) {
      event.preventDefault();
      $('#backupList [data-backup-action="cancel"]')?.click();
    }
  });
  const storageMessage = $('#storageMessage');
  const create = $('#createBackup');
  async function runBackup(action, message, name) {
    busy = create.disabled = true;
    pendingRestore = '';
    storageMessage.textContent = message;
    renderBackups();
    const result = await request(action, name);
    busy = false;
    create.disabled = sample;
    return result;
  }
  function renderBackups() {
    const list = $('#backupList');
    if (sample) { list.replaceChildren(); return; }
    if (!backups.length) {
      list.innerHTML = '<p class="backupEmpty">还没有备份。</p>';
      return;
    }
    list.innerHTML = backups.map(item => {
      const title = item.kind === 'before-restore' ? '恢复前自动备份' : '手动备份';
      const meta = [backupTime(item.createdAt), (item.bytes/1048576).toFixed(2)+' MB',
        item.events == null ? '' : item.events+' 条记录', item.verified === true ? '创建时已校验' : '旧版备份']
        .filter(Boolean).join(' · ');
      const name = esc(item.name);
      const actions = busy || pendingRestore === item.name ? '' :
        `<button class="settingAction" type="button" data-backup-action="verify">校验</button>
         <button class="settingAction" type="button" data-backup-action="restore">恢复…</button>`;
      const confirm = pendingRestore === item.name ?
        `<div class="backupConfirm" role="alert">
          <span>恢复将覆盖当前记录。HourInk 会先备份现有记录，再恢复并重新载入。</span>
          <div class="settingActions">
            <button class="settingAction" type="button" data-backup-action="confirm">覆盖并恢复</button>
            <button class="settingAction" type="button" data-backup-action="cancel">取消</button>
          </div>
        </div>` : '';
      return `<div class="backupItem" data-backup-item="${name}">
        <div class="backupInfo"><strong>${title}</strong><small>${esc(meta)}</small></div>
        <div class="backupActions">${actions}</div>${confirm}</div>`;
    }).join('');
  }
  async function loadBackups() {
    const result = await request('backups');
    if (sample) return;
    if (!result.ok) {
      $('#backupList').replaceChildren();
      storageMessage.textContent = '暂时无法读取备份列表。';
      return;
    }
    backups = result.data.items;
    renderBackups();
  }
  async function storage() {
    pendingRestore = '';
    $('#backupList').replaceChildren();
    const actions = [create,$('#openBackups'),$('#openData')];
    for (const button of actions) button.disabled = true;
    $('#dbLocation').hidden = true;
    $('#iconUsage').hidden = true;
    $('#dbPath').textContent = '';
    $('#storageHint').textContent = sample ? '示例模式不可用' : '正在读取…';
    $('#iconCount').textContent = $('#dbSize').textContent = '';
    if (sample) {
      storageMessage.textContent = '';
      backups = [];
      return;
    }
    const result = await request('storage');
    if (sample) return;
    if (!result.ok) {
      $('#storageHint').textContent = '暂时无法读取数据库，请检查本机记录。';
      return;
    }
    $('#dbPath').textContent = result.data.path;
    $('#dbLocation').hidden = !result.data.path;
    $('#storageHint').textContent = '';
    $('#dbSize').textContent = (result.data.bytes / 1048576).toFixed(2)+' MB';
    $('#iconCount').textContent = result.data.icons+' 个';
    $('#iconUsage').hidden = false;
    for (const button of actions) button.disabled = button === create && busy;
    await loadBackups();
  }
  $('#privacyTab').onclick = storage;
  $('#source')?.addEventListener('change', () => {
    if (sample || !$('#privacySettings').hidden) storage();
  });
  $('#aboutTab').onclick = async () => {
    $('#aboutMessage').textContent = $('#copyMessage').textContent = '';
    const result = await request('about');
    if (!result.ok) return $('#aboutMessage').textContent = '暂时无法读取版本信息。';
    $('#version').textContent = 'v'+result.data.version;
    $('#diagnostics').textContent = result.data.diagnostics;
  };
  async function setupUpdates() {
    const initial = await request('update-state');
    if (!initial.ok) return;
    const gear = $('#settingsButton'), about = $('#aboutTab'), title = gear.title;
    const button = $('#updateAction'), automatic = $('#autoUpdate'), progress = $('#updateProgress');
    $('#softwareUpdate').hidden = false;
    $('#releaseLabel').textContent = 'GitHub';
    const errors = {
      checkFailed:'暂时无法连接 GitHub，请稍后重试。',
      missing:'暂未找到可校验的 Windows 安装包，请稍后重试。',
      downloadFailed:'下载失败，请检查网络和可用空间。',
      checksum:'安装包校验失败，已阻止安装。请重新下载。',
      installFailed:'未能完成更新，请从发布页手动安装。',
      storage:'无法读写更新目录，请检查磁盘和权限。',
    };
    function render(state) {
      const {version,phase,percent,size,checked} = state;
      const pending = ['checking','verifying','installing','storage'].includes(phase);
      const downloading = phase === 'downloading', ready = phase === 'ready';
      const canDownload = version && !['checkFailed','missing','installFailed','storage'].includes(phase);
      const hint = version ? '，发现新版本 v'+version : '';
      for (const el of [gear,about]) {
        el.toggleAttribute('data-update',!!version);
        el.setAttribute('aria-label',(el === gear ? '设置' : '关于与诊断')+hint);
      }
      gear.title = title+hint;
      about.title = '关于与诊断'+hint;
      $('#updateTitle').textContent = version ? '发现新版本 v'+version : '版本更新';
      $('#updateStatus').textContent = errors[phase] || ({
        idle:'检查 GitHub 上的最新正式版。',
        checking:'正在检查更新…',
        current:'已是最新版本 · '+backupTime(checked),
        available:'Windows x64 · '+Math.ceil(size/1048576)+' MB',
        cached:'已下载，联网校验后即可重启更新。',
        downloading:'正在下载 '+percent+'% · '+Math.ceil(size/1048576)+' MB',
        verifying:'正在校验安装包…',
        ready:'校验通过。将重启 HourInk，保留记录和设置。',
        installing:'正在更新，完成后会自动打开 HourInk。',
      })[phase];
      automatic.checked = state.automatic;
      automatic.disabled = pending || downloading;
      progress.hidden = !downloading;
      progress.value = percent || 0;
      button.disabled = pending;
      button.dataset.action = downloading ? 'cancel' : ready ? 'install' : canDownload ? 'download' : 'check';
      button.textContent = downloading ? '取消下载' : ready ? '重启并更新' : phase === 'cached' ? '校验安装包' :
        phase === 'installing' ? '正在更新' : phase === 'verifying' ? '校验中' : phase === 'checking' ? '检查中' :
        canDownload ? '下载最新版' : '检查更新';
      $('#checkAgain').hidden = !canDownload || pending || downloading;
    }
    async function run(action,value) {
      const result = await request('update-'+action,value);
      if (result.ok) render(result.data);
      else $('#updateStatus').textContent = '操作未完成，请稍后重试。';
    }
    render(initial.data);
    button.onclick = ()=>run(button.dataset.action);
    $('#checkAgain').onclick = ()=>run('check');
    automatic.onchange = ()=>run('automatic',automatic.checked);
    const stop = api.listen(({page,state})=>{ if (page === 'update') render(state); });
    const due = ()=>{ if (!document.hidden) run('due'); };
    setTimeout(due,5000);
    const timer = setInterval(due,3600000);
    document.addEventListener('visibilitychange',due);
    window.addEventListener('pagehide',()=>{ clearInterval(timer); stop(); },{once:true});
  }
  create.onclick = async () => {
    if (busy || sample) return;
    const result = await runBackup('backup', '正在创建并校验备份…');
    if (sample) return;
    storageMessage.textContent = result.ok && result.data.verified ?
      `备份已通过校验（${result.data.events} 条记录）` : '未能完成备份，请检查磁盘空间和目录权限。';
    await loadBackups();
  };
  $('#backupList').onclick = async event => {
    const button = event.target.closest('button[data-backup-action]');
    if (!button || busy || sample) return;
    const action = button.dataset.backupAction, name = button.closest('[data-backup-item]').dataset.backupItem;
    const focus = key => $('#backupList [data-backup-item="' + CSS.escape(name) + '"] [data-backup-action="' + key + '"]')?.focus();
    if (action === 'restore' || action === 'cancel') {
      pendingRestore = action === 'restore' ? name : '';
      storageMessage.textContent = '';
      renderBackups();
      focus(pendingRestore ? 'cancel' : 'restore');
    } else if (action === 'verify') {
      const result = await runBackup('verify-backup', '正在校验备份…', name);
      if (sample) return;
      storageMessage.textContent = result.ok ?
        `备份校验通过（${result.data.events} 条记录）。` : '备份校验未通过，请检查备份文件。';
      renderBackups();
      focus('verify');
    } else if (action === 'confirm' && name && pendingRestore === name) {
      const result = await runBackup('restore', '正在校验备份并恢复…', name);
      if (!result.ok) {
        if (sample) return;
        storageMessage.textContent = result.error?.code === 'UNAVAILABLE' ?
          '正在处理其他任务，请稍后重试。' : '未能确认恢复结果，请检查当前记录和恢复前的备份。';
        return loadBackups();
      }
      try { sessionStorage.setItem('timetrace.restoreNotice', `已从备份恢复 ${result.data.events} 条记录`); } catch {}
      location.reload();
    }
  };
  for (const [id,action,label,success] of [
    ['resetWindow','reset-window','windowHint','已在当前屏幕恢复默认窗口。'],
    ['openData','open-data','storageMessage','已打开数据目录。'],
    ['openBackups','open-backups','storageMessage','已打开备份目录。'],
    ['updates','updates','aboutMessage','已请求浏览器打开发布页。'],
    ['copyDiagnostic','copy','copyMessage','诊断信息已复制。']
  ]) $('#'+id).onclick = async () => {
    $('#'+label).textContent = (await request(action)).ok ? success : '操作未完成，请稍后重试。';
  };

  const source = $('#sourceLabel'), button = document.createElement('button');
  for (const attr of source.attributes) button.setAttribute(attr.name,attr.value);
  button.textContent = source.textContent;
  button.setAttribute('aria-controls','settings');
  button.setAttribute('aria-description','打开数据与同步');
  source.replaceWith(button);
  button.onclick = () => { if (!sheet.open) $('#settingsButton').click(); $('#runtimeTab').click(); $('#runtimeTab').focus(); };
  const shortcuts = [$('#settingsButton'),...document.querySelectorAll('#pages button')];
  shortcuts.forEach((el,i) => {
    const key = i || ',';
    el.setAttribute('aria-keyshortcuts',(api.macOS ? 'Meta+' : 'Control+')+key);
    el.title = el.textContent.trim()+(api.macOS ? '  ⌘' : '  Ctrl+')+key;
  });
  if (!api.macOS && !sample) setupUpdates();
  document.addEventListener('keydown', e => {
    const modifier = api.macOS ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    if (!modifier || e.altKey || e.shiftKey || e.defaultPrevented || e.isComposing ||
        document.querySelector('dialog:modal') || e.target.closest('input,textarea,select,[contenteditable]')) return;
    const target = e.code === 'Comma' ? shortcuts[0] : /^[1-4]$/.test(e.key) && shortcuts[Number(e.key)];
    if (!target) return;
    e.preventDefault();
    if (!e.repeat) { target.focus(); target.click(); }
  });
})();
