'use strict';

// 按当地时段切开记录后再合并。跨过午间或傍晚的窗口只计入各章实际占用的部分。
function journal() {
  const chapters = periods
    .slice(1)
    .flatMap((part, i) =>
      timeline.period(part).map(([from, to]) => {
        const rows = clip(events, from, to);
        return { part: i + 1, minutes: total(rows), entries: sessions(rows, gap), lead: rank(rows)[0], from, to };
      }),
    )
    .filter(({ from, to }) => from < hi && to > lo)
    .sort((a, b) => a.from - b.from);
  const portions = shares(chapters.map((chapter) => chapter.minutes));
  const context = [currentDate, sample, zone, lo, hi].join('/');
  const old = $('.bookPage');
  const previous = old?.dataset.bookContext === context ? old : null;
  const opened = previous?.querySelector('.bookToggle[aria-expanded=true]')?.dataset.bookChapter;
  const available = (chapter) => chapter?.minutes > 0;
  // 今天优先读最近有记录的一章。刷新和更改合并间隔时保留主动选中的章节。
  const chosen = available(chapters[opened]) ? +opened
    : liveMinute == null ? chapters.findIndex(available) : chapters.findLastIndex(available);
  const compare = compareLabel(true);
  const selector = options(
    'gap',
    '手札时段合并间隔',
    [[0, '只合并相连记录'], ...[3, 5, 10, 30, 60].map((n) => [n, '间隔 ' + n + ' 分内合并'])],
    gap,
  );

  // 日出、日中、星月是各章的页眉标识，不表示实际天气。
  function mark(part) {
    const signs = [
      '<path d="M7 36h82M16 42h26m6 0h29M36 48h19M25 35a20 20 0 0 1 40 0" />' +
        '<path d="M45 2v7M22 10l5 6M12 22l7 3M68 10l-5 6m15 6-7 3" />',
      '<circle cx="44" cy="26" r="15"/><path d="M44 2v4m0 40v4M20 26h4m40 0h4M27 9l3 3m28 28 3 3M27 43l3-3M58 12l3-3M8 35h16m46-18h17m-9 6h12" />',
      '<path d="M51 5a21 21 0 1 0 15 33A22 22 0 0 1 51 5Z"/><path d="M68 6q0 9-8 9 8 0 8 9 0-9 8-9-8 0-8-9ZM18 17v8m-4-4h8m60 7v5m-2.5-2.5h5" />',
    ];
    return `<svg class="bookMark" aria-hidden="true" viewBox="0 0 96 52" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${signs[part - 1]}</svg>`;
  }

  function entry(group, previous) {
    const used = total(group.list);
    const time = group.e - group.s < 1 ? exactClock : clock;
    const range = time(group.s) + ' – ' + time(group.e);
    const space = group.e - group.s - used;
    const apps = rank(group.list);
    const lines = apps
      .slice(0, 2)
      .map(
        ({ key, m }) =>
          `<span class="bookApp" title="${esc(name(key))} · ${exactDuration(m)}">${icon(key)}<span>${esc(name(key))}</span>${apps.length > 1 ? '<small>' + duration(m) + '</small>' : ''}</span>`,
      )
      .join('');
    const extras = [
      apps.length > 2 ? '另有 ' + (apps.length - 2) + ' 个应用' : '',
      group.list.some((r) => r.estimated) ? '含估算' : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const note = [extras, space >= 1 / 60 ? '已扣除间隔 ' + duration(space) : '']
      .filter(Boolean)
      .map((s) => '<span>' + s + '</span>')
      .join('');
    const pause = previous ? group.s - previous.e : 0;
    return `<li>
      <button type="button" class="bookEntry" id="bookEntry-${group.s}" data-book-from="${group.s}" data-book-to="${group.e}"
        aria-haspopup="dialog" title="${range} · 使用 ${exactDuration(used)} · 查看明细">
        <span class="bookWhen"><time>${range}</time>${pause > 0 ? '<span class="bookPause">距上一段 ' + duration(pause) + '</span>' : ''}</span>
        <span class="bookApps">${lines}</span>
        ${note ? '<span class="bookNote">' + note + '</span>' : ''}
        <strong class="bookAmount">${duration(used)}</strong>
      </button>
    </li>`;
  }

  function heading({ part, minutes, lead, entries }, i) {
    const title = lead ? esc(name(lead.key)) + ' · ' + exactDuration(lead.m) : '';
    return `<div class="bookChapter">
      ${mark(part)}
      <h2 id="bookTitle-${i}">${partNames[part]}</h2>
      <button type="button" id="bookToggle-${i}" class="bookToggle" data-book-chapter="${i}"
        aria-controls="bookBody-${i}" aria-expanded="${chosen === i}" ${lead ? '' : 'disabled'}
        aria-label="${partNames[part]} · ${lead ? duration(minutes) + ' · ' + entries.length + ' 段 · ' + title : '没有记录'}">
        <strong>${lead ? duration(minutes) : '没有记录'}</strong>
        ${lead ? `<span class="bookLead" title="${title}">${icon(lead.key)}<span>${esc(name(lead.key))}</span><small>${duration(lead.m)}</small></span>` : ''}
      </button>
    </div>`;
  }

  function body({ part, minutes, entries, from, to }, i) {
    if (!entries.length) return `<section id="bookBody-${i}" hidden></section>`;
    const list = entries.map((group, j) => entry(group, entries[j - 1]));
    const first = entries[0].s, last = entries.at(-1).e;
    const format = last - first < 1 ? exactClock : clock;
    return `<section class="bookBody" id="bookBody-${i}" aria-labelledby="bookTitle-${i}" ${i === chosen ? '' : 'hidden'}>
      <header class="bookHeading">
        <strong>${partNames[part]} · ${format(first)} – ${format(last)}</strong>
        <span>${entries.length} 段 · ${portions[i]}</span>
        ${overviewDeltas.period(minutes, Math.max(from, lo), Math.min(to, hi))}
      </header>
      <ol class="bookEntries" aria-label="${partNames[part]}记录">${list.join('')}</ol>
    </section>`;
  }

  const lead = apps[0];
  const previousBody = previous?.querySelector('.bookBody:not([hidden])');
  const top = previousBody?.querySelector('.bookEntries').scrollTop;
  // 给今天的首次打开定位到最新段落。重绘时避免在阅读过程中自动滚动。
  if (top || (!previous && liveMinute != null)) queueMicrotask(() => {
    const entries = $('.bookBody:not([hidden]) .bookEntries');
    if (entries) restoreScroll(entries, top ?? entries.scrollHeight);
  });
  return `<article class="bookPage" aria-label="时间手札" data-book-context="${esc(context)}">
    <div class="bookMast">
      <div class="bookIntro">
        <button class="bookTotal big" data-total aria-haspopup="dialog" title="查看使用明细 · ${exactDuration(minutes)}">${duration(minutes, true)}</button>
        <div class="bookCaption">${scopeLabel()}${comparison.cutoff ? ' · 同步至 ' + comparison.cutoff : ''}${compare ? ' · ' + compare : ''}</div>
      </div>
      <div class="bookStory">
        <button data-app="0" aria-haspopup="dialog" title="${esc(name(lead.key))} · ${exactDuration(lead.m)}">
          最常用 <strong>${esc(name(lead.key))}</strong> ${duration(lead.m)}
        </button>
        ${overviewDeltas.peakButton()}
      </div>
      <div class="bookTools">
        <button type="button" data-details aria-haspopup="dialog">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg>查找记录
        </button>
        ${selector}
      </div>
    </div>
    <div class="bookChapters">
      <div class="bookIndex" role="group" aria-label="选择章节">${chapters.map(heading).join('')}</div>
      ${chapters.map(body).join('')}
    </div>
  </article>`;
}

// 只切换正文的可见性，来回翻章时列表仍在原来的位置，不重建记录。
document.addEventListener('click', ({ target }) => {
  const toggle = target.closest('.bookToggle');
  if (toggle) {
    if (toggle.disabled || toggle.getAttribute('aria-expanded') === 'true') return;
    const previous = $('.bookToggle[aria-expanded=true]');
    previous.setAttribute('aria-expanded', 'false');
    const old = document.getElementById(previous.getAttribute('aria-controls'));
    old.getAnimations().forEach((animation) => animation.cancel());
    old.hidden = true;
    toggle.setAttribute('aria-expanded', 'true');
    const next = document.getElementById(toggle.getAttribute('aria-controls'));
    next.hidden = false;
    if (next.animate && root.dataset.motion !== 'reduce') {
      next.animate({ clipPath: ['inset(0 0 28%)', 'inset(0)'] },
        { id: 'timetrace', duration: 190, easing: 'ease-out' });
    }
    return;
  }
  const button = target.closest('button[data-book-from]');
  if (!button) return;
  const from = +button.dataset.bookFrom,
    to = +button.dataset.bookTo;
  const time = to - from < 1 ? exactClock : clock;
  openDetails(clip(events, from, to), time(from) + ' – ' + time(to));
});
