// v0.7 数据迁移核心：先完整校验来源，再用 SQLite 在线备份生成目标库，
// 逐段对照通过后才发布；目标已有任何内容时拒绝覆盖。
// 来源是 v0.5/v0.6 的扁平数据目录；目标使用 v0.7 安装布局（data/ 与 config/ 分开）。
const { createHash } = require('node:crypto');
const {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync,
  renameSync, rmSync, writeFileSync,
} = require('node:fs');
const { dirname, isAbsolute, join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const Database = require('better-sqlite3');
const { copySnapshot, fingerprint } = require('./protect.cjs');

// 只迁移用户偏好。缓存、日志、备份副本和浏览器数据不随迁。
const PREF_FILES = ['window.json', 'tray.json', 'sync.json', 'paused.json', 'backups.json'];

let modules;
async function load() {
  if (!modules) {
    // 仓库里 desktop/workers 的上两级是仓库根；打包后的 app.asar 里上一级就是根。
    const root = existsSync(join(__dirname, '../src/aw-importer/day.mjs'))
      ? join(__dirname, '..') : join(__dirname, '../..');
    const loadModule = file => import(pathToFileURL(join(root, 'src', file)).href);
    modules = Promise.all([loadModule('aw-importer/day.mjs'), loadModule('aw-importer/calendar.mjs')]);
  }
  return modules;
}

function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

// 逐段对照：两个数据库的逐行指纹完全一致，并且按每个本地日期重算的
// 记录分段、时长口径、估算与重叠统计也逐日完全一致，返回核对的天数。
async function compareDatabases(aFile, bFile, { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone } = {}) {
  const modules = await load();
  const a = new Database(aFile, { readonly: true, fileMustExist: true });
  let b;
  try {
    b = new Database(bFile, { readonly: true, fileMustExist: true });
    if (fingerprint(a) !== fingerprint(b)) return { ok: false, reason: 'records', days: 0 };
    return compareDays(a, b, timeZone, modules);
  } finally {
    a.close();
    b?.close();
  }
}

function compareDays(a, b, timeZone, [{ dayData }, { localDate }]) {
  const range = a.prepare('SELECT min(ts_start) AS first, max(ts_end) AS last FROM events').get();
  if (!range.first) return { ok: true, days: 0 };
  let date = localDate(Date.parse(range.first), timeZone);
  const lastDate = localDate(Date.parse(range.last), timeZone);
  let days = 0;
  while (date <= lastDate) {
    const day = dayData(a, date, timeZone, true);
    if (digest(day) !== digest(dayData(b, date, timeZone, true)))
      return { ok: false, reason: 'segment', date, days };
    days++;
    date = localDate(day.endMs, timeZone);
  }
  return { ok: true, days };
}

async function migrateProfile({
  source,
  target,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
}) {
  const modules = await load();
  if (typeof source !== 'string' || typeof target !== 'string' || !isAbsolute(source) || !isAbsolute(target))
    throw Error('来源和目标都需要绝对路径');
  const from = resolve(source);
  const to = resolve(target);
  if (from.toLowerCase() === to.toLowerCase()) throw Error('来源与目标不能相同');
  const sourceFile = join(from, 'data', 'events.db');
  if (!lstatSync(from, { throwIfNoEntry: false })?.isDirectory()) throw Error('来源目录无效');
  const existing = lstatSync(to, { throwIfNoEntry: false });
  if (existing) {
    if (!existing.isDirectory() || existing.isSymbolicLink() || readdirSync(to).length)
      throw Error('目标已有内容，拒绝覆盖');
  }
  // 新安装在目标同级暂存，核对后整体发布。已有空目录保持原权限。
  const parent = existing ? to : dirname(to);
  mkdirSync(parent, { recursive: true });
  const staging = mkdtempSync(join(parent, '.migration-'));
  const published = [];
  try {
    mkdirSync(join(staging, 'data'));
    mkdirSync(join(staging, 'config'));
    const preferences = [];
    const nested = join(from, 'config');
    for (const name of PREF_FILES) {
      // 备份偏好在安装版位于 config，旧版和 QA 档案使用扁平目录。
      const path = name === 'backups.json' && lstatSync(nested, { throwIfNoEntry: false })?.isDirectory()
        && existsSync(join(nested, name)) ? join(nested, name) : join(from, name);
      const info = lstatSync(path, { throwIfNoEntry: false });
      if (!info) continue;
      if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) throw Error('来源偏好文件无效');
      const contents = readFileSync(path, 'utf8');
      JSON.parse(contents);
      writeFileSync(join(staging, 'config', name), contents, { flag: 'wx' });
      preferences.push(name);
    }
    const copy = await copySnapshot(sourceFile, join(staging, 'data', 'events.db'),
      (a, b) => compareDays(a, b, timeZone, modules));
    const report = {
      version: 2, migratedAt: new Date().toISOString(), timeZone, integrity: 'ok', ...copy, preferences,
    };
    writeFileSync(join(staging, 'migration-report.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
    if (!existing) {
      if (lstatSync(to, { throwIfNoEntry: false })) throw Error('目标已有内容，拒绝覆盖');
      renameSync(staging, to);
    } else {
      if (readdirSync(to).length !== 1) throw Error('目标已有内容，拒绝覆盖');
      for (const name of ['config', 'migration-report.json', 'data']) {
        if (lstatSync(join(to, name), { throwIfNoEntry: false })) throw Error('目标已有内容，拒绝覆盖');
        renameSync(join(staging, name), join(to, name));
        published.push(name);
      }
    }
    return report;
  } catch (error) {
    for (const name of published.reverse()) renameSync(join(to, name), join(staging, name));
    throw error;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

module.exports = { migrateProfile, compareDatabases, PREF_FILES };
