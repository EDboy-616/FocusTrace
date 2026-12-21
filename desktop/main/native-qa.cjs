// No debugger, screenshots, window titles or record values. Loaded only for a random QA instance.
const { app }=require('electron');
const { appendFileSync }=require('node:fs');
const { join }=require('node:path');
const { setTimeout:wait }=require('node:timers/promises');
module.exports=function qaObserver(profile,current) {
  let started=Date.now(), card;
  function mark(event,extra={}) {
    const at=Date.now();
    appendFileSync(join(profile,'native.jsonl'),JSON.stringify({event,pid:process.pid,at,ms:at-started,...extra})+'\n');
  }
  async function ready(w,event,condition) {
    const web=w.webContents;
    for (let i=0;i<220 && !w.isDestroyed();i++) {
      if (w.isVisible() && !web.isLoadingMainFrame()) {
        try {
          if (await web.executeJavaScript(condition)) {
            if (event==='main') await web.executeJavaScript('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
            if (w.isVisible()) mark(event,{gpu:app.isHardwareAccelerationEnabled(),
              processes:app.getAppMetrics().map(p=>p.pid)});
            return;
          }
        } catch { if (w.isDestroyed()) return; }
      }
      await wait(20);
    }
    if (!w.isDestroyed()) mark('error',{stage:event});
  }
  async function handoff(w) {
    if (process.env.TIMETRACE_QA_HANDOFF!=='1' || !/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.TIMETRACE_QA_AW)) return;
    let prior;
    while (!w.isDestroyed() && w.isVisible()) {
      const state=await w.webContents.executeJavaScript(`
        document.querySelector('#content').hidden ? null : {
          amount:document.querySelector('#amount').textContent, state:document.querySelector('#state').textContent
        }`).catch(()=>null);
      if (state && JSON.stringify(state)!==prior) {
        mark('quick-state',state);
        prior=JSON.stringify(state);
      }
      await wait(50);
    }
  }
  const content = '#screen .big[data-total],#explore:not([hidden]) > *' +
    (process.env.TIMETRACE_QA_HANDOFF==='1' ? ',#screen .blankDay' : '');
  const mainReady=w=>ready(w,'main',"!!document.querySelector('"+content+"')");
  app.on('browser-window-created',(_,w)=>{
    const quick=w.getTitle()==='FocusTrace · 速览';
    if(quick) card=w;
    w.once('show',()=>{
      if (quick) {
        handoff(w);
        ready(w,'quick',"!document.querySelector('#content').hidden && !!document.querySelector('#amount').textContent");
      }
      else {
        w.on('minimize',()=>mark('minimized'));
        mainReady(w);
      }
    });
    w.once('closed',()=>{if(card===w)card=null;mark(quick?'closed-card':'closed-main');});
  });
  app.on('will-quit',()=>mark('exit'));
  return {
    mark,
    start(at,cmd){
      started=at;
      if(cmd==='main' && current()?.isVisible()) mainReady(current());
      if(cmd==='settings') setImmediate(()=>{if(current())ready(current(),'settings',"!!document.querySelector('#settings[open]') && !document.querySelector('#backgroundSettings').hidden");});
    },
    command(cmd){
      switch(cmd){
        case 'close-card': card?.webContents.executeJavaScript("document.querySelector('#close').click()");break;
        case 'close-main': current()?.close();break;
        case 'escape': card?.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'}); break;
        case 'outside': current()?.focus();break;
        case 'total': case 'app': {
          const which=cmd==='app'?'apps':'overview';
          const selector=cmd==='app'?'#apps button':'#total';
          card?.webContents.executeJavaScript('document.querySelector("'+selector+'").click()').then(async()=>{
            for(let i=0;!current() && i<100;i++) await wait(20);
            if (current()) ready(current(),which,'document.documentElement.dataset.page==="'+which+'" && '+(which==='apps'?
              "!!document.querySelector('.apProgram[aria-pressed=true]')":"!!document.querySelector('#screen .big[data-total]')"));
          }).catch(()=>mark('error'));
          break;
        }
        case 'minimize': current()?.minimize(); break;
        case 'sync-now': case 'background-on': {
          if (process.env.TIMETRACE_QA_HANDOFF!=='1' || !/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.TIMETRACE_QA_AW)) break;
          const request = cmd==='sync-now' ? 'timeTrace.sync.run()' :
            'timeTrace.sync.setPreferences({key:"background",value:true})';
          current()?.webContents.executeJavaScript(request)
            .then(result=>mark(result.ok ? cmd : 'error')).catch(()=>mark('error'));
          break;
        }
        case 'crash':app.exit(3);break;
      }
    },
  };
};
