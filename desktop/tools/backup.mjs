import { lstatSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { databaseFile } from '../workers/storage.cjs';
import { copySnapshot } from '../workers/protect.cjs';

export async function seed(source, profile) {
  const data = join(profile, 'data');
  if (lstatSync(data, { throwIfNoEntry: false })) throw Error('已有桌面数据目录，拒绝覆盖');
  mkdirSync(profile, { recursive: true });
  if (lstatSync(profile).isSymbolicLink()) throw Error('不接受链接目录');
  const staging = mkdtempSync(join(profile, 'snapshot-'));
  const file = join(staging, 'events.db');
  let published = false;
  try {
    await copySnapshot(source, file);
    // 临时目录与目标同级，校验完成后整体发布。Windows 拒绝覆盖已存在的目录。
    if (lstatSync(data, { throwIfNoEntry: false })) throw Error('桌面数据目录已被占用');
    renameSync(staging, data);
    published = true;
  } finally {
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
