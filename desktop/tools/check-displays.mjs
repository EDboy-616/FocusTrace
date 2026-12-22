// Exercise Windows monitor coordinates and native DPI in a disposable profile.
// The test windows are transparent, click-through and never request activation.
import assert from 'node:assert/strict';
import { _electron } from 'playwright';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { readFileSync } from 'node:fs';
import { previewLaunch } from './preview.mjs';

const id = randomUUID().replaceAll('-','');
const env = {...process.env,TIMETRACE_QA:id,TIMETRACE_QA_DATA:'0',TIMETRACE_BENCH:'0'};
const saved = join(env.LOCALAPPDATA,'TimeTrace-QA-'+id,'window.json');
let app, page;
const errors=[];
const invoke = fn => app.evaluate(fn);
const bounds = () => invoke(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>!w.isAlwaysOnTop()).getNormalBounds());
async function launch() {
  app=await _electron.launch({...previewLaunch(['--tray']),env,cwd:tmpdir()});
  app.context().on('weberror',e=>errors.push(e.error().message));
  await invoke(async ({app})=>{
    await app.whenReady();
    app.on('browser-window-created',(_,win)=>{
      win.setOpacity(0);
      win.setIgnoreMouseEvents(true);
      win.setSkipTaskbar(true);
      win.show=()=>win.showInactive();
      win.focus=()=>{};
    });
    app.emit('second-instance',{},[]);
  });
  page=await app.firstWindow({timeout:8000});
  page.setDefaultTimeout(5000);
  await page.waitForSelector('#screen .big');
  await wait(350);
}
async function card(d) {
  const a=d.workArea;
  const fresh=app.waitForEvent('window',{timeout:5000});
  await app.evaluate(({app},icon)=>app.timeTraceQA.toggle(0,icon),{
    x:a.x+Math.floor(a.width*.75),y:a.y+a.height-22,width:20,height:20});
  const q=await fresh;
  await q.waitForSelector('#amount',{timeout:5000});
  // 内容会在显示窗口之前绘制，等速览真正显示后再读取 Windows 置顶状态和边界。
  await q.waitForFunction(()=>!document.hidden,undefined,{timeout:5000});
  await q.waitForFunction(scale=>devicePixelRatio===scale,d.scaleFactor,{timeout:3000});
  assert.deepEqual(await q.evaluate(()=>[innerWidth,innerHeight]),[336,296]);
  const [r,content]=await invoke(({BrowserWindow})=>{
    const win=BrowserWindow.getAllWindows().find(w=>w.isAlwaysOnTop());
    return [win.getBounds(),win.getContentBounds()];
  });
  console.log('card',r,await q.evaluate(()=>[innerWidth,innerHeight]));
  assert.ok(r.x>=a.x && r.y>=a.y && r.x+r.width<=a.x+a.width && r.y+r.height<=a.y+a.height);
  assert.ok(Math.abs(content.width-336)<=1 && Math.abs(content.height-296)<=1);
  const closed=q.waitForEvent('close');
  await invoke(({app})=>app.timeTraceQA.toggle());
  await closed;
}
try {
  await launch();
  const screens=await invoke(({screen})=>screen.getAllDisplays().map(({workArea,scaleFactor,id})=>({workArea,scaleFactor,id})));
  console.log('displays',screens);
  const sizes=[[1280,794],[760,520],[1001,651],[930,650]];
  for (const [index,[w,h]] of sizes.entries()) {
    await page.evaluate(async v=>{
      await workspace.changeTheme(v);
      await dayMotion.settle(document.documentElement);
    },'abcd'[index]);
    const width=Math.min(w,...screens.map(d=>d.workArea.width-60));
    const height=Math.min(h,...screens.map(d=>d.workArea.height-60));
    const origin=screens[0].workArea;
    await app.evaluate(({BrowserWindow},a)=>BrowserWindow.getAllWindows()[0].setPosition(a.x+54,a.y+42),origin);
    await wait(260);
    await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setSize(...size),[width,height]);
    await wait(250);
    await page.evaluate(()=>document.querySelector('#screen .big[data-total]').click());
    await page.fill('#search','WPS');
    const sizesByDisplay = new Map();
    for(let cycle=0;cycle<4;cycle++) for(const d of screens) {
      const a=d.workArea;
      await app.evaluate(({BrowserWindow},a)=>BrowserWindow.getAllWindows()[0].setPosition(a.x+54,a.y+42),a);
      await page.waitForFunction(scale=>devicePixelRatio===scale,d.scaleFactor);
      await wait(260);
      const b=await bounds();
      console.log(cycle,d.scaleFactor,b);
      assert.ok(Math.abs(b.width-width)<=2 && Math.abs(b.height-height)<=2,'cross-display size drift');

      const size = [b.width,b.height];
      if (cycle) assert.deepEqual(size,sizesByDisplay.get(d.id),'repeated move changed logical size');
      else sizesByDisplay.set(d.id,size);

      assert.equal(await page.inputValue('#search'),'WPS');
      assert.ok(await page.evaluate(()=>{
        const buttons=document.querySelector('#caption').getBoundingClientRect();
        return buttons.width>0 && document.querySelector('#settingsButton').getBoundingClientRect().right<=buttons.left &&
          document.documentElement.scrollWidth<=innerWidth+1;
      }));
      if (cycle===3 && w===930) await card(d);
    }
    await page.evaluate(()=>document.querySelector('#close').click());
  }
  const before=await bounds();
  await invoke(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].maximize());
  await wait(450);
  await app.close();
  const state=JSON.parse(readFileSync(saved,'utf8'));
  console.log('saved',state);
  assert.ok(state.maximized && state.workArea);
  assert.deepEqual(state.bounds,before);
  await launch();
  await wait(250);
  const restored=await bounds();
  console.log('restored',restored);
  assert.ok(await invoke(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isMaximized()));
  for(const k of Object.keys(before)) assert.ok(Math.abs(restored[k]-before[k])<=1,k);
  assert.deepEqual(errors,[]);
  console.log(screens.length>1 ? '跨屏往返通过' : '单屏往返通过，未验证跨屏');
  console.log('系统按钮、搜索、速览与最大化恢复通过');
} finally {await app?.close();}
