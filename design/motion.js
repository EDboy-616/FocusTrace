'use strict';

// 切换不保留旧 DOM 副本或标题，动画可随时被下一次操作打断。
const dayMotion = (() => {
  const enabled = () => document.documentElement.dataset.motion !== 'reduce' && !!Element.prototype.animate;
  const easing = 'cubic-bezier(.2,.78,.2,1)';
  const rise = { opacity: [0.12, 1], translate: ['0 10px', '0 0'] };
  const fade = { opacity: [0.42, 1] };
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
  function update(reason, draw) {
    const root = document.documentElement;
    if (transition) {
      transition.skipTransition();
      transition = null;
      delete root.dataset.timeChange;
    }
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
  }

  // 时段只改变图表内部，不移动工具栏、数字、搜索框及交互热区。
  function timeContent(parent, view) {
    if (!transition)
      stagger(parent, ':scope > :not(#reviewBar, .refreshWarning)', { opacity: [0.36, 1] }, 360, 35);
    if (view === 'a') {
      stagger(parent, '.tideWater,.rcWater > svg,.rcSeaPlot > svg,.rvWave > svg',
        [{ transformOrigin: '50% 100%', scale: '1 .65' }, { transformOrigin: '50% 100%', scale: '1 1' }],
        430, 18, 7);
    } else if (view === 'b') {
      stagger(parent, '.bookEntry,.trLine,.apRecord,.reviewHit', { opacity: [0.22, 1] }, 330, 24, 9);
    } else if (view === 'c') {
      stagger(parent, '.orbitInner,.orbitOuter,.rcFace .rcDial > g,.rvClock > g:first-of-type',
        sweep.slice(6), 440, 24, 3);
      stagger(parent, '.rcHours i,.rcSatellites .rcValue', fade, 320, 12, 16);
    } else {
      stagger(parent, '.sunArt,.trSegments,.apMeasure i,.rvDay svg,.rvStrip svg', reveal, 390, 16, 10);
      one(parent, '.rail,.apRibbon', fade, 430);
      one(parent, '.sunPhases [aria-pressed=true] svg', lift, 295);
    }
  }

  // 标记跟随实际按钮位置，快速反向切换时从正在运动的位置接续。
  function navigate(nav, page) {
    const mark = nav.querySelector('.pageMark');
    const target = nav.querySelector('[data-page="' + page + '"]');
    if (target === mark.parentElement) return;
    const from = mark.getBoundingClientRect().left;
    mark.parentElement.removeAttribute('aria-current');
    target.setAttribute('aria-current', 'page');
    target.append(mark);
    for (const a of mark.getAnimations()) a.cancel();
    if (!enabled()) return;
    const dx = from - mark.getBoundingClientRect().left;
    play(
      mark,
      [
        { translate: dx + 'px 0', scale: '1 1' },
        { offset: 0.52, translate: dx * 0.28 + 'px 0', scale: '1.45 1' },
        { translate: '0px 0', scale: '1 1' },
      ],
      350,
      0,
      'cubic-bezier(.24,.58,.2,1)',
    );
  }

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
    if (full || action === 'step' || action === 'key' || (page === 'apps' && action === 'date')) {
      stagger(
        root,
        '.tideWater,.rcSeaPlot > svg,.rcWater > svg,.rvWave > svg',
        swell,
        full ? 490 : 325,
        32,
        9,
      );
      one(root, '.tideMarker i', { bottom: ['0%', 'var(--level)'] }, full ? 490 : 325);
      stagger(root, '.tideX span,.tideY span,.rcPoints i', fade, 315, 11, 32, 95);
    } else if (action === 'date') {
      one(root, '.rcDayWave .rcWater svg', swell, 340);
      // 周/月视图换一天：水波轻涌一次，读数原位淡入，不重播整页。
      if (page === 'apps') {
        stagger(root, '.rcWaves:not(.rcDayWave) .rcWater svg', swell, 330, 40, 7);
        stagger(root, '.rcWave[aria-pressed=true] .rcValue,.apDateTitle h3', fade, 240, 20, 3);
      }
    }
    if (full || action === 'step') {
      stagger(root, '.tideKey,.ap-a .apProgram .icon,.waveMeter i', reveal, 365, 22, 12, 65);
      stagger(root, '.tideScope,.tideAmount,.trHigh,.apCoast,.waveDetail .reviewSelection', fade, 285, 28);
      if (page === 'overview') {
        // 水面反光沿真实波形扫过，游标落到所选时段后扩散一圈。
        one(root, '.tideWater use:last-child', {
          opacity: [0, 1, 1], clipPath: ['inset(0 100% 0 0)', 'inset(0 0% 0 0)'],
        }, 480, 125);
        one(root, '.tideMarker i', ripple, 315, full ? 360 : 235);
        if (full) stagger(root, '.tideCurrents g path', drawStroke, 490, 18, 10, 70);
      }
    }
    if (page === 'trends') {
      if (action === 'date') {
        one(root, '.rcPoints [aria-pressed=true] i', ripple, 340);
        one(root, '.rcWave[aria-pressed=true] .rcWater svg', { opacity: [.55, 1] }, 260);
      }
      stagger(root, '.trReading h2,.trReading strong,.trReading .trTideApps button', fade, 225, 15, 9);
      stagger(root, '.trMeter i', reveal, 390, 20, 9);
    }
    if (page === 'apps') {
      stagger(root, '.apPhases section', fade, 235, 46);
      if (action === 'key') one(root, '.apProgram[aria-pressed=true] .icon', ripple, 270);
      if (action === 'date') one(root, '.apDates [aria-pressed=true] b', fade, 240);
      if (full) stagger(root, '.apDates button', fade, 260, 14);
    }
    if (page === 'review') {
      if (full) one(root, '.rvStrip svg', reveal, 410);
      else one(root, '.reviewHit[aria-pressed=true] .waveMeter i', reveal, 235);
    }
  }

  // 手札把动效留给版花、章印和摘录。书脊和所有可点的行保持原位。
  const seal = [
    { opacity: 0, scale: '1.19', rotate: '-5deg' },
    { offset: .58, opacity: 1, scale: '.955', rotate: '1deg' },
    { opacity: 1, scale: '1', rotate: '0deg' },
  ];
  const ink = { strokeDasharray: ['240 240', '240 240'], strokeDashoffset: ['240', '0'] };
  function journal(root, page, full, action, prior) {
    if (page === 'overview') {
      if (full) {
        one(root, '.bookDate', seal, 300, 45, 'ease-out');
        one(root, '.bookFleuron', { clipPath: ['inset(0 50%)', 'inset(0 0%)'] }, 360, 110);
        stagger(root, '.bookMark path,.bookMark circle', ink, 465, 34, 7, 65);
      }
      stagger(root, '.bookWhen,.bookAmount', fade, 225, 14, 20);
      stagger(root, '.bookApps', reveal, full ? 365 : 240, 31, 10, full ? 95 : 0);
      if (action === 'gap') stagger(root, '.bookPause', fade, 230, 18, 8);
    }
    if (page === 'trends') {
      if (full) stagger(root, '.trLine > i', reveal, 350, 25, 12, 55);
      else one(root, '.trLine[aria-pressed=true] > i', reveal, 235);
      one(root, '.trLine[aria-pressed=true] .trFolio', seal, 245, full ? 115 : 0, 'ease-out');
      stagger(root, '.trOpened section', fade, 260, 45);
    }
    if (page === 'apps') {
      if (full) stagger(root, '.apProgram small', fade, 265, 18, 12);
      if (full || action === 'date') one(root, '.apStamp', seal, 305, 35, 'ease-out');
      if (action === 'key') one(root, '.apProgram[aria-pressed=true] small', seal, 195);
      stagger(root, '.apRecord .apContext', reveal, 285, 22, 10);
      stagger(root, '.apRecord time', fade, 220, 17, 10);
    }
    if (page === 'review') {
      const chapter = root.querySelector('.rvLeaf strong')?.textContent;
      if (full || action === 'date' || chapter !== prior?.chapter) {
        one(root, '.rvJournal', [
          { transformOrigin: 'left center', transform: 'perspective(900px) rotateY(-12deg)', opacity: .35 },
          { transformOrigin: 'left center', transform: 'perspective(900px) rotateY(0deg)', opacity: 1 },
        ], 315);
        one(root, '.rvLeaf i', [
          { transformOrigin: 'center top', scale: '1 .05' },
          { transformOrigin: 'center top', scale: '1 1' },
        ], 340, 55, 'cubic-bezier(.2,.84,.26,1.2)');
      } else one(root, '.rvMemo time', reveal, 195);
      if (full) stagger(root, '.folioReview .reviewText', fade, 235, 22, 10);
      one(root, '.reviewHit[aria-pressed=true] .folioNumber', seal, 245, full ? 115 : 0, 'ease-out');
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
    if (full) {
      stagger(root, '.orbitOuter,.orbitInner,.rcFace .rcDial > g,.rvClock > g:first-of-type', sweep, 575, 60, 2);
      stagger(root, '.orbitChoice .icon,.ap-c .apProgram .icon,.orbitReview .reviewHit i', pop, 265, 18, 10);
    }
    if (page === 'overview') {
      if (full || action === 'track') {
        // 换应用时全天轨道仍留在原位，内圈和该应用的星座重新连线。
        if (!full) one(root, '.orbitInner', sweep, 390);
        one(root, '.orbitConstellation', drawStroke, full ? 450 : 310, 45);
        stagger(root, '.orbitSky > circle', fade, 245, 38, 9, 60);
        one(root, '.orbitSky > g > path', glint, 330, full ? 205 : 115, 'ease-in-out');
        stagger(root, '.orbitShare,.orbitStats h2,.orbitTime,.orbitFacts > div', fade, 225, 18);
      }
      if (full || ['track', 'zoom', 'move'].includes(action)) {
        one(root, '.orbitWindow', drawStroke, 315);
        one(root, '.orbitStrip > svg', reveal, full ? 405 : 265);
        one(root, '.orbitSnippet', fade, 195);
      }
    }
    if (page === 'trends' || page === 'apps') {
      if (!full && (action === 'key' || action === 'date'))
        one(root, '.rcFace .rcDial > g > path:last-child', sweep, 350);
      if (full || action === 'key') {
        stagger(root, '.trHourStrip .rcHours i', lift, 320, 12, 24);
        stagger(root, '.rcSatellites .rcValue', lift, 240, 28, 7, 65);
        one(root, '.rcFreq .rcHours', fade, 235);
      }
      if (action === 'hour') {
        one(root, '.rcSelectedHour', drawStroke, 265);
        one(root, '.rcHours button[aria-pressed=true]', {
          boxShadow: ['inset 0 0 0 3px var(--accent)', 'inset 0 0 0 0 transparent'],
        }, 310);
        one(root, '.rcHours button[aria-pressed=true] i', lift, 230);
        one(root, '.rcNoHits,.rcFace .rcValue[aria-live]', fade, 205);
      }
      if (action === 'date') {
        one(root, '.rcSatellites [aria-pressed=true],.rcDateStrip [aria-pressed=true]', ripple, 265);
      }
      if (action === 'key') one(root, '.apProgram[aria-pressed=true] .icon,.trSightings [aria-pressed=true] .icon', pop, 220);
      stagger(root, '.rcHit', fade, 210, 12, 10);
      if (action !== 'hour') stagger(root, '.apSky .apRecord time', fade, 215, 14, 9);
    }
    if (page === 'review') {
      if (full) one(root, '.orbitReview .rvStrip svg', reveal, 420);
      one(root, '.rvNeedle circle', glint, 265, full ? 315 : 185, 'ease-in-out');
      one(root, '.orbitReview .reviewHit[aria-pressed=true] i', ripple, 295, 90);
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
      const delay = i * 39;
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
      ], 465, delay, 'linear');
      play(labels[i], { opacity: [0, 1] }, 145, delay + 255);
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
      one(root, '.rail', fade, 310);
      stagger(root, '.sunPhases svg', lift, 315, 45, 3, 110);
      stagger(root, '.sunSpan,.sunAll,.sunChanges', fade, 290, 24);
    }
    if (page === 'trends') {
      if (full) {
        stagger(root, '.trColumns .trSegments', fillColumn, 390, 38, 7);
        stagger(root, '.trCalendar .trSegments', reveal, 330, 11, 31);
        stagger(root, '.trLegend button', fade, 285, 18, 10);
      } else if (action === 'key') {
        one(root, '.trLegend button[aria-pressed=true] > i', pop, 190);
        stagger(root, '.trSegments', { opacity: [0.58, 1] }, 215, 6, 31);
      }
      one(root, '.trFeature strong', fade, 235);
      one(root, '.trFeature .sunArt', sunshine, 320);
      one(root, '.trDisplay [aria-pressed=true] .trDayNumber', stamp, 220);
    }
    if (page === 'apps') {
      if (full || action === 'key') {
        one(root, '.apRibbon [aria-pressed=true] .sunArt', sunshine, 345);
        stagger(root, '.rcTile .sunArt', sunshine, 335, 25, 8);
        stagger(root, '.rcBand i', reveal, 295, 18, 10);
        one(root, '.apRatio strong', fade, 210);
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
        stagger(root, '.hitStrip', fade, 330, 15, 20);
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
    if (timeChange(reason)) {
      timeContent(parent, view);
      const range = document.getElementById('range');
      if (!range.hidden) one(range, '#rangeLabel', fade, 330);
      const trigger = document.getElementById('partTrigger');
      if (trigger?.offsetWidth) play(trigger, fade, 290);
      return;
    }
    if (full && !entering) {
      // 同页切周期或日期时，不重演翻页、计数和整张图的入场。
      one(parent, ':scope > :not(#reviewBar, .refreshWarning)', { opacity: [0.72, 1] }, 175);
      return;
    }
    if (full) {
      // 不移动承接点击的容器，避免动画期间命中相邻时刻。
      one(parent, '.empty', rise, 250);
      const heading = {
        a: '.tideMetric,.trStage header,.apIndex',
        b: '.bookMast,.trBook header,.apMast',
        c: '.orbitTop,.trStars header,.apMast',
        d: '.sunSummary,.trSun header,.apSearch',
      }[view];
      one(parent, heading + ',.reviewHeading', fade, 295);
      // 真实读数原位显现，全程不替换字形。
      stagger(parent, '.big b > span, .orbitTime b > span', { opacity: [0.16, 1] }, 295, 48);
    }
    if (page === 'review') {
      if (!full && action === 'step') return;
      if (!full) seek(parent, prior);
      stagger(parent, '.neighbor', fade, full ? 300 : 185, 20, 3);
      if (!full) one(parent, '.reviewSelection', { opacity: [0.52, 1] }, 185);
    }
    if (view === 'b') journal(parent, page, full, action, prior);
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
  return { update, dismiss, settle, screen, position, navigate, expand, closed, matches, sorted, list, tideCursor, tideDetail, report };
})();
