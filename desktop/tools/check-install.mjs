// v0.7 安装版实机验收：静默安装、首次准备、真实 ActivityWatch 数据同步、界面启动、
// 覆盖升级保数据、旧数据与旧登录任务迁移、最小 PATH 运行、默认卸载保留数据、
// --delete-app-data 彻底删除。会在这台电脑上真实安装/卸载 FocusTrace，
// 但不会改动 ActivityWatch 的程序、数据或 FocusTrace 源码。
// 运行前要求本机没有已安装的 FocusTrace、没有 %LOCALAPPDATA%\FocusTrace 或旧版数据目录。
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import Database from 'better-sqlite3';

const require = createRequire(import.meta.url);
const setupCjs = require('../workers/setup.cjs');
const protect = require('../workers/protect.cjs');
const { compareDatabases } = require('../workers/migrate.cjs');
const asar = require('@electron/asar');
const { openDb } = await import(pathToFileURL(join(fileURLToPath(new URL('../../src/aw-importer/sync.mjs', import.meta.url)))).href);

const toolsDir = fileURLToPath(new URL('.', import.meta.url));
const desktopDir = resolve(toolsDir, '..');
const repoRoot = resolve(desktopDir, '..');
const version = JSON.parse(readFileSync(join(desktopDir, 'package.json'), 'utf8')).version;
const args = process.argv.slice(2);
const installerArg = args.find(a => a.startsWith('--installer='));
const installer = installerArg ? resolve(installerArg.slice(12)) : join(desktopDir, 'dist', 'candidate', `v${version}`, 'installer', `FocusTrace-Setup-${version}-win-x64.exe`);

const local = process.env.LOCALAPPDATA;
const installDir = join(local, 'Programs', 'FocusTrace');
const installExe = join(installDir, 'FocusTrace.exe');
const uiExe = join(installDir, 'win-unpacked', 'FocusTrace.exe');
const appAsar = join(installDir, 'win-unpacked', 'resources', 'app.asar');
const uninstaller = join(installDir, 'Uninstall FocusTrace.exe');
const profileDir = join(local, 'FocusTrace');
const configDir = join(profileDir, 'config');
const dbFile = join(profileDir, 'data', 'events.db');
const legacyDir = join(local, 'TimeTrace-Prototype041');
const qaRoot = join(local, 'Programs', 'ActivityWatch');
const AW = 'http://127.0.0.1:5600';
const host = process.env.COMPUTERNAME || (await import('node:os')).hostname();
const windowBucket = 'aw-watcher-window_' + host;
const runKey = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const prefFiles = ['window.json', 'tray.json', 'sync.json', 'paused.json'];

class Failure extends Error {}
function check(ok, message) { if (!ok) throw new Failure(message); }
function step(title) { console.log('\n== ' + title + ' =='); }
function pass(message) { console.log('通过 · ' + message); }

function run(exe, list, { timeout = 180000, env = process.env, allowFail = false, cwd } = {}) {
  const result = spawnSync(exe, list, { encoding: 'utf8', timeout, windowsHide: true, env, cwd });
  if (result.error) throw result.error;
  if (!allowFail && result.status !== 0)
    throw Error(`${basename(exe)} 退出码 ${result.status}：${String(result.stderr || result.stdout || '').trim().slice(-300)}`);
  return result;
}
function ps(script) {
  const wrapped = '[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); ' + script;
  return run('pwsh', ['-NoProfile', '-NonInteractive', '-Command', wrapped], { timeout: 30000 }).stdout.trim();
}
function jsonPs(script) {
  const text = ps(script);
  return text ? JSON.parse(text) : null;
}
function sha(file) { return createHash('sha256').update(readFileSync(file)).digest('hex'); }
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
async function waitFor(fn, timeoutMs, what, interval = 400) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > until) throw new Failure('等待超时：' + what);
    await sleep(interval);
  }
}

