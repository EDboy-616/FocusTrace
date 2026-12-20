import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { hostname, userInfo } from 'node:os';
import { fileURLToPath } from 'node:url';
import { hostName } from '../aw-importer/source.mjs';

export const helper = fileURLToPath(
  new URL('../../node_modules/.cache/timetrace/WindowsIcons.exe', import.meta.url),
);
const minute = 60_000;

function executable(value) {
  if (typeof value !== 'string') return null;
  // AW 正常返回文件名。即使收到完整路径，也只传递基名，绝不按记录里的路径打开文件。
  const base = value.split(/[\\/]/).at(-1);
  if (
    !base ||
    base.length > 255 ||
    !/^[^<>:"/\\|?*\x00-\x1f]+\.exe$/i.test(base) ||
    /^(?:aw-|activitywatch|con\.|nul\.|prn\.|aux\.|(?:com|lpt)\d\.)/i.test(base)
  )
    return null;
  return base.toLowerCase();
}

export function extract(exes, executablePath = helper) {
  if (process.platform !== 'win32') return [];
  return new Promise((resolve, reject) => {
    const child = execFile(
      executablePath,
      [],
      { windowsHide: true, timeout: 10000, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return reject(err);
        try {
          resolve(JSON.parse(stdout));
        } catch (error) {
          reject(error);
        }
      },
    );
    child.stdin.on('error', reject);
    child.stdin.end(JSON.stringify(exes));
  });
}

const batchSize = 96;
const hour = minute * 60;
const day = 24 * hour;

function sanitize({ exe, name, png, background }) {
  if (typeof png !== 'string' || png.length > 40000 || !/^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(png)) return null;
  return {
    exe,
    name: typeof name === 'string' && name.length <= 80 && !/[<>/\\:\x00-\x1f]/.test(name) ? name.trim() : '',
    png,
    background: ['light', 'dark'].includes(background) ? background : '',
  };
}

// 只在时迹库保存应用基名、图标和重试状态。即使数据库换了机器或用户，也不能混用同名应用。
function iconStore(db, host) {
  const scope = createHash('sha256')
    .update(JSON.stringify([host, hostname(), process.env.USERDOMAIN, userInfo().username]))
    .digest('hex');
  db.exec(`CREATE TABLE IF NOT EXISTS app_icons (
    scope TEXT NOT NULL, exe TEXT NOT NULL, seen INTEGER NOT NULL, checked INTEGER,
    retry INTEGER NOT NULL DEFAULT 0, failures INTEGER NOT NULL DEFAULT 0,
    name TEXT, png TEXT, background TEXT, PRIMARY KEY(scope,exe)
  )`);
  const remember = db.prepare(`INSERT INTO app_icons(scope,exe,seen) VALUES(?,?,?)
    ON CONFLICT(scope,exe) DO UPDATE SET seen=excluded.seen,
      retry=min(retry,COALESCE(checked + CASE WHEN failures>0 THEN ${5 * minute} ELSE ${hour} END,0))
    WHERE excluded.seen>seen`);
  const record = db.transaction((rows) => {
    const keys = new Set();
    for (const row of rows) {
      const exe = executable(row.exe);
      const seen = Date.parse(row.latest);
      if (!exe || keys.has(exe) || !Number.isFinite(seen)) continue;
      keys.add(exe);
      remember.run(scope, exe, seen);
    }
    return keys;
  });
  let lastScan,
    lastId = 0;
  function discover(now) {
    // 首次回查存量。之后只读新增 ID 和最近续写的心跳，避免每五分钟遍历整个事件库。
    const maxId = db.prepare('SELECT MAX(id) FROM events').pluck().get() ?? 0;
    const incremental = lastScan != null && now >= lastScan && maxId >= lastId;
    const params = incremental ? [lastId, new Date(lastScan - 5 * minute).toISOString()] : [];
    const rows = db
      .prepare(
        `SELECT exe,MAX(ts_end) latest FROM events WHERE sync_source='aw' AND host IN (?, '')
      ${incremental ? 'AND (id>? OR ts_end>=?)' : ''} GROUP BY exe ORDER BY latest DESC`,
      )
      .all(host, ...params);
    record(rows);
    lastId = maxId;
    lastScan = now;
  }
  function selected({ prevStartMs, endMs }) {
    return record(
      db
        .prepare(
          `SELECT exe,MAX(ts_end) latest FROM events WHERE sync_source='aw' AND host IN (?, '')
      AND ts_end>? AND ts_start<? GROUP BY exe ORDER BY latest DESC`,
        )
        .all(host, new Date(prevStartMs).toISOString(), new Date(endMs).toISOString()),
    );
  }
  const get = db.prepare('SELECT exe,name,png,background FROM app_icons WHERE scope=? AND exe=?');
  const read = (keys) => [...keys].map((exe) => sanitize(get.get(scope, exe) ?? {})).filter(Boolean);
  function due(keys, now) {
    const result = [];
    const rows = db
      .prepare(
        `SELECT exe,failures FROM app_icons WHERE scope=?
      AND (retry<=? OR checked>? OR (failures=0 AND checked<=?))
      ORDER BY checked IS NULL DESC, seen DESC, retry, exe`,
      )
      .iterate(scope, now, now, now - (keys ? hour : day));
    for (const row of rows) {
      if ((keys && !keys.has(row.exe)) || executable(row.exe) !== row.exe) continue;
      result.push(row);
      if (result.length === batchSize) break;
    }
    return result;
  }
  const update = db.prepare(`UPDATE app_icons SET name=?,png=?,background=?,checked=?,retry=?,failures=0
    WHERE scope=? AND exe=?`);
  const failed = db.prepare(`UPDATE app_icons SET checked=?,retry=?,failures=failures+1 WHERE scope=? AND exe=?`);
  const save = db.transaction((rows, found, now) => {
    let changed = false;
    for (const { exe, failures } of rows) {
      const item = found.get(exe);
      if (item) {
        const old = get.get(scope, exe);
        changed ||= old.png !== item.png || old.name !== item.name || old.background !== item.background;
        update.run(item.name, item.png, item.background, now, now + day, scope, exe);
      } else {
        // 未安装或权限不足时逐步拉长间隔，保留上次成功结果。再次使用会提前重试。
        // 多次未命中后分散到不同同步轮次，避免旧应用与重装后新应用集中争用同一批次。
        const spread = failures < 2 ? 0 : createHash('sha256').update(exe).digest()[0] % 4;
        const delay = Math.min(day, 5 * minute * (2 ** Math.min(failures, 9) + spread));
        failed.run(now, now + delay, scope, exe);
      }
    }
    return changed;
  });
  return { discover, selected, due, save, read };
}

export function createIconLookup(resolve = extract, now = Date.now) {
  const stores = new WeakMap();
  let active,
    revision = 0;
  function store(db, host) {
    if (!stores.has(db)) stores.set(db, new Map());
    const byHost = stores.get(db);
    if (!byHost.has(host)) byHost.set(host, iconStore(db, host));
    return byHost.get(host);
  }
  async function batch(cache, rows) {
    const started = now();
    const found = new Map();
    const exes = rows.map((row) => row.exe);
    try {
      for (const entry of await resolve(exes)) {
        if (!entry || !exes.includes(entry.exe)) continue;
        const icon = sanitize(entry);
        if (icon) found.set(entry.exe, icon);
      }
    } catch {
      // 缺少本机助手或超时均按未命中重试。
    }
    if (cache.save(rows, found, started)) revision++;
  }
  // 每轮至多一个进程。页面在后台补图时直接读旧缓存，下一次轮询通过 revision 看到更新。
  async function refresh(cache, keys) {
    while (active) {
      if (active.background && keys) return;
      await active.promise;
    }
    const rows = cache.due(keys, now());
    if (!rows.length) return;
    active = { background: !keys, promise: batch(cache, rows) };
    try {
      await active.promise;
    } finally {
      active = null;
    }
  }
  async function lookup(db, bounds, host = hostName) {
    try {
      const cache = store(db, host);
      const keys = cache.selected(bounds);
      await refresh(cache, keys);
      return cache.read(keys);
    } catch {
      return [];
    }
  }
  lookup.warm = async (db, host = hostName) => {
    try {
      const cache = store(db, host);
      cache.discover(now());
      await refresh(cache);
    } catch {
      // 缓存异常不应中断时长同步。
    }
  };
  Object.defineProperty(lookup, 'revision', { get: () => revision });
  Object.defineProperty(lookup, 'warming', { get: () => !!active?.background });
  return lookup;
}
