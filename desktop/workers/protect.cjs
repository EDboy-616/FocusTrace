'use strict';
// v0.6 数据保护：一致性备份、备份清单、校验与覆盖恢复。
// 只处理 profile/backups 下符合严格命名的目录，不接受任意路径。
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const { basename, dirname, join } = require('node:path');
const Database = require('better-sqlite3');
const { store } = require('./access.cjs');

const NAME = /^(manual|auto|before-restore)-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z-[A-Za-z0-9]{6}$/;
const KINDS = ['manual', 'auto', 'before-restore'];
const SIDE_CARS = ['-wal', '-shm', '-journal'];

function isBackupName(name) {
  return typeof name === 'string' && NAME.test(name);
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
    // 合并短行，减少跨入原生哈希实现的次数。保持旧清单逐行 JSON 与换行字节不变。
    let block = '';
    for (const row of db.prepare(sql).raw().iterate()) {
      block += JSON.stringify(row) + '\n';
      if (block.length >= 16384) {
        hash.update(block);
        block = '';
      }
    }
    hash.update(block);
  }
  return hash.digest('hex');
}

function summarize(db) {
  if (db.pragma('integrity_check', { simple: true }) !== 'ok')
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
function snapshotInfo(file) {
  const info = safeFile(file);
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    return { bytes: info.size, ...summarize(db) };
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
  if (!fs.lstatSync(profile).isDirectory()) throw Error('unsafe directory');
  const info = fs.lstatSync(folder);
  if (!info.isDirectory() || info.isSymbolicLink()) throw Error('unsafe directory');
  return folder;
}

function manifestOf(dir, kind) {
  const path = join(dir, 'backup.json');
  const info = safeFile(path, true);
  if (!info) return null; // 旧版备份没有清单。
  if (info.size > 4096) throw Error('invalid manifest');
  const m = JSON.parse(fs.readFileSync(path, 'utf8'));
  if (m?.version !== 1 || m.kind !== kind || m.integrity !== 'ok' ||
      !Number.isFinite(Date.parse(m.createdAt)) || !Number.isSafeInteger(m.events) ||
      !Number.isSafeInteger(m.sampling) || !/^[0-9a-f]{64}$/.test(m.fingerprint))
    throw Error('invalid manifest');
  return m;
}

// 用 SQLite 在线备份生成一致快照，校验后原子发布。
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
    // 只读校验 WAL 快照也会创建空日志和共享内存。非空日志不能与主文件分离。
    if (safeFile(partial + '-wal', true)?.size) throw Error('uncheckpointed snapshot');
    for (const suffix of ['-wal', '-shm']) fs.rmSync(partial + suffix, { force: true });
    const manifest = { version: 1, kind, createdAt: new Date().toISOString(), integrity: 'ok', ...info };
    await fsp.writeFile(join(target, 'backup.json'), JSON.stringify(manifest), { flag: 'wx' });
    await fsp.rename(partial, join(target, 'events.db'));
    return { name, bytes, events: info.events, sampling: info.sampling, verified: true };
  } catch (error) {
    await deleteBackup(profile, name).catch(() => {});
    throw error;
  }
}

function backupNames(profile) {
  try {
    return fs.readdirSync(backupFolder(profile), { withFileTypes: true })
      .filter(e => e.isDirectory() && !e.isSymbolicLink() && isBackupName(e.name)).map(e => e.name);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

// 只读清单，不在打开面板时逐库计算指纹。读取失败的目录不参与轮换。
function listBackups(profile, names = backupNames(profile)) {
  const folder = join(profile, 'backups');
  return names.map(name => {
    const [, kind, day, h, m, s, ms] = NAME.exec(name);
    const item = { name, kind, createdAt: `${day}T${h}:${m}:${s}.${ms}Z`, bytes: null };
    try {
      const dir = join(folder, name);
      if (!fs.lstatSync(dir).isDirectory()) throw Error('unsafe backup');
      item.bytes = safeFile(join(dir, 'events.db')).size;
      if (!item.bytes) throw Error('empty snapshot');
      const manifest = manifestOf(dir, kind);
      if (!manifest) return { ...item, events: null, sampling: null, verified: null };
      const { createdAt, events, sampling } = manifest;
      return { ...item, createdAt, events, sampling, verified: true };
    } catch (error) {
      if (error.code && error.code !== 'ENOENT') return { ...item, unavailable: true };
      return { ...item, damaged: true, verified: false };
    }
  }).sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || (a.name < b.name ? 1 : -1),
  );
}

function backupDirectory(profile, name) {
  if (!isBackupName(name)) throw Error('invalid backup name');
  const dir = join(backupFolder(profile), name);
  const info = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!info || !info.isDirectory() || info.isSymbolicLink()) throw Error('unsafe backup');
  return dir;
}

