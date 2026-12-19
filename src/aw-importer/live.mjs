#!/usr/bin/env node
// 只监听本机。单日页使用时迹快照，旧版实时页额外读取 AW 的当前窗口。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, runSync, activeSegments } from './sync.mjs';
import { currentStart, readActivity, syncInterval, watchers } from './source.mjs';
import { dayBounds, localDate } from './calendar.mjs';
import { dayData, weekData } from './day.mjs';
import { foreground } from './timeline.mjs';
import { createIconLookup } from '../app-icons/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const PORT = 5175;
const db = openDb();
const iconsForDay = createIconLookup();
const fmt = (s) =>
  s < 60
    ? s + '秒'
    : s < 3600
      ? Math.round(s / 60) + '分钟'
      : Math.floor(Math.round(s / 60) / 60) + '小时' + (Math.round(s / 60) % 60) + '分';

async function awLive(timeZone) {
  const now = Date.now();
  const { startMs } = dayBounds(localDate(now, timeZone), timeZone);
  const buckets = await watchers();
  const [activity, [current], [status]] = await Promise.all([
    readActivity(startMs, now, buckets),
    buckets[0]({ limit: 1 }),
    buckets[1]({ limit: 1 }),
  ]);
  const apps = new Map();
  let total = 0,
    blocks = 0;
  const rows = [];
  for (const { win, segments } of activeSegments(activity)) {
    for (const [s, e] of segments) rows.push({ s, e, exe: win.data.app || 'unknown' });
  }
  for (const { s, e, exe } of foreground(rows.sort((a, b) => a.s - b.s))) {
    const ms = Math.min(now, e) - Math.max(startMs, s);
    if (ms <= 0) continue;
    apps.set(exe, (apps.get(exe) || 0) + ms);
    total += ms;
    blocks++;
  }
  const start = currentStart(current, status, startMs, now);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  return {
    awRunning: true,
    afk: status?.data.status || null,
    current:
      start !== null
        ? {
            exe: current.data.app || '—',
            title: (current.data.title || '').slice(0, 60),
            url: current.data.url || null,
            since: new Date(start).toISOString(),
            liveSec: Math.max(0, Math.round((now - start) / 1000)),
          }
        : null,
    today: {
      totalSec: Math.round(total / 1000),
      totalLabel: fmt(Math.round(total / 1000)),
      blocks,
      apps: [...apps]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([exe, ms]) => ({
          exe,
          sec: Math.round(ms / 1000),
          label: fmt(Math.round(ms / 1000)),
          pct: Math.round((100 * ms) / total),
        })),
    },
    recent: activity.windows
      .slice(-8)
      .reverse()
      .map(({ s, e, data }) => ({
        time: time.format(Math.max(s, startMs)),
        exe: data.app || '—',
        title: (data.title || '').slice(0, 44),
        sec: Math.round((e - Math.max(startMs, s)) / 1000),
      })),
    week: weekData(db, now, timeZone),
  };
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// 重启时即使 AW 离线，也沿用事务保存的已确认截止时间。
let lastSync = {
  at: db.prepare("SELECT value FROM sync_state WHERE key='confirmed_until'").get()?.value ?? null,
  ok: null,
};
let syncing = false;
async function syncTick() {
  if (syncing) return;
  syncing = true;
  try {
    const { at, missing, stale, pending } = await runSync({ db });
    lastSync = { at, ok: !missing && !stale, missing, stale, pending };
  } catch (error) {
    lastSync = { at: lastSync.at, ok: false };
    console.warn('同步失败', error.message);
  } finally {
    syncing = false;
    // 即使网页未打开或 AW 暂时离线，也可利用时迹已有记录自动补取图标。
    void iconsForDay.warm(db);
  }
}
await syncTick();
setInterval(syncTick, syncInterval);
http
  .createServer(async (req, res) => {
    const origin = 'http://' + req.headers.host;
    if (
      !['localhost', '127.0.0.1'].some((h) => req.headers.host === h + ':' + PORT) ||
      (req.headers.origin && req.headers.origin !== origin) ||
      (req.headers['sec-fetch-site'] === 'cross-site' && req.headers['sec-fetch-mode'] !== 'navigate')
    ) {
      res.writeHead(403);
      res.end();
      return;
    }
    let u;
    try {
      u = new URL(req.url, origin);
    } catch {
      res.writeHead(400);
      res.end();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Frame-Options', 'DENY');
    if (u.pathname === '/api/apps') {
      try {
        const bounds = dayBounds(u.searchParams.get('date'), u.searchParams.get('tz') ?? undefined);
        if (u.searchParams.get('since') === String(iconsForDay.revision)) {
          res.writeHead(204);
          res.end();
          return;
        }
        const apps = await iconsForDay(db, bounds);
        if (iconsForDay.warming) res.setHeader('X-Icons-Pending', '1');
        res.setHeader('X-Icons-Revision', iconsForDay.revision);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(apps));
      } catch (error) {
        res.writeHead(error instanceof RangeError ? 400 : 500);
        res.end();
      }
      return;
    }
    if (u.pathname === '/api/day') {
      try {
        const data = dayData(
          db,
          u.searchParams.get('date'),
          u.searchParams.get('tz') ?? undefined,
          u.searchParams.get('titles') === '1',
        );
        data.sync = lastSync;
        data.appIcons = true;
        data.iconRevision = iconsForDay.revision;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data));
      } catch (error) {
        res.writeHead(error instanceof RangeError ? 400 : 500);
        res.end();
      }
      return;
    }
    if (u.pathname === '/api/live') {
      try {
        const data = await awLive(u.searchParams.get('tz') ?? undefined);
        data.sync = lastSync;
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(data));
      } catch (e) {
        res.writeHead(e instanceof RangeError ? 400 : 502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: e.message, awRunning: false }));
      }
      return;
    }
    // 限定页面与资源范围，数据库、仓库和配置不参与静态托管。
    const safe = u.pathname === '/' ? 'design/today-v4.html' : u.pathname.slice(1);
    if (
      !/^(design|reports)\/[\w./-]+$/.test(safe) ||
      safe.includes('..') ||
      !Object.hasOwn(MIME, path.extname(safe))
    ) {
      res.writeHead(404);
      res.end();
      return;
    }
    const file = path.join(ROOT, safe);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  })
  .listen(PORT, '127.0.0.1', () => console.log(`时迹 → http://localhost:${PORT}/design/today-v4.html`));