// ---------- 查询与快照 ----------
async function aw(path) {
  const res = await fetch(AW + path, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw Error(`ActivityWatch 接口 ${path} 返回 ${res.status}`);
  return res.json();
}
async function awSnapshot() {
  const buckets = await aw('/api/0/buckets/');
  check(Object.keys(buckets).includes(windowBucket), 'ActivityWatch 没有当前电脑的窗口采集桶：' + windowBucket);
  const events = await aw('/api/0/buckets/' + encodeURIComponent(windowBucket) + '/events?limit=300');
  check(Array.isArray(events) && events.length > 0, 'ActivityWatch 没有窗口记录');
  const endOf = e => Date.parse(e.timestamp) + (e.duration || 0) * 1000;
  const now = Date.now();
  const cutoff = now - 120 * 60000;
  const fresh = events.filter(e => endOf(e) >= cutoff);
  const apps = new Set(fresh.map(e => String(e.data?.app || '').toLowerCase()).filter(Boolean));
  const latest = Math.max(...events.map(endOf));
  // 空闲时 FocusTrace 按规则裁掉空闲区间，最后一条记录会停在 AW 判定空闲的那一刻。
  const afkBucket = 'aw-watcher-afk_' + host;
  let activeUntil = now;
  if (Object.keys(buckets).includes(afkBucket)) {
    const states = await aw('/api/0/buckets/' + encodeURIComponent(afkBucket) + '/events?limit=10');
    if (Array.isArray(states) && states.length) {
      const last = states.reduce((a, b) => Date.parse(b.timestamp) >= Date.parse(a.timestamp) ? b : a);
      if (last.data?.status === 'afk') activeUntil = Date.parse(last.timestamp);
    }
  }
  return { total: events.length, fresh: fresh.length, apps, latest, activeUntil };
}
function awProcesses() {
  return jsonPs("ConvertTo-Json -InputObject @(Get-Process -Name 'aw-qt','aw-server','aw-watcher-window','aw-watcher-afk' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id) -Compress") || [];
}
function listInstalled() {
  const data = jsonPs("ConvertTo-Json -InputObject @(Get-CimInstance Win32_Process -Filter \"Name='FocusTrace.exe'\" | Select-Object ProcessId,ParentProcessId,ExecutablePath,CommandLine) -Compress");
  return (Array.isArray(data) ? data : data ? [data] : []).filter(p => p.ExecutablePath
    && p.ExecutablePath.toLowerCase().startsWith(installDir.toLowerCase()));
}
function launch(exe, list = [], env = process.env) {
  const child = spawn(exe, list, { detached: true, stdio: 'ignore', windowsHide: true, env });
  child.unref();
  return child.pid;
}
async function stopInstalled() {
  const installed = () => listInstalled();
  let procs = installed();
  const rust = procs.find(p => p.ExecutablePath.toLowerCase() === installExe.toLowerCase());
  if (rust) run('taskkill.exe', ['/PID', String(rust.ProcessId), '/F'], { allowFail: true });
  for (let i = 0; rust && i < 50; i++) {
    await sleep(200);
    if (!installed().length) break;
  }
  for (const p of installed()) run('taskkill.exe', ['/PID', String(p.ProcessId), '/F', '/T'], { allowFail: true });
  await sleep(500);
  check(!installed().length, '安装版进程未能完全退出');
}
function restrictedEnv() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (k.toLowerCase() !== 'path' && k.toLowerCase() !== 'pathext') env[k] = v;
  env.PATH = join(process.env.SystemRoot, 'System32') + ';' + process.env.SystemRoot;
  env.PATHEXT = '.COM;.EXE;.BAT;.CMD';
  return env;
}
function readJson(file) { return JSON.parse(readFileSync(file, 'utf8')); }
function runValue() {
  const r = run('reg.exe', ['query', runKey, '/v', 'FocusTrace'], { allowFail: true });
  if (r.status !== 0) return null;
  const m = /^\s*FocusTrace\s+REG_\w+\s+(.+?)\s*$/m.exec(r.stdout || '');
  return m ? m[1].trim() : null;
}
function taskXml() {
  const r = run('schtasks.exe', ['/Query', '/TN', setupCjs.TASK_NAME, '/XML'], { allowFail: true });
  return r.status === 0 ? (r.stdout || '') : null;
}
function taskEnabled() {
  const xml = taskXml();
  return xml == null ? null : setupCjs.settingsEnabled(xml);
}
function shortcuts() {
  return jsonPs(`
    $desktop = [Environment]::GetFolderPath('Desktop')
    $start = [IO.Path]::Combine([Environment]::GetFolderPath('Programs'), 'FocusTrace.lnk')
    $desk = [IO.Path]::Combine($desktop, 'FocusTrace.lnk')
    $shell = New-Object -ComObject WScript.Shell
    $items = foreach ($p in @($desk, $start)) {
      if (Test-Path -LiteralPath $p) {
        $s = $shell.CreateShortcut($p)
        [pscustomobject]@{ path = $p; exists = $true; target = $s.TargetPath }
      } else { [pscustomobject]@{ path = $p; exists = $false; target = '' } }
    }
    ConvertTo-Json -InputObject @($items) -Compress`);
}
function uninstallEntries() {
  return jsonPs(`
    $items = Get-ChildItem 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall' |
      ForEach-Object { Get-ItemProperty $_.PSPath } |
      Where-Object { $_.DisplayName -like 'FocusTrace*' } |
      Select-Object DisplayName, DisplayVersion, UninstallString, QuietUninstallString
    ConvertTo-Json -InputObject @($items) -Compress`) || [];
}
function profileSnapshot() {
  const files = {};
  if (existsSync(configDir)) for (const name of readdirSync(configDir).sort()) {
    const file = join(configDir, name);
    if (statSync(file).isFile()) files['config/' + name] = sha(file);
  }
  for (const name of ['migration-report.json']) {
    const file = join(profileDir, name);
    if (existsSync(file)) files[name] = sha(file);
  }
  if (existsSync(dbFile)) files['data/events.db'] = sha(dbFile);
  return files;
}
function legacySnapshot() {
  const files = {};
  const walk = dir => {
    for (const name of readdirSync(dir).sort()) {
      const file = join(dir, name);
      if (statSync(file).isDirectory()) { walk(file); continue; }
      // 忽略 SQLite 只读打开时自动产生的共享内存/BOM 瞬时文件，主库内容另按指纹核对。
      if (/-(wal|shm|journal)$/i.test(name)) continue;
      files[file.slice(legacyDir.length + 1)] = sha(file);
    }
  };
  if (existsSync(legacyDir)) walk(legacyDir);
  return files;
}
function readDb(file = dbFile) {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const total = db.prepare('SELECT COUNT(*) AS c FROM events').get().c;
    const last = db.prepare('SELECT MAX(ts_end) AS e FROM events').get().e;
    const cutoff = new Date(Date.now() - 120 * 60000).toISOString();
    const recent = db.prepare('SELECT ts_start,ts_end,exe,app_name,window_title FROM events WHERE ts_end >= ? ORDER BY ts_end DESC LIMIT 200').all(cutoff);
    const fp = protect.fingerprint(db);
    return { total, last, recent, fingerprint: fp };
  } finally { db.close(); }
}

