'use strict';

// 切换不保留旧 DOM 副本或标题，动画可随时被下一次操作打断。
const dayMotion = (() => {
  const enabled = () => document.documentElement.dataset.motion !== 'reduce' && !!Element.prototype.animate;
  const easing = 'cubic-bezier(.2,.78,.2,1)';
  const rise = { opacity: [0.12, 1], translate: ['0 10px', '0 0'] };
  const fade = { opacity: [0.74, 1] };
  const reveal = { clipPath: ['inset(0 100% 0 0)', 'inset(0 0% 0 0)'] };
  const lift = { clipPath: ['inset(100% 0 0)', 'inset(0% 0 0)'] };
  const pop = { opacity: [0.25, 1], scale: [0.82, 1] };
  const stamp = { opacity: [0.18, 1], clipPath: ['circle(8% at 60% 45%)', 'circle(95% at 60% 45%)'] };
  let lastPage;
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
  const ripple = [
    { outline: '2px solid var(--accent)', outlineOffset: '0px' },
    { outline: '1px solid transparent', outlineOffset: '12px' },
  ];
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
  let transition;
  function cancelTransition() {
    if (transition) {
      transition.skipTransition();
      transition = null;
      delete document.documentElement.dataset.timeChange;
    }
  }
  function update(reason, draw) {
    const root = document.documentElement;
    cancelTransition();
    // 回看要同步恢复所查时刻，且不应截取含窗口标题的旧画面。
    if (
      !timeChange(reason) || !enabled() || root.dataset.page === 'review' ||
      !document.startViewTransition || document.hidden
    ) return draw();
    root.dataset.timeChange = '';
    const current = document.startViewTransition(() => {
      // 快速切换时浏览器仍会调用已跳过的回调，只有最后一次操作能重绘。
      if (transition === current) draw();
    });
    transition = current;
    // 跳过还没取完画面的过渡会拒绝 ready，finished 仍负责清理和报告绘制错误。
    current.ready.catch(() => {});
    current.finished.finally(() => {
      if (transition !== current) return;
      transition = null;
      delete root.dataset.timeChange;
    });
    return current.updateCallbackDone;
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
      stagger(parent, '.orbitInner,.orbitOuter,.rcFace .rcDial > g,.rvClock > g:first-of-type',
        sweep.slice(10), 230, 15, 3);
    } else {
      stagger(parent, '.sunArt,.trSegments,.apMeasure i,.rvDay svg,.rvStrip svg', reveal, 215, 8, 10);
      one(parent, '.rail,.apRibbon', fade, 190);
    }
  }

  // 页签只在选中位置显现。页面之间的过渡由正文承担。
  function navigate(nav, page) {
    const mark = nav.querySelector('.pageMark');
    const target = nav.querySelector('[data-page="' + page + '"]');
    if (target === mark.parentElement) return;
    mark.parentElement.removeAttribute('aria-current');
    target.setAttribute('aria-current', 'page');
    target.append(mark);
    for (const a of mark.getAnimations()) a.cancel();
    if (enabled()) play(mark, { opacity: [.3, 1], scale: ['.7 1', '1 1'] }, 180);
  }

  // 同时覆盖鼠标、触摸与键盘。宽卡片和图表刻度只加明暗反馈，不缩放命中范围。
  document.addEventListener('click', event => {
    if (!enabled() || event.target.matches('input')) return;
    const button = event.target.closest('button:enabled, summary, .choices label, [role=option]');
    if (!button || button.closest('#identity, #ft-stage')) return;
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
    play(marker.firstElementChild, ripple, 310, duration * .65);
  }
  function tide(root, page, full, action) {
    if (page === 'overview') {
      if (full || action === 'step') {
        stagger(root, '.tideWater', swell, 285, 0, 4);
        one(root, '.tideMarker i', { bottom: ['0%', 'var(--level)'] }, 270);
      }
    } else if (page === 'trends') {
      if (full || action === 'key')
        stagger(root, '.rcSeaPlot > svg,.rcWater > svg', swell, 245, 15, 8);
      else {
        one(root, '.rcPoints [aria-pressed=true] i', ripple, 215);
        stagger(root, '.trMeter i', reveal, 205, 8, 7);
      }
    } else if (page === 'apps') {
      if (action === 'date' && !full) {
        one(root, '.rcWave[aria-pressed=true] .rcWater svg,.rcDayWave .rcWater svg', swell, 210);
        one(root, '.apDateTitle h3', fade, 175);
      } else {
        stagger(root, '.rcSeaPlot > svg,.rcWater > svg', swell, 255, 12, 8);
        one(root, '.apProgram[aria-pressed=true] .icon', pop, 205);
      }
    } else if (full) one(root, '.rvWave > svg', swell, 250);
    else one(root, '.reviewHit[aria-pressed=true] .waveMeter i', reveal, 175);
  }

  // 手札只在当前章或当天摘录上展开，不移动行和页码。
  const seal = [
    { opacity: .6, scale: '1.08', rotate: '-4deg' },
    { opacity: 1, scale: '1', rotate: '0deg' },
  ];
  const unfold = { clipPath: ['inset(0 0 35% 0)', 'inset(0)'], opacity: [.78, 1] };
  function journal(root, page, full, action) {
    if (page === 'overview') {
      if (action === 'gap') stagger(root, '.bookPause', fade, 170, 12, 8);
      else one(root, '.bookBody:not([hidden])', unfold, 235);
    } else if (page === 'trends') {
      one(root, '.trLine[aria-pressed=true] .trFolio', seal, 190);
      one(root, '.trOpened > div', unfold, 220);
    } else if (page === 'apps') {
      one(root, '.apStamp', seal, 205);
      stagger(root, '.apRecord .apContext', reveal, 185, 12, 6);
    } else {
      if (full) one(root, '.rvLeaf i', lift, 210);
      one(root, '.reviewHit[aria-pressed=true] .folioNumber', seal, 185);
    }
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
  const glint = [
    { transformBox: 'fill-box', transformOrigin: 'center', opacity: 0.1, scale: '.45' },
    { transformBox: 'fill-box', transformOrigin: 'center', opacity: 1, scale: '1.42', offset: .46 },
    { transformBox: 'fill-box', transformOrigin: 'center', opacity: 1, scale: '1' },
  ];
  function orbit(root, page, full, action) {
    if (page === 'overview') {
      if (full) one(root, '.orbitOuter', sweep.slice(5), 305);
      if (full || action === 'track') {
        one(root, '.orbitInner', sweep.slice(6), 260);
        one(root, '.orbitConstellation', drawStroke, 220);
      } else {
        one(root, '.orbitWindow', drawStroke, 210);
        one(root, '.orbitStrip > svg', reveal, 195);
      }
    } else if (page === 'review') {
      if (full) one(root, '.rvClock > g:first-of-type', sweep.slice(6), 260);
      one(root, '.rvNeedle circle', glint, 170);
    } else if (action === 'hour') {
      one(root, '.rcSelectedHour', drawStroke, 205);
      one(root, '.rcHours button[aria-pressed=true] i', lift, 180);
    } else {
      const arc = full ? '.rcFace .rcDial > g' : '.rcFace .rcDial > g > path:last-child';
      one(root, arc, sweep.slice(6), 240);
      if (action === 'date') one(root, '.rcSatellites [aria-pressed=true],.rcDateStrip [aria-pressed=true]', ripple, 215);
      if (action === 'key') one(root, '.apProgram[aria-pressed=true] .icon,.trSightings [aria-pressed=true] .icon', pop, 180);
      if (full && page === 'trends') stagger(root, '.trHourStrip .rcHours i', lift, 210, 4, 24);
    }
  }
  // 日轮的色面从相邻边缘鼓起，先抵住一边再舒展。按短边计算初始直径，长卡也从圆点起步。
  // 按钮和文字始终占用最终的矩形，只有底纹和底色参与挤压。
  function bubbles(root) {
    const surfaces = Array.from(root.querySelectorAll('.sunMap .sunSurface'), (surface) => ({
      surface, width: surface.clientWidth || 1, height: surface.clientHeight || 1,
    }));
    const labels = root.querySelectorAll('.sunMap .sunContent');
    for (let i = 0; i < surfaces.length; i++) {
      const { surface, width, height } = surfaces[i];
      const seed = Math.min(width, height) * 0.19;
      const x = i ? -31 : 14;
      const y = i > (surfaces.length - 1) / 2 ? -23 : 23;
      const delay = i * 23;
      const squeeze = width > height ? '1 .86' : '.86 1';
      const spring = width > height ? '.946 1' : '1 .946';
      play(surface, [
        { translate: x + '% ' + y + '%', scale: seed / width + ' ' + seed / height,
          borderRadius: '50%', opacity: 0, easing: 'cubic-bezier(.35,.03,.22,1)' },
        { offset: .18, opacity: 1 },
        { offset: .46, translate: '0% 0%', scale: squeeze, borderRadius: '16% 22% 16% 24% / 24% 16% 22% 15%',
          easing: 'ease-out' },
        { offset: .67, scale: spring, borderRadius: '10% 7% 12% 7%', easing: 'ease-in-out' },
        { offset: .84, scale: width > height ? '1 .982' : '.982 1', easing: 'ease-out' },
        { translate: '0% 0%', scale: '1 1', borderRadius: 'inherit', opacity: 1 },
      ], 335, delay, 'linear');
      play(labels[i], { opacity: [0, 1] }, 112, delay + 176);
    }
  }
  const sunshine = { clipPath: ['circle(0% at 85% 50%)', 'circle(125% at 85% 50%)'] };
  const fillColumn = [
    { transformOrigin: '50% 100%', scale: '.8 0', opacity: 0.35 },
    { transformOrigin: '50% 100%', scale: '1 1', opacity: 1 },
  ];
  function sun(root, page, full, action) {
    if (page === 'overview' && full) {
      bubbles(root);
    }
    if (page === 'trends') {
      if (full) {
        stagger(root, '.trColumns .trSegments', fillColumn, 215, 16, 7);
        stagger(root, '.trCalendar .trSegments', reveal, 205, 5, 31);
      } else if (action === 'key') {
        one(root, '.trLegend button[aria-pressed=true] > i', pop, 190);
        stagger(root, '.trSegments', { opacity: [0.58, 1] }, 215, 6, 31);
      }
      if (!full) one(root, '.trFeature .sunArt', sunshine, 215);
      one(root, '.trDisplay [aria-pressed=true] .trDayNumber', stamp, 170);
    }
    if (page === 'apps') {
      if (full || action === 'key') {
        one(root, '.apRibbon [aria-pressed=true] .sunArt', sunshine, 345);
        stagger(root, '.rcTile .sunArt', sunshine, 335, 25, 8);
        stagger(root, '.rcBand i', reveal, 295, 18, 10);
      } else if (action === 'date') {
        one(root, '.rcTile[aria-pressed=true] .sunArt', sunshine, 260);
        one(root, '.rcStack[aria-pressed=true] .rcBand i', reveal, 235);
      }
      stagger(root, '.apMeasure i', reveal, 300, 20, 10);
    }
    if (page === 'review') {
      if (full) {
        stagger(root, '.hitTiles .sunArt', sunshine, 400, 34, 4);
        stagger(root, '.rvMosaic .rvDay svg,.rvMosaic .rvStrip svg', reveal, 410, 60, 2);
      }
      const hit = root.querySelector('.sunIndex .reviewHit[aria-pressed=true]')?.dataset?.hit;
      if (hit != null) {
        one(root, '.sunIndex .reviewHit[aria-pressed=true] i', reveal, 170);
        one(root, '.hitStrip [data-hit="' + hit + '"]', { boxShadow: [
          'inset 0 0 0 8px #fff9', 'inset 0 0 0 0 #fff0',
        ] }, 320);
      }
    }
  }
  // 只取时间比例，保留原始时段和标题的生命周期。新选中点沿最短路径移动。
  function position(root) {
    const figure = root.querySelector('.rvFigure');
    if (!figure || !enabled()) return;
    const strip = figure.querySelector('.rvStrip');
    return {
      day: parseFloat(figure.style.getPropertyValue('--at')),
      hour: strip && parseFloat(strip.style.getPropertyValue('--at')),
      from: strip?.dataset.from,
      chapter: figure.querySelector('.rvLeaf strong')?.textContent,
    };
  }
  function seek(root, previous) {
    const next = position(root);
    if (!previous || !next) return;
    const delta = previous.day - next.day;
    if (Math.abs(delta) < 0.09) return;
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
    const full = ['load', 'view', 'estimates'].includes(reason);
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
      seek(parent, prior);
    }
    if (view === 'b') journal(parent, page, full, action);
    else if (view === 'c') orbit(parent, page, full, action);
    else if (view === 'd') sun(parent, page, full, action);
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
      b: ['.folioNumber', seal],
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
    else stagger(dialog, rows, rise, 285, 20, 10);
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
  return { update, cancelTransition, dismiss, settle, screen, position, navigate, expand, closed, matches, sorted, list, tideCursor, tideDetail, report };
})();
