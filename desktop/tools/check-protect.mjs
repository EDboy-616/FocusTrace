// v0.6 数据保护演练：只用临时目录与合成记录，验证备份清单、校验、覆盖恢复、
// 回退与迁移逐段对照。不会触碰真实 profile、ActivityWatch 或本机用户数据。
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { openDb } from '../../src/aw-importer/sync.mjs';
import { hostName } from '../../src/aw-importer/source.mjs';
import { createDataService } from '../../src/data-service.mjs';
import { migrateProfile, compareDatabases } from './migrate.mjs';

const require = createRequire(import.meta.url);
const protect = require('../workers/protect.cjs');
const root = mkdtempSync(join(tmpdir(), 'tt-protect-'));
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const opened = [];
const open = file => {
  const handle = openDb(file);
  opened.push(handle);
  return handle;
};
const fingerprintOf = file => protect.snapshotInfo(file).fingerprint;

function addEvent(password, at, app = 'notepad.exe', title = 'Synthetic') {
  password
    .prepare("INSERT INTO events(ts_start,ts_end,exe,app_name,window_title,sync_source,host) VALUES(?,?,?,?,?,'aw',?)")
    .run(new Date(at).toISOString(), new Date(at + 60000).toISOString(), app, app, title, hostName);
}

async function makeProfile(dir) {
  mkdirSync(join(dir, 'data'), { recursive: true });
  const file = join(dir, 'data', 'events.db');
  const db = open(file);
  const now = Date.now();
  const anchor = new Date();
  anchor.setHours(10, 0, 0, 0);
  anchor.setDate(anchor.getDate() - 1);
  const t = anchor.getTime();
  const windows = [
    { id: 1, s: t, e: t + 3600000, data: { app: 'explorer.exe', title: 'Synthetic-A' } },
    { id: 2, s: t + 3600000, e: t + 5400000, data: { app: 'msedge.exe', title: 'Synthetic-B' } },
    { id: 3, s: now - 1200000, e: now - 300000, data: { app: 'node.exe', title: 'Synthetic-C' } },
  ];
  const activity = {
    windows,
    samples: windows,
    states: [
      { s: t, e: t + 5400000, data: { status: 'not-afk' } },
      { s: now - 1500000, e: now, data: { status: 'not-afk' } },
    ],
    through: now,
  };
  const service = createDataService(db, { read: async () => activity });
  const result = await service.sync({ warmIcons: false });
  assert.ok(result.ok);
  await service.drain();
  return { dir, file, db, now };
}

const steps = [];
async function step(label, fn) {
  await fn();
  steps.push(label);
  console.log('通过 · ' + label);
}

