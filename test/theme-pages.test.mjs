import assert from 'node:assert/strict';
import test from 'node:test';
import { navigationPreview, preview } from '../test-support/design.mjs';
import { dayBounds } from '../src/aw-importer/calendar.mjs';

test('正文链接定位到记录，普通切页和重选当前页清空临时选择、继承统计范围', () => {
  const run = navigationPreview();
  const target = run(`
    workspace.detailLinks([{s:624,e:630,key:'msedge'}], {date:'2026-12-18'});
    $('#detailReview').onclick();
    history.state
  `);
  assert.equal(target.key, 'msedge');
  assert.equal(target.focus.at, 624);
  assert.equal(target.date, '2026-12-18');
  for (const page of ['review', 'trends', 'apps']) {
    const next = run(`tab('${page}')`);
    assert.equal(next.page, page);
    assert.equal(next.date, target.anchor);
    assert.equal(next.key, '');
    assert.equal(next.focus, null);
    assert.equal(next.part, 4);
    assert.equal(next.period, 'week');
    assert.equal(next.start, '10:30');
    assert.equal(next.end, '11:45');
  }
});

test('换主题回到示例日全天总览，清除自定义时间、选中项、滚动与搜索，保留设置', async () => {
  const run = navigationPreview();
  run(`
    $('#prev').onclick();
    workspace.detailLinks([{s:624,e:630,key:'msedge'}], {date:'2026-12-11'});
    $('#detailReview').onclick();
    const oldReview = history.state;
    estimateSwitch.checked=true;
    root.dataset.theme='dark';
    scrollY=300;
  `);
  await run(`
    selected='msedge'; zoom=60; offset=120; step=30; gap=10;
    $('#reviewQuery').value='edge'; $('#reviewPrivate').checked=true;
    $('#screen').innerHTML='old'; $('#explore').innerHTML='old';
    workspace.changeTheme('c')
  `);
  const fresh = run('history.state');
  assert.equal(fresh.view, 'c');
  assert.equal(fresh.page, 'overview');
  assert.equal(fresh.sample, true);
  assert.equal(fresh.date, run('sampleDate'));
  assert.equal(fresh.anchor, fresh.date);
  assert.equal(fresh.key, '');
  assert.equal(fresh.hour, null);
  assert.equal(fresh.focus, null);
  assert.equal(fresh.part, 0);
  assert.equal(fresh.period, 'day');
  assert.equal(fresh.start, '09:00');
  assert.equal(fresh.end, '18:00');
  assert.equal(fresh.scroll, 0);
  assert.equal(run('location.href'), 'http://preview/today-v4.html?demo=');
  assert.deepEqual({ ...run('frames.at(-1)') }, { reason: 'view', date: fresh.date, view: 'c' });
  assert.equal(run('estimateSwitch.checked'), true);
  assert.equal(run('root.dataset.theme'), 'dark');
  assert.deepEqual([...run('[selected,zoom,offset,step,gap]')], ['', 0, null, 15, 3]);
  assert.equal(run("$('#reviewQuery').value"), '');
  assert.equal(run("$('#reviewPrivate').checked"), false);
  assert.equal(run("$('#screen').innerHTML + $('#explore').innerHTML"), '');
  run("workspace.changeTheme('d'); back(oldReview)");
  assert.equal(run('workspace.overview'), true);
  assert.equal(run("$('#part').selectedIndex"), 0);
  assert.equal(run('history.state.page'), 'overview');
  assert.equal(run('history.state.part'), 0);
  assert.equal(run('history.state.date'), fresh.date);
  run("const newApps=tab('apps'); tab('review'); back(newApps)");
  assert.equal(run('workspace.overview'), false);
  assert.equal(run('history.state.page'), 'apps');
});

