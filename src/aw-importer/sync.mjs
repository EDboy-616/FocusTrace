#!/usr/bin/env node
// 只同步时迹自有库。保存 UTC 区间，不在入库时按某台电脑的午夜拆分。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { hostName, readActivity, syncInterval } from './source.mjs';
import { prepareSampling, storeSampling } from './sampling.mjs';

const file = fileURLToPath(import.meta.url);
const dbPath = path.resolve(path.dirname(file), '../../data/events.db');
const iso = (ms) => new Date(ms).toISOString();
const hour = 3600_000;

export function openDb(filename = dbPath) {
  if (filename !== ':memory:') fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = new Database(filename);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY,ts_start TEXT NOT NULL,ts_end TEXT NOT NULL,exe TEXT NOT NULL,
      app_name TEXT,window_title TEXT,url_domain TEXT,sync_source TEXT NOT NULL DEFAULT 'aw',
      host TEXT NOT NULL DEFAULT '',aw_start TEXT,aw_id TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_events_start ON events(ts_start);
    CREATE INDEX IF NOT EXISTS idx_events_end ON events(ts_end);
    CREATE TABLE IF NOT EXISTS sync_state(key TEXT PRIMARY KEY,value TEXT);
  `);
  // 同一毫秒可有多个窗口，每个窗口又可能因迟到的空闲记录拆成多个片段。
  const columns = db.pragma('table_info(events)').map((c) => c.name);
  if (!columns.includes('aw_start')) db.exec('ALTER TABLE events ADD COLUMN aw_start TEXT');
  if (!columns.includes('aw_id')) db.exec('ALTER TABLE events ADD COLUMN aw_id TEXT');
  db.exec('CREATE INDEX IF NOT EXISTS idx_events_aw_start ON events(aw_start) WHERE aw_start IS NOT NULL');
  prepareSampling(db);
  return db;
}

function domainOf(url) {
  if (!url) return null;
  try {
    return new URL(url).hostname || null;
  } catch {
    return null;
  }
}

// 两个序列已按起点排序。保留被完全裁空的窗口，才能撤回上次暂计的时间。
export function* activeSegments({ windows, states }) {
  const idle = states.filter((r) => r.e > r.s && r.data.status === 'afk');
  let first = 0;
  for (const win of windows) {
    let cursor = win.s;
    const segments = [];
    while (first < idle.length && idle[first].e <= win.s) first++;
    for (let j = first; j < idle.length && idle[j].s < win.e; j++) {
      const r = idle[j];
      if (r.s - cursor >= 1000) segments.push([cursor, r.s]);
      cursor = Math.max(cursor, r.e);
    }
    if (win.e - cursor >= 1000) segments.push([cursor, win.e]);
    yield { win, segments };
  }
}

function reconcile(db, activity, host) {
  const find = db.prepare(`SELECT id,ts_start FROM events WHERE sync_source='aw' AND host=@host AND
    ((aw_start=@origin AND (aw_id IS @event OR aw_id IS NULL))
      OR (aw_start IS NULL AND exe=@exe AND ts_start>=@origin AND ts_start<@end))`);
  const update =
    db.prepare(`UPDATE events SET ts_end=@to,exe=@exe,app_name=@app,window_title=@title,url_domain=@domain,aw_start=@origin,aw_id=@event
    WHERE id=@id AND (ts_end!=@to OR exe!=@exe OR app_name IS NOT @app OR window_title IS NOT @title OR url_domain IS NOT @domain OR aw_start IS NULL OR aw_id IS NOT @event)`);
  const insert =
    db.prepare(`INSERT INTO events(ts_start,ts_end,exe,app_name,window_title,url_domain,sync_source,host,aw_start,aw_id)
    VALUES(@from,@to,@exe,@app,@title,@domain,'aw',@host,@origin,@event)`);
  const remove = db.prepare("DELETE FROM events WHERE id=? AND sync_source='aw' AND host=?");
  const result = { inserted: 0, updated: 0, removed: 0 };
  for (const { win, segments } of activeSegments(activity)) {
    const app = win.data.app || null;
    const row = {
      host,
      event: win.id == null ? null : String(win.id),
      origin: iso(win.s),
      end: iso(win.e),
      exe: app || 'unknown',
      app,
      title: (win.data.title || '').slice(0, 180),
      domain: domainOf(win.data.url),
    };
    const old = find.all(row);
    for (const [s, e] of segments) {
      const from = iso(s),
        to = iso(e);
      const idx = old.findIndex((r) => r.ts_start === from);
      if (idx < 0) result.inserted += insert.run({ ...row, from, to }).changes;
      else result.updated += update.run({ ...row, to, id: old.splice(idx, 1)[0].id }).changes;
    }
    // 仅移除本机本次明确读到的窗口所对应的过时片段。上游未返回的历史原样保留。
    for (const r of old) result.removed += remove.run(r.id, host).changes;
  }
  return result;
}

export async function runSync({ db, host = hostName, now = Date.now(), read = readActivity } = {}) {
  const state = db.prepare('SELECT value FROM sync_state WHERE key=?');
  const previous = state.get('reconciled_until')?.value;
  const previousTime = Date.parse(previous);
  // 旧版 last_end 跳过了仍在续写的记录，升级时从本机最早的存量记录重放。
  // 常规每轮回看半小时，跨 UTC 日期再复查最近 48 小时，断线时从上次进度继续。
  let start;
  const lastWindow = Date.parse(state.get('last_end')?.value);
  if (previous && (!Number.isFinite(previousTime) || previousTime > now))
    throw Error('同步进度晚于系统时间或无效，已保留原记录。');
  if (!previous || !Number.isFinite(lastWindow) || state.get('coverage_version')?.value !== '2') {
    const first = db
      .prepare("SELECT MIN(ts_start) AS first FROM events WHERE host=? AND sync_source='aw'")
      .get(host).first;
    start = Math.min(now - 48 * hour, first ? Date.parse(first) - 1000 : now);
  } else {
    // AW 在长时间断开后可能把排队的窗口补回更早的时间。空结果不能越过上次看到的事件。
    start = Math.min(previousTime, lastWindow) - hour / 2;
    if (previous.slice(0, 10) !== iso(now).slice(0, 10)) start = Math.min(start, now - 48 * hour);
  }
  const retry = Date.parse(state.get('retry_from')?.value);
  if (Number.isFinite(retry)) start = Math.min(start, retry - 1);
  const activity = await read(start, now);
  const priorCutoff = state.get('confirmed_until')?.value;
  // 查询截止和数据截止分开保存。采集器停更时，不能把请求时间当作最新心跳。
  const measured = activity.through === null ? null : iso(activity.through ?? now);
  if (priorCutoff && measured && measured < priorCutoff && activity.pending)
    throw Error('空闲状态落后于已确认的记录，等待下次同步。');
  const at = !measured || priorCutoff > measured ? (priorCutoff ?? null) : measured;
  const commit = db.transaction(() => {
    // 若并行同步已抢先提交，不能用旧快照覆盖新结果。
    if (state.get('reconciled_until')?.value !== previous) throw Error('已有另一轮同步完成，请重试。');
    const result = reconcile(db, activity, host);
    if (measured && at === measured) storeSampling(db, host, start, activity);
    const put = db.prepare('INSERT OR REPLACE INTO sync_state(key,value) VALUES(?,?)');
    put.run('reconciled_until', iso(now));
    put.run('coverage_version', '2');
    if (at) put.run('confirmed_until', at);
    if (activity.retryFrom != null) put.run('retry_from', iso(activity.retryFrom));
    else db.prepare("DELETE FROM sync_state WHERE key='retry_from'").run();
    if (activity.windows.length)
      put.run('last_end', iso(activity.windows.reduce((e, win) => Math.max(e, win.e), -Infinity)));
    return {
      ...result,
      at,
      missing: activity.missing || 0,
      pending: !!activity.pending,
      stale: !measured || now - Date.parse(measured) > syncInterval,
    };
  });
  return commit.immediate();
}

if (process.argv[1] && path.resolve(process.argv[1]) === file) {
  const db = openDb();
  try {
    const result = await runSync({ db });
    console.log('新增', result.inserted, '段，更新', result.updated, '段，撤回', result.removed, '段。');
    if (result.missing) console.warn('缺少空闲状态，保留历史记录', result.missing, '段。');
  } catch (error) {
    console.error('同步失败', error.message);
    process.exitCode = 1;
  } finally {
    db.close();
  }
}
