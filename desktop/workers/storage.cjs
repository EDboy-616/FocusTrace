const { join } = require('node:path');
const { lstatSync, mkdirSync } = require('node:fs');

// 只允许宿主给定的隔离目录。后台任务和窗口数据进程采用同一套检查。
function databaseFile(profile, existing=false) {
  const dir = join(profile, 'data');
  const file = join(dir, 'events.db');
  for (const path of [profile, dir, file, file + '-wal', file + '-shm', file + '-journal']) {
    const info = lstatSync(path, { throwIfNoEntry: false });
    if (info && (info.isSymbolicLink() || (info.isFile() && info.nlink !== 1))) throw Error('unsafe storage');
  }
  if (existing) {
    if (!lstatSync(file).isFile()) throw Error('missing snapshot');
  } else mkdirSync(dir, { recursive: true });
  return file;
}

module.exports={ databaseFile };
