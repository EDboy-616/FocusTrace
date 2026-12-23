// Generate only from the checkout's demo. The real desktop, user profiles and AW are never opened.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const plates = fileURLToPath(new URL('build/plates/', import.meta.url));
const demo = new URL('../../../design/today-v4.html', import.meta.url);
const viewport = { width: 1280, height: 820 };
const settings = { executablePath: process.env.PREVIEW_BROWSER || chromium.executablePath() };
const scenes = [
  ['d', 0, '[data-total]'],
  ['a', 1, '.trGraphic'],
  ['c', 2, '.apMast'],
  ['b', 3, '.reviewHit'],
];
const actions = {
  d0: ['[data-sun-more]', '.sunGrid', /Chrome/, 497],
  a1: ['.rcWaves [data-day="2026-12-18"]', '.trReading', /5\s*小时\s*12/, 665],
  a1x: ['.rcWaves [data-day="2026-12-16"]', '.trReading', /5\s*小时\s*22/, 557],
  c2: ['.apProgram:nth-child(2)', '.apMast h2', /Microsoft Edge/, 349],
  c2x: ['.apProgram:nth-child(3)', '.apMast h2', /微信/, 400],
  b3: ['.reviewHit[data-hit="1"]', '#reviewInfo', /10:24/, 360],
  b3x: ['.reviewHit[data-hit="2"]', '#reviewInfo', /11:00/, 423],
};

// The app normally shuffles these prints on launch. Use the approved indices
// in this isolated demo tab only. The fold button precedes the eight apps.
const prints = {
  d0: ['.sunMap .sunArt', [20, 39, 34, 28, 6]],
  d0x: ['.sunGrid .sunArt', [6, 52, 43, 48, 1, 58, 15, 11, 8]],
};

async function take(page, key, view, section) {
  await page.evaluate(
    async ({ view, section, print }) => {
      await document.fonts.ready;
      if (
        !sample ||
        desktop ||
        !params.has('demo') ||
        root.dataset.view !== view ||
        root.dataset.page !== section ||
        /TimeTrace|FocusTrace|时迹/i.test(document.body.innerText)
      ) {
        throw Error('Expected a light HourInk demo screen');
      }
      if (print) {
        const [selector, ids] = print;
        const tiles = document.querySelectorAll(selector);
        if (tiles.length !== ids.length) throw Error('Check the Day overview tile layout');
        tiles.forEach((el, i) => {
          el.outerHTML = sunPatterns.draw(ids[i], el.tagName === 'SPAN');
        });
      }
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    },
    { view, section, print: prints[key] },
  );
  await page.screenshot({ path: join(plates, key + '.png') });
  console.log('Captured', key, section);
}

async function capture(browser, view, index, ready) {
  const page = await browser.newPage({ viewport, reducedMotion: 'reduce', deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', (route) =>
    route.request().url().startsWith('file:') ? route.continue() : route.abort(),
  );
  page.setDefaultTimeout(10000);
  try {
    for (const part of new Set([0, index])) {
      const section = ['overview', 'trends', 'apps', 'review'][part];
      const period = part === 1 || part === 2 ? 'week' : 'day';
      await page.goto(demo.href + '?demo&page=' + section + '&period=' + period);
      await page.waitForSelector(part ? ready : '[data-total]');
      if (!part) {
        await page.evaluate((v) => workspace.changeTheme(v), view);
        await page.evaluate(() => {
          document.querySelector('input[name=theme][value=light]').click();
          document.activeElement.blur();
        });
      }
      const name = view + part;
      for (const suffix of ['', 'x', 'y']) {
        const key = name + suffix;
        await take(page, key, view, section);
        if (!actions[key]) break;
        const [selector, result, pattern, center] = actions[key];
        const button = page.locator(selector).first();
        await button.waitFor({ state: 'visible' });
        const box = await button.boundingBox();
        assert(
          box && Math.abs(box.y + box.height / 2 - center) < 10,
          key + ': check click positions in studio.js',
        );
        await button.evaluate((el) => el.click());
        await page.locator(result).filter({ hasText: pattern }).first().waitFor({ state: 'visible' });
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

mkdirSync(plates, { recursive: true });
const browser = await chromium.launch(settings);
try {
  for (const scene of scenes) await capture(browser, ...scene);
} finally {
  await browser.close();
}
