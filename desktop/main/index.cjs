const { app, BrowserWindow, Menu, protocol, screen, session, powerMonitor } = require('electron');
const { existsSync, mkdirSync, promises: fs } = require('node:fs');
const { join, extname } = require('node:path');
const { entry, asset } = require('./assets.cjs');
const { layout, read, save } = require('./layout.cjs');

const qa = process.env.TIMETRACE_QA;
const testing = /^[a-f0-9]{32}$/.test(qa || '');
const benchmark = testing && process.env.TIMETRACE_BENCH === '1';
const sampleOnly = benchmark || (testing && process.env.TIMETRACE_QA_DATA !== '1');
const pipe = process.env.TIMETRACE_RESIDENT_PIPE;
const first = process.env.TIMETRACE_INITIAL;
delete process.env.TIMETRACE_RESIDENT_PIPE;
delete process.env.TIMETRACE_INITIAL;
const channel = testing ? 'QA-' + qa : app.isPackaged ? 'Prototype041' : 'Dev041';
const profile = join(process.env.LOCALAPPDATA, 'TimeTrace-' + channel);
mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);
app.setPath('sessionData', profile);
app.setAppLogsPath(join(profile, 'logs'));
app.setAppUserModelId('local.timetrace.' + channel);
app.enableSandbox();
// 仅旧版对照测试和非打包开发入口保留原开关。Rust 原型始终保留完整绘制。
const saver = !pipe && (testing || !app.isPackaged) && read(join(profile,'tray.json'))?.saver === true;
if (saver) app.disableHardwareAcceleration();

const root = app.isPackaged ? app.getAppPath() : join(__dirname, '../..');
const design = join(root, 'design');
const icon = app.isPackaged ? join(process.resourcesPath, 'TimeTrace.ico') : join(__dirname, '../icons/ink.ico');
const stateFile = join(profile, 'window.json');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.ico': 'image/x-icon' };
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
        const { view, theme, skin, font, motion, material } = tray.appearance();
        body = body.toString().replace('<html lang="zh-CN">', '<html lang="zh-CN" ' +
          Object.entries({view,theme,skin,font,motion,material}).map(([k,v]) => 'data-'+k+'="'+v+'"').join(' ') + '>');
      }
      if (file === 'today-v4.html') body = body.toString().replace('</head>',
        '<link rel="stylesheet" href="desktop.css"><script defer src="desktop.js"></script></head>');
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

let main, tray, quitting = false, prepared = false;
const visible = () => !!main && !main.isDestroyed() && main.isVisible() && !main.isMinimized();
const silent = argv => argv.includes('--tray');
function remember(win) {
  const bounds = win.getNormalBounds();
  save(stateFile, { bounds, maximized: win.isMaximized(), displayId: screen.getDisplayMatching(bounds).id });
}

function fit() {
  if (!main || main.isMinimized()) return;
  const bounds = main.getNormalBounds();
  const display = screen.getDisplayMatching(bounds);
  const next = layout({ bounds, displayId: display.id }, [display], display, testing && !benchmark);
  main.setMinimumSize(next.minWidth, next.minHeight);
  if (!main.isMaximized() && Object.keys(bounds).some(k => bounds[k] !== next.bounds[k]))
    main.setBounds(next.bounds);
}

