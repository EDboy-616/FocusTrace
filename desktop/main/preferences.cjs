const { app, screen, shell, clipboard } = require('electron');
const { join } = require('node:path');
const fs = require('node:fs/promises');
const { layout, place } = require('./layout.cjs');
const { databaseFile } = require('../workers/storage.cjs');
const { isBackupName } = require('../workers/protect.cjs');

module.exports = function preferences({ profile, data, contract, testing, restored }) {
  const { ok, error } = contract;
  const backups = join(profile,'backups');
  async function directory(path) {
    const info = await fs.lstat(path);
    if (!info.isDirectory() || info.isSymbolicLink()) throw Error('unsafe directory');
  }
  async function bytes(file) {
    try {
      const info = await fs.lstat(file);
      if (info.isFile() && info.nlink === 1) return info.size;
      throw Error('unsafe file');
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      return 0;
    }
  }
  // No arbitrary paths, commands, URLs or clipboard content from the renderer.
  return async (win, action, arg, demo) => {
    const display = screen.getDisplayMatching(win.getBounds());
    const version = app.getVersion();
    const health = !demo && data?.health();
    const diagnostics = ['FocusTrace '+version, 'Windows '+require('node:os').release()+' '+process.arch,
      'Electron '+process.versions.electron, 'Chromium '+process.versions.chrome,
      '显示器 '+screen.getAllDisplays().length+' 台，当前缩放 '+Math.round(display.scaleFactor*100)+'%',
      ...(health ? ['ActivityWatch '+(health.version || '—')+' · '+health.state+' · '+new Date(health.checked).toISOString()] : [])].join('\n');
    switch (action) {
      case 'about': return ok({version, diagnostics});
      case 'copy':
        if (!testing) clipboard.writeText(diagnostics);
        return ok({});
      case 'updates':
        if (!testing) await shell.openExternal('https://github.com/EDboy-616/FocusTrace/releases');
        return ok({});
      case 'reset-window': {
        if (win.isFullScreen()) return error('UNAVAILABLE');
        if (win.isMaximized()) win.unmaximize();
        const next = layout(null,[display],display,testing);
        win.setMinimumSize(next.minWidth,next.minHeight);
        place(win,next);
        return ok({});
      }
      case 'storage': case 'backup': case 'open-data': case 'open-backups':
      case 'backups': case 'verify-backup': case 'restore': break;
      default: return error('INVALID_ARGUMENT');
    }
    if (!data || demo) return error('FORBIDDEN');
    const file = databaseFile(profile,true);
    if (action === 'backup') return data.request('storage.backup',{});
    if (action === 'backups') return data.request('storage.backups',{});
    if (action === 'verify-backup') {
      if (!isBackupName(arg)) return error('INVALID_ARGUMENT');
      return data.request('storage.verifyBackup',{name:arg});
    }
    if (action === 'restore') {
      if (!isBackupName(arg)) return error('INVALID_ARGUMENT');
      const result = await data.request('storage.restore',{name:arg});
      if (result.ok) restored?.();
      return result;
    }
    if (action === 'storage') {
      const sizes = await Promise.all(['','-wal','-shm','-journal'].map(suffix=>bytes(file+suffix)));
      const result = await data.request('storage.inspect',{});
      return result.ok ? ok({...result.data, path:file, bytes:sizes.reduce((a,b)=>a+b,0)}) : result;
    }
    const folder = action === 'open-data' ? join(profile,'data') : backups;
    if (folder === backups) await fs.mkdir(folder,{recursive:true});
    await directory(folder);
    if (!testing && await shell.openPath(folder)) return error('UNAVAILABLE');
    return ok({});
  };
};