const { join } = require('node:path');
const identity = require('./identity.cjs');
const { macIcon } = require('./assets.cjs');

// 在建立档案和加载平台组件之前选择入口。管道和环境变量不能授予平台能力。
function desktopLaunch({ platform, app, env, resourcesPath }) {
  const windows = platform === 'win32';
  const qa = env.TIMETRACE_QA;
  const testing = /^[a-f0-9]{32}$/.test(qa || '');
  const pipe = windows ? env.TIMETRACE_RESIDENT_PIPE : undefined;
  if (windows && !pipe && app.isPackaged && !testing)
    return { launcher:join(resourcesPath, '../../HourInk.exe') };

  const root = app.isPackaged ? app.getAppPath() : join(__dirname, '../..');
  const base = windows ? env.LOCALAPPDATA : app.getPath('appData');
  const name = testing ? 'TimeTrace-QA-' + qa : app.isPackaged ? identity.profile : 'FocusTrace-Dev041';
  const profile = join(base, name);
  const config = testing ? profile : join(profile, 'config');
  const icons = app.isPackaged ? resourcesPath : join(__dirname, '../icons');
  const icon = windows ? join(icons,app.isPackaged ? 'HourInk.ico' : 'hourink.ico') : join(root,'design',macIcon);
  const helper = windows ? join(app.isPackaged ? resourcesPath : join(root, 'node_modules/.cache/timetrace'), 'WindowsIcons.exe') : '';
  return { platform, root, profile, config, icon, helper, testing, pipe, managedRecording:windows, macOS:platform === 'darwin' };
}

module.exports = { desktopLaunch };
