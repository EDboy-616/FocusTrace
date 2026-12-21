const { contextBridge, ipcRenderer } = require('electron');
const invoke = action => ipcRenderer.invoke('quick.action',action);
contextBridge.exposeInMainWorld('quickView', {
  getSummary: () => invoke('summary'),
  openMain: () => invoke('openMain'),
  total: () => invoke('total'),
  app: index => Number.isInteger(index) && index >= 0 && index < 5 ? invoke(index) : undefined,
  close: () => invoke('close'),
  listen(update) {
    const redraw = (_,state) => update(state);
    ipcRenderer.on('quick.change',redraw);
    return () => ipcRenderer.removeListener('quick.change',redraw);
  },
});

// 首次填好页面后等待一帧绘制，避免把空白窗口或默认配色展示给用户。
window.addEventListener('quick-rendered', () => {
  requestAnimationFrame(() => requestAnimationFrame(() => ipcRenderer.send('quick.ready')));
}, { once:true });
