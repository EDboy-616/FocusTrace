// 浏览器离线回归。仅加载示例文件，慢请求在页面内模拟，不连接本机记录服务。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.PREVIEW_BROWSER || undefined });
const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, reducedMotion: 'reduce' });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.route(/^https?:/, route => route.abort());
page.setDefaultTimeout(4000);
const click = selector => page.locator(selector).first().click();
const frame = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
const settle = () => page.evaluate(() => dayMotion.settle(document.documentElement));
const views = 'abcd';

async function palette() {
  // 核对 SVG、字标和图表实际绘制色，不能只看根元素的偏好属性。
  const colors = new Map();
  for (const view of views) {
    await click('#settingsButton');
    await click('#settings [data-view=' + view + ']');
    for (const skin of ['jade', 'blue', 'amber', 'violet']) {
      await click('input[name=skin][value=' + skin + '] + span');
      for (const mode of ['light', 'dark']) {
        await click('[data-scheme=' + mode + ']');
        const selected = await page.evaluate(() => ({
          skin: $('input[name=skin]:checked').value,
          mode: $('[data-scheme][aria-pressed=true]').dataset.scheme,
          ring: getComputedStyle($('.skins input:checked + span i')).outlineColor,
        }));
        await click('#closeSettings');
        const result = await page.evaluate(() => {
          const css = selector => getComputedStyle($(selector));
          const rgb = name => {
            const hex = css('html').getPropertyValue(name).trim();
            return 'rgb(' + hex.slice(1).match(/../g).map(pair => parseInt(pair, 16)).join(', ') + ')';
          };
          const { view, skin, theme } = root.dataset;
          const chart = {
            a: () => css('.tideWater [data-layer="0"]').fill,
            b: () => css('.bookMark').stroke,
            c: () => css('.orbitInner path').stroke,
            d: () => css('.sunTile[data-tone="0"] .sunSurface').backgroundImage,
          }[view]();
          return {
            view, skin, theme, chart, accent: rgb('--accent'), primary: rgb('--c0'),
            pigment: view === 'd' && css('.sunTile[data-tone="0"]').getPropertyValue('--pigment').trim(),
            base: css('html').getPropertyValue('--c0').trim(),
            header: css('body > header').backgroundColor, canvas: css('body').backgroundColor, ink: rgb('--ink'), brand: ['#identity .word path','#identity .sign path','#ft-name .word path','#ft-figure .sign path'].map(sel=>css(sel).stroke),
            moons: [css('#identity .moon').fill,css('#ft-figure .moon').fill],
            marks: [css('#pages [aria-current]').color, css('#themeToggle').color],
          };
        });
        const { accent, chart, primary, canvas } = result;
        const id = [view, skin, mode].join('/');
        assert.deepEqual([result.view, result.skin, result.theme], [view, skin, mode], id);
        assert.deepEqual(selected, { skin, mode, ring: accent }, id);
        assert.equal(result.header,canvas,id);
        assert.ok(result.marks.every(color => color === accent), id);
        assert.ok(result.brand.every(color=>color===(mode==='dark'?'rgb(255, 255, 255)':'rgb(0, 0, 0)')),id);
        assert.ok(result.moons.every(color=>color==='rgb(227, 160, 44)'),id);
        if (view === 'd') {
          assert.match(chart, /linear-gradient/, id);
          assert.equal(result.pigment, result.base, id);
        } else assert.equal(chart, view === 'a' ? primary : accent, id);
        colors.set(id, { accent, chart, canvas });
        await click('#settingsButton');
      }
    }
    for (const prop of ['accent', 'canvas', 'chart']) {
      const values = [...colors].filter(([id]) => id.startsWith(view + '/')).map(([, value]) => value[prop]);
      assert.equal(new Set(values).size, 8, view + ' ' + prop);
    }
    await click('#closeSettings');
  }
  await click('#settingsButton');
  const draws = await page.evaluate(() => {
    const seen = [root.dataset.skin];
    for (let i = 0; i < 12; i++) {
      $('#randomSkin').click();
      seen.push(root.dataset.skin);
    }
    return seen;
  });
  for (let i = 1; i < draws.length; i++) assert.notEqual(draws[i], draws[i-1]);
  await page.reload();
  await page.waitForSelector('#screen [data-total]');
  assert.equal(await page.getAttribute('html', 'data-skin'), draws.at(-1));
  await click('#settingsButton');
  const cards = () => page.locator('#settings [data-view]').evaluateAll(buttons =>
    buttons.map(b => [b.dataset.palette, getComputedStyle(b.querySelector('svg')).color]));
  const first = await cards();
  assert.equal(new Set(first.map(([, color]) => color)).size, 4);
  await click('input[name=skin]:not(:checked) + span');
  assert.equal(new Set((await cards()).map(([, color]) => color)).size, 1);
  await click('#randomSkin');
  const second = await cards();
  assert.ok(await page.locator('#randomSkin').evaluate(button => {
    const css = getComputedStyle(button);
    return button.matches(':hover') && css.color !== css.backgroundColor;
  }), '随机按钮悬停时文字必须可见');
  assert.equal(new Set(second.map(([, color]) => color)).size, 4);
  for (const [i, view] of [...views].entries()) {
    assert.notEqual(second[i][0], first[i][0], view);
    await click('#settings [data-view=' + view + ']');
    assert.equal(await page.getAttribute('html', 'data-skin'), second[i][0]);
    assert.equal('h' + await page.inputValue('#accentHue'), second[i][0]);
    assert.equal(await page.locator('#hueMarks i').count(), 3);
  }
  await page.reload();
  await click('#settingsButton');
  assert.deepEqual(await cards(), second);
  const axis = page.locator('#accentHue');
  await axis.press('Home');
  const box = await axis.boundingBox();
  const y = box.y + box.height/2;
  await page.mouse.click(box.x + box.width/2, y);
  assert.ok(Math.abs((await axis.inputValue()) - 180) < 3);
  const pinned = await page.getAttribute('html','data-skin');
  await page.mouse.down();
  await page.mouse.move(box.x + box.width*.8, y);
  await page.mouse.move(box.x + box.width/2, y);
  await page.mouse.up();
  assert.equal(await page.locator('html[data-preview-hue]').count(), 0);
  assert.equal(await page.getAttribute('html','data-skin'), pinned);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width*.8, y, {steps: 8});
  assert.equal(await page.getAttribute('html','data-skin'), pinned);
  assert.ok(await page.locator('html[data-preview-hue]').count());
  assert.equal(new Set((await cards()).map(([, color]) => color)).size, 1);
  await page.mouse.up();
  const value = await axis.inputValue();
  assert.ok(Number(value) > 270);
  assert.equal(await page.getAttribute('html', 'data-skin'), 'h'+value);
  assert.equal(await page.locator('#hueMarks i').count(), 0);
  await axis.press('Home');
  assert.equal(await axis.inputValue(), '0');
  await axis.press('End');
  await axis.press('ArrowLeft');
  assert.equal(await page.getAttribute('html','data-skin'), 'h358');
  await page.reload();
  await click('#settingsButton');
  assert.equal(await axis.inputValue(), '358');
  await click('#randomSkin');
  assert.equal(await page.locator('#hueMarks i').count(), 3);
  assert.ok((await cards()).every(([color],i) => color !== second[i][0]));
  await click('#closeSettings');
  console.log('32 组预设配色、色轴点击与拖动、键盘、连续随机、手选后重新随机及刷新保留通过');
}

