'use strict';

// 用完整日定位，局部轨尺沿用原始分钟和空档。筛选、前后记录及标题由回看页管理。
function reviewVisual({ view, day, at, row, colors }) {
  const { original, clock } = day;
  const end = clock.dayMinutes;
  const cursor = Math.max(0, Math.min(at, end));
  const inside = Math.min(cursor, end - 1 / 60000);
  const hour = Math.floor(clock.wallMinute(inside) / 60) * 60;
  const [from, to] = clock.period([hour, hour + 60]).find(([s, e]) => s <= inside && inside < e);
  const position = (t, s = 0, e = end) => (((t - s) * 100) / (e - s)).toFixed(5) + '%';
  const legend = (all, selected) => `<div class="rvLegend"><span>${all}</span>${row ? `<b title="${esc(name(row.key))}">${selected}</b>` : ''}</div>`;
  const seek = (id, title, start = 0, stop = end) =>
    `role="slider" tabindex="0" data-seek="${id}" data-from="${start}" data-to="${stop}"
       aria-label="${title}" title="${title}，点击或拖动定位，方向键微调"
       aria-valuemin="${start}" aria-valuemax="${stop - 1 / 60000}" aria-valuenow="${inside}"
       aria-valuetext="${clock.label(inside, 'seconds')}"`;

  // 同色片段合为一条路径，保留每个片段的真实起止，避免密集窗口生成大量 DOM。
  function band(s, e) {
    const layers = new Map();
    const x = (t) => (((t - s) * 1000) / (e - s)).toFixed(4);
    for (let i = periodData.firstEndingAfter(original, s); i < original.length && original[i].s < e; i++) {
      const r = original[i];
      const color = view === 'd' ? (r === row ? colors(r.key) : `color-mix(in srgb, ${colors(r.key)} 54%, var(--paper))`) : r === row ? 'var(--accent)' : 'var(--rv-other)';
      const path = `M${x(Math.max(s, r.s))} 0.5H${x(Math.min(e, r.e))}`;
      layers.set(color, (layers.get(color) || '') + path);
    }
    const paths = [...layers].map(([color, d]) => `<path stroke="${color}" d="${d}"/>`).join('');
    return `<svg viewBox="0 0 1000 1" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>`;
  }

  function local() {
    const ticks = Array.from({ length: 5 }, (_, i) => {
      const point = from + ((to - from) * i) / 4;
      const text = clock.label(point);
      if (i === 4) return `<span>${text}</span>`;
      return `<button type="button" data-review-at="${point}" aria-label="定位到 ${text}">${text}</button>`;
    }).join('');
    const range = `<strong data-reading="hour">${clock.label(from)} – ${clock.label(to)}</strong>`;
    return `<div class="rvZoom"><span>所在钟点</span>${range}<div class="rvLocal">
      <div class="rvStrip" ${seek('hour', '小时内定位', from, to)} style="--at:${position(cursor, from, to)}">${band(from, to)}<i></i></div>
      <div class="rvScale">${ticks}</div>
    </div></div>`;
  }

  function labels() {
    return '<div class="rvHours">' + [0,3,6,9,12,15,18,21,24].map((h) => {
      if (h === 24) return '<span>24:00</span>';
      const point = clock.period([h * 60, h * 60 + 1])[0]?.[0];
      if (point == null) return '';
      return `<button data-review-at="${point}" style="left:${position(point)}">${clock.label(point)}</button>`;
    }).join('') + '</div>';
  }

  function heading(id) {
    const heading = id === 'wave' ? '每 15 分钟' : clock.label(0) + ' – ' + clock.label(end);
    return `<div class="rvHeading"><b>${periodData.short(day.date)}</b><span>${periodData.weekday(day.date)}</span>
      <span>全天用时　<strong>${exactDuration(total(original))}</strong></span>
      ${id === 'wave' ? legend('全部应用','所选应用') : ''}
      <span data-reading="${id}">${heading}</span></div>`;
  }

  function tide() {
    // 高度只取每格真实用量。按原始时间区间裁剪两层，空闲与非选中应用均不跨空档连线。
    const bins = Array.from({ length: Math.ceil(end / 15) }, () => ({ all: 0, active: 0 }));
    const intervals = { all: [], active: [] };
    function append(list, s, e) {
      const last = list.at(-1);
      if (last && last[1] >= s) last[1] = Math.max(last[1], e);
      else list.push([s, e]);
    }
    for (const { s, e, key } of original) {
      const until = Math.min(e, end);
      append(intervals.all, s, until);
      if (key === row?.key) append(intervals.active, s, until);
      for (let i = Math.max(0, Math.floor(s / 15)); i * 15 < until; i++) {
        const ms = elapsedMs({ s: Math.max(s, i * 15), e: Math.min(until, i * 15 + 15) });
        bins[i].all += ms;
        if (key === row?.key) bins[i].active += ms;
      }
    }
    const clip = (field) => intervals[field].map(([s,e]) =>
      `M${(s * 1000 / end).toFixed(5)} 0H${(e * 1000 / end).toFixed(5)}V96H${(s * 1000 / end).toFixed(5)}Z`).join('');
    function curve(field) {
      let path = '', last;
      for (const [i, bin] of bins.entries()) {
        const s = i * 15;
        const x = (((s + Math.min(s + 15, end)) * 500) / end).toFixed(2);
        const y = (96 - (bin[field] / 60000) * 6).toFixed(2);
        const edge = ((s * 1000) / end).toFixed(2);
        path += i ? `C${edge} ${last} ${edge} ${y} ${x} ${y}` : `M0 ${y}H${x}`;
        last = y;
      }
      return path + ' H1000 V100 H0Z';
    }
    return `<div class="rvTide">
      <div class="rvTop">${heading('wave')}${local()}</div>
      <div class="rvWave" ${seek('wave', '按全天波形定位')}><svg viewBox="0 4 1000 92" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <clipPath id="rvAll"><path d="${clip('all')}"/></clipPath>
          <clipPath id="rvApp"><path d="${clip('active')}"/></clipPath>
          <linearGradient id="rvSea" x2="0" y2="1"><stop stop-color="var(--rv-other)" stop-opacity=".56"/><stop offset="1" stop-color="var(--rv-other)" stop-opacity=".12"/></linearGradient>
          <linearGradient id="rvWater" x2="0" y2="1"><stop stop-color="var(--bar)" stop-opacity=".96"/><stop offset="1" stop-color="var(--bar)" stop-opacity=".19"/></linearGradient>
        </defs>
        <path d="${curve('all')}" clip-path="url(#rvAll)" fill="url(#rvSea)" stroke="var(--rv-other)"/>
        ${row ? `<path d="${curve('active')}" class="rvAppWave" clip-path="url(#rvApp)" fill="url(#rvWater)" stroke="var(--accent)"/>` : ''}
      </svg><i></i></div>${labels()}
    </div>`;
  }

  function journal() {
    const chapter = hour < 720 ? 1 : hour < 1080 ? 2 : 3;
    const amount = total(byRange(original, clock.period(periods[chapter])));
    return `<div class="rvLeaf"><i aria-hidden="true"></i><strong>${partNames[chapter]}</strong>
      <span>本章共 ${exactDuration(amount)}</span></div>`;
  }

  function orbit() {
    const xy = (m, r) => {
      const a = (2 * Math.PI * m) / end;
      return [(90 + Math.sin(a) * r).toFixed(3), (90 - Math.cos(a) * r).toFixed(3)];
    };
    function arc(s, e, r) {
      if (e - s >= end) return arc(s, end / 2, r) + arc(end / 2, e, r);
      return `M${xy(s, r)}A${r} ${r} 0 ${+(e - s > end / 2)} 1 ${xy(e, r)}`;
    }
    let ticks = '', minor = '', labels = '';
    for (let h = 0; h < 24; h++) {
      for (const [m] of clock.period([h * 60, h * 60 + 1 / 60])) {
        ticks += `M${xy(m, 72)}L${xy(m, h % 6 ? 75 : 77)}`;
        if (h % 6) continue;
        const [x, y] = xy(m, 83);
        labels += `<text x="${x}" y="${y}" dy=".35em">${clock.label(m, 'hour')}</text>`;
      }
    }
    for (let m = 0; m < end; m += 10) if (clock.wallMinute(m) % 60)
      minor += `M${xy(m,72)}L${xy(m,73.5)}`;
    const outer = original.map((r) => arc(r.s, r.e, 64)).join('');
    const selected = row ? original.filter((r) => r.key === row.key) : [];
    const inner = selected.map((r) => arc(r.s, r.e, 53)).join('');
    const share = row ? esc(percent(total(selected), total(original))) : '—';
    const [cx, cy] = xy(cursor, 53);
    const part = row ? exactDuration(row.e - row.s) : clock.label(inside, 'seconds');
    return `<div class="rvOrbit">
      <svg class="rvClock" viewBox="0 0 180 180" ${seek('orbit', '按钟盘定位，外圈为全天记录，内圈为所选应用')}>
        ${labels}
        <g fill="none">
          <circle cx="90" cy="90" r="64" stroke="var(--soft)" stroke-width="8"/>
          <circle cx="90" cy="90" r="53" stroke="var(--tint)" stroke-width="10"/>
          <path d="${outer}" class="rvAllArc" pathLength="1" stroke="var(--rv-other)" stroke-width="8"/>
          <path d="${inner}" class="rvAppArc" pathLength="1" stroke="var(--bar)" opacity=".52" stroke-width="10"/>
          ${row ? `<path d="${arc(row.s,row.e,53)}" class="rvSelectedArc" pathLength="1" stroke="var(--accent)" stroke-width="10"/>` : ''}
        </g>
        <path stroke="var(--muted)" opacity=".5" stroke-width=".6" d="${minor}"/>
        <path stroke="var(--muted)" stroke-width=".8" d="${ticks}"/>
        <g class="rvNeedle">
          <path d="M${xy(cursor, 44)}L${xy(cursor, 69)}" stroke="var(--ink)" stroke-width=".85"/>
          <circle cx="${cx}" cy="${cy}" r="3.4" fill="var(--accent)" stroke="var(--bg)" stroke-width="1.7"/>
        </g>
        <g stroke="var(--accent)" fill="var(--accent)" stroke-width=".4">
          <path fill="none" d="M78 70l9-5 8 3 8-4"/>
          <circle cx="78" cy="70" r="1"/><circle cx="87" cy="65" r="1.15"/><circle cx="103" cy="64" r=".8"/>
          <path d="M95 64Q95 68 99 68Q95 68 95 72Q95 68 91 68Q95 68 95 64"/>
        </g>
        <text x="90" y="93" class="rvReading" style="font-size:${Math.min(14, 82 / part.length)}px">${part}</text>
        <text x="90" y="108" class="rvCaption">${row ? `应用占全天 <tspan data-reading="orbit">${share}</tspan>` : '没有记录'}</text>
      </svg>
      <div class="rvOrbitInfo">${legend('全天记录','所选应用')}${local()}</div>
    </div>`;
  }
  function mosaic() {
    return `<div class="rvMosaic">
      <div class="rvTop">${heading('day')}${local()}</div>
      <div class="rvDay" ${seek('day', '全天定位')}>${band(0,end)}<i></i></div>
      ${labels()}
    </div>`;
  }
  return `<div class="rvFigure" style="--at:${position(cursor)}">${{ a: tide, b: journal, c: orbit, d: mosaic }[view]()}</div>`;
}

