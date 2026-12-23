// Offline film plates. Isolated Chromium contexts only load the checkout's own
// demo, never a desktop bridge, live services, browser profiles or the website.
import { chromium } from 'playwright';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

export const out = fileURLToPath(new URL('../dist/launch-hourink/films/', import.meta.url));
export const plates = join(out, 'plates');
export const viewport = { width: 1280, height: 820 };
const demo = new URL('../../design/today-v4.html', import.meta.url);
const targets = {
  d0: '[data-sun-more]',
  a1: '.rcWaves [data-day="2026-12-18"]',
  c2: '.apProgram:nth-child(2)',
  b3: '.reviewHit[data-hit="1"]',
};
const groups = [
  '.sunSummary', '.sunFrame', '.bookMast', '.bookBody:not([hidden])',
  '.trGraphic', '.trReading', '.apIndex', '.apPalette', '.apCoast',
  '.apArticle', '.apSky', '.reviewIndex', '#reviewInfo',
];
export async function capture(browser) {
  mkdirSync(plates, { recursive: true });
  const layout = {}, issues = [];
  for (const view of ['d', 'a', 'c', 'b']) {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce', deviceScaleFactor: 2 });
    page.on('pageerror', error => issues.push(error.message));
    await page.route('**/*', route => route.request().url().startsWith('file:') ? route.continue() : route.abort());
    for (const [i, section] of ['overview', 'trends', 'apps', 'review'].entries()) {
      const id = view + i;
      await page.goto(demo.href + '?demo&page=' + section + '&period=' + (i===1 || i===2 ? 'week' : 'day'));
      await page.waitForSelector(['[data-total]', '.trGraphic', '.apMast', '.reviewHit'][i], { timeout: 5000 });
      if (!i) await page.evaluate(v => workspace.changeTheme(v), view);
      if (!i && (view === 'a' || view === 'c')) await page.evaluate(() => {
        document.querySelector('input[name=theme][value=dark]').click();
        document.activeElement.blur();
      });
      const take = async key => {
        layout[key] = await page.evaluate(async ({ view, section, groups }) => {
          await document.fonts.ready;
          await new Promise(next => requestAnimationFrame(() => requestAnimationFrame(next)));
          if (!sample || desktop || !params.has('demo') || root.dataset.view !== view || root.dataset.page !== section ||
            /TimeTrace|FocusTrace|时迹/i.test(document.body.innerText)) throw Error('Unsafe film source: ' + location.href);
          const areas = {};
          for (const selector of groups) {
            const b = document.querySelector(selector)?.getBoundingClientRect();
            if (b?.width && b?.height) areas[selector.slice(1).split(':')[0]] = [b.x,b.y,b.width,b.height];
          }
          return areas;
        }, { view, section, groups });
        await page.screenshot({ path: join(plates, key+'.png') });
      };
      await take(id);
      if (targets[id]) {
        const button = page.locator(targets[id]).first();
        await button.waitFor({ state: 'visible', timeout: 2500 });
        const { x,y,width,height } = await button.boundingBox();
        layout[id].target = [x+width/2,y+height/2];
        await button.evaluate(el => el.click());
        const result = { d0:'.sunGrid', a1:'.trReading', c2:'.apMast h2', b3:'#reviewInfo' }[id];
        const expected = { d0:/Chrome/, a1:/5\s*小时\s*12/, c2:/Microsoft Edge/, b3:/10:24/ }[id];
        await page.locator(result).filter({hasText:expected}).first().waitFor({state:'visible',timeout:2500});
        await take(id+'x');
      }
      console.log('Captured',id,section);
    }
    await page.close();
  }
  assert.deepEqual(issues, []);
  writeFileSync(join(plates, 'layout.json'),JSON.stringify(layout,null,2));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const browser = await chromium.launch({executablePath:process.env.PREVIEW_BROWSER || undefined});
  try { await capture(browser); } finally { await browser.close(); }
}
