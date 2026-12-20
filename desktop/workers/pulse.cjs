// One short, windowless sync in the bundled Node runtime. No Electron app, GPU,
// renderer, icon warm-up, listening port, browser profile or user-supplied path.
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { appendFileSync, readFileSync, renameSync, writeFileSync, existsSync } = require('node:fs');
const { databaseFile } = require('./storage.cjs');
const start=Date.now();
const id=process.env.TIMETRACE_QA;
const qa=/^[a-f0-9]{32}$/.test(id || '');
const profile=join(process.env.LOCALAPPDATA,qa ? 'TimeTrace-QA-'+id : 'TimeTrace-Prototype041');
const settings=join(profile,'sync.json');
const log=event=>{
  if (!qa) return;
  const at=Date.now();
  appendFileSync(join(profile,'fresh.jsonl'),JSON.stringify({event,pid:process.pid,at,ms:at-start})+'\n');
};

async function run(){
  if (!process.versions.electron || process.env.ELECTRON_RUN_AS_NODE!=='1' ||
      (qa && process.env.TIMETRACE_QA_DATA!=='1')) return;
  const dbFile=databaseFile(profile,true);
  const prefs=JSON.parse(readFileSync(settings,'utf8'));
  const file=join(profile,'tray.json');
  const tray=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
  if (prefs.automatic!==true || prefs.background!==true || tray.paused || tray.sample ||
      ![1,5,15,30].includes(prefs.minutes)) return;
  if (Number.isSafeInteger(prefs.lastStart) && start>=prefs.lastStart &&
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
    const {readActivity,watchers}=await load('aw-importer/source.mjs');
    const read=async (from,to)=>readActivity(from,to,await watchers(AbortSignal.timeout(5000)));
    const service=createDataService(db,{read});
    const lastSync=await service.sync({warmIcons:false});
    await service.drain();
    writeFileSync(settings+'.tmp',JSON.stringify({...prefs,lastStart:start,lastSync}));
    renameSync(settings+'.tmp',settings);
  } finally { db.close(); }
  log('finish');
}

run().catch(()=>{log('error');process.exitCode=1;});
