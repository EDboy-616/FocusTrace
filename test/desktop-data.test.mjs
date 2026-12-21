import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/aw-importer/sync.mjs';
import { createDataService } from '../src/data-service.mjs';
import contract from '../shared/contracts/v1.cjs';
import { seed } from '../desktop/tools/backup.mjs';

test('桌面一致性备份包括未检查点的 WAL，原库与副本独立，禁止重复覆盖', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'tt-snapshot-'));
  const source = join(dir, 'original.db');
  const profile = join(dir, 'preview');
  const original = openDb(source);
  let copy;
  t.after(() => {
    copy?.close();
    original.close();
    rmSync(dir, { recursive: true, force: true });
  });
  original.pragma('wal_autocheckpoint = 0');
  original.exec("INSERT INTO sync_state VALUES ('marker','wal')");
  assert.ok(statSync(source + '-wal').size > 0);
  await seed(source, profile);
  copy = openDb(join(profile, 'data/events.db'));
  const marker = db => db.prepare("SELECT value FROM sync_state WHERE key='marker'").pluck().get();
  assert.equal(marker(copy), 'wal');
  copy.exec("UPDATE sync_state SET value='changed'");
  await assert.rejects(seed(source, profile), /拒绝覆盖/);
  assert.equal(marker(original), 'wal');
  assert.equal(marker(copy), 'changed');
});

test('桌面 v1 限制日期、范围、查询和设置，标题只能单独请求', () => {
  const { valid } = contract;
  const timeZone = 'Asia/Shanghai', date = '2026-12-01';
  assert.ok(valid('records.getDay', { date, timeZone }));
  assert.ok(!valid('records.getDay', { date, timeZone, titles: true }));
  assert.ok(!valid('records.getDay', { date:'2026-02-30', timeZone }));
  assert.ok(!valid('sync.run', { filename:'test' }));
  assert.ok(valid('sync.setPreferences', { key:'background', value:true }));
  assert.ok(valid('sync.setPreferences', { key:'battery', value:false }));
  assert.ok(!valid('sync.setPreferences', { key:'battery', value:'yes' }));
  assert.ok(!valid('sync.setPreferences', { key:'startup', value:true }));
  assert.ok(!valid('sync.setPreferences', { key:'minutes', value:2 }));
  const search = { from: date, to: '2026-12-31', timeZone, query:'a' };
  for (const to of [date,'2026-12-07','2026-12-31'])
    assert.ok(valid('records.searchTitles', { ...search, to }));
  for (const args of [{ query:'' }, { part:[60,0] }, { to:'2026-12-30' }, { query:'x'.repeat(1025) }])
    assert.ok(!valid('records.searchTitles', { ...search, ...args }));
});

test('共用服务合并在途同步，离线保持上次已确认截止', async t => {
  const db = openDb(':memory:');
  t.after(() => db.close());
  let calls = 0;
  const service = createDataService(db, { read: async () => {
    if (++calls > 1) throw Error('offline');
    return { windows: [], states: [], through: Date.now() - 1000 };
  } });
  const result = await Promise.all([service.sync(), service.sync()]);
  assert.equal(calls, 1);
  assert.ok(result[0].ok && result[0].at);
  assert.deepEqual(await service.sync(), { ok:false, at:result[0].at, failure:'read', successAt:result[0].successAt });
  await service.drain();
});
