'use strict';
(() => {
  const runtime = window.activityRuntime;
  if (!runtime) return;
  const managedRecording = window.timeTrace.desktop.managedRecording;
  const panel = $('#runtimeSettings'), sheet = $('#settings'), head = panel.querySelector('.serviceHead');
  const button = $('#syncNow'), label = button.querySelector('span'), message = $('#serviceMessage');
  const meter = $('#serviceState'), time = $('#serviceTime'), source = $('#sourceLabel');
  const marks = {
    pulse:'M8 20h6l3.5-8 5.3 16 3.3-8H32',
    live:'M12 20.4l5.3 5.3L28.5 14',
    ready:'M20 14v6l4.5 2.7',
    pause:'M16.6 14v12m6.8-12v12',
    issue:'M20 12.6v9.3m0 5.1v.3',
    down:'M13.6 13.6l12.8 12.8m-12.8 0 12.8-12.8',
    locked:'M14 18h12v10H14zM16.3 18v-3.4a3.7 3.7 0 1 1 7.4 0V18',
    sample:'M12 16l8-4 8 4-8 4zM12 21l8 4 8-4m-16 4.5 8 4 8-4'
  };
  const endpoint = `<span class="pulseIcon" role="img" tabindex="0">
    <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16.4" stroke-width="2.25"/><path/></svg>
  </span>`;
  const stream = document.createElement('div');
  stream.className = 'pulseStream';
  stream.innerHTML = endpoint+'<canvas aria-hidden="true"></canvas>'+endpoint;
  const [origin,canvas,result] = stream.children;
  origin.id = 'awName';
  function icon(node,shape,text) {
    node.setAttribute('aria-label',text);
    node.querySelector('path').setAttribute('d',marks[shape]);
  }
  const controls = meter.parentElement;
  controls.className = 'pulseControls';
  controls.insertAdjacentHTML('beforeend',`
    <div class="pulseReadout" role="status"></div>
    <div id="pauseRow" hidden><button id="awPause" title="暂停同步后，ActivityWatch 仍可记录">暂停同步</button></div>`);
  const readout = controls.querySelector('.pulseReadout');
  readout.append(meter,time);
  controls.append(button,$('#chooseSource'));
  head.prepend(stream);
  message.after(Object.assign(document.createElement('div'), {id:'awOptions'}));
  const options = $('#awOptions');
  options.innerHTML = `
    <section id="awAdvanced">
      <div class="serviceGroup"><h3>连接与权限</h3>
        <span id="awStopHint" tabindex="0" aria-label="怎样停止记录？">ⓘ</span>
        <button class="settingAction" id="awCheck">重新检测</button>
      </div>
      <div id="awInfo">
        <div class="option"><span>本机服务</span><span id="awServer"></span></div>
        <div class="option"><span>最近记录</span><span id="awLatest"></span></div>
      </div>
      <div class="option"><span>读取权限</span>
        <button class="settingAction" id="awAccess" title="收回权限后保留已存记录，重新授权时可能补读期间的活动">收回读取权限</button>
      </div>
      <div class="settingActions">
        <button class="settingAction" id="awInstall" hidden>修复记录组件</button>
      </div>
    </section>`;
  const interval = document.createElement('div');
  interval.className = 'option syncInterval';
  interval.innerHTML = '<span>同步间隔</span>';
  $('#syncMinutes').before(interval);
  interval.append($('#syncMinutes'));
  const advanced = $('#awAdvanced');
  message.insertAdjacentHTML('beforebegin','<p class="settingNote" id="awState" role="status"></p>');
  const acknowledge = document.createElement('button');
  acknowledge.className='settingAction';
  acknowledge.id='acknowledgeGap';
  acknowledge.textContent='清除本次缺口提示';
  acknowledge.hidden=true;
  $('#awState').after(acknowledge);
  acknowledge.onclick = async()=>{
    const response=await window.timeTrace.desktop.acknowledgeGap();
    if (response.ok) runtime.update(response.data);
    else message.textContent='状态已变化，请重新同步后查看。';
  };
  options.prepend($('#serviceOptions'));
  $('#source')?.closest('.option').remove();
  advanced.before($('#includeEstimates').closest('.option'));
  const frequency = $('#automatic').closest('label').firstElementChild;
  frequency.append($('#nextSync'));
  $('#serviceOptions .serviceGroup').remove();
  const confirm = document.createElement('div');
  confirm.className = 'awConfirm';
  confirm.hidden = true;
  confirm.innerHTML = '<p></p><div class="settingActions"><button class="settingAction">取消</button><button class="settingAction"></button></div>';
  head.after(confirm);
  let confirmAction, action, busy = false, serial = 0, timer;
  const prompts = {
    grant:['允许 FocusTrace 读取 ActivityWatch 的前台应用、窗口标题和空闲记录并保存在本机？首次读取最近 48 小时，恢复授权后可能补读更早的未同步记录。','允许读取并连接'],
    install:['使用安装包内的官方 ActivityWatch 0.14.5 恢复本机活动记录？','修复记录组件'],
    revoke:['收回读取权限？已保存的记录会保留，ActivityWatch 仍可继续记录。','确认收回']
  };
  function ask(key) {
    confirmAction = key;
    confirm.hidden = false;
    confirm.querySelector('p').textContent = prompts[key][0];
    confirm.querySelector('button:last-child').textContent = prompts[key][1];
    confirm.querySelector('button').focus();
  }
  function cancelAction() {
    confirm.hidden = true;
    const origin = {revoke:$('#awAccess'), install:$('#awInstall')}[confirmAction];
    (origin && !origin.hidden ? origin : button).focus();
  }
  confirm.querySelector('button').onclick = cancelAction;
  sheet.addEventListener('cancel', event => {
    if (!confirm.hidden && !panel.hidden) {
      event.preventDefault();
      cancelAction();
    }
  });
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
    if (managedRecording && s.recording?.stopped && !s.recording.external) return ['已停止记录','idle','record','恢复记录'];
    if (s.paused) return ['同步已暂停','idle','resume','恢复同步'];
    const h = s.health, sync = s.sync, now = Date.now();
    if (!h || now-h.checked > 45000) return ['正在检查','idle','sync','立即同步'];
    if (h.state !== 'online') {
      if (h.state === 'denied') return ['访问受限','down','help','查看原因'];
      if (h.state === 'unknown') return ['端口冲突','down','help','查看原因'];
      if (now < h.retryAt || now-h.since < 1900) return ['正在重连','down','wait','重连中'];
      if (managedRecording && h.installation === 'stopped') return ['未启动','down','start','启动'];
      if (managedRecording && h.installation === 'absent') return ['记录组件缺失','down','help','修复组件'];
      return ['连接失败','down','check','重试'];
    }
    if (now-h.restored < 1400) return ['已恢复','join','sync','立即同步'];
    if (sync.failure === 'storage') return ['写入失败','idle','sync','重试同步'];
    if (managedRecording && !s.automatic && !sync.at && !sync.failure) return ['已连接','idle','sync','立即同步'];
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
  // 星流表达连接情况。历史有缺口时即使仍在传输，也不显示正常对勾。
  function pulseStatus(text,mode,key) {
    if (key === 'sample') return 'sample';
    if (key === 'grant') return 'locked';
    if (key === 'resume' || key === 'record') return 'pause';
    if (mode === 'down') return 'down';
    if (text === '记录正常') return 'live';
    if (['正在检查','已恢复','已连接','等待首条记录','核对记录','记录待更新'].includes(text)) return 'ready';
    return 'issue';
  }
  function render(s, pending) {
    const [text,mode,key,title] = describe(s);
    const sync = s?.sync, h = s?.health;
    if (s && !pending && !sync.failure && !sync.pending && !sync.stale && !sync.missing &&
        !busy && s.authorized && message.textContent !== '同步设置已保存。') message.textContent = '';
    action = key;
    const state = pulseStatus(text,mode,key);
    stream.dataset.status = state;
    icon(origin,sample ? 'sample' : 'pulse',sample ? '示例数据' : 'ActivityWatch');
    icon(result,state,text);
    if (meter.textContent !== text) meter.textContent = text;
    meter.hidden = state === 'live';
    time.hidden = !meter.hidden;
    const confirmed = !sample && s?.authorized && sync?.at ? '已确认至 '+stamp(sync.at) : '';
    if (time.textContent !== confirmed) time.textContent = confirmed;
    readout.title = time.hidden && confirmed ? text+' · '+confirmed : text;
    button.hidden = false;
    button.disabled = busy || !!pending || key==='wait' || (key==='sync' && s?.syncing);
    button.dataset.actionLabel = title;
    // 只有正常的同步动作可以短暂显示回执。异常、暂停和授权动作立即恢复真实文案。
    if (title !== '立即同步') delete button.dataset.receipt;
    if (!button.dataset.receipt && pending !== 'sync') label.textContent = busy ? '请稍候' : title;
    button.setAttribute('aria-label',label.textContent);
    $('#pauseRow').hidden = sample || !s?.authorized || s.paused;
    $('#awCheck').disabled = !!s?.paused;
    $('#awInstall').hidden = !managedRecording || h?.installation !== 'absent';
    advanced.hidden = sample || !s?.authorized;
    acknowledge.hidden = text!=='历史有缺口' || !sync?.channels?.gapId;
    const stopHint = $('#awStopHint');
    stopHint.title = managedRecording ? '暂停同步不影响采集。要停止或恢复记录，请前往「启动」。' :
      '暂停同步只暂停导入，ActivityWatch 独立运行。';
    stopHint.setAttribute('aria-label',stopHint.title);
    if (!advanced.hidden) {
      const server = $('#awServer'), latest = $('#awLatest');
      server.textContent = h?.state === 'online' ? 'ActivityWatch ' + h.version : text;
      server.title = h?.checked ? '上次检查 ' + stamp(h.checked) : '';
      latest.textContent = s.paused ? '同步已暂停' :
        '窗口 ' + evidence(h?.window ?? sync.channels?.window) + '　空闲 ' + evidence(h?.afk ?? sync.channels?.afk);
      latest.title = sync.successAt ? '上次成功同步 ' + stamp(sync.successAt) : '';
    }
    $('#awState').textContent = h?.state === 'unknown' ? '本机 5600 端口未识别为 ActivityWatch，请检查占用。' :
      h?.state === 'denied' ? '本机服务拒绝访问，请检查访问权限。' :
      !managedRecording && mode === 'down' ? '请确认本机 ActivityWatch 正在运行，再重新检测。已保存的历史仍可查看。' :
      !managedRecording && text.includes('缺失') ? '请检查 ActivityWatch 的窗口和空闲数据来源，再重新检测。' :
      h?.installation === 'absent' ? '如有便携版，请先启动它，再重新检测。' :
      s?.linked && (mode === 'down' || text.includes('缺失')) ? '请先重新检测。若仍未恢复，从托盘退出 FocusTrace 后再打开。' :
      mode === 'down' ? '请检查本机连接，或重新启动 ActivityWatch。' :
      text.includes('缺失') ? '右键 ActivityWatch 托盘图标，在 Modules 检查 aw-watcher-window 和 aw-watcher-afk 是否已启用。' :
      sync?.missing ? '部分历史时段缺少记录。清除提示后仍会尝试补齐，新缺口会再次提醒。' :
      sync?.acknowledged ? '当前连接正常，已知历史缺口仍会重试。' :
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
    } catch { message.textContent = managedRecording ? '操作未完成。请重新检测或重新运行 FocusTrace 安装包。' :
      '操作未完成。请检查本机 ActivityWatch 连接后重试。'; }
    finally {
      busy = false;
      render(runtime.current());
      schedule(true);
    }
  }
  function primary() {
    if (action === 'record') { $('#backgroundTab').click(); return $('#toggleRecording').focus(); }
    if (action === 'sync') return runtime.run();
    if (action === 'sample') return $('#sourceTrigger').click();
    if (action === 'grant') return ask('grant');
    if (action === 'help' && !$('#awInstall').hidden) return ask('install');
    if (action === 'help') { $('#awCheck').focus(); return; }
    if (action && action !== 'wait') control(action);
  }
  $('#awAccess').onclick = () => ask('revoke');
  $('#awPause').onclick = () => control('pause');
  $('#awCheck').onclick = () => action === 'help' && runtime.current()?.health?.state === 'online' ?
    runtime.run() : control('details');
  $('#awInstall').onclick = () => ask('install');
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

  const stars = syncStars(stream, shown);
  new MutationObserver(()=>{ confirm.hidden = true; stars(); schedule(shown()); })
    .observe(panel,{attributes:true,attributeFilter:['hidden']});
  sheet.addEventListener('close',()=>{ confirm.hidden = true; stars(); schedule(); });
  document.addEventListener('visibilitychange',()=>{ stars(); schedule(true); });
  for (const event of ['focus','timetrace-sync']) window.addEventListener(event,()=>schedule(true));
  $('#source')?.addEventListener('change',()=>{ confirm.hidden = true; schedule(true); });
  window.activityPanel = {render,primary};
  schedule(true);
})();

// 只在同步栏可见时绘制，服务检查和窗口隐藏都不重置星流的相位。
function syncStars(stream, shown) {
  const [origin,canvas,result] = stream.children;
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
    const strength = moving && stream.dataset.status === 'live' ? flow : 0;
    const beat = Math.cos(time*Math.PI/2.25);
    origin.style.setProperty('--beat',strength*Math.max(0,beat)**5);
    result.style.setProperty('--beat',strength*Math.max(0,-beat)**5);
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
