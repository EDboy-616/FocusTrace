// 可选的离线验收。使用本地或 NODE_PATH 里的 Playwright，不引入桌面端依赖。
// 如需单独安装，可在 PowerShell 7 的项目根目录执行
// npm install --prefix "$env:TEMP/timetrace-qa" playwright
// $env:NODE_PATH = "$env:TEMP/timetrace-qa/node_modules"
// & "$env:NODE_PATH/.bin/playwright.cmd" install chromium
// node scripts/check-window.mjs
// 直接打开示例文件，无需本机服务，不读写真实使用记录、计划任务或浏览器偏好。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.PREVIEW_BROWSER || undefined, ignoreDefaultArgs: ['--hide-scrollbars'] });
const sizes = [[1440, 900], [920, 620], [640, 480], [340, 560], [560, 390], [1600, 850], [1280, 850]];
const pages = { overview: '#screen', trends: '.trends', apps: '#findProgram', review: '#reviewMatches' };

async function check(font, scale) {
  const page = await browser.newPage({ reducedMotion: 'reduce', deviceScaleFactor: scale });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(4000);
  await page.goto(new URL('../design/today-v4.html?demo', import.meta.url).href);
  const click = (selector) => page.locator(selector).click();
  async function choosePart(index) {
    if (await page.locator('#partTrigger').isVisible()) {
      await click('#partTrigger');
      await page.locator('.pickList [role=option]').nth(index).click();
    } else await click(`.periodPicker [data-part="${index}"]`);
  }
  await click('#settingsButton');
  await click(`input[name=font][value=${font}] + span`);
  await click('#closeSettings');

  async function resize(label, panel) {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      const problems = await page.evaluate(async (panel) => {
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        const root = document.documentElement;
        const issues = [];
        if (root.scrollWidth > root.clientWidth + 1) issues.push('页面横向溢出');
        const box = (selector) => document.querySelector(selector)?.getBoundingClientRect();
        if (panel && panel !== '.sunBack') {
          const rect = box(panel);
          if (!rect?.width || rect.left < -1 || rect.top < -1 ||
              rect.right > innerWidth + 1 || rect.bottom > innerHeight + 1) issues.push(panel);
        }
        const list = box('#reviewMatches');
        const hit = box('.reviewHit[aria-pressed=true]');
        if (list?.width && (!hit || hit.top < list.top - 1 || hit.bottom > list.bottom + 1))
          issues.push('选中记录移出列表');
        // 版图随文档滚动。短窗口可向下滚，收回键始终与原色块重合。
        if (panel === '.sunBack') {
          const back = box('.sunBack');
          const tile = box('[data-sun-more]');
          if (!back?.width || !tile?.width ||
              ['left', 'right', 'top', 'bottom'].some((edge) => Math.abs(tile[edge] - back[edge]) > 2))
            issues.push('收回按钮与展开位置不一致');
        }
        return issues;
      }, panel);
      assert.deepEqual(problems, [], `${font} ${label} ${width}×${height} ${problems.join('、')}`);
    }
  }

  await click('[data-sun-more]');
  await resize('日轮展开', '.sunBack');
  await click('.sunBack');
  await choosePart(4);
  await click('#range');
  const input = page.locator('.timeInputs input').first();
  await input.fill('09:37');
  await resize('编辑时段', '.rangePanel');
  assert.equal(await input.inputValue(), '09:37');
  await click('[data-apply]');
  assert.equal(await page.inputValue('#start'), '09:37');
  await choosePart(0);
  await click('#settingsButton');
  await resize('外观设置', '#settings');
  await click('#runtimeTab');
  await resize('启动设置', '#settings');
  await click('#closeSettings');

  // 动画过程中立即搜索，输入框不能跟着弹窗移动或随结果收缩。
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const [button, field, rows, close] of [
    ['#screen .big[data-total]', '#search', '#entries .line', '#close'],
    ['.sunAll', '#appSearch', '#appResults .appLine', '#closeApps'],
  ]) {
    await click(button);
    const input = page.locator(field);
    const start = await input.boundingBox();
    const results = page.locator(rows);
    const count = await results.count();
    await input.fill('no-match-000');
    await input.evaluate((el) => Promise.all(el.closest('dialog').getAnimations().map((a) => a.finished)));
    assert.equal(await results.count(), 0);
    assert.deepEqual(await input.boundingBox(), start, field + ' 无匹配时搜索框偏移');
    await input.fill('WPS');
    const matched = await results.count();
    assert.ok(matched > 0 && matched < count);
    assert.deepEqual(await input.boundingBox(), start, field + ' 筛选时搜索框偏移');
    await input.clear();
    assert.equal(await results.count(), count);
    assert.deepEqual(await input.boundingBox(), start, field + ' 清空时搜索框偏移');
    await click(close);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });

  for (const view of 'abcd') {
    const before = await page.getAttribute('#pages [aria-current]', 'data-page');
    await click('#themeToggle');
    await click(`#themeList [data-view=${view}]`);
    assert.equal(await page.getAttribute('#pages [aria-current]', 'data-page'), before);
    await click('#pages [data-page=overview]');
    for (const [key, content] of Object.entries(pages)) {
      if (key !== 'overview') await click(`#pages [data-page=${key}]`);
      await page.locator(content).waitFor();
      if (key === 'review') await page.locator('.reviewHit').last().click();
      await resize(view + '/' + key);
    }
    // 主动滚回列表开头后，顶栏换行不应把读者拉回已选的末条。
    const list = page.locator('#reviewMatches');
    assert.ok(await list.evaluate(el => el.scrollTop > 0));
    await list.evaluate(el => new Promise(resolve => {
      el.addEventListener('scroll', () => resolve(), { once: true });
      el.scrollTop = 0;
    }));
    await page.setViewportSize({ width: 920, height: 620 });
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.equal(await list.evaluate(el => el.scrollTop), 0, view + ' 缩放打断手动翻阅');
  }
  // 长列表只渲染视口附近的块。总数、搜索和 End 仍必须覆盖最后一条。
  if (font === 'normal') {
    await page.setViewportSize({ width: 1280, height: 800 });
    await click('#pages [data-page=overview]');
    await page.evaluate(() => {
      demo.events = Array.from({ length: 4000 }, (_, i) =>
        [400 + i / 4, 400 + i / 4 + 0.24, 'app-' + i % 48 + '.exe']);
      return loadDay();
    });
    assert.equal(await page.locator('.rail [data-rank]').count(), 48);
    await click('#screen .big[data-total]');
    assert.match(await page.textContent('#matches'), /4000 条/);
    assert.ok(await page.locator('#entries .line').count() < 200);
    await page.locator('#entries').press('End');
    await page.locator('#entries .line[data-at="1399.75"]').waitFor();
    await page.fill('#search', '23:19:45');
    assert.equal(await page.locator('#entries .line').count(), 1);
    assert.match(await page.textContent('#entries'), /app-15/);
    await page.fill('#search', 'app-1');
    assert.match(await page.textContent('#matches'), /匹配 920 条/);
    await click('#close');
    await page.waitForFunction(() => !document.getElementById('entries').childElementCount);
  }
  assert.deepEqual(errors, []);
  await page.close();
  console.log(`${font} · ${scale}×，${sizes.length} 种窗口尺寸通过`);
}

try {
  await check('normal', 1);
  await check('xl', 1.5);
} finally {
  await browser.close();
}
