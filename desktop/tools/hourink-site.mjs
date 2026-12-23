import {chromium} from 'playwright';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url)), site=resolve(process.argv[2]||join(root,'../HourInk-site'));
const dir=join(root,'desktop/dist/hourink/media');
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
     assert.equal(await p.locator('dialog a[href*=".exe"]').count(),0);
     assert.equal(await p.locator('dialog a[href$="/releases/latest"]').count(),1);
     await p.keyboard.press('Escape');
   }
   await p.locator('[data-watch]').first().click();
   const video=p.locator('dialog video');
   await video.waitFor();
   console.log('video',w,await video.evaluate(v=>[v.canPlayType('video/mp4'),v.currentSrc.split('/').pop()]));
   await p.keyboard.press('Escape');
   await p.locator('button.try').click();
   for(const k of 'abcd'){
     await p.locator('dialog [data-v='+k+']').click();
     await p.frameLocator('dialog iframe').locator('html[data-view='+k+'] #screen .big').waitFor({state:'attached'});
   }
   await p.keyboard.press('Escape');
   console.log('passed',w);
   await p.close();
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
