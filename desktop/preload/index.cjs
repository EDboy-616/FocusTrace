const { contextBridge, ipcRenderer } = require('electron');

window.addEventListener('DOMContentLoaded', () => {
  const root = document.documentElement;
  const notify = () => ipcRenderer.send('window.appearance', root.dataset.theme === 'dark');
  new MutationObserver(notify).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  notify();
});
const local = process.argv.includes('--timetrace-local');
const managedRecording = process.argv.includes('--timetrace-managed-recording');
const invoke = method => (input = {}) => ipcRenderer.invoke(method, input);
const control = invoke('sync.control');
contextBridge.exposeInMainWorld('timeTrace', {
  mode: local ? 'local' : 'sample',
  version: 1,
  desktop: {
    prototype: process.argv.includes('--timetrace-prototype'),
    installed: process.argv.includes('--timetrace-installed'),
    qa: process.argv.includes('--timetrace-qa'),
    guide: process.argv.includes('--timetrace-guide'),
    intro: process.argv.includes('--timetrace-intro'),
    preferences: (action, arg) => ipcRenderer.invoke('window.preferences', action, arg),
    managedRecording,
    macOS: process.argv.includes('--timetrace-macos'),
    ...(managedRecording && { recording: action => ipcRenderer.invoke('window.recording',action) }),
    acknowledgeGap: () => ipcRenderer.invoke('window.recording','acknowledge'),
    closeBehavior: (action,remember) => ipcRenderer.invoke('window.closeBehavior',action,remember),
    caption: action => ipcRenderer.send('window.caption',action),
    update: invoke('window.desktop'),
    listen(callback) {
      const listener = (_, action) => callback(action);
      ipcRenderer.on('window.navigate', listener);
      return () => ipcRenderer.removeListener('window.navigate', listener);
    },
  },
  ...(local && {
    records: {
      getDay: invoke('records.getDay'), getDetails: invoke('records.getDetails'),
      getRange: invoke('records.getRange'), searchTitles: invoke('records.searchTitles'),
    },
    apps: { getIcons: invoke('apps.getIcons') },
  }),
  sync: {
    getStatus: invoke('sync.getStatus'),
    ...(local && { control: input => !managedRecording && ['start','install'].includes(input?.action)
      ? Promise.resolve({ok:false,error:{code:'FORBIDDEN'}}) : control(input),
      run: invoke('sync.run'), visible: invoke('sync.visible'),
      setPreferences: invoke('sync.setPreferences') }),
  },
  window: { openMain: invoke('window.openMain') },
});
