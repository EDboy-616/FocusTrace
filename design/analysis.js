'use strict';

// 对比面板和明细都复用当前筛选后的记录，切换排序不重新请求数据。
const openAnalysis = (() => {
  const dialog = $('#analysis');
  const body = $('#analysisBody');
  const dayName = (previous) => periodData.short(previous ? previousDay.date : currentDate);
  let items = [];
  let hours = [];
  function coverageDetails() {
    if (sample || !coverage) return '';
    const { activeMs, measuredMs, estimatedMs, enabled } = coverage;
    const attributed = measuredMs + estimatedMs;
    if (
      ![activeMs, measuredMs, estimatedMs].every(Number.isSafeInteger) ||
      activeMs <= 0 ||
      measuredMs < 0 ||
      estimatedMs < 0 ||
      attributed > activeMs
    )
      return '';
    const rate = (ms) => {
      const pct = (100 * ms) / activeMs;
      // 即使只剩几毫秒未归属，也不能因四舍五入显示为完全覆盖。
      if (ms < activeMs && pct > 99.99) return '&gt;99.99%';
      if (ms > 0 && pct < 0.01) return '&lt;0.01%';
      return pct.toFixed(2) + '%';
    };
    const time = (ms) => (ms === 0 ? '0秒' : ms < 1000 ? '不足1秒' : exactDuration(ms / 60000));
    const state = enabled ? '已计入' : '未计入';
    const hint = estimatedMs ? (enabled ? '含估算 ' + rate(attributed) : '估算未计入') : '';
    return `<details class="sampleCoverage">
      <summary>应用记录完整度<strong>实测 ${rate(measuredMs)}</strong>
        <span>${hint}</span>
      </summary>
      <div>
        <p>使用电脑的 ${time(activeMs)} 里，有 ${time(measuredMs)} 能确定在用哪个应用。</p>
        <dl>
          <dt>估算的用时（${state}）</dt><dd>${time(estimatedMs)}</dd>
          <dt>加上估算后的完整度</dt><dd>${rate(attributed)}</dd>
          <dt>无法确定应用的时间</dt><dd>${time(activeMs - attributed)}</dd>
        </dl>
        <p>如果一直在用电脑，前后又是同一个应用，可以估算中间漏记的时间。每段最多 1.5 秒，可在设置里开关。</p>
      </div>
    </details>`;
  }
  function peakHours() {
    const [start, end] = extent();
    hours = timeBins(events, start, end, 60).map(({ s, e, rows, value }) =>
      ({ label: clock(s) + ' – ' + clock(e), m: value, rows }));
    const peak = hours.reduce((a, b) => (a.m >= b.m ? a : b));
    const bars = hours.map((hour, i) => {
      const label = `${hour.label} · ${exactDuration(hour.m)}`;
      const height = Math.max(4, (100 * hour.m) / 60);
      return `<button data-hour="${i}" title="${label}" aria-label="${label}" ${hour.m ? '' : 'disabled'}>
        <i style="height:${height}%" class="${hour === peak ? 'peak' : ''}"></i></button>`;
    });
    return `<div class="peakBlock">
      <button data-hour="${hours.indexOf(peak)}"><span>用时高峰</span><strong>${peak.label}</strong>
        <small>${exactDuration(peak.m)} · 占所选用时 ${percent(peak.m, minutes)}</small></button>
      <div class="hourSeries"><div class="hourPlot">${bars.join('')}</div>
        <div class="hourRange"><span>${clock(start)}</span><span>${clock(end)}</span></div>
      </div></div>`;
  }

  function timeButton(value, previous, index) {
    if (!value) return '<span class="noUse">—</span>';
    const app = index < 0 ? '全部应用' : name(items[index].key);
    const label = esc(`${dayName(previous)} · ${app} · ${exactDuration(value)}`);
    return `<button data-inspect="${index}" data-day="${previous ? 'prior' : 'current'}"
      title="${label}" aria-label="${label}">${duration(value)}</button>`;
  }

  function bar(previous) {
    const value = previous ? comparison.minutes : minutes;
    const width = (value / Math.max(minutes, comparison.minutes)) * 100;
    return `<div class="compareBar"><span>${dayName(previous)}</span>
      <i class="meter"><i style="width:${width}%"></i></i>${timeButton(value, previous, -1)}</div>`;
  }

  // 明细按钮按初始索引定位。排序只改变展示顺序，图标回填时复用同一批统计。
  function tableItems() {
    if (comparison.minutes) return overviewDeltas.byApp();
    const counts = new Map();
    for (const r of events) if (!r.estimated) counts.set(r.key, (counts.get(r.key) ?? 0) + 1);
    return apps.map(({ key, m, pct }) => ({ key, now: m, pct, count: counts.get(key) ?? 0 }));
  }

  function difference(delta) {
    const value = Math.abs(delta);
    const title = (delta > 0 ? '多' : delta < 0 ? '少' : '') + exactDuration(value);
    const label = delta ? (delta > 0 ? '+' : '−') + duration(value) : '持平';
    return `<strong title="${title}">${label}</strong>`;
  }

  function renderTable() {
    const comparing = !!comparison.minutes;
    const header = comparing ? ['应用', '当天', '前一天', '增减'] : ['应用', '实测条数', '用时', '占比'];
    const sortDelta = $('#reportSort').value === 'delta';
    const display = items.map((item, i) => ({ ...item, i }));
    if (comparing) display.sort((a, b) =>
      (sortDelta && Math.abs(b.delta) - Math.abs(a.delta)) || b.now - a.now);
    const rows = display.map(({ i, key, now, before, delta, count, pct }) => {
      const label = esc(name(key));
      const current = timeButton(now, false, i);
      const values = comparing
        ? current + timeButton(before, true, i) + difference(delta)
        : `<span>${count}</span>${current}<strong>${pct}</strong>`;
      return `<div class="reportRow">
        <span class="appName" title="${label}">${icon(key)}<span>${label}</span></span>${values}</div>`;
    });
    $('#reportTable').innerHTML = `<div class="reportRow tableHeader">${header.map(s => `<span>${s}</span>`).join('')}</div>${rows.join('')}`;
  }

  function show() {
    if (!events.length) return;
    items = tableItems();
    const comparing = !!comparison.minutes;
    const period = partNames[$('#part').selectedIndex] ?? `${clock(lo)} – ${clock(hi)}`;
    const estimated = (r) => r.estimated;
    $('#analysisRange').textContent = [
      dayName(false),
      period,
      comparison.cutoff && '截至 ' + comparison.cutoff,
      (events.some(estimated) || comparison.prior.some(estimated)) && '含估算',
      sample && '示例数据',
    ].filter(Boolean).join(' · ');
    const missing =
      comparison.reason || (previousUnavailable ? '前一天的数据暂时无法读取' : '前一天在这个时段没有记录');
    const summary = comparing
      ? `<strong>${compareLabel()}</strong><button class="forward" data-inspect="-1" data-day="current">当天明细</button>`
      : `<button data-inspect="-1" data-day="current" title="查看使用明细">${exactDuration(minutes)}</button><span>${missing}</span>`;
    const chart = comparing ? bar(false) + bar(true) : peakHours();
    const ranking = comparing ? '<option value="delta">按变化幅度</option>' : '';
    body.innerHTML = `<div class="reportOverview"><div class="reportSummary">${summary}</div>${chart}${coverageDetails()}</div>
      <div class="reportTools"><strong>${comparing ? '应用用时变化' : '应用用时'}</strong>
        <select aria-label="应用排序" id="reportSort" hidden>
          ${ranking}<option value="time">按当天用时</option></select>
        ${comparing ? '' : `<span>${apps.length} 个应用</span>`}
      </div><div id="reportTable"></div>`;
    $('#reportSort').onchange = (event) => {
      renderTable();
      if (event) dayMotion.sorted($('#reportTable'), event.target.value);
    };
    if (comparing) pickers.sync($('#reportSort'));
    renderTable();
    dialog.showModal();
    body.scrollTop = 0;
    dayMotion.report(dialog);
  }
  body.addEventListener('click', (e) => {
    const bin = e.target.closest('[data-hour]');
    if (bin) {
      const item = hours[+bin.dataset.hour];
      return openDetails(item.rows, item.label);
    }
    const hit = e.target.closest('[data-inspect]');
    if (!hit) return;
    const prior = hit.dataset.day === 'prior',
      index = Number(hit.dataset.inspect);
    const rows = prior ? comparison.prior : events;
    const key = index < 0 ? null : items[index].key;
    openDetails(
      key === null ? rows : rows.filter((r) => r.key === key),
      dayName(prior) + ' · ' + (key === null ? '使用明细' : name(key)),
      prior ? previousDay : data,
    );
  });
  $('#closeAnalysis').onclick = () => dialog.close();
  dialog.onclose = () => {
    // close 事件会排队派发，快速重新打开时保留刚生成的内容；淡出期间也保留内容。
    dayMotion.closed(dialog, () => {
      items = [];
      hours = [];
      body.replaceChildren();
    });
  };
  return show;
})();

