// Rebuild public shots strictly from the website's static demo.
import {chromium} from 'playwright';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import {mkdirSync,copyFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url)), site=resolve(process.argv[2]||join(root,'../HourInk-site'));
const dest=join(root,'desktop/dist/hourink/media'), docs=join(root,'docs/images');
mkdirSync(dest,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.PREVIEW_BROWSER||undefined});
const issues=[];
try {
  for(const [key,label] of Object.entries({d:'mosaic',a:'tide',b:'journal',c:'orbit'})){
    const p=await browser.newPage({viewport:{width:1360,height:864},reducedMotion:'reduce',deviceScaleFactor:1.5});
    p.on('pageerror',e=>issues.push(e.message));
    await p.route('**/*',route=>route.request().url().startsWith('file:')?route.continue():route.abort());
    await p.goto(pathToFileURL(join(site,'demo/index.html')).href+'?demo&v='+key);
    await p.waitForSelector('#screen .big',{timeout:4500});
    await p.waitForTimeout(350);
    assert(await p.evaluate(k=>sampleOnly && sample && root.dataset.view===k && !/FocusTrace|时迹|TimeTrace/i.test(document.body.innerText) && document.body.innerText.includes('36'),key));
    const file=join(site,'assets',key+'.png');
    await p.screenshot({path:file});
    copyFileSync(file,join(docs,label+'.png'));
    if(key==='d'){
      copyFileSync(file,join(docs,'overview.png'));
      for(const page of ['trends','apps','review']){
        await p.click('#pages [data-page='+page+']');await p.waitForTimeout(480);
        assert.equal(await p.evaluate(()=>root.dataset.page),page);
        await p.screenshot({path:join(dest,page+'.png')});
      }
      await p.click('#pages [data-page=overview]');
      await p.emulateMedia({reducedMotion:'no-preference'});
      await p.click('#identity');
      await p.waitForTimeout(1500);
      assert(await p.isVisible('#ft-stage'));
      await p.screenshot({path:join(dest,'intro.png')});
      await p.keyboard.press('Escape');assert(!await p.isVisible('#ft-stage'));
      await p.click('#identity');await p.click('#ft-skip');assert(!await p.isVisible('#ft-stage'));
      await p.click('#identity');await p.waitForTimeout(2650);assert(!await p.isVisible('#ft-stage'));
      await p.emulateMedia({reducedMotion:'reduce'});await p.click('#identity');assert(!await p.isVisible('#ft-stage'));
    }
    await p.close();
    console.log('static sample',key,label);
  }
  assert.deepEqual(issues,[]);
} finally {await browser.close()}
