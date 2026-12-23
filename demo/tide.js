'use strict';

// 横向保留真实活跃区间，高度和点选共用同一组分时读数。
const overview = (() => {
  let bins = [];
  let peak = 0, peakCount = 0, latest = 0, home = 0, current = -1;
  let lastContext = '', previewing = false;
  const screen = document.getElementById('screen');
  const label = (bin) => clock(bin.from) + ' – ' + clock(bin.to);
  function calculate() {
    const [l, r] = extent();
    return timeBins(events, l, r, step).map(({ s: from, e: to, rows, value }) => {
      // 游标对准本格最长的连续区间，避免落到该格内部的空闲处。
      const spans = sessions(rows, 0);
      const longest = spans.reduce((best, span) => !best || span.e - span.s > best.e - best.s ? span : best, null);
      const marker = longest ? ((longest.s + longest.e) / 2 - from) * 100 / step : 50;
      return { from, to, rows, spans, marker, value };
    });
  }

  function waves() {
    const round = n => +n.toFixed(5);
    const x = t => round((t - bins[0].from) * 100 / (step * bins.length));
    let outline = '', last = null;
    // 每个有记录的小段都经过本格的实际读数。相邻等值点保持平台，
    // 仅相接时连接；空闲即使发生在同一格中间，也要分别落到基线。
    function endRun() {
      if (!last) return;
      const edge = x(last.e);
      const dx = edge - last.x;
      outline += `C${round(last.x + dx * .55)} ${last.y} ${round(edge - dx * .4)} 100 ${edge} 100`;
      last = null;
    }
    for (const bin of bins) {
      const y = round(100 - bin.value * 100 / step);
      for (const span of bin.spans) {
        const start = x(span.s), mid = x((span.s + span.e) / 2);
        if (last && last.e !== span.s) endRun();
        if (last) {
          const edge = round((last.x + mid) / 2);
          outline += `C${edge} ${last.y} ${edge} ${y} ${mid} ${y}`;
        } else {
          const dx = mid - start;
          outline += `M${start} 100C${round(start + dx * .4)} 100 ${round(mid - dx * .55)} ${y} ${mid} ${y}`;
        }
        last = { x: mid, y, e: span.e };
      }
    }
    endRun();
    return `<svg class="tideWater" preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="tideLight" x2="0" y2="1">
          <stop stop-color="var(--bar, var(--c0))" stop-opacity=".7"/>
          <stop offset=".48" stop-color="var(--blue, var(--bar))" stop-opacity=".26"/>
          <stop offset="1" stop-color="var(--bar, var(--c0))" stop-opacity=".37"/>
        </linearGradient>
        <path id="tideSurface" d="${outline}" vector-effect="non-scaling-stroke"/>
        <clipPath id="tideBoundary"><use href="#tideSurface"/></clipPath>
        <pattern id="tideRipple" width="23" height="110" patternUnits="userSpaceOnUse">
          <path d="M0 39 Q6 56 11.5 39 T23 39V110H0Z" fill="var(--accent)" opacity=".078"/>
          <path d="M0 68 Q6 48 11.5 68 T23 68V110H0Z" fill="var(--bar)" opacity=".22"/>
          <g stroke="white" fill="none" opacity=".44">
            ${Array.from({length:11}, (_,i)=>`<path vector-effect="non-scaling-stroke" stroke-width=".75" d="M0 ${34+7*i}q4.5 12 11.5 0t11.5 0"/>`).join('')}
          </g>
        </pattern>
      </defs>
      <use data-layer="0" href="#tideSurface" fill="var(--c0)" opacity=".19"/>
      <use href="#tideSurface" fill="url(#tideLight)"/>
      <g clip-path="url(#tideBoundary)" pointer-events="none">
        <rect class="tideCurrent ambient" x="-23" width="123" height="100" fill="url(#tideRipple)"/>
      </g>
      <use href="#tideSurface" fill="none" stroke="var(--accent)" stroke-width="1.42"/>
    </svg>`;
  }

  function chart(hour) {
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
      aria-label="${label(bin)} · ${exactDuration(bin.value)}" style="--level:${(bin.value * 100) / step}%;--pin:${bin.marker}%">${i === current ? '<span class="tideMarker" aria-hidden="true"><i></i></span>' : ''}</button>`,
      )
      .join('');
    const position = (minute) => (minute - bins[0].from) * 100 / (step * bins.length);
    const start = Math.max(0, position(hour.s)), end = Math.min(100, position(hour.e));
    return `<div class="tideChart"><div class="tideInner">${yGrid}
      <span class="tidePeakBand" style="left:${start}%;width:${end - start}%" aria-hidden="true"></span>
      <span class="tidePeakLabel" style="left:clamp(3.4rem, ${(start+end)/2}%, 100% - 3.4rem)" aria-hidden="true">${clock(hour.s)} – ${clock(hour.e)}</span>
      ${waves()}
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
    const cells = items.filter(a => !a.more).map(app => {
      const title = esc(name(app.key));
      return `<button class="tideKey" data-app="${app.index}" aria-haspopup="dialog" title="${title} · ${exactDuration(app.m)} · ${app.pct}">
        <span class="tideKeyTitle">${icon(app.key)}<span>${title}</span></span>
        <strong>${duration(app.m)}</strong>
        <span class="tideMeter"><i style="width:${100 * app.m / items[0].m}%"></i></span>
      </button>`;
    });
    const more = items.find(a => a.more);
    return `<section class="tideLegend" aria-label="常用应用">
      <div class="tideLegendHead"><h2>常用应用</h2>
        ${more ? `<button class="tideOthers" data-others aria-haspopup="dialog">其余 ${more.count} 个 · ${duration(more.m)}</button>` : ''}
        <button class="link forward" data-more aria-haspopup="dialog">全部 ${apps.length} 个应用</button>
      </div>
      <div class="tideKeys" style="--count:${cells.length}">${cells.join('')}</div>
    </section>`;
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
    const items = aggregate();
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
          <div class="tideHeader">
            <div class="tideTotal">
              <span class="tideScope">${scopeLabel()}${comparison.cutoff ? ' · 同步至 ' + comparison.cutoff : ''}</span>
              <div class="tideMetric">
                <button class="big" data-total aria-haspopup="dialog" title="全部明细 · ${exactDuration(minutes)}">${duration(minutes, true)}</button>
                ${compare ? `<button class="tideChange" data-analysis aria-haspopup="dialog">${compare}</button>` : ''}
              </div>
            </div>
            ${overviewLeader()}
            ${overviewDeltas.peakButton(hour, '整点高峰')}
          </div>
          ${chart(hour)}
          <div class="tideSettings">${picker}<span>纵轴为每格实际用时，空闲时断开</span>${overviewReview()}</div>
        </div>
        <aside class="tideDetail" aria-label="分时用量">${detail(bins[current])}</aside>
      </section>${legend(items)}
    </div>`;
  };
})();