function openMain(blank = false) {
  if (!prepared) { localOnly(); prepared = true; }
  tray?.waking();
  if (main) {
    if (main.isMinimized()) main.restore();
    main.show();
    main.focus();
    return main;
  }
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const initial = layout(read(stateFile), screen.getAllDisplays(), display, testing && !benchmark);
  const win = main = new BrowserWindow({
    ...initial.bounds, minWidth: initial.minWidth, minHeight: initial.minHeight,
    show: false, title: '时迹 · 示例', icon, titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#22312b', height: 56 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      additionalArguments: [...(sampleOnly ? [] : ['--timetrace-local']), ...(pipe ? ['--timetrace-prototype'] : [])],
      contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false,
      devTools: !app.isPackaged || (testing && !benchmark),
    },
  });
  const web = win.webContents;
  web.setWindowOpenHandler(() => ({ action: 'deny' }));
  web.on('will-navigate', event => event.preventDefault());
  web.on('will-attach-webview', event => event.preventDefault());
  win.on('close', event => {
    remember(win);
    if (!quitting && tray?.park(win)) event.preventDefault();
  });
  win.on('hide', () => tray?.release());
  win.on('minimize', () => tray?.release());
  win.once('closed', () => { main = null; tray?.released(); });
  win.once('ready-to-show', () => {
    // 分数 DPI 下构造窗口、设置边界均可能向外取整。按实测偏差校正，避免逐次重启放大。
    const wanted = initial.bounds;
    const actual = win.getBounds();
    if (Object.keys(actual).some(key => actual[key] !== wanted[key])) {
      win.setBounds(wanted);
      const measured = win.getBounds();
      if (measured.width > wanted.width || measured.height > wanted.height) {
        win.setBounds({
          ...wanted,
          width: Math.max(initial.minWidth, 2 * wanted.width - measured.width),
          height: Math.max(initial.minHeight, 2 * wanted.height - measured.height),
        });
      }
    }
    if (initial.maximized) win.maximize();
    win.show();
  });
  const demo = sampleOnly || (tray?.demo() ?? !existsSync(join(profile, 'data/events.db')));
  win.loadURL(blank ? 'about:blank' : entry + (demo ? '?demo' : '')).catch(error => {
    if (win.isDestroyed()) return;
    console.error('无法加载时迹', error.code);
    win.close();
  });
  return win;
}

// 双击内部界面程序也只启动最外层入口，不额外创建托盘。
if (!pipe && app.isPackaged && !testing) {
  const exe = join(process.resourcesPath,'../../TimeTrace.exe');
  require('node:child_process').spawn(exe,[],{stdio:'ignore',detached:true}).unref();
  app.exit();
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_,argv) => { if (app.isReady() && !quitting && !benchmark && !silent(argv)) openMain(); });
  app.on('window-all-closed', () => { if (!benchmark && !tray) app.quit(); });
  const resident = pipe ? require('./resident.cjs')({pipe,first,profile,testing,openMain,current:()=>main}) : null;
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    const contract = require(join(root, 'shared/contracts/v1.cjs'));
    const helper = app.isPackaged ? join(process.resourcesPath, 'WindowsIcons.exe') :
      join(root, 'node_modules/.cache/timetrace/WindowsIcons.exe');
    const data = sampleOnly ? null : require('./data.cjs')({
      root, profile, helper, contract, testing, visible, powerMonitor, resident,
      completed: result => tray?.completed(result),
    });
    const listeners = [];
    if (!benchmark) {
      let quick;
      function quickSession() {
        if (!quick) { quick = session.fromPartition('quick'); localOnly(quick); }
        return quick;
      }
      tray = require('./tray.cjs')({ root, profile, icon, quickSession, data, openMain,
        current: () => main, visible, testing, contract, saver, resident });
      for (const event of ['suspend','resume','on-ac','on-battery']) {
        const handler = () => {
          data?.power(event);
          if (event === 'resume') tray.refreshDay();
          if (event !== 'suspend' && visible()) main.webContents.send('window.navigate',{page:'sync'});
        };
        powerMonitor.on(event,handler);
        listeners.push(() => powerMonitor.removeListener(event,handler));
      }
    }
    const startup = resident ? () => contract.error('UNAVAILABLE') : require('./startup.cjs')(app, testing, contract);
    require('../ipc/index.cjs')(contract, () => main, openMain, data, tray, startup);
    app.on('before-quit', event => {
      if (quitting) return;
      quitting = true;
      for (const remove of listeners) remove();
      tray?.close();
      if (data) {
        event.preventDefault();
        data.close().finally(() => app.quit());
      }
    });
    screen.on('display-removed', fit);
    screen.on('display-metrics-changed', fit);
    if (resident) resident.ready(tray.actions);
    else if (benchmark) await require('./bench.cjs')(openMain, profile);
    else if (testing && sampleOnly && process.env.TIMETRACE_IDLE_BENCH === '1')
      await require('./bench.cjs').resident(openMain,profile);
    else if (!silent(process.argv)) openMain();
  }).catch(error => {
    console.error(error);
    app.exit(1);
  });
}
