'use strict';

// HourInk 品牌动效：主窗口启动时的开场、点击标识重播，以及换主题、同步和速览的短反馈。
// 由常驻端授予首次前台启动一次开场。托盘唤醒、重建主窗和刷新均跳过，标志可主动重播。
window.focusBrand = (() => {
  const stage = $('#ft-stage');
  const symbol = $('#identity .sign');
  const word = $('#identity .word');
  $('#ft-figure').append(symbol.cloneNode(true));
  $('#ft-name').append(word.cloneNode(true));
  const api = window.timeTrace?.desktop;
  const active = () =>
    root.dataset.motion !== 'reduce' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ease = 'cubic-bezier(.2,.78,.2,1)';
  const flight = 'cubic-bezier(.64,.01,.28,1)';
  const play = (el, frames, duration, delay = 0, easing = ease, fill = 'backwards') =>
    el.animate(frames, { duration, delay, fill, easing });
  const stop = (el) => el.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  const center = (el) => {
    const b = el.getBoundingClientRect();
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  const svg = (tag, attrs) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  };
  const notice = (msg) => {
    const n = $('#ft-notice');
    if (!n) return;
    stop(n);
    n.textContent = msg;
    play(n, [{ opacity: 0 }, { opacity: 1, offset: .13 }, { opacity: 1, offset: .8 }, { opacity: 0 }], 1700, 0, 'linear');
  };

  // 打开速览时的光点。
  function spark(d, color, ms = 500) {
    if (!active() || !stage.hidden) return;
    const holder = $('#ft-path'), dot = $('#ft-glint'), line = $('#ft-thread');
    if (!holder || !dot || !line) return;
    stop(holder);
    holder.style.visibility = 'visible';
    line.setAttribute('d', d);
    line.setAttribute('stroke', color);
    line.setAttribute('stroke-width', '2.1');
    const l = line.getTotalLength();
    line.style.strokeDasharray = l + ' ' + l;
    play(line, [
      { strokeDashoffset: l, opacity: .12 },
      { strokeDashoffset: 0, opacity: .9, offset: .62 },
      { strokeDashoffset: -l, opacity: 0 },
    ], ms, 0, flight, 'both');
    dot.setAttribute('fill', color);
    dot.style.offsetPath = 'path("' + d + '")';
    const a = play(dot, [
      { offsetDistance: '0%', opacity: 0 },
      { offsetDistance: '10%', opacity: 1, offset: .16 },
      { offsetDistance: '100%', opacity: 1, offset: .87 },
      { offsetDistance: '100%', opacity: 0 },
    ], ms, 0, flight, 'both');
    a.onfinish = () => { holder.style.visibility = 'hidden'; stop(holder); };
  }

  // The E wordmark uses five open strokes. Draw the source paths directly.
  function signName() {
    const [body,eyes,moon] = $('#ft-figure').querySelectorAll('path');
    play(body, [{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}], 410);
    play(eyes, [{opacity:0},{opacity:1}], 180, 220);
    play(moon, [{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}], 440, 320);
    const timing = [[130,255],[355,365],[688,190],[838,337],[1140,190]];
    $('#ft-name').querySelectorAll('path').forEach((path,i) => {
      const [start,duration] = timing[i];
      const length = path.getTotalLength()+12;
      path.style.strokeDasharray = length+' '+length;
      play(path,[{strokeDashoffset:length},{strokeDashoffset:0}],duration,start,'linear');
    });
  }
  function stroke(at, mode) {
    if (!active() || !at || !stage.hidden) return;
    stop(at);
    const moon = at.querySelector('.moon');
    if (moon) play(moon,{transform:['none','translateY(-3px)','none']},310);
    if (mode !== 'page' && word.getClientRects().length) {
      stop(word);
      word.querySelectorAll('path').forEach((path,i)=>
        play(path,{transform:['none','translateY(-4px)','none']},230,i*30));
    }
  }
  function dial() {
    const g = $('#threads');
    g.replaceChildren();
    for (let i=0; i<12; i++) {
      const line = svg('path', {d:'M720 105v'+(i%3 ? 14 : 26), stroke:'currentColor',
        'stroke-width':i%3 ? 2 : 4, 'stroke-linecap':'round', transform:'rotate('+30*i+' 720 430)'});
      g.append(line);
      play(line,[{opacity:0},{opacity:.48,offset:.25},{opacity:0}],650,i*32,ease,'both');
    }
  }

  let endIntro, flightTimer, firstReveal = false;
  function reveal() {
    if (!firstReveal) return;
    firstReveal = false;
    if (active()) dayMotion.revealOverview();
  }
  function finish(showOverview = true) {
    clearTimeout(endIntro);
    clearTimeout(flightTimer);
    if (stage.hidden) return;
    stage.hidden = true;
    stop(stage);
    root.style.overflow = '';
    delete root.dataset.intro;
    if (showOverview) reveal();
    else firstReveal = false;
  }

  function intro() {
    finish();
    if (!active()) { notice('已开启减少动态效果'); return; }
    stage.hidden = false;
    root.style.overflow = 'hidden';
    root.dataset.intro = '';
    $('#ft-path').style.visibility = 'hidden';
    const name = $('#ft-name'), motto = $('#ft-motto');
    dial();
    signName();
    play(motto,[{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],345,1110);
    flightTimer = setTimeout(() => {
      if (stage.hidden) return;
      play(motto, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-5px)' }], 180, 0, ease, 'both');
      play($('#ft-skip'), [{ opacity: 1 }, { opacity: 0 }], 150, 0, ease, 'both');
      for (const [el, dest] of [[$('#ft-figure'), symbol], [name, word]]) {
        if (!dest || !dest.getClientRects().length) continue;
        const [x, y] = center(el), [tx, ty] = center(dest);
        const k = dest.getBoundingClientRect().width / el.getBoundingClientRect().width;
        play(el, [{ transform: 'none' }, { transform: 'translate(' + (tx - x) + 'px,' + (ty - y) + 'px) scale(' + k + ')' }], 525, 0, flight, 'both');
      }
      const fadeDelay = 245;
      play(stage, [{ opacity: 1 }, { opacity: 0 }], 292, fadeDelay, ease, 'both');
      // 和开场的淡出衔接。提前跳过时由 finish 接手，手动重播不重置总览。
      if (firstReveal) flightTimer = setTimeout(reveal, fadeDelay);
    }, 1880);
    endIntro = setTimeout(finish, 2430);
  }

  if ($('#identity')) $('#identity').onclick = intro;
  if (stage) {
    stage.onclick = () => finish();
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !stage.hidden) finish(); });
    // Initial placement and maximize can resize the window before its first visible frame.
    // The flight measures the live destination immediately before it starts.
    document.addEventListener('keydown', (e) => {
      if (!stage.hidden && ['Tab', 'Enter', ' '].includes(e.key)) { finish(); e.preventDefault(); }
    }, true);
  }

  let lastView = root.dataset.view;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function quiet() {
    if (active()) return;
    finish();
    stop(symbol);
    stop(word);
    stop($('#ft-path'));
    $('#ft-path').style.visibility = 'hidden';
    spin?.cancel();
  }
  reduced.addEventListener('change',quiet);
  new MutationObserver(() => {
    quiet();
    if (lastView !== root.dataset.view) {
      const first = lastView === undefined;
      lastView = root.dataset.view;
      if (first) return;
      stroke(symbol, lastView);
    }
  }).observe(root, { attributes: true, attributeFilter: ['data-view', 'data-motion'] });

  // 手动同步：点击设置面板里的按钮后，图标随真实同步旋转、回执，并重播标题栏里的书写动效。
  // 只响应按钮操作，自动同步、后台同步和唤醒补查保持安静。
  const syncButton = $('#syncNow');
  const syncIcon = syncButton?.querySelector('svg');
  const syncLabel = syncButton?.querySelector('span');
  let spin, syncTimer, syncing = false;
  function resetSync() {
    clearTimeout(syncTimer);
    if (spin) { spin.cancel(); spin = null; }
    if (syncLabel) syncLabel.textContent = syncButton.dataset.actionLabel || '立即同步';
    if (syncButton) {
      delete syncButton.dataset.receipt;
      if (syncButton.dataset.actionLabel) syncButton.setAttribute('aria-label',syncButton.dataset.actionLabel);
    }
  }
  function syncStart() {
    if (syncing) return;
    syncing = true;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => syncDone(false), 95000);
    if (syncLabel) syncLabel.textContent = '同步中';
    if (!active()) return;
    if (syncIcon) {
      if (spin) spin.cancel();
      spin = syncIcon.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], { duration: 780, iterations: Infinity, easing: 'linear' });
    }
  }
  function syncDone(ok = true, changed) {
    if (!syncing && !spin) return;
    syncing = false;
    clearTimeout(syncTimer);
    if (spin) { spin.cancel(); spin = null; }
    syncButton.dataset.receipt = 'true';
    if (syncLabel) syncLabel.textContent = ok ? changed === false ? '已是最新' : '已同步' : '未完成';
    if (ok && active()) {
      stroke(symbol, 'sync');
      if (syncIcon) play(syncIcon, {transform:['scale(.8)','scale(1)']},240);
    }
    syncTimer = setTimeout(resetSync, 1300);
  }
  // 打开托盘速览时，向速览方向掠过一颗光点。
  function openQuick(at) {
    if (!active() || !stage.hidden || !symbol) return;
    let tx = innerWidth - 72, ty = innerHeight - 72;
    if (at && Number.isFinite(at.x) && Number.isFinite(at.y)) {
      tx = at.x + (at.width || 0) / 2 - (window.screenX || 0);
      ty = at.y + 23 - (window.screenY || 0);
    }
    tx = Math.min(innerWidth - 24, Math.max(24, tx));
    ty = Math.min(innerHeight - 24, Math.max(24, ty));
    stroke(symbol,'page');
    spark('M'+(tx-68)+' '+(ty+16)+' Q'+(tx-34)+' '+ty+' '+tx+' '+ty,getComputedStyle(symbol).color,370);
  }

  const opening = desktop && api?.intro === true &&
    performance.getEntriesByType('navigation')[0]?.type !== 'reload';
  if (opening && active()) {
    intro();
    firstReveal = true;
  }

  return { active, intro, replay: intro, finish, spark, stroke, openQuick, syncStart, syncDone, notice,
    get playing() { return !stage.hidden; } };
})();
