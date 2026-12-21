'use strict';

// 只演示界面，不创建桌面桥接或访问本机服务。左列直接复用开发版的 syncWave。
const states = {
  live:      ['记录正常', 'live', '立即同步', 'M2 12h5l3-8 4 16 3-8h5'],
  connected: ['已连接', 'idle', '立即同步', 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 1 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 1 0 7 7l2-2'],
  paused:    ['同步已暂停', 'idle', '恢复同步', 'M9 9v6m6-6v6M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0'],
  down:      ['连接失败', 'down', '重试', 'M5 12l-2 2a5 5 0 0 0 7 7l2-2m7-7 2-2a5 5 0 0 0-7-7l-2 2M3 3l18 18'],
  retry:     ['正在重连', 'down', '重连中', 'M4 10a8 8 0 0 1 14-4l2 3m0-5v5h-5M20 14a8 8 0 0 1-14 4l-2-3m0 5v-5h5'],
  join:      ['已恢复', 'join', '立即同步', 'M7 12l3 3 7-7M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0'],
};
const variants = { a:[10,2], b:[15,4], c:[22,6] };
const $ = selector => document.querySelector(selector);
const root = document.documentElement, dialog = $('#detail');
const icon = id => '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#'+id+'"/></svg>';
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const comparisons = [];
let variant = 'b', selected = 'live', playing = false, timer;

// D 方案。线束只表示已有记录传输。连接待命、暂停、断线、重连和恢复各自有独立的图形。
function proposed(canvas, shown) {
  const ctx = canvas.getContext('2d');
  const tau = 2*Math.PI;
  const clamp = n => Math.min(1,Math.max(0,n));
  const ease = n => n*n*(3-2*n);
  let w, h, scale, colors, frame, visible = false, state, last = 0;
  let time = 0, age = 0, open = 0, split = 0, reach = 0;

  function palette() {
    const css = getComputedStyle(canvas);
    const tone = name => css.getPropertyValue('--'+name).trim();
    const gradient = ctx.createLinearGradient(0,0,w,0);
    gradient.addColorStop(0,tone('blue'));
    gradient.addColorStop(.45,tone('blue'));
    gradient.addColorStop(.8,tone('aqua'));
    gradient.addColorStop(1,tone('aqua'));
    colors = {blue:tone('blue'), aqua:tone('aqua'), green:tone('green'),
      quiet:tone('quiet'), amber:tone('amber'), gradient};
  }
  function stroke(color,alpha,width) {
    ctx.lineWidth = width;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  function line(a,b,color,opacity=1,width=1.5) {
    ctx.beginPath();
    ctx.moveTo(a,0);
    ctx.lineTo(b,0);
    stroke(color,opacity,width);
  }
  function dot(x,y,r,color,alpha=1,hollow=false) {
    ctx.beginPath();
    ctx.arc(x,y,r,0,tau);
    if (hollow) return stroke(color,alpha,1.6);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fill();
  }
  function bundle(t,k) {
    // 线端保持水平。让细线的相位依次错开，起伏在中段交叠。
    const peak = k*Math.min(15,h/2-6,w*.07);
    const y = (p,side,layer=0) => {
      const u = p-.5, a = Math.cos(Math.PI*u);
      const wave = Math.sin(14*u - side*t*tau/4.8 + layer*4.3);
      const bend = Math.sin(9*u + t*tau/6.4 - layer*2);
      return peak*a**8*(side*(.69-.84*layer)+.23*wave+.08*bend);
    };
    for (let j=4;j>=0;j--) {
      for (const side of [-1,1]) {
        ctx.beginPath();
        for (let i=0;i<=96;i++) ctx.lineTo(w*i/96,y(i/96,side,j/5));
        stroke(colors.gradient, j ? .27 : .78, j ? .9 : 1.38);
      }
    }
    // 上下两路分别单向流动，端点淡入淡出，错开抵达时刻。
    for (const side of [-1,1]) {
      const progress = (t/3.8 + (side===1 ? .49 : .32))%1;
      const alpha = k*ease(clamp(Math.min(progress,1-progress)*9));
      const tone = side===1 ? colors.blue : colors.aqua;
      const p = side===1 ? 1-progress : progress;
      for (let i=16;i>=1;i--) {
        const a = 1-i/17, f = p+side*i*Math.min(.009,2.6/w);
        dot(w*f,y(f,side),.5+1.3*a,tone,alpha*a*.5);
      }
      dot(w*p,y(p,side),7,tone,alpha*.15);
      dot(w*p,y(p,side),3.5,tone,alpha);
      dot(w*p,y(p,side),1.4,'white',alpha);
    }
  }
  function interrupted(t,k) {
    const seeking = state==='retry';
    const phase = t/2.3%1;
    // 接上线时从当前探出的距离继续靠拢，避免先弹回断开位置。
    if (seeking) reach = Math.sin(Math.PI*phase)**2;
    else if (state==='down') reach = 0;
    const gap = Math.min(36,w*.125)*k*(1-.52*reach);
    const tone = colors.amber;
    for (const side of [-1,1]) {
      const x = w/2+side*gap, y = side*(5-4*reach)*k;
      const end = side<0 ? 0 : w;
      const span = Math.min(64,w*.22);
      ctx.beginPath();
      ctx.moveTo(end,0);
      ctx.lineTo(x+side*span,0);
      ctx.bezierCurveTo(x+side*span*.52,0,x+side*span*.46,y,x,y);
      stroke(tone,.77,1.6);
      dot(x,y,7,tone,.12);
      dot(x,y,3.2,tone);
      dot(x,y,1.55,'white');
      if (seeking) {
        dot(x,y,4+phase*11,tone,.55*(1-phase),true);
        for (let i=0;i<3;i++) {
          const d = (phase*2+i/3)%1;
          dot(x-side*gap*d,y*(1-d),1.45,tone,Math.sin(d*Math.PI)*.85);
        }
      }
    }
  }
  function resting(t) {
    const cx = w/2;
    const paused = state==='paused', joined = state==='join';
    const tone = paused ? colors.quiet : colors.green;
    const r = paused ? 12 : joined ? 9 : 5;
    line(0,cx-r,tone,paused ? .56 : .72);
    line(cx+r,w,tone,paused ? .56 : .72);
    if (paused) {
      dot(cx,0,r,tone,.13);
      for (const offset of [-2.7,2.7]) {
        ctx.beginPath();
        ctx.moveTo(cx+offset,-4);
        ctx.lineTo(cx+offset,4);
        stroke(tone,1,2.6);
      }
    } else if (joined) {
      const progress = ease(clamp(t/1.05));
      for (const side of [-1,1])
        dot(cx+side*(9+(cx-9)*progress),0,3,tone,Math.sin(Math.PI*progress));
      dot(cx,0,9,tone);
      ctx.beginPath();
      ctx.moveTo(cx-4,0);
      ctx.lineTo(cx-1,3);
      ctx.lineTo(cx+4,-3);
      stroke('white',1,1.9);
    } else {
      const breath = .5-.5*Math.cos(t*tau/3.6);
      dot(cx,0,8+4*breath,tone,.13-.05*breath);
      dot(cx,0,4.4,tone,1,true);
    }
  }
  function paint(now) {
    frame = 0;
    if (!visible || !shown() || !state || !w || !h) return;
    const dt = last ? Math.min(.06,(now-last)/1000) : 0;
    last = now;
    const still = reduce.matches;
    if (!still) { time += dt; age += dt; }
    const broken = state==='down'||state==='retry';
    const approach = (a,b) => still ? b : a+Math.sign(b-a)*Math.min(Math.abs(b-a),dt/.36);
    open = approach(open,state==='live' && (!split||still) ? 1 : 0);
    split = approach(split,broken && (!open||still) ? 1 : 0);
    ctx.setTransform(scale,0,0,scale,0,canvas.height/2);
    ctx.clearRect(0,-h/2-1,w,h+2);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (open) bundle(still?0:time,ease(open));
    else if (split) interrupted(still ? .38 : age,ease(split));
    else resting(still ? 1.2 : state==='join' ? Math.max(0,age-.32) : age);
    if (!still && (state==='live'||state==='connected'||state==='retry'||
        (state==='join' && age<1.4)||open>0||split!==Number(broken)))
      frame = requestAnimationFrame(paint);
  }
  function update(next=state) {
    if (state!==next) {
      if (!state || !shown()) {
        open = Number(next==='live');
        split = Number(next==='down'||next==='retry');
      }
      age = 0;
      state = next;
    }
    cancelAnimationFrame(frame);
    last = 0;
    if (!visible || !shown()) return;
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    scale = devicePixelRatio;
    canvas.width = Math.round(w*scale);
    canvas.height = Math.round(h*scale);
    palette();
    frame = requestAnimationFrame(paint);
  }
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;update();}).observe(canvas);
  new ResizeObserver(()=>update()).observe(canvas);
  return update;
}

