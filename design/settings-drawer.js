'use strict';
// 独立交互稿。背景用网页示例，设置只在本次预览中变化，不调用桌面服务。
const $ = sel => document.querySelector(sel);
const root = document.documentElement, drawer = $('dialog'), home = $('#home');
const params = new URLSearchParams(location.search);
const compareSymbols = params.has('symbols');
const tabs = [...document.querySelectorAll('[role=tab]')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const still = () => reduced.matches || $('#reduce').checked;
let opener, messageTimer, pending, page;

function clearFeedback() {
  clearTimeout(messageTimer);
  $('output').hidden = $('#confirm').hidden = true;
  pending = null;
}
function notify(text) {
  clearFeedback();
  $('output').textContent = text;
  $('output').hidden = false;
  messageTimer = setTimeout(clearFeedback,1700);
}
function select(id) {
  pickers.close();
  clearFeedback();
  for (const tab of tabs) {
    const key = tab.getAttribute('aria-controls');
    const active = key === id || (id==='symbolStudy' && key==='sync');
    tab.tabIndex = active ? 0 : -1;
    tab.setAttribute('aria-selected',active);
    $('#'+key).hidden = key !== id;
  }
  const study = id==='symbolStudy';
  $('#symbolStudy').hidden = !study;
  $('#compare').hidden = !compareSymbols || (!study && id!=='sync');
  $('#compare').textContent = study ? '返回同步' : '图标对比';
  $('#shade').hidden = !study;
  $('h2').textContent = study ? '同步图标' : $('#'+id).getAttribute('aria-label');
  $('#reset').hidden = id !== 'display';
  $('#'+id).scrollTop = 0;
  paint();
}
for (const tab of tabs) tab.onclick = () => select(tab.getAttribute('aria-controls'));
$('nav').onkeydown = event => {
  const i = tabs.indexOf(event.target), n = tabs.length;
  const next = {ArrowUp:i-1,ArrowDown:i+1,Home:0,End:n-1}[event.key];
  if (!Number.isInteger(next)) return;
  event.preventDefault();
  const tab = tabs[(next+n)%n];
  tab.focus();
  tab.click();
};
function openDrawer(id,from) {
  if (drawer.open) return;
  opener = from;
  select(id);
  drawer.showModal();
  $('h2').focus({preventScroll:true});
  paint();
}
function closeDrawer() {
  if (!drawer.open || drawer.classList.contains('leaving')) return;
  pickers.close();
  clearFeedback();
  drawer.classList.add('leaving');
  const finish = () => {
    drawer.close();
    drawer.classList.remove('leaving');
    opener?.focus({preventScroll:true});
    paint();
  };
  const slide = drawer.getAnimations().find(a=>a.animationName==='leave');
  if (still() || !slide) finish();
  else slide.finished.then(finish,finish);
}
$('#close').onclick = closeDrawer;
drawer.oncancel = e => {
  e.preventDefault();
  if (pending) cancelAction();
  else closeDrawer();
};
// 只接受按下、抬起都在遮罩上的单击，避免拖动色轴松手时误关。
let start;
const outside = e => e.target===drawer && e.clientX<drawer.getBoundingClientRect().left;
drawer.onpointerdown = e => { start = e.button===0 && outside(e) ? e : null; };
drawer.onpointerup = e => {
  if (start && start.pointerId===e.pointerId && outside(e) &&
      Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)<8) closeDrawer();
  start = null;
};

