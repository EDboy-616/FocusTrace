'use strict';

// 对比面板和明细都复用当前筛选后的记录，切换排序不重新请求数据。
const openAnalysis = (() => {
  const dialog = $('#analysis');
  const body = $('#analysisBody');
  const shortDate = (date) => Number(date.slice(5, 7)) + '月' + Number(date.slice(8)) + '日';
  const dayName = (previous) => shortDate(previous ? previousDay.date : currentDate);
  let items = [];
  let hours = [];
  function coverageDetails() {
    if (sample || typeof coverage === 'undefined' || !coverage) return '';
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
      <summary>采样覆盖率<strong>实测 ${rate(measuredMs)}</strong>
        <span>${hint}</span>
      </summary>
      <div>
        <p>非空闲时间共 ${time(activeMs)}，其中 ${time(measuredMs)} 有窗口记录。</p>
        <dl>
          <dt>短间隙估算（${state}用时）</dt><dd>${time(estimatedMs)}</dd>
          <dt>含估算覆盖率</dt><dd>${rate(attributed)}</dd>
          <dt>估算后仍未归属</dt><dd>${time(activeMs - attributed)}</dd>
        </dl>
        <p>只估算两端为同一应用、全程非空闲且不超过 1.5 秒的间隙。可在「设置」中切换。</p>
      </div>
    </details>`;
  }
  function peakHours() {
    hours = [];
    const [start, end] = extent();
    for (let s = start; s < end; s += 60) {
      const e = Math.min(end, s + 60);
      const rows = clip(events, s, e);
      hours.push({ label: clock(s) + ' – ' + clock(e), m: total(rows), rows });
    }
    const peak = hours.reduce((a, b) => (a.m >= b.m ? a : b));
    const bars = hours
      .map(
        (hour, i) =>
          '<button data-hour="' +
          i +
          '" title="' +
          hour.label +
          ' · ' +
          exactDuration(hour.m) +
          '" aria-label="' +
          hour.label +
          ' · ' +
          exactDuration(hour.m) +
          '" ' +
          (hour.m ? '' : 'disabled') +
          '><i style="height:' +
          Math.max(4, (100 * hour.m) / 60) +
          '%" class="' +
          (hour === peak ? 'peak' : '') +
          '"></i></button>',
      )
      .join('');
    return (
      '<div class="peakBlock"><button data-hour="' +
      hours.indexOf(peak) +
      '"><span>用时高峰</span><strong>' +
      peak.label +
      '</strong>' +
      '<small>' +
      exactDuration(peak.m) +
      ' · 占所选用时 ' +
      percent(peak.m, minutes) +
      '</small></button>' +
      '<div class="hourSeries"><div class="hourPlot">' +
      bars +
      '</div><div class="hourRange"><span>' +
      clock(start) +
      '</span><span>' +
      clock(end) +
      '</span></div></div></div>'
    );
  }
  function rowsByApp() {
    const map = new Map();
    for (const [dayKey, rows] of [
      ['now', events],
      ['before', comparison.prior],
    ]) {
      for (const { key, m } of rank(rows)) {
        if (!map.has(key)) map.set(key, { key, now: 0, before: 0 });
        map.get(key)[dayKey] = m;
      }
    }
    return [...map.values()].map((item) => ({
      ...item,
      delta: (Math.round(item.now * 60000) - Math.round(item.before * 60000)) / 60000,
    }));
  }
  function timeButton(value, previous, index) {
    if (!value) return '<span class="noUse">—</span>';
    const title =
      dayName(previous) + ' · ' + (index < 0 ? '全部应用' : name(items[index].key)) + ' · ' + exactDuration(value);
    return (
      '<button data-inspect="' +
      index +
      '" data-day="' +
      (previous ? 'prior' : 'current') +
      '" title="' +
      esc(title) +
      '" aria-label="' +
      esc(title) +
      '">' +
      duration(value) +
      '</button>'
    );
  }
  function bar(previous) {
    const value = previous ? comparison.minutes : minutes;
    const width = (value / Math.max(minutes, comparison.minutes)) * 100;
    return (
      '<div class="compareBar"><span>' +
      dayName(previous) +
      '</span><i class="meter"><i style="width:' +
      width +
      '%"></i></i>' +
      timeButton(value, previous, -1) +
      '</div>'
    );
  }
  function renderTable() {
    const comparing = !!comparison.minutes;
    const sort = $('#reportSort').value;
    const display = items.map((item, i) => ({ ...item, i }));
    display.sort(
      (a, b) => (sort === 'delta' ? Math.abs(b.delta) - Math.abs(a.delta) : b.now - a.now) || b.now - a.now,
    );
    const header = comparing
      ? '<span>当天</span><span>前一天</span><span>增减</span>'
      : '<span>实测条数</span><span>用时</span><span>占比</span>';
    const counts = new Map();
    for (const r of events) if (!r.estimated) counts.set(r.key, (counts.get(r.key) || 0) + 1);
    const byKey = new Map(apps.map((a) => [a.key, a]));
    $('#reportTable').innerHTML =
      '<div class="reportRow tableHeader"><span>应用</span>' +
      header +
      '</div>' +
      display
        .map(({ i, key, now, before, delta }) => {
          const label =
            '<span class="appName" title="' +
            esc(name(key)) +
            '">' +
            icon(key) +
            '<span>' +
            esc(name(key)) +
            '</span></span>';
          const current = timeButton(now, false, i);
          const change = delta ? (delta > 0 ? '+' : '−') + duration(Math.abs(delta)) : '持平';
          const values = comparing
            ? current +
              timeButton(before, true, i) +
              '<strong title="' +
              (delta > 0 ? '多' : delta < 0 ? '少' : '') +
              exactDuration(Math.abs(delta)) +
              '">' +
              change +
              '</strong>'
            : '<span>' +
              (counts.get(key) ?? 0) +
              '</span>' +
              current +
              '<strong>' +
              byKey.get(key).pct +
              '</strong>';
          return '<div class="reportRow">' + label + values + '</div>';
        })
        .join('');
  }
  function show() {
    if (!events.length) return;
    items = rowsByApp();
    const comparing = !!comparison.minutes;
    const period =
      $('#part').selectedIndex === 4 ? clock(lo) + ' – ' + clock(hi) : partNames[$('#part').selectedIndex];
    $('#analysisRange').textContent =
      dayName(false) +
      ' · ' +
      period +
      (comparison.cutoff ? ' · 截至 ' + comparison.cutoff : '') +
      (events.some((r) => r.estimated) || comparison.prior.some((r) => r.estimated) ? ' · 含估算' : '') +
      (sample ? ' · 示例数据' : '');
    const missing =
      comparison.reason || (previousUnavailable ? '前一天的数据暂时无法读取' : '前一天在这个时段没有记录');
    const label = comparing ? compareLabel() : '';
    const chart = comparing ? bar(false) + bar(true) : peakHours();
    const ranking = comparing ? '<option value="delta">按变化幅度</option>' : '';
    body.innerHTML =
      '<div class="reportSummary"><button data-inspect="-1" data-day="current" title="查看使用明细">' +
      exactDuration(minutes) +
      '</button><span>' +
      (label || missing) +
      '</span></div>' +
      chart +
      coverageDetails() +
      '<div class="reportTools"><strong>' +
      (comparing ? '应用用时变化' : '应用用时') +
      '</strong><select aria-label="应用排序" id="reportSort" ' +
      (comparing ? '' : 'hidden') +
      '>' +
      ranking +
      '<option value="time">按当天用时</option></select>' +
      (comparing ? '' : '<span>' + apps.length + ' 个应用</span>') +
      '</div><div id="reportTable"></div>';
    $('#reportSort').onchange = renderTable;
    renderTable();
    dialog.showModal();
    dialog.scrollTop = 0;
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
    items = [];
    hours = [];
    body.replaceChildren();
  };
  return show;
})();

// 圆环和图例共用一组应用及其排序，鼠标命中只看圆环内的角度。
function ringSlice(ring, event) {
  const box = ring.getBoundingClientRect();
  const x = event.clientX - box.left - box.width / 2,
    y = event.clientY - box.top - box.height / 2;
  const radius = Math.hypot(x, y) / (box.width / 2);
  if (radius < 0.69 || radius > 1) return -1;
  const position = (Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1;
  let end = 0;
  return aggregate().findIndex((a) => (end += a.m / minutes) > position);
}

// 圆环、柱形图和时间线的即时读数。提示与点击使用完全相同的区间。
(() => {
  const screen = $('#screen');
  const tip = $('#chartTip');
  let current;
  function hide() {
    if (!current) return;
    if (current.matches('.ring')) {
      current.classList.remove('interactive');
      screen.querySelector('.highlight')?.classList.remove('highlight');
    }
    current = null;
    tip.hidden = true;
  }
  function show(element, html, x, y, bottom) {
    if (current && current !== element) hide();
    current = element;
    tip.innerHTML = html;
    tip.hidden = false;
    const left = Math.max(
      8,
      Math.min(x - tip.offsetWidth / 2, document.documentElement.clientWidth - tip.offsetWidth - 8),
    );
    const top = y - tip.offsetHeight - 12;
    tip.style.left = left + 'px';
    tip.style.top = Math.max(6, top < 6 ? Math.min(innerHeight - tip.offsetHeight - 6, bottom + 12) : top) + 'px';
  }
  function showInterval(target) {
    const { bin, until } = target.dataset;
    const rows = clip(events, +bin, +until);
    if (!rows.length) return hide();
    const sorted = rank(rows);
    const header =
      '<div><strong>' +
      clock(+bin) +
      ' – ' +
      clock(+until) +
      '</strong><em>' +
      exactDuration(total(rows)) +
      '</em></div>';
    const breakdown = sorted
      .slice(0, 3)
      .map(
        (a) =>
          '<div>' + icon(a.key) + '<span>' + esc(name(a.key)) + '</span><b>' + exactDuration(a.m) + '</b></div>',
      )
      .join('');
    const rest = sorted.length > 3 ? '共 ' + sorted.length + ' 个应用 · ' : '';
    const ratio = '占' + (fullDay() ? '全天 ' : '所选时段 ') + percent(total(rows), minutes);
    const rect = target.getBoundingClientRect();
    show(
      target,
      header + breakdown + '<small>' + rest + ratio + '</small>',
      (rect.left + rect.right) / 2,
      rect.top,
      rect.bottom,
    );
  }
  screen.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const target = e.target.closest('[data-bin],.ring');
    if (!target || target.disabled) return hide();
    if (target.matches('[data-bin]')) {
      if (target !== current) showInterval(target);
      return;
    }
    const index = ringSlice(target, e);
    if (index === -1) return hide();
    if (target === current && target.dataset.slice === String(index)) return;
    hide();
    target.dataset.slice = String(index);
    const app = aggregate()[index];
    target.classList.add('interactive');
    screen.querySelectorAll('.distribution .appLine')[index]?.classList.add('highlight');
    const label = app.more ? '其他 ' + (apps.length - 4) + ' 个应用' : name(app.key);
    const info =
      '<div>' +
      icon(app.key) +
      '<strong>' +
      esc(label) +
      '</strong><em>' +
      app.pct +
      '</em></div><div>' +
      exactDuration(app.m) +
      '</div>';
    show(target, info, e.clientX, e.clientY, e.clientY);
  });
  screen.addEventListener('pointerleave', hide);
  screen.addEventListener('focusin', (e) => {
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
