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

  // 纸面上方的两组等高线，取主题强调色。窄窗时给数值让位。
  function landscape() {
    const contours = (count, line, shade, density) =>
      Array.from({length: count}, (_, i) =>
        `<path data-ridge pathLength="1" d="${line(i)}" fill="none" stroke="${shade}" stroke-width=".86" opacity="${(density - i * .017).toFixed(3)}"/>`).join('');
    const far = i => `M0 ${115+i*3} Q39 ${111+i*4} 81 ${89+i*4}T162 ${80+i*4} C243 ${110+i*5} 302 ${43+i*5} 385 ${54+i*3.2}`;
    const near = i => `M0 ${82+i*4} C97 ${71+i*3} 186 ${148+i*2} 252 ${113+i*3} S339 ${81+i*3} 385 ${74+i*4}`;
    // 位移、远近与振翅分层，保持两笔翼尖的粗细和山脊的位置稳定。
    const bird = (plane, scale) => `<g class="bookFlight ambient ${plane}" opacity="0">
      <g transform="scale(${scale})"><path class="bookWing ambient" fill="var(--ink)"
        d="M-11 -3 Q-4 -4 0 0 Q4 -4 10 -3 Q4 -2 0 2 Q-4 -2 -11 -3Z"/></g></g>`;
    return `<div class="bookScene" aria-hidden="true">
    <svg class="bookAir" viewBox="0 0 385 154">
      <defs><radialGradient id="bookAureole">
        <stop offset=".54" stop-color="var(--bar)"/><stop offset="1" stop-color="var(--bar)" stop-opacity="0"/>
      </radialGradient></defs>
      <circle class="bookDawn ambient" cx="239" cy="66" r="63" fill="url(#bookAureole)" opacity="0"/>
      <circle cx="239" cy="66" r="38" fill="var(--bar, var(--accent))" opacity=".83"/>
      ${bird('bookDistant', .63)}${bird('bookNear', 1)}
    </svg>
    <svg class="bookHills" viewBox="0 0 385 154">
      <path d="${far(0)}V155H0Z" fill="var(--canvas)"/>
      ${contours(12, far, 'var(--bar, var(--accent))', .68)}
      <path d="${near(0)}V155H0Z" fill="var(--canvas)"/>
      ${contours(17, near, 'var(--muted)', .56)}
    </svg></div>`;
  }

  function entry(group, previous, max) {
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
        <span aria-hidden="true" class="bookMeasure"><i style="width:${100 * used / max}%"></i></span>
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
        ${lead ? `<span class="bookLead" title="${title}"><span>${esc(name(lead.key))}</span><small>${portions[i]}</small></span>` : ''}
      </button>
    </div>`;
  }

  function body({ part, minutes, entries, from, to }, i) {
    if (!entries.length) return `<section id="bookBody-${i}" hidden></section>`;
    const max = entries.reduce((m, group) => Math.max(m, total(group.list)), 0);
    const list = entries.map((group, j) => entry(group, entries[j - 1], max));
    const first = entries[0].s, last = entries.at(-1).e;
    const format = last - first < 1 ? exactClock : clock;
    return `<section class="bookBody" id="bookBody-${i}" aria-labelledby="bookTitle-${i}" ${i === chosen ? '' : 'hidden'}>
      <header class="bookHeading">
        <strong>${partNames[part]}</strong>
        <span>${format(first)} – ${format(last)}　·　${entries.length} 段</span>
        ${overviewDeltas.period(minutes, Math.max(from, lo), Math.min(to, hi))}
        ${overviewReview(first)}
      </header>
      <ol class="bookEntries" aria-label="${partNames[part]}记录">${list.join('')}</ol>
    </section>`;
  }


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
        <div class="bookCaption">${scopeLabel()}${comparison.cutoff ? ' · 同步至 ' + comparison.cutoff : ''}</div>
        <button class="bookTotal big" data-total aria-haspopup="dialog" title="查看使用明细 · ${exactDuration(minutes)}">${duration(minutes, true)}</button>
        ${compare ? `<button class="bookCaption" data-analysis aria-haspopup="dialog">${compare}</button>` : ''}
      </div>
      <div class="bookStory">${overviewLeader()}${overviewDeltas.peakButton(undefined, '整点高峰')}</div>
      ${landscape()}
    </div>
    <div class="bookChapters">
      <div class="bookIndex" role="group" aria-label="选择章节">
        <div class="bookTitle"><h2>时段目录</h2><span>${Number(currentDate.slice(5, 7))} 月 ${Number(currentDate.slice(-2))} 日</span></div>
        ${chapters.map(heading).join('')}
        <div class="bookTools">
        <button type="button" data-details aria-haspopup="dialog">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg>查找记录
        </button>
          ${selector}
        </div>
      </div>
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
    old.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
    old.hidden = true;
    toggle.setAttribute('aria-expanded', 'true');
    const next = document.getElementById(toggle.getAttribute('aria-controls'));
    next.hidden = false;
    if (next.animate && root.dataset.motion !== 'reduce') {
      next.querySelector('.bookEntries').animate({ opacity: [.35, 1], transform: ['translateY(4px)', 'none'] },
        { id: 'timetrace', duration: 275, easing: 'cubic-bezier(.2,.75,.22,1)' });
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
