// 登录启动只允许本应用固定入口和 --tray 参数。QA 使用内存替身，不写系统启动项。
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { join } = require('node:path');
const query = promisify(execFile);

// 安装器写入的未加引号的 --tray 在部分 Electron 版本里返回空 args。
// 让 Windows 精确比较完整命令行，避免按控制台代码页解码中文安装目录。
async function matchesRun(path) {
  const { stdout } = await query(join(process.env.SystemRoot, 'System32', 'reg.exe'), [
    'query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    '/f', '"' + path + '" --tray', '/d', '/e',
  ], { windowsHide: true, timeout: 2500 });
  return /^[ \t]+FocusTrace[ \t]+REG_SZ[ \t]+.*" --tray\r?$/m.test(stdout);
}

module.exports = function createStartup(app, testing, contract, options = {}) {
  const name = options.name || 'FocusTrace';
  const path = options.path || process.execPath;
  const args = ['--tray'];
  let simulated = false;
  async function inspect() {
    const state = app.getLoginItemSettings({ path, args });
    const item = state.launchItems.find(i => i.name === name && i.scope === 'user');
    if (!item) return false;
    if (item.path.toLowerCase() !== path.toLowerCase()) throw Error('启动项冲突');
    if (item.args.length === 0 && name === 'FocusTrace') {
      if (!await (options.matchesRun || matchesRun)(item.path)) throw Error('启动参数不符');
    } else if (item.args.length !== 1 || item.args[0] !== args[0]) throw Error('启动参数不符');
    return item.enabled;
  }
  return async value => {
    if (value !== undefined && typeof value !== 'boolean') return contract.error('INVALID_ARGUMENT');
    if (testing) {
      if (value !== undefined) simulated = value;
      return contract.ok({ enabled: simulated });
    }
    if (!app.isPackaged || process.platform !== 'win32') return contract.error('UNAVAILABLE');
    try {
      let enabled = await inspect();
      if (value !== undefined && enabled !== value) {
        app.setLoginItemSettings({ name, path, args, openAtLogin: value, enabled: value });
        enabled = await inspect();
        if (enabled !== value) return contract.error('UNAVAILABLE');
      }
      return contract.ok({ enabled });
    } catch { return contract.error('UNAVAILABLE'); }
  };
};
