// 与 check-window.mjs 使用同一套 Playwright 环境。只在示例页内替换测试数据。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  executablePath: process.env.PREVIEW_BROWSER || undefined,
  ignoreDefaultArgs: ['--hide-scrollbars'],
});
const page = await browser.newPage({
  viewport: { width: 1280, height: 820 },
  reducedMotion: process.argv.includes('--motion') ? 'no-preference' : 'reduce',
});
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.setDefaultTimeout(4000);
const click = selector => page.locator(selector).first().click();
const esc = () => page.keyboard.press('Escape');
const settle = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
const focused = selector => page.locator(selector).evaluate(el => el === document.activeElement);
const scroll = selector => page.locator(selector).evaluate(el => el.scrollTop);
const load = rows => page.evaluate(rows => { demo.events = rows; return loadDay(); }, rows);

async function layout(selector, short = false) {
  await settle();
  const problems = await page.locator(selector).evaluate((panel, short) => {
    const issues = [];
    const box = panel.getBoundingClientRect();
    if (!box.width || Math.abs(box.left + box.width / 2 - innerWidth / 2) > 2) issues.push('未居中');
    if (box.top < -1 || box.bottom > innerHeight + 1) issues.push('超出窗口');
    for (const el of [panel, ...panel.querySelectorAll('#detailPane,#appResults,#entries,#analysisBody,#reportTable,.sheetBody')]) {
      if (!el.offsetWidth) continue;
      if (el.scrollWidth > el.clientWidth + 1) issues.push(el.id + ' 横向溢出');
      if ((short || el === panel || el.id === 'detailPane') && el.scrollHeight > el.clientHeight + 1)
        issues.push(el.id + ' 多余滚动');
    }
    for (const el of panel.querySelectorAll('.appLine[aria-current],.reviewHit[aria-pressed=true]')) {
      if (!el.offsetWidth) continue;
      const row = el.getBoundingClientRect();
      const list = el.closest('#appResults,#reviewMatches').getBoundingClientRect();
      if (row.top < Math.max(0, list.top) - 1 || row.bottom > Math.min(innerHeight, list.bottom) + 1)
        issues.push('选中行被遮挡');
    }
    return issues;
  }, short);
  assert.deepEqual(problems, [], selector + ' ' + problems.join('、'));
}

async function checkAnalysis() {
  await click('#analyze');
  await layout('#analysis', true);
  await click('#reportSortTrigger');
  await click('#reportSortTriggerPanel [role=option]:last-child');
  const prior = '#reportTable [data-day=prior][title*="WPS"]';
  await click(prior);
  assert.match(await page.textContent('#detailTitle'), /12月18日/);
  assert.equal(await page.locator('dialog:modal').count(), 1);
  await page.fill('#search', '09:00');
  assert.equal(await page.locator('#entries .line').count(), 1);
  await esc();
  assert.ok(await focused(prior));
  assert.equal(await page.inputValue('#reportSort'), 'time');
  await esc();
  assert.ok(await focused('#analyze'));
}

async function checkApplications(width, height) {
  await page.setViewportSize({ width, height });
  await click('#screen [data-more]');
  await page.fill('#appSearch', 'app-');
  const last = page.locator('.appLine').last();
  await last.scrollIntoViewIfNeeded();
  const top = await scroll('#appResults');
  assert.ok(top > 0);
  await last.click();
  assert.ok(await focused('#close'));
  assert.equal(await page.locator('#appSearch').isVisible(), width >= 992);
  await layout('#applications');
  assert.ok(await page.locator('#entries').evaluate(el => el.scrollHeight > el.clientHeight));
  await page.fill('#search', 'no-match');
  assert.equal(await page.locator('#entries .empty').count(), 1);
  await esc();
  assert.equal(await page.inputValue('#appSearch'), 'app-');
  assert.equal(await scroll('#appResults'), top);
  assert.ok(await last.evaluate(el => document.activeElement === el));
  if (width === 1280) {
    // 在右侧明细仍打开时改筛选，返回后要找到重绘生成的新按钮。
    await last.click();
    await page.fill('#appSearch', 'app-15');
    await click('.appLine');
    await page.fill('#appSearch', 'app-1');
    await esc();
    assert.equal(await page.inputValue('#appSearch'), 'app-1');
    assert.match(await page.locator('.appLine:focus').innerText(), /app-15/);
  }
  await esc();
  assert.ok(await focused('#screen [data-more]'));
}

