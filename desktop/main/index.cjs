const { app, BrowserWindow, Menu, protocol, screen, session, powerMonitor } = require('electron');
const { existsSync, mkdirSync, promises: fs } = require('node:fs');
const { join, extname } = require('node:path');
const { entry, resolver, filesFor, pageIcon, desktopHead } = require('./assets.cjs');
const { layout, read, place, trackWindow } = require('./layout.cjs');

const identity = require('./identity.cjs');
const { desktopLaunch } = require('./platform.cjs');
const { platform, launcher, root, profile, config, icon, helper, testing, pipe, managedRecording, macOS } =
  desktopLaunch({ platform:process.platform, app, env:process.env, resourcesPath:process.resourcesPath });
const first = process.env.TIMETRACE_INITIAL;
const launchIntro = process.env.TIMETRACE_LAUNCH_INTRO;
delete process.env.TIMETRACE_LAUNCH_INTRO;
delete process.env.TIMETRACE_RESIDENT_PIPE;
delete process.env.TIMETRACE_INITIAL;

// 双击内部界面程序也只启动最外层入口，不额外创建托盘，也不在迁移前写入数据目录。
if (launcher) {
  require('node:child_process').spawn(launcher, [], { stdio: 'ignore', detached: true }).unref();
  app.exit();
  return;
}

const benchmark = testing && process.env.TIMETRACE_BENCH === '1';
const hasSample = existsSync(join(root,'design/sample.js'));
const sampleOnly = testing && (benchmark || process.env.TIMETRACE_QA_DATA !== '1') && hasSample;
mkdirSync(profile, { recursive: true });
if (!testing) for (const dir of [config, join(profile, 'data'), join(profile, 'backups'), join(profile, 'logs'), join(profile, 'cache'), join(profile, 'updates')])
  mkdirSync(dir, { recursive: true });
app.setPath('userData', profile);
app.setPath('sessionData', profile);
app.setAppLogsPath(join(profile, 'logs'));
if (process.platform === 'win32')
  app.setAppUserModelId(testing ? 'local.focustrace.QA-' + process.env.TIMETRACE_QA : identity.appId);
app.enableSandbox();
// 仅旧版对照测试和非打包开发入口保留原开关。Rust 原型始终保留完整绘制。
const saver = !pipe && (testing || !app.isPackaged) && read(join(config,'tray.json'))?.saver === true;
if (saver) app.disableHardwareAcceleration();

const design = join(root, 'design');
const asset = resolver(filesFor({platform,purpose:hasSample ? 'qa' : 'release'}));
const stateFile = join(config, 'window.json');
const firstUse = !existsSync(stateFile) && !existsSync(join(profile,'data/events.db')) &&
  (!testing || process.env.TIMETRACE_QA_GUIDE === '1');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.ico': 'image/x-icon', '.png':'image/png' };
const policy = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
protocol.registerSchemesAsPrivileged([{ scheme: 'timetrace', privileges: { standard: true, secure: true } }]);