test('从历史日期换肤重新读取今天，数据就绪后播放完整主题动效，同日直接复用', async () => {
  const run = navigationPreview();
  run(`
    tab('overview');
    $('#date').onchange({target:{value:'2000-01-01'}});
    sample = false;
    const AbortSignal = { timeout() {} };
    const requests = [];
    const fetch = async (url) => {
      const date = new URL(url, location.href).searchParams.get('date');
      requests.push(date);
      return { ok: true, json: async () => ({date, events:[]}) };
    };
  `);
  await run("workspace.changeTheme('a')");
  const today = run('today()');
  assert.deepEqual([...run('requests')], [today]);
  assert.equal(run('history.state.date'), today);
  assert.equal(run('history.state.sample'), false);
  assert.deepEqual({ ...run('frames.at(-1)') }, { reason: 'view', date: today, view: 'a' });
  await run("workspace.changeTheme('b')");
  assert.deepEqual([...run('requests')], [today]);
  assert.deepEqual({ ...run('frames.at(-1)') }, { reason: 'view', date: today, view: 'b' });
});

test('切页使用有限动效，后台同步、连续微调和减少动态效果均不重播', () => {
  const run = preview();
  run(`
    class Element { animate() {} }
    const timing = [];
    const shape = {animate(frames, options) { timing.push(options); }};
    const host = {querySelector:()=>shape, querySelectorAll:()=>[shape]};
    function playPage(theme, page, reason, action) {
      timing.length=0;
      dayMotion.screen(host, reason, theme, page, action);
      return timing;
    }
  `);
  const play = run('playPage');
  for (const theme of 'abcd') {
    for (const page of ['overview', 'trends', 'apps', 'review']) {
      const timings = play(theme, page, 'load');
      assert.ok(timings.length);
      assert.ok(timings.every(({ duration, delay }) => duration > 0 && duration + delay < 1000));
      assert.equal(play(theme, page, 'silent').length, 0);
      run("document.documentElement.dataset.motion='reduce'");
      assert.equal(play(theme, page, 'view').length, 0);
      run("document.documentElement.dataset.motion='normal'");
    }
    assert.equal(play(theme, 'review', 'local', 'step').length, 0);
  }
});

test('日轮长短色块都从圆点错峰展开，文字原位显现，换时段或静默刷新不重播', () => {
  const run = preview();
  run(`
    class Element { animate() {} }
    const surfaces = [], labels = [];
    const sizes = Array.from({length: 9}, (_, i) => i % 2 ? [200, 84] : [130, 352]);
    const panel = {
      querySelector: () => null,
      querySelectorAll(selector) {
        if (selector === '.sunMap .sunSurface') return sizes.map(([clientWidth, clientHeight]) => ({
          clientWidth, clientHeight, animate(frames, timing) { surfaces.push({frames, timing}) }
        }));
        if (selector === '.sunMap .sunContent') return sizes.map(() => ({
          animate(frames, timing) { labels.push({frames, timing}) }
        }));
        return [];
      },
    };
    dayMotion.screen(panel, 'view', 'd');
  `);
  const { surfaces, labels, sizes } = run('({surfaces, labels, sizes})');
  assert.equal(surfaces.length, sizes.length);
  assert.equal(labels.length, sizes.length);
  for (const [i, { frames, timing }] of surfaces.entries()) {
    const [x, y] = frames[0].scale.split(' ').map(Number);
    assert.ok(Math.abs(x * sizes[i][0] - y * sizes[i][1]) < 0.01);
    assert.equal(frames[0].borderRadius, '50%');
    assert.equal(frames.at(-1).scale, '1 1');
    assert.ok(!i || timing.delay > surfaces[i - 1].timing.delay);
    assert.ok(timing.delay + timing.duration <= 800);
    assert.deepEqual(Object.keys(labels[i].frames), ['opacity']);
    assert.ok(labels[i].timing.delay > timing.delay + timing.duration / 2);
  }
  run("for (const reason of ['load','part','silent']) dayMotion.screen(panel, reason, 'd')");
  assert.equal(surfaces.length, sizes.length);
});