async function checkOverview(view) {
  if (view === 'a') {
    await click('[data-others]');
    await layout('#applications', true);
    await click('.appLine');
    await esc();
    assert.ok(await page.locator('.appLine:focus').count());
    await esc();
    assert.ok(await focused('[data-others]'));
  } else if (view === 'b') {
    await click('#bookToggle-1');
    await click('#bookBody-1 .bookEntry');
    await esc();
    assert.ok(await page.locator('#bookBody-1 .bookEntry:focus').count());
    assert.equal(await page.getAttribute('#bookToggle-1', 'aria-expanded'), 'true');
  } else if (view === 'c') {
    await page.fill('#orbitSearch', 'Edge');
    await click('.orbitChoice:not([hidden])');
    await click('.orbitTime');
    await esc();
    assert.ok(await focused('.orbitTime'));
    assert.equal(await page.inputValue('#orbitSearch'), 'Edge');
    assert.match(await page.locator('.orbitChoice[aria-pressed=true]').innerText(), /Edge/);
  } else {
    await click('[data-sun-more]');
    await click('.sunLayer [data-app]');
    await esc();
    assert.ok(await page.locator('.sunLayer [data-app]:focus').count());
    await esc();
    assert.ok(await focused('[data-sun-more]'));
  }
}

async function checkSettings(view) {
  await click('#pages [data-page=review]');
  await click('#period [data-period=week]');
  await page.fill('#reviewQuery', 'Edge');
  await page.locator('.reviewHit').last().click();
  const selected = () => page.evaluate(() => [
    document.querySelector('#date').value, document.querySelector('#reviewQuery').value,
    document.querySelector('.reviewHit[aria-pressed=true]').dataset.hit,
    document.querySelector('.reviewSelection strong').textContent,
  ]);
  const before = await selected();
  await click('#settingsButton');
  await click('#runtimeTab');
  await click('#appearanceTab');
  await click('#settings [data-view=' + view + ']');
  await layout('#settings', true);
  await esc();
  assert.ok(await focused('#settingsButton'));
  assert.equal(await page.getAttribute('html', 'data-view'), view);
  for (const [width, height] of [[1024, 720], [1920, 1080], [1280, 820]]) {
    await page.setViewportSize({ width, height });
    await layout('main > .page');
    assert.deepEqual(await selected(), before);
  }
  await click('#pages [data-page=overview]');
}

try {
  for (const view of 'abcd') {
    await page.goto(new URL('../design/today-v4.html?demo', import.meta.url).href);
    await page.waitForSelector('#screen [data-total]');
    await checkSettings(view);
    await checkAnalysis();
    await checkOverview(view);
    await load([]);
    assert.equal(await page.locator('#screen .blankDay').count(), 1);
    assert.ok(await page.isDisabled('#analyze'));
    await load([[540, 550, 'wps.exe'], [600, 610, 'wps.exe']]);
    await click('#screen [data-total]');
    await layout('#details', true);
    await page.fill('#search', '10:00');
    assert.equal(await page.locator('#entries .line').count(), 1);
    await esc();
    assert.ok(await focused('#screen [data-total]'));
    await load(Array.from({ length: 4000 }, (_, i) => [400 + i / 4, 400 + i / 4 + .24, 'app-' + i % 48 + '.exe']));
    await click('#screen [data-total]');
    await layout('#details');
    await page.fill('#search', '23:19:45');
    assert.match(await page.textContent('#entries'), /app-15/);
    await esc();
    await click('#analyze');
    const last = page.locator('#reportTable [data-day=current]').last();
    await last.scrollIntoViewIfNeeded();
    const top = await scroll('#reportTable');
    assert.ok(top > 0);
    await last.click();
    await layout('#analysis');
    await esc();
    assert.equal(await scroll('#reportTable'), top);
    assert.ok(await last.evaluate(el => el === document.activeElement));
    await esc();
    // 潮汐和日轮提供全部应用弹窗。手札和星轨使用各自的章节、应用索引。
    if (view === 'a' || view === 'd') {
      for (const [w, h] of [[1280, 820], [920, 620], [560, 390]]) await checkApplications(w, h);
      await page.setViewportSize({ width: 1280, height: 820 });
    }
    assert.deepEqual(errors, []);
    console.log(view, '设置、分析、明细与返回通过');
  }
} finally {
  await browser.close();
}
