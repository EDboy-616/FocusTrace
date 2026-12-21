const { build, Platform, Arch } = require('electron-builder');
const { dirname, resolve } = require('node:path');
const { execFileSync } = require('node:child_process');
const { unlink } = require('node:fs/promises');
const { version } = require('../package.json');
const output = process.env.TIMETRACE_STAGE==='1' ? 'dist/candidate' : 'dist';
const { files } = require('../main/assets.cjs');

execFileSync(process.execPath, [resolve('../scripts/build-icons.mjs'), '--desktop'], { stdio: 'inherit' });
build({
  targets: Platform.WINDOWS.createTarget('dir', Arch.x64),
  config: {
    appId: 'local.timetrace.prototype041',
    directories: { output: output+'/v'+version },
    productName: 'FocusTrace',
    executableName: 'TimeTrace',
    electronDist: dirname(require('electron')),
    npmRebuild: false,
    asar: true,
    asarUnpack: ['node_modules/better-sqlite3/prebuilds/win32-x64.node'],
    extraResources: [{ from: 'icons/focustrace.ico', to: 'TimeTrace.ico' }, { from: 'dist/helpers/WindowsIcons.exe', to: 'WindowsIcons.exe' }],
    extraFiles: [{ from: '../LICENSE', to: 'LICENSE.TimeTrace.txt' }],
    afterPack: async ({ appOutDir }) => {
      await unlink(appOutDir + '/resources/default_app.asar').catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
    },
    files: [
      'main/index.cjs', 'main/layout.cjs', 'main/assets.cjs', 'main/bench.cjs', 'main/resident.cjs', 'main/window-plan.cjs', 'main/native-qa.cjs',
      'ipc/index.cjs', 'preload/index.cjs',
      'main/data.cjs', 'main/tray.cjs', 'main/position.cjs', 'main/material.cjs', 'main/startup.cjs', 'main/preferences.cjs', 'preload/quick.cjs', 'workers/data.cjs', 'workers/storage.cjs', 'workers/protect.cjs', 'workers/summary-cache.cjs', 'workers/pulse.cjs',
      '!node_modules/better-sqlite3/{build,deps,src}/**/*',
      '!node_modules/better-sqlite3/prebuilds/!(win32-x64.node)',
      { from: '../src', to: 'src', filter: [
        'data-service.mjs', 'schedule.cjs', 'app-icons/index.mjs',
        'aw-importer/{sync,source,calendar,day,range,timeline,sampling}.mjs',
      ] },
      { from: '../design', to: 'design', filter: files },
      { from: '../shared/contracts', to: 'shared/contracts', filter: ['v1.cjs', 'summary.cjs'] },
    ],
    win: { icon: 'icons/focustrace.ico', signExecutable: false },
  },
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
