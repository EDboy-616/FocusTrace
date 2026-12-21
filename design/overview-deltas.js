'use strict';

// 总览和用时分析共用 prepare() 裁剪后的两天记录。应用按原始标识匹配，保留只出现于前一天的应用。
const overviewDeltas = (() => {
  // 从当地整点取自然小时，和视图里的 5/15 分钟格、连续使用段都独立。
  // 回拨产生的两个同名小时按真实时间分开，截取时段也不把整点挪到筛选起点。
  function peakHour(rows = events) {
    if (!rows.length) return null;
    const boundaries = new Set([lo, hi]);
    for (let h = 0; h < 1440; h += 60) {
      for (const [s, e] of timeline.period([h, h + 60])) {
        if (lo < s && s < hi) boundaries.add(s);
        if (lo < e && e < hi) boundaries.add(e);
      }
    }
    for (const { at } of data.offsets || []) if (lo < at && at < hi) boundaries.add(at);
    const cuts = [...boundaries].sort((a, b) => a - b);
    let best = null, next = 0;
    for (let i = 1; i < cuts.length; i++) {
      const s = cuts[i - 1], e = cuts[i];
      let ms = 0;
      while (next < rows.length && rows[next].e <= s) next++;
      for (let j = next; j < rows.length && rows[j].s < e; j++) {
        ms += elapsedMs({ s: Math.max(s, rows[j].s), e: Math.min(e, rows[j].e) });
      }
      if (!ms) continue;
      if (!best || ms > best.ms) best = { s, e, ms, ties: 0 };
      else if (ms === best.ms) best.ties++;
    }
    return best;
  }

  function peakButton({ s, e, ms, ties } = peakHour(), label = '用时高峰') {
    const range = clock(s) + '–' + clock(e);
    const value = ms === 3600000 ? '60分钟' : exactDuration(ms / 60000);
    const other = ties ? '另有 ' + ties + ' 段并列' : '';
    return `<button type="button" class="overviewPeak" data-peak-from="${s}" data-peak-to="${e}" aria-haspopup="dialog"
      title="按当地整点统计 · 查看 ${range} 明细"><span>${label}</span><strong>${range}</strong><span>${value}</span>${other ? '<small>' + other + '</small>' : ''}</button>`;
  }

  function byApp() {
    const map = new Map(apps.map(({ key, m }) => [key, { key, now: m, before: 0 }]));
    for (const { key, m } of rank(comparison.prior)) {
      if (map.has(key)) map.get(key).before = m;
      else map.set(key, { key, now: 0, before: m });
    }
    return [...map.values()].map((item) => ({
      ...item,
      delta: (Math.round(item.now * 60000) - Math.round(item.before * 60000)) / 60000,
    }));
  }

  // 两个自然日的长度可能不同。先对齐当地钟点，再与已确认的同期记录求交。
  function priorPeriod(from, to) {
    const { ranges } = dayCompare.match(data, previousDay, [[from, to]]);
    return byRange(comparison.prior, ranges);
  }

  function label(now, before, showBefore = false) {
    const change = changeText(now, before).split(' · ')[0];
    return showBefore
      ? '前一天同期 ' + exactDuration(before) + ' · ' + change
      : (change === '持平' ? '与' : '比') + '前一天同期' + change;
  }

  function period(now, from, to, showBefore = false) {
    if (!now || !comparison.minutes) return '';
    const before = total(priorPeriod(from, to));
    if (!before) return '';
    return `<button data-prior-from="${from}" data-prior-to="${to}" aria-haspopup="dialog" class="forward"
      title="前一天同期 ${exactDuration(before)} · 查看明细">${label(now, before, showBefore)}</button>`;
  }

  function application(app) {
    if (!comparison.minutes || app.key === '其他') return '';
    const before = total(comparison.prior.filter((row) => row.key === app.key));
    const action = before ? `data-prior-app="${app.index}"` : 'data-analysis';
    const title = before
      ? '前一天同期 ' + exactDuration(before) + ' · 查看明细'
      : '前一天同期没有此应用记录 · 查看分析';
    return `<button class="orbitDelta forward" ${action} aria-haspopup="dialog" title="${title}">${label(app.m, before)}</button>`;
  }

  document.addEventListener('click', ({ target }) => {
    const peak = target.closest('[data-peak-from]');
    if (peak) {
      const s = +peak.dataset.peakFrom, e = +peak.dataset.peakTo;
      return openDetails(clip(events, s, e), '用时高峰 · ' + clock(s) + ' – ' + clock(e));
    }
    const button = target.closest('[data-prior-from],[data-prior-app]');
    if (!button || !previousDay) return;
    const { priorFrom, priorTo, priorApp } = button.dataset;
    const app = apps[priorApp];
    const rows = app
      ? comparison.prior.filter((row) => row.key === app.key)
      : priorPeriod(+priorFrom, +priorTo);
    if (rows.length)
      openDetails(rows, previousDay.date + ' · ' + (app ? name(app.key) : '同期明细'), previousDay);
  });

  return { byApp, period, application, peakHour, peakButton };
})();
