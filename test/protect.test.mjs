import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { openDb } from '../src/aw-importer/sync.mjs';
import { hostName } from '../src/aw-importer/source.mjs';
import { createDataService } from '../src/data-service.mjs';
import { migrateProfile, compareDatabases } from '../desktop/tools/migrate.mjs';

const require = createRequire(import.meta.url);
const protect = require('../desktop/workers/protect.cjs');

// 合成两天的记录，包含一条跨午夜的活跃区间（按本地时区切分）。
async function makeProfile(root, name = 'profile') {
  const profile = join(root, name);
  mkdirSync(join(profile, 'data'), { recursive: true });
  const file = join(profile, 'data/events.db');
  const db = openDb(file);
  const now = Date.now();
  const anchor = new Date(now);
  // 固定在最近一次本地 00:10，使第三段始终跨过午夜，凌晨执行也能覆盖两个日期。
  anchor.setHours(0, 10, 0, 0);
  if (anchor.getTime() > now) anchor.setDate(anchor.getDate() - 1);
  const cutoff = anchor.getTime();
  anchor.setDate(anchor.getDate() - 1);
  anchor.setHours(10, 0, 0, 0);
  const t = anchor.getTime();
  const windows = [
    { id: 1, s: t, e: t + 3600000, data: { app: 'explorer.exe', title: 'Docs' } },
    { id: 2, s: t + 3600000, e: t + 5400000, data: { app: 'msedge.exe', title: 'News' } },
    { id: 3, s: cutoff - 1200000, e: cutoff - 300000, data: { app: 'node.exe', title: 'Term' } },
  ];
  const activity = {
    windows,
    samples: windows,
    states: [
      { s: t, e: t + 5400000, data: { status: 'not-afk' } },
      { s: cutoff - 1500000, e: cutoff, data: { status: 'not-afk' } },
    ],
    through: now,
  };
  const service = createDataService(db, { read: async () => activity });
  const result = await service.sync({ warmIcons: false });
  assert.ok(result.ok);
  await service.drain();
  return { profile, file, db, now };
}

function addEvent(db, at, app = 'notepad.exe') {
  db.prepare(
    "INSERT INTO events(ts_start,ts_end,exe,app_name,window_title,sync_source,host) VALUES(?,?,?,?,?,'aw',?)",
  ).run(new Date(at).toISOString(), new Date(at + 60000).toISOString(), app, app, 'Added', hostName);
}

// 先关掉所有打开过的连接，再删临时目录（Windows 上打开的文件无法删除）。
function cleanup(t, root) {
  const dbs = [];
  t.after(() => {
    for (const handle of dbs) {
      try {
        handle.close();
      } catch {}
    }
    rmSync(root, { recursive: true, force: true });
  });
  return handle => dbs.push(handle);
}

test('备份生成清单并可列出、校验；恢复会先留存恢复前备份', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-protect-'));
  const { profile, file, db, now } = await makeProfile(root);
  const track = cleanup(t, root);
  track(db);

  const before = protect.snapshotInfo(file);
  const manual = await protect.createBackup(db, profile, 'manual');
  assert.equal(manual.verified, true);
  assert.equal(manual.events, before.events);
  assert.equal(manual.sampling, before.sampling);
  assert.equal(protect.isBackupName(manual.name), true);
  const manifest = JSON.parse(readFileSync(join(profile, 'backups', manual.name, 'backup.json'), 'utf8'));
  assert.equal(manifest.integrity, 'ok');
  assert.equal(manifest.fingerprint, before.fingerprint);
  assert.equal(manifest.confirmedUntil, before.confirmedUntil);
  assert.ok(!JSON.stringify(manifest).includes('Docs') && !JSON.stringify(manifest).includes('explorer'));

  const list = protect.listBackups(profile);
  assert.equal(list.length, 1);
  assert.equal(list[0].name, manual.name);
  assert.equal(list[0].kind, 'manual');
  assert.equal(list[0].verified, true);
  assert.equal(protect.verifyBackup(profile, manual.name).fingerprint, before.fingerprint);

  // 备份之后又产生的新记录
  addEvent(db, now - 250000);
  const afterNew = protect.snapshotInfo(file);
  assert.notEqual(afterNew.fingerprint, before.fingerprint);
  assert.ok(afterNew.events > before.events);
  writeFileSync(join(profile, 'data', 'summary.json'), '{"stale":true}');

  const restored = await protect.restoreBackup({ profile, file, db, name: manual.name });
  assert.equal(restored.verified, true);
  assert.equal(restored.events, before.events);
  assert.match(restored.safetyBackup, /^before-restore-/);
  assert.equal(db.open, false);
  assert.ok(!existsSync(join(profile, 'data', 'summary.json')), '恢复后应清掉旧摘要缓存');
  for (const name of ['restore-staging.db', 'restore-previous.db'])
    assert.ok(!existsSync(join(profile, 'data', name)));

  const reopened = openDb(file);
  track(reopened);
  assert.equal(protect.fingerprint(reopened), before.fingerprint);
  const after = protect.listBackups(profile);
  assert.equal(after.length, 2);
  const safety = after.find(item => item.name === restored.safetyBackup);
  assert.ok(safety);
  assert.equal(safety.kind, 'before-restore');
  assert.equal(protect.verifyBackup(profile, safety.name).fingerprint, afterNew.fingerprint);

  // 恢复前自动备份可以把数据再还原回去（回退演练）
  const rolled = await protect.restoreBackup({ profile, file, db: reopened, name: safety.name });
  assert.equal(rolled.events, afterNew.events);
  const final = openDb(file);
  track(final);
  assert.equal(protect.fingerprint(final), afterNew.fingerprint);
});