async function schemeReveal() {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const [menu, control, scheme] of [
    ['#settingsButton', '#settings [data-scheme=light]', 'light'],
    ['#lightToggle', '#lightList [value=dark] + span', 'dark'],
  ]) {
    await click(menu);
    const target = page.locator(control);
    await target.evaluate(el => el.addEventListener('click', e => {
      window.clicked = [e.clientX, e.clientY];
    }, {once:true}));
    await target.click({ position:{ x:13, y:12 } });
    await page.waitForFunction(() => document.getAnimations().some(a => a.animationName === 'scheme-reveal'));
    const result = await page.evaluate(() => {
      const [x,y] = window.clicked;
      const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth-x), Math.max(y, innerHeight-y)));
      const animation = document.getAnimations().find(a => a.animationName === 'scheme-reveal');
      animation.pause();
      const sample = fraction => {
        animation.currentTime = animation.effect.getTiming().duration * fraction;
        const css = getComputedStyle(root, '::view-transition-old(root)');
        return parseFloat(css.getPropertyValue('--scheme-cutout'));
      };
      const radii = [sample(0), sample(.999), sample(.4)];
      const mask = getComputedStyle(root, '::view-transition-old(root)').maskImage;
      return { theme:root.dataset.theme, radii, radius, mask, center:'circle at '+x+'px '+y+'px' };
    });
    assert.equal(result.theme, scheme);
    assert.ok(result.mask.includes(result.center));
    const [start, end, mid] = result.radii;
    assert.ok(start === 0 && Math.abs(end - result.radius) < .1 && mid > 0 && mid < end);
    if (menu === '#settingsButton') {
      // 真正的指针点击，防止快照拦下动画期间的下一次选色。
      const box = await page.locator('#randomSkin').boundingBox();
      const before = await page.getAttribute('html', 'data-skin');
      await page.mouse.click(box.x + box.width/2, box.y + box.height/2);
      assert.notEqual(await page.getAttribute('html', 'data-skin'), before);
    }
    await page.evaluate(() => document.getAnimations().find(a => a.animationName === 'scheme-reveal').play());
    await page.waitForSelector('html:not([data-scheme-change])');
    if (menu === '#settingsButton') await click('#closeSettings');
  }
  await click('#settingsButton');
  await page.evaluate(() => {
    for (const mode of ['light', 'dark', 'light']) $('#settings [data-scheme=' + mode + ']').click();
  });
  await page.waitForSelector('html[data-theme=light]:not([data-scheme-change])');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await click('#settings [data-scheme=dark]');
  assert.equal(await page.locator('html[data-theme=dark]:not([data-scheme-change])').count(), 1);
  await click('#closeSettings');
  console.log('明暗扩散的点击坐标、最远角覆盖、连按和减少动态效果通过');
}

