import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { previewUi } from './preview.mjs';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { join } from 'node:path';

const executablePath = previewUi;
const env = { ...process.env, TIMETRACE_QA: randomUUID().replaceAll('-', ''), TIMETRACE_BENCH: '0' };
const cwd = tmpdir();
const errors = [];
const dest = join(env.LOCALAPPDATA, 'TimeTrace-QA-' + env.TIMETRACE_QA);
console.log(dest);
const saver = process.argv.includes('--saver');
if (saver) {
  mkdirSync(dest);
  writeFileSync(join(dest, 'tray.json'), JSON.stringify({ saver: true }));
}
let app, page;
async function launch() {
  app = await electron.launch({ executablePath, env, cwd, timeout: 12000 });
  if (saver) assert.equal(await app.evaluate(({app}) => app.isHardwareAccelerationEnabled()), false);
  page = await app.firstWindow({ timeout: 8000 });
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => { if (!r.url().startsWith('timetrace://app/')) errors.push(r.url()); });
  await page.waitForSelector('#screen .big[data-total]');
  for (let i = 0; i < 50 && !(await state()).visible; i++) await wait(50);
  assert.ok((await state()).visible);
}

const click = selector => page.locator(selector).click();
const state = () => app.evaluate(({ BrowserWindow }) => {
  const list = BrowserWindow.getAllWindows();
  const w = list[0];
  return { count: list.length, visible: w.isVisible(), minimized: w.isMinimized(),
    max: w.isMaximized(), bounds: w.getNormalBounds() };
});
async function resize(width, height) {
  await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(...size), [width, height]);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  assert.ok(await page.evaluate(() => {
    const area = document.querySelector('#caption').getBoundingClientRect();
    const gear = document.querySelector('#settingsButton').getBoundingClientRect();
    return area.width > 0 && (gear.right <= area.left || gear.top >= area.bottom);
  }), '窗口按钮与设置重叠 ' + width);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1),
    '横向溢出 ' + width + ' ' + await page.title());
}

