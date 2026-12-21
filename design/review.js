'use strict';

// 标题结果和检索词仅属于当前回看页，不进入全局筛选、历史或偏好。
const reviewPage = (() => {
  let phrase = '',
    privateSearch = false,
    titles = new Map(),
    failed = [],
    note = '';
  const pageSize = 80;
  let job,
    timer,
    context,
    cachedRows,
    followMatch = false,
    start = 0;
  const { short, weekday } = periodData;
  const theme = { a: 'wave', b: 'folio', c: 'orbit', d: 'sun' };
  const dayLabel = (date) => short(date) + '　' + weekday(date);
  const localToday = (state) => !sample && !privateSearch && !phrase.trim() && state.date === today();
  // 翻页或向上翻阅时停在原来的时刻。这里的临时位置不写入历史或全局筛选。
  let browsing, scrolledAway = false;
  // 缩放只把正在查看的记录带回列表，保留主动翻页或滚离后的阅读位置。
  function onResize() {
    if (context && !browsing && !scrolledAway) alignSelection();
  }
  window.addEventListener('resize', onResize);
  function followingLatest() {
    const state = context?.state;
    return !!state && !state.focus && !browsing && localToday(state);
  }
  // 复位时精确回到试探前的位置，包括从应用或时间格进入时的裁剪范围。
  let seekOrigin;
  function resetSeek() {
    if (!seekOrigin || !context) return;
    const { focus, page } = seekOrigin;
    const active = document.activeElement?.dataset.seek;
    seekOrigin = null;
    start = page;
    context.change({ focus });
    if (active) $('#reviewInfo [data-seek="' + active + '"]')?.focus({ preventScroll: true });
  }
  function seek(at, continuous = false) {
    const { state } = context;
    if (view === 'a') seekOrigin ??= { focus: state.focus, page: start };
    followMatch = true;
    context.change({ focus: { date: state.date, at } }, continuous ? 'step' : 'focus');
  }
  function resetSearch(value) {
    cachedRows = null;
    browsing = null;
    seekOrigin = null;
    clearTimeout(timer);
    job?.abort();
    job = null;
    titles.clear();
    failed = [];
    note = '';
    phrase = value;
    followMatch = false;
    start = 0;
  }
  function clear() {
    resetSearch('');
    privateSearch = false;
    context = null;
    if ($('#reviewQuery')) {
      $('#reviewQuery').value = '';
      $('#reviewPrivate').checked = false;
      const results = $('#reviewResults');
      results.onpointerdown = results.onclick = results.onkeydown = null;
      results.replaceChildren();
    }
  }
  const stamp = ([s, e, exe]) => JSON.stringify([s, e, exe]);

  async function findTitles(signal) {
    const { raw, redraw } = context;
    const params = { from: raw[0].date, to: raw.at(-1).date, tz: zone, query: phrase.trim() };
    if (context.state.key) params.app = context.state.key;
    const part = filterRange();
    if (!fullDay() && part[0] < part[1]) params.part = part;
    try {
      const res = await requestData('/api/titles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify(params),
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      });
      if (!res.ok) throw Error();
      const result = await res.json();
      if (signal.aborted) return;
      const matches = new Map();
      const stale = new Set(result.failed);
      const snapshot = new Map(raw.map((d) => [d.date, d.events]));
      for (const { date, events } of result.days) {
        // 标题只关联已核对的原记录对象，定位与翻页无需反复序列化整月的记录。
        const original = new Map((snapshot.get(date) || []).map((row) => [stamp(row), row]));
        for (const event of events) {
          const row = original.get(stamp(event));
          if (row) matches.set(row, event[3]);
          else stale.add(date);
        }
      }
      titles = matches;
      failed = [...stale];
      followMatch = true;
      note = '';
    } catch {
      if (signal.aborted) return;
      note = '无法读取标题，请重试。';
    }
    redraw();
  }
  function query(value) {
    resetSearch(value);
    context.state.focus = null;
    if (privateSearch) {
      if (sample) note = sampleOnly ? '示例数据没有窗口标题。' :
        '示例数据不含窗口标题。切换到本机记录后可搜索已保存的标题。';
      else if (!value.trim()) note = '请输入标题关键词，仅搜索 FocusTrace 本机已保存的窗口标题。';
      else {
        note = '正在本机查找…';
        job = new AbortController();
        const { signal } = job;
        timer = setTimeout(() => findTitles(signal), 240);
      }
    }
    paint(true);
  }
  function findRows() {
    const { model, raw, state } = context;
    // 日期定位和翻页只改变光标。搜索词、标题开关或离开本页时由 resetSearch 清空。
    if (cachedRows?.model === model && cachedRows.key === state.key && cachedRows.apps === localApps)
      return cachedRows;
    const time = !privateSearch && periodData.parseTime(phrase.trim());
    const keys = !privateSearch && !time && matchingApps(model.apps, phrase);
    const groups = [], flat = [];
    let elapsed = 0;
    for (const [i, d] of model.days.entries()) {
      const offset = flat.length;
      const ranges = time ? d.clock.period(time) : null;
      const rows = [];
      let ms = 0;
      for (const r of d.rows) {
        if ((state.key && r.key !== state.key) || (keys && !keys.has(r.key))) continue;
        let title, at = r.s;
        if (privateSearch) {
          if (r.estimated) continue;
          title = titles.get(raw[i].events[r.sourceIndex]);
          if (!title) continue;
        } else if (ranges) {
          const range = ranges.find(([s, e]) => e > r.s && s < r.e);
          if (!range) continue;
          at = Math.max(at, range[0]);
        }
        const item = { d, r, at, title, idx: flat.length };
        ms += elapsedMs(r);
        flat.push(item);
        rows.push(item);
      }
      groups.push({ d, rows, ranges, offset, amount: ms / 60000 });
      elapsed += ms;
    }
    cachedRows = { model, key: state.key, apps: localApps, groups, flat, elapsed: elapsed / 60000 };
    return cachedRows;
  }

  function locate({ d, rows, ranges }, latest) {
    const { state } = context;
    const focus = state.focus?.date === d.date ? state.focus : null;
    // 时间段是左闭右开，整点结束时应落在上一小时最后一毫秒。使用裁剪后的范围。
    const at = latest && rows.length ? lastInstant(rows.at(-1).r)
      : focus?.at ?? browsing?.at ?? rows[0]?.at ?? ranges?.[0]?.[0];
    if (at == null) return {};
    const index = periodData.firstEndingAfter(d.original, at);
    const candidate = d.original[index];
    const row = candidate?.s <= at ? candidate : null;
    const current = row && rows.find((item) => item.r.index === row.index);
    return { at, index, row, focus, current };
  }
  const appLabel = (r) => esc(name(r.key)) + (r.estimated ? ' · 估算' : '');
  const stampTime = (clock, r) => clock.label(r.s, 'seconds') + ' – ' + clock.label(r.e, 'seconds');
  function neighbors(d, index, current) {
    const { original, clock } = d;
    const before = original[index - 1], after = original[current ? index + 1 : index];
    const show = (r, label) => {
      if (!r) {
        const edge = label === '前一条' ? '当天没有更早的记录' : '当天没有更晚的记录';
        return '<span class="neighborLimit">' + edge + '</span>';
      }
      const outside = d.ranges.every(([s, e]) => r.e <= s || r.s >= e);
      return `<button class="neighbor" data-review-at="${r.s}">
        ${icon(r.key)}
        <span class="neighborMeta"><span><small>${label}</small>
        <b class="name">${appLabel(r)}</b></span>
        <time>${stampTime(clock, r)}${outside ? ' · 范围外' : ''}</time></span>
        <span>${exactDuration(r.e - r.s)}</span></button>`;
    };
    const gap = (left, right) => {
      if (!left || !right || left.e >= right.s) return '';
      const precision = right.s - left.e < 1 ? 'seconds' : undefined;
      const span = clock.label(left.e, precision) + ' – ' + clock.label(right.s, precision);
      return `<div class="reviewGap">${span}　无应用记录 · ${exactDuration(right.s - left.e)}</div>`;
    };
    // 标题已给出光标时刻和应用。手札的章签单独展示原始区间，其余主题在邻接记录上方列出。
    const segment = current && view !== 'b'
      ? `<button class="reviewSegment" data-review-at="${current.s}" title="定位到记录起点">
          <time>${stampTime(clock, current)}</time><strong>${exactDuration(current.e - current.s)}</strong></button>`
      : '';
    const breaks = current ? gap(before, current) + gap(current, after) : gap(before, after);
    return `${segment}<div class="neighbors">${show(before, '前一条')}${show(after, '后一条')}</div>${breaks}`;
  }

  function selection({ d, ranges, rows, offset }, flat, { at, index, row, focus, current }, tone) {
    const { state } = context;
    const here = state.period === 'day' ? '' : '<h3>' + dayLabel(d.date) + '</h3>';
    const missing = (msg) => {
      const jump = flat.length ? ' <button class="link" data-hit="0">查看首条匹配</button>' : '';
      return '<div class="reviewEmpty" role="status">' + here + '<p>' + esc(msg) + jump + '</p></div>';
    };
    if (ranges && !ranges.length) return missing('当天不存在这个当地时刻');
    if (ranges && !ranges.some(([a, b]) => d.ranges.some(([s, e]) => a < e && b > s)))
      return here + '<p>所查时刻在当前时段外。 <button class="link forward" data-part="0">查看全天</button></p>';
    if (!flat.length && phrase.trim() && !ranges && !d.status)
      return missing('当前范围内没有匹配记录');
    if (at == null || !d.original.length)
      return missing(d.status || (state.key ? '当天未见所选应用的匹配记录' : '当天没有匹配记录'));
    const selected = row && appLabel(row);
    const label = row
      ? icon(row.key) + `<span class="name" title="${selected}">${selected}</span>`
      : '<span class="reviewIdle">此刻没有记录</span>';
    let extra = '';
    if (row && focus && focus.to > focus.from && focus.to - focus.from < row.e - row.s)
      extra =
        '这段时间内 ' + exactDuration(focus.to - focus.from) + '　·　原记录 ' + exactDuration(row.e - row.s);
    else if (current && elapsedMs(current.r) < elapsedMs(row))
      extra =
        '范围内 ' + exactDuration(current.r.e - current.r.s) + '　·　原记录 ' + exactDuration(row.e - row.s);
    else if (row && !current) extra = '相邻记录 · 不计入搜索结果';
    const idx = current?.idx ?? -1;
    // 从非匹配的前后文或空白时段返回时，以当前时刻为界找最近的前后两条。
    const next = idx >= 0 ? idx + 1 : rows.find((item) => item.r.s > at)?.idx ?? offset + rows.length;
    const prev = idx < 0 ? next - 1 : idx - 1;
    const arrow = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>';
    const nav = flat.length ? `<div class="reviewStep" role="group" aria-label="浏览匹配记录">
      <button data-hit="${prev}" data-step="prev" aria-label="上一条匹配" ${prev < 0 ? 'disabled' : ''}>${arrow}上一条</button>
      <span>${idx < 0 ? '—' : idx + 1} / ${flat.length}</span>
      <button data-hit="${next}" data-step="next" aria-label="下一条匹配" ${next >= flat.length ? 'disabled' : ''}>下一条${arrow}</button>
    </div>` : '';
    const readout = `<div class="reviewSelection"><strong>${d.clock.label(at, 'seconds')}</strong>${label}</div>`;
    const heading = `<div class="reviewHeading"><div class="reviewFocus">${here}${readout}</div>${nav}</div>`;
    const figure = reviewVisual({ view, day: d, at, row, colors: (key) => color(tone(key)) });
    const adjacent = `<div class="reviewAdjacent">${neighbors(d, index, row)}
      ${extra ? '<p class="reviewMemo">' + extra + '</p>' : ''}
      ${current?.title ? '<p class="reviewMemo">' + esc(current.title) + '</p>' : ''}</div>`;
    if (view === 'a') return `<div class="waveDetail">${heading}${figure}${adjacent}</div>`;
    if (view === 'b') return heading + figure + adjacent;
    return `${heading}<div class="${theme[view]}Detail">${figure}${adjacent}</div>`;
  }

  // 每日只生成当前页的节点。日轮的按钮和色带共用时间、色号和记录索引。
  function matchGroup({ d, rows, amount, offset }, row, limit, tone, maxDay) {
    const { date, period } = context.state;
    const selected = d.date === date;
    const from = Math.max(0, start - offset);
    if (rows.length) {
      if (offset >= limit || from >= rows.length) return '';
    } else {
      if (phrase.trim() || d.status === '未来日期') return '';
      if (!selected && (!d.status || offset < start || offset >= limit)) return '';
    }
    const subtotal = rows.length ? rows.length + ' 条 · ' + exactDuration(amount) : d.status || '无匹配';
    const heading = period === 'day' ? '' :
      `<div class="reviewDate"><button data-review-day="${d.date}">${dayLabel(d.date)}</button><span>${subtotal}</span></div>`;
    if (!rows.length) return heading;

    const visible = rows.slice(from, limit - offset);
    const sun = view === 'd';
    const wave = view === 'a';
    const tiled = sun && period === 'day' && rows.length <= 4 && rows.every(({ r }) => r.e - r.s >= amount * 0.22);
    const patterns = tiled && sunPatterns.assign(visible.map(({ r }) => r));
    let buttons = '', strip = '';
    for (const { r, title, idx } of visible) {
      const span = r.e - r.s;
      const moment = stampTime(d.clock, r);
      const active = selected && r.index === row?.index;
      const label = title ? `<small class="reviewTitle">${esc(title)}</small>` : '';
      const check = sun ? '<i aria-hidden="true">✓</i>' : '';
      const text = `<span class="reviewText"><b>${appLabel(r)}${check}</b>${wave ? '' : '<small>' + moment + '</small>'}${label}</span>`;
      let lead = '', meter = '', style = '';
      if (wave) {
        lead = `<time>${moment}</time>`;
        meter = `<span class="waveMeter" aria-hidden="true"><i style="width:${(100 * span) / amount}%"></i></span>`;
      } else if (view === 'b') lead = `<span class="folioNumber">${pad(idx + 1)}</span>`;
      else if (view === 'c') lead = '<i aria-hidden="true"></i>';
      else if (tiled) {
        const tint = tone(r.key);
        style = ` style="--weight:${span / amount};--tone:${color(tint)}"`;
        lead = `<span class="hitBand" data-tone="${tint}">${sunPatterns.draw(patterns[idx - offset])}<span>${esc(percent(span, amount))}</span></span>`;
      } else {
        const hint = esc(name(r.key)) + '　' + moment;
        strip += `<button data-hit="${idx}" style="flex:${elapsedMs(r)};--tone:${color(tone(r.key))}"
          title="${hint}" aria-label="${hint}" tabindex="-1"></button>`;
      }
      buttons += `<button class="reviewHit" data-hit="${idx}" aria-pressed="${active}"${style}>
        ${lead}${view === 'b' ? '' : icon(r.key)}${text}${meter}<strong>${exactDuration(span)}</strong></button>`;
    }
    if (strip) {
      const covered = total(visible.map(({ r }) => r));
      const prior = total(rows.slice(0, from).map(({ r }) => r));
      strip = `<div class="hitStrip" style="width:${(covered * 100) / maxDay}%;margin-left:${(prior * 100) / maxDay}%">${strip}</div>`;
    }
    return `<div class="hitGroup">${heading}${strip}<div class="hitItems${tiled ? ' hitTiles' : ''}">${buttons}</div></div>`;
  }

  function composition({ groups, flat, elapsed }, group, position, filtered, warning) {
    const { state, model, scope } = context;
    const sun = view === 'd';
    const day = state.period === 'day';
    const tones = new Map(sun ? model.apps.map((a, i) => [a.key, i]) : []);
    const tone = (key) => tones.get(key) ?? 4;
    const detail = `<section id="reviewInfo">${selection(group, flat, position, tone)}</section>`;
    const grid = 'reviewGrid ' + theme[view] + 'Review';
    // 搜索空档时仍展示所查时刻及附近记录。
    if (!flat.length) return `<div class="${grid} reviewNoResults">${detail}</div>` +
      (warning ? `<p class="reviewMemo">${warning}</p>` : '');

    const count = `<span class="reviewAmount">${filtered ? '匹配 ' + flat.length + ' 条' : flat.length + ' 条记录'}</span>`;
    const summary = sun
      ? `<span>${filtered ? '匹配时长' : day ? esc(scope) + '用时' : '累计用时'}</span><div class="big" title="${exactDuration(elapsed)}">${duration(elapsed, true)}</div>${count}`
      : `${count}<span class="reviewAmount">共 ${exactDuration(elapsed)}</span>`;
    const live = localToday(state);
    const reset = group.rows.length && (live || day)
      ? `<button class="reviewHome" data-review-day="${state.date}">${live ? '回到最新' : '定位首条'}</button>`
      : '';
    const limit = start + pageSize;
    const maxDay = sun && Math.max(...groups.map((g) => g.amount));
    const list = groups.map((g) => matchGroup(g, position.row, limit, tone, maxDay)).join('');
    const index = `<div class="reviewCount" role="status">${summary}${reset}${warning}</div>
      <div id="reviewMatches" data-scroll-id="matches">
      ${start ? '<button data-page-hits="-1" class="link backward">上一页</button>' : ''}
      ${list}
      ${limit < flat.length ? '<button data-page-hits="1" class="link forward">下一页</button>' : ''}
      </div>`;
    const panel = sun ? `<div class="sunIndex${day ? '' : ' sunDays'}">${index}</div>`
      : `<div class="reviewIndex">${index}</div>`;
    return `<div class="${grid}">${view === 'a' || view === 'c' ? detail + panel : panel + detail}</div>`;
  }

  function paint(locatePage = false) {
    const { state, model } = context;
    const results = $('#reviewResults');
    const filtered = phrase.trim() || state.key || privateSearch;
    const missing = [...new Set([...failed, ...model.days.filter((d) => d.status === '读取失败').map((d) => d.date)])];
    const warning = missing.length ? '　仅含已读取日期 · ' + missing.map(short).join('、') + ' 读取失败' : '';
    if (note || (!filtered && model.minutes === 0)) {
      // 输入标题期间不扫描旧记录，也不让上次检索的事件处理器保留标题。
      results.onpointerdown = results.onclick = results.onkeydown = null;
      results.innerHTML = note ? `<div class="reviewCount" role="status">${esc(note)}${warning}</div>` : emptyRange(model);
      return;
    }
    const data = findRows();
    const { groups, flat } = data;
    const group = groups.find((g) => g.d.date === state.date) || groups.at(-1);
    const latest = followingLatest();
    const position = locate(group, latest);
    // 新记录可能落在下一页。手动翻页、检索或定位后，静默刷新不再抢回末页。
    if (locatePage || followMatch || latest) {
      if (position.current) start = Math.floor(position.current.idx / pageSize) * pageSize;
      followMatch = false;
    }
    if (start >= flat.length) start = 0;
    results.innerHTML = composition(data, group, position, filtered, warning);
    // 重绘后的滚动位置由工作区按 data-scroll-id 统一恢复。新检索和初次打开才主动定位。
    if (locatePage) alignSelection();
    const matches = $('#reviewMatches');
    scrolledAway = false;
    if (matches && position.current) {
      const chosen = matches.querySelector('.reviewHit[aria-pressed=true]');
      matches.onscroll = () => {
        if (!chosen?.isConnected) return;
        const hit = chosen.getBoundingClientRect(), box = matches.getBoundingClientRect();
        if (box.top === box.bottom) return;
        scrolledAway = hit.top >= box.bottom || hit.bottom <= box.top;
        if (latest) browsing = hit.top >= box.bottom ? { at: position.at } : null;
      };
    }
    function seekControl(control, at, continuous) {
      seek(at, continuous);
      results.querySelector('[data-seek="' + control.dataset.seek + '"]')?.focus({ preventScroll: true });
    }
    results.onpointerdown = (event) => {
      const control = event.target.closest('[data-seek]');
      if (control) dragReviewTime(control, event, group.d.clock, (at) => seekControl(control, at, true));
    };
    results.onkeydown = results.onclick = (e) => {
      const control = e.target.closest('[data-seek]');
      if (control) {
        const at = seekReviewTime(control, e);
        if (at == null) return;
        e.preventDefault();
        seekControl(control, at, e.type === 'keydown');
        return;
      }
      if (e.type !== 'click') return;
      const b = e.target.closest('button');
      if (!b) return;
      const data = b.dataset;
      if (group.ranges && data.part === '0') {
        // “查看全天”只放宽时段，保留正在查找的时刻。标题检索不经过此入口。
        const stamp = phrase;
        $('.periodPicker [data-part="0"]').click();
        $('#reviewQuery').value = stamp;
        query(stamp);
        return;
      }
      if ('reviewAt' in data && b.closest('.rvFigure')) return seek(+data.reviewAt);
      seekOrigin = null;
      if ('pageHits' in data) {
        if (latest) browsing = { at: position.at };
        start += pageSize * Number(data.pageHits);
        paint();
        $('.reviewHit')?.focus({ preventScroll: true });
        dayMotion.matches($('#reviewMatches'), view);
        return;
      }
      if ('reviewDay' in data || 'reviewAt' in data) {
        browsing = null;
        followMatch = true;
        if ('reviewDay' in data) context.change({ date: data.reviewDay, focus: null });
        else context.change({ focus: { date: state.date, at: +data.reviewAt } });
      }
      if ('hit' in data) {
        const item = flat[+data.hit];
        if (!item) return;
        browsing = null;
        const { d, at, idx } = item;
        start = Math.floor(idx / pageSize) * pageSize;
        context.change({ date: d.date, focus: { at, date: d.date } });
        // 重绘后保留原操作按钮的焦点，方便连续按回车翻找。
        const hit = b.classList.contains('reviewHit');
        if (data.step || hit) {
          const step = data.step && $('.reviewStep [data-step="' + data.step + '"]:enabled');
          (step || $('.reviewHit[aria-pressed=true]'))?.focus({ preventScroll: true });
        }
        if (hit && narrowTimeline.matches) {
          // 窄屏上下排列时，只有读数不在视口内才需要带回详情。
          const box = $('.reviewSelection')?.getBoundingClientRect();
          if (!box || box.top < 0 || box.bottom > innerHeight)
            $('#reviewInfo')?.scrollIntoView({ block: 'start' });
        }
      }
    };
  }
  function alignSelection() {
    const list = $('#reviewMatches');
    const chosen = $('.reviewHit[aria-pressed=true]');
    if (!list || !chosen) return;
    const box = list.getBoundingClientRect(),
      hit = chosen.getBoundingClientRect();
    // 较矮的窗口可能只露出列表的一部分。跨日或跨页才重新居中，逐条读时仅补足被挡住的部分。
    const top = Math.max(0, box.top), bottom = Math.min(innerHeight, box.bottom);
    const visible = bottom - top >= hit.height;
    const from = visible ? top : box.top, to = visible ? bottom : box.bottom;
    if (hit.top >= from - 0.5 && hit.bottom <= to + 0.5) return;
    if (hit.bottom < from - hit.height || hit.top > to + hit.height)
      list.scrollTop += (hit.top + hit.bottom - from - to) / 2;
    else list.scrollTop += hit.top < from ? hit.top - from : hit.bottom - to;
  }
  function show(panel, controls) {
    if (view !== 'a') seekOrigin = null;
    const { state } = controls;
    const initial = !context;
    context = controls;
    if (initial || !$('#reviewQuery') || $('#reviewBar').dataset.app !== state.key) {
      const chip = state.key
        ? `<button class="reviewChip" id="clearProgram" aria-label="取消应用筛选">${icon(state.key)}${esc(name(state.key))}</button>`
        : '';
      panel.onclick = null;
      panel.innerHTML = `<div id="reviewBar" data-app="${esc(state.key)}">${chip}
        <div class="reviewSearch"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.8"/><path d="m15 15 6 6"/></svg>
        <input type="search" aria-label="回看搜索" id="reviewQuery" autocomplete="off" spellcheck="false" placeholder="查找应用或时刻，如 10:30" /></div>
        <label><input id="reviewPrivate" type="checkbox" role="switch" autocomplete="off"> 搜索窗口标题</label></div>
        <div id="reviewResults"></div>`;
      const field = $('#reviewQuery');
      field.value = phrase;
      field.oninput = field.oncompositionend = (e) => {
        if (!e.isComposing && field.value !== phrase) query(field.value);
      };
      field.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          if (privateSearch && note) query(field.value);
          else $('.reviewHit')?.click();
        }
      };
      if ($('#clearProgram'))
        $('#clearProgram').onclick = () => {
          clear();
          controls.change({ key: '', focus: null });
        };
      $('#reviewPrivate').onchange = (e) => {
        privateSearch = e.target.checked;
        field.placeholder = privateSearch ? '输入窗口标题关键词' : '查找应用或时刻，如 10:30';
        field.value = '';
        query('');
        field.focus();
        if (!privateSearch) refresh();
      };
    }
    paint(initial);
  }
  window.addEventListener('pagehide', clear);
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && root.dataset.page === 'review') render();
  });
  return {
    clear,
    resetSeek,
    show,
    alignSelection,
    onResize,
    get followingLatest() {
      return followingLatest();
    },
    get privateSearch() {
      return privateSearch;
    },
  };
})();
