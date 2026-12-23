// 仅使用 file: 下的示例。把常驻装饰与有限过渡、可点击的数据分开核验。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath:process.env.PREVIEW_BROWSER || undefined });
const page = await browser.newPage({ viewport:{ width:1280, height:820 }, reducedMotion:'no-preference', offline:true });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.setDefaultTimeout(4000);
const click = selector => page.locator(selector).first().click();
const frame = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
const settle = async () => {
  await page.evaluate(async () => {
    await workspace.ready;
    await dayMotion.settle(document.documentElement);
  });
  await frame();
};
const counts = { c:5, d:1, a:1, b:5 };
const state = () => page.evaluate(() => document.getAnimations()
  .filter(a => a.animationName?.startsWith('hi-'))
  .map(a => [a.animationName, a.playState, a.currentTime]));
async function checkCadence(view) {
  const tracks = await page.evaluate(() => document.getAnimations()
    .filter(a=>a.animationName?.startsWith('hi-'))
    .map(a=>a.effect.getTiming()));
  assert.equal(tracks.length, counts[view]);
  for(const {duration, delay, easing} of tracks) {
    assert.equal(easing, 'steps(' + Math.round(duration * 24 / 1000) + ')');
    for (const t of [duration, delay])
      assert.ok(Math.abs(t * 24 / 1000 - Math.round(t * 24 / 1000)) < .00001);
  }
}
async function paused(view) {
  await frame();
  const before = await state();
  assert.equal(before.length, counts[view]);
  assert.ok(before.every(([,s]) => s === 'paused'),JSON.stringify(before));
  await page.waitForTimeout(100);
  assert.deepEqual(await state(),before);
}

try {
  await page.goto(new URL('../design/today-v4.html?demo',import.meta.url).href);
  for (const view of 'cdab') {
    await click('#themeToggle');
    await click('#themeList [data-view='+view+']');
    await settle();
    await checkCadence(view);
    const active = await state();
    assert.equal(active.length, counts[view], view);
    assert.ok(active.every(([,s]) => s === 'running'));
    const snapshot = () => page.evaluate(v => {
      const fixed = {
        c:'.orbitNumbers,.orbitMarker,.orbitHour,.orbitOuter path,.orbitInner path',
        a:'#tideSurface,.tideMarker,.tideGrid',
        b:'.bookScene [data-ridge],.bookEntry',
        d:'.sunTile,.sunContent',
      }[v];
      const art = [...document.querySelectorAll('#screen .ambient')];
      const values = el => {
        const box = el.getBoundingClientRect();
        return [box.x,box.y,box.width,box.height,el.getAttribute('d')];
      };
      return {
        static:[...document.querySelectorAll('#screen [data-total],'+fixed)].map(values),
        total:document.querySelector('#screen [data-total]').innerText,
        blocked:art.some(el => getComputedStyle(el).pointerEvents !== 'none'),
        art:art.map(el => {
          const style = getComputedStyle(el);
          return [style.transform,style.d,style.opacity];
        }),
      };
    }, view);
    const first = await snapshot();
    assert.equal(first.blocked,false);
    assert.ok(first.static.length>1);
    await page.waitForTimeout(500);
    const next = await snapshot();
    assert.deepEqual(next.static, first.static, view);
    assert.equal(next.total, first.total);
    assert.notDeepEqual(next.art,first.art);
    // 在同一个浏览器帧内对照重绘前后的相位，不依赖机器速度。
    const resume = await page.evaluate(() => {
      const read = () => document.getAnimations().filter(a => a.animationName?.startsWith('hi-'))
        .map(a => [a.animationName,Math.round(a.currentTime)]);
      const old = read();
      render('silent');
      return [old,read()];
    });
    assert.deepEqual(resume[0],resume[1],view+' 同步后相位');
    await click('#settingsButton');
    await paused(view);
    await click('#closeSettings');
    await frame();
    assert.ok((await state()).every(([,s]) => s === 'running'));

    // 桌面最小化事件可能早于 document.hidden。模拟隐藏，直到重新显示都应保持原帧。
    await page.evaluate(() => dayMotion.setWindowHidden(true));
    await paused(view);
    await page.evaluate(() => dayMotion.setWindowHidden(false));
    await frame();
    assert.ok((await state()).every(([,s]) => s === 'running'));

    if (view === 'c') {
      const path = '.orbitConstellation';
      const signature = await page.getAttribute(path,'d');
      await click('#orbitApp1');
      await settle();
      assert.notEqual(await page.getAttribute(path,'d'),signature);
      assert.match(await page.innerText('.orbitTitle'), /Edge/);
      // 跨过两轮，确认每轮只换远端姿态。重新取样不会把真实起点标记一起带走。
      const poses = () => page.locator(path).evaluate(el => ['--sky-0','--sky-1'].map(k=>el.style.getPropertyValue(k)));
      const initial = await poses();
      for (let n = 1; n <= 2; n++) {
        await page.locator(path).evaluate((el,round) => {
          const a = el.getAnimations().find(a=>a.animationName==='hi-orbit-shape');
          a.currentTime = round*a.effect.getTiming().duration + 15;
        },n);
        await frame();
        const after = await poses();
        assert.notEqual(after[n-1],initial[n-1]);
        if (n === 1) assert.equal(after[1],initial[1]);
      }
      await page.fill('#orbitSearch','nonexistent-ambient-demo');
      await paused(view);
      await page.fill('#orbitSearch','');
      await page.evaluate(() => setWindowMoving(true));
      await paused(view);
      await page.evaluate(() => setWindowMoving(false));
      await click('#identity');
      await paused(view);
      await page.keyboard.press('Escape');
    }
    if (view === 'd') {
      assert.equal(await page.locator('.sunMap > .sunTile .sunSweep.ambient').count(),1);
      assert.equal(await page.locator('.sunSide .ambient').count(),0);
      const patterns = () => page.locator('.sunMap .sunArt').evaluateAll(els => els.map(el=>el.dataset.pattern));
      const selected = await patterns();
      await page.evaluate(() => render('silent'));
      assert.deepEqual(await patterns(),selected);
      await checkCadence(view);
      await click('[data-sun-more]');
      await paused(view);
      await page.keyboard.press('Escape');
    }
    await page.emulateMedia({ reducedMotion:'reduce' });
    await page.waitForSelector('html[data-motion=reduce]');
    assert.deepEqual(await state(),[]);
    await page.emulateMedia({ reducedMotion:'no-preference' });
    await page.waitForSelector('html[data-motion=normal]');
    await settle();
    await checkCadence(view);
    await click('#pages [data-page=trends]');
    await settle();
    assert.deepEqual(await state(),[]);
    await click('#pages [data-page=overview]');
    await settle();
    console.log(view,'图形持续变化、数据稳定、同步接续、暂停、减少动态和切页通过');
  }
  await click('#settingsButton');
  await click('#reduceMotion');
  await click('#closeSettings');
  await frame();
  assert.deepEqual(await state(),[]);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
