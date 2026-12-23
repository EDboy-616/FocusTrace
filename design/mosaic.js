'use strict';

// 使用公共的本地应用名、图标和精确时长。各主题都能从摘要直接进入相应明细。
function overviewLeader() {
  const lead = apps[0];
  const title = esc(name(lead.key));
  return `<button class="overviewLeader" data-app="0" aria-haspopup="dialog" title="${title} · ${exactDuration(lead.m)}">
    <span>用时最多</span>${icon(lead.key)}<strong>${title}</strong><span>${duration(lead.m)}</span>
  </button>`;
}
function overviewReview(at = null) {
  const label = at != null ? '回看记录' : fullDay() ? '回看全天' : '回看此时段';
  return `<button class="link forward" data-overview-review="${at ?? ''}">${label}</button>`;
}
document.getElementById('screen').addEventListener('click', (event) => {
  const link = event.target.closest('[data-overview-review]');
  if (!link) return;
  const at = link.dataset.overviewReview;
  workspace.go('review', { key: '', focus: at === '' ? null : { date: currentDate, at: Number(at) } });
});


// 日轮版图。只在这一张图里切换层级，保留应用在全天排名里的索引。
const sunAtlas = (() => {
  // 四个常用应用和一个合并项，和下方时间轴共用同一套色号。
  const capacity = () => 5;
  const rowTotal = (items) => sum(items.map((a) => a.m));
  const screen = document.getElementById('screen');
  const transitions = new WeakMap();
  const expandIcon = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" aria-hidden="true"><path d="M12 3h5v5m-5 0 5-5M8 17H3v-5m0 5 5-5"/></svg>';
  const foldIcon = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" aria-hidden="true"><path d="M12 3v5h5m-5 0 5-5M8 17v-5H3m0 5 5-5"/></svg>';

  function group(list, limit) {
    if (list.length <= limit) return list;
    const start = limit - 1;
    const rest = list.slice(start);
    const ranked = [...list.slice(0, start), { more: true, key: '其他', index: start, m: rowTotal(rest), count: rest.length }];
    const labels = shares(ranked.map((a) => a.m));
    return ranked.map((a, i) => ({ ...a, pct: labels[i] }));
  }

  function tile(app, tone, pattern, subtotal = minutes, moving = false) {
    const label = app.more ? '其他应用' : esc(name(app.key));
    const short = app.more ? label : esc(name(app.key)
      .replace(/^Microsoft (Edge|Word|Excel|Teams|PowerPoint)$/, '$1')
      .replace(/^Visual Studio Code$/, 'VS Code')
      .replace(/^Google Chrome$/, 'Chrome'));
    const action = app.more
      ? 'data-sun-more="' + app.index + '" aria-expanded="false"'
      : 'data-app="' + app.index + '" aria-haspopup="dialog"';
    const marks = app.more ? expandIcon : '<span class="sunIcons">' + icon(app.key) + '</span>';
    const heading = app.more ? '展开其他应用，共 ' + app.count + ' 个' : label;
    const weight = 100 * app.m / subtotal;
    return `<button class="sunTile" ${action} data-tone="${tone}" style="--weight:${weight}"
        aria-label="${heading} ${app.pct} ${duration(app.m)}" title="${heading} · ${exactDuration(app.m)} · ${app.pct}">
        <span class="sunSurface" aria-hidden="true">${sunPatterns.draw(pattern, moving)}</span>
        <span class="sunContent">
          <span class="sunIdentity">${marks}<strong>${label}</strong>${short !== label ? '<strong class="sunBrief">' + short + '</strong>' : ''}</span>
          <span class="sunAmount"><b>${app.pct}</b><span>${duration(app.m)}</span></span>
        </span></button>`;
  }

  function map() {
    const ranked = group(apps, capacity());
    const patterns = sunPatterns.assign(ranked);
    const paint = (app, base) => tile(app, app.more ? 4 : tone(app.index), patterns[app.index], base, app === ranked[0]);
    const [first, ...others] = ranked;
    const remaining = rowTotal(others);
    // 主块在左，余下两行由大到小排列。合并块始终落在右下角。
    const split = others.length <= 2 ? 1 : Math.floor(others.length / 2);
    const rows = [others.slice(0, split), others.slice(split)].filter((row) => row.length);
    const side = !others.length ? '' : `<div class="sunSide" style="--weight:${remaining / minutes * 100}">
      ${rows.map((row) => {
        const total = rowTotal(row);
        return `<div class="sunBand" style="--weight:${total / remaining * 100};--cells:${row.length}">${row.map((app) => paint(app, total)).join('')}</div>`;
      }).join('')}
      </div>`;
    return `<div class="sunFrame"><div class="sunMap" role="group" aria-label="用时版图，小色块保留最小尺寸，占比以数字为准" data-count="${ranked.length}">
      ${paint(first)}${side}</div></div>`;
  }
  // 灰色专留给合并块，其他小块沿用日轮色系。
  function tone(i) {
    return i < 4 ? i : 5 + (i - 4) % 4;
  }
  function railTone(index) {
    const limit = capacity();
    return apps.length > limit && index >= limit - 1 ? 4 : tone(index);
  }

  // 合并块始终在右下角。给收起按钮留出同样的矩形，长列表只滚动上方区域。
  function layout(count, width, height, backWidth, backHeight) {
    const columns = (w, unit) => Math.max(1, Math.floor((w + 0.4) / unit));
    const topCols = columns(width, width < 23 ? 6.9 : 7.55);
    const lowerWidth = width - backWidth - 0.4;
    const bottomCols = columns(lowerWidth, 7.55);
    const upperHeight = height - backHeight - 0.4;
    const capacity = (h) => Math.max(1, Math.floor((h + 0.4) / 5));
    const topMax = capacity(upperHeight);
    const bottomMax = capacity(backHeight);
    const share = lowerWidth * backHeight / (width * upperHeight + lowerWidth * backHeight);
    const desired = Math.max(count - topCols * topMax, Math.ceil(count * share));
    const bottom = Math.max(1, Math.min(count - 1, bottomCols * bottomMax, desired));
    const rows = (n, w, h, cols, max) => Math.max(Math.ceil(n / cols),
      Math.min(n, max, Math.round(Math.sqrt(n * h * 1.6 / w))));
    return [
      count - bottom,
      rows(count - bottom, width, upperHeight, topCols, topMax),
      rows(bottom, lowerWidth, backHeight, bottomCols, bottomMax),
    ];
  }

  function fill(layer, trigger) {
    const origin = trigger.getBoundingClientRect();
    const grid = layer.querySelector('.sunGrid');
    layer.style.setProperty('--back-width', origin.width + 'px');
    layer.style.setProperty('--back-height', origin.height + 'px');
    layer.style.setProperty('--corner', getComputedStyle(trigger).borderTopLeftRadius);
    const box = grid.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const rest = apps.slice(Number(trigger.dataset.sunMore));
    const plan = layout(rest.length, box.width / rem, box.height / rem, origin.width / rem, origin.height / rem);
    if (grid.dataset.plan === plan.join()) return;
    grid.dataset.plan = plan.join();
    const active = grid.contains(document.activeElement) && document.activeElement.dataset.app;
    const labels = shares(rest.map((a) => a.m));
    const patterns = sunPatterns.assign(rest);
    function paint(offset, end, rows) {
      const total = rowTotal(rest.slice(offset, end));
      let html = '';
      for (let r = 0; r < rows; r++) {
        const n = Math.floor((end - offset) / (rows - r));
        const cells = rest.slice(offset, offset + n);
        const subtotal = rowTotal(cells);
        const weight = subtotal / total * 100;
        html += `<div class="sunRow" style="--weight:${weight};--cells:${cells.length}">${cells.map((a, j) => {
          const index = offset + j;
          return tile({ ...a, pct: labels[index] }, tone(index), patterns[index], subtotal);
        }).join('')}</div>`;
        offset += n;
      }
      return html;
    }
    const [split, upperRows, lowerRows] = plan;
    grid.querySelector('.sunField').innerHTML = paint(0, split, upperRows);
    grid.querySelector('.sunShelf').innerHTML = paint(split, rest.length, lowerRows);
    if (active) grid.querySelector('[data-app="' + active + '"]')?.focus({ preventScroll: true });
  }

  const resize = new ResizeObserver(() => {
    const layer = screen.querySelector('.sunLayer');
    if (layer) fill(layer, screen.querySelector('[data-sun-more]'));
    else resize.disconnect();
  });

  function expand(trigger, restore) {
    const frame = trigger.closest('.sunFrame');
    const closing = frame.querySelector('.sunLayer');
    if (closing) {
      if (closing.inert) {
        closing.inert = false;
        frame.querySelector('.sunMap').inert = true;
        trigger.setAttribute('aria-expanded', 'true');
        closing.querySelector('.sunBack').focus({ preventScroll: true });
        move(frame, closing, trigger, true);
      }
      return;
    }
    const start = Number(trigger.dataset.sunMore);
    const rest = apps.slice(start);
    const layer = document.createElement('section');
    layer.className = 'sunLayer';
    layer.setAttribute('aria-label', '其他应用');
    layer.innerHTML = `<div class="sunGroupHead">
      <strong>其他应用</strong><span>${rest.length} 个 · ${duration(rowTotal(rest))}</span><small>组内占比</small>
      </div><div class="sunGrid" role="group" aria-label="其他应用，百分比为组内占比">
      <button type="button" class="sunBack" aria-label="收起其他应用">
        ${trigger.querySelector('.sunArt').outerHTML}<span>${foldIcon}收起</span>
      </button>
      <div class="sunField"></div><div class="sunShelf"></div></div>`;
    frame.append(layer);
    const grid = layer.querySelector('.sunGrid');
    fill(layer, trigger);
    resize.disconnect();
    resize.observe(trigger);
    resize.observe(grid);
    if (restore) restoreScroll(grid.querySelector('.sunField'), restore.top);
    trigger.setAttribute('aria-expanded', 'true');
    const base = frame.querySelector('.sunMap');
    base.inert = true;
    link(null);
    if (!restore || restore.focus) {
      const focused = restore?.key && apps.find((app) => app.key === restore.key);
      const choice = focused && grid.querySelector('[data-app="' + focused.index + '"]');
      (choice || layer.querySelector('.sunBack')).focus({ preventScroll: true });
    }
    if (!restore) move(frame, layer, trigger, true);
  }

  function collapse(frame) {
    const layer = frame.querySelector('.sunLayer');
    if (!layer || layer.inert) return;
    const trigger = frame.querySelector('[data-sun-more]');
    trigger.setAttribute('aria-expanded', 'false');
    frame.querySelector('.sunMap').inert = false;
    layer.inert = true;
    trigger.focus({ preventScroll: true });
    move(frame, layer, trigger, false);
  }
  // 沿用合并块的颜色和底纹，按卡片的实际边界铺开。快速反向点击时从当前帧倒放。
  function move(frame, layer, trigger, opening) {
    const running = transitions.get(layer);
    if (running) {
      for (const animation of running) animation.reverse();
      return;
    }
    if (!layer.animate || document.documentElement.dataset.motion === 'reduce') {
      if (!opening) layer.remove();
      return;
    }
    const origin = trigger.getBoundingClientRect();
    const box = frame.getBoundingClientRect();
    // 裁切外轮廓而不缩放内容，圆角半径和收起按钮的命中区在每一帧都不变。
    const inset = [origin.top - box.top, box.right - origin.right, box.bottom - origin.bottom, origin.left - box.left];
    const small = 'inset(' + inset.map((n) => n + 'px').join(' ') + ' round var(--corner))';
    const color = getComputedStyle(trigger.querySelector('.sunSurface')).backgroundColor;
    const base = frame.querySelector('.sunMap');
    const timing = {
      id: 'timetrace', duration: opening ? 235 : 190, easing: 'cubic-bezier(.32,.06,.18,1)',
      direction: opening ? 'normal' : 'reverse',
    };
    const print = trigger.querySelector('.sunArt').cloneNode(true);
    layer.prepend(print);
    const reveal = layer.animate({
      clipPath: [small, 'inset(0px round var(--corner))'],
      backgroundColor: [color, 'var(--canvas)'],
    }, timing);
    const animations = [
      reveal,
      base.animate({ opacity: [1, 0.75, 0] }, timing),
      print.animate({
        transform: [`scale(${origin.width / box.width}, ${origin.height / box.height})`, 'scale(1, 1)'],
        opacity: [0.5, 0.32, 0],
      }, timing),
      layer.querySelector('.sunBack').animate({ opacity: [0, 0.85, 1] }, timing),
      ...Array.from(layer.querySelectorAll('.sunGroupHead,.sunField,.sunShelf'), (child) =>
        child.animate({ opacity: [0, 0, 0, 0.38, 1] }, timing)),
    ];
    transitions.set(layer, animations);
    reveal.onfinish = () => {
      transitions.delete(layer);
      print.remove();
      if (layer.inert) layer.remove();
    };
  }

  // 后台同步和图标加载不打断浏览。日期、时段、主题变化由正常重绘回到主图。
  function capture(active) {
    const layer = screen.querySelector('.sunLayer:not([inert])');
    if (!layer) return;
    return {
      top: layer.querySelector('.sunField').scrollTop,
      focus: layer.contains(active),
      key: apps[active?.dataset?.app]?.key,
    };
  }
  function restore(state) {
    const trigger = screen.querySelector('[data-sun-more]');
    if (trigger) expand(trigger, state);
  }
  // 一个应用对应一条路径，悬停只需更新前后选中的应用。
  function link(tile) {
    const flow = screen.querySelector('.sunFlow');
    if (!flow) return;
    flow.toggleAttribute('data-active', !!tile);
    for (const path of flow.querySelectorAll('.sunMatch')) {
      path.classList.remove('sunMatch');
      path.style.removeProperty('--sunHighlight');
    }
    if (!tile) return;
    const target = tile.hasAttribute('data-sun-more') ? '[data-tone="4"]' : '[data-rank="' + tile.dataset.app + '"]';
    for (const path of flow.querySelectorAll('.rail ' + target)) {
      path.classList.add('sunMatch');
      path.style.setProperty('--sunHighlight', 'var(--c' + tile.dataset.tone + ')');
    }
  }
  function select(event) {
    const target = event.target.closest('.sunTile');
    if (!target || target.contains(event.relatedTarget)) return;
    const leaving = event.type === 'pointerout' || event.type === 'focusout';
    if (leaving && event.relatedTarget?.closest?.('.sunTile')) return;
    link(leaving ? null : target);
  }
  for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout']) screen.addEventListener(event, select);
  screen.addEventListener('click', (e) => {
    const open = e.target.closest('[data-sun-more]');
    if (open) expand(open);
    else if (e.target.closest('.sunBack')) collapse(e.target.closest('.sunFrame'));
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open],.toolPanel:not([hidden]),.pickerPanel:not([hidden])')) return;
    const frame = screen.querySelector('.sunFrame:has(.sunLayer)');
    if (frame) {
      e.preventDefault();
      collapse(frame);
    }
  });
  return { map, group, layout, capacity, railTone, capture, restore };
})();

