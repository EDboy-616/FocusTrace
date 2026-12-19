// 派生的非空闲区间、估算区间与实测 events 分开保存，全部使用 UTC 毫秒。
// 空字符串代表非空闲状态。只有估算区间才包含程序名，绝不保存推测的窗口标题。
export function prepareSampling(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS sampling(host TEXT NOT NULL,s INTEGER NOT NULL,e INTEGER NOT NULL,exe TEXT NOT NULL,PRIMARY KEY(host,s,exe)) WITHOUT ROWID',
  );
  db.exec('CREATE INDEX IF NOT EXISTS idx_sampling_end ON sampling(host,e)');
}

// 两种状态各自合并相交部分，再从 not-afk 中扣除所有明确 afk。
// 没有状态的时间保留空白，即使只有一毫秒也不跨过去估算。
export function activeRanges(states) {
  const active = [],
    idle = [];
  for (const { s, e, data } of states) {
    if (s >= e) continue;
    const list = data.status === 'not-afk' ? active : idle;
    const prev = list.at(-1);
    if (prev && prev.e >= s) prev.e = Math.max(prev.e, e);
    else list.push({ s, e });
  }
  const result = [];
  let first = 0;
  for (const { s, e } of active) {
    while (first < idle.length && idle[first].e <= s) first++;
    let cursor = s;
    for (let i = first; i < idle.length && idle[i].s < e; i++) {
      if (idle[i].s > cursor) result.push({ s: cursor, e: idle[i].s });
      cursor = Math.max(cursor, idle[i].e);
    }
    if (cursor < e) result.push({ s: cursor, e });
  }
  return result;
}

// 相邻的两个采样点给出同一应用时才尝试估算。零时长心跳本身不增加任何实测用时。
// 同一毫秒多条采样、已被其他更长窗口占用、跨空闲或缺少状态的间隙全部跳过。
export function estimateGaps(samples, active) {
  const result = [];
  let cursor = 0,
    occupied = -Infinity;
  for (let i = 1; i < samples.length; i++) {
    const left = samples[i - 1],
      right = samples[i];
    const s = left.e,
      e = right.s;
    occupied = Math.max(occupied, left.e);
    if (e <= s || e - s > 1500 || occupied > s || samples[i - 2]?.s === left.s || samples[i + 1]?.s === e)
      continue;
    const exe = left.data.app;
    if (
      typeof exe !== 'string' ||
      !/^[^<>:"/\\|?*\x00-\x1f]+\.exe$/i.test(exe) ||
      /^unknown\.exe$/i.test(exe) ||
      typeof right.data.app !== 'string' ||
      right.data.app.toLowerCase() !== exe.toLowerCase()
    )
      continue;
    while (cursor < active.length && active[cursor].e <= s) cursor++;
    const span = active[cursor];
    if (span && span.s <= s && span.e > e) result.push({ s, e, exe });
  }
  return result;
}

export function storeSampling(db, host, from, { samples, states, through }) {
  if (!samples || !Number.isFinite(through) || through <= from) return;
  const active = activeRanges(states);
  const estimates = estimateGaps(samples, active);
  // 只重算此次回看的部分。跨左边界的活跃记录接回旧前缀，不能覆盖右边界外的旧记录。
  const prior = db
    .prepare("SELECT s FROM sampling WHERE host=? AND exe='' AND s<? AND e>=? ORDER BY s DESC LIMIT 1")
    .get(host, from, from);
  const spans = active
    .filter((r) => r.e > from && r.s < through)
    .map((r) => ({ s: Math.max(r.s, from), e: Math.min(r.e, through), exe: '' }));
  if (prior) {
    if (spans[0]?.s === from) spans[0].s = prior.s;
    else spans.unshift({ s: prior.s, e: from, exe: '' });
  }
  // 查询起点可能切入一个间隙，这时左端采样已经在回看范围外。
  const next = [...spans, ...estimates.filter((r) => r.s > from && r.e <= through)];
  const old = db
    .prepare('SELECT s,e,exe FROM sampling WHERE host=? AND s>=? AND s<?')
    .all(host, Math.min(prior?.s ?? from, from - 1500), through);
  const keep = new Map(next.map((row) => [row.s + '|' + row.exe, row]));
  const remove = db.prepare('DELETE FROM sampling WHERE host=? AND s=? AND exe=?');
  for (const row of old) {
    if (row.s < from && !row.exe && row.s !== prior?.s) continue;
    if (row.exe && row.s <= from) {
      if (row.e <= from) continue;
      // 迟到的采样点即使时长为零也可能推翻旧估算，不能让旧间隙和新估算重复计时。
      const first = samples.find((r) => r.s >= from);
      if (
        first?.s === row.e &&
        first.data.app?.toLowerCase() === row.exe.toLowerCase() &&
        spans.some((span) => span.s <= row.s && span.e >= row.e)
      )
        continue;
    }
    const key = row.s + '|' + row.exe;
    if (keep.get(key)?.e === row.e) keep.delete(key);
    else remove.run(host, row.s, row.exe);
  }
  const put = db.prepare('INSERT INTO sampling(host,s,e,exe) VALUES(?,?,?,?)');
  for (const row of keep.values()) put.run(host, row.s, row.e, row.exe);
}

// 以与 events 相同的相对分钟输出。估算不得撞上库中保留的实测记录。
export function daySampling(db, host, { startMs, endMs }, events) {
  const rows = db
    .prepare('SELECT s,e,exe FROM sampling WHERE host=? AND s<? AND e>? ORDER BY s,exe')
    .all(host, endMs, startMs);
  const active = [],
    estimates = [];
  let i = 0;
  for (const row of rows) {
    const s = (Math.max(row.s, startMs) - startMs) / 60000,
      e = (Math.min(row.e, endMs) - startMs) / 60000;
    if (!row.exe) {
      active.push([s, e]);
      continue;
    }
    while (i < events.length && events[i][1] <= s) i++;
    if (events[i]?.[0] < e) continue;
    const span = active.at(-1);
    if (span && span[0] <= s && span[1] >= e) estimates.push([s, e, row.exe]);
  }
  return active.length ? { active, estimates } : null;
}