test('图标刷新等到当前动画及中途换入的动画完成，忽略滚动与已取消的动画', async () => {
  const run = preview();
  const settle = run('dayMotion.settle');
  let finish;
  const finished = new Promise((resolve) => { finish = resolve });
  let phase = 0;
  const root = {
    getAnimations() {
      const effects = [{ id: 'scroll', playState: 'running', finished: new Promise(() => {}) }];
      if (phase === 0) effects.push({ id: 'timetrace', playState: 'running', finished: Promise.reject() });
      if (phase === 1) effects.push({ id: 'timetrace', playState: 'running', finished });
      phase++;
      return effects;
    },
  };
  const settled = settle(root);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(phase, 2);
  finish();
  await settled;
  assert.equal(phase, 3);
});

test('时长从第一帧就显示最终数值，逐位只做淡入', () => {
  const run = preview();
  for (const m of [0, 0.2, 1, 60, 276, 10102]) {
    const markup = run(`duration(${m}, true)`);
    assert.equal(markup.replace(/<[^>]+>/g, ''), run(`duration(${m})`));
    assert.equal(markup.match(/<span>\d<\/span>/g).length, markup.match(/\d/g).length);
  }
  run(`
    class Element { animate() {} }
    const fades = [];
    const glyph = {animate(frames, options) {fades.push([frames, options.delay])}};
    const panel = {
      querySelector: () => null,
      querySelectorAll: (s) => s.includes('.big b > span') ? [glyph, glyph, glyph] : [],
    };
    dayMotion.screen(panel, 'view', 'd');
  `);
  const events = run('fades');
  assert.deepEqual(Array.from(events, ([, delay]) => delay), [0, 48, 96]);
  for (const [frames] of events) {
    assert.deepEqual(Object.keys(frames), ['opacity']);
    assert.equal(frames.opacity.at(-1), 1);
  }
});

test('日期和统计周期只淡入，时段动效覆盖所有内容区且不移动控件、数字或回看搜索框', () => {
  const run = preview();
  run(`
    class Element { animate() {} }
    const frames = [];
    const node = {animate(keys, options) {frames.push([Object.keys(keys), options.duration])}};
    const panel = {
      querySelector: () => node,
      querySelectorAll(s) {
        if (s.includes('.big') || s.includes('.orbitTime')) throw Error('重播计数');
        return s.startsWith(':scope > :not(#reviewBar, .refreshWarning)') ? [node, node] : [];
      },
    };
  `);
  for (const theme of 'abcd') {
    for (const page of ['overview', 'trends', 'apps', 'review']) {
      const play = (reason) => run(`frames.length=0; dayMotion.screen(panel, '${reason}', '${theme}', '${page}'); frames`);
      play('silent');
      assert.deepEqual([...play('load')[0][0]], ['opacity']);
      for (const reason of ['part', 'start', 'end']) {
        const events = play(reason);
        assert.ok(events.length >= 2);
        for (const [keys, duration] of events.slice(0, 2)) {
          assert.deepEqual([...keys], ['opacity']);
          assert.ok(duration >= 300 && duration <= 500);
        }
      }
      run("document.documentElement.dataset.motion='reduce'");
      assert.equal(play('part').length, 0);
      run("document.documentElement.dataset.motion='normal'");
    }
  }
});

