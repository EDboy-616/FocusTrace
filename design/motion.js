'use strict';

// 切换不保留旧 DOM 副本或标题，动画可随时被下一次操作打断。
const dayMotion = (() => {
  const enabled = () => document.documentElement.dataset.motion !== 'reduce' && !!Element.prototype.animate;
  const easing = 'cubic-bezier(.2,.78,.2,1)';
  const fade = { opacity: [0.74, 1] };
  const reveal = { clipPath: ['inset(0 100% 0 0)', 'inset(0 0% 0 0)'] };
  const lift = { clipPath: ['inset(100% 0 0)', 'inset(0% 0 0)'] };
  const pop = { opacity: [0.25, 1], scale: [0.82, 1] };
  const stamp = { opacity: [0.18, 1], clipPath: ['circle(8% at 60% 45%)', 'circle(95% at 60% 45%)'] };
  let lastPage;
  // 桌面首次绘制可能早于 brand.js，也可能要等待读库。由开场淡出时放行首次回弹。
  // 托盘重建和刷新没有开场，直接显示完整色面，离开再切回总览时照常播放。
  let firstSunReady = false;

  // 只对总览装饰取样。按整个周期步进，保留各段的缓动曲线和方向。
  // 周期、负延迟都对齐同一帧间隔，避免星点和飞鸟各自唤醒一次渲染。
  const artFps = 24;
  function paceArt(effect) {
    if (!effect?.updateTiming) return;
    const { duration, delay, easing } = effect.getTiming();
    if (easing.startsWith('steps(')) return;
    const frames = Math.max(1, Math.round(duration * artFps / 1000));
    effect.updateTiming({
      duration: frames * 1000 / artFps,
      delay: Math.round(delay * artFps / 1000) * 1000 / artFps,
      easing: 'steps(' + frames + ')',
    });
  }
  // 在设置里重新开启动效或从窄窗恢复插画时，CSS 动画会重新创建。
  document.addEventListener('animationstart', ({ animationName, target }) => {
    if (!animationName.startsWith('hi-') || !target.isConnected) return;
    paceArt(target.getAnimations().find(a => a.animationName === animationName)?.effect);
  });

  // 各主题的常驻动画只在总览的插画上播放。离开视口后冻结，返回时沿用原进度。
  const visibility = typeof IntersectionObserver === 'function' && new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries)
      target.toggleAttribute('data-offscreen', !isIntersecting);
  });
  let windowHidden = false;
  function background() {
    const hidden = windowHidden || document.hidden;
    document.documentElement.toggleAttribute('data-ambient-hidden', hidden);
    if (!hidden) return;
    // 窗口收起后下一帧可能在数秒后才到。立即完成 CSS 的待暂停操作，避免恢复时跳帧。
    for (const a of document.getElementById('screen')?.getAnimations?.({ subtree:true }) || []) {
      // 收起窗口时直接回到完整色面，避免快速恢复时数字仍在淡入。
      if (a.id === 'timetrace' && a.effect?.target?.matches('.sunMap .sunSurface,.sunMap .sunContent'))
        a.cancel();
      if (a.animationName?.startsWith('hi-') && a.pending && a.playState === 'paused' && a.currentTime != null)
        a.currentTime = a.currentTime;
    }
  }
  function setWindowHidden(hidden) {
    windowHidden = hidden;
    background();
  }
  if (document.hidden) background();
  document.addEventListener('visibilitychange', background);

  // 同步、改字号、切换应用会重建图表。只传递动效时间，不保存原节点或任何使用记录。
  function ambient(parent) {
    if (!parent.getAnimations) return;
    if (visibility) visibility.disconnect();
    const elapsed = new Map();
    for (const a of parent.getAnimations({ subtree:true })) {
      if (a.animationName?.startsWith('hi-') && a.currentTime != null)
        elapsed.set(a.animationName, a.currentTime);
    }
    return () => {
      if (visibility) {
        const art = new Set([...parent.querySelectorAll('.ambient')].map(el => el.closest('svg')));
        for (const svg of art) if (svg) visibility.observe(svg);
      }
      if (elapsed.size) {
        for (const a of parent.getAnimations({ subtree:true })) {
          if (!elapsed.has(a.animationName)) continue;
          paceArt(a.effect);
          a.currentTime = elapsed.get(a.animationName);
        }
      }
    };
  }

  function play(el, frames, duration, delay = 0, ease = easing) {
    if (!el) return;
    el.animate(frames, { id: 'timetrace', duration, delay, easing: ease, fill: 'backwards' });
  }
  function stagger(parent, selector, frames, duration, interval = 18, limit = 16, delay = 0) {
    const nodes = parent.querySelectorAll(selector);
    for (let i = 0; i < Math.min(nodes.length, limit); i++)
      play(nodes[i], frames, duration, delay + Math.min(190, i * interval));
  }
  const one = (root, selector, ...args) => play(root.querySelector(selector), ...args);
  const drawStroke = { strokeDasharray: ['1 1', '1 1'], strokeDashoffset: ['1', '0'] };
  // 本机图标可能先于入场动画返回。等待当前画面实际播完，切换页面会自动结束等待。
  async function settle(root) {
    // 等待期间仍能换肤、展开版图。只等本应用仍在播放的过渡，忽略悬停和滚动条。
    while (root.getAnimations) {
      const active = root.getAnimations({ subtree: true })
        .filter((a) => a.id === 'timetrace' && a.playState === 'running');
      if (!active.length) return;
      await Promise.allSettled(active.map((a) => a.finished));
    }
  }

  const timeChange = (reason) => ['part', 'start', 'end'].includes(reason);
  // 只合并同一轮的连续输入。直接画新内容，不给旧页面或私密标题留快照。
  let pending;
  function cancelTransition() { pending = null; }
  function update(reason, draw) {
    cancelTransition();
    if (!timeChange(reason) || !enabled() || document.documentElement.dataset.page === 'review' || document.hidden)
      return draw();
    const task = pending = {};
    return Promise.resolve().then(() => {
      if (pending !== task) return;
      pending = null;
      return draw();
    });
  }

  // 时段只改变图表内部，不移动工具栏、数字、搜索框及交互热区。
  function timeContent(parent, view) {
    if (view === 'a') {
      stagger(parent, '.tideWater,.rcWater > svg,.rcSeaPlot > svg,.rvWave > svg',
        [{ transformOrigin: '50% 100%', scale: '1 .65' }, { transformOrigin: '50% 100%', scale: '1 1' }],
        230, 8, 7);
    } else if (view === 'b') {
      stagger(parent, '.bookEntry,.trLine,.apRecord,.reviewHit', fade, 190, 10, 7);
    } else if (view === 'c') {
      stagger(parent, '.orbitInner,.orbitOuter,.rcDial > .rcTracks',
        sweep.slice(10), 230, 15, 3);
      stagger(parent, '.rvClock .rvAllArc,.rvClock .rvAppArc', drawStroke, 230, 0, 96);
    } else {
      stagger(parent, '.sunArt,.trSegments,.apDailyBar i,.rvDay svg,.rvStrip svg', reveal, 215, 8, 10);
      one(parent, '.rail,.apMeasure i', fade, 190);
    }
  }

  // 先量屏幕上的实际位置，再换父元素。连续切换时从运动中的位置转向。
  function navigate(nav, page) {
    const mark = nav.querySelector('.pageMark');
    const target = nav.querySelector('[data-page="' + page + '"]');
    if (!target || target === mark.parentElement) return;
    const start = enabled() && mark.getBoundingClientRect?.();
    for (const a of mark.getAnimations()) a.cancel();
    mark.parentElement.removeAttribute('aria-current');
    target.setAttribute('aria-current', 'page');
    target.append(mark);
    if (!start?.width) return;
    const end = mark.getBoundingClientRect();
    const dx = start.left - end.left + (start.width - end.width) / 2;
    const dy = start.top - end.top;
    if (Math.abs(dx) + Math.abs(dy) > .5)
      play(mark, { translate: [dx + 'px ' + dy + 'px', '0px 0px'] }, 310, 0, 'cubic-bezier(.32,.04,.14,1)');
  }

  // 同时覆盖鼠标、触摸与键盘。图表和导航使用各自的局部反馈，避免叠加。
  document.addEventListener('click', event => {
    if (!enabled() || event.target.matches('input')) return;
    const button = event.target.closest('button:enabled, summary, .choices label, [role=option]');
    if (!button || button.closest('#identity, #ft-stage, #pages, #screen, #explore')) return;
    const small = !button.hasAttribute('aria-expanded') &&
      button.matches('.bar button, .toolbar button, .settingAction, #resetSettings, #randomSkin, #closeSettings, .reviewStep button');
    for (const a of button.getAnimations()) if (a.id === 'press') a.cancel();
    button.animate(small ? { scale: [.95, 1], opacity: [.78, 1] } : { opacity: [.72, 1] },
      { id: 'press', duration: 115, easing });
  }, true);

  // 潮汐：叠层使用同一个水位，七日波形依次起伏，刻度和命中区域保持原位。
  const swell = [
    { transformOrigin: '50% 100%', scale: '1 .04', opacity: 0.24 },
    { transformOrigin: '50% 100%', scale: '1 1', opacity: 1 },
  ];
  function tideDetail(panel) {
    if (enabled() && panel)
      stagger(panel, '.tideHeading,.tideAmount,.tidePortion,.tideApp', fade, 185, 12, 6);
  }
  function tideCursor(marker, prev, distance, animate) {
    if (!enabled()) return;
    for (const prior of marker.getAnimations({ subtree: true })) prior.cancel();
    if (!animate) return;
    const duration = Math.min(325, 150 + Math.abs(distance) * 17);
    play(marker, { translate: [distance * 100 + '% 0', '0% 0'] }, duration);
    play(
      marker.firstElementChild,
      {
        bottom: [prev.style.getPropertyValue('--level'), 'var(--level)'],
        opacity: [Math.abs(distance) > 1 ? 0.24 : 1, 1],
      },
      duration,
    );
  }
  function tide(root, page, full, action) {
    if (page === 'overview') {
      if (full || action === 'step') {
        stagger(root, '.tideWater', swell, full ? 360 : 225, 0, 4);
        one(root, '.tideMarker i', { bottom: ['0%', 'var(--level)'] }, full ? 355 : 220);
      }
    } else if (page === 'review') {
      if (full) one(root, '.rvWave > svg', swell, 340);
      else one(root, '.rvWave .rvAppWave', fade, 195);
    } else if (full || action === 'key') {
      stagger(root, '.rcSeaPlot > svg,.rcWater > svg', swell, full ? 305 : 225, full ? 16 : 9, 8);
    } else if (action === 'date') {
      one(root, '.rcWave[aria-pressed=true] .rcWater svg,.rcDayWave .rcWater svg', fade, 190);
      stagger(root, '.trMeter i', reveal, 200, 8, 7);
    }
  }

  // 手札沿纸面展开，只翻动新内容，不旋转文字或截取旧记录。
  const unfold = { clipPath: ['inset(0 0 32% 0)', 'inset(0)'], opacity: [.78, 1] };
  function journal(root, page, full, action) {
    if (page === 'overview') {
      if (action === 'gap') stagger(root, '.bookPause', fade, 170, 12, 8);
      else if (full) {
        stagger(root, '.bookScene path[data-ridge]', drawStroke, 365, 18, 5);
        one(root, '.bookBody:not([hidden])', unfold, 255);
      } else one(root, '.bookBody:not([hidden])', unfold, 210);
    } else if (page === 'trends') {
      if (full) stagger(root, '.trLine .trRule i', reveal, 285, 15, 12);
      else one(root, '.trOpened > div', unfold, 215);
    } else if (page === 'apps') {
      if (full) stagger(root, '.apDailyBar i', lift, 280, 15, 12);
      else stagger(root, '.apRecord .apContext', reveal, 180, 12, 6);
    } else if (full) one(root, '.rvLeaf i', lift, 300);
    else one(root, '#reviewInfo .reviewPaper', unfold, 275);
  }
  // 星轨：按钟点顺时针扫出实际弧段，表盘数字和点选坐标均不旋转。
  const sweep = Array.from({ length: 25 }, (_, step) => {
    const points = ['50% 50%'];
    for (let n = 0; n <= 24; n++) {
      const theta = (Math.min(step, n) * Math.PI) / 12;
      points.push(
        (50 + 72 * Math.sin(theta)).toFixed(2) + '% ' + (50 - 72 * Math.cos(theta)).toFixed(2) + '%',
      );
    }
    return { clipPath: 'polygon(' + points.join(',') + ')' };
  });
  function orbit(root, page, full, action) {
    if (page === 'overview') {
      if (full) one(root, '.orbitOuter', sweep, 410);
      if (full || action === 'track') {
        one(root, '.orbitInner', sweep, full ? 365 : 250, full ? 50 : 0);
        one(root, '.orbitConstellation', drawStroke, 220);
      } else {
        one(root, '.orbitWindow', drawStroke, 210);
        one(root, '.orbitStrip > svg', reveal, 195);
      }
    } else if (page === 'review') {
      if (full) stagger(root, '.rvClock .rvAllArc', drawStroke, 360, 0, 96);
      stagger(root, '.rvClock .rvAppArc,.rvClock .rvSelectedArc', drawStroke, full ? 360 : 205, 0, 64);
    } else if (action === 'hour') {
      one(root, '.rcSelectedHour', drawStroke, 205);
      one(root, '.rcHours button[aria-pressed=true] i', lift, 180);
    } else if (page === 'apps' && !full && (action === 'key' || action === 'date')) {
      one(root, '.rcDial > .rcTracks', fade, 220);
    } else if (full) {
      one(root, '.rcDial > .rcTracks', sweep, 415);
      stagger(root, '.rcMini svg', sweep, 300, 16, 7);
    }
  }
  function revealOverview() {
    if (firstSunReady) return;
    firstSunReady = true;
    const panel = document.getElementById('screen');
    if (lastPage === 'overview' && enabled() && panel && !panel.hidden && !panel.inert)
      sunEntrance(panel);
  }
  // 一次量完版图。只让色面在边界内舒展回弹，文字原位显现，按钮始终可点。
  function sunEntrance(root) {
    if (windowHidden || document.hidden || root.querySelector('.sunMap')?.inert) return;
    const surfaces = Array.from(root.querySelectorAll('.sunMap .sunSurface'), el =>
      ({ el, w: el.clientWidth, h: el.clientHeight }));
    const labels = root.querySelectorAll('.sunMap .sunContent');
    const delays = [0, 34, 62, 82, 101];
    const split = Math.max(1, Math.floor((surfaces.length - 1) / 2));
    surfaces.forEach(({ el, w, h }, i) => {
      if (!w || !h) return;
      const delay = delays[i] ?? delays.at(-1);
      const seed = Math.min(w, h) * .29;
      const wide = w > h;
      const start = (i ? '-18%' : '11%') + (i > split ? ' -13%' : ' 13%');
      play(el, [
        { translate: start, scale: seed / w + ' ' + seed / h, borderRadius: '50%',
          opacity: .15, easing: 'cubic-bezier(.28,.11,.15,1)' },
        { offset: .22, opacity: 1 },
        { offset: .46, translate: '0% 0%', scale: wide ? '1 .893' : '.893 1',
          borderRadius: '17% 13% 15% 14% / 12% 16% 12% 15%', easing: 'cubic-bezier(.26,.06,.17,1)' },
        { offset: .675, scale: wide ? '.964 1' : '1 .964', borderRadius: '16px', easing: 'cubic-bezier(.3,.08,.32,1)' },
        { offset: .855, scale: wide ? '1 .989' : '.989 1', borderRadius: 'inherit', easing: 'ease-out' },
        { translate: '0% 0%', scale: '1 1', borderRadius: 'inherit', opacity: 1 },
      ], 392, delay, 'linear');
      play(labels[i], { opacity: [0, 1] }, 140, delay + 154);
    });
  }
  function sun(root, page, full, action) {
    if (page === 'overview' && full) {
      sunEntrance(root);
    } else if (page === 'trends') {
      if (full) stagger(root, '.trSegments', reveal, 345, 3, 31);
      else if (action === 'key') stagger(root, '.trSegments', fade, 205, 3, 31);
    } else if (page === 'apps') {
      if (full) {
        stagger(root, '.apDailyBar i', lift, 300, 16, 9);
        stagger(root, '.rcBand i', reveal, 285, 12, 12);
      } else if (action === 'date') {
        one(root, '[data-day][aria-pressed=true] :is(.apDailyBar,.rcBand) i', fade, 195);
        stagger(root, '.apMeasure i', reveal, 210, 10, 7);
        one(root, '.apAbsent', fade, 180);
      }
    } else if (page === 'review') {
      if (full) stagger(root, '.rvDay svg,.rvStrip svg', reveal, 335, 24, 2);
      else one(root, '.reviewHit[aria-pressed=true] i', reveal, 170);
    }
  }

  const order = ['overview','trends','apps','review'];
  const graphics = {
    overview: '.bookScene,.tideWater,.orbitOuter,.orbitInner',
    trends: '.trSegments,.rcWater > svg,.trLine .trRule i,.rcDial > .rcTracks',
    apps: '.apDailyBar i,.rcWater > svg,.rcMini svg,.rcDial > .rcTracks',
    review: '.rvDay svg,.rvWave > svg,.rvLeaf i,.rvClock .rvAllArc',
  };
  // 只取时间比例，保留原始时段和标题的生命周期。新选中点沿最短路径移动。
  function position(root) {
    const figure = root.querySelector('.rvFigure');
    if (!figure || !enabled()) return;
    const strip = figure.querySelector('.rvStrip');
    return {
      day: parseFloat(figure.style.getPropertyValue('--at')),
      hour: strip && parseFloat(strip.style.getPropertyValue('--at')),
      from: strip?.dataset.from,
      hit: root.querySelector('.reviewHit[aria-pressed=true]')?.dataset.hit,
    };
  }
  function seek(root, previous) {
    const next = position(root);
    if (!previous || !next) return;
    const delta = previous.day - next.day;
    if (previous.hit != null && previous.hit === next.hit && delta === 0) return false;
    if (Math.abs(delta) < 0.001) return;
    one(root, '.rvWave i,.rvDay i', { left: [previous.day + '%', next.day + '%'] }, 270);
    if (previous.from === next.from)
      one(root, '.rvStrip i', { left: [previous.hour + '%', next.hour + '%'] }, 235);
    else one(root, '.rvStrip svg', reveal, 210);
    const turn = ((delta * 3.6 + 540) % 360) - 180;
    one(root, '.rvNeedle', { transformOrigin: ['50% 50%', '50% 50%'], rotate: [turn + 'deg', '0deg'] }, 350);
  }
  function screen(parent, reason, view, page = 'overview', action = reason, prior) {
    if (!enabled() || reason === 'silent') {
      if (page) lastPage = page;
      return;
    }
    const entering = page !== lastPage || reason === 'view';
    const waitForIntro = !lastPage && !firstSunReady && reason === 'load' && page === 'overview' && window.timeTrace?.desktop;
    const full = ['load', 'view', 'estimates'].includes(reason);
    if (full && lastPage && lastPage !== page) {
      const from = order.indexOf(page) > order.indexOf(lastPage) ? '8px 0' : '-8px 0';
      stagger(parent, graphics[page], { translate: [from, '0px 0'] }, 235, 0, 40);
    }
    lastPage = page;
    if (reason === 'calendar') {
      // 同步替换日期和数据，旧图与新图不叠印。只动时段图形，不移动热区。
      const x = action === 'backward' ? '-5px' : '5px';
      const graph = {a:'.tideWater', b:'.bookMark', c:'.orbitInner', d:'.sunArt'}[view];
      stagger(parent, graph, { translate: [x + ' 0', '0 0'], opacity: [.74,1] }, 175, 0, 10);
      one(parent, '.empty', fade, 155);
      return;
    }
    if (timeChange(reason)) {
      timeContent(parent, view);
      const range = document.getElementById('range');
      if (!range.hidden) one(range, '#rangeLabel', fade, 330);
      const trigger = document.getElementById('partTrigger');
      if (trigger?.offsetWidth) play(trigger, fade, 290);
      return;
    }
    if (full && !entering) {
      timeContent(parent, view);
      return;
    }
    // 标题、数字、搜索框和滚动容器保持原位，只让各视图自己的图形过渡。
    if (full) one(parent, '.empty', fade, 160);
    if (page === 'review' && !full) {
      if (action === 'step') return;
      if (seek(parent, prior) === false) return;
    }
    if (view === 'b') journal(parent, page, full, action);
    else if (view === 'c') orbit(parent, page, full, action);
    else if (view === 'd') {
      if (!waitForIntro) sun(parent, page, full, action);
    }
    else tide(parent, page, full, action);
  }
  function expand(section) {
    if (!enabled() || !section.open) return;
    if (section.matches('.rcWeek')) stagger(section, '.rcBand', reveal, 315, 20);
    else if (section.matches('.sampleCoverage')) stagger(section, 'div > *', fade, 220, 16, 6);
    else {
      stagger(section, '.bookWhen,.trFolio', fade, 230, 21, 8);
      stagger(section, '.bookApps,.trLine > i', reveal, 280, 24, 8);
    }
  }
  // 下拉框和工具菜单共用退出动画。重新打开时取消旧动画，旧回调不能关闭新菜单。
  function dismiss(panel, animate, done) {
    if (!animate || !enabled()) return done();
    panel.inert = true;
    const fade = panel.animate(
      [{ opacity: 1, transform: 'translateY(0)', scale: '1' },
       { opacity: 0, transform: 'translateY(var(--slide, -4px))', scale: '.985' }],
      { duration: 130, easing },
    );
    fade.onfinish = () => {
      if (!panel.inert) return;
      panel.inert = false;
      done();
    };
  }
  // 弹窗关闭过渡结束后再清空内容；期间重新打开则保留新内容。
  function closed(dialog, cleanup) {
    if (dialog.open) return;
    const running = typeof dialog.getAnimations === 'function'
      ? dialog.getAnimations().filter((a) => a.playState === 'running' || a.playState === 'pending') : [];
    if (!running.length) return cleanup();
    Promise.allSettled(running.map((a) => a.finished)).then(() => { if (!dialog.open) cleanup(); });
  }
  // 只在明确翻页时点亮新的一列索引，连续输入搜索词时不打断阅读。
  function matches(list, view) {
    if (!enabled()) return;
    const [selector, frames] = {
      a: ['.waveMeter i', reveal],
      b: ['.folioNumber', fade],
      c: ['.reviewHit > i', pop],
      d: ['.reviewHit .icon', stamp],
    }[view];
    stagger(list, selector, frames, 215, 19, 10);
  }
  function sorted(table, sort) {
    if (!enabled()) return;
    const metric = sort === 'delta' ? 'strong' : '[data-day="current"]';
    stagger(table, '.reportRow ' + metric, { opacity: [.25, 1] }, 185, 14, 10);
  }
  // 弹窗只动一层，避免行和行内数字同时位移。
  function readingRows(dialog, rows) {
    const view = document.documentElement.dataset.view;
    if (view === 'b') stagger(dialog, rows + ' > :first-child', reveal, 250, 18, 10);
    else if (view === 'c') stagger(dialog, rows + ' .icon', pop, 275, 20, 10);
    else if (view === 'd') stagger(dialog, rows + ' .icon', stamp, 260, 18, 10);
    // 潮汐短列表贴着容器底边，平移整行会在入场时临时撑出滚动条。
    else stagger(dialog, rows, { opacity: [0.12, 1] }, 285, 20, 10);
  }
  function list(dialog) {
    if (!enabled()) return;
    // 搜索框从第一帧起可输入，保持坐标不变。动效只跟随内容和用时条。
    const apps = dialog.id === 'applications';
    const row = apps ? '.appLine' : '.line';
    play(dialog, { opacity: [0, 1] }, 220);
    readingRows(dialog, row);
    stagger(dialog, row + ' .meter i', reveal, apps ? 420 : 390, 20, 10);
  }
  function report(dialog) {
    if (!enabled()) return;
    play(dialog, { opacity: [0, 1], translate: ['0 15px', '0 0'] }, 280);
    stagger(dialog, '.compareBar .meter i', reveal, 510, 45);
    stagger(dialog, '.hourPlot i', { transform: ['scaleY(0)', 'scaleY(1)'] }, 480, 18, 26);
    readingRows(dialog, '.reportRow:not(.tableHeader)');
  }
  return { ambient, setWindowHidden, revealOverview, update, cancelTransition, dismiss, settle, screen, position, navigate, expand, closed, matches, sorted, list, tideCursor, tideDetail, report };
})();
