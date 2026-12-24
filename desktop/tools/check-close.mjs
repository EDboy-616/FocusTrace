// Real window events, isolated Electron profile. No Windows registration or real collector.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright';
import { previewLaunch, previewUi } from './preview.mjs';

// Exercise the exact staged installer files without installing on the host.
const target = process.argv.includes('--installer-files')
  ? { executablePath:join(dirname(dirname(previewUi)),'installer','win-unpacked','win-unpacked','HourInk.exe') }
  : previewLaunch();
const id = randomUUID().replaceAll('-','');
execFileSync(process.execPath,[fileURLToPath(new URL('native-fixture.mjs',import.meta.url)),id],{windowsHide:true});
const env = {...process.env,TIMETRACE_QA:id,TIMETRACE_QA_DATA:'1',TIMETRACE_QA_AW:'http://127.0.0.1:0'};
let app, p;
const errors=[];
async function launch() {
  app=await _electron.launch({...target,env,cwd:tmpdir()});
  p=await app.firstWindow();
  p.setDefaultTimeout(5500);
  p.on('pageerror',err=>errors.push(err.message));
  await p.waitForSelector('#screen .big');
}
const click=s=>p.click(s);
const close=()=>click('#caption [data-action=close]');
const action=()=>p.evaluate(async()=>(await timeTrace.desktop.closeBehavior()).data);
const nativeClose=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close());
const reopen=async()=>{
  await p.waitForTimeout(350);
  assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isVisible()),false);
  await app.evaluate(({app})=>app.timeTraceQA.tray.emit('double-click'));
  await p.waitForFunction(()=>!document.hidden);
};
const shot=async name=>{
  if (process.env.TIMETRACE_SETTINGS_SHOTS==='1') {
    await p.waitForTimeout(300);
    await p.screenshot({path:fileURLToPath(new URL('../dist/'+name+'.png',import.meta.url)),scale:'css'});
  }
};
try {
  await launch();
  assert.equal(await action(),'ask');
  assert.equal((await p.evaluate(()=>timeTrace.desktop.closeBehavior('exit',true))).error.code,'INVALID_ARGUMENT');
  assert.equal((await p.evaluate(()=>timeTrace.desktop.closeBehavior('unknown'))).error.code,'INVALID_ARGUMENT');
  await click('#caption [data-action=maximize]');
  await p.waitForSelector('#caption [aria-label=还原]');
  await click('#caption [data-action=maximize]');
  await p.waitForSelector('#caption [aria-label=最大化]');
  await p.waitForTimeout(480);
  await click('#caption [data-action=minimize]');
  await p.waitForTimeout(500);
  assert.ok(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isMinimized()));
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].restore());
  await p.waitForFunction(()=>!document.hidden);
  for(const [width,height,font] of [[1280,780,'normal'],[760,520,'xl']]) {
    await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setContentSize(...size),[width,height]);
    await p.evaluate(font=>document.querySelector('[name=font][value='+font+']').click(),font);
    for (const view of 'abcd') {
      await p.evaluate(view=>workspace.changeTheme(view),view);
      await p.evaluate(view=>document.querySelector('.schemeSettings [data-scheme='+('ac'.includes(view)?'dark':'light')+']').click(),view);
      // 测量静止图标。悬停与键盘聚焦会放大 SVG，移开后仍有 transform 过渡。
      await p.mouse.move(8,100);
      await p.evaluate(()=>document.querySelector('#caption :focus')?.blur());
      await p.waitForFunction(()=>[...document.querySelectorAll('#caption svg')].every(svg=>
        getComputedStyle(svg).transform==='none' && !svg.getAnimations().length));
      const coords=await p.evaluate(()=>[...document.querySelectorAll('#caption button')].map(b=>{
        const a=b.getBoundingClientRect(), i=b.querySelector('svg').getBoundingClientRect();
        return [a.width,i.width,i.height,i.y,Math.abs(i.x+i.width/2-a.x-a.width/2),Math.abs(i.y+i.height/2-a.y-a.height/2)];
      }));
      assert.equal(coords.length,3);
      for(const c of coords) {
        assert.deepEqual(c.slice(0,4).map(x=>Number(x.toFixed(3))),[46,16,16,Number(coords[0][3].toFixed(3))]);
        // Blink 布局单位是 1/64 CSS px，奇数单位居中后可能落在半个单位上。
        assert.ok(c[4]<1/64 && c[5]<1/64,'标题栏图标偏心 '+c.slice(4));
      }
      if(view==='d') await shot('caption-'+font);
      await close();
      await p.waitForSelector('#closePrompt[open]');
      assert.match(await p.innerText('#closeMessage'),/仍会在后台记录/);
      assert.ok(await p.evaluate(()=>{
        const d=document.querySelector('#closePrompt'),r=d.getBoundingClientRect();
        return r.left>0 && r.right<=innerWidth && r.top>0 && r.bottom<=innerHeight &&
          d.scrollHeight<=d.clientHeight+1 && d.scrollWidth<=d.clientWidth+1;
      }));
      if(view==='d'||view==='a') await shot('close-'+view+'-'+font);
      await p.keyboard.press('Escape');
      await p.waitForSelector('#closePrompt',{state:'hidden'});
    }
  }
  console.log('Caption alignment, minimize, maximize, restore, Escape, four themes and two font sizes passed');
  for (let i=0;i<10;i++) {
    await nativeClose();
    await p.waitForSelector('#closePrompt[open]');
    if (i%2) await click('#cancelClose');
    else await p.keyboard.press('Escape');
    await p.waitForSelector('#closePrompt',{state:'hidden'});
  }
  console.log('10 immediate reopens after Escape and cancel passed');
  await close();
  await click('[data-choice=tray]');
  await reopen();
  assert.equal(await action(),'ask');
  await close();
  await p.check('#rememberClose');
  await click('[data-choice=tray]');
  await reopen();
  assert.equal(await action(),'tray');
  await app.close();
  await launch();
  assert.equal(await action(),'tray');
  await close();
  await reopen();
  await click('#settingsButton');
  await click('#backgroundTab');
  await click('#closeOptions [value=ask] + span');
  await p.waitForFunction(async()=> (await timeTrace.desktop.closeBehavior()).data==='ask');
  await click('[name=recordMode][value=linked]');
  await p.waitForSelector('html[data-recording=linked]');
  await nativeClose();
  await p.waitForSelector('#settings',{state:'hidden'});
  await nativeClose();
  await p.waitForSelector('#closePrompt[open]');
  assert.match(await p.innerText('#closeMessage'),/同时停止/);
  await p.check('#rememberClose');
  await Promise.all([app.waitForEvent('close',{timeout:6000}),click('[data-choice=exit]')]);
  app=null;
  await launch();
  assert.equal(await action(),'exit');
  await Promise.all([app.waitForEvent('close',{timeout:6000}),nativeClose()]);
  app=null;
  assert.deepEqual(errors,[]);
  console.log('Cancel, tray, one-off decision, preferences across restarts, mode-specific exit and settings guard passed');
} finally { await app?.close(); }
