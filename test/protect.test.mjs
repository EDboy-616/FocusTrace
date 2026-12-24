import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { openDb } from '../src/aw-importer/sync.mjs';
import { hostName } from '../src/aw-importer/source.mjs';
import { createDataService } from '../src/data-service.mjs';
import { migrateProfile, compareDatabases } from '../desktop/tools/migrate.mjs';

const require = createRequire(import.meta.url);
const protect = require('../desktop/workers/protect.cjs');

test('指纹分批计算和旧版逐行计算完全一致，覆盖多字节、转义、超长行和尾批', t => {
  const db = openDb(':memory:');
  t.after(() => db.close());
  const legacy = () => {
    const hash = createHash('sha256');
    for (const sql of ['SELECT * FROM events ORDER BY id', 'SELECT * FROM sync_state ORDER BY key',
      'SELECT * FROM sampling ORDER BY host,s,exe']) {
      hash.update(sql);
      for (const row of db.prepare(sql).raw().iterate()) hash.update(JSON.stringify(row) + '\n');
    }
    return hash.digest('hex');
  };
  assert.equal(protect.fingerprint(db), legacy());
  const add = db.prepare("INSERT INTO events(ts_start,ts_end,exe,window_title) VALUES(?,?,?,?)");
  for (let i = 0; i < 400; i++) add.run('s', 'e', 'demo.exe', '测试😀\n"\\\0' + i);
  add.run('s', 'e', 'long.exe', '🎨'.repeat(18000));
  add.run('s', 'e', 'last.exe', null);
  db.prepare('INSERT INTO sync_state VALUES(?,?)').run('version', '1');
  db.prepare('INSERT INTO sampling VALUES(?,?,?,?)').run('qa', 1000, 2000, 'sample.exe');
  assert.equal(protect.fingerprint(db), legacy());
});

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
  assert.deepEqual(readdirSync(join(profile, 'backups', manual.name)).sort(), ['backup.json','events.db']);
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
  assert.equal(protect.listBackups(profile)[0].damaged, true);
  await protect.deleteBackup(profile, name);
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

test('每日备份默认关闭，满 24 小时才创建，自动轮换和立即缩减都不影响手动备份', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-daily-'));
  const { profile, db, now } = await makeProfile(root);
  cleanup(t, root)(db);
  const config = join(profile, 'config');
  mkdirSync(config);
  const day = 86400000;
  const run = at => protect.autoBackup(db, profile, config, at);
  const change = (keep, enabled = true) => protect.setBackupSettings(profile, config, { enabled, keep });
  const names = kind => protect.listBackups(profile).filter(b => b.kind === kind).map(b => b.name);
  assert.deepEqual(protect.backupSettings(config), { enabled: false, keep: 3, lastAutoBackupAt: null });
  assert.equal(await run(now), undefined);
  const manual = await protect.createBackup(db, profile);
  for (const keep of [0, 4, 1.5, '2']) await assert.rejects(change(keep), RangeError);
  await change(3);
  assert.deepEqual(names('auto'), []);
  const first = await run(now);
  assert.equal(protect.verifyBackup(profile, first.name).verified, true);
  assert.equal(await run(now + day - 1), undefined);
  const second = await run(now + day);
  const third = await run(now + 2 * day + 1);
  const fourth = await run(now + 4 * day);
  assert.deepEqual(names('auto'), [fourth.name, third.name, second.name]);
  assert.ok(!existsSync(join(profile, 'backups', first.name)));
  await change(2);
  assert.deepEqual(names('auto'), [fourth.name, third.name]);
  await change(1, false);
  assert.equal(await run(now + 6 * day), undefined);
  assert.deepEqual(names('auto'), [fourth.name, third.name]);
  const extra = await protect.createBackup(db, profile);
  await change(1);
  assert.deepEqual(names('auto'), [fourth.name]);
  assert.deepEqual(names('manual'), [extra.name, manual.name]);
  assert.equal(protect.backupSettings(config).lastAutoBackupAt, now + 4 * day);
});

