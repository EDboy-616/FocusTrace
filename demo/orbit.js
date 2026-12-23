'use strict';

// 只公开 day.js 的视图入口。搜索和缩放作用于这个视图，明细始终走共用的隐私开关。
var tracks = (() => {
  function range(s, e) {
    // 一小时轨道每格为 2 分 30 秒，更小的自定义区间可能只有 15 秒。
    const time = Number.isInteger(s) && Number.isInteger(e) ? clock : exactClock;
    return time(s) + ' – ' + time(e);
  }
  const arrow = '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="m7 4 6 6-6 6"/></svg>';

  function matches(app, term) {
    return (name(app.key) + ' ' + app.key + '.exe').toLowerCase().includes(term.trim().toLowerCase());
  }
  function browser(app, term) {
    const lead = apps[0];
    const options = apps
      .map(
        (a) => `
      <button class="orbitChoice" id="orbitApp${a.index}" data-track="${a.index}"
        aria-pressed="${app === a}" ${matches(a, term) ? '' : 'hidden'}
        title="${esc(name(a.key))} · ${exactDuration(a.m)} · ${a.pct}">
        ${icon(a.key)}<span class="orbitName">${esc(name(a.key))}</span>
        <span class="orbitAmount">${duration(a.m)}</span>
        <span class="orbitMeter" aria-hidden="true"><i style="width:${a.m/lead.m*100}%"></i></span>
      </button>`,
      )
      .join('');
    return `<aside class="orbitBrowser" aria-label="按用时选择应用">
      <div class="orbitTop">
        <div class="orbitHeadline"><h2>应用排行 <span id="orbitCount">${term.trim() ? apps.filter((a) => matches(a, term)).length : apps.length}</span></h2>
        <button class="link forward" data-more aria-haspopup="dialog">全部应用</button></div>
        <label class="orbitField">
          <svg aria-hidden="true" viewBox="0 0 20 20"><circle cx="8" cy="8" r="5.7"/><path d="m12.4 12.4 4.7 4.7"/></svg>
          <input id="orbitSearch" type="search" placeholder="搜索应用，回车查看首项" aria-label="搜索应用" autocomplete="off" value="${esc(term)}">
        </label>
      </div>
      <div class="orbitPane"><div class="orbitList">${options}
        <span class="orbitNoMatch" role="status">没有匹配的应用</span>
      </div></div>
      <div class="orbitSummary">
        <button class="orbitLeader" data-track="0" title="定位最常用应用 · ${esc(name(lead.key))}">
          最常用 <strong class="orbitName">${esc(name(lead.key))}</strong><span>${duration(lead.m)}</span>
        </button>
        ${overviewDeltas.peakButton(undefined, '整点高峰')}
      </div>
    </aside>`;
  }

  // 角度按真实经过时间映射。整圈可以是 23、24、25 小时或其他长度，钟面标签再换回当地时间。
  function polar(time, radius) {
    const angle = (time * 2 * Math.PI) / timeline.dayMinutes;
    return (200 + radius * Math.sin(angle)).toFixed(4) + ' ' + (200 - radius * Math.cos(angle)).toFixed(4);
  }
  function arc(s, e, r) {
    if (e - s >= timeline.dayMinutes) return arc(s, (s + e) / 2, r) + arc((s + e) / 2, e, r);
    return `M${polar(s, r)} A${r} ${r} 0 ${+(e - s > timeline.dayMinutes / 2)} 1 ${polar(e, r)}`;
  }

  // 盘心上方的星座按应用标识固定，切换日期和缩放时承接运动。星点和连线与用时无关。
  const constellations = [
    { stars: [[-49, 6], [-29, -5], [-9, 9], [5, -11], [24, 4], [43, -2]] },
    { stars: [[-45, 9], [-34, -4], [-16, -9], [3, 2], [18, -8], [43, 0], [30, 11]], chord: [6, 3] },
    { stars: [[-46, 1], [-23, 9], [-14, -5], [6, -10], [19, 7], [44, -1]], chord: [1, 4] },
    { stars: [[-47, 6], [-31, -3], [-14, 1], [1, -10], [19, -6], [38, 8], [46, 3]], chord: [2, 4] },
    { stars: [[-45, 5], [-18, -7], [-6, 11], [7, -2], [24, 7], [42, 1]] },
    { stars: [[-44, 7], [-34, -3], [-10, -4], [8, 7], [10, -10], [30, -1], [48, 5]], chord: [2, 4] },
    { stars: [[-49, 2], [-28, 10], [-12, -7], [5, 3], [23, -9], [41, 4]] },
  ];
  // 只留当前星图的两个姿态。主星作为锚点，其余星点随连线的端点一起缓慢漂移。
  // 每次到达一端时只更新另一端，连续的两段共用同一个落点。
  const orbitStart = Math.round(Math.random() * 48000);
  let skyState;
  function pose({ stars, chord }, moving) {
    const points = stars.map(([x,y], i) => {
      if (!moving || i === 3) return [x,y];
      return [(x + Math.random()*7 - 3.5).toFixed(2), (y + Math.random()*12 - 6).toFixed(2)];
    });
    const link = chord ? `M${points[chord[0]]}L${points[chord[1]]}` : '';
    return 'M' + points.join('L') + link;
  }
  // 小行星始终与主行星保持距离，仅小幅改变相位；每隔几秒换一次目标，不跑逐帧脚本。
  const bearing = () => (151 + Math.random() * 20).toFixed(2) + 'deg';
  const bearings = [bearing(), bearing()];
  document.addEventListener('animationiteration', ({ animationName, target }) => {
    const shape = animationName === 'hi-orbit-shape';
    if ((!shape && animationName !== 'hi-orbit-companion') || !target.isConnected) return;
    const animation = target.getAnimations().find(a => a.animationName === animationName);
    const iteration = animation?.effect.getComputedTiming().currentIteration;
    if (iteration == null) return;
    // 根据实际轮次更新远端。同步重绘或恢复动效后不假设一定从第 0 轮开始。
    const next = (iteration + 1) % 2;
    if (shape) {
      skyState.poses[next] = pose(skyState.shape, true);
      target.style.setProperty('--sky-' + next, `path('${skyState.poses[next]}')`);
    } else {
      bearings[next] = bearing();
      target.style.setProperty('--bearing-' + next, bearings[next]);
    }
  });

  function sky(key) {
    let seed = 0;
    for (const letter of key) seed = (seed * 31 + letter.codePointAt(0)) >>> 0;
    const shape = constellations[seed % constellations.length];
    if (skyState?.shape !== shape)
      skyState = { shape, poses:[pose(shape, true), pose(shape, true)] };
    const [x,y] = shape.stars[3];
    const [a,b] = skyState.poses;
    return `<g class="orbitSky" aria-hidden="true" transform="translate(200 148) scale(${seed & 64 ? -1 : 1} 1)">
      <defs>
        <marker id="orbitStar" markerUnits="userSpaceOnUse" markerWidth="6" markerHeight="6" refX="3" refY="3">
          <circle cx="3" cy="3" r="2.1" fill="var(--accent)"/>
        </marker>
      </defs>
      <path class="orbitConstellation ambient" pathLength="1" d="${pose(shape, false)}"
        style="--sky-0:path('${a}');--sky-1:path('${b}')"/>
      <g transform="translate(${x} ${y})">
        <circle class="orbitHalo ambient" r="9" opacity=".12"/>
        <path class="orbitGleam ambient" d="M0-8Q1-1 6 0Q1 1 0 8Q-1 1-6 0Q-1-1 0-8Z"/>
      </g>
      <path d="M-64 12h6m-3-3v6M56 12h5m-2.5-2.5v5" stroke="currentColor" opacity=".6"/>
      <circle cx="-24" cy="16" r="1" opacity=".6"/><circle cx="36" cy="-8" r="1.1" opacity=".55"/>
    </g>`;
  }

  // 装饰星体在真实起点标记（半径 105）以内运行，不占用点选钟点的热区。
  function satellites() {
    return `<g class="orbitSatellites" aria-hidden="true" transform="translate(200 200)">
      <defs>
        <linearGradient id="orbitTail"><stop stop-color="var(--accent)" stop-opacity="0"/>
          <stop offset="1" stop-color="var(--accent)" stop-opacity=".56"/></linearGradient>
      </defs>
      <g class="orbitFlight ambient" style="--launch:-${orbitStart}ms">
        <path d="M-55 -72.5A91 91 0 0 1 0 -91" stroke="url(#orbitTail)" stroke-width="1.25"/>
        <g transform="translate(0 -91) rotate(-28)">
          <circle r="5.2" fill="var(--accent)"/>
          <path d="M-5 -1.7C-12 -1.6 -12 2.5 0 2.5S12 -1.6 5 -1.7" stroke="var(--accent)" stroke-width="1.1"/>
          <path d="M-4.8 2Q0 3 4.8 2" stroke="var(--canvas)" stroke-width="1.2"/>
        </g>
        <g class="orbitCompanion ambient" style="--bearing-0:${bearings[0]};--bearing-1:${bearings[1]}">
          <circle cy="-90" r="3.4" fill="var(--orbitContext)"/>
          <circle cx="-8" cy="-89.6" r="1.3" fill="var(--orbitContext)" opacity=".66"/>
        </g>
      </g>
    </g>`;
  }

  function dial(rows, hours, l, r) {
    const length = timeline.dayMinutes;
    const stroke = (list, radius) => list.map((row) => arc(row.s, row.e, radius)).join('');
    // 很短的记录可能不足一个像素。只在弧线内侧标出每组记录的起点，保留原本的弧长。
    const markers = sessions(rows, 25)
      .map(({ s }) => {
        const [x, y] = polar(s, 105).split(' ');
        return `<circle cx="${x}" cy="${y}" r="4" class="orbitMarker" data-orbit-hour="${s}"><title>开始使用 · ${exactClock(s)}</title></circle>`;
      })
      .join('');
    const labels = [],
      points = [],
      ticks = [];
    for (let m = 0; m < length; m += 15) ticks.push(`M${polar(m, 164)} L${polar(m, 168)}`);
    // 半小时夏令时转换后，当地的整点可能落在经过时间的半点。回拨时单独标注两个整点。
    for (let hour = 0; hour < 24; hour++) {
      for (const [m] of timeline.period([hour * 60, hour * 60 + 1 / 60])) {
        const label = timeline.label(m, 'hour');
        if (hour % 6 === 0) {
          points.push(`<g transform="rotate(${(m * 360) / length} 200 200)">
            <path d="M200 26l3.5 7-3.5 7Z"/><path d="M200 26l-3.5 7 3.5 7Z" opacity=".45"/></g>`);
        } else ticks.push(`M${polar(m, 164)} L${polar(m, 173)}`);
        if (!zoom && hour % 3) continue;
        const [x, y] = polar(m, 187).split(' ');
        labels.push(`<text x="${x}" y="${y}" class="${hour % 6 === 0 ? 'orbitMajor' : ''}">${esc(!zoom && /^\d+:00$/.test(label) ? label.slice(0,2) : label)}</text>`);
      }
    }
    const targets = hours
      .map(
        ({ s, e, value }) => `<path class="orbitHour" stroke-width="50" d="${arc(s, e, 135)}"
      data-orbit-hour="${s}"><title>${range(s, e)} · ${esc(name(selected))} ${exactDuration(value)}</title></path>`,
      )
      .join('');
    return `<div class="orbitPlanet">
      <div class="orbitFace">
        <svg viewBox="0 0 400 400" class="orbitClock" role="img" aria-label="全天时间分布，外圈为全天记录，内圈为所选应用">
          <g class="orbitNumbers">${labels.join('')}</g>
          <path d="${ticks.join('')}" stroke="var(--muted)" opacity=".62"/>
          <g class="orbitCompass" aria-hidden="true">${points.join('')}</g>
          <g class="orbitOuter"><circle cx="200" cy="200" r="149"/><path d="${stroke(all, 149)}"/></g>
          <g class="orbitInner"><circle cx="200" cy="200" r="124"/><path d="${stroke(rows, 124)}"/></g>
          ${zoom ? `<path class="orbitWindow" pathLength="1" d="${arc(l, r, 105)}" stroke="var(--accent)" stroke-width="3"/>` : ''}
          ${markers}
          ${liveMinute == null ? '' : `<g class="orbitNow" pointer-events="none" transform="rotate(${liveMinute * 360 / length} 200 200)">
            <path d="M200 38v17" stroke="var(--ink)" stroke-width="2" />
            <circle cx="200" cy="40" r="4.5" fill="var(--ink)" stroke="var(--bg)" stroke-width="2"/></g>`}
          ${targets}
        </svg>
        <svg viewBox="0 0 400 400" class="orbitArt" aria-hidden="true">
          ${satellites()}
          ${sky(selected)}
        </svg>
        <button class="orbitTotal big" data-total aria-haspopup="dialog" title="全部应用 · ${exactDuration(minutes)}">
          <strong>${duration(minutes, true)}</strong>
          <span>${scopeLabel()}</span>
        </button>
      </div>
      <div class="orbitLegend"><span>外圈 · 全天</span><span title="${esc(name(selected))}">内圈 · ${esc(name(selected))}</span></div>
    </div>`;
  }

  function stats(app, rows) {
    const measured = rows.filter((row) => !row.estimated);
    const longest = (measured.length ? measured : rows).reduce((a, b) => (elapsedMs(a) >= elapsedMs(b) ? a : b));
    const peak = overviewDeltas.peakHour(rows);
    // 大清单仍可进入全部明细。此处只建前 48 个跳转，滚动时保留首屏布局。
    const intervals = rows.slice(0, 48).map(row => {
      const time = row.e - row.s < 1 ? exactClock : clock;
      const segment = time(row.s) + ' – ' + time(row.e);
      return `<button data-orbit-original="${events.indexOf(row)}" aria-haspopup="dialog" title="${segment} · ${exactDuration(row.e-row.s)}">
        <span>${segment}</span><b>${row.estimated ? '估算 ' : ''}${duration(row.e-row.s)}</b>
      </button>`;
    }).join('');
    return `<div class="orbitStats" aria-live="polite">
      <div class="orbitTitle">
        <h2>${icon(app.key)}<span class="orbitName" title="${esc(name(app.key))}"><small>当前选中</small>${esc(name(app.key))}</span></h2>
        <strong>${app.pct}</strong>
      </div>
      <button class="orbitTime" data-app="${app.index}" title="查看应用明细 · ${exactDuration(app.m)}" aria-haspopup="dialog">
        <span>${duration(app.m, true)}</span>
      </button>
      ${overviewDeltas.application(app)}
      <div class="orbitPeriod"><span>使用时段</span><span>${rows.length} 条${rows.length>48 ? ' · 显示前 48 条' : ''}</span></div>
      <div class="orbitIntervals">${intervals}</div>
      <dl class="orbitFacts">
        <div><dt>实测记录</dt><dd>${measured.length} 条</dd></div>
        <div><dt>${measured.length ? '最长一段' : '最长估算段'}</dt><dd><button class="forward" data-orbit-longest="${events.indexOf(longest)}" aria-haspopup="dialog" title="${range(longest.s, longest.e)} · 查看明细">${exactDuration(longest.e - longest.s)}</button></dd></div>
        <div><dt>应用高峰</dt><dd><button class="forward" data-orbit-hour="${peak.s}" title="定位本应用高峰 · ${exactDuration(peak.ms / 60000)}${peak.ties ? ' · 另有 ' + peak.ties + ' 段并列' : ''}">${range(peak.s, peak.e)}</button></dd></div>
      </dl>
      <button class="link forward" data-app="${app.index}" aria-haspopup="dialog">查看应用详情</button>
    </div>`;
  }

  function ruler(rows, l, r, start, end) {
    const width = r - l;
    // 整段和缩放态共用同一行，缩放时不改变应用列表与时间轴的高度。
    const locate = zoom
      ? `<button class="orbitLink" data-orbit-latest>定位最新使用 ${arrow}</button>`
      : `<button class="orbitLink" data-orbit-hour="${rows[0].s}">定位首次使用 ${arrow}</button>`;
    let snippet;
    if (!zoom) {
      const time = rows.at(-1).e - rows[0].s < 1 ? exactClock : clock;
      snippet = `<span><em>首次 ${time(rows[0].s)}</em><em>最后 ${time(rows.at(-1).e)}</em></span>${locate}`;
    } else if (trackRows.length) {
      const used = total(trackRows);
      snippet = `<span><em>区间用时 <strong>${exactDuration(used)}</strong></em><em>占区间 ${percent(used, total(clip(events, l, r)))}</em></span>
        <span>${offset != null && r < rows.at(-1).e ? locate : ''}
        <button data-details class="orbitLink">区间明细 ${arrow}</button></span>`;
    } else {
      snippet = `<span>该时段未使用此应用</span>${locate}`;
    }
    const zooms = [
      [0, '整段'],
      [360, '6 小时'],
      [60, '1 小时'],
    ]
      .map(
        ([z, text]) =>
          `<button id="orbitZoom${z}" data-orbit-zoom="${z}" aria-pressed="${z === zoom}">${text}</button>`,
      )
      .join('');
    const prev = `<button data-move="-1" aria-label="上一段" ${l <= start ? 'disabled' : ''}>${arrow}</button>`;
    const next = `<button data-move="1" aria-label="下一段" ${r >= end ? 'disabled' : ''}>${arrow}</button>`;
    const position = (t) => ((t - l) / width) * 100;
    const strip = (list) => list.map(({ s, e }) => `M${position(s)} 0.5H${position(e)}`).join('');
    const step = [1, 2, 5, 10, 15, 30, 60, 120, 180, 240].find((x) => width / x <= 8) || 300;
    const labels = [];
    for (let m = l; m <= r - width * 0.14; m += step)
      labels.push(`<span style="left:${position(m)}%">${clock(m)}</span>`);
    labels.push(`<span>${clock(r)}</span>`);
    const hits = [];
    for (const { s, e, value } of timeBins(trackRows, l, r, step / 4)) {
      if (!value) continue;
      const title = range(s, e) + ' · ' + exactDuration(value);
      hits.push(`<button data-orbit-slot="${s}" data-stop="${e}" style="left:${position(s)}%;width:${((e - s) / width) * 100}%"
        title="${title}" aria-label="查看明细 · ${title}" tabindex="${hits.length ? '-1' : '0'}"></button>`);
    }
    return `<div class="orbitRuler">
      <div class="orbitControls">
        <h2>${fullDay() ? '全天' : '时段'}轨迹</h2>
        ${compareLabel(true) ? `<button class="orbitCompare" data-analysis aria-haspopup="dialog">${compareLabel(true)}</button>` : ''}
        <div class="orbitRange">${prev}<strong>${range(l, r)}</strong>${next}</div>
        <div class="orbitScale" role="group" aria-label="时间轴范围">${zooms}</div>${overviewReview()}
      </div>
      <div class="orbitStrip" role="group" aria-label="使用轨迹，可用左右键定位使用时段">
        <svg viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true">
          <path d="${strip(clip(events, l, r))}" stroke="var(--orbitContext)"/>
          <path d="${strip(trackRows)}" stroke="var(--accent)"/>
        </svg>${hits.join('')}${nowLine(l, r)}
      </div>
      <div class="orbitLabels">${labels.join('')}</div>
      <div class="orbitSnippet">${snippet}</div>
    </div>`;
  }

  document.addEventListener('input', ({ target }) => {
    if (target.id !== 'orbitSearch') return;
    const list = $('.orbitList');
    for (const row of list.querySelectorAll('[data-track]'))
      row.hidden = !matches(apps[row.dataset.track], target.value);
    $('#orbitCount').textContent = list.querySelectorAll('[data-track]:not([hidden])').length;
    if (target.value) list.scrollTo(0, 0);
    else reveal(list);
  });
  document.addEventListener('keydown', (e) => {
    if (e.target.id === 'orbitSearch' && e.key === 'Enter' && !e.isComposing) {
      $('.orbitChoice:not([hidden])')?.click();
      return;
    }
    const slot = e.target.matches('[data-orbit-slot]');
    if (!slot && !e.target.matches('.orbitChoice')) return;
    const buttons = [...e.target.parentElement.querySelectorAll('button:not([hidden])')];
    const index = buttons.indexOf(e.target);
    const destination = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      Home: 0,
      End: buttons.length - 1,
    }[e.key];
    if (destination === undefined) return;
    e.preventDefault();
    const next = buttons[destination];
    if (!next) return;
    if (slot) {
      e.target.tabIndex = -1;
      next.tabIndex = 0;
    }
    next.focus();
  });
  document.addEventListener('click', ({ target }) => {
    if (target.closest('.orbitLeader, .orbitClear')) {
      const search = $('#orbitSearch');
      search.value = '';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      if (target.closest('.orbitClear')) search.focus();
      return;
    }
    const original = target.closest('[data-orbit-original]');
    if (original) return openDetails([events[+original.dataset.orbitOriginal]], name(selected));
    const hit = target.closest('[data-orbit-zoom],[data-orbit-hour],[data-orbit-slot],[data-orbit-longest],[data-orbit-latest]');
    if (!hit) return;
    const { orbitZoom, orbitHour, orbitSlot, orbitLongest, stop } = hit.dataset;
    if (orbitLongest != null) return openDetails([events[+orbitLongest]], name(selected));
    if (orbitSlot != null)
      return openDetails(clip(trackRows, +orbitSlot, +stop), name(selected) + ' · ' + range(+orbitSlot, +stop));
    if (orbitZoom != null && +orbitZoom === zoom) return;
    if (orbitHour != null) zoom = 60;
    else if (orbitZoom != null) zoom = +orbitZoom;
    offset = orbitHour != null ? trackOffset(+orbitHour) : null;
    render('zoom');
  });

  function reveal(list) {
    list
      .querySelector('[aria-pressed=true]:not([hidden])')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
  }
  let paneWidth = 0;
  const resize = new ResizeObserver((entries) => {
    for (const entry of entries) {
      if (!entry.target.isConnected || paneWidth === entry.contentRect.width) continue;
      paneWidth = entry.contentRect.width;
      reveal(entry.target);
    }
  });

  return function tracks() {
    const app = apps.find((a) => a.key === selected);
    const rows = events.filter((row) => row.key === selected);
    const [start, end] = extent();
    // 尾段不足一页时只展示剩余时间，避免与上一页重叠、反向翻页时错位。
    const last = zoom ? (Math.ceil((end - start) / zoom) - 1) * zoom : 0;
    // 仅主动点选钟面或翻段时锁定位置，自动缩放每次都跟随所选应用最后一条记录。
    trackPage = Math.min(last, Math.max(0, offset ?? trackOffset(lastInstant(rows.at(-1)))));
    const l = start + trackPage,
      r = zoom ? Math.min(l + zoom, end) : end;
    trackRows = clip(rows, l, r);
    const hours = timeBins(rows, start, end, 60);
    const old = $('.orbitList');
    const term = $('#orbitSearch')?.value || '';
    const left = old?.scrollLeft,
      top = old?.scrollTop;
    const priorIntervals = $('.orbitIntervals')?.scrollTop;
    const selectionChanged = old?.querySelector('[aria-pressed=true]')?.dataset.track !== String(app.index);
    queueMicrotask(() => {
      const list = $('.orbitList');
      if (!list) return;
      resize.disconnect();
      if (old) restoreScroll(list, top, left);
      if (selectionChanged) reveal(list);
      else if (priorIntervals) restoreScroll($('.orbitIntervals'), priorIntervals);
      resize.observe(list);
    });
    return `<div class="orbit"><div class="orbitShell">
      ${browser(app, term)}
      <section class="orbitPanel" aria-label="应用使用轨迹">
        <div class="orbitHero">${dial(rows, hours, l, r)}${stats(app, rows)}</div>
        ${ruler(rows, l, r, start, end)}
        <div class="orbitPrompt">
          <span>选择一个应用，或按回车查看首项</span>
          <button class="link orbitClear">清空搜索，返回${esc(name(app.key))}</button>
        </div>
      </section>
    </div></div>`;
  };
})();