async function deleteBackup(profile, name) {
  await fsp.rm(backupDirectory(profile, name), { recursive: true });
  return { name };
}

// 只在确实超额时读取同类清单。刚创建的副本即使遇到时钟回拨也受保护。
async function trimBackups(profile, kind, keep, newest, names = backupNames(profile)) {
  const candidates = names.filter(name => name.startsWith(kind + '-') && name !== newest);
  const slots = keep - (newest ? 1 : 0);
  if (candidates.length <= slots) return;
  const items = listBackups(profile, candidates);
  if (items.some(item => item.unavailable)) throw Error('backup unavailable');
  const usable = items.filter(item => !item.damaged);
  if (usable.length <= slots) return;
  // 先核对将要依赖的旧副本。清单正常但数据库损坏时，保留原有回退点。
  for (const item of usable.slice(0, slots)) verifyBackup(profile, item.name);
  for (const item of usable.slice(slots).reverse()) {
    const dir = backupDirectory(profile, item.name);
    fs.accessSync(join(dir, 'events.db'), fs.constants.R_OK);
    if (!fs.readdirSync(dir).every(f => /^(events\.db|(?:events|partial)\.db-(wal|shm|journal)|backup\.json)$/.test(f)))
      throw Error('unexpected backup contents');
    await deleteBackup(profile, item.name);
  }
}

