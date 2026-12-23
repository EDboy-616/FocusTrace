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
  let lastView, switchAnchor;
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
    if (active) $('#reviewResults [data-seek="' + active + '"]')?.focus({ preventScroll: true });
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
      $('#reviewMeta').innerHTML = '';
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
      else if (!value.trim()) note = '请输入标题关键词，仅搜索 HourInk 本机已保存的窗口标题。';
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
        return `<span class="neighborLimit"><small>${label}</small>${edge}</span>`;
      }
      const outside = d.ranges.every(([s, e]) => r.e <= s || r.s >= e);
      const hint = stampTime(clock, r) + ' · ' + exactDuration(r.e - r.s) + (outside ? ' · 范围外' : '');
      return `<button class="neighbor" data-review-at="${r.s}" title="${appLabel(r)} · ${hint}">
        <small>${label} · ${exactDuration(r.e - r.s)}${outside ? ' · 范围外' : ''}</small>
        <span>${icon(r.key)}<b class="name">${appLabel(r)}</b><time>${clock.label(r.s, 'seconds')}</time></span></button>`;
    };
    const gap = (left, right) => {
      if (!left || !right || left.e >= right.s) return '';
      const precision = left.e % 1 || right.s % 1 ? 'seconds' : undefined;
      const span = clock.label(left.e, precision) + ' – ' + clock.label(right.s, precision);
      return `<span class="reviewGap">${span}　无应用记录 · ${exactDuration(right.s - left.e)}</span>`;
    };
    const breaks = current ? gap(before, current) + gap(current, after) : gap(before, after);
    return `<div class="reviewAdjacent"><div class="neighbors">${show(before, '前一条')}${show(after, '后一条')}</div>
      ${breaks ? '<div class="reviewGaps">' + breaks + '</div>' : ''}</div>`;
  }

  function selection({ d, ranges, rows, offset }, flat, { at, index, row, focus, current }, tone) {
    const { state } = context;
    const here = state.period === 'day' ? '' : '<h3>' + dayLabel(d.date) + '</h3>';
    const missing = (msg, action) => {
      const jump = flat.length ? ' <button class="link" data-hit="0">查看首条匹配</button>' : '';
      return { content: '<div class="reviewEmpty" role="status">' + here + '<p>' + esc(msg) + (action ?? jump) + '</p></div>' };
    };
    if (ranges && !ranges.length) return missing('当天不存在这个当地时刻');
    if (ranges && !ranges.some(([a, b]) => d.ranges.some(([s, e]) => a < e && b > s)))
      return missing('所查时刻在当前时段外。', '<button class="link forward" data-part="0">查看全天</button>');
    if (!rows.length && ranges && row && state.key && !focus) return missing('所查时刻未见所选应用');
    if (!flat.length && (phrase.trim() || state.key) && !ranges && !d.status)
      return missing('当前范围内没有匹配记录');
    if (at == null || !d.original.length)
      return missing(d.status || (state.key ? '当天未见所选应用的匹配记录' : '当天没有匹配记录'));
    const selected = row && appLabel(row);
    const label = row
      ? icon(row.key) + `<span class="name" title="${selected}">${selected}</span>`
      : '<span class="reviewIdle">此刻没有记录</span>';
    let extra = '';
    if (row && focus && focus.to > focus.from && focus.to - focus.from < row.e - row.s)
      extra = '这段时间内 ' + exactDuration(focus.to - focus.from) + '　·　原记录 ' + exactDuration(row.e - row.s);
    else if (current && elapsedMs(current.r) < elapsedMs(row))
      extra = '范围内 ' + exactDuration(current.r.e - current.r.s) + '　·　原记录 ' + exactDuration(row.e - row.s);
    else if (row && !current) extra = '相邻记录 · 不计入搜索结果';
    const idx = current?.idx ?? -1;
    // 非匹配的前后文或空白时段按当前时刻回到最近匹配，保留跨日跳转。
    const next = idx >= 0 ? idx + 1 : rows.find((item) => item.r.s > at)?.idx ?? offset + rows.length;
    const prev = idx < 0 ? next - 1 : idx - 1;
    const arrow = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>';
    const nav = flat.length ? `<div class="reviewStep" role="group" aria-label="浏览匹配记录">
      <button data-hit="${prev}" data-step="prev" aria-label="上一条匹配" ${prev < 0 ? 'disabled' : ''}>${arrow}</button>
      <span>${state.period === 'day' ? '' : '全期 '}${idx < 0 ? '—' : idx + 1} / ${flat.length}</span>
      <button data-hit="${next}" data-step="next" aria-label="下一条匹配" ${next >= flat.length ? 'disabled' : ''}>${arrow}</button>
    </div>` : '';
    const readout = `<div class="reviewSelection"><strong>${d.clock.label(at, 'seconds')}</strong>${label}</div>`;
    const figure = reviewVisual({ view, day: d, at, row, colors: tone });
    const wall = d.clock.wallMinute(at);
    const chapter = partNames[wall < 720 ? 1 : wall < 1080 ? 2 : 3];
    const head = view === 'b' ? figure : `<span class="reviewPart">${chapter}</span>`;
    const open = row ? `<button class="link forward" data-review-app="${esc(row.key)}">应用详情</button>` : '';
    const date = state.period === 'month' && (view === 'b' || view === 'c') ? '<span>' + short(d.date) + '</span>' : '';
    const heading = `<div class="reviewHeading">${head}${date}${nav}${open}</div>`;
    // 原始段与当日原始用时配对。范围内的裁剪另列，避免把搜索结果当作全天累计。
    let period = '';
    if (row) {
      const span = elapsedMs(row) / 60000;
      const used = total(d.original.filter((r) => r.key === row.key));
      const pct = esc(percent(span, used));
      period = `<div class="reviewTiming"><button class="reviewSegment" data-review-at="${row.s}" title="定位到记录起点">
          <time>${stampTime(d.clock, row)}</time></button><span class="big">${exactDuration(span).replace(/\d+/g, timeDigits)}</span></div>
        <div class="reviewShare"><div><i style="width:${used ? 100 * span / used : 0}%"></i></div>
          <span>该应用当日累计 ${exactDuration(used)}</span><span>本次占 ${pct}</span></div>`;
    }
    const memo = (extra ? '<p class="reviewMemo">' + extra + '</p>' : '') +
      (current?.title ? '<p class="reviewMemo reviewPrivateText">' + esc(current.title) + '</p>' : '');
    return {
      graphic: view === 'b' ? '' : figure,
      content: `<div class="reviewPaper">${heading}${readout}${period}${memo}${neighbors(d, index, row)}</div>`,
    };
  }

  function matchGroup({ d, rows, amount, offset }, row, limit, maxDay) {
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
    // 日轮的跨日刻度以本组最长一天为满宽，同一页不随筛选日期单独缩放。
    const scale = maxDay && amount && period !== 'day'
      ? `<span class="hitStrip" style="width:${amount * 100 / maxDay}%" aria-hidden="true"></span>` : '';
    const heading = period === 'day' ? '' :
      `<div class="reviewDate"><button data-review-day="${d.date}">${dayLabel(d.date)}</button><span>${subtotal}</span>${scale}</div>`;
    if (!rows.length) return heading;

    const visible = rows.slice(from, limit - offset);
    const buttons = visible.map(({ r, title, idx }) => {
      const span = elapsedMs(r) / 60000;
      const moment = stampTime(d.clock, r);
      const active = selected && r.index === row?.index;
      const label = title ? `<small class="reviewTitle">${esc(title)}</small>` : '';
      const lead = view === 'b' ? `<span class="folioNumber">${pad(idx - offset + 1)}</span>` : '';
      const hint = appLabel(r) + ' · ' + moment + ' · 占当天' + (phrase.trim() || context.state.key ? '匹配' : '') +
        '用时 ' + esc(percent(span, amount));
      return `<button class="reviewHit" data-hit="${idx}" aria-pressed="${active}" title="${hint}">
        ${lead}${icon(r.key)}<span class="reviewText"><b>${appLabel(r)}</b>${label}</span>
        <time>${moment}</time><strong>${exactDuration(span)}</strong><i aria-hidden="true">✓</i></button>`;
    }).join('');
    return `<div class="hitGroup">${heading}<div class="hitItems">${buttons}</div></div>`;
  }

  function composition({ groups, flat, elapsed }, group, position, filtered, warning) {
    const { state, scope } = context;
    const day = state.period === 'day';
    const tones = new Map(group.d.apps.map((a, i) => [a.key, i]));
    const tone = (key) => {
      const i = Math.min(tones.get(key) ?? 4, 4);
      return `var(--sun-${i}, var(--c${i}))`;
    };
    const { graphic = '', content } = selection(group, flat, position, tone);
    const detail = `<section id="reviewInfo">${content}</section>`;
    const grid = 'reviewGrid ' + theme[view] + 'Review';
    if (!flat.length) return `<div class="${grid} reviewNoResults">${graphic}${detail}</div>` +
      (warning ? `<p class="reviewMemo">${warning}</p>` : '');

    const totalLabel = filtered ? '匹配时长' : day ? esc(scope) + '用时' : state.period === 'week' ? '近 7 天' : '当月累计';
    const count = filtered ? '匹配 ' + flat.length + ' 条' : '共 ' + flat.length + ' 条';
    const days = state.period === 'week' ? `<div class="reviewDays" role="group" aria-label="按日定位">${groups.map(({d, rows}) =>
      `<button data-review-day="${d.date}" title="${dayLabel(d.date)} · ${d.status || rows.length + ' 条'}"
        aria-pressed="${d.date === state.date}" aria-label="${dayLabel(d.date)}">${+d.date.slice(-2)}</button>`
    ).join('')}</div>` : '';
    $('#reviewMeta').innerHTML = `<span class="reviewSummary">${totalLabel}<b>${exactDuration(elapsed)}</b></span>
      ${days}`;
    const live = localToday(state);
    const reset = group.rows.length && (live || day)
      ? `<button class="reviewHome" data-review-day="${state.date}">${live ? '回到最新' : '定位首条'}</button>`
      : '';
    const limit = start + pageSize;
    const maxDay = view === 'd' && Math.max(...groups.map((g) => g.amount));
    const list = groups.map((g) => matchGroup(g, position.row, limit, maxDay)).join('');
    const panel = `<div class="reviewIndex${view === 'd' ? ' sunIndex' : ''}">
      <div class="reviewCount"><h3>${view === 'b' ? '记录目录' : '使用记录'}</h3>
        <span role="status">${day ? short(group.d.date) + ' · ' : ''}${count}</span>${reset}</div>
      <div id="reviewMatches" data-scroll-id="matches">
      ${start ? '<button data-page-hits="-1" class="link backward">上一页</button>' : ''}
      ${list}
      ${limit < flat.length ? '<button data-page-hits="1" class="link forward">下一页</button>' : ''}
      </div></div>`;
    return `<div class="${grid}">${graphic}${panel}${detail}</div>` +
      (warning ? `<p class="reviewMemo">${warning}</p>` : '');
  }

  function paint(locatePage = false) {
    const { state, model } = context;
    const results = $('#reviewResults');
    $('#reviewMeta').innerHTML = '';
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
    if (locatePage) alignSelection(true);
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
      if ('reviewApp' in data) {
        return context.go('apps', { date: state.date, key: data.reviewApp, focus: null, hour: null });
      }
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
        if ('reviewDay' in data) {
          context.change({ date: data.reviewDay, focus: null });
          alignSelection(true);
        } else context.change({ focus: { date: state.date, at: +data.reviewAt } });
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
  function alignSelection(initial = false) {
    const list = $('#reviewMatches');
    const chosen = $('.reviewHit[aria-pressed=true]');
    if (!list) return;
    if (switchAnchor) {
      const { index, offset, scrolledAway: away } = switchAnchor;
      switchAnchor = null;
      const first = list.querySelector('.reviewHit[data-hit="' + index + '"]');
      if (first) {
        list.scrollTop += first.getBoundingClientRect().top - list.getBoundingClientRect().top - offset;
        if (away) {
          scrolledAway = true;
          return;
        }
      }
    }
    if (!chosen) return;
    const box = list.getBoundingClientRect(),
      hit = chosen.getBoundingClientRect();
    // 较矮的窗口可能只露出列表的一部分。跨日或跨页才重新居中，逐条读时仅补足被挡住的部分。
    const top = Math.max(0, box.top), bottom = Math.min(innerHeight, box.bottom);
    const visible = bottom - top >= hit.height;
    const from = visible ? top : box.top, to = visible ? bottom : box.bottom;
    if (initial && chosen.closest?.('.hitItems')?.firstElementChild === chosen) {
      const group = chosen.closest('.hitGroup').getBoundingClientRect();
      list.scrollTop += group.top - box.top;
      return;
    }
    if (hit.top >= from - 0.5 && hit.bottom <= to + 0.5) return;
    if (hit.bottom < from - hit.height || hit.top > to + hit.height)
      list.scrollTop += (hit.top + hit.bottom - from - to) / 2;
    else list.scrollTop += hit.top < from ? hit.top - from : hit.bottom - to;
  }
  function show(panel, controls) {
    if (view !== 'a') seekOrigin = null;
    const { state } = controls;
    const initial = !context;
    // 手札的行距比另外三套更宽。换肤恢复顶部可见记录，不能直接沿用旧像素偏移。
    switchAnchor = null;
    if (!initial && lastView !== view) {
      const list = $('#reviewMatches');
      if (list?.clientHeight) {
        const top = list.getBoundingClientRect().top;
        const first = [...list.querySelectorAll('.reviewHit')].find((hit) => hit.getBoundingClientRect().bottom > top);
        if (first) switchAnchor = { index: first.dataset.hit, offset: first.getBoundingClientRect().top - top, scrolledAway };
      }
    }
    lastView = view;
    context = controls;
    if (initial || !$('#reviewQuery') || $('#reviewBar').dataset.app !== state.key) {
      const chip = state.key
        ? `<button class="reviewChip" id="clearProgram" aria-label="取消应用筛选" title="${esc(name(state.key))}">${icon(state.key)}<span class="name">${esc(name(state.key))}</span></button>`
        : '';
      panel.onclick = null;
      panel.innerHTML = `<div id="reviewBar" data-app="${esc(state.key)}">${chip}
        <div class="reviewSearch"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.8"/><path d="m15 15 6 6"/></svg>
        <input type="search" aria-label="回看搜索" id="reviewQuery" title="可搜索应用名、进程名或时刻，时刻可精确到秒" autocomplete="off" spellcheck="false" placeholder="应用或时刻，如 10:30" /></div>
        <label><input id="reviewPrivate" type="checkbox" role="switch" autocomplete="off"> 搜索窗口标题</label><div id="reviewMeta"></div></div>
        <div id="reviewResults"></div>`;
      $('#reviewMeta').onclick = (e) => $('#reviewResults').onclick?.(e);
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
        field.placeholder = privateSearch ? '输入窗口标题关键词' : '应用或时刻，如 10:30';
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
