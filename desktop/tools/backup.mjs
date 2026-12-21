import { lstatSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { databaseFile } from '../workers/storage.cjs';
import { createHash } from 'node:crypto';
import Database from 'better-sqlite3';

// 只读事务固定 WAL 视图。所有校验只在内存中进行，不输出标题、应用名、摘要或路径。
function fingerprint(db) {
  if (db.pragma('integrity_check', { simple: true }) !== 'ok') throw Error('数据库完整性检查未通过');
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

export async function seed(source, profile) {
  const data = join(profile, 'data');
  if (lstatSync(data, { throwIfNoEntry: false })) throw Error('已有桌面数据目录，拒绝覆盖');
  for (const path of [dirname(dirname(source)), dirname(source), source, source+'-wal', source+'-shm', source+'-journal']) {
    const info = lstatSync(path, { throwIfNoEntry:false });
    if (info && (info.isSymbolicLink() || (info.isFile() && info.nlink !== 1))) throw Error('不接受链接来源');
  }
  mkdirSync(profile, { recursive: true });
  if (lstatSync(profile).isSymbolicLink()) throw Error('不接受链接目录');
  const staging = mkdtempSync(join(profile, 'snapshot-'));
  const file = join(staging, 'events.db');
  let original, copy, published = false;
  try {
    original = new Database(source, { readonly: true, fileMustExist: true });
    original.pragma('query_only = ON');
    original.exec('BEGIN');
    const expected = fingerprint(original);
    await original.backup(file);
    original.exec('ROLLBACK');
    original.close();
    copy = new Database(file, { fileMustExist: true });
    if (fingerprint(copy) !== expected) throw Error('副本逐条核对失败');
    copy.close();
    // 临时目录与目标同级，校验完成后整体发布。Windows 拒绝覆盖已存在的目录。
    if (lstatSync(data, { throwIfNoEntry: false })) throw Error('桌面数据目录已被占用');
    renameSync(staging, data);
    published = true;
  } finally {
    if (copy?.open) copy.close();
    if (original?.open) original.close();
    if (!published) rmSync(staging, { recursive: true, force: true });
  }
}

// 只处理本次由随机 QA 标识创建的快照，不接受外部传入目录。
export function discardQaSnapshot(id) {
  if (!/^[0-9a-f]{32}$/.test(id)) throw Error('无效 QA 标识');
  const profile = join(process.env.LOCALAPPDATA, 'TimeTrace-QA-' + id);
  const file = databaseFile(profile, true);
  for (const suffix of ['-journal', '-wal', '-shm', '']) rmSync(file + suffix, { force: true });
}
