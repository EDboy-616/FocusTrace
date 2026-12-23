// Inspect real Electron windows with a fresh QA profile and synthetic data only.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {_electron} from 'playwright';
import {previewLaunch} from './preview.mjs';

const output=fileURLToPath(new URL('../dist/hourink/media/',import.meta.url));
mkdirSync(output,{recursive:true});
const ico=readFileSync(new URL('../icons/hourink.ico',import.meta.url));
assert.deepEqual(ico,readFileSync(new URL('../../design/assets/hourink.ico',import.meta.url)));
for(const n of [16,20,24,32,48,64,128,256]){
  const offsets=Array.from({length:ico.readUInt16LE(4)},(_,i)=>6+i*16);
  const j=offsets.find(pos=>(ico[pos]||256)===n);
  assert(j,'missing icon '+n);
  const offset=ico.readUInt32LE(j+12);
  assert.deepEqual(ico.subarray(offset,offset+ico.readUInt32LE(j+8)),
    readFileSync(new URL('../../docs/brand/HourInk-E08/icon-'+n+'.png',import.meta.url)));
}
const app=await _electron.launch({...previewLaunch(),cwd:tmpdir(),
  env:{...process.env,TIMETRACE_QA:randomUUID().replaceAll('-',''),TIMETRACE_QA_DATA:'0',TIMETRACE_BENCH:'0'}});
const errors=[];
const check=async (page,scope,mode,word=true)=>{
  const ink=mode==='dark'?'rgb(255, 255, 255)':'rgb(0, 0, 0)';
  const colors=await page.evaluate(([scope,word])=>{
    const css=s=>getComputedStyle(document.querySelector(scope+' '+s));
    return [css('.sign path').stroke,css('.moon').fill,...(word?[css('.word path').stroke]:[])];
  },[scope,word]);
  assert.deepEqual(colors,[ink,'rgb(227, 160, 44)',...(word?[ink]:[])],scope);
};
try{
  const p=await app.firstWindow();
  p.setDefaultTimeout(6000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.waitForSelector('#screen .big');
  assert(await p.evaluate(()=>CSS.supports('color','contrast-color(white)')));
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1160,720));
  await p.waitForSelector('#aboutTab',{state:'attached'});
  await p.evaluate(()=>document.querySelector('input[name=motion][value=reduce]')?.click());
  for(const mode of ['light','dark']){
    await p.evaluate(mode=>document.querySelector('input[name=theme][value='+mode+']').click(),mode);
    await p.waitForFunction(m=>document.documentElement.dataset.theme===m,mode);
    await p.waitForTimeout(550);
    assert(await p.evaluate(()=>getComputedStyle(document.body).backgroundColor===
      getComputedStyle(document.querySelector('body > header')).backgroundColor));
    await check(p,'#identity',mode);
    await check(p,'#ft-lockup',mode);
    await p.mouse.move(4,4);
    await p.screenshot({path:join(output,'desktop-'+mode+'.png'),scale:'css'});
    await p.click('#settingsButton');
    await p.click('#aboutTab');
    await p.waitForSelector('#aboutSettings .word');
    await p.waitForTimeout(420);
    await check(p,'.settingsBrand',mode,false);
    await check(p,'#aboutSettings',mode);
    await p.locator('#settings').screenshot({path:join(output,'about-'+mode+'.png'),scale:'css'});
    await p.click('#closeSettings');
    await p.waitForTimeout(360);
    const fresh=app.waitForEvent('window',{timeout:5000});
    await app.evaluate(({app})=>app.timeTraceQA.toggle());
    const q=await fresh;
    await q.waitForSelector('#amount',{timeout:5000});
    await q.waitForTimeout(550);
    await check(q,'.rail',mode,false);
    const palette = page => page.evaluate(() => {
      const root = document.documentElement;
      return [root.dataset.view, root.dataset.palette, getComputedStyle(root).getPropertyValue('--accent')];
    });
    assert.deepEqual(await palette(q), await palette(p), '速览与主窗口的配色应一致');
    await q.screenshot({path:join(output,'tray-'+mode+'.png'),scale:'css'});
    await Promise.all([q.waitForEvent('close'),q.keyboard.press('Escape')]);
    console.log('Verified navigation, wordmark, intro, settings, about and tray',mode);
  }
  assert.deepEqual(errors,[]);
}finally{await app.close()}