// ---------- 操作 ----------
async function install() {
  const r = run(installer, ['/S'], { timeout: 180000 });
  check(r.status === 0, '静默安装退出码异常');
  await waitFor(() => existsSync(installExe) && existsSync(uiExe) && existsSync(uninstaller), 30000, '安装文件出现');
  await sleep(500);
}
async function uninstall(extra = []) {
  check(existsSync(uninstaller), '找不到卸载程序');
  const r = run(uninstaller, ['/currentuser', '/S', ...extra], { timeout: 120000, allowFail: true });
  check(r.status === 0, `卸载程序退出码 ${r.status}`);
  await waitFor(() => !existsSync(installDir), 60000, '安装目录被卸载程序移除');
  await sleep(800);
}
async function waitSetup(timeout = 60000) {
  await waitFor(() => existsSync(join(configDir, 'setup.json')), timeout, '首次启动 setup.json', 500);
  return readJson(join(configDir, 'setup.json'));
}
function writeSeedSync(extra = {}) {
  writeFileSync(join(configDir, 'sync.json'), JSON.stringify({
    automatic: true, background: true, battery: true, minutes: 1, lastStart: 0, ...extra,
  }));
}
function writeSeedTray() {
  writeFileSync(join(configDir, 'tray.json'), JSON.stringify({
    exitMode: 'linked', sample: false, paused: false, retain: true, memory: 'balanced', notified: false,
    appearance: { view: 'd', theme: 'light', skin: 'auto', motion: 'normal', font: 'normal', estimates: false, system: false },
  }));
}
async function waitSync(beforeAt, timeout = 90000) {
  let last;
  await waitFor(() => {
    if (!existsSync(join(configDir, 'sync.json'))) return false;
    try { last = readJson(join(configDir, 'sync.json')); } catch { return false; }
    return last.lastSync && typeof last.lastSync === 'object' && last.lastSync.at !== beforeAt;
  }, timeout, '后台同步写入 lastSync', 800);
  return last.lastSync;
}
function createLegacyTask() {
  const who = execFileSync('whoami.exe', ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8' }).trim();
  const sid = /S-1-[0-9-]+/.exec(who)?.[0];
  const account = `${process.env.USERDOMAIN}\\${process.env.USERNAME}`;
  const xml = `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>FocusTrace 旧网页入口（安装测试）</Description></RegistrationInfo>
  <Triggers><LogonTrigger><Enabled>true</Enabled><UserId>${account}</UserId></LogonTrigger></Triggers>
  <Principals><Principal id="Author"><UserId>${account}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>true</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>true</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>false</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings><StopOnIdleEnd>true</StopOnIdleEnd><RestartOnIdle>false</RestartOnIdle></IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden><RunOnlyIfIdle>false</RunOnlyIfIdle><WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT72H</ExecutionTimeLimit><Priority>7</Priority>
  </Settings>
  <Actions Context="Author"><Exec><Command>"C:\\Program Files\\nodejs\\node.exe"</Command><Arguments>src\\aw-importer\\live.mjs</Arguments><WorkingDirectory>D:\\AI\\TimeTrack</WorkingDirectory></Exec></Actions>
</Task>`;
  const file = join(tmpdir(), 'tt-check-install-legacy-task.xml');
  writeFileSync(file, Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(xml, 'utf16le')]));
  try {
    run('schtasks.exe', ['/Create', '/TN', setupCjs.TASK_NAME, '/XML', file, '/F'], { timeout: 30000 });
  } finally { try { rmSync(file, { force: true }); } catch {} }
  return { account, sid };
}