test('连续改时段只执行最后一次重绘，回看、减少动态效果和后台更新同步生效', async () => {
  const run = preview();
  run(`
    class Element { animate() {} }
    const steps = [], draws = [];
    document.startViewTransition = (paint) => {
      const step = {paint, skipTransition() {this.skipped = true; this.cancel()}};
      step.ready = new Promise((resolve, reject) => {step.cancel = reject; step.start = resolve});
      step.finished = new Promise(resolve => step.finish = resolve);
      steps.push(step);
      return step;
    };
    const update = (reason) => dayMotion.update(reason, () => draws.push(reason));
    const dataset = document.documentElement.dataset;
    dataset.page = 'trends';
    update('part');
    update('start');
    steps[0].paint();
    steps[1].paint();
    steps[1].start();
    steps[0].finish();
  `);
  await run('steps[0].finished');
  assert.equal(run('steps[0].skipped'), true);
  assert.equal(run("'timeChange' in dataset"), true);
  assert.deepEqual([...run('draws')], ['start']);
  run("steps[1].finish()");
  await run('steps[1].finished');
  assert.equal(run("'timeChange' in dataset"), false);
  run(`
    update('end');
    update('silent');
    steps[2].paint();
    steps[2].finish();
    dataset.page = 'review';
    update('part');
    dataset.page = 'apps';
    dataset.motion = 'reduce';
    update('end');
  `);
  assert.deepEqual([...run('draws')], ['start', 'silent', 'part', 'end']);
  assert.equal(run('steps.length'), 3);
  assert.equal(run("'timeChange' in dataset"), false);
});

test('潮汐回看连续试探后恢复最初记录的时刻、裁剪范围和应用', () => {
  const run = preview();
  const controls = run(`
    view='a';
    const snapshot=[demo];
    const originalFocus={date:demo.date,at:624,from:624,to:630};
    const panel={};
    const controls={
      state:{date:demo.date,focus:originalFocus,period:'day',key:'msedge'},
      scope:'全天',raw:snapshot,model:periodData.model(snapshot,0,[0,1440],demo.date),
      change(diff){Object.assign(this.state,diff)}
    };
    reviewPage.show(panel,controls);
    controls
  `);
  const before = controls.state.focus;
  const results = run("$('#reviewResults')");
  for (const at of ['615', '900']) {
    const button = { dataset: { reviewAt: at }, closest: () => true };
    results.onclick({ type: 'click', target: { closest: (s) => (s === 'button' ? button : null) } });
    assert.equal(controls.state.focus.at, Number(at));
  }
  run('reviewPage.resetSeek()');
  assert.equal(controls.state.focus, before);
  assert.equal(controls.state.key, 'msedge');
});

// 检查实际页面的入口和交互标记。这里不渲染 CSS，也不连接本机服务。
function themeFixture() {
  const run = preview();
  run(`
    const pageHost = {
      querySelector(selector) {
        if (selector === '.rcWaves') return null;
        return { value:'', querySelectorAll: () => [] };
      },
      querySelectorAll: () => [],
    };
    function renderPage(page, theme, period, date, key, part = 0, wall = [0,1440]) {
      view = theme;
      const raw = periodData.dates(periodData.limits(date, period)).map(periodData.example);
      const model = periodData.model(raw, part, wall, '2026-12-19');
      const controls = {
        raw, model, scope:partNames[part],
        selectedDay:model.days.find(d => d.date === date),
        state:{ date, key, period, hour:10 },
      };
      if (page === 'review') {
        $('#reviewBar').dataset = { app: key };
        reviewPage.show(pageHost, controls);
        return $('#reviewResults').innerHTML;
      }
      (page === 'trends' ? showTrends : showApplications)(pageHost, controls);
      return pageHost.innerHTML;
    }
  `);
  return (...args) => run('renderPage(...' + JSON.stringify(args) + ')');
}

test('四套主题保留各自的趋势、应用和回看入口，同一日期的记录可相互对照', () => {
  const render = themeFixture();
  const themes = {
    a: ['trSea', 'apSurf', 'waveReview'],
    b: ['trBook', 'apArticle', 'folioReview'],
    c: ['trStars', 'apSky', 'orbitReview'],
    d: ['trComposition', 'apPalette', 'sunReview'],
  };
  for (const [view, elements] of Object.entries(themes)) {
    for (const period of ['week', 'month']) {
      for (const [i, page] of ['trends', 'apps', 'review'].entries()) {
        const html = render(page, view, period, '2026-12-19', 'msedge');
        assert.ok(html.includes(elements[i]), view + ' ' + page);
        assert.doesNotMatch(html, /NaN|Infinity|undefined/);
        if (page === 'review') {
          assert.match(html, /10:24:00 – 10:40:00/);
          assert.match(html, /无应用记录 · 20分/);
        } else {
          assert.match(html, /data-day="2026-12-19" aria-pressed="true"/);
          if (page === 'apps') assert.match(html, /data-at="624" data-stop="640"/);
        }
      }
    }
  }
});