test('校验和恢复均比对创建时的清单，拒绝记录被改但结构完整的副本', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-manifest-'));
  const { profile, file, db } = await makeProfile(root);
  const track = cleanup(t, root);
  track(db);
  const original = protect.fingerprint(db);
  const { name } = await protect.createBackup(db, profile);
  const folder = join(profile, 'backups', name);
  const copy = openDb(join(folder, 'events.db'));
  track(copy);
  copy.exec("UPDATE events SET window_title='Changed'");
  assert.equal(copy.pragma('integrity_check', { simple: true }), 'ok');
  copy.close();
  assert.throws(() => protect.verifyBackup(profile, name), /snapshot mismatch/);
  await assert.rejects(protect.restoreBackup({ profile, file, db, name }), /snapshot mismatch/);
  assert.equal(protect.fingerprint(db), original);
  assert.equal(protect.listBackups(profile).length, 1);
  writeFileSync(join(folder, 'backup.json'), '{}');
  assert.throws(() => protect.verifyBackup(profile, name), /invalid manifest/);
  assert.deepEqual(protect.listBackups(profile), []);
});

test('无清单的旧版备份仍可列出、校验和恢复', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-legacy-'));
  const { profile, file, db, now } = await makeProfile(root);
  const track = cleanup(t, root);
  track(db);
  const { name } = await protect.createBackup(db, profile);
  rmSync(join(profile, 'backups', name, 'backup.json'));
  assert.equal(protect.listBackups(profile)[0].verified, null);
  const before = protect.verifyBackup(profile, name);
  addEvent(db, now);
  await protect.restoreBackup({ profile, file, db, name });
  assert.equal(protect.snapshotInfo(file).fingerprint, before.fingerprint);
});

test('非法名称、损坏备份与换入后失败都被拒绝且原库不变', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-protect-'));
  const { profile, file, db } = await makeProfile(root);
  const track = cleanup(t, root);
  track(db);
  const original = protect.snapshotInfo(file);

  for (const name of ['../x', 'manual-x', 'manual-2020-01-01T00-00-00-000Z-abc', null, 42])
    await assert.rejects(protect.restoreBackup({ profile, file, db, name }), /invalid backup name/);
  assert.equal(db.open, true);
  await assert.rejects(protect.restoreBackup({
    profile, file, db, name: 'manual-2020-01-01T00-00-00-000Z-aaaaaa',
  }));
  assert.equal(protect.fingerprint(db), original.fingerprint);

  // 恢复前校验备份：损坏的文件不能进入恢复流程，也不留下恢复前备份
  const manual = await protect.createBackup(db, profile, 'manual');
  const copy = join(profile, 'backups', manual.name, 'events.db');
  const bytes = readFileSync(copy);
  bytes.fill(0xaa, 100, 200);
  writeFileSync(copy, bytes);
  await assert.throws(() => protect.verifyBackup(profile, manual.name));
  await assert.rejects(protect.restoreBackup({ profile, file, db, name: manual.name }));
  assert.equal(db.open, true);
  assert.equal(protect.fingerprint(db), original.fingerprint);
  assert.equal(protect.listBackups(profile).filter(item => item.kind === 'before-restore').length, 0);

  // 换入之后失败（模拟核对不通过）：回退到原库，清理临时文件与自动备份
  const good = await protect.createBackup(db, profile, 'manual');
  const count = protect.listBackups(profile).length;
  await assert.rejects(
    protect.restoreBackup({
      profile, file, db, name: good.name,
      hooks: { afterSwap() { throw Error('injected'); } },
    }),
    /injected/,
  );
  assert.equal(db.open, false);
  assert.ok(!existsSync(join(profile, 'data', 'restore-staging.db')));
  assert.ok(!existsSync(join(profile, 'data', 'restore-previous.db')));
  assert.equal(protect.listBackups(profile).length, count);
  assert.equal(protect.listBackups(profile).filter(item => item.kind === 'before-restore').length, 0);
  const reopened = openDb(file);
  track(reopened);
  assert.equal(protect.fingerprint(reopened), original.fingerprint);
});

