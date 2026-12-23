import assert from 'node:assert/strict';
import test from 'node:test';
import { navigationPreview, preview } from '../test-support/design.mjs';
import { dayBounds } from '../src/aw-importer/calendar.mjs';

test('正文跳转和重选当前页保留记录定位，切到其他页才清空临时选择并继承统计范围', () => {
  const run = navigationPreview();
  const target = run(`
    workspace.detailLinks([{s:624,e:630,key:'msedge'}], {date:'2026-12-18'});
    $('#detailReview').onclick();
    history.state
  `);
  assert.equal(target.page, 'review');
  assert.equal(target.key, 'msedge');
  assert.deepEqual({ ...target.focus }, { date: '2026-12-18', at: 624, from: 624, to: 630 });
  assert.equal(target.date, '2026-12-18');
  assert.equal(target.anchor, '2026-12-19');
  const count = run('frames.length');
  run("$('#reviewQuery').value = 'edge'; scrollY = 120");
  assert.deepEqual(run("tab('review')"), target);
  assert.equal(run('frames.length'), count);
  assert.equal(run('scrollY'), 120);
  assert.equal(run("$('#reviewQuery').value"), 'edge');
  for (const page of ['trends', 'apps', 'review']) {
    const next = run(`tab('${page}')`);
    assert.equal(next.page, page);
    assert.equal(next.date, target.date);
    assert.equal(next.anchor, target.anchor);
    assert.equal(next.key, '');
    assert.equal(next.focus, null);
    assert.equal(next.part, 4);
    assert.equal(next.period, 'week');
    assert.equal(next.start, '10:30');
    assert.equal(next.end, '11:45');
    assert.equal(run("$('#reviewQuery').value"), '');
  }
});

test('换肤保留回看定位、时段、搜索和滚动，历史返回沿用最新主题且不记录搜索词', async () => {
  const run = navigationPreview();
  run(`
    $('#prev').onclick();
    const oldApps = history.state;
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
    workspace.changeTheme('c')
  `);
  const fresh = run('history.state');
  assert.deepEqual({ ...fresh }, { ...run('oldReview'), view: 'c', scroll: 300 });
  assert.equal(fresh.page, 'review');
  assert.equal(fresh.date, '2026-12-11');
  assert.equal(fresh.anchor, '2026-12-12');
  assert.equal(fresh.key, 'msedge');
  assert.equal(fresh.focus.at, 624);
  assert.deepEqual(Object.fromEntries(new URL(run('location.href')).searchParams), {
    demo: '', page: 'review', period: 'week', date: fresh.date,
  });
  assert.equal(run('frames.at(-1).reason'), 'view');
  assert.equal(run('estimateSwitch.checked'), true);
  assert.equal(run('root.dataset.theme'), 'dark');
  assert.deepEqual([...run('[selected,zoom,offset,step,gap]')], ['msedge', 60, 120, 30, 10]);
  assert.equal(run("$('#reviewQuery').value"), 'edge');
  assert.equal(run("$('#reviewPrivate').checked"), true);
  await run("back(oldApps); workspace.ready");
  assert.equal(run('view'), 'c');
  assert.equal(run('workspace.overview'), false);
  assert.equal(run('currentDate'), '2026-12-12');
  assert.equal(run("$('#part').selectedIndex"), 4);
  assert.equal(run("$('#reviewQuery').value"), '');
  assert.equal(run("$('#reviewPrivate').checked"), false);
});

test('本机历史日换肤复用已读取的快照，重复选择同一主题不重播', async () => {
  const run = navigationPreview();
  await run(`
    tab('overview');
    sample = false;
    const AbortSignal = { timeout() {} };
    const requests = [];
    const fetch = async (url) => {
      const date = new URL(url, location.href).searchParams.get('date');
      requests.push(date);
      return { ok: true, json: async () => ({date, events:[[634,640,'msedge.exe']]}) };
    };
    $('#date').onchange({target:{value:'2000-01-01'}});
    workspace.ready
  `);
  const snapshot = run('data');
  assert.equal(snapshot.date, '2000-01-01');
  run('frames.length = 0');
  for (const view of 'abcd') {
    await run(`workspace.changeTheme('${view}'); workspace.changeTheme('${view}')`);
    assert.equal(run('data'), snapshot);
    assert.equal(run('history.state.date'), snapshot.date);
    assert.equal(run('history.state.sample'), false);
  }
  assert.deepEqual([...run('requests')], [snapshot.date]);
  assert.deepEqual(Array.from(run('frames'), f => ({ ...f })),
    [...'abcd'].map(view => ({ reason: 'view', date: snapshot.date, view })));
});

