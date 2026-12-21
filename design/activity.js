'use strict';
(() => {
  const runtime = window.activityRuntime;
  if (!runtime) return;
  const panel = $('#runtimeSettings'), sheet = $('#settings'), head = panel.querySelector('.serviceHead');
  const button = $('#syncNow'), label = button.querySelector('span'), message = $('#serviceMessage');
  const meter = $('#serviceState'), time = $('#serviceTime'), source = $('#sourceLabel');
  head.before(Object.assign(document.createElement('button'), {id:'awToggle', type:'button'}));
  const toggle = $('#awToggle');
  toggle.innerHTML = '<strong>同步设置</strong><span aria-hidden="true"></span>';
  toggle.append(time);
  head.prepend(Object.assign(document.createElement('b'),{id:'awName',textContent:'ActivityWatch'}));
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden','true');
  $('#awName').after(canvas);
  message.after(Object.assign(document.createElement('div'), {id:'awOptions'}));
  const options = $('#awOptions');
  options.innerHTML = `
    <div class="option" id="pauseRow"><span>同步管理<small>暂停导入，ActivityWatch 仍可记录。</small></span>
      <button class="settingAction" id="awPause">暂停同步</button></div>
    <details class="subSettings" id="awAdvanced"><summary>读取权限与连接详情</summary>
      <p class="settingNote" id="awInfo"></p>
      <div class="settingActions">
        <button class="settingAction" id="awCheck">重新检测</button>
        <button class="settingAction" id="awInstall" hidden>安装 ActivityWatch</button>
        <button class="settingAction" id="awOfficial">官方安装页 ↗</button>
        <button class="settingAction" id="awAccess">收回读取权限</button>
      </div>
      <p class="settingNote">收回权限后保留已存记录。重新授权时可能补读期间的活动。</p>
      <details><summary>怎样停止记录？</summary>
        <p class="settingNote" id="awStopHint"></p>
      </details>
    </details>`;
  const advanced = $('#awAdvanced');
  message.insertAdjacentHTML('beforebegin','<p class="settingNote" id="awState" role="status"></p>');
  options.prepend($('#serviceOptions'));
  advanced.before($('#source').closest('.option'),$('#includeEstimates').closest('.option'));
  const frequency = $('#automatic').closest('label').firstElementChild;
  frequency.append($('#nextSync'));
  $('#serviceOptions .serviceGroup').remove();
  $('#includeEstimates').closest('label').querySelector('small').textContent = '补算同一应用内不超过 1.5 秒的采样间隔。';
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
  toggle.setAttribute('aria-controls',options.id);
  function expand(open) {
    options.hidden = !open;
    toggle.setAttribute('aria-expanded',open);
  }
  expand(false);
  toggle.onclick = () => { expand(options.hidden); if (!options.hidden) schedule(true); };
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
    time.textContent = sample ? '离线示例' : sync?.at ? '已确认至 '+stamp(sync.at) : '尚无确认记录';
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
    $('#awStopHint').textContent = s?.linked
      ? '右键 FocusTrace 托盘图标，选择「退出并停止记录」。下次打开会自动恢复。'
      : '独立运行时，可在 ActivityWatch 托盘菜单选择 Quit ActivityWatch。取消 Start at login 可关闭登录启动。';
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
    wave(mode);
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
    } catch { message.textContent = '操作未完成。请重新检测或查看官方安装选项。'; expand(true); }
    finally {
      busy = false;
      render(runtime.current());
      schedule(true);
    }
  }
  function primary() {
    if (action === 'sync') return runtime.run();
    if (action === 'sample') { expand(true); return $('#sourceTrigger').click(); }
    if (action === 'grant') return ask('grant');
    if (action === 'help') { expand(true); advanced.open = true; $('#awCheck').focus(); return; }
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

  // 小画布只在状态行可见时工作。轨迹和服务检查各自使用独立时钟。
  const ctx = canvas.getContext('2d'), reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let frame, state, travel = 0, gap = 0, phase = 0, last = 0, color, visible = false;
  function draw(now) {
    frame = 0;
    if (!shown() || !visible) return;
    const w = canvas.clientWidth, h = canvas.clientHeight, scale = devicePixelRatio;
    if (!w || !h) return;
    const still = reduce.matches || root.dataset.motion === 'reduce';
    const live = state === 'live', down = state === 'down';
    const dt = Math.min(60,now-last);
    last = now;
    if (canvas.width !== Math.round(w*scale) || canvas.height !== Math.round(h*scale)) {
      canvas.width = Math.round(w*scale);
      canvas.height = Math.round(h*scale);
    }
    ctx.setTransform(scale,0,0,scale,0,scale*h/2);
    ctx.clearRect(0,-h/2,w,h);
    const approach = (a,b) => still ? b : a+Math.sign(b-a)*Math.min(Math.abs(b-a),dt/550);
    gap = approach(gap,down && (travel===0 || still) ? 1 : 0);
    travel = approach(travel,live && !gap ? 1 : 0);
    const tau = Math.PI*2;
    phase = still ? 0 : (phase+tau*dt/9600)%tau;
    const angle = phase-.085*Math.sin(phase*2)+.055*Math.sin(phase);
    const k = travel*travel*(3-2*travel);
    const x = .5+.36*k*Math.sin(angle);
    const y = (p,back) => Math.sin(Math.PI*p)**2*5*k*(back?.7:1)*
      (Math.sin(2.15*tau*p-2*phase+(back?1.7:0))+.37*Math.sin(tau*p-4*phase));
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineCap = 'round';
    function pin(p,dy) {
      for (const [r,a] of [[7,.11],[3.5,1]]) {
        ctx.globalAlpha=a; ctx.beginPath(); ctx.arc(p*w,dy,r,0,tau); ctx.fill();
      }
      ctx.globalAlpha=1;
    }
    if (gap) {
      for (const side of [-1,1]) {
        const p = .5+side*.17*gap;
        ctx.beginPath(); ctx.moveTo(side<0?1:w-1,0);
        ctx.bezierCurveTo(w*p-side*w*.18,0,w*p-side*w*.14,side*gap*7,w*p,side*gap*7);
        ctx.lineWidth=1.6; ctx.stroke(); pin(p,side*gap*7);
      }
    } else {
      for (const back of [true,false]) {
        ctx.beginPath(); ctx.globalAlpha=back?.25:.78; ctx.lineWidth=back?1.25:1.7;
        for (let i=0;i<=64;i++) ctx.lineTo(w*i/64,y(i/64,back));
        ctx.stroke();
      }
      for (let i=1;i<=12;i++) {
        const p=x-i*.009*k*Math.cos(angle);
        ctx.beginPath(); ctx.globalAlpha=(1-i/13)*.32; ctx.arc(w*p,y(p,false),2,0,tau); ctx.fill();
      }
      pin(x,y(x,false));
    }
    if (!still && (live || travel || gap!==Number(down))) frame=requestAnimationFrame(draw);
  }
  function wave(mode=state) {
    state=mode;
    cancelAnimationFrame(frame);
    if (!shown() || !visible) return;
    color=getComputedStyle(canvas).color;
    frame=requestAnimationFrame(draw);
  }
  new IntersectionObserver(([entry])=>{ visible=entry.isIntersecting; wave(); }).observe(canvas);
  new ResizeObserver(()=>wave()).observe(canvas);
  new MutationObserver(()=>wave()).observe(root,{attributes:true,attributeFilter:['data-theme','data-skin','data-motion']});
  reduce.addEventListener('change',()=>wave());
  new MutationObserver(()=>{ confirm.hidden = true; wave(); schedule(shown()); })
    .observe(panel,{attributes:true,attributeFilter:['hidden']});
  sheet.addEventListener('close',()=>{ confirm.hidden = true; wave(); schedule(); });
  document.addEventListener('visibilitychange',()=>{ wave(); schedule(true); });
  for (const event of ['focus','timetrace-sync']) window.addEventListener(event,()=>schedule(true));
  $('#source').addEventListener('change',()=>{ confirm.hidden = true; schedule(true); });
  window.activityPanel = {render,primary};
  schedule(true);
})();
