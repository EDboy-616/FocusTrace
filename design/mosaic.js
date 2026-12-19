'use strict';

// 日轮。按实际时长划分矩形，文字使用同一份排名的展示占比。
const distribution = (() => {
  function tile(app) {
    const title = app.more ? '其他 ' + (apps.length - 4) + ' 个应用' : name(app.key);
    const label = esc(title);
    const short = app.more
      ? '其他'
      : esc(
          title
            .replace(/^Microsoft (Edge|Word|Excel|Teams|PowerPoint)$/, '$1')
            .replace(/^Google Chrome$/, 'Chrome'),
        );
    const action = app.more ? 'data-others' : 'data-app="' + app.index + '"';
    const marks = app.more
      ? apps
          .slice(4, 7)
          .map((a) => icon(a.key))
          .join('')
      : icon(app.key);
    return `<button class="sunTile" ${action} data-tone="${app.index}" aria-haspopup="dialog"
        style="--weight:${app.m};--share:${(100 * app.m) / minutes}%" title="${label} · ${exactDuration(app.m)} · ${app.pct}">
        <span class="sunContent">
          <span class="sunIdentity"><span class="sunIcons">${marks}</span><strong>${label}</strong>${short !== label ? '<strong class="sunBrief">' + short + '</strong>' : ''}</span>
          <span class="sunAmount"><b>${app.pct}</b><span>${duration(app.m)}</span></span>
        </span></button>`;
  }
  function map() {
    const items = aggregate();
    const [first, ...others] = items;
    const remaining = sum(others.map((a) => a.m));
    const stacked = narrowTimeline.matches;
    const width = stacked ? 1 : remaining / minutes;
    const height = stacked ? remaining / minutes : 1;
    const bands = [];
    // 第二名固定在右上，其余至多三个色块分到上下两行，优先让两行等高且留足标签空间。
    for (let layout = 1; layout < 2 ** others.length; layout += 2) {
      const onTop = (_, i) => layout & (1 << i);
      const rows = [others.filter(onTop), others.filter((app, i) => !onTop(app, i))].filter((row) => row.length);
      const weights = rows.map((row) => sum(row.map((x) => x.m)));
      const fits = rows.every(
        (row, i) =>
          (height * weights[i]) / remaining >= (stacked ? 0.22 : 0.34) &&
          row.every((app) => (width * app.m) / weights[i] >= (stacked ? 0.28 : 0.14)),
      );
      if (fits) bands.push({ rows, weights, score: Math.abs(weights[0] - (weights[1] || 0)) });
    }
    const best = bands.sort((a, b) => a.score - b.score)[0];
    // 面积过小就改用带独立文字栏的比例条，避免放大短记录。
    if (others.length && (!best || first.m / minutes < (stacked ? 0.2 : 0.14))) {
      return '<div class="sunMap sunLinear">' + items.map(tile).join('') + '</div>';
    }
    const side = best
      ? '<div class="sunSide" style="--weight:' +
        remaining +
        '">' +
        best.rows
          .map(
            (row, i) =>
              '<div class="sunBand" style="--weight:' + best.weights[i] + '">' + row.map(tile).join('') + '</div>',
          )
          .join('') +
        '</div>'
      : '';
    return '<div class="sunMap" data-count="' + items.length + '">' + tile(first) + side + '</div>';
  }
  const paths = [
    '<path d="M2 18h20M6 21h12M6 15a6 6 0 0 1 12 0M12 3v3m9 2-2 2M3 8l2 2M2 14h1m18 0h1"/>',
    '<circle cx="12" cy="12" r="4.6"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>',
    '<path d="M20.5 14.5A9 9 0 0 1 9.5 3.2a9 9 0 1 0 11 11.3ZM17 3v5m-2.5-2.5h5"/>',
  ];
  function phases() {
    const vals = periodTotals(),
      percentages = shares(vals);
    return (
      '<div class="parts sunPhases" role="group" aria-label="全天分布">' +
      vals
        .map((m, i) => {
          const on = $('#part').selectedIndex === i + 1;
          return `<button data-part="${i + 1}" aria-pressed="${on}" ${m ? '' : 'disabled'}
        title="${on ? '返回全天' : '查看' + partNames[i + 1]} · 占全天 ${percentages[i]}">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${paths[i]}</svg>
        <span>${partNames[i + 1]}</span><strong>${duration(m)}</strong><em>${percentages[i]}</em>
      </button>`;
        })
        .join('') +
      '</div>'
    );
  }
  return function distribution() {
    const [start, end] = extent();
    const compare = compareLabel();
    const first = events[0].s,
      last = events.at(-1).e;
    const short = last - first < 2;
    const stamp = short ? exactClock : clock;
    return `<section class="sunOverview">
      <div class="sunSummary">
        <div class="sunScope">${scopeLabel()}${comparison.cutoff ? ' · 截至 ' + comparison.cutoff : ''}</div>
        <button class="big" data-total title="查看使用明细 · ${exactDuration(minutes)}">${duration(minutes, true)}</button>
        ${compare ? '<span class="sunCompare">' + compare + '</span>' : ''}
        <div class="sunSpan">
          <div><span>首次记录</span><strong>${stamp(first)}</strong></div>
          <div><span>最后记录</span><strong>${stamp(last)}</strong></div>
        </div>
        <button class="sunAll" data-more aria-haspopup="dialog">全部 ${apps.length} 个应用 <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 10h13M10 4l6 6-6 6"/></svg></button>
      </div>${map()}
    </section>
    <section class="sunFlow timeline">
      <div class="row"><h2>${fullDay() ? '使用时间线' : (partNames[$('#part').selectedIndex] || '所选时段') + '时间线'}</h2><button data-total class="link">逐条查看　›</button></div>
      ${rail(events, start, end)}${ticks(start, end)}
      ${phases()}
    </section>`;
  };
})();

// 将面积图中的应用与它在时间轴上出现的位置联动。
(() => {
  const screen = document.getElementById('screen');
  function select(event) {
    const tile = event.target.closest('.sunTile');
    if (!tile || tile.contains(event.relatedTarget)) return;
    const flow = screen.querySelector('.sunFlow');
    if (!flow) return;
    if (event.type === 'pointerout' || event.type === 'focusout') delete flow.dataset.active;
    else flow.dataset.active = tile.dataset.tone;
  }
  for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout']) screen.addEventListener(event, select);
})();
