const { ipcMain } = require('electron');
const { entry, asset } = require('../main/assets.cjs');

module.exports = function register(contract, current, openMain, data, tray, startup, preferences) {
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
    win.setTitleBarOverlay({ color: '#00000000', symbolColor: dark ? '#eef2f7' : '#22312b', height: 56 });
  });
  ipcMain.handle('window.startup', (event,value) =>
    tray && sender(event) ? startup(value) : contract.error('FORBIDDEN'));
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
  handle('window.preferences', (win, sample, action, arg) => tray
    ? preferences(win, action, arg, sample || tray.demo()) : contract.error('FORBIDDEN'));
  for (const method of contract.methods) {
    handle(method, (win, sample, input) => {
      if (!contract.valid(method, input)) return contract.error('INVALID_ARGUMENT');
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
