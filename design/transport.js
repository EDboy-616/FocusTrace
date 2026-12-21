'use strict';

// 网页沿用现有 HTTP 请求。桌面只调用预加载桥上列出的具体方法。
// 复用页面已有的响应处理、时间轴和过期请求检查。
async function requestData(path, options = {}) {
  if (location.protocol !== 'timetrace:') return fetch(path, options);
  const api = window.timeTrace;
  if (api?.mode !== 'local' || sample) throw Error('示例模式不访问本机记录');
  const [route, search] = path.split('?');
  const { tz, ...params } = options.body ? JSON.parse(options.body) :
    Object.fromEntries(new URLSearchParams(search));
  const input = { ...params, timeZone: tz };
  const { signal } = options;
  signal?.throwIfAborted();

  function invoke() {
    switch (route) {
      case '/api/day':
        return (params.titles ? api.records.getDetails : api.records.getDay)({ date: params.date, timeZone: tz });
      case '/api/range': return api.records.getRange(input);
      case '/api/titles': return api.records.searchTitles(input);
      case '/api/apps':
        if (input.since != null) input.since = Number(input.since);
        return api.apps.getIcons(input);
      default: throw Error('不支持的操作');
    }
  }
  const result = await new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal?.addEventListener('abort', abort, { once: true });
    invoke().then(resolve, reject).finally(() => signal?.removeEventListener('abort', abort));
  });
  signal?.throwIfAborted();
  if (!result.ok) return new Response(null, { status: result.error.code === 'INVALID_ARGUMENT' ? 400 : 503 });
  const data = result.data;
  if (route === '/api/apps') {
    if (data.unchanged) return new Response(null, { status: 204 });
    const headers = new Headers({ 'X-Icons-Revision': String(data.revision) });
    if (data.pending) headers.set('X-Icons-Pending', '1');
    return { ok: true, status: 200, headers, json: async () => data.items };
  }
  for (const day of data.days ?? [data]) {
    function row({ startMs, endMs, app, title }) {
      const values = [(startMs - day.startMs) / 60000, (endMs - day.startMs) / 60000];
      if (app !== undefined) values.push(app);
      if (title !== undefined) values.push(title);
      return values;
    }
    day.events = day.events.map(row);
    if (route === '/api/titles') delete day.startMs;
    if (day.sampling) {
      day.sampling.active = day.sampling.active.map(row);
      day.sampling.estimates = day.sampling.estimates.map(row);
    }
  }
  return { ok: true, status: 200, json: async () => data };
}