test('换入后清理缓存失败也会回滚，不丢失最近新增的记录', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-rollback-'));
  const { profile, file, db, now } = await makeProfile(root);
  const track = cleanup(t, root);
  track(db);
  const { name } = await protect.createBackup(db, profile);
  addEvent(db, now);
  const expected = protect.fingerprint(db);
  mkdirSync(join(profile, 'data', 'summary.json'));
  await assert.rejects(protect.restoreBackup({ profile, file, db, name }));
  assert.equal(db.open, false);
  assert.equal(protect.snapshotInfo(file).fingerprint, expected);
  assert.equal(protect.listBackups(profile).length, 1);
});

test('迁移逐段对照通过；目标非空时拒绝覆盖；来源损坏时不产生半成品', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-migrate-'));
  const { profile: source, db: sourceDb } = await makeProfile(root, 'source');
  const track = cleanup(t, root);
  track(sourceDb);
  writeFileSync(join(source, 'tray.json'), JSON.stringify({ appearance: { view: 'b' } }));
  writeFileSync(join(source, 'sync.json'), JSON.stringify({ automatic: true, minutes: 5 }));
  writeFileSync(join(source, 'window.json'), JSON.stringify({ width: 1200 }));
  const before = protect.snapshotInfo(join(source, 'data', 'events.db'));
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const target = join(root, 'target');
  const report = await migrateProfile({ source, target, timeZone });
  assert.equal(report.fingerprint, before.fingerprint);
  assert.equal(report.events, before.events);
  assert.equal(report.sampling, before.sampling);
  assert.equal(report.confirmedUntil, before.confirmedUntil);
  assert.ok(report.daysCompared >= 2);
  assert.deepEqual(report.preferences, ['window.json', 'tray.json', 'sync.json']);
  assert.equal(JSON.parse(readFileSync(join(target, 'config', 'tray.json'), 'utf8')).appearance.view, 'b');
  assert.ok(existsSync(join(target, 'migration-report.json')));
  assert.deepEqual(readdirSync(target).sort(), ['config', 'data', 'migration-report.json']);
  assert.deepEqual(readdirSync(join(target, 'config')).sort(), ['sync.json', 'tray.json', 'window.json']);
  assert.equal(protect.snapshotInfo(join(target, 'data', 'events.db')).fingerprint, before.fingerprint);
  assert.equal((await compareDatabases(join(source, 'data', 'events.db'), join(target, 'data', 'events.db'), { timeZone })).ok, true);

  // 目标已有数据后再次迁移必须拒绝，且原目标不受影响
  await assert.rejects(migrateProfile({ source, target, timeZone }), /目标已有内容，拒绝覆盖/);
  assert.equal(protect.snapshotInfo(join(target, 'data', 'events.db')).fingerprint, before.fingerprint);

  // 来源损坏：不留下目标目录或半成品
  const brokenSource = join(root, 'broken');
  mkdirSync(join(brokenSource, 'data'), { recursive: true });
  const brokenDb = join(brokenSource, 'data', 'events.db');
  writeFileSync(brokenDb, Buffer.concat([Buffer.from('SQLite format 3\0'), Buffer.alloc(2048, 7)]));
  const brokenTarget = join(root, 'broken-target');
  await assert.rejects(migrateProfile({ source: brokenSource, target: brokenTarget, timeZone }));
  assert.ok(!existsSync(brokenTarget));

  // 直接逐行修改来源事件：逐段对照应报告不一致
  const tamper = join(root, 'tampered-target');
  await migrateProfile({ source, target: tamper, timeZone });
  const tampered = openDb(join(tamper, 'data/events.db'));
  tampered.prepare('UPDATE events SET window_title=? WHERE window_title=?').run('Changed', 'Docs');
  tampered.close();
  assert.deepEqual(
    await compareDatabases(join(source, 'data', 'events.db'), join(tamper, 'data/events.db'), { timeZone }),
    { ok: false, reason: 'records', days: 0 },
  );
});

test('并发迁移不会误删已发布的数据，移除目标后可再次迁移至空目录', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-publish-'));
  const { profile: source, db } = await makeProfile(root, 'source');
  const track = cleanup(t, root);
  track(db);
  const before = protect.fingerprint(db);
  const target = join(root, 'target');
  const results = await Promise.allSettled([migrateProfile({ source, target }), migrateProfile({ source, target })]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(protect.snapshotInfo(join(target, 'data/events.db')).fingerprint, before);
  rmSync(target, { recursive: true, force: true });
  assert.equal(protect.fingerprint(db), before);
  mkdirSync(target);
  assert.equal((await migrateProfile({ source, target })).fingerprint, before);
  assert.deepEqual(readdirSync(root).sort(), ['source', 'target']);
});
