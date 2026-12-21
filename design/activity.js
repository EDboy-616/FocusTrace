'use strict';
(() => {
  const runtime = window.activityRuntime;
  if (!runtime) return;
  const panel = $('#runtimeSettings'), sheet = $('#settings'), head = panel.querySelector('.serviceHead');
  const button = $('#syncNow'), label = button.querySelector('span'), message = $('#serviceMessage');
  const meter = $('#serviceState'), time = $('#serviceTime'), source = $('#sourceLabel');
  const heading = document.createElement('div');
  heading.className = 'serviceGroup';
  heading.innerHTML = '<h3>同步设置</h3>';
  heading.append(time);
  head.before(heading);
  head.prepend(Object.assign(document.createElement('b'),{id:'awName',textContent:'ActivityWatch'}));
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden','true');
  $('#awName').after(canvas);
  message.after(Object.assign(document.createElement('div'), {id:'awOptions'}));
  const options = $('#awOptions');
  options.innerHTML = `
    <div class="option" id="pauseRow"><span>同步管理</span>
      <button class="settingAction" id="awPause" title="暂停同步后，ActivityWatch 仍可记录">暂停同步</button></div>
    <section id="awAdvanced"><div class="serviceGroup"><h3>读取权限与连接详情</h3>
        <span id="awStopHint" tabindex="0" aria-label="怎样停止记录？">ⓘ</span></div>
      <p class="settingNote" id="awInfo"></p>
      <div class="settingActions">
        <button class="settingAction" id="awCheck">重新检测</button>
        <button class="settingAction" id="awInstall" hidden>安装 ActivityWatch</button>
        <button class="settingAction" id="awOfficial">官方安装页 ↗</button>
        <button class="settingAction" id="awAccess" title="收回权限后保留已存记录，重新授权时可能补读期间的活动">收回读取权限</button>
      </div>
    </section>`;
  const advanced = $('#awAdvanced');
  message.insertAdjacentHTML('beforebegin','<p class="settingNote" id="awState" role="status"></p>');
  options.prepend($('#serviceOptions'));
  advanced.before($('#source').closest('.option'),$('#includeEstimates').closest('.option'));
  const frequency = $('#automatic').closest('label').firstElementChild;
  frequency.append($('#nextSync'));
  $('#serviceOptions .serviceGroup').remove();
  const confirm = document.createElement('div');
  confirm.className = 'awConfirm';
  confirm.hidden = true;
  confirm.innerHTML = '<p></p><div class="settingActions"><button class="settingAction">取消</button><button class="settingAction"></button></div>';
  head.after(confirm);
  let confirmAction, action, busy = false, serial = 0, timer;
  function ask(key) {
    confirmAction = key;
    confirm.hidden = false;
    confirm.querySelector('p').textContent = key === 'grant' ?
      '允许 FocusTrace 读取 ActivityWatch 的前台应用、窗口标题和空闲记录并保存在本机？首次读取最近 48 小时，恢复授权后可能补读更早的未同步记录。' :
      '安装并启动官方 ActivityWatch 0.14.4？它会在本机记录前台应用、窗口标题和空闲状态，退出 FocusTrace 后仍可记录。下次登录不自动启动。';
    confirm.querySelector('button:last-child').textContent = key === 'grant' ? '允许读取并连接' : '安装并开始记录';
    confirm.querySelector('button').focus();
  }
  confirm.querySelector('button').onclick = () => { confirm.hidden = true; button.focus(); };
  confirm.querySelector('button:last-child').onclick = () => { confirm.hidden = true; control(confirmAction); };
  const shown = () => !document.hidden && sheet.open && !panel.hidden;
  const stamp = value => value ? new Date(value).toLocaleString('zh-CN',{
    ...(new Date(value).toDateString() === new Date().toDateString() ? {} : {month:'numeric',day:'numeric'}),
    hour:'2-digit',minute:'2-digit',hourCycle:'h23',
  }) : '—';
  const evidence = value => typeof value === 'number' ? stamp(value) :
    ({missing:'未发现',empty:'等待首条',invalid:'时间异常'})[value] || '未核对';
  function describe(s) {
    if (sample) return ['示例模式','idle','sample','切换记录'];
    if (!s) return ['正在检查','idle','check','重试'];
    if (!s.authorized) return ['未授权','idle','grant','授权连接'];
    if (s.paused) return ['同步已暂停','idle','resume','恢复同步'];
    const h = s.health, sync = s.sync, now = Date.now();
    if (!h || now-h.checked > 45000) return ['正在检查','idle','sync','立即同步'];
    if (h.state !== 'online') {
      if (h.state === 'denied') return ['访问受限','down','help','查看原因'];
      if (h.state === 'unknown') return ['端口冲突','down','help','查看原因'];
      if (now < h.retryAt || now-h.since < 1900) return ['正在重连','down','wait','重连中'];
      if (h.installation === 'stopped') return ['未启动','down','start','启动'];
      if (h.installation === 'absent') return ['未找到服务','down','help','安装选项'];
      return ['连接失败','down','check','重试'];
    }
    if (now-h.restored < 1400) return ['已恢复','join','sync','立即同步'];
    if (sync.failure === 'storage') return ['写入失败','idle','sync','重试同步'];
    if (!s.automatic && !sync.at && !sync.failure) return ['已连接','idle','sync','立即同步'];
    for (const [key,name] of [['window','窗口'],['afk','空闲']]) {
      const t = h[key];
      if (t === 'empty' || t === 'missing') return now-h.since < 60000 ?
        ['等待首条记录','idle','check','重新检测'] : [name+'记录缺失','idle','help','查看原因'];
      if (typeof t === 'number' && now-t>300000 && now-h.since>=60000)
        return [name+'记录延迟','idle','help','查看原因'];
    }
    if (sync.failure) return ['同步失败','idle','sync','重试同步'];
    if (!sync.at) return [s.syncing ? '核对记录' : '已连接','idle','sync','立即同步'];
    if (sync.stale) return ['记录待更新','idle','sync','立即同步'];
    if (sync.missing) return ['历史有缺口',h.window || sync.channels?.window ? 'live' : 'idle','sync','立即同步'];
    if ((!sync.successAt || now-sync.successAt > 300000) && !h.window) return ['已连接','idle','sync','立即同步'];
    return ['记录正常','live','sync','立即同步'];
  }
  function render(s, pending) {
    const [text,mode,key,title] = describe(s);
    const sync = s?.sync, h = s?.health;
    if (s && !pending && !sync.failure && !sync.pending && !sync.stale && !sync.missing &&
        !busy && s.authorized) message.textContent = '';
    action = key;
    meter.textContent = text;
    meter.toggleAttribute('data-offline',mode !== 'live');
    time.textContent = sample ? '' : sync?.at ? '已确认至 '+stamp(sync.at) : '尚无确认记录';
    $('#awName').textContent = sample || s?.paused ? 'FocusTrace' : 'ActivityWatch';
    button.hidden = false;
    button.disabled = busy || !!pending || key==='wait' || (key==='sync' && s?.syncing);
    button.dataset.actionLabel = title;
    // 只有正常的同步动作可以短暂显示回执。异常、暂停和授权动作立即恢复真实文案。
    if (title !== '立即同步') delete button.dataset.receipt;
    if (!button.dataset.receipt && pending !== 'sync') label.textContent = busy ? '请稍候' : title;
    button.setAttribute('aria-label',label.textContent);
    $('#pauseRow').hidden = !s?.authorized || s.paused;
    $('#awCheck').disabled = !!s?.paused;
    $('#awInstall').hidden = h?.installation !== 'absent';
    $('#awOfficial').hidden = mode !== 'down';
    advanced.hidden = sample || !s?.authorized;
    const stopHint = $('#awStopHint');
    stopHint.title = s?.linked
      ? '停止记录可在 FocusTrace 托盘菜单选择「退出并停止记录」。'
      : '独立运行时，在 ActivityWatch 托盘菜单选择 Quit ActivityWatch 可停止记录。';
    stopHint.setAttribute('aria-label',stopHint.title);
    $('#awInfo').textContent = !s?.authorized ? '未读取 ActivityWatch 活动记录。' :
      s.paused ? '暂停期间不会自动导入。' :
      (h?.state === 'online' ? '本机服务 '+h.version : text)+'　检查 '+stamp(h?.checked)+
      '\n窗口 '+evidence(h?.window ?? sync?.channels?.window)+'　空闲 '+evidence(h?.afk ?? sync?.channels?.afk)+
      (sync?.successAt ? '\n上次成功同步 '+stamp(sync.successAt) : '');
    $('#awState').textContent = h?.state === 'unknown' ? '本机 5600 端口未识别为 ActivityWatch，请检查占用。' :
      h?.state === 'denied' ? '本机服务拒绝访问，请检查访问权限。' :
      h?.installation === 'absent' ? '如有便携版，请先启动它，再重新检测。' :
      s?.linked && (mode === 'down' || text.includes('缺失')) ? '请先重新检测。若仍未恢复，从托盘退出 FocusTrace 后再打开。' :
      mode === 'down' ? '请检查本机连接，或重新启动 ActivityWatch。' :
      text.includes('缺失') ? '右键 ActivityWatch 托盘图标，在 Modules 检查 aw-watcher-window 和 aw-watcher-afk 是否已启用。' :
      sync?.missing ? '部分历史时段缺少记录。已保留可确认的时段，可尝试重新同步。' :
      sync?.pending ? '最近几条记录还在核对。' :
      text.includes('延迟') ? '锁屏或休眠会影响更新时间，请稍后重新检测。' : '';
    $('#awCheck').textContent = key === 'help' && h?.state === 'online' ? '重新同步' : '重新检测';
    source.dataset.health = sample ? '' : mode;
    if (!sample && (key==='help'||key==='start'||key==='check') && s) source.textContent = '需要处理';
    else if (source.textContent === '需要处理') source.textContent = sample ? '示例数据' : '本机记录';
    const stopped = sample || !s?.authorized || s.paused;
    stars(stopped ? 'pause' : mode);
  }
  async function control(key) {
    if (busy || sample) return;
    busy = true;
    ++serial;
    button.disabled = true;
    message.textContent = key === 'install' ? '正在验证并安装官方组件…' : '';
    try {
      const response = await window.timeTrace.sync.control({action:key});
      if (!response.ok) throw Error();
      runtime.update(response.data);
      if (key === 'revoke') message.textContent = '已停止读取，已存记录保留。';
    } catch { message.textContent = '操作未完成。请重新检测或查看官方安装选项。'; }
    finally {
      busy = false;
      render(runtime.current());
      schedule(true);
    }
  }
  function primary() {
    if (action === 'sync') return runtime.run();
    if (action === 'sample') return $('#sourceTrigger').click();
    if (action === 'grant') return ask('grant');
    if (action === 'help') { $('#awCheck').focus(); return; }
    if (action && action !== 'wait') control(action);
  }
  $('#awAccess').onclick = () => control('revoke');
  $('#awPause').onclick = () => control('pause');
  $('#awCheck').onclick = () => action === 'help' && runtime.current()?.health?.state === 'online' ?
    runtime.run() : control('details');
  $('#awInstall').onclick = () => ask('install');
  $('#awOfficial').onclick = () => control('official');
  function schedule(now = false) {
    clearTimeout(timer);
    const id = ++serial;
    if (document.hidden || sample) return;
    const current = runtime.current();
    if (!now && (current?.paused || current?.authorized === false)) return;
    const h = current?.health;
    const age = Date.now()-h?.since;
    const delay = h?.state === 'online' && Date.now()-h.restored < 1400 ? 1500 :
      h && h.state !== 'online' && age<20000 ? age<2000 ? 2000 : age<5000 ? 3000 : age<10000 ? 5000 : 10000 :
      shown() ? 10000 : 30000;
    timer = setTimeout(async () => {
      if (busy || sample || document.hidden) return;
      try {
        const result = await window.timeTrace.sync.control({action:shown() ? 'details' : 'check'});
        if (result.ok && id === serial) runtime.update(result.data);
      } catch { /* 关闭界面时通信可能已断开 */ }
      finally { if (id === serial) schedule(); }
    },now ? 0 : delay);
  }

  const stars = syncStars(canvas, shown);
  new MutationObserver(()=>{ confirm.hidden = true; stars(); schedule(shown()); })
    .observe(panel,{attributes:true,attributeFilter:['hidden']});
  sheet.addEventListener('close',()=>{ confirm.hidden = true; stars(); schedule(); });
  document.addEventListener('visibilitychange',()=>{ stars(); schedule(true); });
  for (const event of ['focus','timetrace-sync']) window.addEventListener(event,()=>schedule(true));
  $('#source').addEventListener('change',()=>{ confirm.hidden = true; schedule(true); });
  window.activityPanel = {render,primary};
  schedule(true);
})();

