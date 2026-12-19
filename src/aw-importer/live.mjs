#!/usr/bin/env node
// live.mjs · 本地实时小服务：把 AW 实时事件流和今日聚合喂给速览页
// 端口 5175，只监听 127.0.0.1，纯本机访问。读取 /design/today-v3.html 时静态返回。
// 用法：node src/aw-importer/live.mjs   （或计划任务开机自启）
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectApi, runSync, db, API } from './sync.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const PORT = 5175;
const AW_BASE = process.env.AW_BASE || 'http://localhost:5600';

const awRunning = await detectApi();
const fmt = s => (s >= 3600 ? `${Math.floor(s/3600)}小时${Math.round(s%3600/60)}分` : s >= 60 ? `${Math.round(s/60)}分钟` : `${s}秒`);

async function awLive() {
  // 当前前台块：window 桶最新事件
  const buckets = Object.values(await (await fetch(new URL(API + '/buckets/', AW_BASE))).json());
  const win = buckets.find(b => b.id.startsWith('aw-watcher-window'));
  const afk = buckets.find(b => b.id.startsWith('aw-watcher-afk'));
  const out = { afk: null, current: null, today: null, recent: [], week: [], awRunning: !!win };
  if (afk) {
    const e = (await (await fetch(new URL(`${API}/buckets/${encodeURIComponent(afk.id)}/events?limit=1`, AW_BASE))).json())[0];
    out.afk = e?.data?.status || null;
  }
  if (win) {
    const evs = (await (await fetch(new URL(`${API}/buckets/${encodeURIComponent(win.id)}/events?limit=2`, AW_BASE))).json()).reverse();
    const cur = evs[evs.length - 1];
    if (cur) {
      const start = new Date(cur.timestamp).getTime();
      out.current = {
        exe: cur.data?.app || '—',
        title: (cur.data?.title || '').slice(0, 60),
        url: cur.data?.url || null,
        since: new Date(start).toISOString(),
        liveSec: Math.max(0, Math.round((Date.now() - start) / 1000)),
      };
    }
    // 今日实时聚合：直接从 AW 拉 24h 窗口事件，按 exe 聚合（实时版，不经 5 分钟同步延迟）
    const dayStart = new Date(); dayStart.setHours(0,0,0,0);
    const url = new URL(`${API}/buckets/${encodeURIComponent(win.id)}/events`, AW_BASE);
    url.search = new URLSearchParams({ limit: 3000, start: dayStart.toISOString() });
    const day = await (await fetch(url)).json();
    const map = new Map(); let total = 0; let blocks = 0;
    let prev = null;
    for (const e of day) {
      const s = e.duration || 0;
      if (s < 1) continue;
      const k = e.data?.app || 'unknown';
      map.set(k, (map.get(k) || 0) + s);
      total += s; blocks++;
    }
    out.today = { totalSec: Math.round(total), totalLabel: fmt(Math.round(total)), blocks, apps: [...map.entries()].sort((a,b)=>b[1]-a[1]).slice(0,8).map(([exe,sec])=>({ exe, sec: Math.round(sec), label: fmt(Math.round(sec)), pct: total?Math.round(sec*100/total):0 })) };
    // AW 事件流按时间倒序返回（最新在前）：取头部 8 条才是「最近」；时刻转本机时区
    out.recent = day.slice(0, 8).map(e => {
      const t = new Date(e.timestamp);
      const p = n => String(n).padStart(2, '0');
      return { time: `${p(t.getHours())}:${p(t.getMinutes())}:${p(t.getSeconds())}`, exe: e.data?.app||'—', title: (e.data?.title||'').slice(0,44), sec: Math.round(e.duration||0) };
    });
  }
  // 7 天（来自我们自己的库，有 afk 裁剪——历史准）
  try {
    out.week = db.prepare(`SELECT substr(ts_start,1,10) d, SUM(julianday(ts_end)-julianday(ts_start))*86400 s FROM events WHERE ts_start >= datetime('now','-7 days') GROUP BY d ORDER BY d`).all().map(w => ({ date: w.d, hours: +(w.s/3600).toFixed(1) }));
  } catch {}
  return out;
}

const MIME = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript' };

// 内嵌定时同步：每 5 分钟把 AW 数据抄进自己的库（取代独立的 TimeTrace-aw-sync 计划任务）
let lastSync = { at: null, ok: null };
async function syncTick() {
  try { await runSync({ quiet: true }); lastSync = { at: new Date().toISOString(), ok: true }; }
  catch { lastSync = { at: new Date().toISOString(), ok: false }; }
}
await syncTick();
setInterval(syncTick, 5 * 60 * 1000);
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (u.pathname === '/api/live') {
    try {
      const data = await awLive();
      data.sync = lastSync;
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    } catch (e) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message, awRunning: false }));
    }
    return;
  }
  // 静态：根目录白名单文件
  const safe = path.normalize(u.pathname).replace(/^([/\\])+/, '');
  const file = path.join(ROOT, safe);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404); res.end('not found'); return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`时迹实时服务 → http://localhost:${PORT}/design/today-v3.html`));
