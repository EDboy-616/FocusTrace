'use strict';

// 同一列的累计边界使用相同的缓动比例，保证各层不会穿插。点选按原始时间桶裁剪。
const overview = (() => {
  let bins = [];
  let peak = 0, peakCount = 0, latest = 0, home = 0, current = -1;
  let lastContext = '', previewing = false;
  const screen = document.getElementById('screen');
  const label = (bin) => clock(bin.from) + ' – ' + clock(bin.to);
  const center = (index) => ((index + 0.5) * 100) / bins.length;
  function calculate() {
    const [l, r] = extent();
    return timeBins(events, l, r, step).map(({ s: from, e: to, rows, value }) => {
      const levels = [0, 0, 0, 0, 0];
      for (const row of rows) levels[Math.min(row.app.index, 4)] += elapsedMs(row) / 60000;
      for (let i = 1; i < levels.length; i++) levels[i] += levels[i - 1];
      return { from, to, rows, levels, value };
    });
  }

  function waves(items) {
    const point = (n) => Number(n.toFixed(3));
    const layers = items.map((app, i) => {
      const y = bins.map((bin) => point(100 - (bin.levels[i] * 100) / step));
      const span = 100 / bins.length;
      let path = 'M0 ' + y[0] + 'H' + point(center(0));
      for (let j = 1; j < bins.length; j++) {
        const x = point(span * j);
        path += ' C' + x + ' ' + y[j - 1] + ' ' + x + ' ' + y[j] + ' ' + point(center(j)) + ' ' + y[j];
      }
      const surface = i === items.length - 1 ? ' id="tideSurface"' : '';
      return `<g fill="${color(i)}"><path data-layer="${i}"${surface} d="${path} H100 V100 H0Z"/></g>`;
    });
    // 直接复用最外层的累计边界，反光在空档和零用量处随水面一同消失。
    return `<svg class="tideWater" preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="tideLight" x2="0" y2="1">
          <stop stop-color="white" stop-opacity=".28"/>
          <stop offset=".35" stop-color="white" stop-opacity="0"/>
          <stop offset="1" stop-color="#0f296d" stop-opacity=".12"/>
        </linearGradient>
        <pattern id="tideGlints" width="19" height="37" patternUnits="userSpaceOnUse">
          <g stroke="white" stroke-linecap="round" stroke-width=".5">
            <path d="M1 2h2.5m.8 0h.5 M10 4h4 M3 9h3 M2 11h1 M13 14h2.5 M6 17h1.4
              M9 22h1m.8 0h2.2 M4 26h3 M15 32h3 M1 35h1.5" opacity=".2"/>
            <path d="M13 2h1 M16 8h2 M5 10.8h4 M1 19h3 M9 27h5 M4 32h1 M8 34h3" opacity=".12"/>
          </g>
        </pattern>
      </defs>
      ${layers.reverse().join('')}
      <use href="#tideSurface" fill="url(#tideLight)"/>
      <use href="#tideSurface" fill="url(#tideGlints)"/>
    </svg>`;
  }

  // 边栏底纹独立于时段详情，移动游标时保持静止。
  const currents = `<svg class="tideCurrents" viewBox="0 0 320 116" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 21 C115 140 217 -28 320 32 V116 H0Z" fill="var(--c1)" opacity=".09"/>
    <path d="M0 46 C90 -4 194 145 320 9 V116 H0Z" fill="var(--accent)" opacity=".055"/>
    <g fill="none" stroke="var(--accent)" stroke-width=".85" opacity=".22">
      ${Array.from({ length: 10 }, (_, i) =>
        `<path pathLength="1" d="M0 ${21 + 8 * i} C115 ${140 - 6 * i} 217 ${-28 + 14 * i} 320 ${32 + 4 * i}"/>`
      ).join('')}
    </g>
  </svg>`;

  function chart(items, hour) {
    const sections = step === 5 ? 5 : step === 60 ? 4 : 3;
    const yGrid = Array.from({ length: sections + 1 }, (_, i) => {
      const tick = (step * (sections - i)) / sections;
      return (
        '<div class="tideY" style="top:' +
        (100 * i) / sections +
        '%"><span>' +
        (tick ? tick + '分' : '0') +
        '</span></div>'
      );
    }).join('');
    const stride =
      [5, 10, 15, 30, 60, 120, 180, 240, 300].find(
        (interval) => interval >= step && interval % step === 0 && (bins.length * step) / interval <= 8,
      ) / step;
    const xLabels =
      bins
        .map((bin, i) =>
          i % stride || (i && bins.length - i < stride * 0.7)
            ? ''
            : '<span style="left:' + (i * 100) / bins.length + '%">' + clock(bin.from) + '</span>',
        )
        .join('') +
      '<span>' +
      clock(bins.at(-1).to) +
      '</span>';
    const buttons = bins
      .map(
        (
          bin,
          i,
        ) => `<button class="tideHit" data-tide="${i}" tabindex="${i === current ? 0 : -1}" aria-pressed="${i === current}"
      aria-label="${label(bin)} · ${exactDuration(bin.value)}" style="--level:${(bin.value * 100) / step}%">${i === current ? '<span class="tideMarker" aria-hidden="true"><i></i></span>' : ''}</button>`,
      )
      .join('');
    const position = (minute) => (minute - bins[0].from) * 100 / (step * bins.length);
    const start = Math.max(0, position(hour.s)), end = Math.min(100, position(hour.e));
    return `<div class="tideChart"><div class="tideInner">${yGrid}
      <span class="tidePeakBand" style="left:${start}%;width:${end - start}%" aria-hidden="true"></span>
      ${waves(items)}
      <div class="tideCursor" role="group" aria-label="用时起伏，用左右键切换时段">${buttons}</div>
      <div class="tideX">${xLabels}</div></div></div>`;
  }

  function detail(bin) {
    const list = rank(bin.rows);
    const live = liveMinute != null;
    const heading = current === home ? (live ? '当前时段' : '最新记录')
      : current === peak ? `最忙的 ${step} 分钟${peakCount > 1 ? ' · ' + peakCount + ' 段并列' : ''}`
      : current === latest ? '最新记录' : '所选时段';
    const until = dayCompare.confirmedEnd(data);
    const waiting = live && current === home && (until == null || until <= bin.from);
    const amount = bin.value ? exactDuration(bin.value) : waiting ? '等待同步' : '暂无记录';
    const recent = !bin.value && current === home
      ? `<button class="tideRecent" data-tide-latest>最后记录 <strong>${exactClock(events.at(-1).e)}</strong><span class="forward">查看时段</span></button>` : '';
    const rows = list
      .slice(0, 3)
      .map((a) => {
        const idx = apps.find((x) => x.key === a.key).index;
        return `<button data-tide-app="${idx}" class="tideApp" aria-haspopup="dialog" title="${esc(name(a.key))} · ${exactDuration(a.m)}">
        ${icon(a.key)}<span>${esc(name(a.key))}</span>
        ${list.length > 1 ? `<strong>${exactDuration(a.m)}</strong>` : '<span class="forward"></span>'}</button>`;
      })
      .join('');
    return `<div class="tideHeading"><strong>${label(bin)}</strong><span>${heading}</span></div>
      <div class="tideAmount">${amount}</div>
      <div class="tidePortion${comparison.minutes ? ' tideCompare' : ''}">${bin.value ? '占' + (fullDay() ? '全天' : '所选时段') + ' ' + percent(bin.value, minutes) : ''}
        ${overviewDeltas.period(bin.value, bin.from, bin.to, true)}</div>
      <div class="tideList">${rows || recent}</div>
      <div class="tideActions">${home !== current
        ? `<button class="link" data-tide-reset>${live ? '回到现在' : '回到最新'}</button>`
        : peak !== home ? `<button class="link" data-tide-peak title="按图表时段统计，并列时定位到最早一段">最忙的 ${step} 分钟</button>` : ''}
      ${bin.value ? '<button class="link forward" data-tide-open>时段明细</button>' : ''}</div>`;
  }

  function legend(items) {
    const cells = items
      .map((app) => {
        const title = app.more ? '其余 ' + app.count + ' 个应用' : name(app.key);
        const action = app.more ? 'data-others' : 'data-app="' + app.index + '"';
        return `<button class="tideKey" data-tint="${app.index}" ${action} aria-haspopup="dialog" style="--tone:${color(app.index)}"
        title="${esc(title)} · ${exactDuration(app.m)} · ${app.pct}"><span class="tideKeyTitle">${icon(app.key)}
        <span>${esc(title)}</span></span><span class="tideKeySum"><i></i><strong>${duration(app.m)}</strong><em>${app.pct}</em></span></button>`;
      })
      .join('');
    return `<section class="tideLegend" aria-label="其他应用用时">
      <div class="tideKeys" style="--count:${items.length}">${cells}</div>
      <button class="link forward" data-more aria-haspopup="dialog">全部 ${apps.length} 个应用</button></section>`;
  }

  function inspect(index, { focus = false, animate = true } = {}) {
    previewing = !animate;
    if (index === current && !focus) return;
    const target = screen.querySelector('[data-tide="' + index + '"]');
    if (!target) return;
    if (index !== current) {
      const prev = screen.querySelector('[data-tide][aria-pressed=true]');
      prev.tabIndex = -1;
      prev.setAttribute('aria-pressed', 'false');
      target.tabIndex = 0;
      target.setAttribute('aria-pressed', 'true');
      const marker = prev.querySelector('.tideMarker');
      target.append(marker);
      dayMotion.tideCursor(marker, prev, current - index, animate);
      current = index;
      const panel = screen.querySelector('.tideDetail');
      panel.innerHTML = detail(bins[index]);
      if (animate) dayMotion.tideDetail(panel);
    }
    if (focus) target.focus({ preventScroll: true });
  }
  function resetCursor() {
    if (
      current === home ||
      screen.hidden ||
      !screen.querySelector('.tidePanel') ||
      document.querySelector('dialog[open]')
    )
      return;
    // 只在原焦点属于游标或将被替换的详情时跟随复位，避免抢走筛选栏的焦点。
    const focus = !!screen.querySelector('.tideCursor:focus-within, .tideDetail:focus-within');
    inspect(home, { focus });
  }
  // 原生对话框关闭后，静止的鼠标也会触发下层的 pointerover。仅实际移动才预览时段。
  screen.addEventListener('pointermove', (e) => {
    const button = e.target.closest('[data-tide]');
    if (!button || e.buttons || e.pointerType === 'touch' || screen.querySelector('.tideDetail:focus-within'))
      return;
    inspect(+button.dataset.tide, { animate: false });
  });
  screen.addEventListener('pointerout', (e) => {
    if (!previewing || !e.relatedTarget) return;
    const panel = e.target.closest('.tidePanel');
    if (panel && !panel.contains(e.relatedTarget)) resetCursor();
  });
  document.addEventListener('click', (e) => {
    if (
      e.defaultPrevented ||
      e.target.closest(
        'button, a, input, label, select, textarea, summary, dialog, .toolMenu, [contenteditable]',
      )
    )
      return;
    resetCursor();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
    if (!e.target.closest('input, select, textarea, dialog, .toolMenu, [contenteditable]')) resetCursor();
  });
  // 遮罩点击由 interaction.js 判断拖动并关闭，Escape 由原生 dialog 处理。
  const details = document.getElementById('details');
  // 原生 close 可能要等到下一帧，触屏收起弹窗时先在本轮绘制前归位。
  details.addEventListener('beforetoggle', (e) => {
    if (e.newState === 'closed') queueMicrotask(resetCursor);
  });
  details.addEventListener('close', resetCursor);
  screen.addEventListener('keydown', (e) => {
    if (!e.target.matches('[data-tide]')) return;
    const i = +e.target.dataset.tide;
    const destination = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: bins.length - 1 }[e.key];
    if (destination === undefined) return;
    e.preventDefault();
    inspect(destination, { focus: true });
  });
  screen.addEventListener('click', (e) => {
    const button = e.target.closest('.tidePanel button');
    if (!button) return;
    const d = button.dataset;
    if ('tideReset' in d) return inspect(home, { focus: true });
    if ('tidePeak' in d) return inspect(peak, { focus: true });
    if ('tideLatest' in d) return inspect(latest, { focus: true });
    if ('tide' in d) {
      if (e.detail && !bins[+d.tide].value) return resetCursor();
      inspect(+d.tide);
    }
    const bin = bins[current];
    if ('tideApp' in d) {
      const app = apps[d.tideApp];
      return openDetails(
        bin.rows.filter((e) => e.key === app.key),
        name(app.key) + ' · ' + label(bin),
      );
    }
    if (('tideOpen' in d || 'tide' in d) && bin.value) openDetails(bin.rows, label(bin));
  });

  return function overview() {
    const [lead, ...others] = aggregate();
    const hour = overviewDeltas.peakHour();
    const compare = compareLabel(true);
    // 只保留正在用键盘查看的时段，鼠标滑过的旧列不应阻止新记录跟进。
    const pinned = !previewing && current !== home && screen.querySelector('.tideCursor:focus-within, .tideDetail:focus-within');
    previewing = false;
    bins = calculate();
    peak = bins.reduce((top, b, i) => (b.value > bins[top].value ? i : top), 0);
    peakCount = bins.filter(bin => bin.value === bins[peak].value).length;
    latest = bins.findLastIndex((bin) => bin.value > 0);
    const now = liveMinute == null ? -1 : bins.findIndex(({ from, to }) => from <= liveMinute && liveMinute < to);
    home = now < 0 ? latest : now;
    const context = [currentDate, zone, sample, lo, hi, step, bins[0].from].join('/');
    if (!pinned || lastContext !== context || !bins[current]) current = home;
    lastContext = context;
    const picker = options(
      'step',
      '每个时段长度',
      [
        [5, '每 5 分钟'],
        [15, '每 15 分钟'],
        [30, '每 30 分钟'],
        [60, '每小时'],
      ],
      step,
    );
    return `<div class="tide">
      <section class="tidePanel">
        <div class="tideMain">
          <div class="tideHeader"><div><span class="tideScope">${scopeLabel()}${comparison.cutoff ? ' · 同步至 ' + comparison.cutoff : ''}</span>
            <div class="tideMetric"><button class="big" data-total aria-haspopup="dialog" title="全部明细 · ${exactDuration(minutes)}">${duration(minutes, true)}</button>
            ${compare ? '<span>' + compare + '</span>' : ''}</div>
          </div>${picker}</div>
          <div class="tideHighlights">
            <button class="tideLeader" data-app="0" title="最常用 · ${esc(name(lead.key))} · ${exactDuration(lead.m)}" aria-haspopup="dialog">
              ${icon(lead.key)}<strong>${esc(name(lead.key))}</strong><span>${duration(lead.m)}</span><em>${lead.pct}</em>
            </button>
            ${overviewDeltas.peakButton(hour, '整点高峰')}
          </div>
          ${chart([lead, ...others], hour)}
        </div>
        <aside class="tideDetail" aria-label="分时用量">${detail(bins[current])}</aside>
        ${currents}
      </section>${others.length ? legend(others) : ''}
    </div>`;
  };
})();
