// ActivityWatch 只读接口。查询区间和事件起止在此统一转换为 UTC 毫秒。
import { get as httpGet } from 'node:http';
import { get as httpsGet } from 'node:https';
import { json } from 'node:stream/consumers';
import { hostname } from 'node:os';
const iso = (ms) => new Date(ms).toISOString();
const base = process.env.AW_BASE || 'http://127.0.0.1:5600';
export const hostName = process.env.COMPUTERNAME || hostname();
export const syncInterval = 5 * 60 * 1000;

export function localBuckets(buckets, host = hostName, partial = false) {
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
    if (!id && !partial) throw Error('无法确定本机 ' + kind + ' 数据桶。');
    return id;
  });
}

async function get(url, signal = AbortSignal.timeout(15000), headers) {
  // 每次无窗口同步都是新进程。直接读取本机 JSON 流，避免反复初始化 Fetch。
  // 原生 GET 不跟随重定向。中断响应会使 json 拒绝，不能提交半截记录。
  const target = new URL(url);
  const request = target.protocol === 'https:' ? httpsGet : httpGet;
  return new Promise((resolve, reject) => {
    request(target, { signal, headers }, res => {
      const status = res.statusCode;
      if (status >= 200 && status < 300) return resolve(json(res));
      res.destroy();
      reject(Object.assign(Error('ActivityWatch 接口返回 HTTP ' + status), {status}));
    }).on('error', reject);
  });
}

// 探测和同步共用身份检查。未知服务、重定向或授权错误不得继续查询事件。
export async function connect(signal, address = base, checking = false) {
  const local = new URL(address);
  if (!['127.0.0.1','localhost','[::1]'].includes(local.hostname) ||
      !['http:','https:'].includes(local.protocol) || local.username || local.password)
    throw Error('ActivityWatch 只允许使用本机回环地址。');
  for (const prefix of ['/api/0', '/api/1']) {
    try {
      const info = await get(new URL(prefix + '/info', local), signal, checking ? {'X-FocusTrace-Check':'1'} : undefined);
      if (!/^v?\d+\.\d+(?:\.\d+)?[\w.-]*$/.test(info?.version) ||
          typeof info.hostname !== 'string' || !(typeof info.testing === 'boolean' || info.device_id))
        throw SyntaxError();
      return { api:new URL(prefix + '/buckets/', local), version:info.version };
    } catch (error) {
      signal?.throwIfAborted();
      if (error.status === 404 && prefix === '/api/0') continue;
      const reason = [401,403].includes(error.status) ? 'denied' :
        error instanceof SyntaxError || error.status === 404 || (error.status >= 300 && error.status < 400) ? 'unknown' :
        error.code === 'ECONNREFUSED' ? 'offline' : 'unavailable';
      throw Object.assign(Error('无法连接本机 ActivityWatch。'), {reason});
    }
  }
}

export async function watchers(signal, connection, partial = false) {
  const { api } = connection ?? await connect(signal);
  return localBuckets(await get(api, signal), hostName, partial).map(id => {
    if (!id) return null;
    const url = new URL(encodeURIComponent(id) + '/events', api);
    return params => get(url + '?' + new URLSearchParams(params), signal);
  });
}

export async function inspectService(address, signal, details) {
  const connection = await connect(signal, address, true);
  const result = { state:'online', version:connection.version };
  if (details) {
    const buckets = await watchers(signal, connection, true);
    const times = await Promise.all(buckets.map(async read => {
      if (!read) return 'missing';
      const rows = await read({limit:1});
      if (!Array.isArray(rows)) throw Error('无效的记录');
      if (!rows.length) return 'empty';
      const time = Date.parse(rows[0].timestamp) + Math.floor(rows[0].duration * 1000);
      return Number.isSafeInteger(time) ? time : 'invalid';
    }));
    [result.window, result.afk] = times;
  }
  return result;
}