let failure = null;
try {
  const { dir: profile, file, db, now } = await makeProfile(join(root, 'profile'));

  await step('创建手动备份并生成校验清单（不含标题）', async () => {
    const before = protect.snapshotInfo(file);
    const backup = await protect.createBackup(db, profile, 'manual');
    assert.equal(backup.verified, true);
    assert.equal(backup.events, before.events);
    assert.equal(protect.isBackupName(backup.name), true);
    const manifest = JSON.parse(readFileSync(join(profile, 'backups', backup.name, 'backup.json'), 'utf8'));
    assert.equal(manifest.integrity, 'ok');
    assert.equal(manifest.fingerprint, before.fingerprint);
    assert.equal(manifest.confirmedUntil, before.confirmedUntil);
    assert.ok(!/Synthetic/.test(JSON.stringify(manifest)));
    const listed = protect.listBackups(profile);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].verified, true);
    assert.equal(protect.verifyBackup(profile, backup.name).fingerprint, before.fingerprint);
  });

  const manual = protect.listBackups(profile)[0].name;
  const stateA = protect.snapshotInfo(file);
  addEvent(db, now - 250000, 'calc.exe', 'Synthetic-New');
  const stateB = protect.snapshotInfo(file);
  assert.ok(stateB.events > stateA.events && stateB.fingerprint !== stateA.fingerprint);

  await step('恢复到手动备份：逐行指纹回到备份时状态，并自动留存恢复前备份', async () => {
    writeFileSync(join(profile, 'data', 'summary.json'), '{"stale":true}');
    const result = await protect.restoreBackup({ profile, file, db, name: manual });
    assert.equal(result.verified, true);
    assert.equal(result.events, stateA.events);
    assert.equal(db.open, false);
    assert.ok(!existsSync(join(profile, 'data', 'summary.json')));
    assert.ok(!existsSync(join(profile, 'data', 'restore-staging.db')));
    assert.ok(!existsSync(join(profile, 'data', 'restore-previous.db')));
    assert.equal(fingerprintOf(file), stateA.fingerprint);
    const safety = protect.listBackups(profile).find(item => item.kind === 'before-restore');
    assert.ok(safety && safety.name === result.safetyBackup);
    assert.equal(protect.verifyBackup(profile, safety.name).fingerprint, stateB.fingerprint);
  });

  await step('回退演练：用恢复前自动备份还原回恢复前的状态', async () => {
    const safety = protect.listBackups(profile).find(item => item.kind === 'before-restore').name;
    const current = open(file);
    const result = await protect.restoreBackup({ profile, file, db: current, name: safety });
    assert.equal(result.events, stateB.events);
    assert.equal(current.open, false);
    assert.equal(fingerprintOf(file), stateB.fingerprint);
  });

  await step('异常输入与损坏备份被拒绝，当前记录保持不变', async () => {
    const current = open(file);
    for (const name of ['../profile', 'manual-bad', null])
      await assert.rejects(protect.restoreBackup({ profile, file, db: current, name }), /invalid backup name/);
    await assert.rejects(protect.restoreBackup({
      profile, file, db: current, name: 'manual-2020-01-01T00-00-00-000Z-aaaaaa',
    }));
    const broken = await protect.createBackup(current, profile, 'manual');
    const bytes = readFileSync(join(profile, 'backups', broken.name, 'events.db'));
    bytes.fill(0xaa, 100, 200);
    writeFileSync(join(profile, 'backups', broken.name, 'events.db'), bytes);
    assert.throws(() => protect.verifyBackup(profile, broken.name));
    await assert.rejects(protect.restoreBackup({ profile, file, db: current, name: broken.name }));
    assert.equal(current.open, true);
    assert.equal(protect.fingerprint(current), stateB.fingerprint);
    current.close();
  });

  await step('换入后核对失败的注入演练：自动回退且不残留临时文件', async () => {
    const current = open(file);
    const good = await protect.createBackup(current, profile, 'manual');
    const total = protect.listBackups(profile).length;
    const restoreCount = protect.listBackups(profile).filter(item => item.kind === 'before-restore').length;
    await assert.rejects(
      protect.restoreBackup({
        profile, file, db: current, name: good.name,
        hooks: { afterSwap() { throw Error('injected'); } },
      }),
      /injected/,
    );
    assert.equal(current.open, false);
    assert.ok(!existsSync(join(profile, 'data', 'restore-staging.db')));
    assert.ok(!existsSync(join(profile, 'data', 'restore-previous.db')));
    const list = protect.listBackups(profile);
    assert.equal(list.length, total);
    assert.equal(list.filter(item => item.kind === 'before-restore').length, restoreCount);
    assert.equal(fingerprintOf(file), stateB.fingerprint);
  });

  await step('迁移逐段对照：指纹、逐日分段、同步进度与偏好全部一致', async () => {
    const source = profile;
    for (const [name, body] of [
      ['tray.json', { appearance: { view: 'b', theme: 'dark' } }],
      ['sync.json', { automatic: true, minutes: 5 }],
      ['window.json', { width: 1280, height: 800 }],
    ])
      writeFileSync(join(source, name), JSON.stringify(body));
    const sourceBefore = protect.snapshotInfo(file);
    const target = join(root, 'migrated');
    const report = await migrateProfile({ source, target, timeZone: tz });
    assert.equal(report.fingerprint, sourceBefore.fingerprint);
    assert.equal(report.events, sourceBefore.events);
    assert.equal(report.confirmedUntil, sourceBefore.confirmedUntil);
    assert.ok(report.daysCompared >= 2);
    assert.deepEqual(report.preferences, ['window.json', 'tray.json', 'sync.json']);
    assert.equal(JSON.parse(readFileSync(join(target, 'config', 'tray.json'), 'utf8')).appearance.view, 'b');
    assert.ok(existsSync(join(target, 'migration-report.json')));
    assert.equal(protect.snapshotInfo(join(target, 'data', 'events.db')).fingerprint, sourceBefore.fingerprint);
    assert.equal((await compareDatabases(file, join(target, 'data', 'events.db'), { timeZone: tz })).ok, true);
    assert.deepEqual(readdirSync(target).sort(), ['config', 'data', 'migration-report.json']);
    assert.deepEqual(readdirSync(join(target, 'config')).sort(), ['sync.json', 'tray.json', 'window.json']);
  });

  await step('迁移拒绝覆盖已有目标；损坏来源不留半成品；删除目标即可回退且来源不变', async () => {
    const source = profile;
    const target = join(root, 'migrated');
    const targetBefore = protect.snapshotInfo(join(target, 'data', 'events.db'));
    await assert.rejects(migrateProfile({ source, target, timeZone: tz }), /目标已有内容，拒绝覆盖/);
    assert.equal(protect.snapshotInfo(join(target, 'data', 'events.db')).fingerprint, targetBefore.fingerprint);

    const brokenSource = join(root, 'broken');
    mkdirSync(join(brokenSource, 'data'), { recursive: true });
    writeFileSync(join(brokenSource, 'data', 'events.db'), Buffer.concat([
      Buffer.from('SQLite format 3\0'), Buffer.alloc(2048, 7),
    ]));
    const brokenTarget = join(root, 'broken-target');
    await assert.rejects(migrateProfile({ source: brokenSource, target: brokenTarget, timeZone: tz }));
    assert.ok(!existsSync(brokenTarget));

    const sourceBefore = protect.snapshotInfo(file);
    rmSync(target, { recursive: true, force: true });
    assert.ok(!existsSync(join(root, 'migrated')));
    assert.equal(fingerprintOf(file), sourceBefore.fingerprint);
    const again = await migrateProfile({ source, target, timeZone: tz });
    assert.equal(again.fingerprint, sourceBefore.fingerprint);
  });

  console.log(`\n数据保护演练全部通过（${steps.length} 项）：备份、校验、覆盖恢复、回退、拒绝覆盖与迁移逐段对照。`);
} catch (error) {
  failure = error;
  console.error('数据保护演练未通过：' + (error?.message || error));
  process.exitCode = 1;
} finally {
  for (const handle of opened) {
    try {
      handle.close();
    } catch {}
  }
  try {
    rmSync(root, { recursive: true, force: true });
  } catch {}
}
if (failure) console.error(failure.stack);