// 由宿主完成来源与路由检查。测试也可绑定到隔离库，不初始化真实服务。
export const dataRoutes = new Set(['/api/day', '/api/apps', '/api/range', '/api/titles']);

export async function serveData(req, res, u, dataService, syncStatus) {
  if (u.pathname === '/api/range' || u.pathname === '/api/titles') {
    const titles = u.pathname === '/api/titles';
    const method = titles ? 'POST' : 'GET';
    if (req.method !== method) return res.writeHead(405, { Allow: method }).end();
    try {
      let data;
      if (titles) {
        // 关键词不进地址或日志。仅接受同源 JSON 请求，不允许跨站表单查询。
        if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
          return res.writeHead(415).end();
        const chunks = [];
        let bytes = 0;
        for await (const chunk of req.iterator({ destroyOnReturn: false })) {
          bytes += chunk.length;
          if (bytes > 4096) {
            req.resume();
            return res.writeHead(413).end();
          }
          chunks.push(chunk);
        }
        data = dataService.titles(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } else {
        data = dataService.range(Object.fromEntries(u.searchParams));
        data.sync = syncStatus();
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    } catch (error) {
      res.writeHead(error instanceof RangeError || error instanceof SyntaxError ? 400 : 500).end();
    }
    return;
  }
  if (u.pathname === '/api/apps') {
    try {
      const apps = await dataService.apps(Object.fromEntries(u.searchParams));
      if (apps.unchanged) return res.writeHead(204).end();
      if (apps.pending) res.setHeader('X-Icons-Pending', '1');
      res.setHeader('X-Icons-Revision', apps.revision);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(apps.items));
    } catch (error) {
      res.writeHead(error instanceof RangeError ? 400 : 500);
      res.end();
    }
    return;
  }
  if (u.pathname === '/api/day') {
    try {
      const data = dataService.day(Object.fromEntries(u.searchParams), u.searchParams.get('titles') === '1');
      data.sync = syncStatus();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    } catch (error) {
      res.writeHead(error instanceof RangeError ? 400 : 500);
      res.end();
    }
    return;
  }
}
