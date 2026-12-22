const { existsSync, readFileSync, writeFileSync, renameSync } = require('node:fs');
const { join } = require('node:path');
const { randomUUID, createHash } = require('node:crypto');

function store(config, name, value) {
  const path = join(config, name);
  const temp = path + '.' + process.pid + '.tmp';
  writeFileSync(temp, JSON.stringify(value));
  renameSync(temp, path);
}

function setAccess(config, allow) {
  const token = allow ? randomUUID() : null;
  store(config, 'access.json', allow ? {token,grantedAt:Date.now()} : {token});
  return token;
}

// 老版本在没有授权文件时只沿用既有的本机模式。新档案必须在创建首个空库之前落盘。
function access(config, profile, migrateWindows = process.platform === 'win32') {
  const path = join(config, 'access.json');
  try {
    if (!existsSync(path)) {
      const tray = join(config, 'tray.json');
      const local = migrateWindows && existsSync(join(profile, 'data/events.db')) &&
        (!existsSync(tray) || JSON.parse(readFileSync(tray, 'utf8')).sample === false);
      return setAccess(config, local);
    }
    const { token } = JSON.parse(readFileSync(path, 'utf8'));
    return typeof token === 'string' && /^[a-f0-9-]{36}$/.test(token) ? token : null;
  } catch { return null; }
}

// 调用每个 GET 前以及将读取结果交给同步事务前都复核授权代次。
function initialSince(config,db) {
  // The tray can close before the two watchers have produced their first events.
  // Keep the permission boundary until the importer has its own increment cursor.
  if (db.prepare("SELECT 1 FROM sync_state WHERE key='last_end'").get()) return null;
  const {grantedAt} = JSON.parse(readFileSync(join(config,'access.json'),'utf8'));
  return Number.isSafeInteger(grantedAt) && grantedAt>0 ? grantedAt : null;
}
function guardedRead(source, valid, signal, health = {}, first = null) {
  function check() {
    signal.throwIfAborted();
    if (!valid()) throw Object.assign(Error('读取授权已变更'), {reason:'revoked'});
  }
  return async (start, end) => {
    check();
    const connection = await source.connect(signal);
    check();
    const requests = await source.watchers(signal, connection);
    const gaps = createHash('sha256');
    const result = await source.readActivity(first == null ? start : Math.min(start,first), end, requests.map(request => params => {
      check();
      return request(params);
    }), win=>gaps.update([win.id,win.s,win.e].join(':')+';'));
    if (result.missing) health.gapId = gaps.digest('hex');
    check();
    const latest = rows => rows?.reduce((ms,row) => Math.max(ms,row.e),0) || null;
    health.window = latest(result.samples);
    health.afk = latest(result.states);
    return result;
  };
}

module.exports = { access, setAccess, store, guardedRead, initialSince };
