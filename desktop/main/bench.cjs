// 仅在随机 QA 目录中执行固定步骤。页面没有隐藏、销毁或文件访问接口。
const { app, BrowserWindow, screen } = require('electron');
const { once } = require('node:events');
const { appendFileSync } = require('node:fs');
const { join } = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');

module.exports = async function benchmark(open, profile) {
  const log = join(profile, 'stages.jsonl');
  const mark = (stage, details = {}) => {
    const at = Date.now();
    const processes = stage.startsWith('open-') ? undefined :
      app.getAppMetrics().map(({ pid, type }) => ({ pid, type }));
    appendFileSync(log, JSON.stringify({
      stage, at, processes, windows: BrowserWindow.getAllWindows().length, ...details,
    }) + '\n');
  };
  const frame = 'new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))';
  async function painted(web) {
    // 窗口被遮挡或最小化时可能没有绘制回调。超时样本不可计入恢复时间。
    const controller = new AbortController();
    try {
      await Promise.race([
        web.executeJavaScript(frame),
        wait(8000, null, { signal: controller.signal }).then(() => {
          throw Error('等待绘制超时，请保持测试窗口可见后重测');
        }),
      ]);
    } finally {
      controller.abort();
    }
  }
  async function show(blank = false) {
    const win = open(blank);
    if (!win.isVisible()) await once(win, 'show');
    if (!blank) {
      const web = win.webContents;
      if (web.isLoadingMainFrame()) await once(web, 'did-finish-load');
      await painted(web);
      if (!await web.executeJavaScript("sample && !!document.querySelector('#screen [data-total]')"))
        throw Error('示例未就绪');
    }
    return win;
  }
  const info = win => ({
    bounds: win.getBounds(), scale: screen.getDisplayMatching(win.getBounds()).scaleFactor,
    electron: process.versions.electron, devtools: win.webContents.isDevToolsOpened(),
  });
  const heap = async win => ({
    mainHeap: process.memoryUsage().heapUsed,
    rendererHeap: await win.webContents.executeJavaScript('performance.memory?.usedJSHeapSize'),
  });
  setTimeout(() => app.exit(2), 240000).unref();
  if (process.env.TIMETRACE_COLD === '1') {
    const win = await show();
    mark('cold', info(win));
    await wait(3000);
    win.close();
    return app.quit();
  }
  mark('idle', { electron: process.versions.electron });
  await wait(10000);
  mark('blank');
  let win = await show(true);
  await wait(6000);
  win.destroy();
  for (const view of 'abcd') {
    mark(view);
    if (win.isDestroyed()) win = await show();
    await win.webContents.executeJavaScript("workspace.changeTheme('" + view + "')");
    await painted(win.webContents);
    mark(view + '-ready', { ...info(win), ...await heap(win) });
    await wait(8500);
  }
  win.hide();
  mark('hidden');
  await wait(7000);
  mark('restore');
  win = await show();
  mark('restored');
  await wait(1000);
  win.destroy();
  mark('destroyed');
  await wait(65000);
  mark('cycles');
  for (let i = 1; i <= 50; i++) {
    const start = Date.now();
    win = await show();
    mark('open-' + i, { ms: Date.now() - start });
    if (i < 50) win.destroy();
  }
  mark('last', await heap(win));
  await wait(8500);
  win.destroy();
  mark('released');
  await wait(8000);
  mark('exit');
  app.quit();
};

// 仅示例 QA。直接启动打包程序，避免调试连接为每个速览保留额外对象。
module.exports.resident = async function resident(open, profile) {
  const mark = stage => appendFileSync(join(profile,'idle.jsonl'), JSON.stringify({
    stage, at:Date.now(), heap:process.memoryUsage().heapUsed,
    windows:BrowserWindow.getAllWindows().length,
    pids:app.getAppMetrics().map(p=>[p.pid,p.name||p.type]),
  })+'\n');
  setTimeout(()=>app.quit(),150000).unref();
  mark('cold');
  await wait(8000);
  mark('open');
  const main=open();
  await once(main,'show');
  await wait(3000);
  main.destroy();
  mark('released');
  await wait(9000);
  mark('cycles');
  for (let i=0;i<50;i++) {
    app.timeTraceQA.toggle();
    const win=BrowserWindow.getAllWindows()[0];
    await once(win,'show');
    if(!i) { mark('quick'); await wait(7000); mark('repeat'); }
    else await wait(120);
    if (!win.isDestroyed()) {
      const closed=once(win,'closed');
      win.close();
      await closed;
    }
    await wait(70);
  }
  mark('idle');
  await wait(62000);
  mark('exit');
  app.quit();
};