test('趋势区分单日合计、应用时长与使用天数，平行日期均可选取', () => {
  const render = themeFixture();
  const date = '2026-12-19';
  const book = render('trends', 'b', 'week', date, '');
  assert.match(book, /trHeadings[\s\S]*用时最多的应用[\s\S]*合计用时/);
  assert.equal((book.match(/class="trLine"/g) || []).length, 7);
  const focus = render('trends', 'b', 'week', date, 'msedge');
  assert.match(focus, /trHeadings[\s\S]*所选应用/);
  assert.match(focus, /data-key="" title="取消突出显示"/);
  for (const page of ['apps', 'trends']) {
    const orbit = render(page, 'c', 'week', date, 'msedge');
    assert.equal((orbit.match(/class="rcDial"/g) || []).length, 1);
    assert.equal((orbit.match(/data-mini data-day=/g) || []).length, 7);
    assert.match(orbit, /外圈 · 使用天数/);
    assert.match(orbit, /内圈 · 当天时段/);
    assert.match(orbit, /data-spot="2026-12-19" data-minute="624"/);
  }
});

test('本月的列表截至示例日，日轮月历保留未来日期格与辅助说明', () => {
  const render = themeFixture();
  const date = '2026-12-19';
  for (const page of ['apps', 'trends']) {
    for (const view of 'abcd') {
      const html = render(page, view, 'month', date, 'msedge');
      assert.doesNotMatch(html, />未来日期</);
      assert.match(html, /data-day="2026-12-19" aria-pressed="true"/);
    }
  }
  const calendar = render('trends', 'd', 'month', date, '');
  assert.match(calendar, /data-day="2026-12-20"[^>]*未来日期[^>]*disabled>\s*<span class="trDayNumber">20<\/span>\s*<\/button>/);
  assert.match(calendar, /<strong>无记录<\/strong>/);
  assert.doesNotMatch(render('trends', 'b', 'month', date, ''), /data-day="2026-12-20"/);
});

