const { join } = require('node:path');
const { lstatSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const { acquireWriter } = require('./storage.cjs');
const { createBackup, listBackups, verifyBackup, restoreBackup,
  autoBackup, backupSettings, setBackupSettings, deleteBackup, cleanInterruptedBackups } = require('./protect.cjs');
const {access,guardedRead,initialSince} = require('./access.cjs');
const [root, profile, helper, config] = process.argv.slice(2);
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
  let db = openDb(writer.file);
  const icons = createIconLookup(exes => extract(exes, helper));
  const source = await load('aw-importer/source.mjs');
  let active;
  const read = (...args) => active.read(...args);
  let service = createDataService(db, { icons, read });
  let writingBackups = false;
  let exclusive = false;
  let autoWarning, restoreWarning;
  const busy = () => Object.assign(Error('busy'), { code: 'BUSY' });

  function reopen() {
    db = null;
    const info = lstatSync(writer.file, { throwIfNoEntry: false });
    if (!info || !info.isFile()) return;
    db = openDb(writer.file);
    service = createDataService(db, { icons, read });
  }

  async function writeBackups(action) {
    if (writingBackups || exclusive) throw busy();
    writingBackups = true;
    try {
      return await action();
    } finally {
      writingBackups = false;
    }
  }

  async function restore(name) {
    if (writingBackups || exclusive || jobs.size) throw busy();
    exclusive = true;
    try {
      await service.drain();
      const result = await restoreBackup({ profile, file: writer.file, db, name });
      restoreWarning = result.warning;
      reopen();
      return result;
    } catch (failure) {
      if (failure.message === 'pending recovery') restoreWarning = 'recovery';
      try {
        if (!db || !db.open) reopen();
      } catch {
        // 重新打开失败时保留原始错误，后续请求按数据不可用处理。
      }
      throw failure;
    } finally {
      exclusive = false;
    }
  }

  async function execute(method, input) {
    if (exclusive || !db) throw busy();
    const { timeZone: tz, ...args } = input;
    const params = { ...args, tz };
    switch (method) {
      case 'storage.backup': return writeBackups(() => createBackup(db, profile));
      case 'storage.deleteBackup': return writeBackups(() => deleteBackup(profile, args.name));
      case 'storage.setBackupSettings': return writeBackups(async () => {
        const settings = await setBackupSettings(profile, config, args);
        if (!settings.enabled || autoWarning === 'cleanup' || settings.warning) autoWarning = settings.warning;
        return settings;
      });
      case 'storage.verifyBackup':
        if (writingBackups) throw busy();
        return verifyBackup(profile, args.name);
      case 'storage.restore': return restore(args.name);
      case 'storage.backups': case 'storage.inspect': {
        await startup;
        if (writingBackups || exclusive) throw busy();
        const result = { warning: restoreWarning || autoWarning };
        try { result.items = listBackups(profile); }
        catch { result.warning = 'list'; }
        try { result.settings = backupSettings(config); }
        catch { result.warning = 'config'; }
        if (method === 'storage.backups') return result;
        const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='app_icons'").get();
        result.icons = exists ? db.prepare('SELECT count(*) FROM app_icons WHERE png IS NOT NULL').pluck().get() : 0;
        return result;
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
        const valid = () => !!args.token && args.token === access(config, profile);
        if (!valid() || active) throw busy();
        const controller = new AbortController();
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]);
        const channels = {};
        active = { controller, read: guardedRead(source, valid, signal, channels,initialSince(config,db)) };
        let result;
        try { result = await service.sync({ warmIcons: !args.silent }); }
        finally { active = null; }
        if (!valid()) throw busy();
        if (typeof args.summaryEstimates === 'boolean') warmSummary(profile, service, localDate, summarize, args.summaryEstimates);
        return {...result,channels};
      }
      case 'sync.getStatus': return service.status();
      default: throw RangeError();
    }
  }
  const jobs = new Set();
  // 启动只检查一次。备份失败不影响读库，退出时仍等待在途写入。
  const startup = writeBackups(async () => {
    const { names, warning } = await cleanInterruptedBackups(profile, writer.file);
    restoreWarning = warning;
    autoWarning = (await autoBackup(db, profile, config, Date.now(), names))?.warning;
  }).catch(error => {
    autoWarning = ['ENOSPC', 'SQLITE_FULL'].includes(error.code) ? 'space' :
      ['EACCES', 'EPERM', 'SQLITE_READONLY'].includes(error.code) ? 'permission' : 'failed';
  });
  jobs.add(startup);
  startup.finally(() => jobs.delete(startup));
  port.on('message', async ({ data: { id, method, input } }) => {
    if (method === 'cancel') return active?.controller.abort();
    if (method === 'close') {
      await Promise.allSettled(jobs);
      try {
        await service?.drain();
      } catch {}
      try {
        if (db?.open) db.close();
      } catch {}
      writer.release(true);
      process.exit(0);
    }
    const job = execute(method, input);
    jobs.add(job);
    try {
      port.postMessage({ id, result: ok(await job) });
    } catch (ex) {
      const code = ex instanceof RangeError ? 'INVALID_ARGUMENT' : ex?.code === 'BUSY' ? 'UNAVAILABLE' : 'DATA_UNAVAILABLE';
      port.postMessage({ id, result: error(code) });
    } finally {
      jobs.delete(job);
    }
  });
}
start().catch(() => process.exit(1));
