'use strict';

// FocusTrace 品牌动效：首次前台打开的开场、点击标识重播，以及切页、换主题、同步和速览的短反馈。
// 开场只在桌面端首次前台打开或主动重播时出现；静默启动、后台同步和恢复窗口都不会重新加载页面。
window.focusBrand = (() => {
  const $ = (s) => document.querySelector(s);
  const root = document.documentElement;
  const stage = $('#ft-stage');
  const symbol = $('#identity .sign');
  const word = $('#identity .word');
  const desktop = location.protocol === 'timetrace:';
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
  const accent = () => getComputedStyle(root).getPropertyValue('--accent').trim();
  const seen = () => {
    try { return localStorage.getItem('timetrace.intro'); } catch { return null; }
  };
  const markSeen = () => {
    try { localStorage.setItem('timetrace.intro', 'done'); } catch {}
  };

  const notice = (msg) => {
    const n = $('#ft-notice');
    if (!n) return;
    stop(n);
    n.textContent = msg;
    play(n, [{ opacity: 0 }, { opacity: 1, offset: .13 }, { opacity: 1, offset: .8 }, { opacity: 0 }], 1700, 0, 'linear');
  };

  // 沿一条路径掠过的光点，用于切页和打开速览。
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

  // 换主题时 C2 按各主题的个性轻微形变；切页只用短促的一闪。
  function stroke(at, mode) {
    if (!active() || !at) return;
    stop(at);
    const shapes = {
      a: ['none', 'translateY(-4px) rotate(-11deg)', 'translateY(2px) rotate(7deg)', 'none'],
      b: ['none', 'skewX(-18deg) translateX(2px)', 'skewX(4deg)', 'none'],
      c: ['none', 'rotate(-23deg) scale(.89)', 'rotate(12deg) scale(1.1)', 'none'],
      d: ['none', 'scale(1.25,.73) translateY(3px)', 'scale(.94,1.15)', 'none'],
      flick: ['none', 'rotate(-10deg) scale(.87)', 'rotate(6deg) scale(1.08)', 'none'],
    };
    play(at, { transform: shapes[mode] || shapes.flick }, mode === 'flick' ? 350 : 610);
  }

  // 开场时按笔顺写出 C2。
  function traceMark() {
    const fig = $('#ft-figure .sign'), path = fig.querySelector('path');
    fig.querySelectorAll('defs').forEach((el) => el.remove());
    const defs = svg('defs', {}), mask = svg('mask', { id: 'writeFT', maskUnits: 'userSpaceOnUse', x: -8, y: -8, width: 128, height: 125 });
    for (const [d, ms, delay] of [
      ['M4 92 Q23 100 30 73 L40 26 Q48 -1 65 9 L71 19', 600, 305],
      ['M1 54 C22 25 77 47 108 20', 455, 595],
      ['M74 34 Q63 73 66 84 Q69 99 87 85', 350, 790],
    ]) {
      const pen = svg('path', { d, stroke: 'white', 'stroke-linecap': 'round', fill: 'none', 'stroke-width': 23, pathLength: 1, 'stroke-dasharray': '1 1.65' });
      mask.append(pen);
      play(pen, [{ opacity: 0 }, { opacity: 1 }], 50, delay, 'linear');
      play(pen, [{ strokeDashoffset: '1.27' }, { strokeDashoffset: '0' }], ms, delay, 'cubic-bezier(.4,0,.24,1)', 'both');
    }
    defs.append(mask);
    fig.append(defs);
    path.setAttribute('mask', 'url(#writeFT)');
  }

  // 四色光点从四角汇向中央。
  function rain() {
    const g = $('#threads');
    g.replaceChildren();
    const colors = ['#8ab5ff', '#ff9869', '#bfaaff', '#34e7b9'];
    const routes = [
      'M-70 198 C350 58 368 623 720 392',
      'M1410 -70 C1310 388 848 80 720 392',
      'M1430 950 C1480 345 654 811 720 392',
      'M-120 848 C529 824 75 214 720 392',
    ];
    routes.forEach((d, i) => {
      const color = colors[i], delay = i * 50;
      const p = svg('path', { d, stroke: color, 'stroke-linecap': 'round', 'stroke-width': 2, fill: 'none', pathLength: 1, 'stroke-dasharray': '.26 1.5' });
      const dot = svg('circle', { r: 7, fill: color });
      dot.style.offsetPath = 'path("' + d + '")';
      g.append(p, dot);
      play(p, [{ strokeDashoffset: .26, opacity: 0 }, { strokeDashoffset: -.09, opacity: .84, offset: .29 }, { strokeDashoffset: -1, opacity: 0 }], 855, delay, flight, 'both');
      play(dot, [{ offsetDistance: '0%', opacity: 0 }, { offsetDistance: '32%', opacity: 1, offset: .30 }, { offsetDistance: '94%', opacity: 1, offset: .83 }, { offsetDistance: '100%', opacity: 0 }], 780, delay, flight, 'both');
    });
  }

  let endIntro, flightTimer;
  function finish() {
    clearTimeout(endIntro);
    clearTimeout(flightTimer);
    if (stage.hidden) return;
    stage.hidden = true;
    stop(stage);
    $('#ft-figure path')?.removeAttribute('mask');
    root.style.overflow = '';
    delete root.dataset.intro;
    markSeen();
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
    rain();
    traceMark();
    play(figure, [
      { transform: 'translateX(' + dif + 'px) scale(.6)', opacity: 0 },
      { transform: 'translateX(' + dif + 'px) scale(1.1)', opacity: 1, offset: .28 },
      { transform: 'translateX(' + dif + 'px) scale(1)', offset: .58 },
      { transform: 'none' },
    ], 1300, 320, flight);
    play(name, [{ clipPath: 'inset(0 101% 0 0)', transform: 'translateX(-28px)' }, { clipPath: 'inset(0 -1% 0 0)', transform: 'translateX(0)' }], 650, 1130, flight);
    play(motto, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], 535, 1550);
    flightTimer = setTimeout(() => {
      if (stage.hidden) return;
      $('#ft-figure path').removeAttribute('mask');
      play(motto, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-5px)' }], 180, 0, ease, 'both');
      play($('#ft-skip'), [{ opacity: 1 }, { opacity: 0 }], 150, 0, ease, 'both');
      for (const [el, dest] of [[figure, symbol], [name, word]]) {
        if (!dest || !dest.getClientRects().length) continue;
        const [x, y] = center(el), [tx, ty] = center(dest);
        const k = dest.getBoundingClientRect().width / el.getBoundingClientRect().width;
        play(el, [{ transform: 'none' }, { transform: 'translate(' + (tx - x) + 'px,' + (ty - y) + 'px) scale(' + k + ')' }], 740, 0, flight, 'both');
      }
      play(stage, [{ opacity: 1 }, { opacity: 0 }], 385, 390, ease, 'both');
    }, 2610);
    endIntro = setTimeout(finish, 3400);
  }

  if ($('#identity')) $('#identity').onclick = intro;
  if (stage) {
    stage.onclick = finish;
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !stage.hidden) finish(); });
    window.addEventListener('resize', () => { if (!stage.hidden) finish(); });
    document.addEventListener('keydown', (e) => {
      if (!stage.hidden && ['Tab', 'Enter', ' '].includes(e.key)) { finish(); e.preventDefault(); }
    }, true);
  }

  // 切页时从 C2 掠向当前页签的光点。
  function arrow() {
    const b = $('#pages [aria-current]');
    if (!b || !symbol) return;
    const [x, y] = center(symbol), [tx, ty] = center(b);
    const yy = ty + b.getBoundingClientRect().height / 2 - 1;
    spark('M' + x + ' ' + y + ' Q' + (x + 31) + ' ' + yy + ' ' + (x + 63) + ' ' + yy + ' T' + tx + ' ' + yy, accent(), 430);
  }

  let lastView = root.dataset.view, lastPage = root.dataset.page;
  new MutationObserver(() => {
    if (!active() && !stage.hidden) finish();
    if (lastView !== root.dataset.view) {
      const first = lastView === undefined;
      lastView = root.dataset.view;
      lastPage = root.dataset.page;
      if (first) return;
      stroke(symbol, lastView);
      if (active() && word) play(word, [{ opacity: .25, clipPath: 'inset(0 95% 0 0)' }, { opacity: 1, clipPath: 'inset(0 -1% 0 0)' }], 430);
    } else if (lastPage !== root.dataset.page) {
      const first = lastPage === undefined;
      lastPage = root.dataset.page;
      if (first) return;
      stroke(symbol, 'flick');
      arrow();
    }
  }).observe(root, { attributes: true, attributeFilter: ['data-page', 'data-view', 'data-motion'] });

  // 手动同步：点击设置面板里的按钮后，图标随真实同步旋转、回执，并让标题栏的 C2 轻点一下。
  // 只响应按钮操作，自动同步、后台同步和唤醒补查保持安静。
  const syncButton = $('#syncNow');
  const syncIcon = syncButton?.querySelector('svg');
  const syncLabel = syncButton?.querySelector('span');
  let spin, syncTimer, syncing = false;
  function resetSync() {
    clearTimeout(syncTimer);
    if (spin) { spin.cancel(); spin = null; }
    if (syncLabel) syncLabel.textContent = '立即同步';
  }
  function syncStart() {
    if (syncing) return;
    syncing = true;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => syncDone(false), 95000);
    if (!active()) return;
    if (syncLabel) syncLabel.textContent = '同步中';
    if (syncIcon) {
      if (spin) spin.cancel();
      spin = syncIcon.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], { duration: 780, iterations: Infinity, easing: 'linear' });
    }
  }
  function syncDone(ok = true) {
    if (!syncing && !spin) return;
    syncing = false;
    clearTimeout(syncTimer);
    if (spin) { spin.cancel(); spin = null; }
    if (!active()) { resetSync(); return; }
    if (syncLabel) syncLabel.textContent = ok ? '已完成' : '未完成';
    if (ok) {
      stroke(symbol, 'd');
      if (syncIcon) play(syncIcon, [{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], 320);
    }
    syncTimer = setTimeout(resetSync, 1300);
  }
  syncButton?.addEventListener('click', syncStart);
  if ($('#runtimeSettings')) {
    new MutationObserver(() => {
      if (!syncing) return;
      const message = $('#serviceMessage')?.textContent || '';
      if (message.startsWith('正在获取本机记录')) return;
      if (/同步完成|^已同步/.test(message)) syncDone(true);
      else if (/同步未完成|暂时无法确认|没能/.test(message)) syncDone(false);
    }).observe($('#runtimeSettings'), { subtree: true, childList: true, characterData: true });
  }

  // 打开托盘速览时，从标题栏的 C2 朝速览方向掠过一颗光点。
  function openQuick(at) {
    if (!active() || !stage.hidden || !symbol) return;
    const [x, y] = center(symbol);
    let tx = innerWidth - 72, ty = innerHeight - 72;
    if (at && Number.isFinite(at.x) && Number.isFinite(at.y)) {
      tx = at.x + (at.width || 0) / 2 - (window.screenX || 0);
      ty = at.y + 23 - (window.screenY || 0);
    }
    tx = Math.min(innerWidth - 24, Math.max(24, tx));
    ty = Math.min(innerHeight - 24, Math.max(24, ty));
    spark('M' + x + ' ' + y + ' C' + (x + 240) + ' ' + y + ' ' + (tx - 155) + ' ' + ty + ' ' + tx + ' ' + ty, '#09c4a1', 580);
  }

  const firstForeground = desktop && (!api?.qa || api.intro === true) && !seen();
  if (firstForeground && active()) intro();

  return { active, intro, replay: intro, finish, spark, stroke, arrow, openQuick, syncStart, syncDone, notice,
    get playing() { return !stage.hidden; } };
})();
