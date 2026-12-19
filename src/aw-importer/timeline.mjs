// 输入为按开始时刻排序的 UTC 毫秒区间。同起点按原始窗口起点、事件 ID 升序排列。
// 先恢复互斥的前台时间线，再按日界截断，以免午夜前开始的两个窗口丢失先后关系。
export function* foreground(rows) {
  const stack = [];
  let cursor = -Infinity;
  function* advance(until) {
    while (stack.length && cursor < until) {
      const current = stack.at(-1);
      const e = Math.min(until, current.e);
      if (e > cursor) {
        yield { ...current, s: cursor, e };
        cursor = e;
      }
      if (current.e <= cursor) stack.pop();
    }
  }
  for (const row of rows) {
    if (row.e <= row.s) continue;
    yield* advance(row.s);
    stack.push(row);
    cursor = row.s;
  }
  yield* advance(Infinity);
}
