const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { databaseFile } = require('./storage.cjs');
const [root, profile, helper] = process.argv.slice(2);
const { ok, error, encodeDay } = require(join(root, 'shared/contracts/v1.cjs'));
const port = process.parentPort;

async function start() {
  const load = file => import(pathToFileURL(join(root, 'src', file)).href);
  const { createDataService } = await load('data-service.mjs');
  const { openDb } = await load('aw-importer/sync.mjs');
  const { summarize } = require(join(root, 'shared/contracts/summary.cjs'));
  const { dayBounds, localDate } = await load('aw-importer/calendar.mjs');
  const { createIconLookup, extract } = await load('app-icons/index.mjs');
  const db = openDb(databaseFile(profile));
  const icons = createIconLookup(exes => extract(exes, helper));
  const service = createDataService(db, { icons });
  async function execute(method, input) {
    const { timeZone: tz, ...args } = input;
    const params = { ...args, tz };
    switch (method) {
      case 'records.getSummary': {
        const date = localDate(Date.now(), tz);
        const current = service.day({ date, tz });
        const prior = service.day({ date: localDate(current.startMs - 1, tz), tz });
        return summarize(current, prior, args.estimates);
      }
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
      case 'sync.run': return service.sync({ warmIcons: !args.silent });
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
