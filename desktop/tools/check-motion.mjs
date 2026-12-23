// 隔离的示例窗口。检查实际播放的动画，不调整系统动画、登录项或真实档案。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { _electron } from 'playwright';
import { previewLaunch } from './preview.mjs';

const env = { ...process.env, TIMETRACE_QA: randomUUID().replaceAll('-', ''), TIMETRACE_QA_DATA: '0',
  TIMETRACE_BENCH: '0', TIMETRACE_IDLE_BENCH: '0', TIMETRACE_QA_INTRO: '1' };

async function checkCaption(page, reduced = false) {
  const caption = page.locator('#caption');
  const actions = ['minimize', 'maximize', 'close'];
  for (const [i, action] of actions.entries()) {
    await caption.locator('[data-action=' + action + ']').hover();
    const state = await caption.evaluate(async el => {
      const css = getComputedStyle(el, '::before');
      const animations = el.getAnimations({subtree:true}).filter(a => a.effect.pseudoElement === '::before');
      const sliding = animations.some(a => a.transitionProperty === 'transform');
      await Promise.all(animations.map(a => a.finished));
      return { action:el.dataset.hot, side:[css.width, css.height], x:new DOMMatrix(css.transform).m41,
        hit:[...el.children].map(b => b.clientWidth), sliding };
    });
    assert.deepEqual(state, { action, side:['34px','34px'], x:i * 46, hit:[46,46,46], sliding:i > 0 && !reduced });
  }
  await page.mouse.move(10, 100);
  await page.waitForSelector('#caption:not([data-hot])');
}

async function checkDateFollow(page, view) {
  const [row, label] = {
    a:['.rcWaves button', '.rcDate'], b:['.trLine', '.trFolio'],
    c:['.rcMini'], d:['.trPlot button', 'span'],
  }[view];
  const target = page.locator(row + '[aria-pressed=false]:enabled').first();
  const date = await target.getAttribute('data-day');
  await (label ? target.locator(label).first() : target).hover();
  const active = page.locator(row + '[data-day="' + date + '"][aria-pressed=true]');
  await active.locator('.trDayTick').waitFor();
  assert.equal(await page.locator('.trends .trDayTick').count(), 1);
  if (view === 'a') {
    // 潮汐周视图的左右键与 Home、End 仍用于查看时段，上下键切换日期。
    await active.press('End');
    assert.equal(await active.count(), 1);
  }
  await active.press(view === 'a' ? 'ArrowDown' : 'ArrowRight');
  const next = page.locator(row + '[aria-pressed=true]:focus');
  await next.waitFor();
  assert.notEqual(await next.getAttribute('data-day'), date);
}

