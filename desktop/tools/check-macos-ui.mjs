// Windows Electron 运行正式页面和 IPC。平台选择、数据及登录项仅在临时入口替换。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright';

function fixture(require, root) {
  const { app } = require('electron');
  const main = root+'/desktop/main/';
  const platform = require(main+'platform.cjs');
  const original = platform.desktopLaunch;
  platform.desktopLaunch = options=>original({...options,platform:'darwin'});
  const { summarize } = require(root+'/shared/contracts/summary.cjs');
  const { ok, encodeDay } = require(root+'/shared/contracts/v1.cjs');
  const calendar = import(require('node:url').pathToFileURL(root+'/src/aw-importer/calendar.mjs').href);
  const f = app.fixture = {source:'new',login:null,writes:[],paused:false};
  const pref = require.resolve(main+'preferences.cjs');
  const create = require(pref);
  require.cache[pref].exports = options=>create({...options,loginItem:{
    read:()=>f.login,
    set:value=>{
      f.writes.push(value);
      if (f.reject) throw Error('denied');
      f.login=f.pending ? 'pending' : value ? 'enabled' : 'disabled';
    },
  }});
  const authorized = ()=>!['new','revoked'].includes(f.source);
  const health = ()=>({
    checked:Date.now(),since:Date.now()-120000,version:'test',
    state:f.source==='offline'?'offline':'online',
    window:Date.now(),afk:f.source==='missing'?'missing':Date.now(),
    restored:f.source==='restored'?Date.now():undefined,
  });
  const status = ()=>({
    authorized:authorized(),paused:f.paused,automatic:true,background:true,minutes:5,health:health(),
    sync:{authorized:authorized(),ok:f.source==='online',at:f.source==='new'?null:new Date().toISOString(),
      successAt:Date.now(),missing:f.source==='gap'?1:0,channels:{gapId:'synthetic'}},
  });
  const data = require.resolve(main+'data.cjs');
  require(data);
  require.cache[data].exports = options=>{
    f.change = source=>{f.source=source;options.completed();};
    return {
      authorized,health,quality:()=>f.source==='gap'?'gap':null,
      sample(){},refreshOnOpen(){},visibilityChanged(){},release(){},power(){},async check(){},
      pause:paused=>{f.paused=paused;},async close(){},
      async request(method,input={}) {
        if (method.startsWith('sync.')) return ok(status());
        if (method==='apps.getIcons') return ok({revision:0,items:[]});
        const {dayBounds, localDate} = await calendar;
        const tz=input.timeZone, today=localDate(Date.now(),tz);
        const snapshot = status().sync;
        function day(date) {
          const hasData=f.source!=='new' && date===today;
          const bounds=dayBounds(date,tz);
          if (hasData) snapshot.at=new Date(bounds.startMs+3600000).toISOString();
          return {...bounds,sync:snapshot,events:hasData?[[0,12,'Safari'],[15,20,'文稿工具']]:[],
            sampling:{active:[[0,20]],estimates:hasData?[[12,15,'Safari']]:[]}};
        }
        if (method==='records.getSummary') return ok(summarize(day(today),{events:[]},input.estimates));
        if (method==='records.getRange') return ok({days:[encodeDay(day(today))],sync:snapshot,failed:[]});
        return ok(encodeDay(day(input.date)));
      },
    };
  };
}

