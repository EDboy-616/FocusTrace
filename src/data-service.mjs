import { dayBounds, localDate } from './aw-importer/calendar.mjs';
import { createRangeReader, dayData } from './aw-importer/day.mjs';
import { rangeData, searchTitles } from './aw-importer/range.mjs';
import { runSync } from './aw-importer/sync.mjs';
import { createIconLookup } from './app-icons/index.mjs';

// 数据库由宿主显式提供。这里没有默认路径、监听端口、登录任务或定时器。
export function createDataService(db, { icons = createIconLookup(), read, warn = () => {} } = {}) {
  let last = {
    at: db.prepare("SELECT value FROM sync_state WHERE key='confirmed_until'").get()?.value ?? null,
    ok: null,
  };
  let syncing, warming;
  async function tick(warmIcons) {
    try {
      const { at, missing, stale, pending, inserted, updated, removed } = await runSync({ db, read });
      last = { at, ok: !missing && !stale, missing, stale, pending, successAt: Date.now(),
        changed: at !== last.at || inserted + updated + removed > 0 };
    } catch (error) {
      last = { at: last.at, ok: false, failure: error.reason || (String(error.code).startsWith('SQLITE') ? 'storage' : 'read'),
        successAt: last.successAt };
      warn(error);
    }
    if (warmIcons) warming = icons.warm(db);
    return last;
  }
  return {
    status: () => ({ ...last }),
    sync: ({warmIcons = true} = {}) => syncing ??= tick(warmIcons).finally(() => { syncing = null; }),
    day({ date, tz }, titles = false) {
      return { ...dayData(db, date, tz, titles), sync: { ...last }, appIcons: true, iconRevision: icons.revision };
    },
    // 速览按日期递增读取两天，共用一次事件与采样查询。前一天按实际日界确定。
    summaryDays(date, tz) {
      const today = dayBounds(date, tz);
      const prior = dayBounds(localDate(today.startMs - 1, tz), tz);
      const read = createRangeReader(db, prior, today, { summary: true });
      return [read(prior.date), { ...read(date), sync: { ...last } }];
    },
    range(params) { return { ...rangeData(db, params), sync: { ...last } }; },
    titles: params => searchTitles(db, params),
    async apps({ date, tz, since }) {
      const bounds = dayBounds(date, tz);
      if (since != null && String(since) === String(icons.revision)) return { unchanged: true };
      const items = await icons(db, bounds);
      return { items, revision: icons.revision, pending: icons.warming };
    },
    async drain() {
      await syncing;
      await warming;
    },
  };
}