// 日轮时间线的即时读数，提示和明细共用同一时间区间。
(() => {
  const screen = $('#screen');
  const tip = $('#chartTip');
  // 一次绘制只更新最后停留的格子。离开、滚动和键盘操作要取消尚未绘制的预览。
  let current, pending, frame;
  function cancelPreview() {
    if (frame != null) cancelAnimationFrame(frame);
    frame = pending = null;
  }
  function hide() {
    cancelPreview();
    if (!current) return;
    current = null;
    tip.hidden = true;
  }
  function show(element, html) {
    const { left: x0, right, top: y, bottom } = element.getBoundingClientRect();
    const x = (x0 + right) / 2;
    current = element;
    tip.innerHTML = html;
    tip.hidden = false;
    const width = tip.offsetWidth, height = tip.offsetHeight;
    const left = Math.max(8, Math.min(x - width / 2, document.documentElement.clientWidth - width - 8));
    const above = y - height - 12;
    const top = Math.max(6, above < 6 ? Math.min(innerHeight - height - 6, bottom + 12) : above);
    tip.style.transform = 'translate(' + left + 'px,' + top + 'px)';
  }
  function showInterval(target) {
    const { bin, until } = target.dataset;
    const rows = clip(events, +bin, +until);
    if (!rows.length) return hide();
    const sorted = rank(rows);
    const value = total(rows);
    const breakdown = sorted.slice(0, 3).map(({ key, m }) =>
      `<div>${icon(key)}<span>${esc(name(key))}</span><b>${exactDuration(m)}</b></div>`);
    const rest = sorted.length > 3 ? `共 ${sorted.length} 个应用 · ` : '';
    show(target, `<div><strong>${clock(+bin)} – ${clock(+until)}</strong><em>${exactDuration(value)}</em></div>
      ${breakdown.join('')}<small>${rest}占${fullDay() ? '全天' : '所选时段'} ${percent(value, minutes)}</small>`);
  }
  screen.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const target = e.target.closest('[data-bin]');
    if (!target) return hide();
    if (target === current && !tip.hidden) return cancelPreview();
    pending = target;
    frame ??= requestAnimationFrame(() => {
      const next = pending;
      frame = pending = null;
      if (!next.isConnected || screen.hidden) return hide();
      showInterval(next);
    });
  });
  screen.addEventListener('pointerleave', hide);
  screen.addEventListener('focusin', (e) => {
    cancelPreview();
    if (e.target.matches('[data-bin]:focus-visible')) showInterval(e.target);
  });
  screen.addEventListener('focusout', hide);
  screen.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return hide();
    if (!e.target.matches('.timeHit')) return;
    const hits = [...screen.querySelectorAll('.timeHit')];
    const i = hits.indexOf(e.target);
    const next = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: hits.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    if (hits[next]) {
      e.target.tabIndex = -1;
      hits[next].tabIndex = 0;
      hits[next].focus();
    }
  });
  document.addEventListener('click', hide, true);
  document.addEventListener('scroll', hide, true);
  window.addEventListener('resize', hide);
})();
