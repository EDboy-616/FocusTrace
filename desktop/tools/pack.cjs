const { build, Platform, Arch } = require('electron-builder');
const { resolve } = require('node:path');
const { execFileSync } = require('node:child_process');
const { version } = require('../package.json');
const { baseConfig, removeDefaultApp } = require('./pack-config.cjs');

const output = process.env.TIMETRACE_STAGE === '1' ? 'dist/candidate' : 'dist';

execFileSync(process.execPath, [resolve('../scripts/build-icons.mjs'), '--desktop'], { stdio: 'inherit' });
build({
  targets: Platform.WINDOWS.createTarget('dir', Arch.x64),
  config: {
    ...baseConfig(),
    directories: { output: output + '/v' + version },
    afterPack: async ({ appOutDir }) => {
      removeDefaultApp(appOutDir);
    },
  },
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});