async function rotationFixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'tt-rotation-'));
  const { profile, db, now, file } = await makeProfile(root);
  cleanup(t, root)(db);
  const dir = join(profile, 'backups');
  const change = keep => protect.setBackupSettings(profile, profile, { enabled: true, keep });
  const run = at => protect.autoBackup(db, profile, profile, at);
  const create = async kind => (await protect.createBackup(db, profile, kind)).name;
  const names = () => protect.listBackups(profile).map(b => b.name);
  return { db, profile, file, now, dir, change, run, create, names };
}

for (const kind of ['auto','before-restore']) {
  test(kind+' 轮换排除缺库、坏清单和空库，全部损坏时保留供手动删除', async t => {
    const { profile, dir, create, change, names } = await rotationFixture(t);
    const oldest = await create(kind), second = await create(kind), latest = await create(kind);
    const missing = await create(kind), broken = await create(kind), empty = await create(kind);
    rmSync(join(dir, missing, 'events.db'));
    writeFileSync(join(dir, broken, 'backup.json'), 'not json');
    writeFileSync(join(dir, empty, 'events.db'), '');
    const trim = () => kind === 'auto' ? change(1) : protect.cleanInterruptedBackups(profile);
    await trim();
    const good = kind === 'auto' ? [latest] : [latest, second];
    assert.deepEqual(names(), [empty, broken, missing, ...good]);
    assert.ok(!existsSync(join(dir, oldest)));
    for (const name of good) {
      assert.ok(protect.verifyBackup(profile, name).verified);
      rmSync(join(dir, name, 'events.db'));
    }
    const before = names();
    await trim();
    assert.deepEqual(names(), before);
    assert.ok(protect.listBackups(profile).every(b => b.damaged));
  });
}

test('清单正常但保留副本无法通过校验时不淘汰旧库，未知文件和读权限异常也不自动删除', async t => {
  const { dir, change, create, names } = await rotationFixture(t);
  const old = await create('auto'), latest = await create('auto');
  const path = join(dir, latest, 'events.db'), bytes = readFileSync(path);
  writeFileSync(path, 'invalid database');
  assert.equal((await change(1)).warning, 'cleanup');
  writeFileSync(path, bytes);
  const extra = join(dir, old, 'unknown');
  writeFileSync(extra, 'retain');
  assert.equal((await change(1)).warning, 'cleanup');
  assert.ok(existsSync(extra));
  rmSync(extra);
  const read = fs.readFileSync;
  const mock = t.mock.method(fs, 'readFileSync', (p, ...args) => {
    if (p === join(dir, latest, 'backup.json')) throw Object.assign(Error(), {code:'EACCES'});
    return read(p, ...args);
  });
  assert.equal((await change(1)).warning, 'cleanup');
  assert.deepEqual(names(), [latest, old]);
  mock.mock.restore();
  await change(1);
  assert.deepEqual(names(), [latest]);
});

test('删除失败保留设置与有效副本，未满 24 小时的下次启动仍能重试清理', async t => {
  const { profile, now, dir, change, run, names } = await rotationFixture(t);
  await change(3);
  const first = await run(now), last = await run(now + 86400000);
  const rm = fsp.rm;
  const fault = t.mock.method(fsp, 'rm', async (p, ...args) => {
    if (p === join(dir, first.name)) throw Object.assign(Error(), {code:'EPERM'});
    return rm(p, ...args);
  });
  assert.equal((await change(1)).warning, 'cleanup');
  assert.equal(protect.backupSettings(profile).keep, 1);
  assert.deepEqual(names(), [last.name, first.name]);
  fault.mock.restore();
  assert.equal(await run(now + 86400001), undefined);
  assert.deepEqual(names(), [last.name]);
  assert.equal(protect.backupSettings(profile).lastAutoBackupAt, now + 86400000);
});