const app = await _electron.launch({ ...previewLaunch(['--tray']), cwd: tmpdir(), env });
try {
  const errors = [];
  app.context().on('weberror', e => errors.push(e.error().message));
  await app.evaluate(async ({app}) => {
    await app.whenReady();
    app.on('browser-window-created', (_, win) => {
      win.setOpacity(0);
      win.setIgnoreMouseEvents(true);
      win.setSkipTaskbar(true);
      win.show = () => win.showInactive();
      win.focus = () => {};
    });
    app.timeTraceQA.tray.emit('double-click');
  });
  const page = await app.firstWindow({timeout:8000});
  page.setDefaultTimeout(4500);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForSelector('#screen .big');
  assert.ok(await page.evaluate(() => sampleOnly && sample && timeTrace.desktop.qa));
  assert.ok(await page.evaluate(() => !timeTrace.desktop.intro && !focusBrand.playing));
  await checkCaption(page);
  const click = selector => page.locator(selector).first().click();
  const settle = () => page.evaluate(() => dayMotion.settle(document.documentElement));
  assert.ok(await page.isHidden('main footer'));
  const target = (await page.getAttribute('html','data-theme')) === 'dark' ? 'light' : 'dark';
  await click('#settingsButton');
  await click('.schemeSettings [data-scheme='+target+']');
  await page.waitForFunction(() => document.getAnimations().some(a => a.animationName === 'scheme-reveal'));
  await page.waitForSelector('html[data-theme='+target+']:not([data-scheme-change])');
  await click('#closeSettings');
  console.log('Desktop radial theme transition passed');
  await click('#identity');
  await page.waitForSelector('#ft-stage:not([hidden])');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#ft-stage', {state:'hidden'});
  await click('#identity');
  await page.waitForSelector('#ft-stage:not([hidden])');
  await app.evaluate(({app, BrowserWindow}) => {
    BrowserWindow.getAllWindows()[0].hide();
    app.timeTraceQA.tray.emit('double-click');
  });
  await page.waitForSelector('#ft-stage', {state:'hidden', timeout:1200});
  await click('#identity');
  await page.waitForSelector('#ft-stage:not([hidden])');
  await page.waitForSelector('#ft-stage', {state:'hidden'});
  assert.ok(await page.evaluate(() => !root.hasAttribute('data-intro') && !root.style.overflow));
  console.log('Intro replay, skip and return passed');
  for (const view of 'abcd') {
    await click('#themeToggle');
    await click('#themeList [data-view='+view+']');
    await settle();
    await click('#calendar');
    await click('#calendarPanel [data-date="2026-12-18"]');
    await page.waitForFunction(() => data.date === '2026-12-18' && !root.hasAttribute('data-time-change'));
    await page.evaluate(() => { $('#prev').click(); $('#prev').click(); $('#next').click(); });
    await page.waitForFunction(() => !root.hasAttribute('data-time-change'));
    assert.equal(await page.evaluate(() => data.date), '2026-12-17');
    await click('#today');
    await page.waitForFunction(() => data.date === sampleDate && !root.hasAttribute('data-time-change'));
    for (const [name, control] of Object.entries({
      trends: '#explore [data-day][aria-pressed=false]:enabled:visible',
      apps: '.apProgram[aria-pressed=false]',
      review: '.reviewHit[aria-pressed=false]',
      overview: {a:'[data-tide-peak]',b:'.bookEntry',c:'[data-track][aria-pressed=false]',d:'[data-sun-more]'}[view],
    })) {
      await click('#pages [data-page='+name+']');
      await page.waitForSelector(control);
      const result = await page.evaluate(() => {
        const content = document.querySelector(':is(#screen,#explore):not([hidden])');
        return {page:root.dataset.page, view:root.dataset.view,
          transition:content.getAnimations({subtree:true}).some(a=>a.id==='timetrace' && a.effect.target!==content),
          logo:$('#ft-path').getAnimations({subtree:true}).length};
      });
      assert.deepEqual(result,{page:name,view,transition:true,logo:0});
      await settle();
      if (name === 'trends') {
        await checkDateFollow(page, view);
        await settle();
      }
      await click(control);
      const animated = await page.evaluate(() => document.getAnimations().some(a =>
        a.id === 'timetrace' || (a.effect?.target?.closest('.sunFrame') && !a.transitionProperty)));
      assert.ok(animated,view+' '+name+' '+control);
      if (name === 'overview' && (view === 'b' || view === 'd')) await page.keyboard.press('Escape');
      await settle();
    }
    await click('#settingsButton');
    await page.waitForFunction(() => $('#settings').getBoundingClientRect().right <= innerWidth + 1);
    assert.ok(await page.evaluate(() => {
      const sheet = $('#settings'), box = sheet.getBoundingClientRect();
      return sheet.matches(':modal') && $('main').getClientRects().length && box.left > 0 &&
        box.bottom >= innerHeight - 1 && getComputedStyle(sheet,'::backdrop').backdropFilter.includes('blur');
    }));
    await click('#backgroundTab');
    await page.waitForSelector('.recordModes');
    assert.equal(await page.locator('.recordModes input[type=radio]').count(),3);
    assert.ok(await page.isHidden('#caption'));
    assert.match(await page.textContent('#closeSettings'),/返回/);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#caption');
    await page.waitForSelector('#screen .big');
    console.log(view, 'calendar, rapid navigation, four pages, local controls, settings and return passed');
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForSelector('html[data-motion=reduce]');
  await checkCaption(page, true);
  await click('#pages [data-page=trends]');
  assert.equal(await page.evaluate(() => document.getAnimations().some(a=>['timetrace','press'].includes(a.id))),false);
  assert.deepEqual(errors,[]);
} finally {
  await app.close();
}
