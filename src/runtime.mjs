import { createPlan } from './schedule.cjs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const execute = promisify(execFile);
const taskScript = fileURLToPath(new URL('../scripts/timetrace-task.ps1', import.meta.url));
export function createSchedule(db, sync, now = Date.now) {
  const saved = db.prepare("SELECT value FROM sync_state WHERE key='runtime'").get();
  return createPlan(saved && JSON.parse(saved.value), next => {
    db.prepare("INSERT OR REPLACE INTO sync_state(key,value) VALUES('runtime',?)").run(JSON.stringify(next));
  }, sync, now);
}

const actions = {
  startup: ['Disable', 'Enable'],
  battery: ['ACOnly', 'AllowBattery'],
  unlimited: ['Limit', 'Unlimited'],
};
export async function windowsTask(action = 'Read') {
  if (process.platform !== 'win32') return { error: 'platform' };
  try {
    const { stdout } = await execute(
      join(process.env.ProgramFiles, 'PowerShell', '7', 'pwsh.exe'),
      ['-NoProfile', '-NonInteractive', '-File', taskScript, '-Operation', action, '-NodePath', process.execPath],
      { windowsHide: true, timeout: 15000 },
    );
    return JSON.parse(stdout);
  } catch (error) {
    return { error: error.code === 'ENOENT' ? 'pwsh' : 'unavailable' };
  }
}

// 只接受本机页面的同源 POST，固定动作和目标，不接收命令、路径、任务名或计划表达式。
export function runtimeApi(schedule, syncStatus, task = windowsTask) {
  let busy = false;
  return async function handle(req, res, origin) {
    const send = (code, obj) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(obj));
    };
    if (req.method !== 'POST') return send(405);
    if (req.headers.origin !== origin || req.headers['x-timetrace'] !== 'settings' ||
        req.headers['content-type'] !== 'application/json' ||
        (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) return send(403);
    try {
      let body = '';
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        body += chunk.toString();
        if (body.length > 512) {
          req.resume();
          return send(413);
        }
      }
      const { key, value } = JSON.parse(body) ?? {};
      if (typeof key !== 'string') return send(400);
      if (key === 'task' || Object.hasOwn(actions, key)) {
        if (key !== 'task' && typeof value !== 'boolean') return send(400);
        if (busy) return send(409);
        busy = true;
        try {
          const result = await task(key === 'task' ? 'Read' : actions[key][Number(value)]);
          return send(200, { task: result });
        } finally {
          busy = false;
        }
      }
      if (key === 'sync') await schedule.run();
      else if (key === 'visible') await schedule.foreground();
      else if (key !== 'status') schedule.set(key, value);
      return send(200, { ...schedule.status(), sync: syncStatus() });
    } catch (error) {
      return send(error instanceof SyntaxError || error instanceof RangeError ? 400 : 500);
    }
  };
}
