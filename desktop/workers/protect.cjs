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

function safeFile(path) {
  const info = fs.lstatSync(path, { throwIfNoEntry: false });
  if (!info) {
    const error = Error('missing snapshot');
    error.code = 'ENOENT';
    throw error;
  }
  if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) throw Error('unsafe snapshot');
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

async function backupFolder(profile, create = true) {
  const folder = join(profile, 'backups');
  if (create) await fsp.mkdir(folder, { recursive: true });
  const info = await fsp.lstat(folder);
  if (!info.isDirectory() || info.isSymbolicLink()) throw Error('unsafe directory');
  return folder;
}

// 用 SQLite 在线备份生成一致快照，校验后原子发布为 manual/before-restore 目录。
// 清单不含标题、应用名或路径，只记录数量、确认截止、时间与内容指纹。
async function createBackup(db, profile, kind = 'manual') {
  if (!KINDS.includes(kind)) throw Error('invalid backup kind');
  const folder = await backupFolder(profile);
  const target = await fsp.mkdtemp(join(folder, `${kind}-${new Date().toISOString().replace(/[:.]/g, '-')}-`));
  const name = basename(target);
  try {
    const partial = join(target, 'partial.db');
    await db.backup(partial);
    const info = snapshotInfo(partial, { full: true });
    const manifest = {
      version: 1,
      kind,
      createdAt: new Date().toISOString(),
      integrity: 'ok',
      events: info.events,
      sampling: info.sampling,
      confirmedUntil: info.confirmedUntil,
      fingerprint: info.fingerprint,
    };
    await fsp.writeFile(join(target, 'backup.json'), JSON.stringify(manifest), { flag: 'wx' });
    await fsp.rename(partial, join(target, 'events.db'));
    return { name, bytes: info.bytes, events: info.events, sampling: info.sampling, verified: true };
  } catch (error) {
    await fsp.rm(target, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

// 只列出结构完整、命名合规的备份。旧版无清单的备份仍显示，但标记为未记录校验。
function listBackups(profile) {
  const folder = join(profile, 'backups');
  let entries;
  try {
    const info = fs.lstatSync(folder);
    if (!info.isDirectory() || info.isSymbolicLink()) return [];
    entries = fs.readdirSync(folder, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const items = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !isBackupName(entry.name)) continue;
    try {
      const dir = join(folder, entry.name);
      if (fs.lstatSync(dir).isSymbolicLink()) continue;
      const info = safeFile(join(dir, 'events.db'));
      let manifest = null;
      try {
        const raw = fs.readFileSync(join(dir, 'backup.json'), 'utf8');
        if (raw.length <= 4096) manifest = JSON.parse(raw);
      } catch {}
      const valid = manifest && manifest.version === 1 && manifest.integrity === 'ok';
      items.push({
        name: entry.name,
        kind: kindOf(entry.name),
        createdAt:
          valid && typeof manifest.createdAt === 'string' && Number.isFinite(Date.parse(manifest.createdAt))
            ? manifest.createdAt
            : createdAtOf(entry.name),
        bytes: info.size,
        events: valid && Number.isSafeInteger(manifest.events) ? manifest.events : null,
        sampling: valid && Number.isSafeInteger(manifest.sampling) ? manifest.sampling : null,
        verified: valid ? true : null,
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
  const dir = join(profile, 'backups', name);
  const info = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!info || !info.isDirectory() || info.isSymbolicLink()) throw Error('unsafe backup');
  const snapshot = snapshotInfo(join(dir, 'events.db'), { full: true });
  return { name, ...snapshot, verified: true };
}

// 覆盖恢复：先完整校验备份，再留存恢复前自动备份；替换后再次逐行核对。
// 任一步失败都回到恢复前的数据库文件，并清理本次临时文件。
// 成功后数据库连接已关闭，调用方需要重新打开事件库并重建数据服务。
async function restoreBackup({ profile, file, db, name, hooks = {} }) {
  if (!isBackupName(name)) throw Error('invalid backup name');
  const dir = join(profile, 'backups', name);
  const dirInfo = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!dirInfo || !dirInfo.isDirectory() || dirInfo.isSymbolicLink()) throw Error('unsafe backup');
  const source = join(dir, 'events.db');
  const expected = snapshotInfo(source, { full: true });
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
    await fsp.rm(previous, { force: true });
    await fsp.rm(join(dataDir, 'summary.json'), { force: true });
    await fsp.rm(join(dataDir, 'summary.json.tmp'), { force: true });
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
  } finally {
    if (!swapped || rolledBack) await fsp.rm(staging, { force: true }).catch(() => {});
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
  fingerprint,
  createBackup,
  listBackups,
  verifyBackup,
  restoreBackup,
  cleanInterruptedRestore,
};