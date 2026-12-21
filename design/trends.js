'use strict';

// 仍由 workspace 管理日期、时段和历史。这里的选日与突出显示只影响本页读数。
function showTrends(panel, { state, model, selectedDay: current, scope, go, change }) {
  const { short, weekday } = periodData;
  const { days, count, apps, minutes } = model;
  if (!minutes) {
    panel.innerHTML = emptyRange(model);
    panel.onclick = null;
    return;
  }
  const { key, period, hour, date } = state;
  const month = period === 'month';
  const range = month ? +date.slice(5, 7) + ' 月' : '近 7 天';
  const stamp = (d) => short(d.date) + '　' + weekday(d.date);
  const daily = (d) => (d.minutes ? duration(d.minutes) : esc(d.status || '无记录'));
  const reading = duration(minutes, true);
  // 最大变化只在相邻两天都有可比读数时显示，不把漏采算作下降。
  let biggest, magnitude = 0;
  for (const [i, d] of days.entries()) {
    if (!difference(d)) continue;
    const delta = Math.abs(Math.round(d.minutes * 60000) - Math.round(days[i-1].minutes * 60000));
    if (delta > magnitude) { biggest = d; magnitude = delta; }
  }
  const movement = biggest ? `<button type="button" class="trChange" data-day="${biggest.date}"
    title="定位变化最大的一天">变化最大 · ${short(biggest.date)} ${difference(biggest)}</button>` : '';
  const coverage = esc(scope) + ' · ' + count + ' 天有记录' + movement;
  const stats = `<span class="trStats"><span>${coverage}</span><span>累计 ${duration(minutes)}</span></span>`;
  const selected = key && apps.find((a) => a.key === key);
  const actions = `<div class="trActions">
    <button type="button" class="forward" data-open-day>当天总览</button><button type="button" class="forward" data-app-page>应用详情</button></div>`;
  const pin = key
    ? `<button class="trPin" type="button" data-key="" title="取消突出显示" aria-label="取消突出显示 ${esc(name(key))}">
    ${appLabel(key)}</button>`
    : '';
  const pick = (a) => `data-key="${esc(a.key)}" aria-pressed="${key === a.key}" title="${esc(name(a.key))}"`;
  function choose(d, note = '') {
    const hint = esc(stamp(d) + ' · ' + (d.minutes ? exactDuration(d.minutes) : d.status) + note);
    return `data-day="${esc(d.date)}" aria-pressed="${d === current}" title="${hint}" aria-label="${hint}" ${d.status === '未来日期' ? 'disabled' : ''}`;
  }
  const chart = () => rangeCharts({ view, days, date, period, hour, key, trend: true });

  // 前一自然日必须在范围内且两日均有同一时段的完整读数，不跳过缺失日期。
  function difference(d) {
    const prior = days[days.indexOf(d) - 1];
    if (!prior?.minutes || !d.minutes || prior.note || d.note || prior.status || d.status) return '';
    const changeMs = Math.round(d.minutes * 60000) - Math.round(prior.minutes * 60000);
    return !changeMs
      ? '与前日相同'
      : '比前日' + (changeMs > 0 ? '多 ' : '少 ') + duration(Math.abs(changeMs) / 60000);
  }
  const notes = rangeNotice(model, 'trNotes', key && !selected && '所选范围未见该应用');

  const header = (title) => `<header><div><h2>${range}${title}</h2>${stats}</div>${pin}${actions}</header>${notes}`;
  function tide() {
    const longest = days.reduce((best, d) => (d.minutes > best.minutes ? d : best));
    const high = `<button class="trHigh" type="button" data-longest="${longest.date}">
      <span class="forward">用时最多 · ${short(longest.date)}</span><strong>${daily(longest)}</strong></button>`;
    const details = current.apps
      .map(
        (a) => `<button type="button" ${pick(a)}>
      ${appLabel(a.key)}<b>${duration(a.m)}</b>
      <span class="trMeter"><i style="width:${(a.m * 100) / current.minutes}%"></i></span></button>`,
      )
      .join('');
    return `<div class="trSea tide"><div class="trStage">
      <header><div><span>${range}累计 · ${coverage}</span><div class="big">${reading}</div></div>${high}</header>
      ${notes}${chart()}
    </div><aside class="trReading"><div><h2>${stamp(current)}</h2>
      <strong>${daily(current)}</strong><p>${difference(current)}</p>
      <div class="trFilter">${pin || (current.apps.length ? `${current.apps.length} 个应用` : '')}</div></div>
      <div class="trTideApps" data-scroll-id="rank-${date}">${details}</div>${actions}</aside></div>`;
  }

  function journal() {
    function paragraph(d, interval, index) {
      const rows = byRange(d.rows, d.clock.period(interval));
      if (!rows.length) return '';
      const ranked = rank(rows);
      const marks = ranked
        .map(
          (a) => `<button type="button" data-part-index="${index}" ${pick(a)}>
        ${appLabel(a.key)}${ranked.length > 1 ? `<small>${duration(a.m)}</small>` : ''}</button>`,
        )
        .join('');
      return `<section><h3>${partNames[index + 1]}<span>${duration(total(rows))}</span></h3>
        <div class="trMentions" data-scroll-id="chapter-${index}">${marks}</div></section>`;
    }
    function entry(d) {
      const leading = key ? d.apps.find((a) => a.key === key) : d.apps[0];
      const lead = leading
        ? `<span class="trLead">${appLabel(leading.key)}<small>${duration(leading.m)}</small></span>`
        : d.minutes && key
          ? '未见该应用'
          : '';
      return `<button class="trLine" type="button" ${choose(d, leading ? ' · ' + name(leading.key) + ' ' + duration(leading.m) : '')}>
        <span class="trFolio"><b>${pad(+d.date.slice(8))}</b>${weekday(d.date)}</span>
        <span>${lead}</span><i></i><small>${difference(d)}</small><strong>${daily(d)}</strong></button>`;
    }
    // 日期索引与选日摘录各自占一栏，切换日期不会把后面的日期往下推。
    function excerpt(d) {
      return `<div class="trOpened"><aside>
        <b>${short(d.date)}</b><p>${d.minutes ? d.apps.length + ' 个应用' : daily(d)}</p>
        ${actions}</aside><div>${periods
          .slice(1)
          .map((p, i) => paragraph(d, p, i))
          .join('')}</div></div>`;
    }
    const book = rangeWeeks(days, month)
      .map((week, i) => {
        const columns = `<div class="trHeadings"><span>日期</span>
          <span>${key ? '所选应用' : '用时最多的应用'}</span><i></i><span>合计用时变化</span><span>合计用时</span></div>`;
        const lines = columns + week.map(entry).join('');
        if (!month) return lines;
        const records = week.filter((d) => d.minutes);
        const sum = records.reduce((v, d) => v + Math.round(d.minutes * 60000), 0) / 60000;
        const span =
          +week[0].date.slice(8) + (week.length === 1 ? '' : ' – ' + +week.at(-1).date.slice(8)) + ' 日';
        return `<details class="trChapter" ${week.includes(current) ? 'open' : ''}>
        <summary>第${'一二三四五六'[i]}周　${span}<span>${records.length} 天有记录　${sum ? duration(sum) : '—'}</span></summary>
        ${lines}</details>`;
      })
      .join('');
    return `<article class="trBook">
      <header><div><h2>${month ? +date.slice(5, 7) + ' 月手札' : '七日手札'}</h2><span>${coverage}</span></div>
        ${pin}
        <div class="big">${reading}</div></header>
      ${notes}<div class="trSpread">
        <div class="trIndex" data-scroll-id="book-${days[0].date}">${book}</div>
        ${excerpt(current)}
      </div></article>`;
  }

  function orbit() {
    const frequency = new Map();
    for (const d of days) for (const a of d.apps) frequency.set(a.key, 1 + (frequency.get(a.key) || 0));
    const ranked = [...apps].sort((a, b) => frequency.get(b.key) - frequency.get(a.key));
    const sightings = ranked
      .map(
        (a) => `<button type="button" ${pick(a)}>
      ${appLabel(a.key)}<b>${frequency.get(a.key)} 天</b></button>`,
      )
      .join('');
    return `<div class="trStars">
      ${header('使用频率')}
      ${chart()}
      <div class="trSightings"><h3>应用使用天数</h3>
        <div data-scroll-id="sightings">${sightings}</div></div>
    </div>`;
  }

  function mosaic() {
    // 周列与月历遵循同一标尺和颜色分组。只改变关注的应用，不放大它的时长。
    const shown = apps.slice(0, apps.length > 5 ? 4 : 5);
    if (selected && !shown.includes(selected)) shown.push(selected);
    const slots = new Map(shown.map((a, i) => [a.key, i]));
    const tone = (i) => (i === shown.length ? 'var(--muted)' : color(i));
    const max = Math.max(...days.map((d) => d.minutes), 1 / 60000);
    const pivot = selected || current.apps[0];
    const share = selected ? rangeMinutes(current, key) : pivot?.m;
    const metric = share ? percent(share, current.minutes) : '未见该应用';
    function column(d, i) {
      const parts = Array(shown.length + 1).fill(0);
      for (const a of d.apps) parts[slots.get(a.key) ?? shown.length] += a.m;
      const layers = parts
        .map((n, j) => {
          const paint = selected && shown[j] !== selected ? 'var(--line)' : tone(j);
          return n ? `<i style="--fill:${(n * 100) / max}%;--color:${paint}"></i>` : '';
        })
        .join('');
      const offset =
        month && i === 0
          ? 'style="grid-column:' + (new Date(d.date + 'T00:00:00Z').getUTCDay() || 7) + '"'
          : '';
      const focused = parts[slots.get(key)];
      const note =
        selected && d.minutes
          ? ' · ' + name(selected.key) + ' ' + (focused ? exactDuration(focused) : '未出现')
          : '';
      return `<button type="button" ${offset} ${choose(d, note)}>
        <span class="trDayNumber">${+d.date.slice(8)}</span>${month ? '' : '<small>' + weekday(d.date) + '</small>'}
        ${d.status === '未来日期' ? '' : `<strong>${daily(d)}</strong><span class="trSegments">${layers}</span>`}</button>`;
    }
    const calendar = month ? [...'一二三四五六日'].map((w) => `<small>${w}</small>`).join('') : '';
    const featured = pivot && current.minutes
      ? `<div class="trFeature">
      ${sunPatterns.forApp(pivot.key)}
      <span>${stamp(current)} · ${selected ? '所选应用占比' : '用时占比最高'}</span>
      <strong>${metric}</strong>
      <button type="button" data-feature ${pick(pivot)}>${appLabel(pivot.key)}</button>
      <span>当日合计 ${daily(current)}</span></div>`
      : `<div class="trFeature"><span>${stamp(current)}</span><strong>${daily(current)}</strong></div>`;
    const byKey = new Map(current.apps.map((a) => [a.key, a.m]));
    const legend = apps
      .map((a) => {
        const i = slots.get(a.key);
        const used = byKey.get(a.key);
        return `<button type="button" data-legend ${pick(a)}>
        <i style="--color:${i == null ? 'var(--muted)' : tone(i)}"></i>
        <span class="name">${esc(name(a.key))}</span>
        <span>${used ? duration(used) : '—'}</span><span>${duration(a.m)}</span></button>`;
      })
      .join('');
    return `<div class="trSun">${header('用时构成')}
      <div class="trComposition"><div class="trDisplay">
        <div class="${month ? 'trCalendar' : 'trColumns'}">${calendar}${days.map(column).join('')}</div>
        <p>单日用时最高 ${duration(max)}${selected ? '　·　彩色为所选应用' : apps.length > shown.length ? '　·　灰色合并其余应用' : ''}</p></div>
        <aside>${featured}
          <div class="trLegendHead"><span>应用</span><span>${short(current.date)}</span><span>区间累计</span></div>
          <div class="trLegend" data-scroll-id="legend">${legend}</div>
        </aside>
      </div></div>`;
  }

  panel.innerHTML = `<div class="trends">${{ a: tide, b: journal, c: orbit, d: mosaic }[view]()}</div>`;
  const index = panel.querySelector?.('.trIndex');
  const chosen = index?.querySelector?.('.trLine[aria-pressed=true]');
  if (chosen && index.scrollHeight > index.clientHeight)
    restoreScroll(index, index.scrollTop + chosen.getBoundingClientRect().top -
      index.getBoundingClientRect().top - (index.clientHeight - chosen.offsetHeight) / 2);
  bindRangeCharts(panel, { go, change }, (d) => {
    if ('appPage' in d) return go('apps');
    if ('longest' in d) return change({ date: d.longest, focus: null });
    if ('peak' in d) return change({ hour: +d.peak });
    if ('key' in d) return change({ key: d.key === key ? '' : d.key, focus: null });
  });
}