// AW 会裁掉请求区间外的时间。分页和回看时要按原事件 ID 拼回被切开的窗口。
export async function readRange(
  request,
  start,
  end,
  { includeStart = false, includePoints = false, limit = 10000 } = {},
) {
  const validMs = (ms) => Number.isSafeInteger(ms) && Math.abs(ms) <= 8.64e15;
  if (!validMs(start) || !validMs(end) || !Number.isSafeInteger(limit) || limit < 1)
    throw RangeError('无效的事件查询范围或分页上限。');
  if (end <= start) return [];
  const byId = new Map();
  // 拒绝缺时区的本地时间和 Date.parse 会自动顺延的无效日期。
  const timestamp = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/i;
  function parse(row) {
    if (
      !row ||
      !(Number.isSafeInteger(row.id) || (typeof row.id === 'string' && row.id.trim())) ||
      typeof row.timestamp !== 'string' ||
      !timestamp.test(row.timestamp) ||
      !Number.isFinite(row.duration) ||
      row.duration < 0 ||
      !row.data
    )
      throw Error('ActivityWatch 返回的记录不完整。');
    const s = Date.parse(row.timestamp);
    // Date.parse 只保留起点的整数毫秒。先合并微秒余量和持续时间，
    // 再取整，避免把跨过毫秒边界的终点提前一毫秒。
    const fraction = /\.(\d{3})(\d+)/.exec(row.timestamp);
    const subMs = fraction ? Number('0.' + fraction[2]) : 0;
    const e = s + Math.floor(subMs + row.duration * 1000 + 1e-9);
    const date = row.timestamp.slice(0, 10);
    if (!validMs(s) || !validMs(e) || (date.slice(-2) > '28' && iso(Date.parse(date)).slice(0, 10) !== date))
      throw Error('ActivityWatch 返回的事件时间无效。');
    return Object.defineProperty({ s, e, data: row.data }, 'id', { value: row.id });
  }
  function collect(rows) {
    for (const row of rows) {
      // 单次心跳可以是零长。只把查询内部的点保留为相邻采样证据，
      // 边界处的零长切片无法和恰在此时结束的旧事件区分。
      if (row.e <= row.s && !(includePoints && row.s > start && row.s < end)) continue;
      const prior = byId.get(row.id);
      if (prior) {
        prior.s = Math.min(prior.s, row.s);
        prior.e = Math.max(prior.e, row.e);
      } else byId.set(row.id, row);
    }
  }
  async function fetchPage(params) {
    const batch = await request(params);
    if (!Array.isArray(batch)) throw Error('无效的事件列表。');
    return batch;
  }
  async function page(lo, hi) {
    const batch = await fetchPage({ limit, start: iso(lo), end: iso(hi) });
    // 上限按原始响应判断，不能先丢掉零长度切片。
    if (batch.length < limit) return collect(batch.map(parse));
    if (hi - lo <= 1) throw Error('单毫秒内事件数达到上限，终止不完整的同步。');
    const mid = lo + Math.floor((hi - lo) / 2);
    await page(lo, mid);
    await page(mid, hi);
  }
  await page(start, end);
  if (includeStart) {
    const pending = new Set([...byId.values()].filter((r) => r.s === start).map((r) => r.id));
    const max = 10000;
    for (let n = 1; pending.size; n = Math.min(n * 2, max)) {
      const prior = await fetchPage({ limit: n, end: iso(start) });
      // 有些版本在事件恰从查询终点开始时返回零长切片。ID 已确认，保留正向读取的记录。
      collect(prior.map(parse).filter((r) => pending.delete(r.id)));
      if (!pending.size || (n === 1 && !prior.length)) break;
      if (n === 1) {
        // 若接口不返回零长切片，用前一毫秒区分新窗口与被其他窗口遮住的跨界窗口。
        const edge = await fetchPage({ limit: max, start: iso(start - 1), end: iso(start) });
        if (edge.length < max) {
          const crossing = new Set(
            edge
              .map(parse)
              .filter((r) => r.s < start)
              .map((r) => r.id),
          );
          for (const id of pending) if (!crossing.has(id)) pending.delete(id);
        }
      }
      if (pending.size && (n === max || prior.length < n))
        throw Error('无法确定跨界事件的原始起点，终止不完整的同步。');
    }
  }
  return [...byId.values()]
    .filter((r) => r.e > start && r.s < end)
    .map((r) => {
      if (!includeStart) r.s = Math.max(start, r.s);
      r.e = Math.min(end, r.e);
      return r;
    })
    .sort((a, b) => a.s - b.s || String(a.id).localeCompare(String(b.id), 'en', { numeric: true }));
}

export async function readActivity(start, end, buckets, onGap) {
  const [window, afk] = buckets ?? (await watchers());
  const samples = await readRange(window, start, end, { includeStart: true, includePoints: true });
  const windows = samples.filter((r) => r.e > r.s);
  const states = await readRange(afk, Math.min(start, windows[0]?.s ?? start), end);
  for (const { data } of states) if (!['afk', 'not-afk'].includes(data.status)) throw Error('无法识别空闲记录。');
  if (windows.length && !states.length) throw Error('该区间缺少空闲记录，保留上次的同步结果。');
  // 状态切换时两端可能相差一个毫秒。更大的空洞不推定为活跃，
  // 也不能仅因一个窗口碰到过一小段状态，就允许它覆盖已有的整段记录。
  const spans = [];
  for (const { s, e } of states) {
    const last = spans.at(-1);
    if (last && s <= last.e + 1) last.e = Math.max(last.e, e);
    else spans.push({ s, e });
  }
  const windowEnd = windows.reduce((last, win) => Math.max(last, win.e), -Infinity);
  const stateEnd = spans.at(-1)?.e;
  const through = windows.length ? Math.min(windowEnd, stateEnd, end) : null;
  const verified = [];
  let index = 0,
    missing = 0,
    retryFrom,
    pending = false;
  for (const win of windows) {
    while (index < spans.length && spans[index].e <= win.s) index++;
    const span = spans[index];
    // 两个 watcher 分别发心跳。最后一轮内尚未确认的尾部留到下次，
    // 其余缺口保留原窗口，记下重查位置，避免随正常进度滑出回看范围。
    if (win.e > stateEnd && end - stateEnd < syncInterval) {
      pending = true;
      if (win.s >= stateEnd) continue;
      win.e = stateEnd;
    }
    if (!span || span.s > win.s || span.e < win.e) {
      onGap?.(win);
      missing++;
      retryFrom ??= win.s;
    } else verified.push(win);
  }
  return { windows: verified, samples, states, missing, retryFrom, through, pending };
}

// 旧版实时页的连续秒表也要剔除上一次空闲和前一天的时间，过期的心跳不能一直走表。
export function currentStart(window, status, dayStart, now) {
  if (!window || status?.data?.status !== 'not-afk') return null;
  const times = [window, status].map((row) => Date.parse(row.timestamp));
  if (
    [window, status].some(
      (row, i) =>
        !Number.isFinite(row.duration) ||
        row.duration < 0 ||
        !Number.isFinite(times[i]) ||
        times[i] > now ||
        now - times[i] - row.duration * 1000 > syncInterval,
    )
  )
    return null;
  return Math.max(dayStart, ...times);
}