test('配置损坏时停用自动备份与轮换，时钟回拨不重复备份', async t => {
  const { profile, now, change, run, names, create } = await rotationFixture(t);
  const old = await create('auto');
  await change(3);
  const latest = await run(now);
  assert.equal(await run(now - 86400000), undefined);
  for (const value of ['{','null','{"enabled":true,"keep":0}','{"enabled":true,"keep":1,"lastAutoBackupAt":-1}']) {
    writeFileSync(join(profile,'backups.json'),value);
    assert.ok(protect.backupSettings(profile).invalid);
    assert.equal(await run(now + 86400000), undefined);
    assert.deepEqual(names(), [latest.name, old]);
  }
  assert.equal((await change(2)).invalid, undefined);
});

test('自动备份写入中断时清理半成品，保留旧副本及上次成功时间', async t => {
  const { profile, db, now, run, change, names } = await rotationFixture(t);
  await change(1);
  const first = await run(now);
  const fault = t.mock.method(db, 'backup', async path => {
    writeFileSync(path,'incomplete');
    throw Object.assign(Error(),{code:'SQLITE_FULL'});
  });
  await assert.rejects(run(now + 86400000), {code:'SQLITE_FULL'});
  assert.deepEqual(names(), [first.name]);
  assert.equal(protect.backupSettings(profile).lastAutoBackupAt, now);
  fault.mock.restore();
  assert.ok((await run(now + 86400000)).verified);
});

test('自动轮换不读手动备份清单，系统时间回拨也保留刚生成的副本', async t => {
  const { now, run, dir, create, change, names } = await rotationFixture(t);
  const manual = await create('manual');
  const old = await create('auto');
  const path = join(dir, old, 'backup.json');
  const manifest = JSON.parse(readFileSync(path));
  writeFileSync(path, JSON.stringify({...manifest,createdAt:'2099-01-01T00:00:00Z'}));
  const spy = t.mock.method(fs, 'readFileSync');
  await change(1);
  const latest = await run(now);
  assert.ok(!spy.mock.calls.some(c => c.arguments[0] === join(dir, manual, 'backup.json')));
  assert.deepEqual(names(), [latest.name, manual]);
});

test('恢复与回滚均失败时保留恢复前副本和临时回退库', async t => {
  const { profile, db, file, now, create } = await rotationFixture(t);
  const name = await create('manual');
  addEvent(db, now);
  const expected = protect.fingerprint(db);
  const previous = join(profile,'data','restore-previous.db');
  const rename = fsp.rename;
  t.mock.method(fsp,'rename', async (from,to) => {
    if (from === previous) throw Error('rollback failed');
    return rename(from,to);
  });
  await assert.rejects(protect.restoreBackup({profile,db,file,name,hooks:{
    afterSwap() { throw Error('injected'); }
  }}),/injected/);
  const safety = protect.listBackups(profile).find(b=>b.kind==='before-restore');
  assert.equal(protect.verifyBackup(profile,safety.name).fingerprint,expected);
  assert.equal(protect.snapshotInfo(previous).fingerprint,expected);
  const manifest = join(profile,'backups',safety.name,'backup.json');
  const original = readFileSync(manifest);
  writeFileSync(manifest,'{');
  assert.equal((await protect.cleanInterruptedBackups(profile,file)).warning,'recovery');
  await assert.rejects(protect.restoreBackup({profile,db,file,name}),/pending recovery/);
  assert.equal(protect.snapshotInfo(previous).fingerprint,expected);
  writeFileSync(manifest,original);
  await protect.cleanInterruptedBackups(profile,file);
  assert.ok(!existsSync(previous));
  assert.equal(protect.verifyBackup(profile,safety.name).fingerprint,expected);
});

test('恢复前只留最近两份，能从最旧回退点恢复，失败时不提前轮换', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-safety-'));
  const { profile, file, db } = await makeProfile(root);
  const track = cleanup(t, root);
  track(db);
  const manual = await protect.createBackup(db, profile);
  const auto = await protect.createBackup(db, profile, 'auto');
  const safety = () => protect.listBackups(profile).filter(b => b.kind === 'before-restore').map(b => b.name);
  let current = db;
  async function restore(name, hooks) {
    const result = await protect.restoreBackup({ profile, file, db: current, name, hooks });
    current = openDb(file);
    track(current);
    return result.safetyBackup;
  }
  const a = await restore(manual.name), b = await restore(auto.name);
  await assert.rejects(restore(a, { beforeSwap() { throw Error('injected'); } }), /injected/);
  assert.deepEqual(safety(), [b, a]);
  const c = await restore(a);
  assert.deepEqual(safety(), [c, b]);
  for (const { name } of [manual, auto]) assert.ok(protect.verifyBackup(profile, name).verified);
});

