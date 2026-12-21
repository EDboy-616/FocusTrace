// 由宿主完成来源检查。测试也可绑定到隔离库，不初始化真实服务。
export const dataRoutes = new Set(['/api/day', '/api/apps', '/api/range', '/api/titles']);

// 先按字节限流，完整收齐后再解码，避免中文字符跨分片时被截断。
export async function readJson(req, limit) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > limit) {
      req.resume();
      throw Object.assign(Error(), { code: 'BODY_TOO_LARGE' });
    }
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function errorStatus(error) {
  if (error?.code === 'BODY_TOO_LARGE') return 413;
  return error instanceof SyntaxError || error instanceof RangeError ? 400 : 500;
}

export function sendJson(res, code, data) {
  const json = JSON.stringify(data);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(json);
}

export async function serveData(req, res, { pathname, searchParams }, service, syncStatus) {
  if (!dataRoutes.has(pathname)) return res.writeHead(404).end();
  if (pathname === '/api/range' && req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end();
  try {
    if (pathname === '/api/titles') {
      // 关键词不进地址或日志。仅接受同源 JSON 请求，不允许跨站表单查询。
      if (req.method !== 'POST') return res.writeHead(405, { Allow: 'POST' }).end();
      if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
        return res.writeHead(415).end();
      return sendJson(res, 200, service.titles(await readJson(req, 4096)));
    }
    const params = Object.fromEntries(searchParams);
    if (pathname === '/api/apps') {
      const apps = await service.apps(params);
      if (apps.unchanged) return res.writeHead(204).end();
      if (apps.pending) res.setHeader('X-Icons-Pending', '1');
      res.setHeader('X-Icons-Revision', apps.revision);
      return sendJson(res, 200, apps.items);
    }
    const data = pathname === '/api/range'
      ? service.range(params)
      : service.day(params, searchParams.get('titles') === '1');
    data.sync = syncStatus();
    sendJson(res, 200, data);
  } catch (error) {
    res.writeHead(errorStatus(error)).end();
  }
}
