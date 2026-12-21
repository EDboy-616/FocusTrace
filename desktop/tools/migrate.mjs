// v0.6 数据迁移工具：先完整校验来源，再用 SQLite 在线备份生成目标库，
// 逐段对照通过后才发布；目标已有任何内容时拒绝覆盖。
// 用法: node desktop/tools/migrate.mjs --source <profile目录> --target <profile目录> [--time-zone Asia/Shanghai]
import { createHash, randomBytes } from 'node:crypto';
import { constants, copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { dayData } from '../../src/aw-importer/day.mjs';
import { dayBounds, localDate } from '../../src/aw-importer/calendar.mjs';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const { fingerprint } = require('../workers/protect.cjs');

// 只迁移用户可见的界面、托盘、同步与暂停偏好。缓存、日志、备份和浏览器数据不随迁。
const PREF_FILES = ['window.json', 'tray.json', 'sync.json', 'paused.json'];

function describe(db) {
  if (db.pragma('integrity_check', { simple: true }) !== 'ok') throw Error('数据库完整性检查未通过');
  db.prepare('SELECT ts_start, ts_end FROM events LIMIT 0').all();
  db.prepare('SELECT key, value FROM sync_state LIMIT 0').all();
  db.prepare('SELECT host, s, e, exe FROM sampling LIMIT 0').all();
  return {
    events: db.prepare('SELECT count(*) FROM events').pluck().get(),
    sampling: db.prepare('SELECT count(*) FROM sampling').pluck().get(),
    confirmedUntil: db.prepare("SELECT value FROM sync_state WHERE key='confirmed_until'").pluck().get() ?? null,
    fingerprint: fingerprint(db),
  };
}

function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

// 逐段对照：两个数据库的逐行指纹完全一致，并且按每个本地日期重算的
// 记录分段、时长口径、估算与重叠统计也逐日完全一致，返回核对的天数。
export function compareDatabases(aFile, bFile, { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone } = {}) {
  const a = new Database(aFile, { readonly: true, fileMustExist: true });
  const b = new Database(bFile, { readonly: true, fileMustExist: true });
  try {
    if (fingerprint(a) !== fingerprint(b)) return { ok: false, reason: 'records', days: 0 };
    const range = a.prepare('SELECT min(ts_start) AS first, max(ts_end) AS last FROM events').get();
    if (!range.first) return { ok: true, days: 0 };
    let date = localDate(Date.parse(range.first), timeZone);
    const lastDate = localDate(Date.parse(range.last), timeZone);
    let days = 0;
    while (date <= lastDate) {
      if (digest(dayData(a, date, timeZone, true)) !== digest(dayData(b, date, timeZone, true)))
        return { ok: false, reason: 'segment', date, days };
      days++;
      date = localDate(dayBounds(date, timeZone).endMs, timeZone);
    }
    return { ok: true, days };
  } finally {
    a.close();
    b.close();
  }
}

export async function migrateProfile({
  source,
  target,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
}) {
  if (typeof source !== 'string' || typeof target !== 'string' || !isAbsolute(source) || !isAbsolute(target))
    throw Error('来源和目标都需要绝对路径');
  const from = resolve(source);
  const to = resolve(target);
  if (from.toLowerCase() === to.toLowerCase()) throw Error('来源与目标不能相同');
  const sourceInfo = lstatSync(from, { throwIfNoEntry: false });
  if (!sourceInfo || !sourceInfo.isDirectory() || sourceInfo.isSymbolicLink()) throw Error('来源目录无效');
  const sourceFile = join(from, 'data', 'events.db');
  const sourceDbInfo = lstatSync(sourceFile, { throwIfNoEntry: false });
  if (!sourceDbInfo || !sourceDbInfo.isFile() || sourceDbInfo.isSymbolicLink() || sourceDbInfo.nlink !== 1)
    throw Error('来源数据库无效');
  const existing = lstatSync(to, { throwIfNoEntry: false });
  if (existing) {
    if (!existing.isDirectory() || existing.isSymbolicLink() || readdirSync(to).length)
      throw Error('目标已有内容，拒绝覆盖');
  }
  const preferences = [];
  for (const name of PREF_FILES) {
    const info = lstatSync(join(from, name), { throwIfNoEntry: false });
    if (!info) continue;
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) throw Error('来源偏好文件无效');
    JSON.parse(readFileSync(join(from, name), 'utf8'));
    preferences.push(name);
  }

  let createdTarget = false;
  if (!existing) {
    mkdirSync(to, { recursive: true });
    createdTarget = true;
  }
  const staging = join(to, `.migration-${randomBytes(6).toString('hex')}`);
  const stagedData = join(staging, 'data');
  const stagedDb = join(stagedData, 'events.db');
  mkdirSync(stagedData, { recursive: true });
  let published = false;
  try {
    // 只读事务固定 WAL 视图，用 SQLite 在线备份生成一致副本，不直接复制运行中的库文件。
    let expected;
    const original = new Database(sourceFile, { readonly: true, fileMustExist: true });
    original.pragma('query_only = ON');
    original.exec('BEGIN');
    try {
      expected = describe(original);
      await original.backup(stagedDb);
    } finally {
      try {
        original.exec('ROLLBACK');
      } catch {}
      original.close();
    }
    const copy = new Database(stagedDb, { fileMustExist: true });
    let actual;
    try {
      actual = describe(copy);
    } finally {
      copy.close();
    }
    if (actual.fingerprint !== expected.fingerprint || actual.events !== expected.events ||
        actual.sampling !== expected.sampling || actual.confirmedUntil !== expected.confirmedUntil)
      throw Error('迁移副本逐条核对失败');
    const compared = compareDatabases(sourceFile, stagedDb, { timeZone });
    if (!compared.ok) throw Error('迁移逐段对照失败');
    for (const name of preferences)
      copyFileSync(join(from, name), join(staging, name), constants.COPYFILE_EXCL);

    if (lstatSync(join(to, 'data'), { throwIfNoEntry: false })) throw Error('目标已有数据，拒绝覆盖');
    renameSync(stagedData, join(to, 'data'));
    published = true;
    for (const name of preferences)
      copyFileSync(join(staging, name), join(to, name), constants.COPYFILE_EXCL);
    const report = {
      version: 1,
      migratedAt: new Date().toISOString(),
      timeZone,
      integrity: 'ok',
      events: actual.events,
      sampling: actual.sampling,
      confirmedUntil: actual.confirmedUntil,
      fingerprint: actual.fingerprint,
      daysCompared: compared.days,
      preferences,
    };
    writeFileSync(join(to, 'migration-report.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
    return report;
  } catch (error) {
    if (published) {
      rmSync(join(to, 'data'), { recursive: true, force: true });
      for (const name of preferences) rmSync(join(to, name), { force: true });
      rmSync(join(to, 'migration-report.json'), { force: true });
    }
    if (createdTarget) rmSync(to, { recursive: true, force: true });
    throw error;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = name => {
    const index = process.argv.indexOf(name);
    return index > 0 ? process.argv[index + 1] : undefined;
  };
  try {
    const report = await migrateProfile({
      source: arg('--source'),
      target: arg('--target'),
      timeZone: arg('--time-zone') || Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    console.log(
      `迁移完成：${report.events} 条记录、${report.sampling} 条采样，逐段对照 ${report.daysCompared} 天一致，` +
        `偏好 ${report.preferences.length} 项。`,
    );
  } catch (error) {
    console.error('迁移未完成：' + error.message);
    process.exitCode = 1;
  }
}