async function transitions(reduce) {
  await page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' });
  await page.waitForSelector('html[data-motion=' + (reduce ? 'reduce' : 'normal') + ']');
  const targets = {
    a: ['.rcWater svg,.rcSeaPlot svg', '.rcWater svg', '.rvWave svg', '.tideWater'],
    b: ['.trLine .trRule i', '.apDailyBar i', '.rvLeaf i', '.bookScene path,.bookBody'],
    c: ['.rcDial .rcTracks', '.rcDial .rcTracks', '.rvClock .rvAllArc', '.orbitInner'],
    d: ['.trSegments', '.apDailyBar i', '.rvDay svg,.rvStrip svg', '.sunSurface'],
  };
  const local = { a: '[data-tide-peak]', b: '#bookToggle-1', c: '.orbitChoice[aria-pressed=false]', d: '[data-sun-more]' };
  for (const view of views) {
    await click('#themeToggle');
    await click('#themeList [data-view=' + view + ']');
    await settle();
    for (const [i, name] of ['trends', 'apps', 'review', 'overview'].entries()) {
      const tab = '#pages [data-page=' + name + ']';
      await click(tab);
      await page.evaluate(() => workspace.ready);
      const state = await page.evaluate(target => {
        const panel = $('#screen:not([hidden]),#explore:not([hidden])');
        const animations = panel.getAnimations({ subtree: true }).filter(a => a.id === 'timetrace');
        const fixed = [...panel.querySelectorAll('.big b span,#reviewQuery,#findProgram')];
        return {
          page: root.dataset.page,
          animated: animations.some(a => a.effect.target.matches(target)),
          unstable: animations.some(a => fixed.some(el => a.effect.target.contains(el))),
          ray: $('#ft-path').getAnimations({ subtree: true }).length,
        };
      }, targets[view][i]);
      assert.deepEqual(state, { page: name, animated: !reduce, unstable: false, ray: 0 }, view + '/' + name);
      await settle();
      const control = ['.trends [data-day][aria-pressed=false]:enabled:visible', '.apProgram[aria-pressed=false]',
        '.reviewHit[aria-pressed=false]:visible', local[view]][i];
      await click(control);
      const active = await page.evaluate(() => document.getAnimations().some(a => a.id === 'timetrace'));
      assert.equal(active, !reduce, view + ' ' + control);
      if (name === 'overview' && view === 'd') await page.keyboard.press('Escape');
      await settle();
      const silent = await page.evaluate(() => {
        render('silent');
        return document.getAnimations().filter(a => a.id === 'timetrace').length;
      });
      assert.equal(silent, 0, view + '/' + name + ' 静默刷新');
    }
  }
  console.log(reduce ? '减少动态效果通过' : '四主题切页、局部动效和静默刷新通过');
}

