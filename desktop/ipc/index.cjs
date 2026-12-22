const { entry, asset } = require('../main/assets.cjs');

module.exports = function register(contract, current, openMain, data, tray, preferences,
  managedRecording, ipcMain = require('electron').ipcMain) {
  const page = asset(entry);
  function sender({ sender, senderFrame: frame }) {
    const win = current();
    return win && sender === win.webContents && frame && frame === sender.mainFrame &&
      asset(frame.url) === page ? win : null;
  }
  ipcMain.on('window.appearance', (event, dark) => {
    const win = sender(event);
    if (!win || typeof dark !== 'boolean') return;
    win.setBackgroundColor(dark ? '#101318' : '#f7f9f7');
  });
  ipcMain.on('window.caption',(event,action)=>{
    const win=sender(event);
    if (!win) return;
    if (action==='ready') {
      win.captionReady=true;
      win.webContents.send('window.navigate',{page:'caption',maximized:win.isMaximized()});
      return;
    }
    if (action==='cancelClose') { win.closePrompt=false; return; }
    if (action==='settings' || action==='back') { win.settingsOpen=action==='settings'; return; }
    if (win.settingsOpen) return;
    if (action==='close') win.close();
    if (action==='minimize') win.minimize();
    if (action==='maximize') win.isMaximized() ? win.unmaximize() : win.maximize();
  });
  const demo = event => new URL(event.senderFrame.url).searchParams.has('demo');
  ipcMain.handle('window.desktop', (event, prefs) =>
    tray && sender(event) ? tray.settings(prefs, demo(event)) : contract.error('FORBIDDEN'));

  function handle(method, run) {
    ipcMain.handle(method, async (event, ...args) => {
      const win = sender(event);
      if (!win) return contract.error('FORBIDDEN');
      try {
        return await run(win, demo(event), ...args);
      } catch {
        return contract.error('DATA_UNAVAILABLE');
      } finally {
        tray?.release();
      }
    });
  }
  handle('window.closeBehavior',(win,_sample,action,remember)=>
    tray ? tray.closeBehavior(win,action,remember) : contract.error('UNAVAILABLE'));
  handle('window.recording',(_win,sample,action)=>{
    if (!managedRecording && (action !== 'acknowledge' || sample || !data)) return contract.error('FORBIDDEN');
    return tray && [undefined,'background','linked','login','stop','resume','acknowledge'].includes(action)
      ? tray.mode(action) : contract.error('INVALID_ARGUMENT');
  });
  handle('window.preferences', (win, sample, action, arg) => tray
    ? preferences(win, action, arg, sample || tray.demo()) : contract.error('FORBIDDEN'));
  for (const method of contract.methods) {
    handle(method, (win, sample, input) => {
      if (!contract.valid(method, input)) return contract.error('INVALID_ARGUMENT');
      if (!managedRecording && method === 'sync.control' && ['start','install'].includes(input.action))
        return contract.error('FORBIDDEN');
      if (!data || method === 'window.openMain') return contract.dispatch(method, input, openMain);
      if (sample) return contract.error('FORBIDDEN');
      if (method === 'sync.control' && ['pause','resume'].includes(input.action)) {
        if (tray.demo()) return contract.error('FORBIDDEN');
        tray.actions.pause(input.action === 'pause', true);
        return data.request('sync.getStatus', {});
      }
      if (method === 'sync.visible' && (!win.isVisible() || win.isMinimized()))
        return data.request('sync.getStatus', {});
      return data.request(method, input);
    });
  }
};