const hue = $('#hue'), swatches = [...document.querySelectorAll('[data-hue]')];
const presets = {jade:165,blue:262,amber:38,violet:302};
const angle = name => presets[name] ?? Number(name.slice(1));
// 直接双击 HTML 时部分浏览器隔离 file: iframe，外观仅在抽屉内预览。
const defaults = {skin:'blue',scheme:'system',font:'normal',motion:'normal'};
const standalone = {view:'a',...defaults};
const darkSystem = matchMedia('(prefers-color-scheme:dark)');
function choose(group,target) {
  for (const b of group.children) b.setAttribute('aria-pressed',b===target);
}
function appearance() {
  const html = page?.documentElement;
  const {view,skin,scheme,font,palette} = html?.dataset ?? standalone;
  const theme = html?.dataset.theme ?? (scheme==='system' ? (darkSystem.matches?'dark':'light') : scheme);
  const motion = html?.dataset.motion ?? (reduced.matches ? 'reduce' : standalone.motion);
  const h = html?.hasAttribute('data-preview-hue') ? +html.style.getPropertyValue('--hue') : angle(palette?.[view] ?? skin);
  root.style.setProperty('--h',h);
  Object.assign(root.dataset,{theme,view,motion});
  root.toggleAttribute('data-dark',theme==='dark');
  updateShade(theme==='dark');
  root.toggleAttribute('data-still',motion==='reduce');
  root.style.fontSize = ({small:14,normal:16,large:18,xl:20})[font]+'px';
  $('#reduce').checked = motion==='reduce';
  $('#reduce').disabled = reduced.matches;
  hue.value = h;
  choose($('#font'),$('#font [data-value="'+font+'"]'));
  choose($('#theme'),$('#theme [data-value="'+scheme+'"]'));
  choose($('.views'),$('.views [data-view="'+view+'"]'));
  const shuffled = page ? page.querySelector('#randomSkin').getAttribute('aria-pressed')==='true' : !!palette;
  $('#random').setAttribute('aria-pressed',shuffled);
  choose($('.swatches'),shuffled ? null : swatches.find(b=>+b.dataset.hue===h));
  for (const card of $('.views').children) {
    const key=card.dataset.view;
    const color=page ? page.querySelector('#settings [data-view="'+key+'"]').dataset.palette : palette?.[key];
    card.style.setProperty('--art','oklch('+(theme==='dark'?76:56)+'% .15 '+(color ? angle(color) : h)+')');
  }
  paint();
}
function use(control,changes) {
  if (page) page.querySelector(control).click();
  else {
    if (changes.skin) delete standalone.palette;
    Object.assign(standalone,changes);
  }
  appearance();
}
for (const b of swatches) {
  b.style.setProperty('--dot','oklch(55% .16 '+b.dataset.hue+')');
  const skin=Object.keys(presets).find(k=>presets[k]===+b.dataset.hue);
  b.onclick = () => use('[name=skin][value='+skin+']',{skin});
}
for (const b of $('#font').children) b.onclick = () => use('[name=font][value='+b.dataset.value+']',{font:b.dataset.value});
for (const b of $('#theme').children) b.onclick = event => {
  const apply = () => use('#lightList input[value='+b.dataset.value+']',{scheme:b.dataset.value});
  if (!document.startViewTransition || still() || b.getAttribute('aria-pressed')==='true') return apply();
  const box = b.getBoundingClientRect();
  const x = event.detail ? event.clientX : box.left+box.width/2;
  const y = event.detail ? event.clientY : box.top+box.height/2;
  const r = Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y));
  document.startViewTransition(apply).ready.then(()=>{
    root.animate({clipPath:[0,r].map(px=>'circle('+px+'px at '+x+'px '+y+'px)')},
      {duration:440,easing:'ease-out',pseudoElement:'::view-transition-new(root)'});
  }).catch(()=>{});
};
$('#reduce').onchange = () => use('#reduceMotion',{motion:$('#reduce').checked?'reduce':'normal'});
$('#reset').onclick = () => use('#resetSettings',defaults);
$('#random').onclick = () => {
  if (page) return use('#randomSkin');
  const start=Math.random()*360, palette={};
  for (const [i,card] of [...$('.views').children].entries())
    palette[card.dataset.view]='h'+Math.floor((start+i*90+Math.random()*40)%360);
  use(null,{palette});
};
for (const name of ['input','change']) hue.addEventListener(name,()=>{
  if (!page) return use(null,{skin:'h'+hue.value});
  const input = page.querySelector('#accentHue');
  input.value = hue.value;
  input.dispatchEvent(new Event(name,{bubbles:true}));
  appearance();
});