async function inputFeedback() {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForSelector('html[data-motion=normal]');
  await click('#prev');
  assert.ok(await page.locator('#prev').evaluate(el => el.getAnimations().some(a => a.id === 'press')));
  await page.keyboard.press('Tab');
  assert.ok(await page.locator('#calendar').evaluate(el =>
    el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'));
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.getAttribute('#calendarPanel :focus', 'data-date'), '2026-12-17');
  await page.keyboard.press('Enter');
  assert.equal(await page.inputValue('#date'), '2026-12-17');
  assert.ok(await page.locator('#calendar').evaluate(el => el === document.activeElement));
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  assert.equal(await page.inputValue('#date'), '2026-12-17');
  await click('#settingsButton');
  await click('#reduceMotion');
  await click('#closeSettings');
  await click('#today');
  assert.equal(await page.evaluate(() => document.getAnimations().some(a => ['timetrace','press'].includes(a.id))), false);
  await click('#settingsButton');
  await click('#reduceMotion');
  await click('#closeSettings');
  console.log('按钮反馈、键盘日历和手动减少动态效果通过');
}

async function calendar() {
  for (const view of views) {
    await click('#themeToggle');
    await click('#themeList [data-view=' + view + ']');
    await settle();
    // 每帧通过日历选择下一天，不等待上一段动画结束。
    const problems = await page.evaluate(async () => {
      const failures = [];
      for (const day of [18, 17, 16, 15, 14, 13, 15, 17, 18, 19]) {
        const date = '2026-12-' + day;
        $('#calendar').click();
        $('#calendarPanel [data-date="' + date + '"]').click();
        await new Promise(done => requestAnimationFrame(done));
        const total = $('#screen [data-total]');
        const digits = total?.textContent.replace(/\D/g, '');
        if (data.date !== date || !$('#dateLabel').textContent.includes('12月' + day + '日') ||
            !total?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
            digits !== duration(minutes).replace(/\D/g, '') || $('#screen').inert) failures.push(date);
      }
      return failures;
    });
    assert.deepEqual(problems, [], view + ' 连续切日');
  }
  console.log('四主题各连续切日 10 次通过');
}

async function delayedCalendar() {
  // 只替换数据传输。日期选择、状态栏、响应校验、重绘和重试走正式代码。
  const dates = await page.evaluate(() => {
    const pending = window.pending = [];
    requestData = path => new Promise(resolve => {
      const date = new URL(path, location.href).searchParams.get('date');
      pending.push({ date, reply: minutes => resolve({
        ok: minutes > 0, json: async () => ({ date, events: [[540, 540 + minutes, 'wps.exe']] }),
      }) });
    });
    sample = false;
    day = currentDate = today();
    data = { date: day, events: [[540, 550, 'wps.exe']] };
    previousDay = null;
    timeline = dayClock(data);
    workspace.follow(day);
    render('silent');
    return Array.from({length: 4}, (_, i) => periodData.shift(day, -i));
  });
  const snapshot = () => page.evaluate(() => ({
    date: data.date, label: $('#dateLabel').textContent, total: $('#screen [data-total]').textContent.trim(),
  }));
  const reply = async (index, minutes) => {
    await page.evaluate(([i, m]) => pending[i].reply(m), [index, minutes]);
    await frame();
  };
  const initial = await snapshot();
  await click('#prev');
  await page.waitForFunction(date => document.querySelector('#status').textContent.includes(date), dates[1]);
  assert.deepEqual(await snapshot(), initial);
  assert.equal(await page.inputValue('#date'), dates[1]);
  assert.ok(await page.isEnabled('#next'));
  await click('#next');
  assert.ok(await page.isDisabled('#next'));
  assert.ok(!(await page.textContent('#status')).includes(dates[1]));
  await click('#prev');
  await click('#prev');
  assert.deepEqual(await page.evaluate(() => pending.map(p => p.date)), [dates[1], dates[0], dates[1], dates[2]]);
  await reply(1, 22);
  assert.deepEqual(await snapshot(), initial);
  await reply(3, 33);
  const latest = await snapshot();
  assert.equal(latest.date, dates[2]);
  assert.match(latest.total, /33分/);
  assert.notEqual(latest.label, initial.label);
  await reply(0, 44);
  await reply(2, 0);
  assert.deepEqual(await snapshot(), latest);
  assert.ok(await page.isHidden('#retryDate'));
  await click('#prev');
  await reply(4, 0);
  assert.deepEqual(await snapshot(), latest);
  assert.equal(await page.inputValue('#date'), dates[2]);
  assert.equal(await page.getAttribute('#retryDate', 'data-date'), dates[3]);
  assert.ok(await page.isEnabled('#analyze'));
  await click('#retryDate');
  await reply(5, 55);
  assert.equal((await snapshot()).date, dates[3]);
  assert.match((await snapshot()).total, /55分/);
  assert.ok(await page.isHidden('#retryDate'));
  console.log('慢响应、反向连按、乱序成功和失败、回退重试通过');
}

try {
  await page.goto(new URL('../design/today-v4.html?demo', import.meta.url).href);
  await page.waitForSelector('#identity .sign');
  const contrasts = await page.evaluate(() => {
    const root = document.documentElement;
    const css = selector => getComputedStyle(document.querySelector(selector));
    const y = rgb => rgb.match(/\d+/g).slice(0,3).reduce((sum,x,i) => {
      const v = Number(x)/255;
      return sum + [.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    },0);
    const result = [];
    const previous=root.style.getPropertyValue('--canvas');
    for(const color of ['#fff','#000','#757575','#767676','#e3a02c','#1061ce','#9ed88a','#7c249c','#f3bf90']) {
      root.style.setProperty('--canvas',color);
      const bg=css('body > header').backgroundColor;
      const ink=css('#identity .sign path').stroke;
      const word=css('#identity .word path').stroke;
      const moon=css('#identity .moon');
      const ratio=(y(bg)+.05)/(y(ink)+.05);
      if(bg!==css('body').backgroundColor || ink!==word || moon.fill!=='rgb(227, 160, 44)') throw Error(color);
      if(color==='#e3a02c' && (moon.stroke==='none' || moon.stroke.includes('/ 0)'))) throw Error('Missing gold outline');
      result.push(Math.max(ratio,1/ratio));
    }
    root.style.setProperty('--canvas',previous);
    return result;
  });
  console.log('最低对比度', Math.min(...contrasts));
  assert(Math.min(...contrasts)>4.5);
  await palette();
  await schemeReveal();
  await transitions(false);
  await transitions(true);
  await inputFeedback();
  await calendar();
  await delayedCalendar();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
