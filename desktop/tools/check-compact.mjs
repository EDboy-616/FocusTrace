// 仅使用随机 QA 示例，截图不接触用户记录。检查真实窗口和极端布局。
import assert from 'node:assert/strict';
import { _electron as electron, chromium } from 'playwright';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { previewUi } from './preview.mjs';
import { tmpdir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import { readFileSync } from 'node:fs';
import fixtures from '../../shared/contracts/summary.cjs';

const path = name => fileURLToPath(new URL('../dist/'+name,import.meta.url));
const env = { ...process.env, TIMETRACE_QA: randomUUID().replaceAll('-',''), TIMETRACE_BENCH:'0' };
const a = await electron.launch({ executablePath:previewUi, env, cwd:tmpdir() });
const errors = [];
a.on('window',w => w.on('pageerror',e=>errors.push(e.message)));
const open = async () => {
  const fresh = a.waitForEvent('window',{timeout:4000});
  await a.evaluate(({app})=>app.timeTraceQA.toggle());
  const q = await fresh;
  q.setDefaultTimeout(3500);
  await q.waitForSelector('#amount');
  return q;
};
function palette() {
  const root = document.documentElement;
  const css = getComputedStyle(root);
  return [root.dataset.view,root.dataset.theme,root.dataset.skin,root.dataset.font,
    ...['--ink','--canvas','--accent','--c0','--c1','--c2'].map(key=>css.getPropertyValue(key))];
}
function check() {
  const issues = [];
  const root = document.documentElement;
  if(root.scrollHeight>innerHeight || root.scrollWidth>innerWidth || scrollY || scrollX) issues.push('page');
  const controls = document.querySelectorAll('#open,#state,#openMain,#close,#amount,#change,#plot,#apps button,.period');
  const rect=id=>document.getElementById(id).getBoundingClientRect();
  const launch=rect('openMain');
  if (!launch.width || !launch.height || Math.max(rect('open').right,rect('state').right)>launch.left ||
      launch.right>rect('close').left) issues.push('openMain');
  for (const n of controls) {
    const r=n.getBoundingClientRect();
    if (r.top<0 || r.left<0 || r.bottom>innerHeight+1 || r.right>innerWidth+1 ||
        n.scrollWidth>n.clientWidth+1 || n.scrollHeight>n.clientHeight+1)
      issues.push([n.id||n.className||n.tagName,n.scrollWidth,n.clientWidth,n.scrollHeight,n.clientHeight,r.right,r.bottom]);
  }
  for (const n of document.querySelectorAll('*')) {
    if (/scroll|auto/.test(getComputedStyle(n).overflowY) && n.scrollHeight>n.clientHeight)
      issues.push('nested');
  }
  return issues;
}
try {
  const page=await a.firstWindow();
  await page.waitForSelector('#screen .big');
  await page.evaluate(()=>document.querySelector('#settings input[name=motion]')?.click());
  const q=await open();
  for(const view of 'dabc') for(const theme of ['light','dark']) {
    await page.evaluate(([v,t])=>{
      workspace.changeTheme(v);
      document.querySelector('input[name="theme"][value="'+t+'"]').click();
    },[view,theme]);
    await q.waitForFunction(([v,t])=>document.documentElement.dataset.view===v &&
      document.documentElement.dataset.theme===t,[view,theme]);
    await wait(180);
    assert.deepEqual(await q.evaluate(palette),await page.evaluate(palette));
    assert.deepEqual(await q.evaluate(check),[]);
    await q.mouse.move(140,140);
    await q.mouse.wheel(0,550);
    await q.keyboard.press('PageDown');
    await wait(70);
    assert.deepEqual(await q.evaluate(check),[]);
    await q.screenshot({path:path('compact-'+view+'-'+theme+'.png'),scale:'css'});
  }
  console.log('四主题明暗实时切换、配色一致、滚轮与 PageDown 通过');
  await q.click('#close');
  await wait(230);
  const system = theme => a.evaluate(({nativeTheme},value)=>{nativeTheme.themeSource=value;},theme);
  await system('light');
  await page.evaluate(()=>document.querySelector('input[name="theme"][value="system"]').click());
  await page.click('#settingsButton');
  await page.click('#backgroundTab');
  await page.evaluate(()=>timeTrace.desktop.closeBehavior('tray'));
  await page.evaluate(()=>timeTrace.desktop.update({view:'d',theme:'light',motion:'normal',skin:'auto',font:'normal',estimates:false,memory:'low',system:true}));
  await page.click('#closeSettings');
  await wait(140);
  await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close());
  await wait(320);
  assert.equal(await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length),0);
  await system('dark');
  const alone=await open();
  await alone.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
  await system('light');
  await alone.waitForFunction(()=>document.documentElement.dataset.theme==='light');
  assert.deepEqual(errors,[]);
  console.log('回收主窗口后，速览跟随 Electron 系统主题模拟切换通过');
} finally { await a.close(); }

