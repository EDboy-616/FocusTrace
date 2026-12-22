import {chromium} from 'playwright';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url)), site=resolve(process.argv[2]||join(root,'../HourInk-site'));
const dir=join(root,'desktop/dist/hourink/media');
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
   await p.locator('[data-get]').first().click();
   for(const link of await p.locator('dialog a[href^="downloads"]').evaluateAll(a=>a.map(t=>t.href))){
     assert(existsSync(fileURLToPath(link)));
   }
   assert.equal(await p.locator('dialog a[href^="downloads"]').count(),2);
   await p.keyboard.press('Escape');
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
