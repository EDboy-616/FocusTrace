// Local-only WebGL rendering. The shot boundaries are in seconds.
import { chromium } from 'playwright';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cat, letters } from '../signature.mjs';

const [key, mode, times] = process.argv.slice(2);
const fps = 60;
const shots = [0, 4, 12, 20, 28, 36, 42, 44, 48];
const defaults = [1.5, 2.97, 6.1, 8, 10, 15, 17.6, 22.5, 25.6, 30.6, 33.7, 38, 40.7, 42.9, 45.6, 47.9];
const points = times?.split(',').map(Number) ?? defaults;
if (
  !['h', 'v'].includes(key) ||
  !['encode', 'audit', 'proof', 'still'].includes(mode) ||
  points.some((t) => !Number.isFinite(t) || t < 0 || t >= shots.at(-1))
) {
  throw Error('Usage: node render.mjs h|v proof|still|audit|encode [0,4,12,...] (seconds in [0,48))');
}
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
const root = fileURLToPath(new URL('.', import.meta.url));
const output = join(root, 'build', key);
mkdirSync(output, { recursive: true });
const preview = mode === 'proof';
const width = preview ? 896 : 1920;
const height = (width * 9) / 16;
const [w, h] = key === 'v' ? [height, width] : [width, height];

// Only the scripts, Three.js and the generated demo captures are available to this tab.
function serve(route) {
  const url = new URL(route.request().url());
  if (url.origin !== 'http://hourink.invalid') return route.abort();
  const file = url.pathname.slice(1);
  if (file === '')
    return route.fulfill({
      contentType: 'text/html',
      body: '<script type="importmap">{"imports":{"three":"/three.module.js"}}</script>',
    });
  let source;
  if (/^three\.(module|core)\.js$/.test(file)) source = join(root, 'node_modules/three/build', file);
  else if (/^[abcd]\d[xy]?\.png$/.test(file)) source = join(root, 'build/plates', file);
  else if (['engine.js', 'studio.js'].includes(file)) source = join(root, file);
  else return route.abort();
  return route.fulfill({
    contentType: file.endsWith('.js') ? 'application/javascript' : 'image/png',
    body: readFileSync(source),
  });
}

async function encode(start, snap) {
  const end = shots[shots.indexOf(start) + 1];
  const path = join(output, start + '.mp4');
  const temp = join(output, start + '.partial.mp4');
  const encoder = spawn(
    ffmpeg,
    [
      '-nostdin',
      '-y',
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-framerate',
      String(fps),
      '-vcodec',
      'mjpeg',
      '-i',
      'pipe:0',
      '-filter_threads',
      '3',
      '-vf',
      'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-c:v',
      'libx264',
      '-crf',
      '14',
      '-g',
      String(fps),
      '-x264-params',
      'open-gop=0:force-cfr=1',
      '-preset',
      'veryfast',
      '-threads',
      '5',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      temp,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true },
  );
  async function* frames() {
    for (let frame = start * fps; frame < end * fps; frame++) yield await snap(frame / fps);
  }
  const [[code]] = await Promise.all([
    once(encoder, 'close'),
    pipeline(Readable.from(frames()), encoder.stdin),
  ]);
  if (code !== 0) throw Error('FFmpeg failed at ' + start);
  renameSync(temp, path);
  console.log('Rendered', key, start, end);
}

const browser = await chromium.launch({
  executablePath: process.env.PREVIEW_BROWSER || chromium.executablePath(),
  args: [
    ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []),
    '--enable-gpu',
    '--disable-background-timer-throttling',
  ],
});
try {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', (error) => console.error(error.message));
  await page.route('**/*', serve);
  await page.goto('http://hourink.invalid/');
  await page.evaluate(
    async (options) => {
      const { init } = await import('/engine.js');
      await init(options);
    },
    { key, w, h, cat, letters, preview },
  );
  const snap = async (t) => Buffer.from(await page.evaluate((s) => window.shot(s, 0.96), t), 'base64');
  if (mode === 'audit') {
    const report = await page.evaluate(() => window.audit());
    writeFileSync(join(output, 'geometry.json'), JSON.stringify(report, null, 2));
    console.log(report);
  } else if (mode === 'encode') {
    const starts = times ? new Set(points.map((t) => shots.findLast((a) => t >= a))) : shots.slice(0, -1);
    for (const start of starts) await encode(start, snap);
  } else {
    for (const [i, t] of points.entries()) writeFileSync(join(output, 's' + i + '.jpg'), await snap(t));
    if (preview) {
      const cols = key === 'v' ? 6 : 4;
      const size = key === 'v' ? '198:352' : '352:198';
      const filter =
        'scale=' +
        size +
        ':flags=lanczos,tile=' +
        cols +
        'x' +
        Math.ceil(points.length / cols) +
        ':nb_frames=' +
        points.length +
        ':padding=2:color=0x353535';
      execFileSync(
        ffmpeg,
        [
          '-nostdin',
          '-y',
          '-loglevel',
          'error',
          '-i',
          's%d.jpg',
          '-vf',
          filter,
          '-frames:v',
          '1',
          '-q:v',
          '2',
          'sheet.jpg',
        ],
        { cwd: output, windowsHide: true },
      );
    }
  }
} finally {
  await browser.close();
}
