import assert from 'node:assert/strict';
import { _electron as electron } from 'playwright';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { previewLaunch } from './preview.mjs';
import { setTimeout as wait } from 'node:timers/promises';
import { tmpdir } from 'node:os';

import { execFileSync } from 'node:child_process';
const stress = process.argv.includes('--stress');
async function measure(label) {
  if (!stress) return;
  await wait(1400);
  const pids = await a.evaluate(({app}) => app.getAppMetrics().map(p=>p.pid));
  const result = execFileSync('pwsh', ['-NoProfile','-Command',`
    $ids = @(${pids.join(',')})
    $samples = 1..8 | ForEach-Object {
      $list = Get-CimInstance -ClassName Win32_PerfRawData_PerfProc_Process -Filter "Name LIKE 'aw-%' OR Name LIKE 'HourInk%'"
      $ws = ($list | Where-Object { $_.IDProcess -in $ids } | Measure-Object -Property WorkingSetPrivate -Sum).Sum
      $aw = ($list | Where-Object { $_.Name -like 'aw-*' } | Measure-Object -Property WorkingSetPrivate -Sum).Sum
      [pscustomobject]@{ws=$ws / 1MB;aw=$aw / 1MB}
      Start-Sleep -Milliseconds 280
    }
    ($samples | Measure-Object -Property ws -Maximum -Average).Average
    ($samples | Measure-Object -Property ws -Maximum).Maximum
    ($samples | Measure-Object -Property aw -Average).Average
  `], {windowsHide:true, encoding:'utf8'});
  console.log(label, pids.length, '个进程，HourInk 私有工作集平均 / 最高 / AW 平均 MiB',result.trim().split(/\s+/).map(n=>Number(n).toFixed(2)));
}
const env = { ...process.env, TIMETRACE_QA: randomUUID().replaceAll('-',''), TIMETRACE_BENCH:'0' };
const a = await electron.launch({...previewLaunch(), env, cwd: tmpdir(), timeout:12000 });
const errors = [];
a.on('window',p => {
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
});
const windows = () => a.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().map(w=>({
  visible:w.isVisible(), quick:w.webContents.getURL().includes('quick.html'), id:w.id,
})));
const event = name => a.evaluate(({app},n) => app.timeTraceQA.tray.emit(n),name);
const toggle = () => a.evaluate(({app})=>app.timeTraceQA.toggle());
const menu = index => a.evaluate(({app},i)=>{app.timeTraceQA.menu().items[i].click();},index);
async function open(single=false) {
  const fresh = a.waitForEvent('window',{timeout:5000});
  await (single ? event('click') : toggle());
  const p = await fresh;
  p.setDefaultTimeout(4000);
  await p.waitForSelector('#amount');
  return p;
}
async function fromQuick(rebuild=false) {
  const q=await open();
  await q.waitForFunction(()=>!document.hidden);
  const [fresh]=await Promise.all([
    rebuild ? a.waitForEvent('window',{timeout:5000}) : null,
    q.waitForEvent('close'),
    q.getByRole('button',{name:'打开主窗口',exact:true}).click(),
  ]);
  return fresh;
}
try {
  let page = await a.firstWindow();
  page.setDefaultTimeout(5000);
  await page.waitForSelector('#screen .big');
  assert.equal(await page.evaluate(()=>view),'d');
  const mainId = (await windows())[0].id;
  assert.deepEqual(await a.evaluate(({app})=>app.timeTraceQA.menu().items.map(i=>i.label||'')),
    ['打开 HourInk','','立即同步','暂停同步','','设置','退出']);
  await event('click');
  await wait(55);
  await event('double-click');
  await wait(580);
  assert.equal((await windows()).length,1);
  for (const v of 'dabc') {
    await page.evaluate(v=>workspace.changeTheme(v),v);
    await page.waitForFunction(v=>document.documentElement.dataset.view===v,v);
    await wait(300);
    const q = await open(v==='d');
    await q.waitForFunction(v=>document.documentElement.dataset.view===v,v);
    const info = await q.evaluate(async()=>{
      const value=(await quickView.getSummary()).data.summary;
      return [value.total,value.delta,typeof timeTrace,typeof require,document.documentElement.scrollHeight,
        innerHeight,document.documentElement.scrollWidth,innerWidth];
    });
    console.log(v,info);
    assert.deepEqual(info.slice(0,4),[16560000,-2160000,'undefined','undefined']);
    await wait(550);
    assert.ok(await q.evaluate(()=>document.body.offsetHeight<=innerHeight+1 && document.documentElement.scrollWidth<=innerWidth+1));
    if (!process.argv.includes('--source') || process.env.HOURINK_CAPTURE==='1')
      await q.screenshot({path:fileURLToPath(new URL('../dist/quick-'+v+'.png',import.meta.url)),scale:'css'});
    if (v==='d') await q.keyboard.press('Escape');
    else if (v==='a') await q.locator('#apps button').nth(1).click();
    else if (v==='b') await q.click('#total');
    else await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('today-v4')).focus());
    await wait(450);
    assert.equal((await windows()).length,1);
    if (v==='a') {
      const selected='.apProgram[data-key="msedge"][aria-pressed=true]';
      await page.waitForSelector(selected);
      for (const minimize of [false,true]) {
        if (minimize) {
          await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].minimize());
          await wait(400);
          assert.ok(await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isMinimized()));
        }
        await fromQuick();
        await page.waitForFunction(()=>!document.hidden);
        assert.deepEqual(await windows(),[{id:mainId,visible:true,quick:false}]);
        assert.equal(await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isMinimized()),false);
        assert.ok(await page.isVisible(selected),'打开主窗口应保留当前应用筛选');
      }
    }
    if (v==='b') await page.waitForSelector('#screen .big');
  }
  console.log('主题、速览权限、单双击、应用跳转、总览与失焦通过');
  await page.evaluate(()=>timeTrace.desktop.closeBehavior('tray'));
  await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close());
  assert.equal((await windows())[0].visible,false);
  await event('double-click');
  await wait(180);
  assert.deepEqual(await windows(),[{id:mainId,visible:true,quick:false}]);
  await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close());
  await fromQuick();
  assert.deepEqual(await windows(),[{id:mainId,visible:true,quick:false}]);
  await menu(5);
  await page.waitForSelector('#backgroundSettings');
  await page.evaluate(()=>timeTrace.desktop.update({view:document.documentElement.dataset.view,theme:'light',motion:'normal',skin:'auto',font:'normal',estimates:false,memory:'low'}));
  await wait(150);
  await page.click('#closeSettings');
  await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close());
  await wait(300);
  assert.deepEqual(await windows(),[]);
  await measure('主窗口已回收');
  const count=stress ? 50 : 4;
  let interrupted=0;
  for(let i=0;i<count;i++){
    const q=await open();
    assert.equal((await windows()).length,1);
    if(i===0) assert.equal(await q.evaluate(()=>document.documentElement.dataset.view),'c');
    if(i===0) await measure('仅速览');
    // 测量期间若桌面焦点被其他窗口拿走，速览按设计自动销毁。丢弃本轮计数并重新采样。
    if (q.isClosed()) {
      assert.deepEqual(await windows(),[]);
      assert.ok(++interrupted <= 3, '连续失焦，请保持桌面空闲再测');
      console.log('速览测量期间失焦，丢弃本轮');
      i--;
      continue;
    }
    await q.click('#close');
    await wait(210);
    assert.deepEqual(await windows(),[]);
  }
  await measure('多次开合后');
  console.log(count,'次独立速览回收通过');
  page=await fromQuick(true);
  await page.waitForSelector('#screen .big',{timeout:6000});
  await page.waitForFunction(()=>!document.hidden);
  const rebuilt=await windows();
  assert.equal(rebuilt.length,1);
  assert.notEqual(rebuilt[0].id,mainId);
  assert.ok(rebuilt[0].visible && !rebuilt[0].quick);
  console.log('速览打开主窗口，已开、最小化、隐藏与回收后重建通过');
  await Promise.all([
    page.waitForEvent('close',{timeout:4000}),
    a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close()),
  ]);
  const q=await open();
  const fresh=a.waitForEvent('window',{timeout:5000});
  await q.locator('#apps button').nth(1).click();
  page=await fresh;
  await page.waitForSelector('.apProgram[data-key="msedge"][aria-pressed=true]',{timeout:6000});
  assert.equal((await windows()).length,1);
  assert.deepEqual(errors,[]);
  console.log('重建后应用定位通过');
  if(stress) {
    await menu(5);
    await page.evaluate(()=>timeTrace.desktop.update({view:document.documentElement.dataset.view,theme:'light',motion:'normal',skin:'auto',font:'normal',estimates:false,memory:'balanced'}));
    await wait(180);
    await page.click('#closeSettings');
    await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close());
    await wait(59000);
    assert.equal((await windows())[0].visible,false);
    await wait(1800);
    assert.deepEqual(await windows(),[]);
    console.log('60 秒均衡回收通过');
  }
} finally { await a.close(); }
