// 只读核对本机两份记录，不调用同步、不访问数据库、不保存窗口标题。
import { dayBounds, clockMs } from '../src/aw-importer/calendar.mjs';
import { watchers, readRange } from '../src/aw-importer/source.mjs';
const usage =
  '用法为 node scripts/check-day.mjs YYYY-MM-DD [HH:mm] [--tz=Asia/Shanghai]，省略时间则检查完整的一天。';
const timeTrace = 'http://127.0.0.1:5175';

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'error' });
  if (!response.ok) throw Error('本机接口返回 HTTP ' + response.status);
  return response.json();
}

// 从整段窗口中扣除空闲，按同步口径先去掉不足一秒的片段，再裁到核对范围。
function activeWindows(windows, states) {
  const idle = states.filter((r) => r.status !== 'not-afk').sort((a, b) => a.s - b.s);
  const rows = [];
  for (const { s, e, app } of windows) {
    let cursor = s;
    for (const pause of idle) {
      if (pause.s >= e) break;
      if (pause.s - cursor >= 1000) rows.push([cursor, pause.s, app]);
      cursor = Math.max(cursor, pause.e);
      if (cursor >= e) break;
    }
    if (e - cursor >= 1000) rows.push([cursor, e, app]);
  }
  return rows;
}

async function check(...argv) {
  const args = argv.filter((a) => !a.startsWith('--tz='));
  if (args.length < 1 || args.length > 2 || argv.length - args.length > 1) throw Error(usage);
  const [date, until = '24:00'] = args;
  const tz = argv.find((a) => a.startsWith('--tz='))?.slice(5);
  const { startMs: start, endMs, timeZone } = dayBounds(date, tz);
  const end = clockMs(date, until, timeZone);
  if (end <= start) throw Error(usage);
  const day = await get(timeTrace + '/api/day?' + new URLSearchParams({ date, tz: timeZone }));
  if (day.startMs !== start || day.endMs !== endMs) throw Error('服务和核对工具的日期边界不一致。');
  if (!day.sync?.ok || !(Date.parse(day.sync.at) >= end)) throw Error('截止时间还没有成功同步，请选更早的时间。');
  const [window, afk] = await watchers();
  // 多读一秒，确保在截止时刻附近先判断整段是否满一秒，再按范围截断。
  const raw = await readRange(window, start, end + 1000, { includeStart: true });
  const windows = raw.map(({ s, e, data }) => ({ s, e, app: data.app || 'unknown' }));
  const states = (await readRange(afk, Math.min(start, raw[0]?.s ?? start), end + 1000)).map(({ s, e, data }) => ({
    s,
    e,
    status: data.status,
  }));
  if ((windows.length && !states.length) || states.some((r) => !['afk', 'not-afk'].includes(r.status)))
    throw Error('空闲状态缺失或无效。');
  function clip(rows) {
    return rows
      .map(([s, e, app]) => [Math.max(start, Math.trunc(s)), Math.min(end, Math.trunc(e)), app])
      .filter(([s, e]) => s < e);
  }
  const expected = clip(activeWindows(windows, states));
  const actual = clip(
    day.events.map(([s, e, app]) => [start + Math.round(s * 60000), start + Math.round(e * 60000), app]),
  );
  const total = (rows) => rows.reduce((ms, [s, e]) => ms + e - s, 0);
  const delta = total(actual) - total(expected);
  // 按应用、开始和结束时间逐段匹配，连重复出现的相同记录也逐一计数。
  const unmatched = new Map();
  for (const row of expected) {
    const key = JSON.stringify(row);
    unmatched.set(key, (unmatched.get(key) || 0) + 1);
  }
  let matches = 0;
  for (const row of actual) {
    const key = JSON.stringify(row);
    if (!unmatched.get(key)) continue;
    unmatched.set(key, unmatched.get(key) - 1);
    matches++;
  }
  console.log(date + ' 00:00 – ' + until + '（' + timeZone + '）');
  for (const [name, rows] of [
    ['ActivityWatch 重算', expected],
    ['TimeTrace 已同步', actual],
  ])
    console.log(name, rows.length + ' 段', (total(rows) / 1000).toFixed(3) + ' 秒');
  console.log(
    '时长差（时迹减去重算值）',
    (delta / 1000).toFixed(3) + ' 秒',
    total(expected) ? ((100 * delta) / total(expected)).toFixed(2) + '%' : '',
  );
  console.log('完全匹配', matches + ' 段');
  if (!expected.length && !actual.length) throw Error('两侧均无记录，无法验证精度。');
  if (matches !== expected.length || matches !== actual.length) process.exitCode = 1;
}
check(...process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 2;
});