test('删除拒绝越界名称、目录链接与根链接，允许删除缺库目录；中断清理只认临时文件', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-delete-'));
  const { profile, db } = await makeProfile(root);
  cleanup(t, root)(db);
  const dir = join(profile, 'backups');
  const { name } = await protect.createBackup(db, profile);
  const broken = 'auto-2020-01-01T00-00-00-000Z-aaaaaa';
  const partial = 'manual-2020-01-01T00-00-00-000Z-bbbbbb';
  const linked = 'before-restore-2020-01-01T00-00-00-000Z-cccccc';
  for (const bad of ['../x', '..\\' + name, name + '/..', 'manual-x', null])
    await assert.rejects(protect.deleteBackup(profile, bad), /invalid backup name/);
  mkdirSync(join(dir, broken));
  assert.ok(protect.listBackups(profile).find(b => b.name === broken).damaged);
  await protect.deleteBackup(profile, broken);
  assert.ok(!existsSync(join(dir, broken)));
  const outside = join(root, 'outside');
  mkdirSync(join(outside, name), { recursive: true });
  symlinkSync(outside, join(dir, linked), 'junction');
  const other = join(root, 'other');
  mkdirSync(other);
  symlinkSync(outside, join(other, 'backups'), 'junction');
  await assert.rejects(protect.deleteBackup(profile, linked), /unsafe backup/);
  await assert.rejects(protect.deleteBackup(other, name), /unsafe directory/);
  for (const n of [partial, 'unrelated']) mkdirSync(join(dir, n));
  for (const n of [partial, name, 'unrelated', linked]) writeFileSync(join(dir, n, 'partial.db'), 'incomplete');
  await protect.cleanInterruptedBackups(profile);
  assert.ok(!existsSync(join(dir, partial)));
  for (const n of [name, 'unrelated', linked]) assert.ok(existsSync(join(dir, n, 'partial.db')));
  assert.ok(existsSync(join(outside, name)));
});

test('数据进程遇到磁盘满或权限不足能继续读库，存储页可读到明确的失败原因', async t => {
  const { profile, db, change } = await rotationFixture(t);
  db.close();
  await change(1);
  const root = fileURLToPath(new URL('../', import.meta.url));
  for (const [code, warning] of [['ENOSPC','space'],['EACCES','permission']]) {
    const child = spawnSync(process.execPath, ['-e', `
      const assert = require('node:assert/strict');
      require('node:fs/promises').mkdtemp = async () => { throw Object.assign(Error(),{code:process.argv[1]}); };
      process.parentPort = {
        postMessage({result}) {
          assert.ok(result.ok);
          assert.equal(result.data.warning, process.env.EXPECTED_WARNING);
          assert.equal(result.data.settings.lastAutoBackupAt, null);
          assert.deepEqual(result.data.items, []);
          assert.equal(result.data.icons, 0);
          console.log('checked');
        },
        async on(event, receive) {
          await receive({data:{id:1,method:'storage.inspect',input:{}}});
          await receive({data:{method:'close'}});
        }
      };
      require('./desktop/workers/data.cjs');
    `, code, root, profile, '', profile], {cwd:root, env:{...process.env, EXPECTED_WARNING:warning},
      encoding:'utf8',windowsHide:true,timeout:15000});
    assert.equal(child.status,0,child.stderr);
    assert.match(child.stdout,/checked/);
  }
});

