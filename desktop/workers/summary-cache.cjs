const { join } = require('node:path');
const fs = require('node:fs');

const ttl = 5 * 60000;
const path = profile => join(profile, 'data', 'summary.json');

// Only the same aggregate fields that quick.html renders may cross this boundary.
function project(s) {
  const text = value => typeof value === 'string' && value.length <= 512;
  const duration = n => Number.isSafeInteger(n) && n >= 0;
  if (!duration(s.total) || !(s.delta === null || Number.isSafeInteger(s.delta)) ||
      !Array.isArray(s.hourly) || s.hourly.length !== 24 || !s.hourly.every(duration) ||
      !Array.isArray(s.top) || s.top.length > 5 || !s.top.every(a => text(a.key) && text(a.name) && duration(a.ms)) ||
      !Array.isArray(s.periods) || s.periods.length !== 3 || !s.periods.every(a => text(a.name) && duration(a.ms)) ||
      !text(s.date) || typeof s.estimates !== 'boolean' || !Number.isFinite(Date.parse(s.through))) return null;
  return {
    date:s.date, estimates:s.estimates, through:s.through, total:s.total, delta:s.delta, hourly:s.hourly,
    top:s.top.map(({key,name,ms}) => ({key,name,ms})), periods:s.periods.map(({name,ms}) => ({name,ms})),
  };
}

function readSummary(profile, timeZone, estimates, last, now = Date.now()) {
  try {
    if (!last?.at || fs.existsSync(join(profile,'data','writer.dirty'))) return null;
    const file = path(profile);
    const info = fs.lstatSync(file);
    if (!info.isFile() || info.nlink !== 1 || info.size > 32768) return null;
    const entry = JSON.parse(fs.readFileSync(file,'utf8'));
    if (entry.version !== 1 || entry.source !== 'local' || entry.timeZone !== timeZone ||
        !Number.isSafeInteger(entry.created) || entry.created > now || now-entry.created >= ttl) return null;
    const value = project(entry.value);
    if (!value || [...value.top,...value.periods].some(a=>/^(timetrace|focustrace|时迹)$/i.test(a.name)) || value.estimates !== estimates || value.through !== last.at ||
        value.date !== new Intl.DateTimeFormat('sv-SE',{timeZone}).format(now)) return null;
    return {created: entry.created, data:{...value, offline:last.ok === false, pending:!!last.pending}};
  } catch { return null; }
}

function querySummary(service, localDate, summarize, timeZone, estimates, now = Date.now()) {
  const date = localDate(now, timeZone);
  const current = service.day({ date, tz:timeZone });
  const prior = service.day({ date:localDate(current.startMs - 1, timeZone), tz:timeZone });
  return summarize(current, prior, estimates);
}

// Called only while holding the writer lock. A cache failure must never fail a sync.
function warmSummary(profile, service, localDate, summarize, estimates) {
  const file = path(profile);
  try {
    fs.rmSync(file,{force:true});
    if (!service.status().at) return;
    const created = Date.now();
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const value = project(querySummary(service, localDate, summarize, timeZone, estimates, created));
    if (!value) return;
    const entry = {version:1,source:'local',timeZone,created,value};
    fs.rmSync(file+'.tmp',{force:true});
    fs.writeFileSync(file+'.tmp',JSON.stringify(entry),{flag:'wx'});
    fs.renameSync(file+'.tmp',file);
  } catch { /* Recompute from SQLite when the user opens the card. */ }
}

module.exports = { readSummary, querySummary, warmSummary, ttl };