test('星轨单日按钟点计算所选应用的实际用时，回看定位至该小时的首段记录', () => {
  const render = themeFixture();
  const single = render('apps', 'c', 'day', '2026-12-19', 'msedge');
  assert.doesNotMatch(single, /使用天数|天有记录|class="rcHits"/);
  assert.match(single, /10:00 – 11:00 · 16分/);
  assert.match(single, /data-spot="2026-12-19" data-minute="624"/);
  assert.equal((single.match(/data-hour="/g) || []).length, 24);
});

test('空范围只提示一次，等待同步、读取失败和无使用记录分开显示', () => {
  const render = themeFixture();
  for (const view of 'abcd') {
    for (const page of ['trends', 'apps', 'review']) {
      const html = render(page, view, 'week', '2026-11-01', '');
      assert.equal((html.match(/所选范围内没有使用记录/g) || []).length, 1);
      assert.doesNotMatch(html, /rcDial|trLine|trColumns|rcWaves|data-open-day/);
    }
  }
  const run = preview();
  assert.match(run("emptyRange({days:[{status:'等待同步'}, {status:'未来日期'}]})"), /<h2>等待同步<\/h2>/);
  assert.match(run("emptyRange({days:[{status:'读取失败'}]})"), /data-reload>重试/);
  assert.match(run("$('#part').selectedIndex=2; emptyRange({days:[{status:'无记录'}]})"), /data-part="0">查看全天/);
});

test('日轮回看的单日面积按记录时长分配，跨日采用同一时长标尺', () => {
  const render = themeFixture();
  const single = render('review', 'd', 'day', '2026-12-18', 'wps');
  assert.doesNotMatch(single, /rvLens/);
  assert.match(single, /54%/);
  assert.match(single, /46%/);
  const week = render('review', 'd', 'week', '2026-12-18', 'wps');
  const widths = Array.from(week.matchAll(/class="hitStrip" style="width:([\d.]+)%/g), (m) => Number(m[1]));
  assert.ok(widths.length > 1);
  assert.equal(Math.max(...widths), 100);
  assert.ok(widths.some((w) => w < 100));
});

test('波形、钟盘与色带按照同一实际时刻定位，允许在重复的钟点内微调到秒', () => {
  const seek = preview()('seekReviewTime');
  const target = {
    dataset: { seek: 'orbit', from: '0', to: '1500' },
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 200, height: 200 }),
    getAttribute: () => 150,
  };
  assert.equal(seek(target, { clientX: 180, clientY: 100 }), 375);
  assert.equal(seek(target, { clientX: 100, clientY: 100 }), undefined);
  for (const mark of ['day', 'wave']) {
    target.dataset.seek = mark;
    assert.equal(seek(target, { clientX: 50, clientY: 80 }), 375);
  }
  target.dataset = { seek: 'hour', from: '120', to: '180' };
  assert.equal(seek(target, { clientX: 100, clientY: 80 }), 150);
  assert.equal(seek(target, { type: 'keydown', key: 'ArrowRight' }), 150 + 1 / 60);
  assert.equal(seek(target, { type: 'keydown', key: 'Home' }), 120);
  assert.equal(seek(target, { type: 'keydown', key: 'End' }), 180 - 1 / 60);
});

test('七天与自然月使用同一批日期，四种趋势与应用图都能选回 19 日', () => {
  const render = themeFixture();
  const date = '2026-12-19';
  for (const period of ['week', 'month']) {
    for (const view of 'abcd') {
      for (const page of ['trends', 'apps']) {
        for (const key of ['', 'msedge', 'missing']) {
          const html = render(page, view, period, date, key, 1, [0, 720]);
          assert.match(html, /data-day="2026-12-19" aria-pressed="true"/);
          assert.doesNotMatch(html, /NaN|Infinity|undefined/);
          if (view === 'c' && key === 'msedge') assert.match(html, /data-spot="2026-12-19" data-minute="624"/);
        }
      }
    }
  }
});

test('回看四图使用相同的原始记录和空档，处理转义和夏令时重复钟点', () => {
  const run = preview();
  const { model, example } = run('periodData');
  const date = '2026-12-19';
  const day = model([example(date)], 0, [0, 1440], date).days[0];
  const draw = run('reviewVisual');
  const colors = () => 'var(--c0)';
  const raw = {
    ...dayBounds('2024-11-03', 'America/New_York'),
    events: [
      [80, 100, '<img>.exe'],
      [140, 160, '<img>.exe'],
    ],
  };
  const repeated = model([raw], 0, [0, 1440], date).days[0];
  assert.equal(repeated.clock.label(90), '01:30¹');
  assert.equal(repeated.clock.label(150), '01:30²');
  const figures = new Set();
  for (const view of 'abcd') {
    figures.add(draw({ view, day, colors, at: 630, row: day.original[1] }));
    assert.doesNotMatch(draw({ view, day, colors, at: 650, row: null }), /NaN|Infinity|undefined/);
    for (const [index, at] of [90, 150].entries())
      assert.doesNotMatch(
        draw({ view, day: repeated, colors, at, row: repeated.original[index] }),
        /<img>|NaN|Infinity|undefined/,
      );
  }
  assert.equal(figures.size, 4);
});