test('真实数据进程启动检查、清理和写互斥：备份、恢复期间删除返回 UNAVAILABLE', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-worker-'));
  const { profile, db } = await makeProfile(root);
  cleanup(t, root)(db);
  const { name } = await protect.createBackup(db, profile);
  const oldest = await protect.createBackup(db, profile, 'before-restore');
  await protect.createBackup(db, profile, 'before-restore');
  await protect.createBackup(db, profile, 'before-restore');
  db.close();
  const config = join(profile, 'config');
  mkdirSync(config);
  await protect.setBackupSettings(profile, config, { enabled: true, keep: 1 });
  const partial = join(profile, 'backups', 'auto-2020-01-01T00-00-00-000Z-aaaaaa');
  mkdirSync(partial);
  writeFileSync(join(partial, 'partial.db'), '');
  // 只替代 Electron 消息端口，同步投递并发请求，避免依赖磁盘速度。
  const child = spawnSync(process.execPath, ['-e', `
    const assert = require('node:assert/strict');
    const name = process.argv[1];
    const results = {};
    process.parentPort = {
      postMessage({id, result}) { results[id] = result; },
      async on(event, receive) {
        const send = method => receive({data:{ id:method, method, input:{name} }});
        await send('storage.backups');
        assert.equal(results['storage.backups'].data.items.filter(b=>b.kind==='auto').length, 1);
        assert.equal(results['storage.backups'].data.items.filter(b=>b.kind==='before-restore').length, 2);
        for (const method of ['storage.backup','storage.restore']) {
          await Promise.all([send(method), send('storage.deleteBackup')]);
          assert.equal(results[method].ok, true);
          assert.equal(results['storage.deleteBackup'].error.code, 'UNAVAILABLE');
        }
        await send('storage.deleteBackup');
        assert.ok(results['storage.deleteBackup'].ok);
        await send('close');
      }
    };
    require('./desktop/workers/data.cjs');
  `, name, fileURLToPath(new URL('../', import.meta.url)), profile, '', config],
  { cwd: fileURLToPath(new URL('../', import.meta.url)), windowsHide: true, encoding: 'utf8', timeout: 15000 });
  assert.equal(child.status, 0, child.stderr);
  assert.ok(!existsSync(join(profile, 'backups', oldest.name)));
  assert.ok(!existsSync(partial));
  assert.ok(!existsSync(join(profile, 'backups', name)));
  assert.ok(protect.backupSettings(config).lastAutoBackupAt);
});

test('迁移逐段对照通过；目标非空时拒绝覆盖；来源损坏时不产生半成品', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tt-migrate-'));
  const { profile: source, db: sourceDb } = await makeProfile(root, 'source');
  const track = cleanup(t, root);
  track(sourceDb);
  writeFileSync(join(source, 'tray.json'), JSON.stringify({ appearance: { view: 'b' } }));
  writeFileSync(join(source, 'sync.json'), JSON.stringify({ automatic: true, minutes: 5 }));
  writeFileSync(join(source, 'window.json'), JSON.stringify({ width: 1200 }));
  mkdirSync(join(source, 'config'));
  const settings = { enabled: true, keep: 2, lastAutoBackupAt: Date.now() };
  writeFileSync(join(source, 'config', 'backups.json'), JSON.stringify(settings));
  const before = protect.snapshotInfo(join(source, 'data', 'events.db'));
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const target = join(root, 'target');
  const report = await migrateProfile({ source, target, timeZone });
  assert.equal(report.fingerprint, before.fingerprint);
  assert.equal(report.events, before.events);
  assert.equal(report.sampling, before.sampling);
  assert.equal(report.confirmedUntil, before.confirmedUntil);
  assert.ok(report.daysCompared >= 2);
  assert.deepEqual(report.preferences, ['window.json', 'tray.json', 'sync.json', 'backups.json']);
  assert.deepEqual(protect.backupSettings(join(target, 'config')), settings);
  assert.equal(JSON.parse(readFileSync(join(target, 'config', 'tray.json'), 'utf8')).appearance.view, 'b');
  assert.ok(existsSync(join(target, 'migration-report.json')));
  assert.deepEqual(readdirSync(target).sort(), ['config', 'data', 'migration-report.json']);
  assert.deepEqual(readdirSync(join(target, 'config')).sort(), ['backups.json', 'sync.json', 'tray.json', 'window.json']);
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
