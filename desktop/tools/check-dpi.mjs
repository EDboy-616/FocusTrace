// Device-scale layout checks. These do not change the Windows display settings.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

const browser = await chromium.launch({executablePath:process.env.PREVIEW_BROWSER,ignoreDefaultArgs:['--hide-scrollbars']});
const displays = [[1920,1080],[2560,1440],[3840,2160],[1080,1920],[1440,2560]];
const problems = [];
let tested = 0;
try {
  for (const scale of [1,1.25,1.5,1.75,2]) {
    const page = await browser.newPage({deviceScaleFactor:scale,reducedMotion:'reduce'});
    page.on('pageerror',e=>problems.push(e.message));
    await page.goto(new URL('../../design/today-v4.html?demo',import.meta.url).href);
    await page.addStyleTag({path:fileURLToPath(new URL('../../design/desktop.css',import.meta.url))});
    await page.waitForSelector('#screen .big');
    await page.evaluate(()=>document.fonts.ready);
    const sizes = displays.map(([w,h])=>[Math.floor(w/scale),Math.floor(h/scale)-48]);
    sizes.push([340,480],[480,520],[640,480],[760,520],[1041,600],[1241,680],[1351,720]);
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      const issues=await page.evaluate(async scale=>{
        const issues=[];
        const root=document.documentElement, box=s=>document.querySelector(s).getBoundingClientRect();
        if (devicePixelRatio!==scale) issues.push('scale');
        for (const view of 'abcd') {
          await workspace.changeTheme(view);
          for (const font of ['small','normal','large','xl']) {
            document.querySelector('input[name=font][value='+font+']').click();
            await new Promise(resolve=>requestAnimationFrame(resolve));
            const bar=box('.bar'), tools=box('.tools'), nav=box('#pages'), brand=box('#identity');
            if (root.scrollWidth > root.clientWidth+1) issues.push([view,font,'overflow',root.scrollWidth]);
            if (tools.top < 55 && tools.right > innerWidth-140) issues.push([view,font,'caption']);
            if (tools.top < 55 && tools.left < brand.right) issues.push([view,font,'brand']);
            if (nav.top < tools.bottom-1 && tools.top < nav.bottom-1 && nav.right > tools.left+1)
              issues.push([view,font,'nav']);
            if (bar.height>innerHeight*0.4) issues.push([view,font,'header',bar.height]);
            for (const element of document.querySelectorAll('.bar button:not(.toolPanel *)')) {
              if (element.clientWidth && element.scrollWidth > element.clientWidth+2)
                issues.push([view,font,'clip',element.id||element.dataset.page]);
            }
          }
        }
        return issues;
      },scale);
      tested+=16;
      if (issues.length) problems.push({width,height,scale,issues});
    }
    await page.close();
    console.log(scale,'×',tested,'checks');
  }
} finally { await browser.close(); }
assert.deepEqual(problems,[]);
