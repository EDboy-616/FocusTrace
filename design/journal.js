'use strict';

// 按当地时段切开记录后再合并。跨过午间或傍晚的窗口只计入各章实际占用的部分。
function journal() {
  const chapters = periods
    .slice(1)
    .flatMap((part, i) =>
      timeline.period(part).map(([from, to]) => {
        const rows = clip(events, from, to);
        return { part: i + 1, minutes: total(rows), entries: sessions(rows, gap), from, to };
      }),
    )
    .filter((chapter) => chapter.minutes > 0)
    .sort((a, b) => a.from - b.from);
  const portions = shares(chapters.map((chapter) => chapter.minutes));
  const count = sum(chapters.map((chapter) => chapter.entries.length));
  const date = new Date(currentDate + 'T00:00:00Z');
  const day = pad(date.getUTCDate());
  const month = date.getUTCMonth() + 1;
  const weekday = '日一二三四五六'[date.getUTCDay()];
  const compare = compareLabel();
  const first = events[0].s,
    last = events.at(-1).e;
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

  function chapter({ part, minutes, entries, from, to }, i) {
    const list = entries.map((group, j) => entry(group, entries[j - 1]));
    const remaining = list.length - 4;
    const more = remaining > 1;
    // 当天最后一章保留首三段和末段。只把中间记录放进折叠区，展开时仍按原顺序阅读。
    const keepLast = more && !sample && currentDate === today() && i === chapters.length - 1;
    const head = keepLast ? 3 : 4;
    const id = 'bookMore-' + currentDate + '-' + lo + '-' + hi + '-' + gap + '-' + i;
    const summary =
      chapters.length === 1 ? apps.length + ' 个应用'
        : entries.length === 1 ? '占用时 ' + portions[i]
        : duration(minutes) + ' <span>·</span> ' + portions[i];
    return `<section class="bookChapter">
      <div class="bookHeading">
        ${mark(part)}
        <h2>${partNames[part]}</h2>
        <div class="bookShare">${summary}</div>
        ${overviewDeltas.period(minutes, Math.max(from, lo), Math.min(to, hi))}
      </div>
      <div class="bookBody${keepLast ? ' bookCurrent' : ''}">
      <ol class="bookEntries">${(more ? list.slice(0, head) : list).join('')}</ol>
      ${
        more
          ? `<details class="bookMore" id="${id}" ${document.getElementById(id)?.open ? 'open' : ''}>
        <summary id="${id}-toggle"><span>${keepLast ? '展开中间' : '再看'} ${remaining} 段</span><span>收起</span></summary>
        <ol class="bookEntries" start="${head + 1}">${list.slice(head, head + remaining).join('')}</ol>
      </details>`
          : ''
      }
      ${keepLast ? `<ol class="bookEntries" start="${list.length}">${list.at(-1)}</ol>` : ''}
      </div>
    </section>`;
  }

  return `<article class="bookPage" aria-label="时间手札">
    <div class="bookMast">
      <div class="bookDate" aria-hidden="true">
        <svg class="bookSeal" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-linecap="round">
          <circle cx="50" cy="50" r="48.5" stroke-width="1.65" stroke-dasharray="52 2.6 29 2 99 2.8 8 2.4 110"/>
          <circle cx="50" cy="50" r="45.5" stroke-width="1.15" stroke-dasharray=".3 3.23" opacity=".76"/>
          <circle cx="50" cy="50" r="42.5" stroke-width="1.2"/>
          <path d="M14 32h17m38 0h17M14 68h17m38 0h17"/>
          <path fill="currentColor" stroke="none" d="M18 43q0 7 6 7-6 0-6 7 0-7-6-7 6 0 6-7Zm64 0q0 7 6 7-6 0-6 7 0-7-6-7 6 0 6-7Z"/>
        </svg>
        <span>${month} 月</span><b>${day}</b><span>周${weekday}</span>
      </div>
      <svg class="bookFleuron" aria-hidden="true" viewBox="0 0 116 20" fill="currentColor">
        <path d="M0 10 21 9l8 1-8 1Zm116 0L95 9l-8 1 8 1Z"/>
        <circle cx="33" cy="10" r="1.4"/><circle cx="83" cy="10" r="1.4"/>
        <path d="M37 10q6 0 12-5l-3 5 3 5q-6-5-12-5Zm42 0q-6 0-12-5l3 5-3 5q6-5 12-5Z"/>
        <path fill="none" stroke="currentColor" stroke-width="1.3" d="M54 6q0-3 4-5 4 2 4 5 3 0 5 4-2 4-5 4 0 3-4 5-4-2-4-5-3 0-5-4 2-4 5-4Z"/>
        <path d="M58 5.5 61.5 10 58 14.5 54.5 10Z"/>
      </svg>
      <div class="bookIntro">
        <button class="bookTotal big" data-total aria-haspopup="dialog" title="查看使用明细 · ${exactDuration(minutes)}">${duration(minutes, true)}</button>
        <div class="bookCaption">${scopeLabel()}${comparison.cutoff ? ' · 同步至 ' + comparison.cutoff : ''}</div>
      </div>
      <div class="bookStory">
        <strong>${last - first < 1 ? exactClock(first) + ' – ' + exactClock(last) : clock(first) + ' – ' + clock(last)}<span>共 ${count} 段</span></strong>
        ${compare ? '<span>' + compare + '</span>' : ''}
      </div>
      <div class="bookTools">
        <button type="button" data-details aria-haspopup="dialog">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg>查找记录
        </button>
        ${selector}
      </div>
    </div>
    <div class="bookChapters">${chapters.map(chapter).join('')}</div>
  </article>`;
}

// 明细复用当前筛选和估算口径，保留记录的来源行号；窗口标题只由明细里的开关按需请求。
document.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-book-from]');
  if (!button) return;
  const from = +button.dataset.bookFrom,
    to = +button.dataset.bookTo;
  const time = to - from < 1 ? exactClock : clock;
  openDetails(clip(events, from, to), time(from) + ' – ' + time(to));
});
