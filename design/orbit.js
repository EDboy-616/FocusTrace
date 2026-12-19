'use strict';

// 只公开 day.js 的视图入口。搜索和缩放作用于这个视图，明细始终走共用的隐私开关。
var tracks = (() => {
  const range = (s, e) => clock(s) + ' – ' + clock(e);
  const amount = (s, e) => total(clip(trackRows, s, e));
  const arrow = '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="m7 4 6 6-6 6"/></svg>';

  function matches(app, term) {
    return (name(app.key) + ' ' + app.key + '.exe').toLowerCase().includes(term.trim().toLowerCase());
  }
  function browser(app, term) {
    const options = apps
      .map(
        (a) => `
      <button class="orbitChoice" id="orbitApp${a.index}" data-track="${a.index}"
        aria-pressed="${app === a}" ${matches(a, term) ? '' : 'hidden'}
        title="${esc(name(a.key))} · ${exactDuration(a.m)} · ${a.pct}">
        ${icon(a.key)}<span class="orbitName">${esc(name(a.key))}</span>
        <span class="orbitAmount">${duration(a.m)}</span><span class="orbitRatio">${a.pct}</span>
      </button>`,
      )
      .join('');
    return `<aside class="orbitBrowser" aria-label="按用时选择应用">
      <div class="orbitTop">
        <h2>应用 <span>${apps.length}</span></h2>
        <label class="orbitField">
          <svg aria-hidden="true" viewBox="0 0 20 20"><circle cx="8" cy="8" r="5.7"/><path d="m12.4 12.4 4.7 4.7"/></svg>
          <input id="orbitSearch" type="search" placeholder="搜索应用" aria-label="搜索应用" autocomplete="off" value="${esc(term)}">
        </label>
      </div>
      <div class="orbitPane"><div class="orbitList">${options}
        <span class="orbitNoMatch" role="status">没有匹配的应用</span>
      </div></div>
      <div class="orbitSum">
        <span>${scopeLabel()}</span>
        <button class="big" data-total title="全部应用 · ${exactDuration(minutes)}" aria-haspopup="dialog">${duration(minutes, true)}</button>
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
      ticks = [];
    for (let m = 0; m < length; m += 15) ticks.push(`M${polar(m, 164)} L${polar(m, 168)}`);
    // 半小时夏令时转换后，当地的整点可能落在经过时间的半点。回拨时单独标注两个整点。
    for (let hour = 0; hour < 24; hour++) {
      for (const [m] of timeline.period([hour * 60, hour * 60 + 1 / 60])) {
        const label = timeline.label(m, 'hour');
        ticks.push(`M${polar(m, 164)} L${polar(m, 173)}`);
        const [x, y] = polar(m, 185).split(' ');
        labels.push(`<text x="${x}" y="${y}" class="${hour % 3 === 0 ? 'orbitMajor' : ''}">${esc(label)}</text>`);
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
          <g class="orbitOuter"><circle cx="200" cy="200" r="149"/><path d="${stroke(all, 149)}"/></g>
          <g class="orbitInner"><circle cx="200" cy="200" r="124"/><path d="${stroke(rows, 124)}"/></g>
          ${zoom ? `<path d="${arc(l, r, 105)}" stroke="var(--accent)" stroke-width="3"/>` : ''}
          ${markers}
          ${targets}
        </svg>
        <button class="orbitShare" data-app="${rows[0].app.index}" aria-haspopup="dialog" title="查看应用明细">
          <strong>${rows[0].app.pct.replace('%', '<small>%</small>')}</strong>
          <span>占${fullDay() ? '全天' : '所选时段'}用时</span>
        </button>
      </div>
      <div class="orbitLegend"><span>所选应用</span><span>全天记录</span></div>
    </div>`;
  }

  function stats(app, rows, hours) {
    const measured = rows.filter((row) => !row.estimated);
    const longest = (measured.length ? measured : rows).reduce((a, b) => (elapsedMs(a) >= elapsedMs(b) ? a : b));
    const peak = hours.reduce((a, b) => (a.value >= b.value ? a : b));
    return `<div class="orbitStats" aria-live="polite">
      <h2>${icon(app.key)}<span class="orbitName" title="${esc(name(app.key))}">${esc(name(app.key))}</span></h2>
      <button class="orbitTime" data-app="${app.index}" title="${exactDuration(app.m)}" aria-haspopup="dialog">${duration(app.m, true)}</button>
      <dl class="orbitFacts">
        <div><dt>实测记录</dt><dd>${measured.length} 条</dd></div>
        <div><dt>${measured.length ? '最长一段' : '最长估算段'}</dt><dd><button data-orbit-longest="${events.indexOf(longest)}" aria-haspopup="dialog" title="${range(longest.s, longest.e)} · 查看明细">${exactDuration(longest.e - longest.s)}</button></dd></div>
        <div><dt>用时高峰</dt><dd><button data-orbit-hour="${peak.s}" title="定位高峰时段 · ${exactDuration(peak.value)}">${range(peak.s, peak.e)}</button></dd></div>
      </dl>
      <button class="orbitLink" data-app="${app.index}" aria-haspopup="dialog">查看应用明细 ${arrow}</button>
    </div>`;
  }

  function ruler(rows, l, r, start, end) {
    const width = r - l;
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
    for (let s = l; s < r; s += step / 4) {
      const e = Math.min(r, s + step / 4);
      const value = amount(s, e);
      if (!value) continue;
      const title = range(s, e) + ' · ' + exactDuration(value);
      hits.push(`<button data-orbit-slot="${s}" data-stop="${e}" style="left:${position(s)}%;width:${((e - s) / width) * 100}%"
        title="${title}" aria-label="查看明细 · ${title}" tabindex="${hits.length ? '-1' : '0'}"></button>`);
    }
    return `<div class="orbitRuler">
      <div class="orbitControls">
        <div class="orbitRange">${zoom ? prev : ''}<strong>${range(l, r)}</strong>${zoom ? next : ''}</div>
        <div class="orbitScale" role="group" aria-label="时间轴范围">${zooms}</div>
      </div>
      <div class="orbitStrip" role="group" aria-label="使用轨迹，可用左右键定位使用时段">
        <svg viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true">
          <path d="${strip(clip(events, l, r))}" stroke="var(--orbitContext)"/>
          <path d="${strip(trackRows)}" stroke="var(--accent)"/>
        </svg>${hits.join('')}
      </div>
      <div class="orbitLabels">${labels.join('')}</div>
      ${
        zoom
          ? `<div class="orbitSnippet">
        ${
          trackRows.length
            ? `<span><em>区间用时 <strong>${exactDuration(total(trackRows))}</strong></em><em>占区间 ${percent(total(trackRows), total(clip(events, l, r)))}</em></span>
          <button data-details class="orbitLink">区间明细 ${arrow}</button>`
            : `<span>该时段未使用此应用</span><button class="orbitLink" data-orbit-hour="${rows[0].s}">定位首次使用</button>`
        }
      </div>`
          : ''
      }
    </div>`;
  }

  document.addEventListener('input', ({ target }) => {
    if (target.id !== 'orbitSearch') return;
    const list = $('.orbitList');
    for (const row of list.querySelectorAll('[data-track]'))
      row.hidden = !matches(apps[row.dataset.track], target.value);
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
    const direction = { ArrowDown: 1, ArrowUp: -1, ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!direction) return;
    e.preventDefault();
    const buttons = [...e.target.parentElement.querySelectorAll('button:not([hidden])')];
    const next = buttons[buttons.indexOf(e.target) + direction];
    if (!next) return;
    if (slot) {
      e.target.tabIndex = -1;
      next.tabIndex = 0;
    }
    next.focus();
  });
  document.addEventListener('click', ({ target }) => {
    const hit = target.closest('[data-orbit-zoom],[data-orbit-hour],[data-orbit-slot],[data-orbit-longest]');
    if (!hit) return;
    const { orbitZoom, orbitHour, orbitSlot, orbitLongest, stop } = hit.dataset;
    if (orbitLongest != null) return openDetails([events[+orbitLongest]], name(selected));
    if (orbitSlot != null)
      return openDetails(clip(trackRows, +orbitSlot, +stop), name(selected) + ' · ' + range(+orbitSlot, +stop));
    zoom = orbitHour != null ? 60 : +orbitZoom;
    offset = trackOffset(
      orbitHour != null ? +orbitHour : (trackRows[0]?.s ?? events.find((row) => row.key === selected).s),
    );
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
    const width = zoom ? Math.min(zoom, end - start) : end - start;
    offset = Math.min(end - start - width, Math.max(0, offset ?? trackOffset(rows[0].s)));
    const l = start + offset,
      r = l + width;
    trackRows = clip(rows, l, r);
    const hours = [];
    for (let s = start; s < end; s += 60) {
      const e = Math.min(s + 60, end);
      hours.push({ s, e, value: total(clip(rows, s, e)) });
    }
    const old = $('.orbitList');
    const term = $('#orbitSearch')?.value || '';
    const left = old?.scrollLeft,
      top = old?.scrollTop;
    const selectionChanged = old?.querySelector('[aria-pressed=true]')?.dataset.track !== String(app.index);
    queueMicrotask(() => {
      const list = $('.orbitList');
      if (!list) return;
      resize.disconnect();
      if (old) list.scrollTo(left, top);
      if (selectionChanged) reveal(list);
      resize.observe(list);
    });
    return `<div class="orbit"><div class="orbitShell">
      ${browser(app, term)}
      <section class="orbitPanel" aria-label="应用使用轨迹">
        <div class="orbitHero">${dial(rows, hours, l, r)}${stats(app, rows, hours)}</div>
        ${ruler(rows, l, r, start, end)}
      </section>
    </div></div>`;
  };
})();
