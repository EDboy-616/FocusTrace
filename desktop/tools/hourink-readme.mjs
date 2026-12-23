// Regenerate the GitHub README from the checked-out UI. Requires Playwright and FFmpeg.
// No desktop profile, ActivityWatch, HTTP server or website worktree is used.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import summaries from '../../shared/contracts/summary.cjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const preview = join(root, 'desktop/dist/readme-preview');
const design = name => pathToFileURL(join(root, 'design', name)).href;
const assets = [];
const errors = [];
mkdirSync(preview, { recursive: true });
function output(name) {
  assets.push(name);
  return join(preview, name);
}

async function offline(viewport, deviceScaleFactor = 1.5, reducedMotion = 'reduce') {
  const page = await browser.newPage({ viewport, deviceScaleFactor, reducedMotion, offline: true });
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    if (route.request().url().startsWith('file:')) return route.continue();
    errors.push(route.request().url());
    return route.abort();
  });
  return page;
}

async function overview(page, view, theme) {
  await page.goto(design('today-v4.html') + '?demo');
  await page.waitForSelector('#screen .big');
  await page.evaluate(async ([v, mode]) => {
    await workspace.ready;
    await workspace.changeTheme(v);
    if (root.dataset.theme !== mode) document.querySelector('#settings [data-scheme=' + mode + ']').click();
    await document.fonts.ready;
    if (!sample || minutes !== 276 || root.dataset.view !== v || root.dataset.theme !== mode ||
        root.dataset.palette !== 'signature') throw Error('Unexpected demo or palette');
  }, [view, theme]);
}
async function capture(page, section, name) {
  await page.mouse.move(0, 0);
  if (section !== 'overview') await page.waitForSelector('#explore > :not(.empty)');
  await page.evaluate(async section => {
    await workspace.ready;
    await document.fonts.ready;
    await Promise.all([...document.images].map(img => img.decode()));
    if (!sample || root.dataset.page !== section || !document.querySelector(section === 'overview' ? '#screen' : '#explore').innerText.trim() ||
        /FocusTrace|时迹|TimeTrace/i.test(document.body.innerText)) throw Error('Invalid screen ' + section);
  }, section);
  await page.screenshot({ path: output(name + '.png') });
  console.log(name, section);
}

async function screens() {
  for (const [view, label, section] of [
    ['d', 'mosaic', 'review'], ['a', 'tide', 'trends'], ['b', 'journal', 'apps'], ['c', 'orbit']
  ]) {
    const page = await offline({ width: 1360, height: 864 });
    await overview(page, view, view === 'c' ? 'dark' : 'light');
    await capture(page, 'overview', label);
    if (view === 'd') copyFileSync(join(preview, 'mosaic.png'), output('overview.png'));
    if (section) {
      await page.click('#pages [data-page=' + section + ']');
      if (section === 'apps') await page.click('#period [data-period=week]');
      if (section === 'review') await page.click('#reviewMatches [data-hit="1"]');
      await capture(page, section, section);
    }
    await page.close();
  }
}

async function tray() {
  const page = await offline({ width: 336, height: 296 }, 2);
  await page.addInitScript(summary => {
    window.quickView = {
      listen() { return () => {}; },
      async getSummary() {
        return { ok: true, data: { view: 'd', theme: 'light', skin: 'h28', palette: 'signature',
          motion: 'reduce', font: 'normal', material: 'solid', sample: true, summary } };
      }
    };
  }, summaries.example());
  await page.goto(design('quick.html'));
  await page.waitForSelector('#apps button:nth-child(3)');
  assert.equal(await page.innerText('#label'), '示例用时');
  await page.screenshot({ path: output('quick-view.png'), omitBackground: true });
  await page.close();
}

// Keep the real brand.js keyframes. Advance the replay's two timers and WAAPI animations
// in lockstep so that disk and browser speed cannot stretch the captured sequence.
async function intro() {
  const page = await offline({ width: 1240, height: 760 }, 1, 'no-preference');
  await overview(page, 'd', 'light');
  await page.waitForTimeout(750);
  await page.evaluate(() => {
    const stage = document.querySelector('#ft-stage');
    const timers = [], tracks = new Map();
    function start(time) {
      for (const a of stage.getAnimations({ subtree: true })) {
        if (tracks.has(a)) continue;
        a.pause();
        tracks.set(a, time);
      }
    }
    const native = window.setTimeout;
    window.setTimeout = (run, time) => timers.push({ run, time });
    try { focusBrand.replay(); } finally { window.setTimeout = native; }
    if (!focusBrand.playing || timers.length !== 2) throw Error('Check opening timings');
    start(0);
    window.frameAt = ms => {
      while (timers.length && timers[0].time <= ms) {
        const { run, time } = timers.shift();
        run();
        start(time);
      }
      if (focusBrand.playing) for (const [a, begin] of tracks) a.currentTime = ms - begin;
    };
  });
  const fps = 16, count = 51;
  for (let frame = 0; frame < count; frame++) {
    await page.evaluate(ms => window.frameAt(ms), frame * 1000 / fps);
    await page.screenshot({ path: join(preview, frame + '.png') });
  }
  assert.equal(await page.isVisible('#ft-stage'), false);
  await page.close();
  const ff = (...args) => execFileSync(process.env.FFMPEG || 'ffmpeg',
    ['-nostdin', '-y', '-loglevel', 'error', ...args], { windowsHide: true, encoding: 'utf8' });
  const gif = output('hourink-intro.gif');
  ff('-framerate', String(fps), '-i', join(preview, '%d.png'), '-frames:v', String(count),
    '-vf', 'scale=744:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=bayer', gif);
  const result = ff('-xerror', '-progress', 'pipe:1', '-i', gif, '-f', 'null', '-');
  assert.equal(Number([...result.matchAll(/^frame=(\d+)$/gm)].at(-1)?.[1]), count);
}

const browser = await chromium.launch({
  executablePath: process.env.PREVIEW_BROWSER || undefined,
  args: ['--js-flags=--random-seed=1219'] // Match the randomized sun prints across the overview and GIF.
});
try {
  await screens();
  await tray();
  await intro();
  assert.deepEqual(errors, []);
  for (const file of assets) copyFileSync(join(preview, file), join(root, 'docs/images', file));
  console.log('Updated', assets.join(', '));
} finally {
  await browser.close();
}