const dir=mkdtempSync(join(tmpdir(),'focustrace-mac-ui-'));
const root=fileURLToPath(new URL('../../',import.meta.url));
const id=randomUUID().replaceAll('-','');
const entry=join(dir,'entry.cjs');
const errors=[];
let app;
try {
  const profile=join(dir,'TimeTrace-QA-'+id);
  mkdirSync(profile);
  writeFileSync(join(profile,'tray.json'),JSON.stringify({closeAction:'exit',appearance:{
    estimates:true,view:'d',theme:'light',skin:'blue',font:'normal',motion:'reduce',
  }}));
  writeFileSync(entry,`
    require('electron').app.setPath('appData',__dirname);
    (${fixture})(require,${JSON.stringify(root)});
    require(${JSON.stringify(join(root,'desktop/main/index.cjs'))});
  `);
  app=await _electron.launch({args:[entry],cwd:dir,env:{...process.env,LOCALAPPDATA:dir,
    TIMETRACE_QA:id,TIMETRACE_QA_DATA:'1',TIMETRACE_BENCH:'0',TIMETRACE_QA_AW:'http://127.0.0.1:0'}});
  app.context().on('weberror',e=>errors.push(e.error().message));
  const page=await app.firstWindow({timeout:10000});
  page.setDefaultTimeout(5000);
  const click=selector=>page.locator(selector).click();
  const state=source=>app.evaluate(({app},s)=>app.fixture.change(s),source);
  const visible=selector=>page.waitForSelector(selector);
  const status=text=>page.waitForFunction(t=>document.querySelector('#serviceState').textContent===t,text);
  async function quick() {
    const opened=app.waitForEvent('window',{timeout:5000});
    await app.evaluate(({app})=>app.timeTraceQA.toggle());
    const q=await opened;
    q.setDefaultTimeout(5000);
    await q.waitForFunction(()=>!document.hidden && !document.querySelector('#content').hidden);
    return q;
  }
  async function closeQuick(q,selector) {
    await Promise.all([q.waitForEvent('close'),selector?q.click(selector):q.keyboard.press('Escape')]);
  }
  const closeMain=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()
    .find(w=>w.webContents.getURL().includes('today-v4')).close());
  await visible('[data-connect]');
  await page.evaluate(()=>{
    localStorage.setItem('timetrace.includeEstimates','yes');
    localStorage.setItem('timetrace.motion','reduce');
    localStorage.setItem('timetrace.guide','done');
  });
  await page.reload();
  await visible('[data-connect]');
  assert.ok(await page.evaluate(()=>timeTrace.desktop.macOS));
  assert.equal(await page.locator('#caption,#closeOptions,#closePrompt,[name=recordMode],#toggleRecording').count(),0);
  assert.equal(await page.isChecked('#includeEstimates'),false);
  assert.equal((await app.evaluate(({app})=>app.timeTraceQA.summary())).summary.estimates,false);
  await click('[data-connect]');
  await status('未授权');
  assert.equal(await page.innerText('#syncNow'),'授权连接');
  for (const [source,text] of [['offline','连接失败'],['missing','空闲记录缺失'],['gap','历史有缺口'],
    ['restored','已恢复'],['online','记录正常']]) {
    await state(source);
    await status(text);
    for (const selector of ['#awInstall','#includeEstimates','#taskState','#startup'])
      assert.ok(await page.isHidden(selector),selector);
    assert.doesNotMatch(await page.innerText('#runtimeSettings'),/托盘|Windows|修复记录组件/);
    if (source==='gap') assert.ok(await page.isVisible('#acknowledgeGap'));
    if (source==='missing' || source==='offline' || source==='gap') {
      const q=await quick();
      assert.match(await q.innerText('#state'),{missing:/检查来源/,offline:/离线/,gap:/有缺口/}[source]);
      await closeQuick(q);
    }
  }
  await click('#awPause');
  await status('同步已暂停');
  assert.equal(await app.evaluate(({app})=>app.fixture.paused),true);
  const paused=await quick();
  assert.match(await paused.innerText('#state'),/暂停/);
  await closeQuick(paused);
  await app.evaluate(({app})=>app.timeTraceQA.pause(false));
  await status('记录正常');
  await click('#aboutTab');
  await click('#replayGuide');
  await click('#ftGuide button:last-child');
  assert.match(await page.innerText('#ftGuide'),/ActivityWatch/);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#ftGuide',{state:'detached'});
  await state('revoked');
  await visible('#screen .big');
  assert.equal(await page.evaluate(()=>minutes),17);
  assert.equal(await page.locator('[data-connect]').count(),0);
  console.log('未授权、引导、离线、缺桶、缺口、恢复、暂停与撤权后历史通过');

  await state('online');
  await page.evaluate(()=>document.body.dispatchEvent(new KeyboardEvent('keydown',
    {metaKey:true,key:',',code:'Comma',bubbles:true,cancelable:true})));
  await click('#backgroundTab');
  const login=page.locator('#loginItem');
  assert.ok(await login.isHidden());
  const configure=values=>app.evaluate(({app},v)=>{Object.assign(app.fixture,v);},values);
  await configure({login:'disabled',reject:true});
  await click('#backgroundTab');
  await visible('#loginItem');
  await login.click();
  await page.waitForFunction(()=>document.querySelector('#loginHint').textContent.includes('未生效'));
  assert.equal(await login.isChecked(),false);
  await configure({reject:false,pending:true});
  await login.click();
  await page.waitForFunction(()=>document.querySelector('#loginHint').textContent.includes('等待'));
  assert.ok(await login.isDisabled());
  for (const value of ['enabled','denied','disabled',null]) {
    await configure({login:value});
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(value=>{
      const el=document.querySelector('#loginItem');
      return value===null ? el.closest('label').hidden :
        el.checked===(value==='enabled') && el.disabled===(value==='denied');
    },value);
  }
  await configure({login:'disabled',pending:false});
  await click('#backgroundTab');
  await login.click();
  await page.waitForFunction(()=>document.querySelector('#loginItem:checked:enabled'));
  await login.click();
  await page.waitForFunction(()=>document.querySelector('#loginItem:enabled:not(:checked)'));
  assert.deepEqual(await app.evaluate(({app})=>app.fixture.writes),[true,true,true,false]);
  await closeMain();
  await page.waitForSelector('#settings',{state:'hidden'});
  console.log('登录项不可用、拒绝、待批准、外部变更回读与关窗优先关闭设置通过');

  for (const view of 'abcd') for (const theme of ['light','dark']) {
    await page.evaluate(view=>workspace.changeTheme(view),view);
    await visible('#screen .big');
    await click('#settingsButton');
    await page.evaluate(theme=>document.querySelector('[name=theme][value='+theme+']').click(),theme);
    await page.waitForFunction(({view,theme})=>{
      const d=document.documentElement.dataset;
      return d.view===view && d.theme===theme && d.motion==='reduce';
    },{view,theme});
    await page.focus('#appearanceTab');
    await page.keyboard.press('ArrowDown');
    await visible('#backgroundSettings');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'backgroundTab');
    assert.ok(await page.evaluate(()=>document.querySelector('#settings').scrollWidth<=document.querySelector('#settings').clientWidth+1));
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement.id==='settingsButton');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
      document.querySelector('#screen .big').getBoundingClientRect().width>0));
    const q=await quick();
    await q.focus('#open');
    await q.keyboard.press('Tab');
    assert.equal(await q.evaluate(()=>document.activeElement.id),'openMain');
    assert.deepEqual(await q.evaluate(async()=>{
      const d=document.documentElement.dataset;
      const s=(await quickView.getSummary()).data.summary;
      return [d.view,d.theme,d.motion,s.total,s.estimates,document.documentElement.scrollWidth<=innerWidth+1,
        document.body.offsetHeight<=innerHeight+1];
    }),[view,theme,'reduce',1020000,false,true,true]);
    await closeQuick(q);
  }
  console.log('主窗、速览、设置四主题 × 明暗、减少动态效果和键盘焦点通过');

  const selected='.apProgram[data-key="文稿工具"][aria-pressed=true]';
  await closeQuick(await quick(),'#apps button:nth-child(2)');
  await visible(selected);
  assert.match(await page.innerText(selected),/文稿工具/);
  assert.equal(await page.locator(selected+' .icon').innerText(),'文');
  assert.equal(await page.locator(selected+' .icon img').count(),0);
  assert.equal(await page.innerText('.apProgram[data-key="safari"] span:last-child'),'12分');
  assert.equal(await page.innerText(selected+' span:last-child'),'5分');
  assert.doesNotMatch(await page.innerText('#screen'),/含估算|估算用时/);
  await closeMain();
  assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()
    .find(w=>w.webContents.getURL().includes('today-v4')).isVisible()),false);
  assert.equal(await app.evaluate(({app})=>app.fixture.paused),false);
  await closeQuick(await quick(),'#openMain');
  await page.waitForFunction(()=>!document.hidden);
  await visible(selected);
  await closeQuick(await quick(),'#total');
  await visible('#screen .big');
  assert.equal(await page.evaluate(()=>[workspace.overview,minutes].join('/')),'true/17');
  assert.deepEqual(errors,[]);
  const done=app.waitForEvent('close',{timeout:6000});
  await app.evaluate(({app})=>{app.timeTraceQA.menu().items.at(-1).click();});
  await done;
  app=null;
  console.log('应用定位、无图标占位、关窗保留筛选、总时长回总览、菜单退出通过');
} finally {
  await app?.close().catch(()=>{});
  rmSync(dir,{recursive:true,force:true,maxRetries:3});
}
