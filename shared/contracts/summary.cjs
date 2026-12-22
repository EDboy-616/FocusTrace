const compare = require('../../design/comparison.js');
const { appBase, names } = require('../../design/app-names.js');

function summarize(day, prior, estimates = false) {
  const clock = compare.clock(day);
  const end = compare.confirmedEnd(day);
  const match = compare.match(day, prior, [[0,clock.dayMinutes]], [0,1440]);
  const ms = t => Math.round(t * 60000);
  const apps = new Map();
  const hourly = Array(24).fill(0);
  const periods = [new Map(),new Map(),new Map()];
  // 按真实时间排好墙钟小时。只遍历与当前片段相交的格子，回拨时同一小时可有多段。
  const hours = hourly.flatMap((_, h) => clock.period([h*60, h*60+60])
    .map(([s,e]) => ({ h, start:ms(s), end:ms(e) }))).sort((a,b) => a.start-b.start);
  let total = 0, yesterday = 0, first = 0;
  function rows(source) {
    const map = ([s,e,exe]) => ({ s, e, exe });
    const list = compare.timeline(source.events.map(map));
    return estimates ? list.concat((source.sampling?.estimates || []).map(map)).sort((a,b) => a.s-b.s) : list;
  }
  for (const {s,e,exe} of rows(day)) {
    const start = ms(s), until = ms(Math.min(e, end ?? clock.dayMinutes));
    const n = until - start;
    if (n <= 0) continue;
    const base = appBase(exe), key = base.toLowerCase();
    if (!apps.has(key)) apps.set(key, { key, name: names[key] || base, ms: 0 });
    const app = apps.get(key);
    app.ms += n;
    total += n;
    while (first < hours.length && hours[first].end <= start) first++;
    for (let i = first; i < hours.length && hours[i].start < until; i++) {
      const { h, start:a, end:b } = hours[i];
      const overlap = Math.min(until,b) - Math.max(start,a);
      hourly[h] += overlap;
      const part = periods[h < 12 ? 0 : h < 18 ? 1 : 2];
      part.set(app,(part.get(app) || 0) + overlap);
    }
  }
  for (const {s,e} of rows(prior)) {
    for (const [a,b] of match.ranges)
      yesterday += Math.max(0,ms(Math.min(e,b))-ms(Math.max(s,a)));
  }
  return {
    date: day.date, total, hourly, estimates,
    delta: match.ranges.length && (prior.events.length || prior.sampling?.estimates?.length) ? total-yesterday : null,
    top: [...apps.values()].sort((a,b) => b.ms-a.ms).slice(0,5),
    periods: periods.map(part => {
      const entries = [...part].sort((a,b)=>b[1]-a[1]);
      return { name: entries[0]?.[0].name || '', ms: entries.reduce((sum,[,n])=>sum+n,0) };
    }),
    through: day.sync?.at || null, offline: day.sync?.ok === false, pending: !!day.sync?.pending,
  };
}

module.exports = { summarize, example() {
  const {demo,demoPrior}=require('../../design/sample.js');
  return summarize(demo,demoPrior);
} };
