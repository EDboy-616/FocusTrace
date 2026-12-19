#!/usr/bin/env node
// aw-importer · ActivityWatch → TimeTrace events 同步
// 读 AW 本地 API（window + afk 两桶），按口径转换后落 TimeTrace 自己的 SQLite。
// 口径：AW 的 afk:not-afk 事件划掉空闲段；窗口事件与 afk 区间求交，交出的块记为有效屏显。
//
// 双模式：既可手动跑（node sync.mjs，跑完即退），也被 live.mjs 内嵌为每 5 分钟定时任务。
// 导出 runSync 与共享 db，live.mjs import 本文件。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AW_BASE = process.env.AW_BASE || 'http://localhost:5600';
const DB_PATH = path.join(__dirname, '..', '..', 'data', 'events.db');

// aw-server（Flask）用 /api/1，aw-server-rust 用 /api/0——探测一次
export let API = '/api/0';
export async function detectApi(base = AW_BASE) {
  for (const p of ['/api/0', '/api/1']) {
    try {
      const r = await fetch(new URL(p + '/info', base));
      if (r.ok) { API = p; return true; }
    } catch { /* try next */ }
  }
  return false;
}

export const db = Database(fs.existsSync(DB_PATH) ? DB_PATH : (fs.mkdirSync(path.dirname(DB_PATH), { recursive: true }), DB_PATH));
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  ts_start TEXT NOT NULL,
  ts_end TEXT NOT NULL,
  exe TEXT NOT NULL,
  app_name TEXT,
  window_title TEXT,
  url_domain TEXT,
  sync_source TEXT NOT NULL DEFAULT 'aw',
  host TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_events_start ON events(ts_start);
CREATE TABLE IF NOT EXISTS sync_state (key TEXT PRIMARY KEY, value TEXT);
`);

// ---------- AW API ----------
async function aw(path_, params) {
  const url = new URL(API + path_, AW_BASE);
  if (params) url.search = new URLSearchParams(params).toString();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`AW ${res.status} ${path_}`);
  return res.json();
}

async function getEvents(bucketId, sinceISO) {
  const evts = await aw(`/buckets/${encodeURIComponent(bucketId)}/events`, { limit: 10000 });
  return evts.filter(e => !sinceISO || e.timestamp >= sinceISO);
}

// ---------- 转换 ----------
// 窗口事件与 afk 区间求交：_afk 段被裁掉，剩下的片段才是有效屏显
function overlaps(afkRanges, s, e) {
  let cuts = [{ s, e }];
  for (const r of afkRanges) {
    const next = [];
    for (const c of cuts) {
      if (r.e <= c.s || r.s >= c.e) { next.push(c); continue; }
      if (r.s > c.s) next.push({ s: c.s, e: r.s });
      if (r.e < c.e) next.push({ s: r.e, e: c.e });
    }
    cuts = next;
  }
  return cuts;
}

function domainOf(url) {
  if (!url) return null;
  try { return new URL(url).hostname || null; } catch { return null; }
}

export async function runSync({ quiet = false } = {}) {
  if (!(await detectApi())) throw new Error('AW API 不可达（' + AW_BASE + '）——先启动 aw-qt / aw-server。');
  const buckets = await aw('/buckets/');
  const winId = Object.keys(buckets).find(k => k.startsWith('aw-watcher-window'));
  const afkId = Object.keys(buckets).find(k => k.startsWith('aw-watcher-afk'));
  if (!winId) throw new Error('未找到 aw-watcher-window 桶——watcher 在运行吗？');

  const last = db.prepare(`SELECT value FROM sync_state WHERE key='last_end'`).get()?.value;
  let sinceISO = last;
  if (!sinceISO) {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 1);
    sinceISO = d.toISOString();
  }

  const winEvents = (await getEvents(winId, sinceISO)).reverse();
  if (!winEvents.length) {
    if (!quiet) console.log('无新窗口事件。');
    return { inserted: 0 };
  }

  let afkRanges = [];
  if (afkId) {
    const afkEvents = (await getEvents(afkId, sinceISO)).reverse();
    for (const e of afkEvents) {
      if (e.data?.status === 'not-afk') continue;
      afkRanges.push({ s: new Date(e.timestamp).getTime(), e: new Date(e.timestamp).getTime() + (e.duration || 0) * 1000 });
    }
  }

  const inserts = [];
  const HOST = process.env.COMPUTERNAME || 'unknown-host';
  for (const ev of winEvents) {
    const s = new Date(ev.timestamp).getTime();
    const dur = (ev.duration || 0) * 1000;
    if (dur < 500) continue; // AW 心跳碎片
    const e = s + dur;
    for (const p of overlaps(afkRanges, s, e)) {
      if (p.e - p.s < 1000) continue; // <1s 不记
      inserts.push({
        ts_start: new Date(p.s).toISOString(),
        ts_end: new Date(p.e).toISOString(),
        exe: ev.data?.app || 'unknown',
        app_name: ev.data?.app || null,
        window_title: (ev.data?.title || '').slice(0, 180),
        url_domain: domainOf(ev.data?.url),
        host: HOST,
      });
    }
  }

  // 跨零点切块 + 同 (start) 幂等去重
  const tx = db.transaction(() => {
    const stmt = db.prepare(`INSERT INTO events (ts_start, ts_end, exe, app_name, window_title, url_domain, sync_source, host) VALUES (@ts_start, @ts_end, @exe, @app_name, @window_title, @url_domain, 'aw', @host)`);
    let n = 0;
    for (const r of inserts) {
      const s = new Date(r.ts_start).getTime(), e = new Date(r.ts_end).getTime();
      let cs = s;
      while (cs < e) {
        const dayEnd = new Date(cs); dayEnd.setHours(24, 0, 0, 0);
        const ce = Math.min(e, dayEnd.getTime());
        const row = { ...r, ts_start: new Date(cs).toISOString(), ts_end: new Date(ce).toISOString() };
        const exists = db.prepare(`SELECT 1 FROM events WHERE ts_start=? AND exe=? LIMIT 1`).get(row.ts_start, row.exe);
        if (!exists) { stmt.run(row); n++; }
        cs = ce;
      }
    }
    return n;
  });
  const inserted = tx();

  const maxEnd = winEvents.reduce((m, e) => Math.max(m, new Date(e.timestamp).getTime() + (e.duration || 0) * 1000), 0);
  db.prepare(`INSERT OR REPLACE INTO sync_state VALUES ('last_end', ?)`).run(new Date(Math.min(maxEnd, Date.now() - 5000)).toISOString());
  if (!quiet) console.log(`入库 ${inserted} 条。DB: ${DB_PATH}`);
  return { inserted };
}

// 手动执行入口：node sync.mjs
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  runSync().catch(err => { console.error('同步失败：', err.message); process.exit(1); });
}
