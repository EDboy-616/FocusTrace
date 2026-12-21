// v1 只传普通值。网页相对分钟在桌面传输边界转换为 UTC 整数毫秒。
const ok = data => ({ ok: true, data });
const error = code => ({ ok: false, error: { code } });
const empty = value => value && Object.getPrototypeOf(value) === Object.prototype && !Object.keys(value).length;

function getDay(request, bounds, example) {
  if (!request || Object.keys(request).length !== 2 || typeof request.date !== 'string' ||
      typeof request.timeZone !== 'string') return error('INVALID_ARGUMENT');
  let day;
  try {
    day = bounds(request.date, request.timeZone);
  } catch {
    return error('INVALID_ARGUMENT');
  }
  const { date, timeZone, startMs, endMs, dayMinutes, offsets } = day;
  return ok(encodeDay({ date, timeZone, startMs, endMs, dayMinutes, offsets, events: example(date).events }));
}

function encodeDay(day) {
  const event = ([from, to, app, title]) => ({
    startMs: day.startMs + Math.round(from * 60000),
    endMs: day.startMs + Math.round(to * 60000),
    ...(app === undefined ? {} : { app }),
    ...(title === undefined ? {} : { title }),
  });
  const result = { ...day, events: day.events.map(event) };
  if (day.sampling) result.sampling = {
    active: day.sampling.active.map(event), estimates: day.sampling.estimates.map(event),
  };
  return result;
}

const methods = ['records.getDay', 'records.getDetails', 'records.getRange', 'records.searchTitles',
  'apps.getIcons', 'sync.getStatus', 'sync.run', 'sync.visible', 'sync.setPreferences', 'sync.control', 'window.openMain'];

function valid(method, input) {
  if (!input || Object.getPrototypeOf(input) !== Object.prototype) return false;
  const only = (...names) => Object.keys(input).every(key => names.includes(key));
  if (method === 'sync.control') return only('action') &&
    ['grant','revoke','pause','resume','check','details','start','install','official'].includes(input.action);
  if (method === 'sync.setPreferences') return only('key', 'value') &&
    (['automatic','background','battery'].includes(input.key) ? typeof input.value === 'boolean' :
      input.key === 'minutes' && [1, 5, 15, 30].includes(input.value));
  if (method.startsWith('sync.') || method === 'window.openMain') return methods.includes(method) && empty(input);
  const date = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
  if (typeof input.timeZone !== 'string' || input.timeZone.length > 100 || !input.timeZone) return false;
  if (method === 'apps.getIcons') return date(input.date) && only('date', 'timeZone', 'since') &&
    (input.since === undefined || Number.isSafeInteger(input.since) && input.since >= 0);
  if (method === 'records.getDay' || method === 'records.getDetails')
    return date(input.date) && only('date', 'timeZone');
  if (!date(input.from) || !date(input.to)) return false;
  const days = (Date.parse(input.to) - Date.parse(input.from)) / 86400000 + 1;
  const end = new Date(input.from);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  if (days !== 1 && days !== 7 && !(input.from.endsWith('-01') && end.toISOString().startsWith(input.to)))
    return false;
  if (method === 'records.getRange') return only('from', 'to', 'timeZone');
  const { query, app, part } = input;
  return method === 'records.searchTitles' && only('from', 'to', 'timeZone', 'query', 'app', 'part') &&
    typeof query === 'string' && !!query.trim() && query.length <= 1024 &&
    (app === undefined || typeof app === 'string' && app.length <= 255) &&
    (part === undefined || Array.isArray(part) && part.length === 2 && part.every(Number.isInteger) &&
      part[0] >= 0 && part[0] < part[1] && part[1] <= 1440);
}

function dispatch(method, request, openMain) {
  if (!empty(request)) return error('INVALID_ARGUMENT');
  if (method === 'sync.getStatus') return ok({ mode: 'sample', syncing: false, confirmedThroughMs: null });
  if (method === 'window.openMain') {
    openMain();
    return ok({ visible: true });
  }
  return error('UNAVAILABLE');
}
module.exports = { getDay, dispatch, error, ok, methods, valid, encodeDay };