// 与图中的横坐标和指针角度共用实际经过的分钟数，含夏令时切换日。
function seekReviewTime(control, event) {
  const { seek, from, to } = control.dataset;
  const start = Number(from),
    end = Number(to);
  const current = Number(control.getAttribute('aria-valuenow'));
  let value;
  if (event.type === 'keydown') {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const jump = seek === 'hour' ? 5 : 60;
    const step = seek === 'hour' ? 1 / 60 : 1;
    const keys = {
      ArrowLeft: current - step,
      ArrowRight: current + step,
      ArrowUp: current + step,
      ArrowDown: current - step,
      PageUp: current + jump,
      PageDown: current - jump,
      Home: start,
      End: end,
    };
    if (!Object.hasOwn(keys, event.key)) return;
    value = keys[event.key];
  } else {
    const rect = control.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    if (seek === 'orbit' && Math.hypot(x - 0.5, y - 0.5) < 0.17) return;
    const position = seek === 'orbit' ? (1 + Math.atan2(x - 0.5, 0.5 - y) / (2 * Math.PI)) % 1 : x;
    value = start + (end - start) * position;
  }
  return Math.max(start, Math.min(Math.floor(value * 60 + 1e-7) / 60, end - 1 / 60));
}

// 拖动只预览刻度，松手后再重绘列表并写入一次历史。纵向滚动取消时还原读数。
function dragReviewTime(control, down, clock, commit) {
  if (!down.isPrimary || down.button !== 0 || seekReviewTime(control, down) == null) return;
  const { seek, from, to } = control.dataset;
  const orbit = seek === 'orbit';
  const marker = control.querySelector('.rvNeedle');
  const reading = orbit ? control.querySelector('.rvReading') : control.closest('.rvFigure').querySelector('[data-reading="' + seek + '"]');
  const original = reading.textContent;
  const origin = Number(control.getAttribute('aria-valuenow'));
  let preview;
  control.setPointerCapture(down.pointerId);
  control.onpointermove = (event) => {
    if (event.pointerId !== down.pointerId) return;
    if (preview == null && Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < 4) return;
    const at = seekReviewTime(control, event);
    if (at == null || at === preview) return;
    if (preview == null) control.getAnimations({ subtree: true }).forEach((a) => a.finish());
    preview = at;
    control.dataset.preview = clock.label(at, 'seconds');
    reading.textContent = control.dataset.preview;
    if (orbit) {
      marker.style.rotate = (360 * (at - origin)) / (to - from) + 'deg';
    } else {
      control.style.setProperty('--preview-at', (100 * (at - from)) / (to - from) + '%');
    }
  };
  control.onpointerup = control.onlostpointercapture = (event) => {
    if (event.pointerId !== down.pointerId) return;
    control.onpointermove = control.onpointerup = control.onlostpointercapture = null;
    if (preview == null) return;
    delete control.dataset.preview;
    reading.textContent = original;
    if (orbit) {
      marker.style.rotate = '';
    } else {
      control.style.removeProperty('--preview-at');
    }
    if (event.type === 'pointerup') commit(seekReviewTime(control, event) ?? preview);
  };
}
