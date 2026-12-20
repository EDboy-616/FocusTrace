// 读取 bench.ps1 的原始计数。每个 PID 单独取增量，进程销毁不产生负 CPU。
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const read = name => readFileSync(join(process.argv[2], name), 'utf8').trim().split(/\r?\n/);
const meta = JSON.parse(read('run.json').join(''));
if (meta.exit !== 0 || meta.remaining !== 0) throw Error('本轮未正常退出，不能作为完整样本');
const stages = read('stages.jsonl').map(line => JSON.parse(line));
const frames = new Map();
const sizes = n => +(n / 1048576).toFixed(2);
for (const line of read('counters.csv').slice(1)) {
  const [at, pid, name, ws, commit, cpu, writes] = line.replaceAll('"', '').split(',');
  if (!frames.has(+at)) frames.set(+at, { at: +at, ws: 0, aw: 0, commit: 0, processes: [] });
  const sample = frames.get(+at);
  if (name.startsWith('aw-')) sample.aw += +ws;
  else {
    sample.ws += +ws;
    sample.commit += +commit;
    sample.processes.push({ pid, cpu: +cpu, writes: +writes });
  }
}
const all = [...frames.values()].filter(s => s.ws);
const times = Object.fromEntries(stages.map(s => [s.stage, s.at]));
const mean = (samples, key) => samples.reduce((n, s) => n + s[key], 0) / samples.length;
const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
const rows = [];
function row(label, from, until, tail = 5000) {
  const group = all.filter(s => s.at >= from && s.at < until);
  const steady = group.filter(s => s.at >= until - tail);
  if (steady.length < 2 || steady.at(-1).at - steady[0].at < 2000) {
    console.warn(label + ' 稳态采样不足，仅报告本段已采峰值');
    rows.push({ label, samples: group.length, peak: group.length ? sizes(Math.max(...group.map(s => s.ws))) : null });
    return;
  }
  const last = new Map();
  let cpu = 0, io = 0;
  for (const { processes } of steady) for (const p of processes) {
    const old = last.get(p.pid);
    if (old) {
      cpu += p.cpu - old.cpu;
      io += p.writes - old.writes;
    }
    last.set(p.pid, p);
  }
  const duration = steady.at(-1).at - steady[0].at;
  rows.push({
    label, count: median(steady.map(s => s.processes.length)), samples: group.length,
    ws: sizes(mean(steady, 'ws')), peak: sizes(Math.max(...group.map(s => s.ws))),
    commit: sizes(mean(steady, 'commit')), aw: sizes(mean(steady, 'aw')),
    total: sizes(mean(steady, 'ws') + mean(steady, 'aw')),
    cpu: +(cpu / 100 / duration / meta.cores).toFixed(3), writeKiB: +(io / 1024).toFixed(1), duration,
  });
}
console.log(meta, new Date(meta.start), new Date(all.at(-1).at), 'median interval ms',
  median(all.slice(1).map((s, i) => s.at - all[i].at)));
for (let i = 1; i < all.length; i++) {
  const gap = all[i].at - all[i - 1].at;
  if (gap > 1000) console.warn('采样间断', gap, 'ms', new Date(all[i - 1].at));
}
if (times.cold) console.log('cold ms', times.cold - meta.start);
else {
  const marks = ['idle', 'blank', 'a', 'b', 'c', 'd', 'hidden', 'restore', 'destroyed', 'cycles', 'last', 'released', 'exit'];
  for (const [i, key] of marks.slice(0, -1).entries()) {
    if (key === 'restore') continue;
    row(key, times[key], times[marks[i + 1]], key === 'destroyed' ? 5000 : key === 'cycles' ? Infinity : 4500);
  }
  const ms = stages.filter(s => s.stage.startsWith('open-')).map(s => s.ms);
  console.log('restore, first rebuild, median, max, cycles', times.restored - times.restore,
    ms[0], median(ms), Math.max(...ms), ms.length);
  console.table(rows);
}
