const { join } = require('node:path');
const { lstatSync, mkdirSync, unlinkSync, writeFileSync } = require('node:fs');

// 只允许宿主给定的隔离目录。后台任务和窗口数据进程采用同一套检查。
function databaseFile(profile, existing=false) {
  const dir = join(profile, 'data');
  const file = join(dir, 'events.db');
  const files = [file, join(dir, 'writer.db')].flatMap(name =>
    [name, name + '-wal', name + '-shm', name + '-journal']);
  for (const path of [profile, dir, ...files, join(dir, 'writer.dirty')]) {
    const info = lstatSync(path, { throwIfNoEntry: false });
    if (existing && path === file && !info?.isFile()) throw Error('missing snapshot');
    if (info && (info.isSymbolicLink() || (info.isFile() && info.nlink !== 1))) throw Error('unsafe storage');
  }
  if (!existing) mkdirSync(dir, { recursive: true });
  return file;
}

// Separate SQLite connection so the OS releases ownership on process death.
// No transaction on the records database is held across network requests.
function acquireWriter(profile, existing = false, timeout = 8000) {
  const Database = require('better-sqlite3');
  const file = databaseFile(profile, existing);
  const dirty = join(profile, 'data', 'writer.dirty');
  const lock = new Database(join(profile, 'data', 'writer.db'), { timeout });
  try {
    lock.exec('BEGIN IMMEDIATE');
    // The previous holder may have finished or crashed while we waited.
    const recovered = !!lstatSync(dirty, {throwIfNoEntry:false});
    if (recovered) {
      // A crash can separate a committed snapshot from its cached summary.
      try { unlinkSync(join(profile,'data','summary.json')); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      databaseFile(profile, true);
      const check = new Database(file, {fileMustExist:true});
      try {
        if (check.pragma('quick_check', {simple:true}) !== 'ok') throw Error('snapshot damaged');
        check.prepare('SELECT ts_start, ts_end FROM events LIMIT 0').all();
        check.prepare('SELECT key, value FROM sync_state LIMIT 0').all();
      } finally { check.close(); }
    } else {
      writeFileSync(dirty, '1', {flag:'wx'});
    }
    return {
      file, recovered,
      release(clean) {
        if (!lock.open) return;
        try { if (clean) unlinkSync(dirty); }
        finally { lock.close(); }
      },
    };
  } catch (error) {
    lock.close();
    throw error;
  }
}

module.exports = { databaseFile, acquireWriter };
