// 只调用官方安装器与已登记的经典版入口，不接受界面传入的路径。
const { createHash } = require('node:crypto');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { createReadStream, existsSync, mkdirSync } = require('node:fs');
const { join, resolve, isAbsolute, dirname } = require('node:path');
const { pathToFileURL } = require('node:url');
const { setAccess, store } = require('./access.cjs');
const execute = promisify(execFile);
const name = 'activitywatch-v0.14.4-windows-x86_64-setup.exe';
const sha256 = 'eb1437b1876fbb72907eec74abc4383c22ba64127a1f9cef422e0c0ec3a77cfa';
const release = 'https://github.com/ActivityWatch/activitywatch/releases/download/v0.14.4/' + name;
const system = file => join(process.env.SystemRoot,'System32',file);
const key = '\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{F226B8F4-3244-46E6-901D-0CE8035423E4}_is1';
async function verify(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  if (hash.digest('hex') !== sha256) throw Error('ActivityWatch 安装器校验失败');
}
async function detect() {
  const options = {windowsHide:true,timeout:3000};
  const tasks = execute(system('tasklist.exe'), ['/FO','CSV','/NH'], options)
    .then(({stdout}) => /^"(?:aw-qt|aw-server(?:-rust)?|activitywatch(?:-tauri)?|aw-watcher-(?:afk|window))\.exe"/im.test(stdout))
    .catch(() => null);
  const entries = await Promise.all(['HKCU','HKLM'].flatMap(hive => ['32','64'].map(async bits => {
    try {
      const {stdout} = await execute(system('reg.exe'),['query',hive+key,'/v','InstallLocation','/reg:'+bits],options);
      const dir = /REG_SZ\s+(.+)/.exec(stdout)?.[1].trim();
      return dir && isAbsolute(dir) && !dir.startsWith('\\\\') ? resolve(dir,'aw-qt.exe') : 'unknown';
    } catch { return null; }
  })));
  const paths = new Set(entries.filter(Boolean));
  for (const dir of [join(process.env.LOCALAPPDATA,'Programs'), process.env.ProgramFiles, process.env['ProgramFiles(x86)']]) {
    if (!dir) continue;
    const exe = join(dir,'ActivityWatch','aw-qt.exe');
    if (existsSync(exe)) paths.add(exe);
  }
  const running = await tasks;
  if (running !== false) return {state: running ? 'running' : 'uncertain'};
  if (!paths.size) return {state:'absent'};
  const [exe] = paths;
  return paths.size === 1 && entries.includes(exe) && existsSync(exe) ? {state:'stopped',exe} : {state:'uncertain'};
}
async function launch(exe) {
  const env = {...process.env};
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(exe,[],{env,detached:true,stdio:'ignore',windowsHide:true});
  await new Promise((ok, fail) => { child.once('spawn',ok); child.once('error',fail); });
  child.unref();
}
async function available() {
  const source = await import(pathToFileURL(join(__dirname,'../src/aw-importer/source.mjs')).href);
  try { await source.connect(AbortSignal.timeout(1800)); return 'online'; }
  catch (e) { return e.reason || 'unknown'; }
}
const defaults = {
  detect, launch, available, verify,
  install: (file,args) => execute(file,args,{windowsHide:true}),
};
async function activate(action, login, file, deps = defaults, valid = () => true) {
  const before = await deps.available();
  if (before === 'online') return;
  if (before !== 'offline') throw Error('本机服务无法识别');
  let found = await deps.detect();
  if (found.state === 'running') return;
  if (action === 'install' && found.state === 'absent') {
    await deps.verify(file);
    if ((await deps.available()) !== 'offline' || (await deps.detect()).state !== 'absent')
      throw Error('安装状态已变化，请重新检测');
    await deps.install(file,['/CURRENTUSER','/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',
      login ? '/TASKS=StartMenuEntry' : '/MERGETASKS=!StartMenuEntry,!desktopicon']);
    found = await deps.detect();
    if (found.state === 'running') return;
  }
  if (found.state !== 'stopped') throw Error('需重新检测');
  const current = await deps.available();
  if (current === 'online') return;
  if (current !== 'offline') throw Error('需重新检测');
  if (valid()) await deps.launch(found.exe);
}
async function onboard(profile, action, login, file, deps) {
  const config = join(profile,'config');
  // 重装仅恢复独立组件，沿用原授权与暂停状态。
  if (action === 'restore') return activate('install',login,file,deps);
  if (!['connect','install','start','sample'].includes(action) ||
      existsSync(join(config,'access.json')) || existsSync(join(profile,'data/events.db'))) return;
  mkdirSync(config,{recursive:true});
  if (action === 'sample') return setAccess(config,false);
  if (action !== 'connect') await activate(action,login,file,deps);
  if (!existsSync(join(config,'sync.json')))
    store(config,'sync.json',{automatic:true,background:true,battery:false,minutes:5});
  setAccess(config,true);
}
module.exports = {name,sha256,release,verify,detect,activate,onboard};
if (require.main === module && process.env.ELECTRON_RUN_AS_NODE === '1') {
  onboard(join(process.env.LOCALAPPDATA,'TimeTrace'),process.argv[2],process.argv[3]==='yes',
    join(dirname(process.execPath),'resources',name)).catch(() => { process.exitCode = 1; });
}
