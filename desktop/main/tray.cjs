const { app, dialog, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage, nativeTheme } = require('electron');
const { join } = require('node:path');
const { existsSync } = require('node:fs');
const { ttl } = require('../workers/summary-cache.cjs');
const { read, save } = require('./layout.cjs');
const { chooseMaterial, applyMaterial, quickFrame, quickShape } = require('./material.cjs');
const position = require('./position.cjs');
const url = 'timetrace://app/quick.html';

module.exports = function createTray({ root, profile, config, icon, quickSession, data, openMain, current, visible, testing, contract, saver, resident, macOS }) {
  const { example } = require(join(root, 'shared/contracts/summary.cjs'));
  const file = join(config, 'tray.json');
  const saved = read(file);
  const closeActions = ['ask','tray','exit'];
  // Older releases derived retain from the recording mode. It was never a close preference.
  const prefs = { closeAction: closeActions.includes(saved?.closeAction) ? saved.closeAction : 'ask',
    memory: ['fast','low'].includes(saved?.memory) ? saved.memory : 'balanced',
    notified: !!saved?.notified, paused: !!saved?.paused, saver };
  const flag = join(config,'paused.json');
  if (resident && existsSync(flag)) prefs.paused = read(flag) !== false;
  data?.pause(prefs.paused);
  const tray = resident ? null : new Tray(nativeImage.createFromPath(icon));
  const sample = !data;
  let style = { view: 'd', theme: 'light', skin: 'auto', palette:'custom', motion: 'normal', font: 'normal', estimates: false };
  let followSystem = false, material = 'solid', nativeFrame = false;
  function preferredMaterial() {
    return chooseMaterial(process.platform, process.getSystemVersion(), nativeTheme,
      app.isHardwareAccelerationEnabled());
  }
  function surface(wanted = preferredMaterial()) {
    // 窗口创建后不能切换透明模式。关闭透明效果立即生效，重新开启时在下次弹出使用亚克力。
    material = nativeFrame ? applyMaterial(quick, wanted, material, style.theme === 'dark')
      : wanted === 'acrylic' ? 'solid' : wanted;
  }
  function systemChanged() {
    if (followSystem) style.theme = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
    if (quick && !quick.isDestroyed()) surface();
    update();
  }
  nativeTheme.on('updated', systemChanged);
  let quick, closing, dismissing, recycle, single, interval, blurredAt = 0, syncing;
  let revision = 0, cache, inFlight;
  const tip = text => tray?.setToolTip('HourInk · ' + (text || (sample ? '示例数据' :
    prefs.paused ? '同步已暂停' : macOS ? '点按查看速览' : '单击看速览，双击打开')));
  tip();

  function release() {
    if (!closing) data?.release();
  }
  function destroyQuick() {
    clearTimeout(single);
    clearInterval(interval);
    if (!quick || quick.isDestroyed() || dismissing) return;
    dismissing = true;
    const win = quick;
    // 先隐藏完整窗口，让当前的按键或点击处理完成，再释放渲染进程。
    if (win.isVisible()) win.hide();
    if (closing) win.destroy();
    else setTimeout(() => { if (!win.isDestroyed()) win.destroy(); }, 50);
  }
  function send(action) {
    const win = openMain();
    const web = win.webContents;
    const deliver = () => { if (!web.isDestroyed()) web.send('window.navigate', action); };
    if (web.isLoadingMainFrame() || !web.getURL()) web.once('did-finish-load', deliver);
    else deliver();
  }

  // 主进程只保留最后一份无标题摘要。换日、时区、来源、估算开关和同步都会使其失效。
  function key() {
    return [revision, new Date().toDateString(), Intl.DateTimeFormat().resolvedOptions().timeZone].join('/');
  }
  function fresh() {
    const now = Date.now();
    return cache?.key === key() && (sample || (now >= cache.created && now-cache.created < ttl));
  }
  function payload() {
    return { ...style, material, sample, health:data?.health(), quality:data?.quality(), authorized:data?.authorized(), paused: !sample && prefs.paused,
      macOS, summary: fresh() ? cache.value : null };
  }
  function update() {
    if (quick && !quick.isDestroyed()) quick.webContents.send('quick.change', payload());
  }
  async function summary() {
    const token = key();
    if (fresh()) return payload();
    if (inFlight?.key === token) return inFlight.promise;
    const promise = (async () => {
      let value, created = Date.now();
      if (sample) value = example();
      else {
        const result = await data.request('records.getSummary', {
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, estimates: style.estimates,
        });
        if (result.ok) {
          value = result.data;
          created = result.cachedAt ?? created;
        }
      }
      if (value && token === key()) cache = { key: token, value, created };
      return payload();
    })();
    inFlight = { key: token, promise };
    try { return await promise; }
    finally {
      if (inFlight?.promise === promise) inFlight = null;
      release();
    }
  }
  function invalidate() {
    revision++;
    cache = null;
    if (quick) summary().then(update).catch(update);
  }
  function settings(input) {
    const allowed = { view: ['a','b','c','d'], skin: ['auto','jade','blue','amber','violet'],
      theme: ['light','dark'], motion: ['normal','reduce'], font: ['small','normal','large','xl'] };
    if (typeof input?.skin === 'string' && /^h(?:[0-9]|[1-9][0-9]|[12][0-9]{2}|3[0-5][0-9])$/.test(input.skin))
      allowed.skin.push(input.skin);
    if (!input || !Object.keys(allowed).every(k => allowed[k].includes(input[k])) ||
        typeof input.estimates !== 'boolean') return contract.error('INVALID_ARGUMENT');
    const estimates = !macOS && input.estimates;
    const reset = style.estimates !== estimates;
    const previousTheme = style.theme;
    followSystem = input.system === true;
    style = Object.fromEntries(Object.keys(allowed).map(k => [k,input[k]]));
    // 旧档案和手选色仍用原色轴。与主窗口一样区分定稿配色及相同色相的自定义配色。
    style.palette = input.palette === 'signature' ? 'signature' : 'custom';
    style.estimates = estimates;
    if (followSystem) style.theme = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
    if (previousTheme !== style.theme && quick && !quick.isDestroyed()) surface();
    if (!resident && ['low','balanced','fast'].includes(input.memory)) {
      prefs.memory = input.memory;
      if (typeof input.saver === 'boolean') prefs.saver = input.saver;
    }
    const appearance = {...style,system:followSystem};
    if (prefs.sample !== sample || JSON.stringify(prefs.appearance) !== JSON.stringify(appearance) ||
        typeof input.memory === 'string') {
      prefs.sample = sample;
      prefs.appearance = appearance;
      save(file,prefs);
    }
    tip();
    if (reset) invalidate();
    else update();
    return contract.ok({ linked:!!resident?.linked(), memory:prefs.memory, saver:prefs.saver, restart:prefs.saver!==saver });
  }

  // 静默启动只还原经过同样校验的外观，不用先加载主窗口。
  if (saved?.appearance) settings(saved.appearance);
  data?.sample(sample);
  if (followSystem) systemChanged();

  const bounds = () => resident ? (resident.bounds() || {}) : tray.getBounds();
  function placement(icon) {
    const rect = icon?.width && icon.height ? icon : bounds();
    const place = macOS ? position.menuPlacement : position.placement;
    return place(screen, rect, screen.getCursorScreenPoint());
  }
  function toggle(guard = 0, trayBounds) {
    clearTimeout(single);
    if (closing) return;
    if (quick) return destroyQuick();
    data?.refreshOnOpen();
    data?.check().then(update).catch(() => {});
    const revealAt = performance.now() + guard;
    const target = placement(trayBounds);
    const wanted = preferredMaterial();
    nativeFrame = wanted === 'acrylic';
    const win = quick = new BrowserWindow({
      ...target, frame: false, ...quickFrame(nativeFrame), hasShadow:false, show: false, skipTaskbar: true, alwaysOnTop: true,
      resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
      title: 'HourInk · 速览', icon,
      webPreferences: { session: quickSession(), sandbox: true, contextIsolation: true,
        nodeIntegration: false, devTools: testing, preload: join(__dirname,'../preload/quick.cjs') },
    });
    material = 'solid';
    surface(wanted);
    // 主窗口可见时，让标题栏的墨点与速览呼应；静默启动和恢复窗口不播放。
    if (visible() && current() && !current().isDestroyed())
      current().webContents.send('window.navigate', { page:'quick', ...trayBounds });
    win.webContents.setWindowOpenHandler(() => ({ action:'deny' }));
    win.webContents.on('will-navigate', e => e.preventDefault());
    win.webContents.on('before-input-event', (e,i) => {
      if (i.key === 'Escape') { e.preventDefault(); destroyQuick(); }
    });
    win.on('blur', () => {
      if (closing || dismissing || quick !== win || win.isDestroyed()) return;
      const p = screen.getCursorScreenPoint(), r = bounds();
      if (r?.width && p.x >= r.x && p.y >= r.y && p.x < r.x+r.width && p.y < r.y+r.height)
        blurredAt = Date.now();
      destroyQuick();
    });
    win.once('closed', () => {
      clearInterval(interval);
      clearTimeout(single);
      quick = null;
      dismissing = false;
      release();
    });
    // 等摘要和主题都绘制完成再一次显示。慢查询时最多额外等 600 ms，随后展示加载提示。
    let painted = false, prepared = false;
    function scheduleShow() {
      if (quick !== win || closing || dismissing || win.isDestroyed() || !painted || win.isVisible()) return;
      clearTimeout(single);
      const delay = Math.max(0, revealAt - performance.now(), prepared ? 0 : 600);
      single = setTimeout(() => {
        if (quick !== win || closing || dismissing || win.isDestroyed()) return;
        win.show();
        win.focus();
        interval = setInterval(() => {
          if (!fresh()) summary().then(update).catch(update);
        }, 15000);
      }, delay);
    }
    win.once('ready-to-show', () => {
      if (quick !== win || closing || dismissing || win.isDestroyed()) return;
      // 按内容区补偿原生边框。用取整后的外框反推会在 175% 缩放时多减两像素。
      win.setBounds(target);
      if (nativeFrame) {
        const { width, height } = win.getContentBounds();
        if (width !== target.width || height !== target.height)
          win.setBounds({ ...target, width:2*target.width-width, height:2*target.height-height });
      } else if (process.platform === 'win32') win.setShape(quickShape(target));
      painted = true;
      scheduleShow();
    });
    win.webContents.ipc.once('quick.ready', event => {
      // A late renderer acknowledgement can follow Escape, blur or window recycling.
      if (quick !== win || closing || dismissing || win.isDestroyed() || event.sender.isDestroyed()) return;
      const frame = event.senderFrame;
      if (!frame || frame !== win.webContents.mainFrame || frame.url !== url) return;
      prepared = true;
      scheduleShow();
    });
    win.loadURL(url).catch(() => { if (!win.isDestroyed()) win.destroy(); });
  }
  ipcMain.handle('quick.action', async (event, action) => {
    if (!quick || quick.isDestroyed() || event.sender.isDestroyed() || !event.senderFrame || event.sender !== quick.webContents || event.senderFrame !== quick.webContents.mainFrame ||
        event.senderFrame.url !== url) return contract.error('FORBIDDEN');
    if (action === 'summary') {
      try { return contract.ok(await summary()); }
      catch { return contract.error('DATA_UNAVAILABLE'); }
    }
    if (action === 'close') destroyQuick();
    else if (action === 'openMain') openMain();
    else if (action === 'total') send({ page:'overview' });
    else if (Number.isInteger(action) && action >= 0 && cache?.key === key() && cache.value.top[action])
      send({ page:'apps', key:cache.value.top[action].key });
    else return contract.error('INVALID_ARGUMENT');
    return contract.ok({});
  });
  function pause(value, fromSettings = false) {
    if (!data || (sample && !resident)) return;
    if (fromSettings) require('../workers/access.cjs').store(config,'paused.json',value);
    prefs.paused = typeof value === 'boolean' ? value : !prefs.paused;
    data.pause(prefs.paused);
    save(file,prefs);
    tip();
    update();
    current()?.webContents.send('window.navigate',{ page:'sync' });
    if (!macOS && !testing && process.platform === 'win32') tray?.displayBalloon({ title:'HourInk', content: prefs.paused ?
      '同步已暂停。ActivityWatch 仍可记录，恢复后会尝试补上这段时间。' : '已按之前的设置恢复同步。' });
  }
  async function sync() {
    if (sample || prefs.paused || syncing) return;
    const job = syncing = data.request('sync.run',{});
    tip('正在同步');
    try {
      const result = await job;
      if (closing || sample) return;
      tip(result.data?.sync?.ok ? '同步完成' : '同步未完成，保留上次记录');
    } finally { syncing = null; release(); }
  }
  function menu() {
    return Menu.buildFromTemplate([
      { label:'打开 HourInk', click: () => openMain() },
      { type:'separator' },
      { label:'立即同步', enabled:!sample && data.authorized() && !prefs.paused && !syncing, click:sync },
      { label:prefs.paused ? '恢复同步' : '暂停同步', enabled:!sample, click:pause },
      { type:'separator' },
      { label:'设置', click:() => send({ page:'settings' }) },
      { label:'退出', click:() => app.quit() },
    ]);
  }
  let exiting = false;
  async function requestExit() {
    if (exiting || closing) return;
    exiting = true;
    clearTimeout(single);
    destroyQuick();
    try {
      await data?.opening?.();
      if (resident) resident.exit(); else app.quit();
      return;
    } catch {
      dialog.showErrorBox('HourInk','退出未完成，请重试。');
    } finally {
      exiting = false;
    }
  }
  function click(guard,icon) {
    if (Date.now() - blurredAt < 240 || quick) return destroyQuick();
    toggle(guard,icon);
  }
  tray?.on('click', (_event, icon) => click(300,icon));
  tray?.on('double-click', () => openMain());
  tray?.on('right-click', () => { clearTimeout(single); destroyQuick(); tray.popUpContextMenu(menu()); });
  tray?.on('balloon-click', () => openMain());
  // 只在随机 QA 实例中提供主进程测试入口，页面不具备模拟托盘输入的权限。
  if (testing) app.timeTraceQA = { tray, toggle, menu, bounds: () => placement(), summary, sync, pause };

  return {
    actions: { click, sync, pause, requestExit, dismiss:destroyQuick, settings:()=>send({page:'settings'}), busy:()=>exiting || data?.busy() },
    appearance: () => ({ ...style, material, nativeFrame }),
    demo: () => sample, settings, release,
    mode:action => data ? data.changeMode(action) : contract.error('UNAVAILABLE'),
    closeBehavior(win, action, remember) {
      if (action === undefined) return contract.ok(prefs.closeAction);
      const answering = remember !== undefined;
      if (!closeActions.includes(action) ||
          (answering && (!win.closePrompt || typeof remember !== 'boolean' || action === 'ask')))
        return contract.error('INVALID_ARGUMENT');
      if (!answering || remember) {
        require('../workers/access.cjs').store(config,'tray.json',{...prefs,closeAction:action});
        prefs.closeAction = action;
      }
      if (answering) {
        win.closePrompt = false;
        win.closeDecision = action;
        setImmediate(()=>{ if (!win.isDestroyed()) win.close(); });
      }
      return contract.ok(prefs.closeAction);
    },
    update,
    visibilityChanged: () => data?.visibilityChanged(),
    refreshDay(force = false) { if (!closing && (force || !fresh())) invalidate(); },
    completed(result) {
      if (closing || sample) return;
      invalidate();
      if (visible()) current().webContents.send('window.navigate',{page:'sync'});
      // 安装版的数据进程已在同步时写入速览缓存，窗口关闭时无需再次查库。
      else if (!resident && !quick && result?.ok) summary().catch(() => {});
    },
    waking() { data?.refreshOnOpen(); clearTimeout(single); clearTimeout(recycle); destroyQuick(); },
    released: release,
    park(win) {
      if (closing || tray?.isDestroyed()) return false;
      if (macOS) {
        // 关闭主窗口不退出、不暂停，保留筛选供菜单栏再次唤起。
        win.webContents.send('window.navigate',{page:'park'});
        win.hide();
        return true;
      }
      const action = win.closeDecision || prefs.closeAction;
      win.closeDecision = null;
      if (action === 'ask' && win.captionReady && !win.webContents.isCrashed()) {
        win.closePrompt = true;
        win.webContents.send('window.navigate',{page:'closePrompt',recording:data?.recording()});
        return true;
      }
      if (action !== 'tray') {
        requestExit();
        return true;
      }
      if (resident) return false;
      win.webContents.send('window.navigate',{ page:'park' });
      win.hide();
      if (!prefs.notified) {
        prefs.notified = true;
        save(file,prefs);
        if (!testing && process.platform === 'win32') tray?.displayBalloon({ title:'HourInk 仍在右下角运行',
          content:'单击图标看速览，双击打开 HourInk，右键可以退出。' });
      }
      clearTimeout(recycle);
      recycle = setTimeout(() => {
        if (current() === win && !win.isVisible()) win.destroy();
      }, { low:0, balanced:60000, fast:300000 }[prefs.memory]);
      return true;
    },
    close() {
      nativeTheme.removeListener('updated',systemChanged);
      closing = true;
      clearTimeout(single);
      clearTimeout(recycle);
      destroyQuick();
      tray?.destroy();
    },
  };
};
