const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { acquireWriter } = require('./storage.cjs');
const [root, profile, helper] = process.argv.slice(2);
const { ok, error, encodeDay } = require(join(root, 'shared/contracts/v1.cjs'));
const port = process.parentPort;

async function start() {
  const load = file => import(pathToFileURL(join(root, 'src', file)).href);
  const { createDataService } = await load('data-service.mjs');
  const { openDb } = await load('aw-importer/sync.mjs');
  const { summarize } = require(join(root, 'shared/contracts/summary.cjs'));
  const { querySummary, warmSummary } = require('./summary-cache.cjs');
  const { dayBounds, localDate } = await load('aw-importer/calendar.mjs');
  const { createIconLookup, extract } = await load('app-icons/index.mjs');
  const writer = acquireWriter(profile);
  const db = openDb(writer.file);
  const icons = createIconLookup(exes => extract(exes, helper));
  const service = createDataService(db, { icons });
  let backingUp = false;
  async function backup() {
    if (backingUp) throw Error('busy');
    backingUp = true;
    try {
      const fs = require('node:fs/promises');
      const folder = join(profile, 'backups');
      await fs.mkdir(folder, {recursive:true});
      const info = await fs.lstat(folder);
      if (!info.isDirectory() || info.isSymbolicLink()) throw Error('unsafe directory');
      const prefix = 'manual-' + new Date().toISOString().replace(/[:.]/g,'-') + '-';
      const target = await fs.mkdtemp(join(folder, prefix));
      const file = join(target, 'partial.db');
      await db.backup(file);
      const Database = require('better-sqlite3');
      const copy = new Database(file, {readonly:true});
      try {
        if (copy.pragma('quick_check', {simple:true}) !== 'ok') throw Error('invalid snapshot');
        copy.prepare('SELECT ts_start, ts_end FROM events LIMIT 0').all();
        copy.prepare('SELECT key, value FROM sync_state LIMIT 0').all();
      } finally { copy.close(); }
      await fs.rename(file, join(target, 'events.db'));
      return {verified:true};
    } finally { backingUp = false; }
  }
  async function execute(method, input) {
    const { timeZone: tz, ...args } = input;
    const params = { ...args, tz };
    switch (method) {
      case 'storage.backup': return backup();
      case 'storage.inspect': {
        const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='app_icons'").get();
        return {icons:exists ? db.prepare('SELECT count(*) FROM app_icons WHERE png IS NOT NULL').pluck().get() : 0};
      }
      case 'records.getSummary': return querySummary(service, localDate, summarize, tz, args.estimates);
      case 'records.getDay':
      case 'records.getDetails':
        return encodeDay(service.day(params, method === 'records.getDetails'));
      case 'records.getRange': {
        const range = service.range(params);
        return { ...range, days: range.days.map(encodeDay) };
      }
      case 'records.searchTitles': {
        const result = service.titles(params);
        return { ...result, days: result.days.map(day =>
          encodeDay({ ...day, startMs: dayBounds(day.date, tz).startMs })) };
      }
      case 'apps.getIcons': return service.apps(params);
      case 'sync.run': {
        const result = await service.sync({ warmIcons: !args.silent });
        if (typeof args.summaryEstimates === 'boolean') warmSummary(profile, service, localDate, summarize, args.summaryEstimates);
        return result;
      }
      case 'sync.getStatus': return service.status();
      default: throw RangeError();
    }
  }
  const jobs = new Set();
  port.on('message', async ({ data: { id, method, input } }) => {
    if (method === 'close') {
      await Promise.allSettled(jobs);
      await service.drain();
      db.close();
      writer.release(true);
      process.exit(0);
    }
    const job = execute(method, input);
    jobs.add(job);
    try {
      port.postMessage({ id, result: ok(await job) });
    } catch (ex) {
      port.postMessage({ id, result: error(ex instanceof RangeError ? 'INVALID_ARGUMENT' : 'DATA_UNAVAILABLE') });
    } finally {
      jobs.delete(job);
    }
  });
}
start().catch(() => process.exit(1));