// 选择图标后可回到同一份设置样稿，保留正在模拟的状态。
let frame, last, authorized = true, statusKey = 'live', variant = 'pulse';
const tick = syncStardust.createClock();
const local = () => $('#source').selectedIndex===0;
const mainPair = syncSymbols.create($('#stream'),true);
const previews = [];
function updateShade(dark) {
  $('#shade').innerHTML = $('#theme [data-value='+(dark?'light':'dark')+'] svg').outerHTML;
  $('#shade').setAttribute('aria-label',dark?'切换浅色':'切换深色');
}
$('#shade').onclick = () => $('#theme [data-value='+(root.hasAttribute('data-dark')?'light':'dark')+']').click();
$('#compare').onclick = () => {
  select($('#symbolStudy').hidden ? 'symbolStudy' : 'sync');
  $('h2').focus();
};
if (compareSymbols) for (const [key,name] of Object.entries({live:'正常',ready:'待机',pause:'暂停',issue:'异常',down:'断开'})) {
  const b=document.createElement('button');
  b.textContent=name;
  b.dataset.key=key;
  b.onclick=()=>{ $('#source').selectedIndex=0; authorized=true; statusKey=key; reflect(); };
  $('#simulate').append(b);
}
if (compareSymbols) for (const [type,name] of Object.entries(syncSymbols.types)) {
  const b=document.createElement('button');
  b.className='symbolOption';
  const n='0'+(previews.length+1);
  b.setAttribute('aria-label',n+' '+name+'，放入同步设置');
  b.innerHTML='<span class="caption"><em>'+n+'</em>'+name+
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></span><span></span>';
  const pair=syncSymbols.create(b.lastElementChild);
  previews.push({type,pair});
  b.onclick=()=>{ variant=type; reflect(); select('sync'); $('h2').focus(); };
  $('#alternatives').append(b);
}
const current = () => !local() ? 'sample' : !authorized ? 'locked' : statusKey;
function paint() {
  cancelAnimationFrame(frame);
  const study = !$('#symbolStudy').hidden;
  if (document.hidden || !drawer.open || (!study && $('#sync').hidden)) { last=0; return; }
  frame = requestAnimationFrame(now=>{
    const state=current();
    const mode = ['sample','locked','pause'].includes(state) ? 'pause' : state;
    const dt=last ? Math.min(.064,(now-last)/1000) : 0;
    const motion=tick(mode,dt,still());
    last=motion.moving ? now : 0;
    const dark=root.hasAttribute('data-dark');
    if (study) for (const {pair} of previews) pair.draw(motion,dark,still());
    else mainPair.draw(motion,dark,still());
    if (motion.moving) paint();
  });
}
document.addEventListener('visibilitychange',paint);
const resize = new ResizeObserver(paint);
for (const canvas of document.querySelectorAll('canvas')) resize.observe(canvas);
function reflect() {
  pickers.sync($('#source'));
  const enabled = local() && authorized, automatic = enabled && $('#auto').checked;
  const state=current();
  const label=syncSymbols.labels[state];
  $('#connection').textContent=label;
  $('#readout').textContent=state==='live' ? '已同步至 14:36' : label;
  $('#now').textContent=({sample:'切换记录', locked:'授权连接',pause:'恢复同步',issue:'重试同步',down:'重新连接'})[state] || '立即同步';
  $('#pause').hidden = !enabled || state==='pause';
  mainPair.update(variant,state);
  for (const {type,pair} of previews) pair.update(type,state);
  choose($('#simulate'),$('#simulate [data-key="'+state+'"]'));
  $('#auto').disabled = !enabled;
  $('#background').disabled = !automatic;
  $('#battery').disabled = !automatic || !$('#background').checked;
  $('#goSync').hidden = automatic;
  $('#detect').disabled = !enabled || state==='pause';
  for (const b of $('#interval').children) b.disabled = !automatic;
  for (const b of document.querySelectorAll('#storage button')) b.disabled = !local();
  $('#sync [data-confirm]').disabled = !enabled;
  for (const row of document.querySelectorAll('#sync h3 ~ .row')) row.hidden = !enabled;
  $('#sync h3').hidden = !enabled;
  paint();
}
$('#auto').onchange = $('#background').onchange = $('#source').onchange = reflect;
$('#goSync').onclick = () => { select('sync'); $('#sourceTrigger').focus(); };
$('#pause').onclick = () => { statusKey='pause'; reflect(); };
$('#now').onclick = () => {
  if (!local()) $('#source').selectedIndex=0;
  else if (!authorized) return confirmAction($('#now'),'允许读取 ActivityWatch 的活动记录？');
  else if (statusKey!=='live') statusKey='live';
  else notify('模拟同步完成');
  reflect();
};
$('#detect').onclick = () => { statusKey='live'; reflect(); notify('示例连接正常'); };
for (const b of $('#interval').children) b.onclick = () => choose($('#interval'),b);
function cancelAction() {
  pending?.focus();
  clearFeedback();
}
function confirmAction(button,text) {
  clearFeedback();
  pending = button;
  $('#confirm p').textContent=text;
  $('#confirm').hidden=false;
  $('#confirm button').focus();
}
for (const b of document.querySelectorAll('[data-demo]')) b.onclick = () => notify('模拟操作 · '+b.dataset.demo);
for (const b of document.querySelectorAll('[data-confirm]')) b.onclick = () => confirmAction(b,b.dataset.confirm);
$('#confirm button').onclick = cancelAction;
$('#confirm button:last-child').onclick = () => {
  if (pending.closest('#sync')) {
    authorized = pending===$('#now');
    statusKey='live';
    reflect();
    $('#now').focus();
    clearFeedback();
  } else notify('模拟恢复完成');
};
function dimensions() {
  $('#size').textContent = innerWidth+' × '+innerHeight+' · '+Math.round(devicePixelRatio*100)+'%';
}
window.addEventListener('resize',dimensions);
function bindStandalone() {
  const trigger=document.createElement('button');
  trigger.className='action reopen';
  trigger.textContent='设置';
  home.inert=true;
  home.after(trigger);
  $('#product').textContent='FocusTrace';
  $('#logo').hidden=true;
  for (const [view,name] of Object.entries({a:'潮汐',b:'手札',c:'星轨',d:'日轮'})) {
    const card=document.createElement('button');
    card.dataset.view=view;
    card.textContent=name;
    card.onclick=()=>use(null,{view});
    $('.views').append(card);
  }
  darkSystem.addEventListener('change',appearance);
  reduced.addEventListener('change',appearance);
  return trigger;
}
function bindHome() {
  const trigger = page.querySelector('#settingsButton'), source = page.querySelector('#sourceLabel');
  // 隔离示例页中的偏好写入，刷新后沿用网页原来的选择。
  home.contentWindow.save = () => {};
  $('#logo').replaceChildren(page.querySelector('#identity .sign').cloneNode(true));
  $('#product').innerHTML=page.querySelector('#identity').innerHTML;
  for (const original of page.querySelectorAll('#settings .viewChoices button')) {
    const card=original.cloneNode(true);
    card.onclick=()=>{original.click();appearance();};
    $('.views').append(card);
  }
  source.role='button';
  source.tabIndex=0;
  source.title='数据与同步';
  source.style.cursor='pointer';
  source.onclick=()=>openDrawer('sync',source);
  source.onkeydown=e=>{ if (['Enter',' '].includes(e.key)) {e.preventDefault();source.click();} };
  new MutationObserver(appearance).observe(page.documentElement,{attributes:true,
    attributeFilter:['data-theme','data-skin','data-view','data-motion','data-scheme','data-font']});
  return trigger;
}
function init() {
  page = home.contentDocument;
  if (!page?.querySelector('#settingsButton')) page = null;
  pickers.init();
  pickers.sync($('#exitMode'));
  const trigger = page ? bindHome() : bindStandalone();
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.onclick=e=>{ e.stopImmediatePropagation(); openDrawer('display',trigger); };
  function shortcut(e) {
    if (e.ctrlKey && e.code==='Comma' && !page?.querySelector('dialog[open]')) {
      e.preventDefault();
      openDrawer('display',trigger);
    }
  }
  document.addEventListener('keydown',shortcut);
  page?.addEventListener('keydown',shortcut);
  dimensions();
  appearance();
  reflect();
  openDrawer(compareSymbols ? 'symbolStudy' : params.has('sync') ? 'sync' : 'display',trigger);
}
if (location.protocol==='file:' && !home.contentDocument) init();
else if (home.contentDocument?.querySelector('#settingsButton') && home.contentDocument.readyState==='complete') init();
else home.addEventListener('load',init,{once:true});
