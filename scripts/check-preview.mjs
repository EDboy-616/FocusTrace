// 浏览器专用 UI 回归。只打开 file: 下的项目示例，不启动桌面端、采集服务或本机数据接口。
// NODE_PATH 可指向 desktop/node_modules。可用 PREVIEW_BROWSER 指定本机 Chromium 路径。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  executablePath: process.env.PREVIEW_BROWSER || undefined, ignoreDefaultArgs: ['--hide-scrollbars'],
});
const issues = [], views = ['d', 'a', 'b', 'c'];
const screens = ['overview','trends','apps','review'];
const sizes = [[1280,820],[1366,768],[1920,1080],[1024,720]];
const url = new URL('../design/today-v4.html?demo', import.meta.url).href;
const diagnostics = process.argv.includes('--inspect');
try {
  for (const skinCSS of [false,true]) {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    page.setDefaultTimeout(3500);
    page.on('pageerror', e => issues.push(e.stack));
    await page.goto(url);
    if (skinCSS) await page.addStyleTag({path:fileURLToPath(new URL('../design/desktop.css',import.meta.url))});
    const click = sel => page.locator(sel).first().click();
    const tab = async name => {
      await click('#pages [data-page='+name+']');
      await page.waitForSelector({overview:'#screen > :first-child', trends:'.trends',apps:'#findProgram',review:'.reviewHit'}[name]);
    };
    const theme = async view => {
      await click('#themeToggle');
      await click('#themeList [data-view='+view+']');
      await page.waitForSelector('html[data-view='+view+']');
    };
    const inspect = () => page.evaluate(async () => {
      await new Promise(done => requestAnimationFrame(()=>requestAnimationFrame(done)));
      const $ = s => document.querySelector(s);
      const box = el => el.getBoundingClientRect();
      const main = getComputedStyle($('main')).overflowY==='auto' ? $('main') : document.documentElement;
      const content = $('#screen:not([hidden]),#explore:not([hidden])');
      const center = s => Math.round(box($(s)).x+box($(s)).width/2-innerWidth/2);
      const nav = center('#pages'), body = center('main > .page');
      const selected = $('.reviewHit[aria-pressed=true]');
      const outside = selected && (box(selected).top<0 || box(selected).bottom>innerHeight);
      const wide = Math.max(0,main.scrollWidth-main.clientWidth,document.documentElement.scrollWidth-document.documentElement.clientWidth);
      const overflow = main.scrollHeight-main.clientHeight;
      // 固定示例日。检查可见文字和控件位置，阅读速度、视觉主次另做体验评审。
      const missing = [];
      if (content.id === 'screen') {
        const leader = document.documentElement.dataset.view === 'c' ? '#orbitApp0' : '[data-app="0"]';
        for (const [selector, expected] of [
          ['[data-total]', '4小时36分'], [leader, 'WPS文字'], ['[data-peak-from]', '14:00–15:00'],
        ]) {
          const el = content.querySelector(selector);
          const rect = el?.getBoundingClientRect();
          if (!el?.innerText.replace(/\s/g,'').includes(expected) ||
              rect.top < 0 || rect.bottom > innerHeight || rect.left < 0 || rect.right > innerWidth ||
              !el.contains(document.elementFromPoint(rect.x + rect.width/2, rect.y + rect.height/2))) {
            missing.push(expected);
          }
        }
      }
      const numbers = [...content.querySelectorAll('section,aside,article,div')].filter(n =>
        !n.hidden && n.offsetHeight>130 && n.offsetWidth>185 && typeof n.className==='string' && n.className
      ).slice(0,18).map(n=>n.className.split(' ')[0]+' '+Math.round(box(n).top)+'+'+n.offsetHeight);
      return {nav,body,wide,overflow,outside,missing,stage:getComputedStyle(content).getPropertyValue('--page-trim'),numbers};
    });
    console.log(skinCSS?'浏览器 + 桌面样式':'浏览器', '总览 / 趋势 / 应用 / 回看');
    for(const view of views) {
      await tab('overview');
      await theme(view);
      const results=sizes.map(()=>[]);
      for (const name of screens) {
        await tab(name);
        for (const [i,[width,height]] of sizes.entries()) {
          await page.setViewportSize({width,height});
          const r = await inspect();
          const id=[skinCSS?'preview+css':'preview',view,name,width].join('/');
          results[i].push(r.overflow);
          if(r.missing.length||r.wide>1||Math.abs(r.nav)>2||Math.abs(r.body)>2||(width>=1280&&(r.overflow>1||r.outside))) issues.push([id,r]);
          if(diagnostics && !skinCSS && i===0) console.log(id,r.numbers.join(', '));
        }
      }
      console.log(view,results.map((set,i)=>sizes[i][0]+' '+set.join('/')).join('   '));
    }
    await page.close();
  }
  if(issues.length) console.error(JSON.stringify(issues));
  assert.equal(issues.length,0,'界面回归异常见上方');
} finally { await browser.close(); }
