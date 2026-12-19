#!/usr/bin/env node
// status.mjs · 从 events.db 生成今日速览 JSON（供 today.html 读取）
// 用法：node src/aw-importer/status.mjs  → 输出 data/status.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, '..', '..', 'data', 'events.db');
const OUT = path.join(__dirname, '..', '..', 'data', 'status.json');
const db = new Database(DB_PATH, { readonly: true });

const sec = (a, b) => Math.round((new Date(b) - new Date(a)) / 1000);
const fmt = s => (s >= 3600 ? `${Math.floor(s / 3600)}小时${Math.round((s % 3600) / 60)}分` : `${Math.max(1, Math.round(s / 60))}分钟`);
const today = new Date(); const y = new Date(Date.now() - 864e5);

const rows = db.prepare(`SELECT ts_start, ts_end, exe, window_title, url_domain, host FROM events WHERE ts_start >= ? ORDER BY ts_start`).all(today.toISOString().slice(0, 10) + 'T00:00:00.000Z');

const todayRows = rows.filter(r => r.host === (process.env.COMPUTERNAME || r.host));
let total = 0;
const byApp = new Map();
for (const r of todayRows) {
  const s = sec(r.ts_start, r.ts_end);
  if (s <= 0) continue;
  total += s;
  const k = r.exe;
  byApp.set(k, (byApp.get(k) || 0) + s);
}
const apps = [...byApp.entries()].sort((a, b) => b[1] - a[1]).map(([exe, s]) => ({ exe, sec: s, pct: total ? Math.round(s * 100 / total) : 0, label: fmt(s) }));
const recent = todayRows.slice(-8).reverse().map(r => ({ time: r.ts_start.slice(11, 16), exe: r.exe, title: (r.window_title || '').slice(0, 44), sec: sec(r.ts_start, r.ts_end) }));

// 最近7天总览（供迷你条形）
const week = db.prepare(`SELECT substr(ts_start,1,10) d, SUM(julianday(ts_end)-julianday(ts_start))*86400 s FROM events WHERE ts_start >= ? GROUP BY d ORDER BY d`).all(y.toISOString().slice(0, 10) + 'T00:00:00.000Z');

const out = {
  generatedAt: new Date().toISOString(),
  host: process.env.COMPUTERNAME,
  running: rows.length > 0,
  today: { totalSec: total, totalLabel: fmt(total), apps, blockCount: todayRows.length },
  recent,
  week: week.map(w => ({ date: w.d, hours: +(w.s / 3600).toFixed(1) })),
};
fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
console.log(`status.json 已生成：今日屏显 ${out.today.totalLabel}，${apps.length} 个应用，${todayRows.length} 个时间块`);
