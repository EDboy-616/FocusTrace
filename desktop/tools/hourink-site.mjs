import {chromium} from 'playwright';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url)), site=resolve(process.argv[2]||join(root,'../HourInk-site'));
const dir=resolve(process.argv[3]||join(root,'desktop/dist/launch-hourink/preview'));
const production='https://edboy-616.github.io/HourInk/';
const releases='https://github.com/EDboy-616/HourInk/releases/';
const installer=releases+'download/v1.0.0/HourInk-Setup-1.0.0-win-x64.exe';
mkdirSync(dir,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.PREVIEW_BROWSER||undefined});
const errors=[];
try {
 for(const [w,h] of [[1440,960],[390,844],[320,710]]){
   const p=await browser.newPage({viewport:{width:w,height:h},reducedMotion:'reduce'});
   p.setDefaultTimeout(25000);
   p.on('pageerror',e=>errors.push(e.message));
   p.on('requestfailed',r=>{if(!r.failure()?.errorText.includes('ABORTED'))errors.push(r.url())});
   await p.goto(pathToFileURL(join(site,'index.html')).href);
   await p.frameLocator('.shell iframe').locator('#screen .big').waitFor({state:'attached'});
   assert.equal(await p.locator('link[rel=canonical]').getAttribute('href'),production);
   assert.equal(await p.locator('meta[property="og:image"]').getAttribute('content'),production+'assets/cover.png');
   await p.waitForTimeout(420);
   await p.screenshot({path:join(dir,'site-'+w+'.png')});
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   for(const scheme of ['dark','light']){
     await p.emulateMedia({colorScheme:scheme});
     const logo=scheme==='dark'?'hourink-dark.svg':'hourink.svg';
     await p.frameLocator('.shell iframe').locator('html[data-theme='+scheme+'] #identity .sign').waitFor({state:'attached'});
     await p.waitForFunction(name=>[...document.querySelectorAll('.a-logo img,footer img')].every(i=>i.currentSrc.endsWith(name)&&i.naturalWidth>0),logo);
     if(scheme==='dark')await p.screenshot({path:join(dir,'site-dark-'+w+'.png')});
     assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
     await p.locator('[data-get]').first().click();
     const brand=p.locator('dialog img');
     await brand.waitFor();
     assert((await brand.evaluate(i=>i.currentSrc)).endsWith(logo));
     assert.equal(await p.locator('dialog a.button').getAttribute('href'),installer);
     assert.equal(await p.locator('dialog a[href$=".sha256"]').getAttribute('href'),installer+'.sha256');
     assert.equal(await p.locator('dialog a[href$="/releases/latest"]').getAttribute('href'),releases+'latest');
     assert.match(await p.locator('dialog').innerText(),/v0\.9\.5.+手动覆盖安装一次/);
     await p.keyboard.press('Escape');
   }
   await p.locator('[data-watch]').first().click();
   const video=p.locator('dialog video');
   await video.waitFor();
   await video.evaluate(async v => {
     v.muted=true;
     await v.play();
   });
   await p.waitForFunction(v=>v.currentTime>0,await video.elementHandle());
   const [source,vw,vh,duration]=await video.evaluate(v=>[v.currentSrc.split('/').pop(),v.videoWidth,v.videoHeight,v.duration]);
   assert.deepEqual([source,vw,vh],['film.mp4',1920,1080]);
   assert(Math.abs(duration-40)<0.04);
   console.log('video',w,source,vw,vh,duration);
   await p.keyboard.press('Escape');
   await p.locator('button.try').click();
   for(const k of 'abcd'){
     await p.locator('dialog [data-v='+k+']').click();
     const sample=p.frameLocator('dialog iframe');
     await sample.locator('html[data-view='+k+'][data-palette=signature][data-source=sample] #screen .big').waitFor({state:'attached'});
     assert.equal(await sample.locator('option[value=local]').count(),0);
   }
   await p.keyboard.press('Escape');
   console.log('passed',w);
   await p.close();
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