function comparison(element, fullSize) {
  const [current, candidate] = element.querySelectorAll('canvas');
  const shown = () => !document.hidden && dialog.open === fullSize;
  const waves = {};
  const paintD = proposed(candidate,shown);
  return () => {
    const key = element.dataset.state;
    // 当前版仅在线束展开时用到 A/B/C 的参数。同一画布上只运行选中的一套。
    const style = fullSize || key==='live' ? variant : 'b';
    if (!waves[style]) {
      const active = () => shown() && (fullSize || key==='live' ? style===variant : true);
      waves[style] = syncWave(current, active, ...variants[style]);
    }
    waves[style](states[key][1]);
    paintD(key);
  };
}

for (const [key,[label,,,path]] of Object.entries(states)) {
  const row = document.createElement('button');
  row.className = 'stateRow';
  row.dataset.state = key;
  row.setAttribute('aria-label', label+'，查看大图');
  row.setAttribute('aria-haspopup','dialog');
  row.innerHTML = `<span class="statusName"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>${label}</span>
    <span class="scene"><canvas aria-hidden="true"></canvas></span>
    <span class="scene candidate"><canvas aria-hidden="true"></canvas></span>
    <svg class="next" viewBox="0 0 24 24" aria-hidden="true"><use href="#next"/></svg>`;
  row.onclick = () => view(key);
  $('#states').append(row);
  comparisons.push(comparison(row,false));
  const tab = document.createElement('button');
  tab.dataset.state = key;
  tab.textContent = label;
  tab.onclick = () => { stop(); select(key); };
  $('#detailStates').append(tab);
}

