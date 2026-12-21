// 开发候选包（dir）和安装包（NSIS）共用的 electron-builder 配置。
const { dirname, resolve } = require('node:path');
const { existsSync, rmSync } = require('node:fs');
const { files: designFiles } = require('../main/assets.cjs');

// 每次调用都返回全新数组：electron-builder 合并配置时会原地改写 files 里的条目（字符串并进对象、留下 null 占位），
// 复用同一数组会导致同一进程内第二次 build() 崩溃。
function makeFiles() {
  return [
    'main/index.cjs', 'main/layout.cjs', 'main/assets.cjs', 'main/bench.cjs', 'main/resident.cjs', 'main/window-plan.cjs', 'main/native-qa.cjs',
    'ipc/index.cjs', 'preload/index.cjs',
    'main/data.cjs', 'main/tray.cjs', 'main/position.cjs', 'main/material.cjs', 'main/startup.cjs', 'main/preferences.cjs', 'preload/quick.cjs',
    'workers/data.cjs', 'workers/storage.cjs', 'workers/protect.cjs', 'workers/summary-cache.cjs', 'workers/pulse.cjs',
    'workers/migrate.cjs', 'workers/setup.cjs',
    '!node_modules/better-sqlite3/{build,deps,src}/**/*',
    '!node_modules/better-sqlite3/prebuilds/!(win32-x64.node)',
    { from: '../src', to: 'src', filter: [
      'data-service.mjs', 'schedule.cjs', 'app-icons/index.mjs',
      'aw-importer/{sync,source,calendar,day,range,timeline,sampling}.mjs',
    ] },
    { from: '../design', to: 'design', filter: [...designFiles] },
    { from: '../shared/contracts', to: 'shared/contracts', filter: ['v1.cjs', 'summary.cjs'] },
  ];
}

function baseConfig() {
  return {
    appId: 'local.timetrace.prototype041',
    productName: 'FocusTrace',
    executableName: 'TimeTrace',
    electronDist: dirname(require('electron')),
    npmRebuild: false,
    asar: true,
    asarUnpack: ['node_modules/better-sqlite3/prebuilds/win32-x64.node'],
    extraResources: [
      { from: 'icons/focustrace.ico', to: 'TimeTrace.ico' },
      { from: 'dist/helpers/WindowsIcons.exe', to: 'WindowsIcons.exe' },
    ],
    extraFiles: [{ from: '../LICENSE', to: 'LICENSE.TimeTrace.txt' }],
    files: makeFiles(),
    win: { icon: 'icons/focustrace.ico', signExecutable: false },
  };
}

function removeDefaultApp(appOutDir) {
  const file = resolve(appOutDir, 'resources/default_app.asar');
  if (existsSync(file)) rmSync(file, { force: true });
}

module.exports = { makeFiles, baseConfig, removeDefaultApp };