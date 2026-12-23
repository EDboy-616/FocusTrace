'use strict';

// 趋势与应用共用 workspace 的范围、筛选和选日。将总量和选日读数分开，避免换日重排图形。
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
  const daily = (d) => d.minutes ? duration(d.minutes) : esc(d.status || '无记录');
  const selected = key && apps.find((a) => a.key === key);
  const longest = days.reduce((best, d) => d.minutes > best.minutes ? d : best);
  const marked = (a) => `data-key="${esc(a.key)}" aria-pressed="${key === a.key}" title="${esc(name(a.key))}"`;
  const notes = rangeNotice(model, 'trNotes', key && !selected && '所选范围未见该应用');
  const pin = key
    ? `<button class="trPin" type="button" data-key="" title="取消突出显示" aria-label="取消突出显示 ${esc(name(key))}">${appLabel(key)}<span>×</span></button>`
    : '';
  const choose = (d, note = '') => {
    const hint = esc(short(d.date) + '　' + weekday(d.date) + ' · ' + (d.minutes ? exactDuration(d.minutes) : d.status) + note);
    return `data-day="${d.date}" aria-pressed="${d === current}" title="${hint}" aria-label="${hint}" ${d.status === '未来日期' ? 'disabled' : ''}`;
  };
  const top = apps.slice(0, apps.length > 5 ? 4 : 5);
  if (selected && !top.includes(selected)) top.push(selected);
  const slots = new Map(top.map((a, i) => [a.key, i]));
  const tone = (i) => i === top.length ? 'var(--sun-4)' : `var(--sun-${i})`;

  // 仅比较同一时段完整、相邻的两天，空缺和未同步读数不充当零用时。
  function difference(d) {
    const prior = days[days.indexOf(d) - 1];
    if (!prior?.minutes || !d.minutes || prior.note || d.note || prior.status || d.status) return null;
    return Math.round(d.minutes * 60000) - Math.round(prior.minutes * 60000);
  }
  function delta(ms) {
    if (ms == null) return '';
    return ms === 0 ? '与前日相同' : '比前日' + (ms > 0 ? '多 ' : '少 ') + duration(Math.abs(ms) / 60000);
  }
  const changed = days.reduce((best, d) => Math.abs(difference(d)) > Math.abs(difference(best)) ? d : best);
  const movement = difference(changed)
    ? `<button type="button" class="trChange" data-day="${changed.date}" aria-pressed="${changed === current}" title="定位变化最大的一天">变化最大 · ${short(changed.date)} ${delta(difference(changed))}</button>`
    : '';
  const summary = `<header class="trSummary">
    <div><span>${view === 'b' && !month ? '七日周报' : range + '累计'}${scope === '全天' ? '' : ' · ' + esc(scope)}</span><div class="big">${duration(minutes, true)}</div></div>
    <div><span>有记录天数</span><div class="big">${timeDigits(count)}天</div></div>
    <button type="button" class="trHigh" data-longest="${longest.date}"><span>用时最多　${short(longest.date)}</span><span class="big">${duration(longest.minutes, true)}</span></button>
  </header>`;

  // 手札保留按章查看应用的入口，其余主题共用当天分布和应用排行。
  function details() {
    const slices = periods.slice(1).map((part) => byRange(current.rows, current.clock.period(part)));
    const lengths = slices.map(total);
    const label = (a) => esc(name(a.key));
    function row(a, max, extra = '') {
      const color = view === 'd' ? tone(slots.get(a.key) ?? top.length) : 'var(--bar)';
      return `<button type="button" class="trRank" ${extra} ${marked(a)}>
        ${appLabel(a.key)}<b>${duration(a.m)}</b><span class="trMeter"><i style="width:${100 * a.m / max}%;background:${color}"></i></span></button>`;
    }
    const first = current.apps[0];
    const list = current.apps.map((a) => row(a, first.m)).join('');
    const distribution = lengths.map((m, i) => m
      ? `<i style="flex:${m};opacity:${[1, .68, .38][i]}"></i>` : '').join('');
    const tabs = lengths.map((m, i) => {
      const text = `<span>${partNames[i + 1]}</span><b>${m ? duration(m) : '—'}</b>`;
      return view === 'b' && m ? `<button type="button" data-chapter="${i}" aria-pressed="false">${text}</button>` : `<span>${text}</span>`;
    }).join('');
    const chapters = view !== 'b' ? '' : slices.map((rows, i) => {
      if (!rows.length) return '';
      const ranked = rank(rows);
      return `<div data-chapter-list="${i}" data-scroll-id="chapter-${date}-${i}" hidden>${ranked.map(a =>
        row(a, ranked[0].m, 'data-part-index="' + i + '"')).join('')}</div>`;
    }).join('');
    const share = first ? `<span title="${label(first)}">${label(first)} 占 ${esc(percent(first.m, current.minutes))}</span>` : '';
    return `<aside class="trReading${view === 'b' ? ' trOpened' : ''}">
      <div class="trDateline"><h2>${short(date)}<small>${weekday(date)}</small></h2>
        <button type="button" class="link forward" data-day-review ${current.minutes ? '' : 'disabled'}>回看当日</button></div>
      <div class="trDayTotal"><div class="big">${current.minutes ? duration(current.minutes, true) : daily(current)}</div><span>${delta(difference(current))}</span></div>
      <section class="trPeriods"><h3>时段分布<span>${current.rows.length} 条记录</span></h3>
        <div class="trDistribution">${distribution}</div><div class="trTabs">${tabs}</div></section>
      <section class="trDaily"><h3><b>当日应用</b>${share}</h3>
        <div data-daily-list data-scroll-id="rank-${date}">${list || `<p>${daily(current)}</p>`}</div>${chapters}</section>
      <div class="trActions"><button class="link forward" type="button" data-open-day>当天总览</button>
        <button class="link forward" type="button" data-app-page>应用详情</button></div>
    </aside>`;
  }

  function journal() {
    function entry(d) {
      const leading = key ? d.apps.find((a) => a.key === key) : d.apps[0];
      const lead = leading ? appLabel(leading.key) : d.minutes && key ? '未见该应用' : '—';
      return `<button class="trLine" type="button" ${choose(d, leading ? ' · ' + name(leading.key) + ' ' + duration(leading.m) : '')}>
        <span class="trFolio"><b>${pad(+d.date.slice(8))}</b>${weekday(d.date)}</span>
        <span class="trLead">${lead}</span><span class="trRule"><i style="width:${d.minutes * 100 / longest.minutes}%"></i></span><strong>${daily(d)}</strong></button>`;
    }
    const book = rangeWeeks(days, month).map((week, i) => {
      const columns = `<div class="trHeadings"><span>日期</span><span>${key ? '所选应用' : '用时最多的应用'}</span><span>用时分布</span><span>合计用时</span></div>`;
      const lines = columns + week.map(entry).join('');
      if (!month) return lines;
      const records = week.filter((d) => d.minutes);
      const sum = records.reduce((v, d) => v + Math.round(d.minutes * 60000), 0) / 60000;
      const span = +week[0].date.slice(8) + (week.length === 1 ? '' : ' – ' + +week.at(-1).date.slice(8)) + ' 日';
      return `<details class="trChapter" ${week.includes(current) ? 'open' : ''}>
        <summary>第${'一二三四五六'[i]}周　${span}<span>${records.length} 天有记录　${sum ? duration(sum) : '—'}</span></summary>${lines}</details>`;
    }).join('');
    return `<div class="trIndex" data-scroll-id="book-${days[0].date}">${book}</div>`;
  }

  function mosaic() {
    const parts = days.map(d => {
      const values = Array(top.length + 1).fill(0);
      for (const a of d.apps) values[slots.get(a.key) ?? top.length] += a.m;
      return values;
    });
    const focus = (d, i) => {
      const m = parts[i][slots.get(key)];
      return choose(d, selected && d.minutes ? ' · ' + name(key) + ' ' + (m ? exactDuration(m) : '未出现') : '');
    };
    const palette = (i) => selected && top[i] !== selected ? 'color-mix(in srgb,' + tone(i) + ' 26%,var(--bg))' : tone(i);
    const legend = top.map((a, i) =>
      `<button type="button" data-legend ${marked(a)}><i style="background:${tone(i)}"></i><span class="name">${esc(name(a.key))}</span></button>`
    ).join('') + (top.length < apps.length ? '<span><i style="background:var(--sun-4)"></i>其他应用</span>' : '');
    function calendar() {
      const cells = days.map((d, i) => {
        const layers = parts[i].map((n, j) => n ? `<i style="--fraction:${n * 100 / longest.minutes}%;height:var(--fraction);background:${palette(j)}"></i>` : '').join('');
        const offset = i === 0 ? 'style="grid-column:' + (new Date(d.date + 'T00:00:00Z').getUTCDay() || 7) + '"' : '';
        return `<button type="button" ${offset} ${focus(d, i)}>
          <span class="trDayNumber">${+d.date.slice(8)}</span>${d.status === '未来日期' ? '' : `<strong>${daily(d)}</strong><span class="trSegments">${layers}</span>`}</button>`;
      });
      return `<div class="trCalendar">${[...'一二三四五六日'].map(w => `<small>${w}</small>`).join('')}${cells.join('')}</div>`;
    }
    function area() {
      const step = [1, 2, 5, 10, 15, 30, 60, 120, 180, 240, 360, 480].find(n => n * 4 >= longest.minutes) || 720;
      const levels = Math.max(2, Math.ceil(longest.minutes / step));
      const x = (i) => i * 100 / (days.length - 1 || 1);
      const y = (m) => 100 - m * 100 / (step * levels);
      const total = days.map(d => d.minutes ? y(d.minutes) : null);
      const grids = Array.from({ length: levels + 1 }, (_, i) =>
        `<i class="trGrid" style="bottom:${i * 100 / levels}%"><span>${i ? duration(step * i) : '0'}</span></i>`).join('');
      // 所有层共用横向控制点，纵向缓入缓出，保证上下边界不相交。孤立日只画一个小截面。
      const layers = [];
      const low = days.map(() => 100);
      for (let j = 0; j <= top.length; j++) {
        const high = parts.map((v, i) => low[i] + y(v[j]) - 100);
        for (let i = 0; i < days.length; i++) {
          if (!days[i].minutes) continue;
          const start = i;
          while (days[i + 1]?.minutes) i++;
          let path = '';
          if (start === i) {
            const left = Math.max(0, x(i) - 1.6), right = Math.min(100, x(i) + 1.6);
            path = `M${left} ${high[i]} H${right} V${low[i]} H${left}`;
          } else {
            const edge = (values, a, b, inc) => {
              let line = `${x(a)} ${values[a]}`;
              for (let k = a; k !== b; k += inc) {
                const dx = (x(k + inc) - x(k)) / 3;
                line += ` C${x(k) + dx} ${values[k]} ${x(k + inc) - dx} ${values[k + inc]} ${x(k + inc)} ${values[k + inc]}`;
              }
              return line;
            };
            path = 'M' + edge(high, start, i, 1) + ' L' + edge(low, i, start, -1);
          }
          layers.push(`<path fill="${palette(j)}" d="${path}Z" stroke="var(--bg)" stroke-width="1.3" vector-effect="non-scaling-stroke"/>`);
        }
        low.splice(0, low.length, ...high);
      }
      const dates = days.map((d, i) => `<button type="button" style="--x:${x(i)}%" ${focus(d,i)}>
        <span>${+d.date.slice(5, 7)}/${+d.date.slice(8)} <small>${weekday(d.date)}</small></span></button>`).join('');
      const i = days.indexOf(current);
      const point = current.minutes ? `<span class="trPoint" data-index="${i}" style="left:${x(i)}%;top:${total[i]}%"><strong>${daily(current)}</strong></span>` : '';
      return `<div class="trColumns"><div class="trPlot" data-line="${total.map(v => v ?? '-').join(',')}">${grids}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><g class="trSegments">${layers.join('')}</g></svg>
        ${dates}${point}</div></div>`;
    }
    return `<section class="trComposition"><h3>每日用时构成<span>按应用堆叠</span></h3>${month ? calendar() : area()}
      <div class="trLegend">${legend}</div></section>`;
  }

  // 七日图与整月图保持各自的刻度。累计应用始终可筛选，包括所选日没有出现的应用。
  const names = { a: 'trSea tide', b: 'trBook', c: 'trStars', d: 'trSun' };
  const graph = view === 'b' ? journal() : view === 'd' ? mosaic() :
    rangeCharts({ view, days, date, period, hour, key, trend: true });
  const extras = view === 'd' || view === 'c';
  function otherLists() {
    const frequency = new Map();
    if (view === 'c') for (const d of days) for (const a of d.apps) frequency.set(a.key, 1 + (frequency.get(a.key) || 0));
    const list = view === 'c' ? apps.slice().sort((a, b) => frequency.get(b.key) - frequency.get(a.key)) : apps;
    const read = new Map(current.apps.map(a => [a.key, a.m]));
    return `<section class="trExtra trSightings" hidden><h3>${view === 'c' ? '应用使用天数' : '应用用时'}<span>${short(date)}　 / 　区间累计</span></h3>
      <div data-scroll-id="sightings">${list.map(a => `<button type="button" ${marked(a)}>${appLabel(a.key)}
        <span>${read.has(a.key) ? duration(read.get(a.key)) : '—'}</span>
        <b>${view === 'c' ? frequency.get(a.key) + ' 天' : duration(a.m)}</b></button>`).join('')}</div></section>`;
  }
  const old = panel.querySelector?.('.trends')?.dataset;
  const tab = old?.skin === view ? old.mode : '';
  const tick = old?.skin === view && old.range === days[0].date && old.period === period &&
    old.date !== date && root.dataset.motion !== 'reduce' && panel.animate
    ? panel.querySelector('.trDayTick')?.getBoundingClientRect() : null;
  const before = tick?.width && view === 'd' && !month ? plottedDay(panel) : null;
  const rings = tick?.width && view === 'c' && !month
    ? Array.from(panel.querySelectorAll('[data-arc-day]'), ring => getComputedStyle(ring).color) : null;
  const overlay = extras ? `<button type="button" class="trMenu" data-extra="apps" aria-pressed="false">${view === 'c' ? '应用使用天数' : '全部应用'}</button>` : '';
  const hourly = view === 'c' ? '<button class="trMenu" data-extra="hours" type="button" aria-pressed="false">按小时查看</button>' : '';
  panel.innerHTML = `<div class="trends" data-skin="${view}" data-range="${days[0].date}" data-period="${period}" data-date="${date}">${notes}<div class="${names[view]}">
    <div class="trGraphic">${summary}<div class="trTools">${movement}${pin}${overlay}${hourly}</div>
      ${graph}${extras ? otherLists() : ''}</div>${details()}</div></div>`;
  function extra(mode) {
    const host = panel.querySelector('.trends');
    host.dataset.mode = mode || '';
    for (const control of host.querySelectorAll('[data-extra]')) {
      control.setAttribute('aria-pressed', control.dataset.extra === mode);
    }
    const details = host.querySelector('.trExtra');
    if (details) details.hidden = mode !== 'apps';
    const hours = host.querySelector('.trHourStrip');
    if (hours) hours.hidden = mode !== 'hours';
  }
  if (tab && extras) extra(tab);
  const index = panel.querySelector?.('.trIndex');
  const chosen = index?.querySelector?.('.trLine[aria-pressed=true]');
  if (chosen && index.scrollHeight > index.clientHeight)
    restoreScroll(index, index.scrollTop + chosen.getBoundingClientRect().top -
      index.getBoundingClientRect().top - (index.clientHeight - chosen.offsetHeight) / 2);
  const tr = panel.querySelector?.('.trends');
  if (tr?.isConnected) bindTrendDates(tr, view, month, change, tick);
  if (tr) tr.onkeydown = e => {
    if (e.key === 'Escape' && tr.dataset.mode && !e.defaultPrevented) {
      e.preventDefault();
      const trigger = tr.querySelector('[data-extra][aria-pressed=true]');
      extra('');
      trigger?.focus({ preventScroll: true });
    }
  };
  bindRangeCharts(panel, { go, change }, (d) => {
    if ('dayReview' in d) return go('review', { key: '', focus: null });
    if ('appPage' in d) return go('apps');
    if ('longest' in d && d.longest !== date) return change({ date: d.longest, focus: null });
    if ('peak' in d && +d.peak !== hour) return change({ hour: +d.peak });
    if ('extra' in d) return extra(tr.dataset.mode === d.extra ? '' : d.extra);
    if ('chapter' in d) {
      const buttons = tr.querySelectorAll('[data-chapter]');
      const section = tr.querySelector('[data-chapter-list="' + d.chapter + '"]');
      const open = section.hidden;
      for (const button of buttons) button.setAttribute('aria-pressed', open && button.dataset.chapter === d.chapter);
      for (const list of tr.querySelectorAll('[data-chapter-list]')) list.hidden = !open || list !== section;
      tr.querySelector('[data-daily-list]').hidden = open;
      tr.querySelector('.trDaily h3 b').textContent = open ? partNames[+d.chapter + 1] + '应用' : '当日应用';
      const caption = tr.querySelector('.trDaily h3 span');
      if (caption) caption.hidden = open;
      return;
    }
    if ('key' in d) {
      if (tr.dataset?.mode === 'apps') extra('');
      return change({ key: d.key === key ? '' : d.key, focus: null });
    }
  });
  if (root.dataset.motion === 'reduce' || !panel.animate) return;
  if (rings) {
    panel.querySelectorAll('[data-arc-day]').forEach((ring, i) => {
      const color = getComputedStyle(ring).color;
      if (rings[i] && rings[i] !== color) ring.animate({ color: [rings[i], color] }, dateGlide);
    });
  }
  if (before != null) moveDateDot(panel, before);
}

