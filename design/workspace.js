'use strict';

// 顶栏、页面历史和日期范围共用一个选择。历史只保存普通筛选，主题始终取最新偏好。
const workspace = (() => {
  const pages = { overview: '总览', trends: '趋势', apps: '应用', review: '回看' };
  const { limits, dateCaption, shift, month, dates } = periodData;
  const panel = $('#explore');
  // 桌面版正文在 main 内独立滚动；浏览器预览仍由页面本身滚动。
  const pageScroller = () => {
    const main = $('main');
    return main && typeof getComputedStyle === 'function' && getComputedStyle(main).overflowY === 'auto'
      ? main
      : document.documentElement;
  };
  const pageScrollTop = () => { const s = pageScroller(); return s === document.documentElement ? scrollY : s.scrollTop; };
  const maxDay = () => (sample ? sampleDate : today());
  const page = Object.hasOwn(pages, params.get('page')) ? params.get('page') : 'overview';
  const period =
    page === 'overview'
      ? 'day'
      : ['week', 'month'].includes(params.get('period'))
        ? params.get('period')
        : page === 'trends'
          ? 'week'
          : 'day';
  let localDay = day;
  if (sample) day = validDate(requestedDay) && requestedDay <= sampleDate ? requestedDay : sampleDate;
  let state = { page, period, date: day, anchor: day, key: '', hour: null, focus: null };
  let raw, model, controller, problem, sync, pendingScroll;
  const range = () => limits(state.anchor, state.period);
  const overview = () => state.page === 'overview';

  // 多日图表与回看共用事件和样式，首次离开总览时并行加载。保留普通脚本，兼容 file: 预览。
  const assets = new Map();
  let chartsReady = typeof reviewPage !== 'undefined';
  let chartsFailed = false;
  function asset(url) {
    if (assets.has(url)) return assets.get(url);
    const promise = new Promise((resolve, reject) => {
      const css = url.endsWith('.css');
      const node = document.createElement(css ? 'link' : 'script');
      if (css) Object.assign(node, { rel: 'stylesheet', href: url });
      else Object.assign(node, { async: false, src: url });
      node.onload = resolve;
      node.onerror = () => {
        assets.delete(url);
        node.remove();
        reject(new Error(url));
      };
      document.head.insertBefore(node, $('link[href="pickers.css"]'));
    });
    assets.set(url, promise);
    return promise;
  }

  // 桌面端连续快速操作时合并超出频率的中间状态，防止 Chromium 丢弃最后一次导航。
  let burstStart = 0, writes = 0, pendingHistory;
  function remember(push = false) {
    const info = {
      timeTrace: true,
      view,
      ...state,
      sample,
      part: $('#part').selectedIndex,
      start: $('#start').value,
      end: $('#end').value,
      scroll: push ? 0 : pageScrollTop(),
      inner: push
        ? {}
        : Object.fromEntries(
            [...panel.querySelectorAll('[data-scroll-id]')].map((el) => [el.dataset.scrollId, el.scrollTop]),
          ),
    };
    const url = new URL(location.href);
    if (state.date === maxDay()) url.searchParams.delete('date');
    else url.searchParams.set('date', state.date);
    if (sample) url.searchParams.set('demo', '');
    else url.searchParams.delete('demo');
    if (overview()) url.searchParams.delete('page');
    else url.searchParams.set('page', state.page);
    if (state.period === 'day') url.searchParams.delete('period');
    else url.searchParams.set('period', state.period);
    const target = location.protocol === 'file:' ? location.href : url.href;
    if (desktop) {
      clearTimeout(pendingHistory);
      const now = performance.now();
      if (now - burstStart >= 1000) {
        burstStart = now;
        writes = 0;
      }
      // 数据源切换必须同步生效，避免旧页面的延迟历史覆盖新的示例标志。
      if (++writes > 12 && history.state?.sample === sample) {
        pendingHistory = setTimeout(() => history.replaceState(info, '', target), 150);
        return;
      }
    }
    history[push ? 'pushState' : 'replaceState'](info, '', target);
  }
  function scrollBack() {
    if (!pendingScroll) return;
    for (const el of panel.querySelectorAll('[data-scroll-id]')) {
      const top = pendingScroll.inner?.[el.dataset.scrollId];
      if (top != null) restoreScroll(el, top);
    }
    restoreScroll(pageScroller(), pendingScroll.scroll, 0);
    pendingScroll = null;
  }
  // 顶栏切页沿用统计范围。正文里的跳转仍由 go 带上目标记录。
  function resetSelection({ page, period, anchor, date = anchor } = state) {
    state = { page, period, date, anchor, key: '', hour: null, focus: null };
    day = currentDate = state.date;
    pendingScroll = null;
    pickers.close();
    if (chartsReady) reviewPage.clear();
    resetOverview();
    // 同页重绘会从旧节点恢复搜索词、展开项和滚动位置，重新进入时不沿用。
    $('#screen').replaceChildren();
    panel.replaceChildren();
    panel.onclick = null;
    const scroller = pageScroller();
    if (scroller === document.documentElement) window.scrollTo(0, 0);
    else restoreScroll(scroller, 0, 0);
  }
  function startPage(page) {
    // 包括从设置点回正在看的页面，不重置正在读的记录。
    if (page === state.page) return;
    // 同一统计区间内保留点选日。顶栏总览仍显示区间基准日，“当天总览”直接进入点选日。
    resetSelection({ ...state, date: page === 'overview' ? state.anchor : state.date });
    return go(page);
  }
  function go(page, changes = {}) {
    if (page === state.page) return;
    remember();
    const period =
      page === 'overview' ? 'day' : page === 'trends' && state.period === 'day' ? 'week' : state.period;
    const anchor = period === state.period ? state.anchor : state.date;
    state = { ...state, page, period, anchor, ...changes };
    if (period === 'day') state.anchor = state.date;
    remember(true);
    load({ scroll: 0 });
  }
  function syncDateNavigation(from, to) {
    const limit = maxDay();
    $('#date').max = limit;
    $('#date').value = state.date;
    $('#date').min = state.period === 'week' ? '0001-01-07' : '0001-01-01';
    $('#prev').disabled = from <= '0001-01-01';
    $('#next').disabled = to >= limit;
    $('#today').hidden = state.date === limit;
  }
  function setDate(date, period = state.period, user = false) {
    if (date > maxDay() || !/^\d{4}-\d\d-\d\d$/.test(date) || date.startsWith('0000')) {
      $('#date').value = state.date;
      return;
    }
    if (user && date === state.date && date === state.anchor && period === state.period) return;
    state = { ...state, date, period, anchor: date, focus: null };
    lastToday = today();
    offset = null;
    remember();
    // 慢请求期间仍能按目标日期连续前进或后退，正文和可见日期等数据就绪再一起切换。
    if (user && overview() && !sample) syncDateNavigation(date, date);
    return load(null, user && overview() ? 'calendar' : 'load');
  }
  function source(useSample) {
    if (localOnly) return;
    if (!sample) localDay = day;
    sample = sampleOnly || useSample;
    state.key = '';
    state.hour = null;
    selected = '';
    cacheKey = '';
    setDate(sample ? sampleDate : localDay);
  }

  function closeMenus(animate = false) {
    for (const panel of document.querySelectorAll('.toolPanel')) {
      if (panel.hidden || panel.inert) continue;
      panel.previousElementSibling.setAttribute('aria-expanded', 'false');
      dayMotion.dismiss(panel, animate, () => { panel.hidden = true; });
    }
  }
  function initTools() {
    document.addEventListener('click', (event) => {
      const summary = event.target.closest('summary');
      if (summary) {
        const group = summary.parentElement;
        requestAnimationFrame(() => {
          if (group.isConnected) dayMotion.expand(group);
        });
      }
      if (
        event.defaultPrevented ||
        event.target.closest(
          'button,a,input,label,select,textarea,summary,dialog,.toolMenu,[contenteditable],[data-seek]',
        )
      )
        return;
      resetTide();
    });
    document.addEventListener('keydown', (event) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        event.isComposing ||
        event.target.closest('input,textarea,select,dialog,.toolMenu,[contenteditable]')
      )
        return;
      resetTide();
    });
    $('#themeList').innerHTML = $('#settings .viewChoices').innerHTML;
    for (const menu of document.querySelectorAll('.toolMenu')) {
      const [toggle, list] = menu.children;
      toggle.onclick = () => {
        const open = list.hidden || list.inert;
        closeMenus(true);
        if (open) {
          if (list.inert) {
            list.inert = false;
            for (const a of list.getAnimations()) a.cancel();
          }
          toggle.setAttribute('aria-expanded', 'true');
          list.hidden = false;
          list.querySelector('[aria-pressed=true],input:checked')?.focus({ preventScroll: true });
        }
      };
      menu.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          closeMenus(true);
          toggle.focus();
        } else if (e.target === toggle && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
          e.preventDefault();
          if (list.hidden) toggle.click();
        } else if (list === $('#themeList') && !list.hidden) {
          const cards = [...list.querySelectorAll('button')];
          const index = cards.indexOf(e.target);
          const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2 }[e.key];
          if (index < 0 || !step) return;
          e.preventDefault();
          cards[(index + step + cards.length) % cards.length].focus();
        }
      });
      menu.addEventListener('focusout', (e) => {
        // 点击明暗文字时焦点会先短暂落到 body，等 label 把点击转给单选项。
        // 已在淡出的菜单不再立即隐藏，让收起动画播完。
        if (e.relatedTarget && !menu.contains(e.relatedTarget) && !list.inert) closeMenus();
      });
    }
    document.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.toolMenu')) closeMenus(true);
    });
    $('#themeList').addEventListener('click', (e) => {
      if (!e.target.closest('button')) return;
      closeMenus(true);
      $('#themeToggle').focus({ preventScroll: true });
    });
    const light = () => {
      const checked = $('#lightList input:checked');
      $('#lightToggle').innerHTML = checked.nextElementSibling.innerHTML;
      $('#lightToggle').setAttribute('aria-label', '明暗模式，当前' + checked.getAttribute('aria-label'));
    };
    $('#lightList').addEventListener('click', (e) => {
      if (!e.target.matches('input')) return;
      closeMenus(true);
      $('#lightToggle').focus({ preventScroll: true });
      light();
    });
    document.addEventListener('change', (e) => {
      if (e.target.name === 'theme') light();
    });
    $('#resetSettings').addEventListener('click', light);
    light();
    $('#pages').onclick = (event) => {
      const target = event.target.closest('button');
      if (target) startPage(target.dataset.page);
    };
    $('#period').onclick = (event) => {
      const next = event.target.closest('button')?.dataset.period;
      if (next && next !== state.period) setDate(state.date, next, true);
    };
    for (const [id, n] of [
      ['#prev', -1],
      ['#next', 1],
    ])
      $(id).onclick = () => {
        const date =
          state.period === 'month'
            ? month(state.date, n)
            : shift(state.anchor, n * (state.period === 'day' ? 1 : 7));
        setDate(date > maxDay() ? maxDay() : date, state.period, true);
      };
    $('#today').onclick = () => setDate(maxDay(), state.period, true);
    $('#date').onchange = (e) => setDate(e.target.value || state.date, state.period, true);
    $('#retryDate').onclick = () => setDate($('#retryDate').dataset.date, 'day', true);
    if ($('#source')) $('#source').onchange = (e) => source(e.target.value === 'sample');
  }

  function frame() {
    const { page, period, date } = state;
    if (root.dataset.page !== page) {
      root.dataset.page = page;
      document.title = 'HourInk · ' + pages[page];
      dayMotion.navigate($('#pages'), page);
    }
    if (root.dataset.view !== view) {
      root.dataset.view = view;
      appearance.viewChanged();
      const chosen = $('#themeList [data-view="' + view + '"]');
      const label = chosen.querySelector('strong');
      $('#themeToggle').innerHTML = chosen.querySelector('svg').outerHTML + label.outerHTML;
      $('#themeToggle').setAttribute('aria-label', '界面主题，当前' + label.textContent);
      for (const b of document.querySelectorAll('.viewChoices button'))
        b.setAttribute('aria-pressed', String(b.dataset.view === view));
    }
    const source = sample ? 'sample' : 'local';
    if (root.dataset.source !== source) root.dataset.source = source;
    if ($('#source')) {
      $('#source').value = source;
      pickers.sync($('#source'));
    }
    if (sampleOnly) $('#sourceTrigger').disabled = true;
    pickers.sync($('#part'));
    $('#rangeLabel').textContent = $('#start').value + ' – ' + $('#end').value;
    $('#range').setAttribute('aria-label', '编辑时段，' + $('#rangeLabel').textContent);
    $('#screen').hidden = !overview();
    panel.hidden = overview();
    $('#period').hidden = overview();
    $('#analyze').hidden = !overview();
    const [from, to] = range();
    syncDateNavigation(from, to);
    updateClock();
    $('#today').textContent = sample ? '示例日' : '今天';
    $('#today').title = sample ? '回到示例日' : '回到今天';
    const unit = { day: '天', week: '周', month: '月' }[period];
    $('#prev').title = '前一' + unit;
    $('#next').title = '后一' + unit;
    for (const id of ['#prev', '#next']) $(id).setAttribute('aria-label', $(id).title);
    $('#calendar').title = '选择日期 · ' + zone;
    const prefix = overview() && !sample && date === today() ? '今天 · ' : '';
    const caption = prefix + dateCaption([from, to], period, maxDay());
    const label = $('#dateLabel');
    const shortDay = period === 'day' && caption.length <= 10 && caption.includes('　');
    label.textContent = caption;
    label.classList.toggle('shortDay', shortDay);
    if (shortDay && label.replaceChildren) {
      const [md, weekday] = caption.split('　');
      const suffix = document.createElement('small');
      suffix.textContent = weekday;
      label.replaceChildren(md, suffix);
    }
    $('#dateLabel').classList.toggle('compact', caption.length > 12);
    $('#dateLabel').classList.toggle('numeric', caption.includes('/'));
    $('#range').hidden = $('#part').selectedIndex !== 4;
    $('#chartTip').hidden = true;
    for (const b of document.querySelectorAll('#period button')) {
      b.hidden = b.dataset.period === 'day' && page === 'trends';
      b.setAttribute('aria-pressed', String(b.dataset.period === period));
    }
    for (const b of document.querySelectorAll('.periodPicker button'))
      b.setAttribute('aria-pressed', String(+b.dataset.part === $('#part').selectedIndex));
    if (overview()) return;
    panel.setAttribute('aria-label', pages[page]);
    $('#sourceLabel').dataset.source = sample ? 'sample' : problem || (sync?.ok === false && sync.automatic !== false) ? 'offline' : 'local';
    $('#sourceLabel').textContent = sample ? '示例数据' : problem ? '未连接' : '本机记录';
    showSyncStatus(sync, problem);
  }

  // 每次切换范围都会取消原请求。只有同一份无标题快照才允许复用。
  let cacheKey = '';
  let ready;
  function load(back, reason = 'load') {
    ready = loadPage(back, reason);
    return ready;
  }
  async function loadPage(back, reason) {
    const silent = reason === 'silent';
    if (!silent) $('#retryDate').hidden = true;
    pendingScroll = back;
    controller?.abort();
    if (!silent && chartsReady) reviewPage.clear();
    day = currentDate = state.date;
    zone = browserZone();
    if (overview()) {
      panel.replaceChildren();
      panel.onclick = null;
      cacheKey = '';
      selected = state.key;
      await loadDay(reason);
      if (overview()) scrollBack();
      return;
    }
    const id = ++request;
    if (!chartsReady) {
      chartsFailed = false;
      render();
      try {
        const files = ['range-charts', 'trends', 'applications', 'review-visual', 'review'];
        await Promise.all(files.flatMap((file) => [asset(file + '.css'), asset(file + '.js')]));
      } catch {
        if (id !== request) return;
        chartsFailed = true;
        return render();
      }
      if (id !== request) return;
      chartsReady = true;
    }
    const [from, to] = range();
    const identity = [sample, zone, from, to].join('/');
    if (identity !== cacheKey || (!silent && problem)) {
      raw = model = sync = problem = null;
    } else if (raw && !silent) {
      render();
      return;
    }
    const bounds = dates([from, to]);
    if (sample) {
      raw = bounds.map(periodData.example);
    } else {
      const query = new URLSearchParams({ from, to, tz: zone });
      const current = (controller = new AbortController());
      if (!silent) render();
      try {
        const response = await requestData('/api/range?' + query, {
          cache: 'no-store',
          signal: AbortSignal.any([current.signal, AbortSignal.timeout(15000)]),
        });
        if (!response.ok) throw Error('range');
        const result = await response.json();
        if (current.signal.aborted || (silent && reviewPage.privateSearch)) return;
        const map = new Map(result.days.map((d) => [d.date, d]));
        const next = bounds.map((date) => ({ ...(map.get(date) || { date, failed: true }), sync: result.sync }));
        // 截止相同也可能补录；跨进已选时段时，即使没有新记录也要更新等待状态。
        const started = model?.days.some((d, i) => d.status === '尚未到该时段' &&
          next[i].startMs + d.ranges[0][0] * 60000 <= Date.now());
        if (silent && !problem && !started && sync?.at === result.sync?.at && sameSnapshot(raw, next)) return;
        sync = result.sync;
        raw = next;
      } catch {
        if (current.signal.aborted) return;
        problem = true;
        render(silent ? 'silent' : 'load');
        return;
      }
    }
    cacheKey = identity;
    problem = false;
    model = null;
    render(silent ? 'silent' : 'load');
  }
  function draw(reason, action) {
    if (!chartsReady) {
      panel.innerHTML = chartsFailed
        ? '<div class="empty">页面资源加载失败　<button class="link" data-reload>重试</button></div>'
        : '<div class="empty" role="status">载入图表中…</div>';
      return;
    }
    if (!raw) {
      panel.innerHTML =
        '<div class="empty">' +
        (problem
          ? '未能读取本机记录　<button class="link" data-reload>重新连接</button>'
          : '读取本机记录中…') +
        '</div>';
      return;
    }
    const part = $('#part').selectedIndex;
    const label = partNames[part] || $('#start').value + '–' + $('#end').value;
    const scope = (state.period !== 'day' && part ? '每天' : '') + label;
    if (!model || ['load', 'start', 'end', 'part', 'estimates'].includes(reason))
      model = periodData.model(raw, part, filterRange(), maxDay());
    if (model.days.every((d) => !d.ranges.length)) {
      panel.innerHTML = '<div class="empty">请选择同一天内的有效时段</div>';
      dayMotion.screen(panel, reason, view, state.page, action);
      return;
    }
    const selectedDay = model.days.find((d) => d.date === state.date) || model.days.at(-1);
    const controls = { state, model, selectedDay, scope, raw, go, change, redraw: () => draw('local') };
    const prior = state.page === 'review' && reason === 'local' ? dayMotion.position(panel) : null;
    const active = document.activeElement;
    const previous = panel.contains(active) && (active.id || Object.keys(active.dataset).length);
    const positions = [...panel.querySelectorAll('[data-scroll-id]')]
      .filter((el) => !el.hasAttribute('data-follow-latest') || el.scrollHeight - el.clientHeight - el.scrollTop > 2)
      .map((el) => [el.dataset.scrollId, el.scrollTop]);
    const open = [...panel.querySelectorAll('details')].map((el) => el.open);
    panel.querySelector('.refreshWarning')?.remove();
    if (state.page === 'review') reviewPage.show(panel, controls);
    else if (state.page === 'apps') showApplications(panel, controls);
    else showTrends(panel, controls);
    if (problem)
      panel.insertAdjacentHTML(
        'afterbegin',
        '<p class="reportNotice refreshWarning">暂时无法更新，正在显示已读取的记录。 <button class="link" data-reload>重试</button></p>',
      );
    if (reason !== 'load') {
      for (const [id, top] of positions) {
        const el = panel.querySelector('[data-scroll-id="' + id + '"]');
        if (el && (!el.hasAttribute('data-follow-latest') || reason === 'silent' || action === 'hour'))
          restoreScroll(el, top);
      }
      if (reason !== 'view')
        panel.querySelectorAll('details').forEach((el, i) => {
          if (open[i]) el.open = true;
        });
      if (previous && !active.isConnected) {
        const replacement = active.id
          ? document.getElementById(active.id)
          : [...panel.querySelectorAll('button')].find(
              (b) =>
                Object.keys(active.dataset).every((k) => b.dataset[k] === active.dataset[k]) &&
                b.getClientRects().length,
            );
        replacement?.focus({ preventScroll: true });
      }
    }
    scrollBack();
    if (state.page === 'review' &&
        (reason === 'view' || reason === 'local' || (reason === 'silent' && reviewPage.followingLatest)))
      reviewPage.alignSelection();
    dayMotion.screen(panel, reason, view, state.page, action, prior);
  }
  function resetTide() {
    if (!chartsReady || view !== 'a' || overview() || $('dialog[open]')) return;
    if (state.page === 'review') reviewPage.resetSeek();
    else tideProbes.get(panel.querySelector('.rcWaves'))?.(null);
  }
  function change(diff, action = Object.keys(diff).find((k) => state[k] !== diff[k])) {
    Object.assign(state, diff);
    day = currentDate = state.date;
    remember();
    render('local', action);
  }
  function detailLinks(rows, source, filtered = rows) {
    const date = source.date || currentDate;
    const first = filtered[0];
    const key = first && filtered.every(r => r.key === first.key) ? first.key : '';
    // 搜索时保留操作区的原始宽高，避免按钮增减或换行带动输入框。
    $('#detailApp').hidden = !rows.length || !rows.every(r => r.key === rows[0].key);
    $('#detailApp').disabled = $('#detailReview').disabled = !first;
    $('#detailReview').textContent = rows.length > 1 ? '从首条回看' : '回看前后记录';
    function leave(page, focus) {
      for (const d of document.querySelectorAll('dialog[open]')) d.close();
      go(page, { date, key, focus });
    }
    $('#detailApp').onclick = () => leave('apps', null);
    $('#detailReview').onclick = !first ? null : () =>
      leave('review', {
        at: first.s,
        from: first.s,
        to: first.e,
        date,
      });
  }

  panel.addEventListener('click', (e) => {
    if (e.target.closest('[data-reload]')) {
      cacheKey = '';
      load();
    }
  });
  function restore(info) {
    pickers.close();
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    closeMenus();
    // 浏览历史恢复查询条件，界面始终使用最近一次选择的主题。
    sample = !localOnly && (sampleOnly || info.sample);
    $('#part').selectedIndex = info.part;
    $('#start').value = info.start;
    $('#end').value = info.end;
    const { page, period, date, anchor, key, hour, focus } = info;
    state = { page, period, date, anchor, key, hour, focus };
    offset = null;
    load(info);
  }
  function init() {
    appearance.init();
    pickers.init();
    initTools();
    // 窗口贴边、字号或筛选项导致换行时，以实际可见的头尾高度计算图表空间。
    const sheet = $('main > .page');
    if (sheet.style) {
      const top = $('body > header'), tools = $('.toolbar'), foot = $('main footer');
      const measure = () => {
        if (!tools.offsetHeight) return;
        sheet.style.setProperty('--header-height', Math.ceil(top.getBoundingClientRect().height) + 'px');
        const trim = tools.getBoundingClientRect().height + foot.getBoundingClientRect().height;
        sheet.style.setProperty('--page-trim', Math.ceil(trim) + 'px');
        // 顶栏换行后，列表可用高度会在窗口 resize 事件之后再次改变。
        if (chartsReady && state.page === 'review') reviewPage.onResize();
      };
      const sizes = new ResizeObserver(measure);
      for (const el of [top, tools, foot]) sizes.observe(el, { box: 'border-box' });
    }
    history.scrollRestoration = 'manual';
    window.addEventListener('popstate', (e) => {
      clearTimeout(pendingHistory);
      if (e.state?.timeTrace) restore(e.state);
    });
    if (history.state?.timeTrace) restore(history.state);
    else {
      remember();
      load();
    }
  }
  return {
    init,
    frame,
    draw,
    fromTray(key) {
      closeMenus();
      for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
      $('#part').selectedIndex = 0;
      resetSelection({ page: key ? 'apps' : 'overview', period: 'day', anchor: maxDay() });
      state.key = key || '';
      cacheKey = '';
      remember();
      return load();
    },
    changeTheme(next) {
      if (view === next) return;
      pickers.close();
      view = next;
      save('view', view);
      // 换肤不改变范围、选中项或搜索，不重取数据，也不把窗口标题写入历史。
      remember();
      return render('view');
    },
    range,
    go,
    source,
    detailLinks,
    validRange(wall) {
      const clocks = overview() ? [timeline] : (raw || []).map(dayClock);
      return clocks.some((clock) => periodData.span(clock, 4, wall).some(([a, b]) => b > a));
    },
    get overview() {
      return overview();
    },
    get ready() {
      return ready;
    },
    get syncStatus() {
      return overview() ? data?.sync : sync;
    },
    selectApp(key) {
      state.key = key;
      remember();
    },
    filterChanged() {
      model = null;
      if (chartsReady) reviewPage.clear();
      state.focus = null;
      remember();
    },
    follow(date) {
      state.date = state.anchor = date;
      remember();
    },
    refresh() {
      const now = today();
      const midnight = now !== lastToday && state.anchor === lastToday;
      lastToday = now;
      if (zone !== browserZone() || midnight || state.date > now) {
        cacheKey = '';
        state.hour = null;
        return setDate(midnight || state.date > now ? now : state.date);
      } else if (range()[1] >= now && chartsReady && !reviewPage.privateSearch) return load(null, 'silent');
    },
  };
})();
workspace.init();
