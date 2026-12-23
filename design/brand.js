'use strict';

// HourInk 品牌动效：主窗口启动时的开场、点击标识重播，以及换主题、同步和速览的短反馈。
// 每个新主窗口播放一次。静默托盘、速览、恢复已存在的窗口和刷新页面不播放。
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

  // The two contours have the same commands throughout. Open the negative space
  // from the neck of the glass down, then let the droplet settle at the base.
  function write(mark, speed = 1) {
    const path = mark.querySelector('path');
    const shape = path.getAttribute('d');
    const outline = shape.slice(0, shape.lastIndexOf('M'));
    const d = value => 'path("' + value + '")';
    play(path, [
      { d: d(outline + 'M50 49C49 50 49 50 49 51C49 52 49 52 50 52C51 52 51 52 51 51C51 50 51 50 50 49Z') },
      { d: d(outline + 'M50 44C46 56 37 66 37 74C37 82 43 87 50 87C57 87 63 82 63 74C63 66 54 56 50 44Z'), offset: .72 },
      { d: d(shape) },
    ], 460*speed, 160*speed, flight);
    play(path, [{opacity:0, transform:'translateY(-5px) scale(.88)'}, {opacity:1, transform:'none'}], 340*speed);
  }
  function stroke(at, mode) {
    if (!active() || !at || !stage.hidden) return;
    stop(at);
    if (mode === 'page') {
      play(at.querySelector('path'), {transform:['none','translateY(4px) scaleY(.91)','none']},260);
    } else write(at,.54);
  }
  function dial() {
    const g = $('#threads');
    g.replaceChildren();
    for (let i=0; i<12; i++) {
      const line = svg('path', {d:'M720 105v'+(i%3 ? 14 : 26), stroke:'currentColor',
        'stroke-width':i%3 ? 2 : 4, 'stroke-linecap':'round', transform:'rotate('+30*i+' 720 430)'});
      g.append(line);
      play(line,[{opacity:0},{opacity:.34,offset:.25},{opacity:0}],580,i*38,ease,'both');
    }
  }

  let endIntro, flightTimer;
  function finish() {
    clearTimeout(endIntro);
    clearTimeout(flightTimer);
    if (stage.hidden) return;
    stage.hidden = true;
    stop(stage);
    root.style.overflow = '';
    delete root.dataset.intro;
  }

  function intro() {
    finish();
    if (!active()) { notice('已开启减少动态效果'); return; }
    stage.hidden = false;
    root.style.overflow = 'hidden';
    root.dataset.intro = '';
    $('#ft-path').style.visibility = 'hidden';
    const figure = $('#ft-figure'), name = $('#ft-name'), motto = $('#ft-motto');
    const dif = (name.getBoundingClientRect().width + parseFloat(getComputedStyle($('#ft-lockup')).gap)) / 2;
    dial();
    write(figure);
    play(figure, [{transform:'translateX('+dif+'px)'},{transform:'none'}],480,625,flight);
    name.querySelectorAll('path').forEach((path,i)=>{
      play(path,[{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],285,810+42*i);
    });
    play(motto,[{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],345,1110);
    flightTimer = setTimeout(() => {
      if (stage.hidden) return;
      play(motto, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-5px)' }], 180, 0, ease, 'both');
      play($('#ft-skip'), [{ opacity: 1 }, { opacity: 0 }], 150, 0, ease, 'both');
      for (const [el, dest] of [[figure, symbol], [name, word]]) {
        if (!dest || !dest.getClientRects().length) continue;
        const [x, y] = center(el), [tx, ty] = center(dest);
        const k = dest.getBoundingClientRect().width / el.getBoundingClientRect().width;
        play(el, [{ transform: 'none' }, { transform: 'translate(' + (tx - x) + 'px,' + (ty - y) + 'px) scale(' + k + ')' }], 525, 0, flight, 'both');
      }
      play(stage, [{ opacity: 1 }, { opacity: 0 }], 292, 245, ease, 'both');
    }, 1880);
    endIntro = setTimeout(finish, 2430);
  }

  if ($('#identity')) $('#identity').onclick = intro;
  if (stage) {
    stage.onclick = finish;
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !stage.hidden) finish(); });
    // Initial placement and maximize can resize the window before its first visible frame.
    // The flight measures the live destination immediately before it starts.
    document.addEventListener('keydown', (e) => {
      if (!stage.hidden && ['Tab', 'Enter', ' '].includes(e.key)) { finish(); e.preventDefault(); }
    }, true);
  }

  let lastView = root.dataset.view, lastPage = root.dataset.page;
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
    if (lastPage !== root.dataset.page) {
      if (lastPage) stroke(symbol,'page');
      lastPage = root.dataset.page;
    }
    if (lastView !== root.dataset.view) {
      const first = lastView === undefined;
      lastView = root.dataset.view;
      if (first) return;
      stroke(symbol, lastView);
    }
  }).observe(root, { attributes: true, attributeFilter: ['data-view', 'data-motion', 'data-page'] });

  // 手动同步：点击设置面板里的按钮后，图标随真实同步旋转、回执，并重播标题栏里的落墨动效。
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

  const opening = desktop && (!api?.qa || api.intro === true) &&
    performance.getEntriesByType('navigation')[0]?.type !== 'reload';
  if (opening && active()) intro();

  return { active, intro, replay: intro, finish, spark, stroke, openQuick, syncStart, syncDone, notice,
    get playing() { return !stage.hidden; } };
})();
