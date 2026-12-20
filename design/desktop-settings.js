'use strict';
(() => {
  const api = window.timeTrace?.desktop;
  if (!api) return;
  const sheet = $('#settings'), nav = sheet.querySelector('.settingsPages');
  const root = document.documentElement;
  const tabs = [
    ['appearance','外观与显示','M4 4h16v12H4zM12 16v4m-4 0h8M7 8h5'],
    ['background','启动与后台','M12 2v10M6.3 5.8a9 9 0 1 0 11.4 0'],
    ['runtime','数据与同步','M4 10a8 8 0 0 1 14-4l2 3m0-5v5h-5M20 14a8 8 0 0 1-14 4l-2-3m0 5v-5h5'],
    ['privacy','隐私与存储','M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM9 12l2 2 4-5'],
    ['about','关于时迹','M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.5']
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
  $('#loginPolicy').hidden = !api.prototype;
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
    <div class="option"><span>应用图标缓存<small>保存在时迹数据库中，已计入占用。</small></span><span id="iconCount"></span></div>
    <div class="serviceGroup"><h3>备份与恢复</h3></div>
    <p class="settingNote">备份包含本机活动记录、窗口标题和图标，不含外观偏好。请妥善保管。当前版本仅支持创建和校验备份，暂不支持在应用内覆盖恢复。</p>
    <div class="settingActions"><button class="settingAction" id="createBackup">创建备份</button>
      <button class="settingAction" id="openBackups">打开备份目录</button></div>
    <div class="serviceMessage" role="status" id="storageMessage"></div>
    <div class="serviceGroup"><h3>标题与诊断</h3></div>
    <p class="settingNote">回看可在本机搜索窗口标题。托盘速览隐藏标题。诊断信息只列出软件版本和显示环境。复制后可自行分享，时迹不会自动上传日志。</p>`;
  $('#aboutSettings').innerHTML = `
    <div class="product"><div class="brand"><strong>时迹</strong></div><span id="version"></span></div>
    <div class="option"><span>版本更新<small>在浏览器查看 GitHub 发布记录。</small></span>
      <button class="settingAction" id="updates">查看发布页 ↗</button></div>
    <div class="serviceGroup"><h3>ActivityWatch 集成</h3></div>
    <p class="settingNote">时迹通过本机接口只读获取 ActivityWatch 的记录，独立保存统计数据。暂停同步或退出时迹后，ActivityWatch 仍可继续采集。</p>
    <div class="option"><span>开源许可<small>© 2026 EDboy-616 · 安装目录内附 LICENSE.TimeTrace.txt</small></span><span>MIT</span></div>
    <div class="option"><span>诊断信息<small id="diagnostics"></small></span>
      <button class="settingAction" id="copyDiagnostic">复制信息</button></div>
    <div class="serviceMessage" role="status" id="aboutMessage"></div>`;

  const request = action => api.preferences(action).catch(()=>({ok:false}));
  async function storage() {
    const actions = [$('#createBackup'),$('#openBackups'),$('#openData')];
    for (const button of actions) button.disabled = true;
    $('#dbPath').textContent = sample ? '切换到本机记录后可管理存储。' : '正在读取…';
    $('#iconCount').textContent = $('#dbSize').textContent = '';
    if (sample) {
      $('#storageMessage').textContent = '';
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
    for (const button of actions) button.disabled = button.id === 'createBackup' && backingUp;
  }
  let backingUp = false;
  $('#privacyTab').onclick = storage;
  $('#aboutTab').onclick = async () => {
    const result = await request('about');
    if (!result.ok) return $('#aboutMessage').textContent = '暂时无法读取版本信息。';
    $('#version').textContent = 'v'+result.data.version+' · Windows 候选版';
    $('#diagnostics').textContent = result.data.diagnostics;
  };
  $('#createBackup').onclick = async () => {
    if (backingUp || sample) return;
    backingUp = $('#createBackup').disabled = true;
    $('#storageMessage').textContent = '正在创建并校验备份…';
    const result = await request('backup');
    backingUp = $('#createBackup').disabled = false;
    $('#storageMessage').textContent = result.ok && result.data.verified ?
      '备份已通过校验，可在备份目录中查看。' : '未能完成备份，请检查磁盘空间和目录权限。';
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
