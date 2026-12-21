'use strict';
// v0.6 数据保护：一致性备份、备份清单、校验与覆盖恢复。
// 只处理 profile/backups 下符合严格命名的目录，不接受任意路径。
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const { basename, dirname, join } = require('node:path');
const Database = require('better-sqlite3');

const NAME = /^(manual|before-restore)-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z-[A-Za-z0-9]{6}$/;
const KINDS = ['manual', 'before-restore'];
const SIDE_CARS = ['-wal', '-shm', '-journal'];

function isBackupName(name) {
  return typeof name === 'string' && NAME.test(name);
}

function kindOf(name) {
  return name.startsWith('before-restore-') ? 'before-restore' : 'manual';
}

function createdAtOf(name) {
  const match = NAME.exec(name);
  return match ? `${match[2]}T${match[3]}:${match[4]}:${match[5]}.${match[6]}Z` : null;
}

function safeFile(path, optional = false) {
  const info = fs.lstatSync(path, { throwIfNoEntry: !optional });
  if (info && (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1)) throw Error('unsafe snapshot');
  return info;
}

// 与桌面一致性备份相同的口径：完整性与逐行内容，不含标题等的输出。
function fingerprint(db) {
  const hash = createHash('sha256');
  for (const sql of [
    'SELECT * FROM events ORDER BY id',
    'SELECT * FROM sync_state ORDER BY key',
    'SELECT * FROM sampling ORDER BY host,s,exe',
  ]) {
    hash.update(sql);
    for (const row of db.prepare(sql).raw().iterate()) hash.update(JSON.stringify(row) + '\n');
  }
  return hash.digest('hex');
}

function summarize(db, full = true) {
  if (db.pragma(full ? 'integrity_check' : 'quick_check', { simple: true }) !== 'ok')
    throw Error('invalid snapshot');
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

// 只读打开一个静态快照文件，返回统计与指纹。备份与恢复都以实际文件内容为准。
function snapshotInfo(file, { full = true } = {}) {
  const info = safeFile(file);
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    return { bytes: info.size, ...summarize(db, full) };
  } finally {
    db.close();
  }
}

// 迁移和隔离快照共用同一只读事务，固定源库的 WAL 视图并校验在线备份。
async function copySnapshot(source, file, compareDays) {
  for (const path of [dirname(dirname(source)), dirname(source)]) {
    if (!fs.lstatSync(path).isDirectory()) throw Error('不接受链接来源');
  }
  safeFile(source);
  for (const suffix of SIDE_CARS) safeFile(source + suffix, true);
  const original = new Database(source, { readonly: true, fileMustExist: true });
  let copy;
  try {
    original.exec('BEGIN');
    const version = original.pragma('data_version', { simple: true });
    const expected = summarize(original);
    await original.backup(file);
    copy = new Database(file, { fileMustExist: true });
    const actual = summarize(copy);
    if (Object.keys(expected).some(key => expected[key] !== actual[key])) throw Error('副本逐条核对失败');
    const compared = compareDays?.(original, copy);
    original.exec('ROLLBACK');
    if (compared) {
      if (!compared.ok) throw Error('迁移逐段对照失败');
      if (version !== original.pragma('data_version', { simple: true }) && fingerprint(original) !== expected.fingerprint)
        throw Error('迁移期间来源记录已更新，请重试');
    }
    return { ...actual, daysCompared: compared?.days };
  } finally {
    copy?.close();
    original.close();
  }
}

function backupFolder(profile) {
  const folder = join(profile, 'backups');
  const info = fs.lstatSync(folder);
  if (!info.isDirectory() || info.isSymbolicLink()) throw Error('unsafe directory');
  return folder;
}

function manifestOf(dir, name) {
  const path = join(dir, 'backup.json');
  const info = safeFile(path, true);
  if (!info) return null; // 旧版备份没有清单。
  if (info.size > 4096) throw Error('invalid manifest');
  const m = JSON.parse(fs.readFileSync(path, 'utf8'));
  if (m?.version !== 1 || m.kind !== kindOf(name) || m.integrity !== 'ok' ||
      !Number.isFinite(Date.parse(m.createdAt)) || !Number.isSafeInteger(m.events) ||
      !Number.isSafeInteger(m.sampling) || !/^[0-9a-f]{64}$/.test(m.fingerprint))
    throw Error('invalid manifest');
  return m;
}