const distribution = (() => {
  const paths = [
    '<path d="M2 18h20M6 21h12M6 15a6 6 0 0 1 12 0M12 3v3m9 2-2 2M3 8l2 2M2 14h1m18 0h1"/>',
    '<circle cx="12" cy="12" r="4.6"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>',
    '<path d="M20.5 14.5A9 9 0 0 1 9.5 3.2a9 9 0 1 0 11 11.3ZM17 3v5m-2.5-2.5h5"/>',
  ];
  function phases() {
    const vals = periodTotals(),
      percentages = shares(vals);
    return (
      '<div class="parts sunPhases" role="group" aria-label="全天分布">' +
      vals
        .map((m, i) => {
          const on = $('#part').selectedIndex === i + 1;
          return `<button data-part="${i + 1}" aria-pressed="${on}" ${m ? '' : 'disabled'}
        title="${on ? '返回全天' : '查看' + partNames[i + 1]} · 占全天 ${percentages[i]}">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${paths[i]}</svg>
        <span>${partNames[i + 1]}</span><strong>${duration(m)}</strong><em>${percentages[i]}</em>
      </button>`;
        })
        .join('') +
      '</div>'
    );
  }
  // 路径用当天实际经过的分钟做坐标。每个片段独立起笔，空档保留，明细仍从原始记录读取。
  function rail(start, end) {
    const paths = apps.map(() => '');
    for (const { s, e, app } of events) paths[app.index] += 'M' + s + ' .5H' + e;
    const bars = paths.map((d, i) => `<path data-rank="${i}" data-tone="${sunAtlas.railTone(i)}" d="${d}"/>`);
    const position = (s, e) => `left:${100 * (s - start) / (end - start)}%;width:${100 * (e - s) / (end - start)}%`;
    return `<div class="rail" role="group" aria-label="使用时间线，可用左右方向键查看时段">
      <svg viewBox="${start} 0 ${end - start} 1" preserveAspectRatio="none" aria-hidden="true">${bars.join('')}</svg>
      ${timelineSlots(start, end, position)}${nowLine(start, end)}</div>`;
  }
  function changes() {
    if (!comparison.minutes) return '';
    const items = overviewDeltas.byApp().filter(({ key, delta }) => key !== '其他' && delta);
    items.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    const up = items.find((item) => item.delta > 0);
    const down = items.find((item) => item.delta < 0);
    const shown = up && down ? [up, down] : items.slice(0, 2);
    const entries = shown.map(({ key, delta }) => {
      const label = esc(name(key));
      const value = (delta > 0 ? '+' : '−') + duration(Math.abs(delta));
      return label + ' ' + value;
    });
    return `<button class="sunCompare" data-analysis aria-haspopup="dialog" title="${entries.join(' · ')}　查看用时分析">${compareLabel(true)}</button>`;
  }
  return function distribution() {
    const [start, end] = extent();
    const first = events[0].s,
      last = events.at(-1).e;
    const short = last - first < 2;
    const stamp = short ? exactClock : clock;
    const peak = overviewDeltas.peakButton(undefined, '整点高峰');
    return `<section class="sunOverview">
      <div class="sunSummary">
        <div class="sunTotal"><div class="sunScope">${scopeLabel()}${comparison.cutoff ? ' · 同步至 ' + comparison.cutoff : ''}</div>
        <button class="big" data-total aria-haspopup="dialog" title="查看使用明细 · ${exactDuration(minutes)}">${duration(minutes, true)}</button>
        ${changes()}</div>
        ${overviewLeader()}
        <div class="sunSpan">${peak}</div>
        <button class="sunAll" data-more aria-haspopup="dialog">查看全部 ${apps.length} 个应用 <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 10h13M10 4l6 6-6 6"/></svg></button>
      </div>${sunAtlas.map()}
    </section>
    <section class="sunFlow timeline" aria-label="使用时间线">
      <div class="sunTimelineHead">
        <h2>用时分布</h2>
        <span>首次记录　${stamp(first)}　　 末次记录　${stamp(last)}</span>
        ${overviewReview()}
      </div>
      ${rail(start, end)}${ticks(start, end)}
      ${phases()}
    </section>`;
  };
})();
