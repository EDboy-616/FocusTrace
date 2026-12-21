// Rust owns the icon and the single instance. Only its Electron child sees this pipe.
const { app, BrowserWindow, screen } = require('electron');
const { createConnection } = require('node:net');
const { createInterface } = require('node:readline');

module.exports = function resident({ pipe, first, testing, profile, openMain, current }) {
  if (!/^\\\\\.\\pipe\\TimeTrace-041-\d+-\d+$/.test(pipe)) throw Error('无效的托盘连接');
  let plan, launch;
  let linked = !testing && process.env.TIMETRACE_LINKED === '1';
  delete process.env.TIMETRACE_LINKED;
  function watchReply(active) {
    linked = active;
    launch?.resolve(active);
    launch = null;
  }
  let hooks, serial=0, idle, stopping=false, rect;
  const queue = [first];
  const socket = createConnection(pipe);
  const qa = testing ? require('./native-qa.cjs')(profile,current) : null;
  const quit = () => {
    if (stopping) return;
    stopping=true;
    watchReply(false);
    clearTimeout(idle);
    if (app.isReady() && hooks) app.quit();
  };
  socket.on('error',quit);
  socket.on('close',quit);
  const reader=createInterface({input:socket});
  reader.on('line',line => {
    if (!hooks) queue.push(line);
    else dispatch(line);
  });
  function reportIdle() {
    clearTimeout(idle);
    if (stopping || BrowserWindow.getAllWindows().length) return;
    idle=setTimeout(() => {
      if (stopping || BrowserWindow.getAllWindows().length) return;
      // 关窗时的同步尚未完成，保留同一进程以便再次点击能立即唤醒。
      if (hooks?.busy()) return reportIdle();
      qa?.mark('retire');
      socket.write('idle '+serial+'\n');
    },2000);
  }
  app.on('browser-window-created',(_,win)=>{
    clearTimeout(idle);
    win.once('closed', () => setImmediate(reportIdle));
  });
  function dispatch(line) {
    if (stopping) return;
    if (line==='quit') return quit();
    if (line==='watch-ready') return watchReply(true);
    if (line==='watch-failed' || line==='watch-gone') return watchReply(false);
    const system = /^system (suspend|wake|source|clock) (ac|battery)$/.exec(line);
    if (system) {
      hooks.system(system[1], system[2] === 'battery');
      return;
    }
    if (line.startsWith('sync ') || line.startsWith('anchor ') || line==='join' || line==='denied') {
      plan?.receive(line);
      // A dispatched job may have overtaken an idle report in the pipe.
      reportIdle();
      return;
    }
    const [seq,start,cmd,...args]=line.split(' ');
    if (!Number.isSafeInteger(+seq) || +seq<=serial || !Number.isSafeInteger(+start)) return;
    serial=+seq;
    clearTimeout(idle);
    qa?.start(+start,cmd);
    switch (cmd) {
      case 'quick': {
        const [x,y,width,height]=args.map(Number);
        rect=args.length===4 && args.every(n=>Number.isSafeInteger(+n)) ?
          screen.screenToDipRect(null,{x,y,width,height}) : undefined;
        // Pay only the remainder of the double-click delay, including on a cold start.
        hooks.click(Math.min(300,Math.max(0,+start+300-Date.now())),rect);
        break;
      }
      case 'tray-sync': hooks.sync(); break;
      case 'request-exit': hooks.requestExit(); break;
      case 'pause': case 'resume': hooks.pause(cmd==='pause'); break;
      case 'dismiss': hooks.dismiss(); break;
      case 'settings': hooks.settings(); break;
      case 'main': openMain(); break;
      default: qa?.command(cmd);
    }
    reportIdle();
  }
  return {
    createPlan(options) {
      plan = require('./window-plan.cjs')(options, line => {
        if (qa && process.env.TIMETRACE_QA_HANDOFF==='1' && line.startsWith('policy '))
          qa.mark('policy', {visible:JSON.parse(line.slice(7)).visible});
        if (!stopping) socket.write(line+'\n');
      });
      return plan;
    },
    cached() {
      if (qa && process.env.TIMETRACE_QA_HANDOFF === '1') qa.mark('summary-cache');
    },
    linked:()=>linked,
    startLinked() {
      if (testing || stopping) return Promise.resolve(false);
      if (launch) return launch.promise;
      const current = launch = Promise.withResolvers();
      const timeout = setTimeout(()=>{ if (launch===current) watchReply(false); },8000);
      socket.write('watch-start\n');
      return current.promise.finally(()=>clearTimeout(timeout));
    },
    stopLinked() {
      if (!stopping && (linked || launch)) socket.write('watch-end\n');
    },
    bounds:()=>rect,
    exit() { if (!stopping) socket.write('exit\n'); },
    ready(actions) {
      hooks=actions;
      if (stopping) return app.quit();
      for (const line of queue.splice(0)) dispatch(line);
    },
  };
};