// 用 SQLite 在线备份生成一致快照，校验后原子发布为 manual/before-restore 目录。
// 清单不含标题、应用名或路径，只记录数量、确认截止、时间与内容指纹。
async function createBackup(db, profile, kind = 'manual') {
  if (!KINDS.includes(kind)) throw Error('invalid backup kind');
  await fsp.mkdir(join(profile, 'backups'), { recursive: true });
  const folder = backupFolder(profile);
  const target = await fsp.mkdtemp(join(folder, `${kind}-${new Date().toISOString().replace(/[:.]/g, '-')}-`));
  const name = basename(target);
  try {
    const partial = join(target, 'partial.db');
    await db.backup(partial);
    const { bytes, ...info } = snapshotInfo(partial);
    const manifest = { version: 1, kind, createdAt: new Date().toISOString(), integrity: 'ok', ...info };
    await fsp.writeFile(join(target, 'backup.json'), JSON.stringify(manifest), { flag: 'wx' });
    await fsp.rename(partial, join(target, 'events.db'));
    return { name, bytes, events: info.events, sampling: info.sampling, verified: true };
  } catch (error) {
    await fsp.rm(target, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

// 只列出结构完整、命名合规的备份。旧版无清单的备份仍显示，但标记为未记录校验。
function listBackups(profile) {
  let folder, entries;
  try {
    folder = backupFolder(profile);
    entries = fs.readdirSync(folder, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT' || error.message === 'unsafe directory') return [];
    throw error;
  }
  const items = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !isBackupName(entry.name)) continue;
    try {
      const dir = join(folder, entry.name);
      if (fs.lstatSync(dir).isSymbolicLink()) continue;
      const info = safeFile(join(dir, 'events.db'));
      const manifest = manifestOf(dir, entry.name);
      items.push({
        name: entry.name,
        kind: kindOf(entry.name),
        createdAt: manifest?.createdAt ?? createdAtOf(entry.name),
        bytes: info.size,
        events: manifest?.events ?? null,
        sampling: manifest?.sampling ?? null,
        verified: manifest ? true : null,
      });
    } catch {
      // 不完整、含链接或无法读取的目录不进入可用列表。
    }
  }
  return items.sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || (a.name < b.name ? 1 : -1),
  );
}

function verifyBackup(profile, name) {
  if (!isBackupName(name)) throw Error('invalid backup name');
  const dir = join(backupFolder(profile), name);
  const info = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!info || !info.isDirectory() || info.isSymbolicLink()) throw Error('unsafe backup');
  const manifest = manifestOf(dir, name);
  const snapshot = snapshotInfo(join(dir, 'events.db'));
  if (manifest && ['fingerprint', 'events', 'sampling', 'confirmedUntil'].some(k => manifest[k] !== snapshot[k]))
    throw Error('snapshot mismatch');
  return { name, ...snapshot, verified: true };
}

// 覆盖恢复：先完整校验备份，再留存恢复前自动备份；替换后再次逐行核对。
// 任一步失败都回到恢复前的数据库文件，并清理本次临时文件。
// 成功后数据库连接已关闭，调用方需要重新打开事件库并重建数据服务。
async function restoreBackup({ profile, file, db, name, hooks = {} }) {
  const expected = verifyBackup(profile, name);
  const source = join(profile, 'backups', name, 'events.db');
  const safety = await createBackup(db, profile, 'before-restore');
  const dataDir = dirname(file);
  const staging = join(dataDir, 'restore-staging.db');
  const previous = join(dataDir, 'restore-previous.db');
  let swapped = false;
  let rolledBack = false;
  try {
    await fsp.rm(staging, { force: true });
    await fsp.rm(previous, { force: true });
    const src = new Database(source, { readonly: true, fileMustExist: true });
    try {
      await src.backup(staging);
    } finally {
      src.close();
    }
    const staged = snapshotInfo(staging, { full: true });
    if (staged.fingerprint !== expected.fingerprint) throw Error('snapshot mismatch');
    // 回滚点使用刚生成的恢复前快照，而不是直接复制运行中的数据库文件。
    await fsp.copyFile(join(profile, 'backups', safety.name, 'events.db'), previous);
    hooks.beforeSwap?.();
    db.close();
    for (const suffix of SIDE_CARS) await fsp.rm(file + suffix, { force: true });
    await fsp.rename(staging, file);
    swapped = true;
    await hooks.afterSwap?.();
    const check = snapshotInfo(file, { full: true });
    if (check.fingerprint !== expected.fingerprint) throw Error('restore mismatch');
    await fsp.rm(join(dataDir, 'summary.json'), { force: true });
    await fsp.rm(join(dataDir, 'summary.json.tmp'), { force: true });
    await fsp.rm(previous, { force: true });
    return {
      name,
      safetyBackup: safety.name,
      events: check.events,
      sampling: check.sampling,
      confirmedUntil: check.confirmedUntil,
      bytes: check.bytes,
      verified: true,
    };
  } catch (error) {
    if (swapped) {
      try {
        for (const suffix of SIDE_CARS) await fsp.rm(file + suffix, { force: true });
        await fsp.rename(previous, file);
        rolledBack = true;
      } catch {
        rolledBack = false;
      }
    }
    if (!swapped || rolledBack) {
      // 已回到恢复前状态：清掉自动预留的恢复前备份与临时文件。
      await fsp.rm(staging, { force: true }).catch(() => {});
      await fsp.rm(previous, { force: true }).catch(() => {});
      await fsp.rm(join(profile, 'backups', safety.name), { recursive: true, force: true }).catch(() => {});
    }
    throw error;
  }
}

// 数据进程启动时清理上次中断留下的临时恢复文件。仅限本模块的固定名称。
function cleanInterruptedRestore(file) {
  for (const path of [join(dirname(file), 'restore-staging.db'), join(dirname(file), 'restore-previous.db')]) {
    try {
      fs.rmSync(path, { force: true });
    } catch {}
  }
}

module.exports = {
  isBackupName,
  snapshotInfo,
  copySnapshot,
  fingerprint,
  createBackup,
  listBackups,
  verifyBackup,
  restoreBackup,
  cleanInterruptedRestore,
};