function localOnly(ses = session.defaultSession) {
  ses.setPermissionCheckHandler(() => false);
  ses.setPermissionRequestHandler((_web, _permission, done) => done(false));
  ses.on('will-download', event => event.preventDefault());
  ses.webRequest.onBeforeRequest(({ url }, done) => done({ cancel: !asset(url) }));
  ses.protocol.handle('timetrace', async request => {
    const file = asset(request.url);
    if (!file || request.method !== 'GET') return new Response(null, { status: 403 });
    try {
      let body = await fs.readFile(join(design, file));
      // 速览拿到统计之前就使用主界面的配色，避免异步读库时闪白。
      if (file === 'quick.html' && tray) {
        const { view, theme, skin, palette, font, motion, material, nativeFrame } = tray.appearance();
        body = body.toString().replace('<html lang="zh-CN">', '<html lang="zh-CN" ' +
          Object.entries({view,theme,skin,palette,font,motion,material,frame:nativeFrame?'native':'custom'}).map(([k,v]) => 'data-'+k+'="'+v+'"').join(' ') + '>');
      }
      if (file === 'today-v4.html')
        body = pageIcon(body.toString(),platform).replace('</head>',desktopHead+'</head>');
      return new Response(body, { headers: {
        'Content-Type': types[extname(file)],
        'Content-Security-Policy': policy,
        'X-Content-Type-Options': 'nosniff',
      } });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

let main, tray, minimized = false, quitting = false, prepared = false;
const visible = () => !!main && !main.isDestroyed() && !minimized && main.isVisible() && !main.isMinimized();
const silent = argv => argv.includes('--tray');
// 常驻实例会在回收界面后继续运行，只有它知道本次是否为前台冷启动。
const foregroundLaunch = pipe ? launchIntro === '1' : !silent(process.argv);
let introPending = foregroundLaunch && (!testing || process.env.TIMETRACE_QA_INTRO === '1');
let displayChanged;
function screensChanged(_event, _display, metrics) {
  if (metrics && !metrics.some(k=>['bounds','workArea','scaleFactor','rotation'].includes(k))) return;
  displayChanged?.();
  // The old tray rectangle is in the previous monitor coordinate space.
  tray?.actions.dismiss();
}

function openMain(blank = false) {
  if (!prepared) { localOnly(); prepared = true; }
  tray?.waking();
  if (main) {
    if (minimized || main.isMinimized()) main.restore();
    main.show();
    main.focus();
    return main;
  }
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const initial = layout(read(stateFile), screen.getAllDisplays(), display, testing && !benchmark);
  const dark = tray?.appearance().theme === 'dark';
  const win = main = new BrowserWindow({
    ...initial.bounds, minWidth: initial.minWidth, minHeight: initial.minHeight,
    show: false, title: 'HourInk', icon, frame: macOS,
    backgroundColor: dark ? '#101318' : '#f7f9f7',
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      additionalArguments: [...(sampleOnly ? [] : ['--timetrace-local']), ...(pipe ? ['--timetrace-prototype'] : []),
        ...(managedRecording ? ['--timetrace-managed-recording'] : []),
        ...(macOS ? ['--timetrace-macos'] : []),
        ...(firstUse ? ['--timetrace-guide'] : []),
        ...(app.isPackaged && !testing ? ['--timetrace-installed'] : []),
        ...(testing ? ['--timetrace-qa'] : []),
        ...(introPending && !blank ? ['--timetrace-intro'] : [])],
      contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false,
      devTools: !app.isPackaged || (testing && !benchmark),
    },
  });
  if (!blank) introPending = false;
  const web = win.webContents;
  displayChanged = trackWindow(win, screen, stateFile, testing && !benchmark);
  web.setWindowOpenHandler(() => ({ action: 'deny' }));
  // 只允许重新载入当前页面本身（恢复备份后刷新记录）；其他跳转一律拒绝。
  web.on('will-navigate', (event, url) => { if (url !== web.getURL()) event.preventDefault(); });
  web.on('will-attach-webview', event => event.preventDefault());
  web.on('did-start-navigation',(_event,_url,inPlace,mainFrame)=>{
    if (mainFrame && !inPlace) win.captionReady = win.closePrompt = win.settingsOpen = false;
  });
  win.on('maximize',()=>web.send('window.navigate',{page:'caption',maximized:true}));
  win.on('unmaximize',()=>web.send('window.navigate',{page:'caption',maximized:false}));
  win.on('close', event => {
    if (!quitting && win.settingsOpen) {
      event.preventDefault();
      web.send('window.navigate',{page:'back'});
    } else if (!quitting && tray?.park(win)) event.preventDefault();
  });
  // Windows may still report the old native bounds/state in a minimize callback.
  // Keep the event state until restore, including across quick-view changes.
  // Windows 下最小化或收起到托盘时，页面可见性有时仍为 visible。
  const notifyVisibility = (hidden = !visible(), suspended = false) => {
    if (!web.isDestroyed()) web.send('window.navigate', { page:'visibility', hidden, suspended });
  };
  const resumeWindow = () => setImmediate(() => {
    notifyVisibility();
    tray?.visibilityChanged();
  });
  const suspendWindow = () => {
    // 初次加载完成时窗口可能尚未显示，仅在用户实际收起窗口时结束开场。
    notifyVisibility(true, true);
    tray?.visibilityChanged();
    tray?.release();
  };
  web.on('did-finish-load', () => notifyVisibility());
  win.on('minimize', () => { minimized = true; suspendWindow(); });
  win.on('restore', () => { minimized = false; resumeWindow(); });
  win.on('show', resumeWindow);
  win.on('hide', suspendWindow);
  win.once('closed', () => {
    main = null;
    displayChanged = null;
    minimized = false;
    tray?.visibilityChanged();
    tray?.released();
  });
  win.once('ready-to-show', () => {
    place(win, initial);
    if (initial.maximized) win.maximize();
    win.show();
  });
  const demo = sampleOnly;
  win.loadURL(blank ? 'about:blank' : entry + (demo ? '?demo' : '')).catch(error => {
    if (win.isDestroyed()) return;
    console.error('无法加载 HourInk', error.code);
    win.close();
  });
  return win;
}

// 双击内部界面程序也只会走上面的最外层入口。
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_,argv) => { if (app.isReady() && !quitting && !benchmark && !silent(argv)) openMain(); });
  app.on('window-all-closed', () => { if (!benchmark && !tray) app.quit(); });
  const resident = pipe ? require('./resident.cjs')({pipe,first,profile,testing,openMain,current:()=>main}) : null;
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    const contract = require(join(root, 'shared/contracts/v1.cjs'));
    const data = sampleOnly ? null : require('./data.cjs')({
      root, profile, config, helper, contract, testing, visible, powerMonitor, resident, managedRecording,
      completed: result => tray?.completed(result), changed: () => tray?.update(),
    });
    const listeners = [];
    function system(kind, onBattery) {
      data?.power(kind === 'wake' ? 'resume' : kind, onBattery);
      if (kind === 'wake' || kind === 'clock') tray.refreshDay();
      if (kind !== 'suspend' && visible()) main.webContents.send('window.navigate',{page:'sync'});
    }
    if (!benchmark) {
      let quick;
      function quickSession() {
        if (!quick) { quick = session.fromPartition('quick'); localOnly(quick); }
        return quick;
      }
      tray = require('./tray.cjs')({ root, profile, config, icon, quickSession, data, openMain,
        current: () => main, visible, testing, contract, saver, resident, macOS });
      // One source of power events per mode. The resident also receives time changes.
      if (!resident) for (const event of ['suspend','resume','on-ac','on-battery']) {
        const handler = () => system(event === 'resume' ? 'wake' : event);
        powerMonitor.on(event,handler);
        listeners.push(() => powerMonitor.removeListener(event,handler));
      }
    }
    const installed = platform === 'win32' && process.arch === 'x64' && app.isPackaged &&
      !testing && !hasSample && process.execPath.toLowerCase() ===
        join(process.env.LOCALAPPDATA,'Programs',identity.profile,'win-unpacked','HourInk.exe').toLowerCase();
    const updates = installed ? require('./updates.cjs').createUpdates({
      profile, current:app.getVersion(),
      notify:state=>{
        if (main && !main.isDestroyed() && !main.webContents.isDestroyed())
          main.webContents.send('window.navigate',{page:'update',state});
      },
    }) : null;
    const preferences = require('./preferences.cjs')({profile, data, contract, testing, updates,
      restored: () => managedRecording ? tray?.refreshDay(true) : tray?.completed() });
    require('../ipc/index.cjs')(contract, () => main, openMain, data, tray, preferences, managedRecording);
    app.on('before-quit', event => {
      if (quitting) return;
      quitting = true;
      updates?.close();
      for (const remove of listeners) remove();
      tray?.close();
      if (data) {
        event.preventDefault();
        data.close().finally(() => app.quit());
      }
    });
    for (const event of ['display-added','display-removed','display-metrics-changed'])
      screen.on(event, screensChanged);
    if (resident) resident.ready({...tray.actions, system, busy:()=>updates?.busy() || tray.actions.busy()});
    else if (benchmark) await require('./bench.cjs')(openMain, profile);
    else if (testing && sampleOnly && process.env.TIMETRACE_IDLE_BENCH === '1')
      await require('./bench.cjs').resident(openMain,profile);
    else if (!silent(process.argv)) openMain();
  }).catch(error => {
    console.error(error);
    app.exit(1);
  });
}