// ---------- 主流程 ----------
async function main() {
  step('0 环境核对');
  check(existsSync(installer), '找不到 v' + version + ' 安装包：' + installer);
  check(existsSync(qaRoot), '本机没有安装 ActivityWatch：' + qaRoot);
  const leftover = [installDir, profileDir, legacyDir, join(local,'TimeTrace'),join(local,'Programs','TimeTrace')].filter(existsSync);
  check(leftover.length === 0, '测试需要干净环境，但已存在：' + leftover.join('、'));
  check(runValue() === null, '测试前 HKCU Run 已有 FocusTrace 启动项');
  check(taskXml() === null, '测试前已存在同名计划任务 ' + setupCjs.TASK_NAME);
  const awBefore = await awSnapshot();
  check(awBefore.fresh >= 0 && awBefore.total > 0, 'ActivityWatch 没有可用的真实记录');
  const awPids = awProcesses();
  check(awPids.length >= 3, 'ActivityWatch 采集进程没有全部运行');
  const awDirStat = statSync(qaRoot);
  pass(`环境干净；ActivityWatch 正在采集（共 ${awBefore.total} 条窗口记录，近 30 分钟 ${awBefore.fresh} 条，${awPids.length} 个进程）`);

  // 1. 静默安装
  step('1 静默安装 v' + version);
  await install();
  check(statSync(installExe).size < 1_000_000, '外层 FocusTrace.exe 体积异常');
  check(statSync(uiExe).size > 50_000_000, 'Electron 界面程序体积异常');
  check(existsSync(appAsar), '缺少 app.asar');
  check(existsSync(join(installDir, 'win-unpacked', 'LICENSE.FocusTrace.txt')), '缺少随包 LICENSE.FocusTrace.txt');
  check(!existsSync(join(installDir, 'win-unpacked', 'resources', 'default_app.asar')), '残留 default_app.asar');
  check(!existsSync(join(installDir, 'win-unpacked', 'resources', 'elevate.exe')), '安装包不应带 elevate.exe');
  const packed = asar.listPackage(appAsar).map(p => p.replaceAll('\\', '/').toLowerCase());
  for (const name of ['/workers/migrate.cjs', '/workers/setup.cjs', '/workers/pulse.cjs', '/src/aw-importer/sync.mjs', '/main/index.cjs'])
    check(packed.includes(name), 'app.asar 缺少 ' + name);
  const rustVersion = ps(`(Get-Item -LiteralPath '${installExe}').VersionInfo.ProductVersion`);
  check(rustVersion.includes(version), '外层 FocusTrace.exe 版本不是 ' + version + '：' + rustVersion);
  const entries = uninstallEntries();
  check(entries.length === 1, '卸载注册表项数量异常：' + entries.length);
  check(entries[0].DisplayName === `FocusTrace ${version}` && entries[0].DisplayVersion === version, '卸载注册表名称或版本异常');
  check(String(entries[0].QuietUninstallString || '').includes('Uninstall FocusTrace.exe'), '静默卸载命令异常');
  const links = shortcuts();
  for (const link of links) {
    check(link.exists, '缺少快捷方式：' + link.path);
    check(link.target.toLowerCase() === installExe.toLowerCase(), `快捷方式目标异常：${link.target}`);
  }
  check(!packed.includes('/design/sample.js'), '安装包不应包含示例数据');
  check(!readJson(join(configDir,'access.json')).token, '静默安装不应授权');
  pass(`程序文件、app.asar、版本号 ${rustVersion}、桌面与开始菜单「FocusTrace」快捷方式、卸载注册表项均正确`);

  // 2. 首次启动准备（干净环境）
  step('2 干净环境首次启动准备');
  launch(installExe, ['--tray']);
  const freshSetup = await waitSetup();
  check(freshSetup.version === 1 && freshSetup.installExe === installExe, 'setup.json 记录版本或安装路径异常');
  check(freshSetup.migrated === false && freshSetup.migration === null, '干净环境不应触发迁移');
  check(freshSetup.legacyTask?.found === false && freshSetup.legacyTask?.switched === false, '干净环境不应找到旧登录任务');
  check(freshSetup.loginItem === 'off', '新安装应默认关闭登录自启');
  for (const name of ['config', 'data', 'backups', 'logs', 'cache', 'updates'])
    check(existsSync(join(profileDir, name)), '首次准备缺少目录 ' + name);
  check(!existsSync(join(configDir, 'legacy-task.json')), '干净环境不应写 legacy-task.json');
  check(runValue() === null, '新安装不应写入登录启动项');
  await sleep(1200);
  check(listInstalled().length > 0, '安装版托盘进程没有保持运行');
  await stopInstalled();
  pass('首次准备在安装版外层入口内完成；data/config/backups/logs/cache/updates 已建立，未写旧任务或登录项');

  // 3. 真实 ActivityWatch 数据获取
  step('3 真实 ActivityWatch 数据同步（安装版后台任务）');
  require('../workers/access.cjs').setAccess(configDir,true);
  openDb(dbFile).close();
  writeSeedTray();
  writeSeedSync({ lastStart: 0 });
  const launchAt = Date.now();
  launch(installExe, ['--tray']);
  const synced = await waitSync(undefined, 90000);
  check(synced.ok === true && synced.missing === 0 && synced.stale === false, '同步结果异常：' + JSON.stringify(synced));
  check(Date.parse(synced.at) >= launchAt - 120000, '同步时间早于本轮启动');
  const dbNow = readDb();
  check(dbNow.total > 0, '同步后数据库没有记录');
  const awAfterSync = await awSnapshot();
  check(Date.parse(dbNow.last) >= Math.min(awAfterSync.activeUntil, Date.now()) - 180000,
    `数据库最新记录停在 ${dbNow.last}，早于 ActivityWatch 活跃水位 ${new Date(awAfterSync.activeUntil).toISOString()}`);
  check(Date.parse(dbNow.last) >= Date.now() - 120 * 60000, '数据库最新记录超过 2 小时未更新');
  check(dbNow.recent.some(r => r.exe && r.exe !== 'unknown'), '数据库没有真实应用名');
  const dbApps = new Set(dbNow.recent.map(r => String(r.exe || '').toLowerCase()).filter(Boolean));
  check([...dbApps].some(app => awAfterSync.apps.has(app)), '数据库中的近期应用与 ActivityWatch 采集不一致');
  await stopInstalled();
  pass(`安装版在无界面模式下从本机 ActivityWatch 同步成功（${dbNow.total} 条记录，最新 ${dbNow.last}，应用示例：${[...dbApps].slice(0, 4).join('、')}）`);

  // 4. 已安装界面冒烟
  step('4 已安装版主界面启动');
  launch(installExe, []);
  const ui = await waitFor(() => {
    const procs = listInstalled();
    const main = procs.find(p => p.ExecutablePath.toLowerCase() === uiExe.toLowerCase() && !String(p.CommandLine).includes('--type='));
    return main || null;
  }, 30000, 'Electron 界面主进程');
  const renderer = await waitFor(() => listInstalled().find(p => String(p.CommandLine).includes('--type=renderer') && String(p.CommandLine).includes('--timetrace-installed')), 30000, '安装版渲染进程参数');
  const title = await waitFor(() => {
    const result = jsonPs("ConvertTo-Json -InputObject @(Get-Process -Name FocusTrace -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -ExpandProperty MainWindowTitle) -Compress");
    const list = Array.isArray(result) ? result : result ? [result] : [];
    return list.find(t => String(t).includes('FocusTrace')) || null;
  }, 30000, '主窗口标题出现');
  check(renderer.CommandLine.includes('--timetrace-local'), '安装版界面没有进入本机记录模式');
  await stopInstalled();
  check(existsSync(join(configDir, 'window.json')), '关闭窗口后没有保存 window.json');
  pass(`主窗口「${title}」正常打开，渲染进程带 --timetrace-installed 与 --timetrace-local，退出后保存窗口状态（pid ${ui.ProcessId}）`);

  // 5. 覆盖安装（升级）保数据
  step('5 覆盖安装（升级）保留数据');
  const beforeUpgrade = profileSnapshot();
  const beforeSync = readJson(join(configDir, 'sync.json')).lastSync?.at;
  await install();
  check(same(profileSnapshot(), beforeUpgrade), '覆盖安装改动了数据或偏好文件');
  const upgradedSync = readJson(join(configDir, 'sync.json'));
  writeSeedSync({ ...upgradedSync, lastStart: 0 });
  launch(installExe, ['--tray']);
  const rerun = await waitSync(beforeSync, 90000);
  check(rerun.ok === true, '覆盖安装后再次同步失败');
  await stopInstalled();
  pass('再次静默安装后程序更新、数据与偏好原样保留，后台同步仍能读取真实 ActivityWatch');

  // 6. 准备旧数据与旧登录任务，彻底卸载后进入迁移场景
  step('6 准备迁移场景并测试 --delete-app-data 卸载');
  check(existsSync(join(profileDir, 'data', 'events.db')), '迁移前缺少现有数据库');
  mkdirSync(join(legacyDir, 'data'), { recursive: true });
  const source = new Database(dbFile, { readonly: true });
  try { await source.backup(join(legacyDir, 'data', 'events.db')); } finally { source.close(); }
  copyFileSync(join(configDir, 'tray.json'), join(legacyDir, 'tray.json'));
  copyFileSync(join(configDir, 'window.json'), join(legacyDir, 'window.json'));
  writeFileSync(join(legacyDir, 'sync.json'), JSON.stringify({ automatic: false, background: false, battery: false, minutes: 5 }));
  writeFileSync(join(legacyDir, 'paused.json'), 'false');
  const legacyBefore = legacySnapshot();
  const legacyDbBefore = readDb(join(legacyDir, 'data', 'events.db'));
  const identity = createLegacyTask();
  check(taskEnabled() === true, '旧登录任务创建后不是启用状态');
  const oldXml = taskXml();
  check(setupCjs.validateLegacyTask(oldXml, { name: identity.account, sid: identity.sid, user: process.env.USERNAME }).valid, '旧登录任务未通过归属校验');
  await uninstall(['--delete-app-data']);
  check(!existsSync(profileDir), '--delete-app-data 卸载后数据目录仍然存在');
  check(!existsSync(installDir), '卸载后安装目录仍然存在');
  check(shortcuts().every(l => !l.exists), '卸载后快捷方式仍然存在');
  check(uninstallEntries().length === 0, '卸载后注册表卸载项仍然存在');
  check(same(legacySnapshot(), legacyBefore), '卸载改动了旧数据目录');
  check(taskEnabled() === true, '卸载不应改动旧登录任务');
  check(statSync(qaRoot).mtimeMs === awDirStat.mtimeMs || existsSync(qaRoot), 'ActivityWatch 目录不可访问');
  pass('--delete-app-data 卸载移除了程序、快捷方式、卸载项与 %LOCALAPPDATA%\\FocusTrace，旧数据目录与 ActivityWatch 未受影响');

  // 7. 重新安装并在最小 PATH 下首次启动：迁移旧数据、接管旧任务
  step('7 最小 PATH 首次启动：迁移旧数据并接管旧登录任务');
  await install();
  check(existsSync(join(configDir,'setup.json')), '安装阶段应先完成迁移');
  const minimal = restrictedEnv();
  check(!/node|pwsh|powershell/i.test(minimal.PATH), '受限 PATH 仍包含 Node 或 PowerShell');
  launch(installExe, ['--tray'], minimal);
  const migrateSetup = await waitSetup(90000);
  check(migrateSetup.migrated === true && migrateSetup.migration, '没有触发旧数据迁移');
  check(migrateSetup.migration.events === legacyDbBefore.total, 'setup.json 迁移记录条数不符');
  check(migrateSetup.migration.daysCompared >= 1, 'setup.json 未记录逐段核对天数');
  check(same([...migrateSetup.migration.preferences].sort(), [...prefFiles].sort()), 'setup.json 偏好清单不符');
  check(migrateSetup.legacyTask?.found === true && migrateSetup.legacyTask?.valid === true &&
    migrateSetup.legacyTask?.enabled === true && migrateSetup.legacyTask?.switched === true, '旧任务接管记录异常：' + JSON.stringify(migrateSetup.legacyTask));
  check(migrateSetup.loginItem === 'enabled', '迁移后应启用新版登录启动');
  const report = readJson(join(profileDir, 'migration-report.json'));
  check(report.version === 2 && report.integrity === 'ok', 'migration-report.json 版本或完整性异常');
  check(report.events === legacyDbBefore.total && report.fingerprint === legacyDbBefore.fingerprint, '迁移报告与旧库不一致');
  check(same([...report.preferences].sort(), [...prefFiles].sort()), '迁移报告偏好清单不符');
  for (const name of prefFiles) {
    check(existsSync(join(configDir, name)), '迁移后 config 缺少 ' + name);
    check(sha(join(configDir, name)) === legacyBefore[name], '迁移后偏好内容不一致：' + name);
  }
  const legacyTaskRecord = readJson(join(configDir, 'legacy-task.json'));
  check(legacyTaskRecord.switched === true && legacyTaskRecord.enabledBefore === true && !legacyTaskRecord.pending, 'legacy-task.json 状态异常');
  check(typeof legacyTaskRecord.originalXml === 'string' && legacyTaskRecord.originalXml.includes('<Task'), 'legacy-task.json 未保存原始任务');
  check(taskEnabled() === false, '旧登录任务没有被停用');
  const expectedLogin = `"${installExe}" --tray`;
  check(runValue() === expectedLogin, '新版登录启动项内容异常：' + runValue());
  const migrated = readDb();
  check(migrated.total === legacyDbBefore.total && migrated.fingerprint === legacyDbBefore.fingerprint, '迁移后数据库与旧库不一致');
  const compared = await compareDatabases(join(legacyDir, 'data', 'events.db'), dbFile);
  check(compared.ok === true && compared.days >= 1, '迁移逐段对照失败：' + JSON.stringify(compared));
  check(same(legacySnapshot(), legacyBefore), '迁移改动了旧数据目录');
  await stopInstalled();
  pass(`最小 PATH 下完成迁移：${migrated.total} 条记录逐条与逐段一致（${compared.days} 天），4 个偏好原样复制，旧任务已停用并切换为 HKCU Run「${expectedLogin}」`);

  // 8. 默认卸载保留数据 + 登录项清理
  step('8 默认卸载保留个人数据并清理登录启动项');
  const beforeUninstall = profileSnapshot();
  await uninstall();
  check(!existsSync(installDir), '默认卸载后安装目录仍然存在');
  check(shortcuts().every(l => !l.exists), '默认卸载后快捷方式仍然存在');
  check(uninstallEntries().length === 0, '默认卸载后卸载注册表项仍然存在');
  check(runValue() === null, '卸载后未清理指向安装目录的登录启动项：' + runValue());
  check(existsSync(profileDir), '默认卸载不应删除个人数据目录');
  check(same(profileSnapshot(), beforeUninstall), '默认卸载改动了个人数据');
  check(taskEnabled() === false, '默认卸载不应恢复或删除已停用的旧任务');
  check(same(legacySnapshot(), legacyBefore), '默认卸载改动了旧数据目录');
  pass('默认卸载移除程序、快捷方式、卸载项与登录启动项，保留 %LOCALAPPDATA%\\FocusTrace 全部数据；旧任务保持停用');

  // 9. 重新安装保留数据，最小 PATH 下后台同步
  step('9 重装保留数据，并在最小 PATH 下再次后台同步');
  await install();
  check(existsSync(join(configDir, 'setup.json')), '重装后数据目录应原样存在');
  check(sha(join(configDir, 'setup.json')) === beforeUninstall['config/setup.json'], '重装后 setup.json 发生变化');
  const prevSyncAt = readJson(join(configDir, 'sync.json')).lastSync?.at ?? null;
  writeSeedSync({ ...readJson(join(configDir, 'sync.json')), automatic: true, background: true, battery: true, minutes: 1, lastStart: 0 });
  launch(installExe, ['--tray'], restrictedEnv());
  const again = await waitSync(prevSyncAt ?? undefined, 90000);
  check(again.ok === true, '重装后最小 PATH 同步失败');
  const dbAgain = readDb();
  check(dbAgain.total >= migrated.total, '重装后记录数不应减少');
  await stopInstalled();
  pass(`重装后沿用已迁移数据；最小 PATH 下后台同步成功（${dbAgain.total} 条，最新 ${dbAgain.last}）`);

  // 10. 彻底删除卸载
  step('10 --delete-app-data 彻底卸载');
  const legacyAtEnd = legacySnapshot();
  await uninstall(['--delete-app-data']);
  check(!existsSync(installDir), '彻底卸载后安装目录仍然存在');
  check(!existsSync(profileDir), '彻底卸载后个人数据目录仍然存在');
  check(shortcuts().every(l => !l.exists), '彻底卸载后快捷方式仍然存在');
  check(uninstallEntries().length === 0, '彻底卸载后卸载注册表项仍然存在');
  check(runValue() === null, '彻底卸载后登录启动项仍然存在');
  check(same(legacySnapshot(), legacyAtEnd), '彻底卸载改动了旧数据目录');
  check(existsSync(qaRoot) && statSync(qaRoot).mtimeMs >= awDirStat.mtimeMs, 'ActivityWatch 安装目录异常');
  const awEnd = await awSnapshot();
  check(awEnd.total > 0 && awEnd.latest >= Date.now() - 5 * 60000, 'ActivityWatch 最新窗口记录未继续更新：' + new Date(awEnd.latest).toISOString());
  check(awProcesses().length >= 3, 'ActivityWatch 采集进程受到卸载影响');
  await stopInstalled().catch(() => {});
  pass('--delete-app-data 清除了程序与 %LOCALAPPDATA%\\FocusTrace；不再触碰旧数据目录，ActivityWatch 仍在正常采集');

  // 11. 清理测试用的旧数据与旧任务
  step('11 清理测试夹具');
  try { run('schtasks.exe', ['/Delete', '/TN', setupCjs.TASK_NAME, '/F'], { timeout: 30000, allowFail: true }); } catch {}
  rmSync(legacyDir, { recursive: true, force: true });
  check(taskXml() === null && !existsSync(legacyDir) && runValue() === null, '测试夹具清理不完整');
  pass('测试用旧数据目录与 TimeTrace-live 任务已清理');
  console.log('\n安装版实机验收全部通过。');
}

main().catch(error => {
  console.error('\n失败 · ' + (error instanceof Failure ? error.message : error?.stack || error));
  process.exitCode = 1;
});