const dateGlide = { id: 'timetrace', duration: 184, easing: 'cubic-bezier(.2,.77,.19,1)' };

// 只跟随主图中的日期刻度。排行榜、变化摘要和波形内的小时探针仍用原有交互。
function bindTrendDates(tr, skin, month, change, before) {
  const [button, label, hot = button] = {
    d: month ? ['.trCalendar button', '.trDayNumber'] : ['.trPlot button', 'span', '.trPlot button > span'],
    a: month ? ['.rcPoints button'] : ['.rcWaves button', '.rcDate', '.rcWave .rcDate'],
    b: ['.trLine', '.trFolio b', '.trLine .trFolio'],
    c: month ? ['.rcDateStrip button'] : ['.rcMini', null, '.rcMini, [data-ring-day] :is(text,rect)'],
  }[skin];
  const active = tr.querySelector(button + '[aria-pressed=true]');
  if (!active) return;
  const tick = document.createElement('span');
  tick.className = 'trDayTick';
  tick.setAttribute('aria-hidden', 'true');
  (label ? active.querySelector(label) : active).append(tick);
  // 重绘之后 workspace 还会恢复手札展开状态和滚动位置，等这一轮完成才测量落点。
  if (before?.width) queueMicrotask(() => {
    if (!tick.isConnected || root.dataset.motion === 'reduce') return;
    const end = tick.getBoundingClientRect();
    if (!end.width) return;
    const x = before.left - end.left + (before.width - end.width) / 2;
    const y = before.top - end.top + (before.height - end.height) / 2;
    if (Math.abs(x) + Math.abs(y) > .5)
      tick.animate({ translate: [x + 'px ' + y + 'px', '0px 0px'] }, dateGlide);
  });

  // 不用 pointerenter。DOM 替换、滚动和章节展开都不应让静止指针触发下一次选日。
  let pending, timer;
  function cancel() {
    clearTimeout(timer);
    pending = undefined;
  }
  tr.onpointermove = e => {
    if (e.pointerType !== 'mouse' || e.buttons) return cancel();
    const target = e.target.closest(hot)?.closest('button,[data-ring-day]');
    if (target === pending) return;
    cancel();
    if (!target || target.disabled || target.getAttribute('aria-pressed') === 'true') return;
    pending = target;
    timer = setTimeout(() => {
      pending = undefined;
      if (tr.isConnected && !document.hidden && target.matches(':hover') && !document.querySelector('dialog[open]'))
        change({ date: target.dataset.day ?? target.dataset.ringDay, focus: null });
    }, 75);
  };
  tr.onpointerleave = tr.onpointerdown = tr.onpointercancel = cancel;
  tr.addEventListener('wheel', cancel, { passive:true });

  tr.addEventListener('keydown', e => {
    cancel();
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const from = e.target.closest(button);
    if (!from || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
    const days = [...tr.querySelectorAll(button + ':enabled')];
    const step = month && (skin === 'd' || skin === 'c')
      ? getComputedStyle(from.parentElement).gridTemplateColumns.split(' ').length : 1;
    const i = days.indexOf(from);
    const next = days[{ ArrowLeft:i-1, ArrowRight:i+1, ArrowUp:i-step, ArrowDown:i+step, Home:0, End:days.length-1 }[e.key]];
    e.preventDefault();
    if (!next || next === from) return;
    // 复用按钮点击路径。重绘后重新取得目标，不能将焦点留给已脱离页面的按钮。
    const panel = tr.parentElement, date = next.dataset.day;
    next.click();
    const replacement = panel.querySelector(button + '[data-day="' + date + '"]');
    replacement?.focus({ preventScroll: true });
    replacement?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  });
}

// 快速折返时，读正在滑动的真实位置，避免从上次尚未到达的终点起跳。
function plottedDay(panel) {
  const dot = panel.querySelector('.trPoint');
  if (!dot) return null;
  const plot = dot.parentElement.getBoundingClientRect();
  const at = dot.getBoundingClientRect();
  const last = dot.parentElement.dataset.line.split(',').length - 1;
  if (!plot.width) return null;
  const index = Math.max(0, Math.min(last, (at.left + at.width/2 - plot.left) * last / plot.width));
  return Math.abs(index - Math.round(index)) < .001 ? Math.round(index) : index;
}

// 顶线三次曲线的横向参数是线性的。相邻日期之间沿同一条曲线取样，不穿过断线。
function moveDateDot(panel, start) {
  const dot = panel.querySelector('.trPoint');
  if (!dot || !dot.animate || Math.abs(+dot.dataset.index - start) < .001) return;
  const values = dot.parentElement.dataset.line.split(',').map(v => v ? Number(v) : NaN);
  const end = +dot.dataset.index;
  const segment = values.slice(Math.floor(Math.min(start, end)), Math.ceil(Math.max(start, end)) + 1);
  if (segment.some(Number.isNaN)) return dot.animate({opacity:[0,1]}, dateGlide);
  const count = Math.ceil(Math.abs(start - end) * 12);
  const frames = Array.from({length:count + 1}, (_, i) => {
    const n = i === count ? end : start + (end - start) * i / count, k = Math.floor(n), t = n - k;
    const y = values[k] + (t ? (values[k+1] - values[k]) * t*t*(3-2*t) : 0);
    return {left:n * 100 / (values.length-1) + '%', top:y + '%'};
  });
  dot.animate(frames, dateGlide);
  dot.firstElementChild.animate({opacity:[0,1]}, {...dateGlide, delay:102, duration:82, fill:'backwards'});
}
