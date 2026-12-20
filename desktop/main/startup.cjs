// 登录启动只允许本测试通道的固定程序和参数。QA 使用内存替身，不写系统启动项。
module.exports = function createStartup(app, testing, contract) {
  const name = 'TimeTracePreview04';
  const options = { path:process.execPath, args:['--tray'] };
  let simulated = false;
  function inspect() {
    const state = app.getLoginItemSettings(options);
    const item = state.launchItems.find(i=>i.name===name && i.scope==='user');
    if (!item) return false;
    if (item.path.toLowerCase()!==options.path.toLowerCase() ||
        item.args.length!==1 || item.args[0]!==options.args[0]) throw Error('启动项冲突');
    return item.enabled;
  }
  return value => {
    if (value!==undefined && typeof value!=='boolean') return contract.error('INVALID_ARGUMENT');
    if (testing) {
      if (value!==undefined) simulated=value;
      return contract.ok({enabled:simulated});
    }
    if (!app.isPackaged || process.platform!=='win32') return contract.error('UNAVAILABLE');
    try {
      let enabled=inspect();
      if (value!==undefined && enabled!==value) {
        app.setLoginItemSettings({...options,name,openAtLogin:value,enabled:value});
        enabled=inspect();
        if (enabled!==value) return contract.error('UNAVAILABLE');
      }
      return contract.ok({enabled});
    } catch { return contract.error('UNAVAILABLE'); }
  };
};