const b=await chromium.launch({executablePath:process.env.PREVIEW_BROWSER});
try {
  const p=await b.newPage();
  const normal = fixtures.example();
  const extreme=structuredClone(normal);
  extreme.top[0].name='a'.repeat(140);
  extreme.periods[1].name='b'.repeat(180);
  extreme.estimates=true;
  extreme.through='2026-02-28T13:03:00.000Z';
  extreme.pending=true;
  extreme.total=24*3600000;
  extreme.delta=-23*3600000-52*60000;
  extreme.top[0].ms=21*3600000+52*60000;
  await p.addInitScript(s=>{
    window.quickView={getSummary:async()=>({ok:true,data:{summary:s,view:'d',theme:'light'}}),
      openMain(){window.openedMain=true;},
      listen(cb){window.renderSummary=cb; return ()=>{};}};
  },normal);
  await p.goto(new URL('../../design/quick.html',import.meta.url).href);
  await p.waitForSelector('#amount');
  let count=0;
  for (const [width,height] of [[336,296],[300,260]]) {
    await p.setViewportSize({width,height});
    for(const v of 'dabc') for(const t of ['light','dark']) for(const f of ['small','normal','large','xl'])
      for(const summary of [normal,extreme,{...normal,total:0,delta:null,top:[]}]) {
        await p.evaluate(s=>window.renderSummary(s),{view:v,theme:t,font:f,skin:'auto',motion:'reduce',summary});
        assert.deepEqual(await p.evaluate(check),[],[width,height,v,t,f,summary.total].join('/'));
        count++;
      }
  }
  console.log(count,'组大小、字号、长名称、空记录和跨日状态通过');
  await p.evaluate(()=>window.renderSummary({summary:null,view:'d',theme:'light'}));
  assert.ok(await p.isVisible('#empty'));
  await p.getByRole('button',{name:'打开主窗口',exact:true}).click();
  assert.ok(await p.evaluate(()=>window.openedMain),'读取用时失败也可打开主窗口');
  const html = [...'dabc'].map((v,i)=>'<section><h2>'+['日轮','潮汐','手札','星轨'][i]+'</h2>'+
    ['light','dark'].map(t=>'<img width="336" height="296" src="data:image/png;base64,'+
    readFileSync(path('compact-'+v+'-'+t+'.png')).toString('base64')+'">').join('')+'</section>').join('');
  await p.setViewportSize({width:728,height:690});
  await p.setContent('<style>body{margin:18px 20px;background:#e6eaee;font:14px Microsoft YaHei UI;color:#273946}section{display:grid;grid-template-columns:1fr 1fr;gap:12px 16px;margin-bottom:16px}h2{grid-column:1/-1;margin:0;font-size:16px}img{border-radius:9px;box-shadow:0 2px 9px #27394612}</style>'+html);
  await p.screenshot({path:path('compact-all.png'),fullPage:true});
} finally {await b.close()}
