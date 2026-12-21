'use strict';

// 总览和用时分析共用 prepare() 裁剪后的两天记录。应用按原始标识匹配，保留只出现于前一天的应用。
const overviewDeltas = (() => {
  function byApp() {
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

  return { byApp, period, application };
})();