for (const title of ['现有动效','新方案 D']) {
  $('#examples').insertAdjacentHTML('beforeend',`
    <h3>${title}</h3>
    <div class="example">
      <b>ActivityWatch</b><canvas aria-hidden="true"></canvas>
      <strong class="serviceState"></strong>
      <button class="action" title="模拟操作"></button>
    </div>`);
}
const panels = [...document.querySelectorAll('.example')];
const drawDetail = comparison($('#examples'),true);
function refresh() {
  for (const draw of comparisons) draw();
  if (dialog.open) drawDetail();
}
function choose(style) {
  variant = style;
  for (const button of document.querySelectorAll('#currentPicker button'))
    button.setAttribute('aria-pressed',button.dataset.variant===style);
  $('#examples h3').textContent = '现有动效 '+style.toUpperCase();
  panels[0].dataset.variant = style;
  comparisons[0]();
}
function select(key) {
  selected = key;
  const [label,,action] = states[key];
  for (const tab of document.querySelectorAll('#detailStates button'))
    tab.setAttribute('aria-pressed',tab.dataset.state===key);
  $('#examples').dataset.state = key;
  for (const panel of panels) {
    panel.dataset.state = key;
    panel.querySelector('b').textContent = key==='paused' ? 'FocusTrace' : 'ActivityWatch';
    panel.querySelector('.serviceState').textContent = label;
    const button = panel.querySelector('button');
    button.disabled = key==='retry';
    button.innerHTML = icon('again')+action;
  }
  drawDetail();
}
function stop() {
  clearTimeout(timer);
  playing = false;
  $('#replay').innerHTML = icon('start')+'演示断线重连';
}
function play(sequence) {
  stop();
  playing = true;
  $('#replay').innerHTML = icon('stop')+'停止演示';
  function step(index) {
    const [key,ms] = sequence[index];
    select(key);
    if (ms) timer = setTimeout(()=>step(index+1),ms);
    else stop();
  }
  step(0);
}
function replay() {
  play([['live',2300],['down',2400],['retry',3200],['join',1400],['live']]);
}
function view(key) {
  stop();
  dialog.showModal();
  for (const draw of comparisons) draw();
  if (key) select(key);
  else replay();
}
function simulate() {
  stop();
  if (selected==='down') return play([['retry',2500],['join',1400],['live']]);
  if (selected==='paused') return play([['connected',1300],['live']]);
  for (const panel of panels) {
    const button = panel.querySelector('button');
    button.textContent = '同步中';
    button.disabled = true;
  }
  timer = setTimeout(()=>{
    select('live');
    for (const panel of panels) panel.querySelector('button').textContent = '已同步';
    timer = setTimeout(()=>select('live'),1100);
  },850);
}
for (const panel of panels) panel.querySelector('button').onclick = simulate;
for (const button of document.querySelectorAll('#currentPicker button'))
  button.onclick = () => choose(button.dataset.variant);
$('#theme').onclick = () => {
  const dark = root.dataset.theme!=='dark';
  root.dataset.theme = dark ? 'dark' : 'light';
  const button = $('#theme');
  button.innerHTML = icon(dark?'sun':'moon');
  button.title = dark?'切换浅色':'切换深色';
  button.setAttribute('aria-label',button.title);
  refresh();
};
$('#play').onclick = () => view();
$('#replay').onclick = () => playing ? stop() : replay();
$('#close').onclick = () => dialog.close();
dialog.onclose = () => { stop(); refresh(); };
dialog.onclick = e => {
  if (e.target!==dialog) return;
  const r = dialog.getBoundingClientRect();
  if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close();
};
document.addEventListener('visibilitychange',refresh);
reduce.addEventListener('change',refresh);
choose(variant);
refresh();