test('切页使用有限动效，后台同步、连续微调和减少动态效果均不重播', () => {
  const run = preview();
  const play = motionProbe(run);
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

test('日轮只在入场时回弹，读数原位淡入，换时段、恢复窗口和静默刷新不重播', () => {
  const run = preview();
  run(`
    class Element { animate() {} }
    const surfaces = [], labels = [], extra = [];
    const capture = list => Array.from({ length: 5 }, (_, i) => ({
      clientWidth: i ? 270 : 240, clientHeight: i ? 135 : 350,
      animate(frames, timing) { list.push({frames,timing}); }
    }));
    const panel = {
      querySelector: () => null,
      querySelectorAll(selector) {
        if (selector === '.sunMap .sunSurface') return capture(surfaces);
        if (selector === '.sunMap .sunContent') return capture(labels);
        return capture(extra);
      },
    };
    dayMotion.screen(panel, 'view', 'd');
  `);
  const { surfaces, labels, extra } = run('({surfaces,labels,extra})');
  assert.equal(surfaces.length, 5);
  assert.equal(labels.length, 5);
  assert.equal(extra.length, 0);
  const delays = [0, 34, 62, 82, 101];
  for (const [i, { frames, timing }] of surfaces.entries()) {
    assert.equal(timing.duration, 392);
    assert.equal(timing.delay, delays[i]);
    assert.equal(timing.easing, 'linear');
    assert.equal(frames[0].translate, i === 0 ? '11% 13%' : i <= 2 ? '-18% 13%' : '-18% -13%');
    const [sx, sy] = frames[0].scale.split(' ').map(Number);
    assert.ok(Math.abs(sx * (i ? 270 : 240) - sy * (i ? 135 : 350)) < 1e-6);
    assert.equal(Math.max(sx, sy), .29);
    assert.equal(frames[0].borderRadius, '50%');
    assert.deepEqual(Array.from(frames.slice(2, 5), f => f.offset), [.46, .675, .855]);
    assert.deepEqual(Array.from(frames.slice(2), f => f.scale), i
      ? ['1 .893', '.964 1', '1 .989', '1 1'] : ['.893 1', '1 .964', '.989 1', '1 1']);
    assert.equal(frames.at(-1).translate, '0% 0%');
    assert.equal(frames.at(-1).borderRadius, 'inherit');
    assert.deepEqual(Object.keys(labels[i].frames), ['opacity']);
    assert.deepEqual([...labels[i].frames.opacity], [0, 1]);
    assert.equal(labels[i].timing.duration, 140);
    assert.equal(labels[i].timing.delay, delays[i] + 154);
  }
  run(`
    for (const reason of ['load', 'calendar', 'part', 'silent']) dayMotion.screen(panel, reason, 'd');
    document.documentElement.toggleAttribute = () => {};
    dayMotion.setWindowHidden(true);
    dayMotion.screen(panel, 'view', 'd');
    dayMotion.setWindowHidden(false);
    dayMotion.screen(panel, 'silent', 'd');
    document.documentElement.dataset.motion = 'reduce';
    dayMotion.screen(panel, 'view', 'd');
  `);
  assert.equal(surfaces.length, 5);
  assert.equal(labels.length, 5);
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

// 记录实际传给 animate 的目标，避免只检查动画时长却漏掉对整页或数字的淡入。
function motionProbe(run) {
  return run(`
    class Element { animate() {} }
    const effects = [];
    const node = selector => ({
      clientWidth: 250, clientHeight: 180,
      animate(frames, options) { effects.push({selector, frames, ...options}); }
    });
    const panel = {
      ...node('panel'),
      querySelector: node,
      querySelectorAll: selector => [node(selector)],
    };
    $('#range').hidden = false;
    $('#range').querySelector = node;
    Object.assign($('#partTrigger'), node('#partTrigger'), {offsetWidth:100});
    (theme, page, reason, action) => {
      dayMotion.screen(panel, reason, theme, page, action);
      return effects.splice(0);
    }
  `);
}

test('桌面日轮在开场淡出与数据两者就绪时只回弹一次，托盘重建直接显示', () => {
  for (const order of ['data-first', 'intro-first', 'tray']) {
    const run = preview();
    const play = motionProbe(run);
    run(`
      window.timeTrace = { desktop: {} };
      Object.assign($('#screen'), panel);
    `);
    const count = list => list.filter(e => e.selector === '.sunMap .sunSurface').length;
    const reveal = () => count(run('dayMotion.revealOverview(); effects.splice(0)'));
    if (order === 'intro-first') assert.equal(reveal(), 0);
    assert.equal(count(play('d', 'overview', 'load')), order === 'intro-first' ? 1 : 0);
    if (order === 'data-first') assert.equal(reveal(), 1);
    if (order !== 'tray') assert.equal(reveal(), 0);
    assert.equal(count(play('d', 'overview', 'silent')), 0);
    play('d', 'trends', 'load');
    assert.equal(count(play('d', 'overview', 'load')), 1);
  }
});

test('时长首帧即为最终数值，四主题入场和换日不对数字或整页叠加动效', () => {
  const run = preview();
  for (const m of [0, 0.2, 1, 60, 276, 10102]) {
    const markup = run(`duration(${m}, true)`);
    assert.equal(markup.replace(/<[^>]+>/g, ''), run(`duration(${m})`));
    assert.equal(markup.match(/<span>\d<\/span>/g).length, markup.match(/\d/g).length);
  }
  const play = motionProbe(run);
  for (const theme of 'abcd') {
    for (const reason of ['view', 'calendar']) {
      const events = play(theme, 'overview', reason);
      assert.ok(events.some(e => e.selector !== '.empty'));
      for (const { selector } of events)
        assert.doesNotMatch(selector, /panel|:scope|\.big|\.orbitTime|\[data-total\]/);
    }
  }
});

test('前后换日方向相反，周期和时段只更新局部内容，控件原位反馈，减少动态效果时跳过', () => {
  const run = preview();
  const play = motionProbe(run);
  const targets = {
    a: ['.tideWater', '.rcSeaPlot > svg', '.rcWater > svg', '.rvWave > svg'],
    b: ['.bookEntry', '.trLine', '.apRecord', '.reviewHit'],
    c: ['.orbitInner', '.rcDial > .rcTracks', '.rcDial > .rcTracks', '.rvClock .rvAllArc'],
    d: ['.sunArt', '.trSegments', '.apDailyBar i', '.rvDay svg'],
  };
  for (const [theme, selectors] of Object.entries(targets)) {
    for (const direction of ['backward', 'forward']) {
      const events = play(theme, 'overview', 'calendar', direction);
      const graph = { a: '.tideWater', b: '.bookMark', c: '.orbitInner', d: '.sunArt' }[theme];
      const { frames } = events.find(e => e.selector === graph);
      assert.equal(Math.sign(parseFloat(frames.translate[0])), direction === 'backward' ? -1 : 1);
      assert.equal(frames.translate.at(-1), '0 0');
      assert.ok(frames.opacity[0] > 0);
    }
    for (const [i, page] of ['overview', 'trends', 'apps', 'review'].entries()) {
      // 先确定当前页，让 load 走同页更新分支。
      assert.equal(play(theme, page, 'silent').length, 0);
      for (const reason of ['load', 'part', 'start', 'end']) {
        const events = play(theme, page, reason);
        assert.ok(events.some(e => e.selector.split(',').includes(selectors[i])), theme + '/' + page + '/' + reason);
        for (const { selector, frames, duration } of events) {
          assert.doesNotMatch(selector, /panel|:scope|\.big|\.orbitTime|#reviewBar|#reviewQuery|\.reviewSearch|#findProgram/);
          assert.ok(duration > 0 && duration < 500);
          if (selector === '#rangeLabel' || selector === '#partTrigger')
            assert.deepEqual(Object.keys(frames), ['opacity']);
        }
      }
      run("document.documentElement.dataset.motion='reduce'");
      assert.equal(play(theme, page, 'part').length, 0);
      assert.equal(play(theme, page, 'load').length, 0);
      assert.equal(play(theme, page, 'calendar').length, 0);
      run("document.documentElement.dataset.motion='normal'");
    }
  }
});

test('连续改时段只执行最后一次重绘，回看、减少动态效果和后台更新同步生效', async () => {
  const run = preview();
  run(`
    class Element { animate() {} }
    const draws = [];
    document.startViewTransition = () => { throw Error('不要为切时段截取旧内容'); };
    const update = (reason) => dayMotion.update(reason, () => draws.push(reason));
    const dataset = document.documentElement.dataset;
    dataset.page = 'trends';
    update('part');
    update('start');
  `);
  assert.deepEqual([...run('draws')], []);
  await Promise.resolve();
  assert.deepEqual([...run('draws')], ['start']);
  run(`
    update('end');
    update('silent');
    dataset.page = 'review';
    update('part');
    dataset.page = 'apps';
    dataset.motion = 'reduce';
    update('end');
    dataset.motion = 'normal';
    document.hidden = true;
    update('start');
  `);
  await Promise.resolve();
  assert.deepEqual([...run('draws')], ['start', 'silent', 'part', 'end', 'start']);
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
    if (page === 'trends') {
      assert.equal((orbit.match(/data-ring-day=/g) || []).length, 7);
      assert.match(orbit, /由内向外/);
    } else {
      assert.match(orbit, /外圈 · 全部应用/);
      assert.match(orbit, /内圈 · 所选应用/);
    }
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
