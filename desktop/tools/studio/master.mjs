// Assemble the eight shots without re-encoding video. All paths belong to this project.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const studio = fileURLToPath(new URL('.', import.meta.url));
const build = join(studio, 'build');
const output = join(build, 'output');
const parts = [0, 4, 12, 20, 28, 36, 42, 44];
const cuts = [
  ['h', '16x9'],
  ['v', '9x16'],
];
const sums = [];

function ffmpeg(...args) {
  execFileSync(process.env.FFMPEG || 'ffmpeg', ['-nostdin', '-v', 'error', '-y', ...args], {
    stdio: 'inherit',
    windowsHide: true,
  });
}

// Check both orientations before replacing any previous exports.
const files = ['score.wav', ...cuts.flatMap(([key]) => parts.map((t) => `${key}/${t}.mp4`))];
for (const name of files) {
  const entry = statSync(join(build, name), { throwIfNoEntry: false });
  if (!entry?.isFile() || entry.size < 4096) throw Error(`Missing or incomplete build/${name}`);
}
mkdirSync(output, { recursive: true });
for (const [key, ratio] of cuts) {
  const playlist = join(build, `${key}-list.txt`);
  const stem = `HourInk-Studio-${ratio}-60fps`;
  const video = join(output, stem + '.mp4');
  writeFileSync(playlist, parts.map((t) => `file '${key}/${t}.mp4'\n`).join(''));
  ffmpeg(
    '-f',
    'concat',
    '-i',
    playlist,
    '-i',
    join(build, 'score.wav'),
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-ar',
    '48000',
    '-b:a',
    '256k',
    '-movflags',
    '+faststart',
    '-metadata',
    'title=HourInk · 看见时间的去向',
    '-metadata',
    'artist=EDboy-616',
    '-metadata:s:v:0',
    `handler_name=HourInk ${ratio} 60p`,
    '-metadata:s:a:0',
    'handler_name=HourInk Original Score',
    video,
  );
  ffmpeg('-ss', '2.84', '-i', video, '-an', '-frames:v', '1', join(output, stem + '.png'));
  const sum = createHash('sha256').update(readFileSync(video)).digest('hex');
  sums.push(`${sum}  ${stem}.mp4`);
  console.log(`${video} (${statSync(video).size} bytes)`);
}
copyFileSync(join(studio, 'player/index.html'), join(output, 'index.html'));
copyFileSync(join(studio, '../../../docs/brand/HourInk-E08/lockup-light.svg'), join(output, 'logo.svg'));
writeFileSync(join(output, 'SHA256SUMS.txt'), sums.join('\n') + '\n');
