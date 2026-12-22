// 只调用官方安装器与已登记的经典版入口，不接受界面传入的路径。
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createReadStream, existsSync, readFileSync, mkdirSync } = require('node:fs');
const { join, resolve, isAbsolute, dirname } = require('node:path');
const { pathToFileURL } = require('node:url');
const { access, setAccess, store } = require('./access.cjs');
const execute = promisify(execFile);
const name = 'activitywatch-v0.14.5-windows-x86_64-setup.exe';
const sha256 = 'c0472170ba204adcf0385fa28370f8308473ad69f6f09d9e48aa19538b53aa7b';
const release = 'https://github.com/ActivityWatch/activitywatch/releases/download/v0.14.5/' + name;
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
  // reg.exe may use a legacy code page for non-ASCII user names. Confirm the
  // standard per-user install using the resident's Unicode registry check.
  const standard = join(process.env.LOCALAPPDATA,'Programs','ActivityWatch','aw-qt.exe');
  if (process.versions.electron && existsSync(standard) && entries.some(entry=>entry?.includes('�'))) {
    try {
      await execute(resolve(dirname(process.execPath),'..','FocusTrace.exe'),['--activitywatch-state'],options);
      return {state:'stopped',exe:standard};
    } catch { return {state:'uncertain'}; }
  }
  const [exe] = paths;
  return paths.size === 1 && entries.includes(exe) && existsSync(exe) ? {state:'stopped',exe} : {state:'uncertain'};
}
async function available() {
  const source = await import(pathToFileURL(join(__dirname,'../src/aw-importer/source.mjs')).href);
  try { await source.connect(AbortSignal.timeout(4500)); return 'online'; }
  catch (e) { return e.reason || 'unknown'; }
}
const recording = require('./recording.cjs');
const defaults = {
  command: recording.system,
  detect, available, verify,
  install: (file,args) => execute(file,args,{windowsHide:true}),
};

async function ensure(file, deps = defaults) {
  const before = await deps.available();
  if (before === 'online') return 'online';
  if (before !== 'offline') throw Error('无法确认本机 5600 端口的服务，请检查端口占用或访问权限。');
  const found = await deps.detect();
  if (found.state === 'running') return 'running';
  if (found.state === 'stopped') return 'stopped';
  if (found.state !== 'absent') throw Error('无法确定已有组件的位置，请启动原有 ActivityWatch 后重试。');
  await deps.verify(file);
  if ((await deps.available()) !== 'offline' || (await deps.detect()).state !== 'absent')
    throw Error('安装状态已变化，请重新检测。');
  const dir = join(process.env.LOCALAPPDATA,'Programs','ActivityWatch');
  if (!/^C:\\/i.test(dir)) throw Error('只允许安装到 C 盘。');
  await deps.install(file,['/CURRENTUSER','/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',
    '/DIR='+dir, '/MERGETASKS=!StartMenuEntry,!desktopicon']);
  const after = await deps.detect();
  if (!['stopped','running'].includes(after.state)) throw Error('未能确认组件已安装，请重试。');
  return after.state;
}

async function onboard(profile, action, file, deps = defaults) {
  if (!['install','upgrade','silent'].includes(action)) throw Error('未知安装操作');
  const state = await ensure(file,deps);
  const config = join(profile,'config');
  const get = name => existsSync(join(config,name)) ? JSON.parse(readFileSync(join(config,name),'utf8')) : null;
  const tray = get('tray.json') || {};
  const hasAccess = existsSync(join(config,'access.json'));
  const old = hasAccess || existsSync(join(profile,'data/events.db')) || tray.sample === true;
  mkdirSync(config,{recursive:true});
  // 旧示例用户仍需授权。配置或数据已存在时不能用一次更新覆盖撤权。
  if (tray.sample === true) setAccess(config,false);
  else if (!old && action === 'install') {
    if (!existsSync(join(config,'sync.json')))
      store(config,'sync.json',{automatic:true,background:true,battery:false,minutes:5});
    setAccess(config,true);
  } else if (!hasAccess) {
    // 只有 Windows 安装入口走这里。旧档案按 Windows 规则迁移，与运行测试的系统无关。
    access(config,profile,true);
  }
  const command = deps.command || (async()=> 'linked');
  const login = await command('query');
  const saved = recording.load(config);
  const policy = saved || recording.migrate(tray,login,!old && action !== 'upgrade');
  if (login === 'disabled') policy.stopped=true;
  tray.sample = false;
  delete tray.retain;
  delete tray.exitMode;
  store(config,'tray.json',tray);
  const paused = get('paused.json') ?? tray.paused;
  if (action === 'silent' || !access(config,profile) || paused || policy.stopped || login==='disabled') {
    store(config,'recording.json',policy);
    return 'inactive';
  }
  // An independent installation may not have a per-user aw-qt.exe.
  if (policy.mode==='background' && state!=='stopped' && !['background','running'].includes(login)) {
    store(config,'recording.json',policy);
    return 'existing';
  }
  await recording.configure(config,policy,command);
  if (state !== 'stopped') return 'existing';
  if (policy.mode === 'background') {
    await command('start');
    return 'existing';
  }
  return 'linked';
}

async function ready() {
  const source = await import(pathToFileURL(join(__dirname,'../src/aw-importer/source.mjs')).href);
  const deadline = Date.now()+25000;
  let connected = false;
  do {
    const signal = AbortSignal.timeout(4500);
    try {
      const service = await source.connect(signal);
      connected = true;
      // 两路已建立即可打开总览，空桶等待首条事件，不把没有活动误判为故障。
      if ((await source.watchers(signal,service,true)).every(Boolean)) return 'ready';
    } catch (e) {
      if (['denied','unknown'].includes(e.reason)) throw Error('本机服务无法识别或拒绝访问。');
    }
    await new Promise(done=>setTimeout(done,450));
  } while (Date.now()<deadline);
  throw Error(connected?'窗口或空闲记录尚未就绪，请检查组件状态后重试。':'本机服务连接超时，请重试连接。');
}
module.exports = {name,sha256,release,verify,detect,available,ensure,onboard,ready};
if (require.main === module && process.env.ELECTRON_RUN_AS_NODE === '1') {
  const action=process.argv[2];
  const root=dirname(process.execPath);
  const job=action==='ready' ? ready() : onboard(join(process.env.LOCALAPPDATA,'FocusTrace'),
    action,join(root,'resources',name));
  job.then(value => console.log(value)).catch(e=>{
    console.error(e.code ? '组件准备失败，错误代码 '+e.code : e.message);
    process.exitCode=1;
  });
}
