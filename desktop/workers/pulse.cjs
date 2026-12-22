// One short, windowless sync in the bundled Node runtime. No Electron app, GPU,
// renderer, icon warm-up, listening port, browser profile or user-supplied path.
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { appendFileSync, readFileSync, renameSync, writeFileSync, existsSync } = require('node:fs');
const { acquireWriter } = require('./storage.cjs');
let start=Date.now();
const id=process.env.TIMETRACE_QA;
const qa=/^[a-f0-9]{32}$/.test(id || '');
const profile=join(process.env.LOCALAPPDATA,qa ? 'TimeTrace-QA-'+id : 'FocusTrace');
const config=qa ? profile : join(profile,'config');
const settings=join(config,'sync.json');
const log=event=>{
  if (!qa) return;
  const at=Date.now();
  appendFileSync(join(profile,'fresh.jsonl'),JSON.stringify({event,pid:process.pid,at,ms:at-start})+'\n');
};

async function run(){
  if (!process.versions.electron || process.env.ELECTRON_RUN_AS_NODE!=='1' ||
      (qa && process.env.TIMETRACE_QA_DATA!=='1')) return;
  const writer = acquireWriter(profile, true);
  let clean = false;
  try {
    start = Date.now();
    await runLocked(writer.file);
    clean = true;
  } finally { writer.release(clean); }
}

async function runLocked(dbFile) {
  const manual = process.argv[2] === '--manual';
  const prefs=existsSync(settings) ? JSON.parse(readFileSync(settings,'utf8')) :
    {automatic:false,background:false,battery:false,minutes:5};
  const file=join(config,'tray.json');
  const tray=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
  const flag=join(config,'paused.json');
  const paused=existsSync(flag) ? JSON.parse(readFileSync(flag,'utf8')) !== false : tray.paused;
  if (paused || tray.sample) return;
  const { access, guardedRead, initialSince } = require('./access.cjs');
  const token = access(config, profile);
  if (!token) return;
  if (!manual && (prefs.automatic!==true || prefs.background!==true ||
      ![1,5,15,30].includes(prefs.minutes))) return;
  if (!manual && Number.isSafeInteger(prefs.lastStart) && start>=prefs.lastStart &&
      start-prefs.lastStart<prefs.minutes*60000) return;
  log('start');
  if (qa) process.env.AW_BASE=process.env.TIMETRACE_QA_AW || 'http://127.0.0.1:0';
  const load=file=>import(pathToFileURL(join(__dirname,'../src',file)).href);
  // In the application archive the workers and src directories are siblings.
  const { createDataService }=await load('data-service.mjs');
  const { openDb }=await load('aw-importer/sync.mjs');
  const db=openDb(dbFile);
  try {
    // A stalled local API must not block a queued window indefinitely. Cancel
    // only reads, never interrupt the SQLite transaction or terminate the job.
    const source = await load('aw-importer/source.mjs');
    const valid = () => access(config, profile) === token;
    const channels = {};
    const read = guardedRead(source, valid, AbortSignal.timeout(5000), channels,initialSince(config,db));
    const service=createDataService(db,{read});
    const lastSync=await service.sync({warmIcons:false});
    await service.drain();
    if (!valid()) return;
    lastSync.channels = channels;
    lastSync.successAt ??= prefs.lastSync?.successAt;
    const { localDate } = await load('aw-importer/calendar.mjs');
    const { summarize } = require('../shared/contracts/summary.cjs');
    require('./summary-cache.cjs').warmSummary(profile, service, localDate, summarize, tray.appearance?.estimates === true);
    // A read spanning a long sleep or a backward clock change already counts
    // as the wake-up job. Keep the original cadence on ordinary completion.
    const lastStart = require('../main/window-plan.cjs').anchor(start, Date.now(), prefs.minutes);
    writeFileSync(settings+'.tmp',JSON.stringify({...prefs,lastStart,lastSync}));
    renameSync(settings+'.tmp',settings);
  } finally { db.close(); }
  log('finish');
}

run().catch(()=>{log('error');process.exitCode=1;});
