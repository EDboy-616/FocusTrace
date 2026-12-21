// 桌面运行时已有原生 Temporal，较旧的 Node 仍共用原来的兼容实现。
export const Temporal = globalThis.Temporal ?? (await import('@js-temporal/polyfill')).Temporal;

const MS_PER_MINUTE = 60_000;
const NS_PER_MINUTE = 60_000_000_000;
const systemZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function checkZone(timeZone) {
  // Temporal 也接受固定偏移和含时区的日期字符串。这里仅接受时区名称，由 Temporal 验证其存在。
  if (typeof timeZone !== 'string' || !/^[A-Za-z][A-Za-z0-9._+/-]*$/.test(timeZone)) {
    throw new RangeError('请提供 IANA 时区名称。');
  }
}

function calendarDay(date, timeZone) {
  checkZone(timeZone);
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new RangeError('日期格式应为 YYYY-MM-DD。');
  }
  const day = Temporal.PlainDate.from(date);
  // 日期起点取当天第一个真实瞬间。部分地区会跳过午夜，甚至跳过整个日期。
  const start = day.toZonedDateTime(timeZone);
  if (!start.toPlainDate().equals(day)) {
    throw new RangeError(`${timeZone} 不存在 ${date} 这一天。`);
  }
  return { day, start };
}

// 页面切换、标题搜索和速览会重复换算同一批日期。只缓存日界，不缓存记录。
const recentDays = new Map();
export function dayBounds(date, timeZone = systemZone()) {
  const key = typeof date === 'string' && typeof timeZone === 'string' && date + '|' + timeZone;
  let bounds = recentDays.get(key);
  if (!bounds) {
    bounds = calculateBounds(date, timeZone);
    if (recentDays.size >= 64) recentDays.delete(recentDays.keys().next().value);
    recentDays.set(key, bounds);
  }
  return { ...bounds, offsets: bounds.offsets.map(offset => ({ ...offset })) };
}

/** 返回本地日期的半开区间 [startMs, endMs)，以及日内 UTC 偏移变化。 */
function calculateBounds(date, timeZone) {
  const { day, start } = calendarDay(date, timeZone);
  const startMs = start.epochMilliseconds;
  const endMs = day.add({ days: 1 }).toZonedDateTime(timeZone).epochMilliseconds;
  // 前一个日历日若整天被跳过，前日的查询区间为空。
  const prevStartMs = day.subtract({ days: 1 }).toZonedDateTime(timeZone).epochMilliseconds;
  const dayMinutes = (endMs - startMs) / MS_PER_MINUTE;
  const offsets = [];
  // at 是相对起点的实际经过分钟，回拨时仍单调递增。offset 东正西负。
  let cursor = start;
  while (cursor && cursor.epochMilliseconds < endMs) {
    offsets.push({
      at: (cursor.epochMilliseconds - startMs) / MS_PER_MINUTE,
      offset: cursor.offsetNanoseconds / NS_PER_MINUTE,
    });
    cursor = cursor.getTimeZoneTransition('next');
  }
  return { date, timeZone, startMs, endMs, prevStartMs, dayMinutes, offsets };
}

/** UTC 毫秒所在的本地日历日。 */
export function localDate(ms, timeZone = systemZone()) {
  checkZone(timeZone);
  if (!Number.isSafeInteger(ms)) throw new RangeError('时间戳应为整数毫秒。');
  const day = Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(timeZone).toPlainDate();
  if (day.year < 0 || day.year > 9999) throw new RangeError('日期超出四位年份范围。');
  return day.toString();
}

/** 将对账用本地钟点转换成 UTC 毫秒。重复或不存在的钟点不能静默选取一侧。 */
export function clockMs(date, clock, timeZone = systemZone()) {
  const { day } = calendarDay(date, timeZone);
  if (clock === '24:00') return day.add({ days: 1 }).toZonedDateTime(timeZone).epochMilliseconds;
  if (typeof clock !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(clock)) {
    throw new RangeError('钟点格式应为 HH:mm，范围为 00:00 至 24:00。');
  }
  try {
    return day.toPlainDateTime(clock).toZonedDateTime(timeZone, { disambiguation: 'reject' }).epochMilliseconds;
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    throw new RangeError(`${timeZone} 的 ${date} ${clock} 不存在或对应多个时刻，请选择其他钟点。`, {
      cause: error,
    });
  }
}