function backupSettings(config) {
  let saved;
  const defaults = { enabled: false, keep: 3, lastAutoBackupAt: null };
  try {
    saved = JSON.parse(fs.readFileSync(join(config, 'backups.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return defaults;
    if (!(error instanceof SyntaxError)) throw error;
  }
  const { enabled, keep, lastAutoBackupAt = null } = saved ?? {};
  if (typeof enabled !== 'boolean' || ![1, 2, 3].includes(keep) ||
      lastAutoBackupAt !== null && (!Number.isSafeInteger(lastAutoBackupAt) || lastAutoBackupAt < 0))
    return { ...defaults, invalid: true };
  return { enabled, keep, lastAutoBackupAt };
}

async function rotate(...args) {
  try { await trimBackups(...args); }
  catch { return 'cleanup'; }
}

async function setBackupSettings(profile, config, { enabled, keep }) {
  if (typeof enabled !== 'boolean' || ![1, 2, 3].includes(keep)) throw RangeError();
  const { lastAutoBackupAt } = backupSettings(config);
  const settings = { enabled, keep, lastAutoBackupAt };
  store(config, 'backups.json', settings);
  if (enabled && await rotate(profile, 'auto', keep)) return { ...settings, warning: 'cleanup' };
  return settings;
}

async function autoBackup(db, profile, config, now = Date.now(), names) {
  const settings = backupSettings(config);
  if (!settings.enabled) return;
  if (settings.lastAutoBackupAt != null && now - settings.lastAutoBackupAt < 86400000) {
    if (await rotate(profile, 'auto', settings.keep, null, names)) return { warning: 'cleanup' };
    return;
  }
  const result = await createBackup(db, profile, 'auto');
  store(config, 'backups.json', { ...settings, lastAutoBackupAt: now });
  if (await rotate(profile, 'auto', settings.keep, result.name, names)) result.warning = 'cleanup';
  return result;
}

function verifyBackup(profile, name) {
  const dir = backupDirectory(profile, name);
  const manifest = manifestOf(dir, NAME.exec(name)[1]);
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
  const dataDir = dirname(file);
  const staging = join(dataDir, 'restore-staging.db');
  const previous = join(dataDir, 'restore-previous.db');
  // 不覆盖尚未确认有其他副本的回退库。
  if (safeFile(previous, true)) throw Error('pending recovery');
  const safety = await createBackup(db, profile, 'before-restore');
  let swapped = false;
  try {
    await fsp.rm(staging, { force: true });
    const src = new Database(source, { readonly: true, fileMustExist: true });
    try {
      await src.backup(staging);
    } finally {
      src.close();
    }
    const staged = snapshotInfo(staging);
    if (staged.fingerprint !== expected.fingerprint) throw Error('snapshot mismatch');
    // 回滚点使用刚生成的恢复前快照，而不是直接复制运行中的数据库文件。
    await fsp.copyFile(join(profile, 'backups', safety.name, 'events.db'), previous);
    hooks.beforeSwap?.();
    db.close();
    for (const suffix of SIDE_CARS) await fsp.rm(file + suffix, { force: true });
    await fsp.rename(staging, file);
    swapped = true;
    await hooks.afterSwap?.();
    const check = snapshotInfo(file);
    if (check.fingerprint !== expected.fingerprint) throw Error('restore mismatch');
    await fsp.rm(join(dataDir, 'summary.json'), { force: true });
    await fsp.rm(join(dataDir, 'summary.json.tmp'), { force: true });
    await fsp.rm(previous, { force: true });
    // 换库已成功。此时才可淘汰旧回退点，清理失败也不能触发回滚。
    const warning = await rotate(profile, 'before-restore', 2, safety.name);
    return {
      warning,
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
      } catch {
        // 回滚也失败。保留两份回退库供后续恢复。
        throw error;
      }
    }
    // 已回到恢复前状态，清掉本次预留副本。
    cleanInterruptedRestore(file);
    await deleteBackup(profile, safety.name).catch(() => {});
    throw error;
  }
}

// 启动维护。含有 events.db 或不明文件的目录不视为中断写入。
async function cleanInterruptedBackups(profile, file) {
  const names = backupNames(profile);
  for (const name of names) {
    try {
      const dir = join(profile, 'backups', name);
      if (!fs.lstatSync(dir).isDirectory()) continue;
      if (!safeFile(join(dir, 'partial.db'), true)) continue;
      const files = fs.readdirSync(dir, { withFileTypes: true });
      if (files.every(file => file.isFile() && /^(partial\.db(-wal|-shm|-journal)?|backup\.json)$/.test(file.name)))
        await deleteBackup(profile, name);
    } catch {}
  }
  // 若换库中断，先确认回退库还有一份已发布的副本，再清理临时文件。
  let safety;
  if (file) {
    const previous = join(dirname(file), 'restore-previous.db');
    try {
      if (safeFile(previous, true)) {
        const { fingerprint } = snapshotInfo(previous);
        for (const name of names) {
          if (!name.startsWith('before-restore-')) continue;
          try {
            if (verifyBackup(profile, name).fingerprint === fingerprint) { safety = name; break; }
          } catch { /* 跳过损坏的回退点，继续找有效副本。 */ }
        }
        if (!safety) return { names, warning: 'recovery' };
      }
    } catch { return { names, warning: 'recovery' }; }
    cleanInterruptedRestore(file);
  }
  return { names, warning: await rotate(profile, 'before-restore', 2, safety, names) };
}

// 清理本模块创建的临时恢复文件及校验时 SQLite 产生的附属文件。
function cleanInterruptedRestore(file) {
  for (const name of ['restore-staging.db', 'restore-previous.db']) {
    for (const suffix of ['', ...SIDE_CARS]) {
      try { fs.rmSync(join(dirname(file), name + suffix), { force: true }); } catch {}
    }
  }
}

module.exports = {
  isBackupName,
  snapshotInfo,
  copySnapshot,
  fingerprint,
  createBackup,
  autoBackup,
  backupSettings,
  setBackupSettings,
  deleteBackup,
  cleanInterruptedBackups,
  listBackups,
  verifyBackup,
  restoreBackup,
};
