'use strict';

// 同一列的累计边界使用相同的缓动比例，保证各层不会穿插。点选按原始时间桶裁剪。
const overview = (() => {
  let bins = [];
  let peak = 0;
  let current = -1;
  let lastContext = '';
  const screen = document.getElementById('screen');
  const label = (bin) => clock(bin.from) + ' – ' + clock(bin.to);
  const center = (index) => ((index + 0.5) * 100) / bins.length;
  function calculate() {
    const [l, r] = extent();
    const result = [];
    for (let from = l; from < r; from += step) {
      const to = Math.min(from + step, r);
      const rows = clip(events, from, to);
      const levels = [0, 0, 0, 0, 0];
      for (const row of rows) levels[Math.min(row.app.index, 4)] += elapsedMs(row) / 60000;
      for (let i = 1; i < levels.length; i++) levels[i] += levels[i - 1];
      result.push({ from, to, rows, levels, value: total(rows) });
    }
    return result;
  }

  function waves(items) {
    const point = (n) => Number(n.toFixed(3));
    const layers = items.map((app, i) => {
      const y = bins.map((bin) => point(100 - (bin.levels[i] * 100) / step));
      const span = 100 / bins.length;
      let path = 'M0 ' + y[0] + 'H' + point(center(0));
      for (let j = 1; j < bins.length; j++) {
        const x = point(span * j);
        path += ' C' + x + ' ' + y[j - 1] + ' ' + x + ' ' + y[j] + ' ' + point(center(j)) + ' ' + y[j];
      }
      return '<path data-layer="' + i + '" d="' + path + ' H100 V100 H0Z" fill="' + color(i) + '"/>';
    });
    return (
      '<svg class="tideWater" preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden="true">' +
      layers.reverse().join('') +
      '</svg>'
    );
  }

  function chart(items) {
    const sections = step === 5 ? 5 : step === 60 ? 4 : 3;
    const yGrid = Array.from({ length: sections + 1 }, (_, i) => {
      const tick = (step * (sections - i)) / sections;
      return (
        '<div class="tideY" style="top:' +
        (100 * i) / sections +
        '%"><span>' +
        (tick ? tick + '分' : '0') +
        '</span></div>'
      );
    }).join('');
    const stride =
      [5, 10, 15, 30, 60, 120, 180, 240, 300].find(
        (interval) => interval >= step && interval % step === 0 && (bins.length * step) / interval <= 8,
      ) / step;
    const xLabels =
      bins
        .map((bin, i) =>
          i % stride || (i && bins.length - i < stride * 0.7)
            ? ''
            : '<span style="left:' + (i * 100) / bins.length + '%">' + clock(bin.from) + '</span>',
        )
        .join('') +
      '<span>' +
      clock(bins.at(-1).to) +
      '</span>';
    const buttons = bins
      .map(
        (
          bin,
          i,
        ) => `<button class="tideHit" data-tide="${i}" tabindex="${i === current ? 0 : -1}" aria-pressed="${i === current}"
      aria-label="${label(bin)} · ${exactDuration(bin.value)}" style="--level:${(bin.value * 100) / step}%"></button>`,
      )
      .join('');
    return `<div class="tideChart"><div class="tideInner">${yGrid}${waves(items)}
      <div class="tideCursor" role="group" aria-label="用时起伏，用左右键切换时段">${buttons}</div>
      <div class="tideX">${xLabels}</div></div></div>`;
  }

  function detail(bin) {
    const list = rank(bin.rows);
    const heading = current === peak ? '使用高峰' : '当前时段';
    const amount = bin.value ? exactDuration(bin.value) : '没有记录';
    const rows = list
      .slice(0, 3)
      .map((a) => {
        const idx = apps.find((x) => x.key === a.key).index;
        return `<button data-tide-app="${idx}" class="tideApp" title="${esc(name(a.key))} · ${exactDuration(a.m)}">
        ${icon(a.key)}<span>${esc(name(a.key))}</span><strong>${exactDuration(a.m)}</strong></button>`;
      })
      .join('');
    return `<div class="tideHeading"><strong>${label(bin)}</strong><span>${heading}</span></div>
      <div class="tideAmount">${amount}</div>
      <div class="tidePortion">${bin.value ? '占' + (fullDay() ? '全天' : '所选时段') + ' ' + percent(bin.value, minutes) : ''}</div>
      <div class="tideList">${rows}</div>
      <div class="tideActions"><button class="link" data-tide-reset ${peak === current ? 'hidden' : ''}>回到高峰</button>
      ${bin.value ? '<button class="link" data-tide-open>时段明细　›</button>' : ''}</div>`;
  }

  function legend(items) {
    const cells = items
      .map((app) => {
        const title = app.more ? '其他 ' + (apps.length - 4) + ' 个应用' : name(app.key);
        const action = app.more ? 'data-others' : 'data-app="' + app.index + '"';
        return `<button class="tideKey" data-tint="${app.index}" ${action} style="--tone:${color(app.index)}"
        title="${esc(title)} · ${exactDuration(app.m)} · ${app.pct}"><span class="tideKeyTitle">${icon(app.key)}
        <span>${esc(title)}</span></span><span class="tideKeySum"><i></i><strong>${duration(app.m)}</strong><em>${app.pct}</em></span></button>`;
      })
      .join('');
    return `<section class="tideLegend"><div class="row"><h2>用时分布</h2>
      <button class="link" data-more>全部 ${apps.length} 个应用　›</button></div>
      <div class="tideKeys" style="--count:${items.length}">${cells}</div></section>`;
  }

  function inspect(index, focus = false) {
    const target = screen.querySelector('[data-tide="' + index + '"]');
    if (!target) return;
    if (index !== current) {
      const prev = screen.querySelector('[data-tide][aria-pressed=true]');
      prev.tabIndex = -1;
      prev.setAttribute('aria-pressed', 'false');
      target.tabIndex = 0;
      target.setAttribute('aria-pressed', 'true');
      current = index;
      screen.querySelector('.tideDetail').innerHTML = detail(bins[index]);
    }
    if (focus) target.focus({ preventScroll: true });
  }
  screen.addEventListener('pointerover', (e) => {
    const button = e.target.closest('[data-tide]');
    if (!button || e.pointerType === 'touch' || screen.querySelector('.tideDetail:focus-within')) return;
    inspect(+button.dataset.tide);
  });
  screen.addEventListener('keydown', (e) => {
    if (!e.target.matches('[data-tide]')) return;
    const i = +e.target.dataset.tide;
    const destination = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: bins.length - 1 }[e.key];
    if (destination === undefined) return;
    e.preventDefault();
    inspect(destination, true);
  });
  screen.addEventListener('click', (e) => {
    const button = e.target.closest('.tidePanel button');
    if (!button) return;
    const d = button.dataset;
    if ('tideReset' in d) return inspect(peak, true);
    if ('tide' in d) inspect(+d.tide);
    const bin = bins[current];
    if ('tideApp' in d) {
      const app = apps[d.tideApp];
      return openDetails(
        bin.rows.filter((e) => e.key === app.key),
        name(app.key) + ' · ' + label(bin),
      );
    }
    if (('tideOpen' in d || 'tide' in d) && bin.value) openDetails(bin.rows, label(bin));
  });

  return function overview() {
    const items = aggregate(),
      compare = compareLabel();
    bins = calculate();
    peak = bins.reduce((top, b, i) => (b.value > bins[top].value ? i : top), 0);
    const context = [currentDate, zone, sample, lo, hi, step, bins[0].from].join('/');
    if (lastContext !== context || !bins[current] || !screen.querySelector('.tidePanel')) current = peak;
    lastContext = context;
    const picker = options(
      'step',
      '每个时段长度',
      [
        [5, '每 5 分钟'],
        [15, '每 15 分钟'],
        [30, '每 30 分钟'],
        [60, '每小时'],
      ],
      step,
    );
    return `<div class="tide">
      <section class="tidePanel">
        <div class="tideMain">
          <div class="tideHeader"><div><span class="tideScope">${scopeLabel()}${comparison.cutoff ? ' · 截至 ' + comparison.cutoff : ''}</span>
            <div class="tideMetric"><button class="big" data-total title="全部明细 · ${exactDuration(minutes)}">${duration(minutes, true)}</button>
            ${compare ? '<span>' + compare + '</span>' : ''}</div>
          </div>${picker}</div>
          ${chart(items)}
        </div>
        <aside class="tideDetail" aria-label="分时用量">${detail(bins[current])}</aside>
      </section>${legend(items)}
    </div>`;
  };
})();
