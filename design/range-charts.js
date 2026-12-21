'use strict';

// 手札的周章和日轮的周份额按同一日历分组。当前月不渲染尚未到来的周。
function rangeWeeks(days, month) {
  const weeks = [];
  for (const d of days) {
    if (d.status === '未来日期') continue;
    if (!weeks.length || (month && periodData.weekday(d.date) === '周一')) weeks.push([]);
    weeks.at(-1).push(d);
  }
  return weeks;
}

const rangeMinutes = (item, key) => item.apps.find((a) => a.key === key)?.m || 0;

// 潮汐和星轨共用趋势与应用图。日轮只在应用页使用份额图，手札由页面直接排版。
function rangeCharts({ view, days, date, period, key = '', hour, trend = false }) {
  const month = period === 'month';
  const label = (day) => day.stamp + ' ' + day.weekday;
  const md = (iso) => +iso.slice(5, 7) + '/' + +iso.slice(8);
  const items = days.map((day) => {
    const volume = key ? rangeMinutes(day, key) : day.minutes;
    return {
      ...day,
      rows: key ? day.rows.filter((r) => r.key === key) : day.rows,
      allRows: day.rows,
      volume,
      m: trend ? day.minutes : volume,
      stamp: md(day.date),
      weekday: periodData.weekday(day.date),
      empty: !day.minutes,
      disabled: day.status === '未来日期',
    };
  });
  const active = items.find((day) => day.date === date) || items[0];
  const amount = (day) => (day.empty ? day.status || '无记录' : day.m ? duration(day.m) : '未见该应用');
  const mark = (day) => {
    const extra =
      trend && key && !day.empty
        ? ' · ' + name(key) + ' ' + (day.volume ? exactDuration(day.volume) : '未出现')
        : '';
    const hint = esc(label(day) + ' · ' + (day.m ? exactDuration(day.m) : amount(day)) + extra);
    return `data-day="${esc(day.date)}" aria-pressed="${day === active}" aria-label="${hint}" title="${hint}" ${day.disabled ? 'disabled' : ''}`;
  };
  const dayName = (d) => `<span class="rcDate">${d.stamp} <small>${d.weekday}</small></span>`;
  const daySum = (d) => `<span class="rcValue${d.m ? '' : ' rcNote'}">${esc(amount(d))}</span>`;
  const chosen = key && esc(name(key));
  const section = (title, note) => `<div class="rcHead"><h3>${title}</h3><span>${note}</span></div>`;
  // 按本地钟点取交集。回拨时同一钟点的两段时长都计入，但出现天数只记一天。
  function sliceAt(d, rows, interval) {
    let ms = 0,
      at = null;
    for (const [s, e] of d.clock.period(interval)) {
      for (const row of rows) {
        if (row.s >= e) break;
        if (row.e <= s) continue;
        const start = Math.max(row.s, s);
        ms += Math.round(Math.min(row.e, e) * 60000) - Math.round(start * 60000);
        if (!row.estimated && at == null) at = start;
      }
    }
    return { m: ms / 60000, at };
  }
  function spot(d, at) {
    const hint = esc('回看 ' + d.date + ' ' + d.clock.label(at, 'seconds') + ' 的记录');
    return `data-spot="${esc(d.date)}" data-minute="${at}" aria-label="${hint}" title="${hint}"`;
  }
  function bins(d, rows, step, from = 0, to = 1440) {
    return Array.from({ length: (to - from) / step }, (_, i) => {
      const left = from + i * step;
      return sliceAt(d, rows, [left, left + step]).m;
    });
  }
  function tide() {
    // 连续数据逐段绘制。无记录日期断开，只有一天时以圆点标识。
    function curve(values, ceiling, tone, edge, byDay) {
      const dx = 100 / values.length,
        base = 97;
      const x = (i) => ((i + 0.5) * dx).toFixed(3);
      const y = (v) => (base - (v * 92) / ceiling).toFixed(3);
      let html = '';
      for (let i = 0; i < values.length; i++) {
        if (values[i] == null) continue;
        const start = i;
        let path = !byDay && start === 0 ? `M0 ${y(values[0])} H${x(0)}` : `M${x(i)} ${y(values[i])}`;
        while (i + 1 < values.length && values[i + 1] != null) {
          i++;
          const mid = (i * dx).toFixed(3);
          path += ` C${mid} ${y(values[i - 1])} ${mid} ${y(values[i])} ${x(i)} ${y(values[i])}`;
        }
        if (!byDay && i === values.length - 1) path += ' H100';
        const left = byDay ? x(start) : 0;
        html += `<path fill="${tone}" opacity="${edge ? 0.09 : byDay ? 0.25 : 0.79}" d="${path} V${base} H${left} Z"/>
          <path fill="none" stroke="${tone}" stroke-width="${edge ? 1.25 : 1.8}" vector-effect="non-scaling-stroke" d="${path}"/>`;
      }
      return html;
    }
    const legend = key
      ? `<span class="rcKey"><i></i><span title="${chosen}">${chosen}</span></span><span class="rcKey rcOther"><i></i>全部应用</span>`
      : '';
    function water(values, totals, scale, byDay = false) {
      return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        ${key ? curve(totals, scale, 'var(--muted)', true, byDay) : ''}${curve(values, scale, 'var(--c0)', false, byDay)}</svg>`;
    }
    let monthly = '';
    if (month) {
      const values = items.map((d) => (d.empty ? null : d.volume));
      const totals = items.map((d) => (d.empty ? null : d.minutes));
      const scale = Math.max(1, ...totals);
      const buttons = items
        .map((d, i) => {
          const top = 97 - (d.volume * 92) / scale;
          const tick = i === 0 || (i + 1) % 5 === 0;
          return `<button type="button" ${mark(d)} style="--level:${top}%" class="${d.empty ? 'rcNoPoint' : ''}">
          ${d.empty ? '' : '<i></i>'}${tick ? '<small>' + (i + 1) + '</small>' : ''}</button>`;
        })
        .join('');
      monthly =
        section('逐日用时', legend) +
        `<div class="rcSea"><div class="rcY"><span>${duration(scale)}</span><span>${duration(scale / 2)}</span><span>0</span></div>
          <div class="rcSeaPlot">${water(values, totals, scale, true)}<div class="rcPoints">${buttons}</div></div></div>`;
    }
    // 横轴取全组共用的当地时段，避免按每日首末记录缩放后错位。
    const regular = items.find(
      (d) => d.ranges?.length === 1 && d.clock?.dayMinutes === 1440 && !d.clock.repeated,
    );
    const [from, to] = regular?.ranges[0] ?? [0, 1440];
    const step = [1, 2, 5, 10, 15, 30].find((m) => to - from <= m * 48) ?? 30;
    const left = Math.floor(from / step) * step,
      right = Math.ceil(to / step) * step;
    const shown = month ? [active] : items;
    const waves = shown.map((d) => {
      if (d.empty) return null;
      const values = bins(d, d.rows, step, left, right);
      return { values, totals: key ? bins(d, d.allRows, step, left, right) : values };
    });
    const scale = Math.max(step, ...waves.flatMap((w) => w?.totals || []));
    const axis = [0, 1, 2, 3, 4]
      .map((i) => {
        const time = left + (i * (right - left)) / 4;
        return `<span>${Number.isInteger(time) ? pad(Math.floor(time / 60)) + ':' + pad(time % 60) : ''}</span>`;
      })
      .join('');
    const now = new Date();
    const solo = items.length === 1;
    const rows = shown
      .map((d, i) => {
        const wave = waves[i];
        const marker = !sample && d.date === dateKey(now)
          ? nowLine(left, right, now.getHours() * 60 + now.getMinutes()) : '';
        return `<button class="rcWave" type="button" data-wave ${mark(d)} aria-keyshortcuts="ArrowLeft ArrowRight">
        ${solo ? '' : dayName(d)}<span class="rcWater" data-values="${wave ? wave.values.join(',') : ''}">
          ${wave ? water(wave.values, wave.totals, scale) : ''}${marker}</span>${solo && d.m ? '' : daySum(d)}
        <span class="rcProbeValue" aria-hidden="true"></span></button>`;
      })
      .join('');
    const hint = `<span class="rcProbeLabel" aria-live="polite">每 ${step} 分钟 · 左右键查看</span>`;
    return (
      monthly +
      section(solo ? active.stamp + ' 使用分布' : month ? '当天使用时段' : '每日使用时段', group(month ? '' : legend, hint)) +
      `<div class="rcWaves${month ? ' rcDayWave' : ''}"
        data-start="${left}" data-step="${step}" data-count="${(right - left) / step}" data-app="${!!key}">
        ${rows}<div class="rcWave rcAxes"><span>${axis}</span></div></div>`
    );
  }
  function group(a, b) {
    return `<span class="rcGroup">${a}<span>${b}</span></span>`;
  }

  function orbit() {
    // 单日只有 0 或 1 天，按实际用时着色。跨日才按出现天数比较同一钟点。
    const single = period === 'day';
    const hourly = single ? bins(active, active.rows, 60) : null;
    const counts = Array(24).fill(0);
    if (!single) {
      for (const d of items)
        if (d.volume) {
          bins(d, d.rows, 60).forEach((v, h) => {
            if (v) counts[h]++;
          });
        }
    }
    const levels = hourly || counts;
    const peak = Math.max(...levels);
    const latest = !sample && active.date === today() && active.rows.at(-1);
    const h = Number.isInteger(hour) && hour >= 0 && hour < 24 ? hour
      : latest ? Math.floor(active.clock.wallMinute(lastInstant(latest)) / 60) : levels.indexOf(peak);
    const xy = (t, r) => {
      const a = Math.PI * 2 * t;
      return (160 + Math.sin(a) * r).toFixed(2) + ' ' + (160 - Math.cos(a) * r).toFixed(2);
    };
    function arc(a, b, r) {
      if (b - a >= 1) return arc(a, a + 0.5, r) + arc(a + 0.5, b, r);
      return `M${xy(a, r)}A${r} ${r} 0 ${+(b - a > 0.5)} 1 ${xy(b, r)}`;
    }
    // 日轨保持真实经过时间。局部时钟拨快或拨慢时，外圈钟点随当日刻度分段。
    function dial() {
      const len = active.clock.dayMinutes;
      const arcs = (rows, radius) => rows.map((r) => arc(r.s / len, r.e / len, radius)).join('');
      let ticks = '',
        numbers = '',
        ring = single
          ? `<path stroke="var(--c2)" opacity=".68" stroke-width="18" d="${arcs(active.allRows, 118)}"/>`
          : '';
      for (let n = 0; n < 24; n++) {
        for (const [a, b] of active.clock.period([60 * n, 60 * (n + 1)])) {
          if (!single && counts[n]) {
            const shade = 0.22 + (counts[n] * 0.78) / peak;
            const dx = Math.min((b - a) / 4, 2);
            ring += `<path stroke="var(--c2)" opacity="${shade}" stroke-width="18" d="${arc((a + dx) / len, (b - dx) / len, 118)}"/>`;
          }
          if (n === h)
            ring += `<path class="rcSelectedHour" pathLength="1" stroke="var(--accent)" stroke-width="3" d="${arc(a / len, b / len, 131)}"/>`;
          ticks += `M${xy(a / len, 134)}L${xy(a / len, n % 3 ? 137 : 141)}`;
          if (n % 3 === 0) {
            const [x, y] = xy(a / len, 151).split(' ');
            numbers += `<text x="${x}" y="${y}" dy=".36em" text-anchor="middle">${pad(n)}</text>`;
          }
        }
      }
      return `<svg class="rcDial" viewBox="0 0 320 320" aria-hidden="true">
        <circle cx="160" cy="160" r="77" fill="var(--rcWash)"/>
        <g fill="none">
          <path d="${ticks}" stroke="var(--muted)" stroke-width="1"/>
          <circle cx="160" cy="160" r="118" stroke="var(--soft)" stroke-width="18"/>${ring}
          <circle cx="160" cy="160" r="93" stroke="var(--soft)" stroke-width="14"/>
          <path d="${arcs(active.rows, 93)}" stroke="var(--accent)" stroke-width="14"/>
        </g>${numbers}</svg>`;
    }
    const hourLabel = (n) => pad(n) + ':00 – ' + pad(n + 1) + ':00';
    const controls = () => levels.map((level, n) => {
      const value = hourly ? (level ? exactDuration(level) : '无记录') : level + ' 天有记录';
      const hint = hourLabel(n) + ' · ' + value;
      return `<button type="button" aria-pressed="${n === h}" data-hour="${n}" style="--weight:${level ? Math.round((level * 39) / peak) : 0}%"
        aria-label="${hint}" title="${hint}">${pad(n)}</button>`;
    }).join('');
    if (hourly) {
      const { m, at } = sliceAt(active, active.rows, [h * 60, (h + 1) * 60]);
      const legend = '<span class="rcOuterKey">外圈 · 全部应用</span><span class="rcInnerKey">内圈 · 所选应用</span>';
      const action = at != null
        ? `<button type="button" class="rcSpot forward" ${spot(active, at)}>回看该时段</button>`
        : m ? '<span>估算</span>' : '';
      return section('每小时用时', legend) + `<div class="rcPlanet">
        <div class="rcFace">${dial()}<div>
          <span>${hourLabel(h)}</span>
          <span class="rcValue" aria-live="polite">${m ? exactDuration(m) : '无记录'}</span>
        </div></div>
        <div class="rcFreq"><div class="rcHours" role="group" aria-label="按小时查看用时">${controls()}</div>
          <div class="rcHourNote">颜色越深，用时越长${action}</div>
        </div></div>`;
    }
    const reading =
      key && !active.empty ? (active.volume ? duration(active.volume) : '未出现') : esc(amount(active));
    const face = `<div class="rcFace">${dial()}<div><span>${label(active)}</span>
      <span class="rcValue">${reading}</span>${key ? '<span>应用用时</span>' : ''}</div></div>`;
    const dates = month
      ? `<div class="rcDateStrip">${items.map((d) => `<button type="button" data-strip ${mark(d)}>${+d.date.slice(8)}</button>`).join('')}</div>`
      : `<div class="rcSatellites" role="group" aria-label="每日合计用时">${items
          .map((d) => `<button type="button" class="rcMini" data-mini ${mark(d)}>${dayName(d)}${daySum(d)}</button>`)
          .join('')}</div>`;
    const ringKey = '<span class="rcOuterKey">外圈 · 使用天数</span><span class="rcInnerKey">内圈 · 当天时段</span>';
    const hourHeading = section(hourLabel(h), counts[h] + ' 天有记录');
    const hits = items
      .map((d) => {
        if (!d.volume) return '';
        const { m, at } = sliceAt(d, d.rows, [h * 60, (h + 1) * 60]);
        if (!m) return '';
        const hint = esc(d.date + ' ' + d.weekday + ' · ' + pad(h) + ' 点用时 ' + exactDuration(m));
        const entry =
          at == null
            ? '<span>估算</span>'
            : `<button class="rcSpot forward" type="button" ${spot(d, at)}>回看</button>`;
        return `<div class="rcHit"><button type="button" data-day="${esc(d.date)}" aria-pressed="${d === active}"
        aria-label="${hint}" title="${hint}">${dayName(d)}<b>${duration(m)}</b></button>${entry}</div>`;
      })
      .join('');
    const matches = `<div class="rcHits" data-scroll-id="hour-${h}" role="group" aria-label="${pad(h)} 点有记录的日期">
      ${hits || '<span class="rcNoHits">这个钟点未见记录</span>'}</div>`;
    if (trend) {
      const peakHour = counts.indexOf(peak);
      const frequent = peak
        ? `${pad(peakHour)} 点 · ${peak} 天有记录${counts.filter((n) => n === peak).length > 1 ? '（并列最多）' : '（最多）'}`
        : '没有可比较的钟点';
      const chart = counts
        .map(
          (count, n) =>
            `<button type="button" data-hour="${n}" aria-pressed="${n === h}"
          aria-label="${pad(n)} 点，${count} 天有记录" title="${hourLabel(n)} · ${count} 天">
          <span><i style="height:${peak ? (count * 100) / peak : 0}%" data-days="${count}"></i></span>${pad(n)}</button>`,
        )
        .join('');
      const summary = peak
        ? `<button class="forward" type="button" data-peak="${peakHour}">${frequent}</button>`
        : frequent;
      return (
        `<div class="trHourStrip">${section(key ? '所选应用 · 各时段使用天数' : '各时段使用天数', summary)}
        <div class="rcHours" role="group" aria-label="按小时查看出现天数">${chart}</div></div>
        <div class="trOrbital"><div>${face}<p>${ringKey}</p></div>
        <div class="trOccurrences">${hourHeading}${matches}</div></div>${dates}`
      );
    }
    return section('各时段使用天数', ringKey) +
      `<div class="rcPlanet">${face}<div class="rcFreq">${hourHeading}
        <div class="rcHours" role="group" aria-label="按小时查看出现天数">${controls()}</div></div></div>` +
      matches + dates;
  }

  function mosaic() {
    // 按累计分钟二分矩形。过小的矩形退回带独立文字栏的比例条，不能放大短片段。
    function partition(list, x, y, w, h) {
      if (list.length === 1) return [{ d: list[0], x, y, w, h }];
      const total = list.reduce((n, d) => n + d.m, 0);
      let cut = 1,
        left = list[0].m;
      while (cut < list.length - 1 && left + list[cut].m / 2 < total / 2) left += list[cut++].m;
      const ratio = left / total;
      const splitX = w >= h * 0.62;
      const a = splitX ? w * ratio : w,
        b = splitX ? h : h * ratio;
      return partition(list.slice(0, cut), x, y, a, b).concat(
        partition(
          list.slice(cut),
          splitX ? x + a : x,
          splitX ? y : y + b,
          splitX ? w - a : w,
          splitX ? h : h - b,
        ),
      );
    }
    function tiles(group, single = false) {
      const used = group.filter((d) => d.m > 0).sort((a, b) => b.m - a.m);
      const boxes = used.length ? partition(used, 0, 0, 100, 100) : [];
      const fits =
        boxes.length > (single ? 1 : 0) && boxes.every((b) => b.w >= 12 && b.h >= (b.w < 17 ? 32 : 23));
      const link = (d) => (single ? (d.at == null ? 'disabled' : spot(active, d.at)) : mark(d));
      const caption = (d) =>
        single
          ? `<span class="rcDate">${d.title} <small>${d.m ? percent(d.m, active.m) : ''}</small></span>`
          : dayName(d);
      const value = (d) => (single && !d.m ? '<span class="rcValue rcNote">—</span>' : daySum(d));
      const map = fits
        ? `<div class="rcMap">${boxes
            .map(
              ({ d, x, y, w, h }, i) =>
                `<button type="button" class="rcTile" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%;--tone:${color(i)}" ${link(d)}>
          <span>${sunPatterns.forApp(key, i)}${caption(d)}${value(d)}</span></button>`,
            )
            .join('')}</div>`
        : '';
      const base = single ? active.m : used[0]?.m || 1;
      const bars = group
        .map(
          (d) =>
            `<button type="button" class="rcStack${d.m ? ' rcUsed' : ''}" ${link(d)}>${caption(d)}
          <span class="rcBand"><i style="width:${(d.m * 100) / base}%;background:${single && d.m ? color(used.indexOf(d)) : 'var(--c0)'}"></i></span>${value(d)}</button>`,
        )
        .join('');
      return map + `<div class="rcBars">${bars}</div>`;
    }
    if (period === 'day') {
      const head = section(chosen + ' · 时段份额', active.m ? '占所选时段用时' : esc(amount(active)));
      if (!active.m) return head;
      const phases = periods.slice(1).map((interval, i) => ({
        title: partNames[i + 1],
        ...sliceAt(active, active.rows, interval),
      }));
      return head + tiles(phases, true);
    }
    return (
      section(chosen + ' · 每日份额', month ? '每周独立显示' : '按所选应用用时') +
      (month
        ? rangeWeeks(items, true)
            .map((week) => {
              const end = week.length === 1 ? '' : ' – ' + week.at(-1).stamp;
              const sum = week.reduce((ms, d) => ms + Math.round(d.m * 60000), 0) / 60000;
              return `<details class="rcWeek" ${week.includes(active) ? 'open' : ''}><summary>${week[0].stamp}${end}
          <span>${sum ? duration(sum) : '—'}</span></summary>${tiles(week)}</details>`;
            })
            .join('')
        : tiles(items))
    );
  }
  const content = { a: tide, c: orbit, d: mosaic }[view]();
  return `<section class="rangeCharts${view === 'a' ? ' tide' : ''}" data-chart="${view}">${content}</section>`;
}

// 仅随当前波形保留临时读数。选日仍由页面负责，换图不残留游标。
const tideProbes = new WeakMap();
function bindRangeCharts(panel, { go, change }, onAction) {
  panel.onclick = (event) => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    const d = button.dataset;
    if ('openDay' in d) return go('overview');
    if ('spot' in d) return go('review', { date: d.spot, focus: { date: d.spot, at: +d.minute } });
    if ('day' in d) return change({ date: d.day, focus: null });
    if ('hour' in d) return change({ hour: +d.hour });
    return onAction(d);
  };
  const host = panel.querySelector('.rcWaves');
  if (!host) return;
  const label = panel.querySelector('.rcProbeLabel');
  const prompt = label.textContent;
  const { start, step, count, app } = host.dataset;
  const strips = Array.from(host.querySelectorAll('.rcWater'), (water) => ({
    water,
    values: water.dataset.values ? water.dataset.values.split(',').map(Number) : [],
    output: water.parentElement.querySelector('.rcProbeValue'),
    title: water.parentElement.title,
  }));
  let index = null;
  const time = (m) => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  function show(i) {
    const next = i == null ? null : Math.max(0, Math.min(count - 1, i));
    if (next === index) return;
    index = next;
    if (index == null) {
      host.removeAttribute('data-probing');
      label.textContent = prompt;
      for (const { water, title } of strips) water.parentElement.title = title;
      return;
    }
    const left = +start + index * step;
    const range = time(left) + ' – ' + time(left + +step);
    host.dataset.probing = '';
    host.style.setProperty('--rcCursor', ((index + 0.5) / count) * 100 + '%');
    let selected = '';
    for (const { values, water, output } of strips) {
      const row = water.parentElement;
      if (!values.length) continue;
      const text = values[index] ? exactDuration(values[index]) : '—';
      output.textContent = text;
      row.title = '';
      if (row.matches(':focus-visible')) selected = ' · ' + text;
    }
    label.textContent = (app === 'true' ? '所选应用 · ' : '') + range + selected;
  }
  let pinned = false;
  function pin(i) {
    pinned = i != null;
    show(i);
  }
  tideProbes.set(host, pin);
  function column(event) {
    const { left, width } = strips[0].water.getBoundingClientRect();
    const x = (event.clientX - left) / width;
    return x >= 0 && x <= 1 ? Math.floor(x * count) : null;
  }
  host.onpointermove = (event) => {
    if (!pinned && event.pointerType !== 'touch') show(column(event));
  };
  host.onclick = (event) => {
    const water = event.target.closest('.rcWater');
    if (!water || water.dataset.values === '' || !event.detail) return;
    const i = column(event);
    if (i == null) return;
    event.stopPropagation();
    const row = water.closest('button');
    if (row.getAttribute('aria-pressed') !== 'true') change({ date: row.dataset.day, focus: null });
    tideProbes.get(panel.querySelector('.rcWaves'))?.(i);
  };
  host.onpointerleave = host.onfocusout = () => {
    if (!pinned) show(null);
  };
  host.onkeydown = (event) => {
    const { key } = event;
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape'].includes(key)) return;
    event.preventDefault();
    if (key === 'Escape') return pin(null);
    if (key === 'Home') return show(0);
    if (key === 'End') return show(count - 1);
    const forward = key === 'ArrowRight';
    if (index != null) return show(index + (forward ? 1 : -1));
    const values = strips.find(({ water }) => water.parentElement === event.target)?.values || [];
    const hit = forward ? values.findIndex(Boolean) : values.findLastIndex(Boolean);
    show(hit < 0 ? (forward ? 0 : count - 1) : hit);
  };
}