async function matrix() {
  assert.equal(await page.evaluate(() => view), 'd');
  const screens = await app.evaluate(({ screen }) => screen.getAllDisplays().map(d => ({
    workArea: d.workArea, scale: d.scaleFactor,
  })));
  console.log(JSON.stringify(screens), await state());
  assert.deepEqual(await page.evaluate(() => [typeof require, typeof process, timeTrace.mode,
    sample, typeof reviewPage, document.querySelectorAll('.icon img').length]),
    ['undefined', 'undefined', 'sample', true, 'undefined', 0]);
  assert.equal((await page.evaluate(() => timeTrace.sync.getStatus())).data.mode, 'sample');
  assert.equal((await page.evaluate(() => timeTrace.window.openMain({ path: 'x' }))).error.code, 'INVALID_ARGUMENT');
  assert.equal((await page.evaluate(() => timeTrace.window.openMain())).data.visible, true);
  await page.evaluate(() => workspace.source(false));
  assert.equal(await page.inputValue('#source'), 'sample');
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForSelector('#screen .big');
  assert.equal(await page.evaluate(() => sample && sampleOnly && minutes), 276);
  for (const { workArea: area, scale } of screens) {
    await app.evaluate(({ BrowserWindow }, a) => BrowserWindow.getAllWindows()[0].setBounds({
      x: a.x + 30, y: a.y + 30, width: Math.min(1050, a.width - 60), height: Math.min(720, a.height - 60),
    }), area);
    await page.waitForFunction(expected => devicePixelRatio === expected, scale);
    await resize(1000, 650);
    console.log('跨屏', scale, await state());
  }
  await resize(1280, 820);
  const pages = { overview: '#screen', trends: '.trends', apps: '#findProgram', review: '#reviewMatches' };
  for (const [i, view] of [...'abcd'].entries()) {
    const prior = await page.evaluate(() => [history.state.page,currentDate,fullDay()]);
    await click('#themeToggle');
    await click('#themeList [data-view=' + view + ']');
    assert.deepEqual(await page.evaluate(() => [view, history.state.page, currentDate, fullDay()]),
      [view, ...prior]);
    await click('#pages [data-page=overview]');
    await click('#settingsButton');
    assert.ok(await page.isDisabled('#sourceTrigger'));
    await click('input[name=font][value=' + ['normal', 'large', 'small', 'xl'][i] + '] + span');
    await click('#runtimeTab');
    assert.ok(await page.isHidden('#chooseSource') && await page.isHidden('#serviceOptions'));
    await click('#closeSettings');
    await click('#lightToggle');
    await click('#lightList [value=' + (i % 2 ? 'dark' : 'light') + '] + span');
    await click('#calendar');
    await page.keyboard.press('Escape');
    await click('#analyze');
    await page.waitForSelector('#analysis[open]');
    await click('#closeAnalysis');
    await click('#screen .big[data-total]');
    await page.fill('#search', 'WPS');
    await resize(760, 520);
    assert.equal(await page.inputValue('#search'), 'WPS');
    await click('#close');
    await resize(1280, 820);
    for (const index of [1, 2, 3, 4, 0]) {
      if (await page.isVisible('#partTrigger')) {
        await click('#partTrigger');
        await page.locator('.pickList [role=option]').nth(index).click();
      } else await click('.periodPicker [data-part="' + index + '"]');
      if (index === 4) {
        await click('#range');
        await page.locator('.timeInputs input').first().fill('09:37');
        await resize(640, 480);
        await click('[data-apply]');
        assert.equal(await page.inputValue('#start'), '09:37');
      }
    }
    for (const [key, selector] of Object.entries(pages)) {
      if (key !== 'overview') await click('#pages [data-page=' + key + ']');
      await page.waitForSelector(selector);
      if (key === 'overview') {
        await resize(1280, 820);
        await wait(650);
        await page.screenshot({ path: join(dest, view + '-overview.png'), scale: 'css' });
      }
      if (key !== 'overview') {
        for (const period of key === 'trends' ? ['month', 'week'] : ['month', 'week', 'day']) {
          await click('#period [data-period=' + period + ']');
          await page.waitForSelector(selector);
          await page.waitForFunction(p => history.state.period === p, period);
        }
      }
      if (key === 'review') await page.locator('.reviewHit').last().click();
      if (key === 'apps') await page.fill('#findProgram', 'WPS');
      for (const size of [[1280, 820], [1000, 650], [760, 520], [640, 480]]) await resize(...size);
      assert.ok(await page.isVisible(selector));
      if (key === 'apps') assert.equal(await page.inputValue('#findProgram'), 'WPS');
      if (key === 'review') {
        await click('#reviewPrivate');
        await page.fill('#reviewQuery', 'example');
        assert.ok((await page.innerText('#explore')).includes('示例数据没有窗口标题。'));
      }
    }
    await resize(1280, 820);
    console.log(view, '四页及交互通过');
  }
  assert.deepEqual(errors, []);
  await click('#settingsButton');
  if (!await page.isChecked('#reduceMotion')) await click('#reduceMotion');
  await click('#closeSettings');
  const heaps = await page.evaluate(async () => {
    const samples = [];
    for (let i = 0; i < 100; i++) {
      const theme = 'abcd'[i % 4], previousPage = document.documentElement.dataset.page;
      document.querySelector('#themeList [data-view=' + theme + ']').click();
      await workspace.ready;
      // Rapid navigation intentionally coalesces history writes. Inspect the current
      // renderer here, then check the final history entry after the burst.
      if (view !== theme || document.documentElement.dataset.page !== previousPage)
        throw Error('换肤时主题未更新或跳离原页面 '+[i,view,theme,previousPage,document.documentElement.dataset.page]);
      for (const key of ['trends', i % 2 ? 'apps' : 'review']) {
        document.querySelector('#pages [data-page=' + key + ']').click();
        await workspace.ready;
        if (document.documentElement.dataset.page !== key || !sample)
          throw Error('页面未更新 ' + i + ' ' + key);
        await new Promise(r => requestAnimationFrame(r));
      }
      if (!(i % 10)) samples.push(performance.memory.usedJSHeapSize);
    }
    return samples;
  });
  console.log('100 主题 / 200 切页，渲染 JS 堆', heaps);
  await page.waitForFunction(() => history.state.page === 'apps' && history.state.view === 'd' &&
    new URL(location.href).searchParams.get('page') === 'apps');
  assert.deepEqual(errors, []);
}

async function lifecycle() {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize());
  await wait(400);
  assert.ok((await state()).minimized);
  const second = spawn(executablePath, [], { env, cwd, windowsHide: true });
  assert.equal((await once(second, 'exit', { signal: AbortSignal.timeout(8000) }))[0], 0);
  await wait(400);
  const wake = await state();
  assert.ok(wake.count === 1 && !wake.minimized && wake.visible);
  await click('#settingsButton');
  await click('#backgroundTab');
  assert.ok(await page.isHidden('#caption'));
  await page.evaluate(()=>timeTrace.desktop.update({view,theme:'light',motion:document.documentElement.dataset.motion,skin:'auto',font:'normal',estimates:false,retain:false,memory:'low'}));
  await click('#closeSettings');
  await resize(930, 650);
  const normal = (await state()).bounds;
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].maximize());
  await wait(550);
  assert.ok((await state()).max);
  const closed = app.waitForEvent('close', { timeout: 6000 });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await closed;
  app = null;
  const saved = JSON.parse(readFileSync(join(dest, 'window.json'), 'utf8'));
  assert.deepEqual(saved.bounds, normal);
  console.log('关闭后', saved);
  await launch();
  await wait(650);
  const restored = await state();
  console.log('重启恢复', restored);
  assert.ok(restored.max);
  // As in check-displays, fractional DPI can round a physical edge by one DIP.
  const tolerance = Number.isInteger(saved.scale) ? 0 : 1;
  for (const key of Object.keys(normal))
    assert.ok(Math.abs(restored.bounds[key] - normal[key]) <= tolerance, key);
  if (!process.argv.includes('--lifecycle'))
    assert.equal(await page.evaluate(() => document.documentElement.dataset.motion), 'reduce');
  assert.deepEqual(errors, []);
}
try {
  await launch();
  if (!process.argv.includes('--lifecycle')) await matrix();
  await lifecycle();
} finally {
  await app?.close();
}
