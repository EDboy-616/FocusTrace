'use strict';

// 六个独立试稿。设置条使用模拟回执，不会向桌面版或本机服务发消息。
const styles = [
  ['E','星流',syncStardust.draw,'#1463ce','#72beff'],
  ['F','折光',drawPrism,'#7047cb','#ba9aff'],
  ['G','琥珀',drawAmber,'#b8570c','#ffb665'],
  ['H','星环',drawRings,'#00826d','#51dfca'],
  ['I','绸舞',drawSilk,'#ba3279','#ff85bd'],
  ['J','双鲤',drawKoi,'#087a96','#61d6eb'],
];
const states = {
  live:['正常','记录正常','立即同步'],
  ready:['待机','已连接','立即同步'],
  pause:['暂停','同步已暂停','恢复同步'],
  down:['断开','连接失败','重试']
};
const $ = selector => document.querySelector(selector);
const root = document.documentElement, dialog=$('dialog');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let dark=false, selected=0, state='live', previous=0, frame, timer;
const tick=syncStardust.createClock();
const surfaces = new Map();
const icon = id => '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#'+id+'"/></svg>';
const tint = i => styles[i][dark?4:3];
const name = i => '<span class="letter">'+styles[i][0]+'</span>'+styles[i][1];
function paint(now) {
  frame=0;
  if (document.hidden) return;
  const dt=previous ? Math.min(.064,(now-previous)/1000) : 0;
  previous=now;
  const {time,flow,gap,moving}=tick(state,dt,reduced.matches);
  let visible=false;
  for (const surface of surfaces.values()) {
    const {ctx,index,w,h,scale}=surface;
    if (!surface.visible || dialog.open!==(index===null) || !w || !h) continue;
    visible=true;
    ctx.save();
    ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
    ctx.setTransform(scale,0,0,scale,0,scale*h/2);
    styles[index??selected][2](ctx,w,h,time,flow,gap,dark);
    ctx.restore();
  }
  if (visible && moving) start();
}
function start() {
  if (!frame) frame=requestAnimationFrame(paint);
}
const intersection=new IntersectionObserver(entries=>{
  for (const entry of entries) surfaces.get(entry.target).visible=entry.isIntersecting;
  start();
});
function fit(canvas) {
  const w=canvas.clientWidth, h=canvas.clientHeight, scale=Math.min(2,devicePixelRatio);
  const surface=surfaces.get(canvas);
  if (surface.w===w && surface.h===h && surface.scale===scale) return;
  canvas.width=Math.round(w*scale);
  canvas.height=Math.round(h*scale);
  Object.assign(surface,{w,h,scale});
}
const size=new ResizeObserver(entries=>{
  for (const entry of entries) fit(entry.target);
  start();
});
function attach(canvas,index) {
  surfaces.set(canvas,{ctx:canvas.getContext('2d'),index});
  size.observe(canvas);
  intersection.observe(canvas);
}
function theme() {
  root.dataset.theme=dark?'dark':'light';
  for (const button of document.querySelectorAll('.theme')) {
    button.innerHTML=icon(dark?'sun':'moon');
    button.title=dark?'切换浅色':'切换深色';
    button.setAttribute('aria-label',button.title);
  }
  for (const box of document.querySelectorAll('[data-index]'))
    box.style.setProperty('--tint',tint(+box.dataset.index));
  dialog.style.setProperty('--tint',tint(selected));
  start();
}
function setState(next) {
  clearTimeout(timer);
  state=next;
  root.dataset.state=state;
  for (const button of document.querySelectorAll('[data-mode]'))
    button.setAttribute('aria-pressed',button.dataset.mode===state);
  $('#status').textContent=states[state][1];
  $('#action').innerHTML=icon('sync')+states[state][2];
  $('#action').disabled=false;
  start();
}
function select(i) {
  selected=(i+styles.length)%styles.length;
  dialog.style.setProperty('--tint',tint(selected));
  $('#title').innerHTML=name(selected);
  for (const button of $('#choices').children)
    button.setAttribute('aria-pressed',+button.dataset.index===selected);
  start();
}
for (const bar of document.querySelectorAll('.modes')) {
  for (const [key,[label]] of Object.entries(states)) {
    const button=document.createElement('button');
    button.dataset.mode=key;
    button.textContent=label;
    button.onclick=()=>setState(key);
    bar.append(button);
  }
}
styles.forEach(([letter,label],i)=>{
  const tile=document.createElement('button');
  tile.id=letter;
  tile.className='tile art';
  tile.dataset.index=i;
  tile.setAttribute('aria-haspopup','dialog');
  tile.setAttribute('aria-label',letter+' '+label+'，放大与设置预览');
  tile.innerHTML='<span class="name">'+name(i)+icon('expand')+'</span><canvas aria-hidden="true"></canvas>';
  tile.onclick=()=>{
    select(i);
    dialog.showModal();
    for (const canvas of dialog.querySelectorAll('canvas')) fit(canvas);
  };
  $('#gallery').append(tile);
  attach(tile.querySelector('canvas'),i);
  const item=document.createElement('button');
  item.dataset.index=i;
  item.title=label;
  item.textContent=letter;
  item.onclick=()=>select(i);
  $('#choices').append(item);
});
for (const canvas of dialog.querySelectorAll('canvas')) attach(canvas,null);
for (const b of document.querySelectorAll('.theme')) b.onclick=()=>{dark=!dark;theme();};
$('#prev').onclick=()=>select(selected-1);
$('#following').onclick=()=>select(selected+1);
$('#close').onclick=()=>dialog.close();
$('#action').onclick=()=>{
  const retry=state==='down';
  setState('live');
  $('#action').disabled=true;
  $('#action').textContent=retry?'正在重连':'同步中';
  timer=setTimeout(()=>{
    $('#action').textContent=retry?'已恢复':'已同步';
    timer=setTimeout(()=>setState(state),1000);
  },900);
};
dialog.onkeydown=e=>{
  if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
    e.preventDefault();
    select(selected+(e.key==='ArrowLeft'?-1:1));
  }
};
dialog.onclick=e=>{
  if (e.target!==dialog) return;
  const box=dialog.getBoundingClientRect();
  if (e.clientX<box.left || e.clientX>box.right || e.clientY<box.top || e.clientY>box.bottom) dialog.close();
};
dialog.onclose=()=>setState(state);
reduced.addEventListener('change',start);
document.addEventListener('visibilitychange',()=>{previous=0;start();});
window.addEventListener('resize',()=>{for(const canvas of surfaces.keys())fit(canvas); start();});
theme();
setState('live');
if (styles.some(([letter])=>location.hash==='#'+letter))
  document.getElementById(location.hash.slice(1)).click();
