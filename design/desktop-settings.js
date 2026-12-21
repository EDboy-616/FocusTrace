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
  const root = document.documentElement;
  const tabs = [
    ['appearance','外观与显示','M4 4h16v12H4zM12 16v4m-4 0h8M7 8h5'],
    ['background','启动与后台','M12 2v10M6.3 5.8a9 9 0 1 0 11.4 0'],
    ['runtime','数据与同步','M4 10a8 8 0 0 1 14-4l2 3m0-5v5h-5M20 14a8 8 0 0 1-14 4l-2-3m0 5v-5h5'],
    ['privacy','隐私与存储','M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM9 12l2 2 4-5'],
    ['about','关于 FocusTrace','M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.5']
  ];
  for (const [key,label,path] of tabs) {
    const id = key + 'Tab', panelId = key === 'appearance' ? 'displaySettings' : key + 'Settings';
    const tab = $('#'+id) || document.createElement('button');
    tab.id = id;
    tab.innerHTML = '<svg class="uiIcon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>'+label;
    tab.setAttribute('aria-controls',panelId);
    tab.setAttribute('aria-pressed',key === 'appearance');
    nav.append(tab);
    if (!$('#'+panelId)) sheet.querySelector('.sheetFoot').insertAdjacentHTML('beforebegin',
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

  // Reuse the same preferences and theme previews as the title bar.
  const modes = document.createElement('fieldset');
  modes.className = 'schemeSettings';
  modes.innerHTML = '<legend>明暗模式</legend><div role="group" aria-label="明暗模式"></div>';
  $('#displaySettings .layouts').after(modes);
  for (const input of document.querySelectorAll('#lightList input')) {
    const button = document.createElement('button');
    button.innerHTML = input.nextElementSibling.innerHTML;
    button.dataset.scheme = input.value;
    button.onclick = () => input.click();
    modes.lastElementChild.append(button);
  }
  function scheme() {
    for (const button of modes.querySelectorAll('button'))
      button.setAttribute('aria-pressed',button.dataset.scheme === root.dataset.scheme);
  }
  scheme();
  new MutationObserver(scheme).observe(root,{attributes:true,attributeFilter:['data-scheme']});
  $('#displaySettings').insertAdjacentHTML('beforeend',`
    <div class="option"><span>窗口位置与大小<small id="windowHint" role="status">在当前屏幕居中，恢复默认大小。</small></span>
    <button class="settingAction" id="resetWindow">重置窗口</button></div>`);
  const startup = $('#desktopStartup').closest('label');
  const background = $('#backgroundSettings');
  background.innerHTML = `<div class="serviceGroup"><h3>登录 Windows 时</h3></div>
    <div id="loginPolicy" class="settingNote">候选版不接管现有登录任务。手动启动会打开主窗口，静默启动只显示托盘图标。</div>
    <div id="powerSection"><div class="serviceGroup"><h3>后台同步</h3></div>
    <p class="settingNote" id="powerHint"></p><div id="backgroundOptions" hidden></div>
    <div class="serviceMessage" role="status" id="powerMessage"></div></div>`;
  $('#loginPolicy').hidden = !api.prototype || api.installed;
  $('#powerSection').before(startup,$('.traySettings'));
  if (api.prototype) $('.traySettings').insertAdjacentHTML('beforeend',
    '<p class="settingNote">关窗后自动释放界面内存。托盘常驻时没有运行时长限制。</p>');
  for (const id of ['#background','#desktopBattery']) if ($(id)) $('#backgroundOptions').append($(id).closest('label'));
  $('#background').closest('label').querySelector('small').textContent = '最小化或收入托盘后，按「数据与同步」里的间隔同步。';
  $('#runtimeSettings').prepend($('#source').closest('.option'));
  $('#runtimeSettings .serviceHead').insertAdjacentHTML('afterend','<p class="settingNote" id="awState"></p>');
  $('#runtimeSettings').append($('#includeEstimates').closest('.option'));
  $('#runtimeSettings .serviceTip').textContent = '后台同步和电池策略可在「启动与后台」设置。';
  $('#privacySettings').innerHTML = `
    <div class="serviceGroup"><h3>本机数据库</h3><span id="dbSize"></span></div>
    <div class="option"><span>数据位置<small id="dbPath"></small></span>
      <button class="settingAction" id="openData">打开目录</button></div>
    <div class="option"><span>应用图标缓存<small>保存在 FocusTrace 数据库中，已计入占用。</small></span><span id="iconCount"></span></div>
    <div class="serviceGroup"><h3>备份与恢复</h3></div>
    <p class="settingNote">备份包含本机活动记录、窗口标题和图标，不含外观偏好。恢复会覆盖当前本机记录；恢复前会自动留存一份恢复前备份，恢复后界面会重新载入。</p>
    <div class="settingActions"><button class="settingAction" id="createBackup">创建备份</button>
      <button class="settingAction" id="openBackups">打开备份目录</button></div>
    <div class="serviceMessage" role="status" id="storageMessage"></div>
    <div id="backupList" class="backupList" aria-label="备份列表"></div>
    <div class="serviceGroup"><h3>标题与诊断</h3></div>
    <p class="settingNote">回看可在本机搜索窗口标题。托盘速览隐藏标题。诊断信息只列出软件版本和显示环境。复制后可自行分享，FocusTrace 不会自动上传日志。</p>`;
  const sign = '<svg class="sign" viewBox="0 0 109 100" fill="currentColor" aria-hidden="true"><path d="M30 32C35 11 43 1 60 1C71 1 78 9 75 17C73 24 62 23 62 16C62 12 58 11 55 14C51 17 49 22 47 30C68 29 84 24 98 19C108 16 113 29 102 34C94 37 87 39 79 41L73 73C72 80 74 83 80 81C89 77 95 83 91 91C88 97 80 100 73 99C58 98 53 89 56 72L61 44L44 46L38 76C35 91 27 100 14 99C4 99 -2 94 1 85C3 79 9 75 15 78C20 80 22 76 23 70L27 48C20 49 15 52 11 56C4 63 -3 57 2 47C7 38 17 34 30 32Z"/></svg>';
  const word = '<svg class="word" viewBox="0 0 438 62" fill="none" stroke="currentColor" stroke-width="10.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M7 54V16Q7 8 15 8H44M7 33H35M58 23H72Q80 23 80 31V46Q80 54 72 54H58Q50 54 50 46V31Q50 23 58 23ZM124 23H102Q94 23 94 31V46Q94 54 102 54H124M138 23V46Q138 54 146 54H160Q168 54 168 46V23M210 23H189C178 23 178 38 189 38H203C215 38 215 54 203 54H181"/><path stroke="var(--trace)" d="M221 8H261M241 8V54M265 54V31Q265 23 273 23H289M302 23H322Q330 23 330 31V54H308C297 54 297 39 308 39H329M373 23H352Q344 23 344 31V46Q344 54 352 54H373M428 54H397Q388 54 388 45V32Q388 23 397 23H421Q431 23 431 32V38H389"/></svg>';
  $('#aboutSettings').innerHTML = `
    <div class="product"><div class="lockup" role="img" aria-label="FocusTrace">${sign}${word}</div><div class="tagline"><span>See where your attention goes.</span><span id="version"></span></div></div>
    <div class="option"><span>版本更新<small>在浏览器查看 GitHub 发布记录。</small></span>
      <button class="settingAction" id="updates">查看发布页 ↗</button></div>
    <div class="serviceGroup"><h3>ActivityWatch 集成</h3></div>
    <p class="settingNote">FocusTrace 通过本机接口只读获取 ActivityWatch 的记录，独立保存统计数据。暂停同步或退出 FocusTrace 后，ActivityWatch 仍可继续采集。</p>
    <div class="option"><span>开源许可<small>© 2026 EDboy-616 · 安装目录内附 LICENSE.TimeTrace.txt</small></span><span>MIT</span></div>
    <div class="option"><span>诊断信息<small id="diagnostics"></small></span>
      <button class="settingAction" id="copyDiagnostic">复制信息</button></div>
    <div class="serviceMessage" role="status" id="aboutMessage"></div>`;

  const request = (action, arg) => api.preferences(action, arg).catch(()=>({ok:false}));
  const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad = n => String(n).padStart(2,'0');
  const backupTime = iso => {
    const date = new Date(iso);
    return Number.isFinite(date.getTime())
      ? `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}` : '';
  };
  let backups = [], pendingRestore = '', restoring = false, backingUp = false;
  function renderBackups() {
    const list = $('#backupList');
    if (sample) { list.replaceChildren(); return; }
    if (!backups.length) {
      list.innerHTML = '<p class="backupEmpty">还没有备份。创建后会显示在这里。</p>';
      return;
    }
    list.innerHTML = backups.map(item => {
      const title = item.kind === 'before-restore' ? '恢复前自动备份' : '手动备份';
      const meta = [backupTime(item.createdAt), (item.bytes/1048576).toFixed(2)+' MB',
        item.events == null ? '' : item.events+' 条记录', item.verified === true ? '创建时已校验' : '旧版备份']
        .filter(Boolean).join(' · ');
      const name = esc(item.name);
      const actions = restoring ? '' :
        `<button class="settingAction" type="button" data-backup-action="verify" data-backup-name="${name}">校验</button>
         <button class="settingAction" type="button" data-backup-action="restore" data-backup-name="${name}">恢复…</button>`;
      const confirm = pendingRestore === item.name && !restoring ?
        `<div class="backupConfirm" role="alert">
          <span>将用这份备份覆盖当前本机记录。恢复前会自动留存当前数据的恢复前备份。</span>
          <div class="settingActions">
            <button class="settingAction" type="button" data-backup-action="confirm" data-backup-name="${name}">确认恢复</button>
            <button class="settingAction" type="button" data-backup-action="cancel">取消</button>
          </div>
        </div>` : '';
      return `<div class="backupItem" data-backup-item="${name}">
        <div class="backupInfo"><strong>${title}</strong><small>${esc(meta)}</small></div>
        <div class="backupActions">${actions}</div>${confirm}</div>`;
    }).join('');
    if (restoring) list.querySelectorAll('button').forEach(b => { b.disabled = true; });
  }
  async function loadBackups() {
    const result = await request('backups');
    if (sample) return;
    backups = result.ok && Array.isArray(result.data.items) ? result.data.items : [];
    if (!result.ok) $('#storageMessage').textContent = '暂时无法读取备份列表。';
    renderBackups();
  }
  async function storage() {
    const actions = [$('#createBackup'),$('#openBackups'),$('#openData')];
    for (const button of actions) button.disabled = true;
    $('#dbPath').textContent = sample ? '切换到本机记录后可管理存储。' : '正在读取…';
    $('#iconCount').textContent = $('#dbSize').textContent = '';
    if (sample) {
      $('#storageMessage').textContent = '';
      backups = []; pendingRestore = '';
      renderBackups();
      return;
    }
    const result = await request('storage');
    if (sample) return;
    if (!result.ok) {
      $('#dbPath').textContent = '暂时无法读取数据库，请检查本机记录。';
      return;
    }
    $('#dbPath').textContent = result.data.path;
    $('#dbSize').textContent = (result.data.bytes / 1048576).toFixed(2)+' MB';
    $('#iconCount').textContent = result.data.icons+' 个';
    for (const button of actions) button.disabled = button.id === 'createBackup' && (backingUp || restoring);
    await loadBackups();
  }
  $('#privacyTab').onclick = storage;
  $('#aboutTab').onclick = async () => {
    const result = await request('about');
    if (!result.ok) return $('#aboutMessage').textContent = '暂时无法读取版本信息。';
    $('#version').textContent = 'v'+result.data.version+' · Windows 候选版 · x64';
    $('#diagnostics').textContent = result.data.diagnostics;
  };
  $('#createBackup').onclick = async () => {
    if (backingUp || restoring || sample) return;
    backingUp = $('#createBackup').disabled = true;
    $('#storageMessage').textContent = '正在创建并校验备份…';
    const result = await request('backup');
    backingUp = false;
    $('#createBackup').disabled = restoring;
    await loadBackups();
    $('#storageMessage').textContent = result.ok && result.data.verified ?
      `备份已通过校验（${result.data.events} 条记录），可在下方列表中查看。` : '未能完成备份，请检查磁盘空间和目录权限。';
  };
  $('#backupList').onclick = async event => {
    const button = event.target.closest('button[data-backup-action]');
    if (!button || restoring || sample) return;
    const action = button.dataset.backupAction, name = button.dataset.backupName || '';
    if (action === 'restore') {
      pendingRestore = name;
      $('#storageMessage').textContent = '';
      renderBackups();
      $('#backupList [data-backup-action="confirm"]')?.focus();
    } else if (action === 'cancel') {
      pendingRestore = '';
      renderBackups();
    } else if (action === 'verify') {
      $('#storageMessage').textContent = '正在校验备份…';
      const result = await request('verify-backup', name);
      if (!sample) $('#storageMessage').textContent = result.ok ?
        `备份校验通过（${result.data.events} 条记录）。` : '备份校验未通过，不能用于恢复。';
    } else if (action === 'confirm') {
      restoring = true;
      pendingRestore = '';
      $('#createBackup').disabled = true;
      $('#storageMessage').textContent = '正在校验备份并恢复…';
      renderBackups();
      const result = await request('restore', name);
      if (!result.ok) {
        restoring = false;
        $('#createBackup').disabled = false;
        $('#storageMessage').textContent = '恢复失败，当前记录保持不变。';
        await loadBackups();
        return;
      }
      try { sessionStorage.setItem('timetrace.restoreNotice', `已从备份恢复 ${result.data.events} 条记录`); } catch {}
      $('#storageMessage').textContent = '已恢复，正在重新载入记录…';
      location.reload();
    }
  };
  for (const [id,action,label,success] of [
    ['resetWindow','reset-window','windowHint','已在当前屏幕恢复默认窗口。'],
    ['openData','open-data','storageMessage','已打开数据目录。'],
    ['openBackups','open-backups','storageMessage','已打开备份目录。'],
    ['updates','updates','aboutMessage','已请求浏览器打开发布页。'],
    ['copyDiagnostic','copy','aboutMessage','诊断信息已复制。']
  ]) $('#'+id).onclick = async () => {
    $('#'+label).textContent = (await request(action)).ok ? success : '操作未完成，请稍后重试。';
  };

  const source = $('#sourceLabel'), button = document.createElement('button');
  for (const attr of source.attributes) button.setAttribute(attr.name,attr.value);
  button.textContent = source.textContent;
  button.setAttribute('aria-haspopup','dialog');
  button.setAttribute('aria-controls','settings');
  button.setAttribute('aria-description','打开数据与同步');
  source.replaceWith(button);
  button.onclick = () => { $('#settingsButton').click(); $('#runtimeTab').click(); $('#runtimeTab').focus(); };
  const shortcuts = [$('#settingsButton'),...document.querySelectorAll('#pages button')];
  shortcuts.forEach((el,i) => {
    const key = i || ',';
    el.setAttribute('aria-keyshortcuts','Control+'+key);
    el.title = el.textContent.trim()+'  Ctrl+'+key;
  });
  document.addEventListener('keydown', e => {
    if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || e.defaultPrevented || e.isComposing ||
        document.querySelector('dialog[open]') || e.target.closest('input,textarea,select,[contenteditable]')) return;
    const target = e.code === 'Comma' ? shortcuts[0] : /^[1-4]$/.test(e.key) && shortcuts[Number(e.key)];
    if (!target) return;
    e.preventDefault();
    if (!e.repeat) { target.focus(); target.click(); }
  });
})();
