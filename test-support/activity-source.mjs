import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import * as source from '../src/aw-importer/source.mjs';
import { guardedRead } from '../desktop/workers/access.cjs';

export const iso = ms => new Date(ms).toISOString();
export const event = (id, start, end, data) => ({
  id, timestamp: iso(start), duration: (end - start) / 1000, data,
});
export const active = (start, end, id = 1) => event(id, start, end, { status: 'not-afk' });

// 输入按起点升序，接口倒序返回。用原始事件 ID 模拟区间裁剪，探测最新一条时不裁剪。
function page(rows, params) {
  const limit = Number(params.get('limit'));
  if (!params.has('end')) return rows.slice(-limit).reverse();
  const start = params.has('start') ? Date.parse(params.get('start')) : -Infinity;
  const end = Date.parse(params.get('end'));
  const result = [];
  for (const row of rows) {
    const at = Date.parse(row.timestamp);
    const s = Math.max(at, start);
    const e = Math.min(at + row.duration * 1000, end);
    if (s < e) result.push(event(row.id, s, e, row.data));
  }
  return result.reverse().slice(0, limit);
}

// 只接受测试进程自己创建的回环地址。用固定桶名，主机归属只在内存里匹配。
export async function activitySource(t) {
  const windowId = 'aw-watcher-window_fixture';
  const afkId = 'aw-watcher-afk_fixture';
  const owner = { hostname: source.hostName };
  const fixture = {
    buckets: { [windowId]: owner, [afkId]: owner },
    windows: [], states: [], requests: [], truncate: false,
  };
  const server = createServer((req, res) => {
    assert.equal(req.method, 'GET');
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    const send = data => res.end(JSON.stringify(data));
    fixture.requests.push({ pathname, start: searchParams.get('start') });
    if (pathname === '/api/0/info') return send({ version: '0.14.5', hostname: 'fixture', testing: true });
    if (pathname === '/api/0/buckets/') return send(fixture.buckets);
    if (pathname === '/api/0/buckets/' + windowId + '/events') return send(page(fixture.windows, searchParams));
    if (pathname === '/api/0/buckets/' + afkId + '/events') {
      if (fixture.truncate) {
        res.writeHead(200, { 'Content-Length': 20, Connection: 'close' });
        return res.end('[{');
      }
      return send(page(fixture.states, searchParams));
    }
    assert.fail('请求了非测试桶');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const address = 'http://127.0.0.1:' + server.address().port;
  const local = {
    connect: signal => source.connect(signal, address),
    watchers: source.watchers,
    readActivity: source.readActivity,
  };
  fixture.inspect = details => source.inspectService(address, AbortSignal.timeout(5000), details);
  fixture.read = (start, end) => {
    fixture.health = {};
    return guardedRead(local, () => true, AbortSignal.timeout(5000), fixture.health)(start, end);
  };
  return fixture;
}
