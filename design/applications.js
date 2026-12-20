'use strict';

// 所选应用的统计始终取整个范围。选日只改变图上的定位和明细，不改累计用时。
function showApplications(panel, { state, model, selectedDay: day, scope, go, change }) {
  if (!model.apps.length) {
    panel.innerHTML = emptyRange(model);
    panel.onclick = null;
    return;
  }
  const { short, weekday } = periodData;
  const query = panel.querySelector('#findProgram')?.value || '';
  const offsets = new Map(
    [...panel.querySelectorAll('.programList, .apDates')].map((el) => [el.className, el.scrollLeft]),
  );
  state.key ||= model.apps[0].key;
  const { key, period } = state;
  const amount = (d) => rangeMinutes(d, key);
  const used = amount(model);
  const usedDays = model.days.filter((d) => amount(d));
  const single = period === 'day';
  const rows = day.rows.filter((r) => r.key === key);
  const totalDay = total(rows);
  const dayValue = totalDay ? duration(totalDay) : day.status || '未见该应用';
  const title = esc(name(key));
  const tone = (i) => view === 'd' && i >= 4 ? 'var(--ap-tone-' + (i - 4) % 5 + ')' : color(i);
  const share = used ? esc(percent(used, model.minutes)) : '—';
  // 周、月里选中的某一天可能没有该应用。回看时定位到范围内最近的有记录日。
  const browseDay = totalDay ? day : usedDays.at(-1);
  const browse = `<button class="link forward" data-browse ${browseDay ? '' : 'disabled'}
    title="${browseDay ? '回看' + short(browseDay.date) + '的' + title + '记录' : '所选范围内没有记录'}">回看此应用</button>`;
  const scopeText = [];
  if (!single) scopeText.push(period === 'week' ? '近 7 天累计' : '月内累计', '使用 ' + usedDays.length + ' 天');
  if (scope !== '全天') scopeText.push(esc(scope));
  if (used) scopeText.push(view === 'd' ? '占全部应用用时' : '占总用时 ' + share);
  const facts = `<p class="apFacts">${scopeText.map((x) => `<span>${x}</span>`).join('')}</p>`;
  const value = `<div class="big apValue" title="${used ? exactDuration(used) : ''}">${used ? duration(used, true) : '—'}</div>`;
  const heading = `<h2>${icon(key)}<span title="${title}">${title}</span></h2>`;

  function notices() {
    const messages = [];
    const failed = model.days.filter((d) => d.status === '读取失败').map((d) => short(d.date));
    const pending = model.days.filter((d) => d.note).map((d) => short(d.date) + ' ' + d.note);
    if (model.estimated) messages.push('全部用时含估算 ' + exactDuration(model.estimated));
    if (pending.length) messages.push(pending.join('　'));
    if (failed.length) messages.push('仅含已读取日期 · ' + failed.join('、') + ' 读取失败');
    if (!used) messages.push('所选范围内没有这个应用的记录，可以改选其他应用。');
    return messages.length ? `<p class="reportNotice">${messages.join('　')}</p>` : '';
  }

  function strip(content, label) {
    const turn = (step) => `<button data-turn="${step}" aria-label="${step < 0 ? '上一组' : '下一组'}${label}" hidden></button>`;
    return `<div class="apScroll">${turn(-1)}${content}${turn(1)}</div>`;
  }

  function programs(label) {
    const entries = model.apps.map((a, i) => {
      const text = esc(name(a.key));
      const hint = text + ' · ' + exactDuration(a.m) + ' · ' + esc(percent(a.m, model.minutes));
      const mark = view === 'b' ? `<small>${pad(i + 1)}</small>` : icon(a.key);
      return `<button class="apProgram" data-program data-key="${esc(a.key)}" aria-pressed="${a.key === key}" title="${hint}" style="--tone:${tone(i)}">
        ${mark}<span class="name">${text}</span><span>${duration(a.m)}</span></button>`;
    });
    const list = `<div class="programList" data-scroll-id="apps-${view}">${entries.join('')}
      <span class="muted" id="noProgram" role="status" hidden>没有匹配的应用</span></div>`;
    return `<div class="apIndex">
      <div class="apSearch"><h3>${label} <small id="programCount">${model.apps.length}</small></h3>
        <input id="findProgram" type="search" autocomplete="off" aria-label="搜索应用" placeholder="搜索名称或进程" value="${esc(query)}"></div>
      ${view === 'a' ? strip(list, '应用') : list}</div>`;
  }

  function dates() {
    if (single) return '';
    const entries = model.days.filter((d) => d.status !== '未来日期').map((d) => {
      const m = amount(d);
      const text = m ? duration(m) : d.status || '未见该应用';
      const label = short(d.date) + ' ' + weekday(d.date) + ' · ' + (m ? exactDuration(m) : text);
      return `<button data-day="${d.date}" aria-pressed="${day.date === d.date}"
        title="${label}" aria-label="${label}"><span>${short(d.date)}</span><b>${text}</b></button>`;
    });
    return strip(`<div class="apDates" role="group" aria-label="选择日期">${entries.join('')}</div>`, '日期');
  }

  // 片段已扣除空闲，回看时按原记录编号和真实起点定位。手札只展示前后应用，不读取窗口标题。
  function record(r) {
    const time = day.clock.label(r.s, 'seconds') + ' – ' + day.clock.label(r.e, 'seconds');
    const length = exactDuration(r.e - r.s) + (r.estimated ? ' · 估算' : '');
    let detail = '';
    if (view === 'b') {
      const before = day.original[r.index - 1],
        after = day.original[r.index + 1];
      const neighbor = (item, label) => (item ? `<span><em>${label}</em>${esc(name(item.key))}</span>` : '');
      detail = `<span class="apContext">${neighbor(before, '前一条')}${neighbor(after, '后一条')}</span>`;
    }
    if (view === 'd') {
      const ratio = elapsedMs(r) / Math.round(totalDay * 60000);
      detail = `<span class="apMeasure"><i style="width:${ratio * 100}%"></i></span>`;
    }
    return `<button class="apRecord" data-record="${r.index}" data-at="${r.s}" data-stop="${r.e}" title="回看这条记录和前后应用">
      <time>${time}</time><b>${length}</b>${detail}<span class="apRead forward">回看</span></button>`;
  }

  function picked(body) {
    const title = single ? '使用记录' : short(day.date) + '　' + weekday(day.date);
    const count = rows.length + ' 条';
    const selected = `<div class="apDateTitle"><h3>${title}</h3>
      ${single ? '' : `<strong>${dayValue}</strong>`}${rows.length ? `<small>${count}</small>` : ''}
      <button class="link forward" data-open-day>当天总览</button></div>`;
    return `<section class="pickedDay">${selected}${rows.length ? body : ''}</section>`;
  }
  // 保持从早到晚的原始顺序，只让今天可滚动的明细默认贴到末条。
  const live = !sample && day.date === today();
  const records = (items = rows, id = 'entries') =>
    `<div class="apRecords" data-scroll-id="${id}"${live ? ' data-follow-latest' : ''}>${items.map(record).join('')}</div>`;
  const chart = (days = model.days, mode = period) =>
    rangeCharts({ view, days, date: day.date, period: mode, key, hour: state.hour });

  function tide() {
    // 仅在这个视图按当地时段拆开跨章片段；共同的起止边界保证三段之和等于当日用时。
    const parts = periods.slice(1).map((wall, i) => {
      const pieces = byRange(rows, day.clock.period(wall));
      if (!pieces.length) return '';
      return `<section><h4>${partNames[i + 1]}${pieces.length > 1 ? ` <span>${duration(total(pieces))}</span>` : ''}</h4>
        ${records(pieces, 'phase-' + i)}</section>`;
    });
    return `${programs('应用')}
      <div class="apSurf tide"><div class="apCoast">${heading}${value}${facts}${browse}</div>
        ${chart([day], 'day')}</div>${dates()}
      ${picked(`<div class="apPhases">${parts.join('')}</div>`)}`;
  }

  const mast = `<div class="apMast"><div>${heading}${facts}</div>${value}${browse}</div>`;
  function journal() {
    return `${mast}
      ${programs('应用索引')}
      <article class="apArticle">
        <div class="apMargin"><div class="apStamp"><span>${+day.date.slice(5, 7)} 月</span>
          <b>${day.date.slice(8)}</b><span>${weekday(day.date)}</span></div><h3>前后应用</h3></div>
        <div>${dates()}${picked(records())}</div>
      </article>`;
  }

  function orbit() {
    return `${programs('应用')}<div class="apSky">
      ${mast}
      ${chart()}${picked(records())}</div>`;
  }

  function mosaic() {
    // 所有应用按同一分母分配宽度。搜索只过滤下方的应用名，不重算色块。
    const band = model.apps.map((a, i) => {
      const hint = esc(name(a.key)) + ' · ' + esc(percent(a.m, model.minutes)) + ' · ' + exactDuration(a.m);
      return `<button data-key="${esc(a.key)}" data-share tabindex="-1" aria-label="${hint}" title="${hint}"
        aria-pressed="${key === a.key}" style="width:${(100 * a.m) / model.minutes}%;--tone:${tone(i)}">${key === a.key ? sunPatterns.forApp(a.key) : ''}</button>`;
    });
    return `<div class="apPalette">
      <div class="apRatio">${heading}<div><strong title="占同期全部应用">${share}</strong>${value}</div>${facts}${browse}</div>
      <div><div class="apRibbon" role="group" aria-label="各应用用时份额">${band.join('')}</div>
        ${programs('全部应用')}</div></div>
      <div class="apBreakdown">${chart()}${picked(records())}</div>`;
  }

  panel.innerHTML = `<div class="apPage">${notices()}<div class="apLayout ap-${view}">${{ a: tide, b: journal, c: orbit, d: mosaic }[view]()}</div></div>`;
  // 用户已经向上浏览时，workspace 会在重绘后恢复原位置。
  for (const list of panel.querySelectorAll('[data-follow-latest]')) restoreScroll(list, list.scrollHeight);
  const input = panel.querySelector('#findProgram');
  const index = panel.querySelector('.programList');
  function search() {
    const needle = input.value.trim().toLowerCase();
    let found = 0;
    for (const button of index.querySelectorAll('[data-key]')) {
      const k = button.dataset.key;
      button.hidden = !(name(k) + ' ' + k + '.exe').toLowerCase().includes(needle);
      if (!button.hidden) found++;
    }
    panel.querySelector('#programCount').textContent = needle ? found + ' / ' + model.apps.length : model.apps.length;
    panel.querySelector('#noProgram').hidden = found > 0 || !needle;
  }
  const reveal = (list) =>
    list
      .querySelector('[aria-pressed=true]:not([hidden])')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
  search();
  input.oninput = () => {
    search();
    index.scrollTo(0, 0);
    if (!input.value.trim() && view !== 'a') reveal(index);
  };
  input.onkeydown = (event) => {
    if (event.isComposing) return;
    const first = index.querySelector('button:not([hidden])');
    if (event.key === 'Enter') first?.click();
    if (event.key === 'ArrowDown' && first) {
      event.preventDefault();
      first.focus();
    }
  };
  // 重新绘制时保持横条位置，尤其不能把刚点击的左侧日期突然移到右边。
  for (const list of panel.querySelectorAll('.programList, .apDates')) {
    list.onkeydown = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const buttons = [...list.querySelectorAll('button:not([hidden],:disabled)')];
      const i = buttons.indexOf(e.target);
      const columns = getComputedStyle(list).gridTemplateColumns.split(' ').length;
      const next = {
        ArrowLeft: i - 1,
        ArrowUp: i - columns,
        ArrowRight: i + 1,
        ArrowDown: i + columns,
        Home: 0,
        End: buttons.length - 1,
      }[e.key];
      if (next == null) return;
      e.preventDefault();
      buttons[next]?.focus();
    };
    if (!list.matches('.apDates, .ap-a .programList')) {
      reveal(list);
      continue;
    }
    const strip = list.parentElement;
    const controls = strip.querySelectorAll('[data-turn]');
    function slotWidth() {
      const item = list.querySelector('button:not([hidden])');
      return item ? item.getBoundingClientRect().width + parseFloat(getComputedStyle(list).columnGap) : 0;
    }
    function fitStrip(left = list.scrollLeft) {
      // 按整项翻动，避免两侧只露出半个日期或被截断的应用名。
      const rem = parseFloat(getComputedStyle(root).fontSize);
      const width = list === index ? (strip.clientWidth / rem < 27 ? 8.8 : 10.6) : 7;
      const items = [...list.querySelectorAll('button:not([hidden])')];
      const count = items.length;
      const fits = count * width <= strip.clientWidth / rem;
      for (const button of controls) button.hidden = fits;
      const slots = Math.max(1, Math.floor(list.clientWidth / (width * rem)));
      list.style.setProperty('--slots', fits && list !== index ? count : slots);
      // 缩放或换字号时，按新宽度对齐整项。只保留旧像素位置会让选中日移出视口。
      const step = slotWidth();
      const selected = items.findIndex((item) => item.getAttribute('aria-pressed') === 'true');
      if (!fits && step && selected >= 0) {
        const start = Math.round(left / step);
        list.scrollLeft = Math.min(selected, Math.max(start, selected - slots + 1)) * step;
      }
      updateTurns();
    }
    function updateTurns() {
      controls[0].disabled = list.scrollLeft <= 1;
      controls[1].disabled = list.scrollLeft + list.clientWidth >= list.scrollWidth - 1;
    }
    for (const button of controls) {
      button.onclick = () => {
        const step = slotWidth();
        if (!step) return;
        list.scrollTo({
          left: (Math.round(list.scrollLeft / step) + +button.dataset.turn * Math.round(list.clientWidth / step)) * step,
          behavior: root.dataset.motion === 'reduce' ? 'instant' : 'smooth',
        });
      };
    }
    fitStrip(offsets.get(list.className) || 0);
    list.onscroll = updateTurns;
    if (list === index) input.addEventListener('input', () => fitStrip());
    // 普通鼠标也能滚动横向索引，触控板横滑、缩放和到达两端后的页面滚动保留原行为。
    list.onwheel = (e) => {
      if (!e.deltaY || e.deltaX || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const before = list.scrollLeft;
      list.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? list.clientWidth : 1);
      if (list.scrollLeft !== before) e.preventDefault();
    };
    new ResizeObserver((entries, observer) => {
      if (!list.isConnected) observer.disconnect();
      else fitStrip();
    }).observe(strip);
  }
  function select(patch) {
    // 换日期或应用时清掉上次的滚动位置，历史日期从首条开始。
    if ((patch.date && patch.date !== day.date) || (patch.key && patch.key !== key)) {
      for (const list of panel.querySelectorAll('.apRecords')) list.scrollTop = 0;
    }
    return change(patch);
  }
  bindRangeCharts(panel, { go, change: select }, (d) => {
    if ('browse' in d && browseDay) return go('review', { date: browseDay.date, focus: null });
    if ('record' in d)
      return go('review', { focus: { date: day.date, at: +d.at, from: +d.at, to: +d.stop } });
    if ('key' in d) {
      // 在日轮色带选中未显示的应用时，让下方索引同步回到选中项。
      if ('share' in d) input.value = '';
      select({ key: d.key, focus: null, hour: d.key === key ? state.hour : null });
      if ('share' in d) reveal(panel.querySelector('.programList'));
    }
  });
}
