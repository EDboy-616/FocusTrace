const { ipcMain } = require('electron');
const { entry, asset } = require('../main/assets.cjs');

module.exports = function register(contract, current, openMain, data, tray, startup, preferences) {
  ipcMain.on('window.appearance', (event, dark) => {
    const win = current();
    if (win && event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame &&
        asset(event.senderFrame.url) === asset(entry) && typeof dark === 'boolean') {
      win.setBackgroundColor(dark ? '#101318' : '#f7f9f7');
      win.setTitleBarOverlay({ color: '#00000000', symbolColor: dark ? '#eef2f7' : '#22312b', height: 56 });
    }
  });
  ipcMain.handle('window.startup', (event,value) => {
    const web = current()?.webContents;
    if (!web || event.sender !== web || !event.senderFrame || event.senderFrame !== web.mainFrame ||
        asset(event.senderFrame.url) !== asset(entry) || !tray) return contract.error('FORBIDDEN');
    return startup(value);
  });
  ipcMain.handle('window.preferences', async (event, action, arg) => {
    const win = current(), frame = event.senderFrame;
    if (!win || !tray || event.sender !== win.webContents || !frame || frame !== win.webContents.mainFrame ||
        asset(frame.url) !== asset(entry)) return contract.error('FORBIDDEN');
    try {
      return await preferences(win, action, arg, new URL(frame.url).searchParams.has('demo') || tray.demo());
    } catch {
      return contract.error('DATA_UNAVAILABLE');
    } finally {
      tray.release();
    }
  });
  ipcMain.handle('window.desktop', (event, prefs) => {
    const win = current();
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame ||
        asset(event.senderFrame.url) !== asset(entry) || !tray) return contract.error('FORBIDDEN');
    return tray.settings(prefs, new URL(event.senderFrame.url).searchParams.has('demo'));
  });
  for (const method of contract.methods) {
    ipcMain.handle(method, async (event, input) => {
      const web = current()?.webContents;
      const frame = event.senderFrame;
      if (!web || event.sender !== web || !frame || frame !== web.mainFrame ||
          asset(frame.url) !== asset(entry)) return contract.error('FORBIDDEN');
      if (!contract.valid(method, input)) return contract.error('INVALID_ARGUMENT');
      if (!data || method === 'window.openMain') return contract.dispatch(method, input, openMain);
      if (new URL(frame.url).searchParams.has('demo')) return contract.error('FORBIDDEN');
      try {
        if (method === 'sync.visible' && (!current().isVisible() || current().isMinimized()))
          return await data.request('sync.getStatus', {});
        return await data.request(method, input);
      } catch {
        return contract.error('DATA_UNAVAILABLE');
      } finally {
        tray?.release();
      }
    });
  }
};
