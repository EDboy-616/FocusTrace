// 仅在示例 QA 实例中观察真实速览的显示、裁剪和销毁。主程序无采样或全局鼠标监听。
import assert from 'node:assert/strict';
import { _electron } from 'playwright';
import { previewLaunch } from './preview.mjs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';

const env={...process.env,TIMETRACE_QA:randomUUID().replaceAll('-',''),TIMETRACE_QA_DATA:'0',TIMETRACE_BENCH:'0'};
const a=await _electron.launch({...previewLaunch(),env,cwd:tmpdir()});
const errors=[];
a.on('window',page=>page.on('pageerror',e=>errors.push(e.message)));
const stats=()=>a.evaluate(({app})=>app.cardHistory);
const outside=()=>a.evaluate(({BrowserWindow})=>{
  const w=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('today-v4'));
  w.focus();
});
const begin=async icon=>{
  const fresh=a.waitForEvent('window',{timeout:4000});
  await a.evaluate(({app},icon)=>{
    app.started=performance.now();
    app.timeTraceQA.tray.emit('click',{},icon);
  },icon);
  const q=await fresh;
  q.setDefaultTimeout(3500);
  return q;
};
const finish=async q=>{
  if(!q.isClosed()) await q.waitForEvent('close',{timeout:1800});
  await wait(40);
  assert.equal(await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length),1);
};
try {
  const p=await a.firstWindow();
  await p.waitForSelector('#screen .big');
  const displays=await a.evaluate(({app,screen})=>{
    app.cardHistory=[];
    app.on('browser-window-created',(_,w)=>{
      const start=app.started;
      const t=()=>Math.round(performance.now()-start);
      const entry={shown:[],prepared:null,clips:0,hidden:0,closed:0};
      app.cardHistory.push(entry);
      const clip=w.setShape.bind(w);
      w.setShape=rects=>{entry.clips++;return clip(rects);};
      w.webContents.ipc.once('quick.ready',()=>entry.prepared=t());
      w.on('show',()=>entry.shown.push(t()));
      w.once('hide',()=>entry.hidden=t());
      w.once('closed',()=>entry.closed=t());
    });
    return screen.getAllDisplays().map(d=>d.workArea);
  });
  // 快速双击只恢复主窗口，无速览闪现。
  await a.evaluate(async({app})=>{
    app.started=performance.now();
    app.timeTraceQA.tray.emit('click');
    await new Promise(resolve=>setTimeout(resolve,90));
    app.timeTraceQA.tray.emit('double-click');
  });
  await wait(400);
  assert.equal((await stats())[0].shown.length,0);
  const visible=[];
  for(let i=0;i<8;i++){
    const r=displays[i%displays.length];
    const icon={x:r.x+Math.round(r.width*.75),y:r.y+r.height+1,width:18,height:18};
    const q=await begin(icon);
    await q.waitForSelector('#amount');
    for (let n=0;n<70 && !(await stats()).at(-1).shown.length;n++) await wait(20);
    const card=await q.evaluate(()=>({
      animations:document.getAnimations().map(a=>({
        name:a.animationName, moon:a.effect.target === document.querySelector('#logo .moon'),
        duration:a.effect.getTiming().duration, iterations:a.effect.getTiming().iterations,
      })),
      motion:document.documentElement.dataset.motion !== 'reduce' && matchMedia('(prefers-reduced-motion:no-preference)').matches,
      scale:getComputedStyle(document.body).transform,
      alpha:getComputedStyle(document.body).opacity,
      frame:document.documentElement.dataset.frame,
      dpi:devicePixelRatio,
    }));
    // 只允许标志上的一次月牙动效；卡片本身从显示首帧起就应静止。
    if (card.animations.length) {
      assert.ok(card.motion);
      assert.deepEqual(card.animations,[{name:'ink-tick',moon:true,duration:320,iterations:1}]);
      await q.waitForFunction(()=>!document.getAnimations().length, null, {timeout:1000});
    }
    assert.equal(card.scale,'none');
    assert.equal(card.alpha,'1');
    if(i%4===0) await outside();
    if(i%4===1) await q.click('#close');
    if(i%4===2) await q.keyboard.press('Escape');
    if(i%4===3) await a.evaluate(({app})=>app.timeTraceQA.tray.emit('click'));
    await finish(q);
    const log=(await stats()).at(-1);
    assert.equal(log.shown.length,1,JSON.stringify(log));
    assert.ok(log.prepared !== null && log.prepared <= log.shown[0],JSON.stringify(log));
    assert.ok(log.hidden && log.closed >= log.hidden,JSON.stringify(log));
    assert.equal(log.clips,process.platform==='win32' && card.frame!=='native'?1:0);
    visible.push(log.shown[0]);
    console.log('DPI',card.dpi,'准备',log.prepared,'显示',log.shown[0],'隐藏后释放',log.closed-log.hidden);
    await wait(260);
  }
  assert.deepEqual(errors,[]);
  console.log('显示范围',Math.min(...visible),Math.max(...visible),'毫秒，圆角、失焦、叉号、Esc、单双击通过');
} finally {await a.close()}