// 只在同步栏可见时绘制，服务检查和窗口隐藏都不重置星流的相位。
function syncStars(canvas, shown) {
  const root = document.documentElement;
  const ctx = canvas.getContext('2d'), reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const tick = syncStardust.createClock('pause');
  let frame = 0, state = 'pause', last = 0, visible = false;
  function draw(now) {
    frame = 0;
    if (!shown() || !visible) return;
    const w = canvas.clientWidth, h = canvas.clientHeight, scale = devicePixelRatio;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w*scale) || canvas.height !== Math.round(h*scale)) {
      canvas.width = Math.round(w*scale);
      canvas.height = Math.round(h*scale);
    }
    const dt = last ? Math.min(.064,(now-last)/1000) : 0;
    const {time,flow,gap,moving} = tick(state,dt,reduce.matches || root.dataset.motion === 'reduce');
    last = moving ? now : 0;
    ctx.setTransform(scale,0,0,scale,0,scale*h/2);
    ctx.clearRect(0,-h/2,w,h);
    syncStardust.draw(ctx,w,h,time,flow,gap,root.dataset.theme === 'dark');
    if (moving) frame = requestAnimationFrame(draw);
  }
  function update(mode=state) {
    state = mode;
    if (!shown() || !visible) {
      cancelAnimationFrame(frame);
      frame = last = 0;
    } else if (!frame) frame = requestAnimationFrame(draw);
  }
  new IntersectionObserver(([entry])=>{ visible=entry.isIntersecting; update(); }).observe(canvas);
  new ResizeObserver(()=>update()).observe(canvas);
  new MutationObserver(()=>update()).observe(root,{attributes:true,attributeFilter:['data-theme','data-motion']});
  reduce.addEventListener('change',()=>update());
  return update;
}
