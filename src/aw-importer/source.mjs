// ActivityWatch 只读接口。查询区间和事件起止在此统一转换为 UTC 毫秒。
import { hostname } from 'node:os';
const iso = (ms) => new Date(ms).toISOString();
const base = process.env.AW_BASE || 'http://127.0.0.1:5600';
export const hostName = process.env.COMPUTERNAME || hostname();

export function localBuckets(buckets, host = hostName) {
  const name = host.toLowerCase();
  return ['window', 'afk'].map((kind) => {
    const prefix = 'aw-watcher-' + kind;
    const canonical = prefix + '_' + name;
    const matches = Object.keys(buckets).filter((id) => {
      const owner = buckets[id].hostname?.toLowerCase();
      if (owner && owner !== name && owner !== 'unknown') return false;
      return id.toLowerCase() === canonical || (owner === name && id.startsWith(prefix + '_'));
    });
    const id = matches.find((v) => v.toLowerCase() === canonical) ?? (matches.length === 1 ? matches[0] : null);
    if (!id) throw Error('无法确定本机 ' + kind + ' 数据桶。');
    return id;
  });
}

async function get(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'error' });
  if (!res.ok) throw Error('ActivityWatch 接口返回 HTTP ' + res.status);
  return res.json();
}

export async function watchers() {
  let api;
  for (const prefix of ['/api/0', '/api/1']) {
    try {
      await get(new URL(prefix + '/info', base));
      api = new URL(prefix + '/buckets/', base);
      break;
    } catch {
      /* 兼容另一版接口 */
    }
  }
  if (!api) throw Error('无法连接本机 ActivityWatch。');
  return localBuckets(await get(api)).map((id) => {
    const url = new URL(encodeURIComponent(id) + '/events', api);
    return (params) => get(url + '?' + new URLSearchParams(params));
  });
}

// AW 会裁掉请求区间外的时间。分页和回看时要按原事件 ID 拼回被切开的窗口。
export async function readRange(request, start, end, { includeStart = false, limit = 10000 } = {}) {
  const byId = new Map();
  function collect(rows) {
    for (const row of rows) {
      const s = Date.parse(row.timestamp),
        e = Math.trunc(s + row.duration * 1000);
      if (
        row.id == null ||
        !Number.isFinite(s) ||
        !Number.isFinite(row.duration) ||
        row.duration < 0 ||
        !Number.isSafeInteger(e) ||
        !row.data
      )
        throw Error('ActivityWatch 返回的记录不完整。');
      const prior = byId.get(row.id);
      if (prior) {
        prior.s = Math.min(prior.s, s);
        prior.e = Math.max(prior.e, e);
      } else byId.set(row.id, { s, e, data: row.data });
    }
  }
  async function page(lo, hi) {
    const batch = await request({ limit, start: iso(lo), end: iso(hi) });
    if (!Array.isArray(batch)) throw Error('无效的事件列表。');
    if (batch.length < limit) return collect(batch);
    if (hi - lo <= 1) throw Error('单毫秒内事件数达到上限，终止不完整的同步。');
    const mid = lo + Math.floor((hi - lo) / 2);
    await page(lo, mid);
    await page(mid, hi);
  }
  if (end <= start) return [];
  await page(start, end);
  if (includeStart && [...byId.values()].some((r) => r.s === start)) {
    const prior = await request({ limit: 1, end: iso(start) });
    collect(prior.filter((row) => byId.has(row.id)));
  }
  return [...byId.values()].filter((r) => r.e > start && r.s < end).sort((a, b) => a.s - b.s);
}

export async function readActivity(start, end, buckets) {
  const [window, afk] = buckets ?? (await watchers());
  const windows = await readRange(window, start, end, { includeStart: true });
  const states = await readRange(afk, Math.min(start, windows[0]?.s ?? start), end);
  for (const { data } of states) if (!['afk', 'not-afk'].includes(data.status)) throw Error('无法识别空闲记录。');
  if (windows.length && !states.length) throw Error('该区间缺少空闲记录，保留上次的同步结果。');
  // 最后一个状态之后的窗口仍可由下一次心跳修正。历史区间若完全没有状态，
  // 保留库中已有片段，避免把曾扣除的空闲重新记作使用时间。
  let index = 0;
  const verified = windows.filter((win) => {
    while (index < states.length && states[index].e <= win.s) index++;
    return index === states.length || states[index].s < win.e;
  });
  return { windows: verified, states, missing: windows.length - verified.length };
}
