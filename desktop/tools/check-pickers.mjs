// 用临时空库测试桌面专属设置，禁用真实 ActivityWatch 连接。
import assert from 'node:assert/strict';
import { _electron } from 'playwright';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { previewUi } from './preview.mjs';
import { tmpdir } from 'node:os';

const file = name => fileURLToPath(new URL('../dist/' + name, import.meta.url));
const env = { ...process.env, TIMETRACE_QA:randomUUID().replaceAll('-',''), TIMETRACE_QA_DATA:'1',
  TIMETRACE_QA_AW:'http://127.0.0.1:0', TIMETRACE_BENCH:'0' };
const app = await _electron.launch({executablePath:previewUi,args:['--tray'],env,cwd:tmpdir()});
try {
  await app.evaluate(async ({app})=>{
    await app.whenReady();
    app.on('browser-window-created',(_,win)=>{
      win.setOpacity(0);
      win.setIgnoreMouseEvents(true);
      win.setSkipTaskbar(true);
      win.show=()=>win.showInactive();
      win.focus=()=>{};
    });
    app.emit('second-instance',{},[]);
  });
  const p = await app.firstWindow({timeout:8000});
  p.setDefaultTimeout(4500);
  const errors = [];
  p.on('pageerror', e=>errors.push(e.message));
  const click = s => p.click(s);
  const opened = new Set();
  async function check(id) {
    const trigger = '#'+id+'Trigger';
    await click(trigger);
    await p.waitForSelector(trigger+'Panel');
    const problems = await p.evaluate(id=>{
      const issues=[];
      for(const select of document.querySelectorAll('select')) {
        if(!select.hidden || select.getClientRects().length) issues.push('系统下拉框 '+select.id);
        if(select.options.length>1 && !document.getElementById(select.id+'Trigger')) issues.push('缺少按钮 '+select.id);
      }
      const input=document.getElementById(id);
      const button=document.getElementById(id+'Trigger');
      const panel=document.getElementById(button.getAttribute('aria-controls'));
      const items=panel.querySelectorAll('[role=option]');
      if(button.textContent!==input.selectedOptions[0].text || items.length!==input.options.length ||
         items[input.selectedIndex].getAttribute('aria-selected')!=='true' ||
         button.getAttribute('aria-expanded')!=='true' || getComputedStyle(button,'::after').maskImage==='none')
        issues.push('选中状态或箭头');
      for(const el of [button,panel,...items]) {
        const r=el.getBoundingClientRect();
        if(r.left<0 || r.right>innerWidth+1 || r.top<0 || r.bottom>innerHeight+1 ||
           el.scrollWidth>el.clientWidth+1) issues.push([el.id,r.x,r.y,r.width,r.height]);
      }
      return issues;
    },id);
    assert.deepEqual(problems,[],id);
    opened.add(id);
  }
  async function cancel(id) {
    await p.keyboard.press('Escape');
    assert.equal(await p.getAttribute('#'+id+'Trigger','aria-expanded'),'false');
  }
  await p.waitForSelector('#screen');
  await click('#settingsButton');
  if(!await p.isChecked('#reduceMotion')) await click('#reduceMotion');
  await click('#backgroundTab');
  await p.waitForSelector('[name=recordMode]:enabled');
  await click('[name=recordMode][value=login]');
  await p.waitForSelector('html[data-recording=login]');
  await click('#closeSettings');
  await click('#settingsButton');
  await click('#runtimeTab');
  assert.equal(await p.locator('#sourceTrigger, #source').count(),0);
  await p.waitForFunction(()=>!sample && document.querySelector('#serviceState').textContent==='未授权');
  assert.ok(await p.isHidden('#serviceOptions'));
  await click('#syncNow');
  await p.keyboard.press('Escape');
  assert.ok(await p.isHidden('.awConfirm') && await p.isVisible('#settings[open]'));
  await click('#syncNow');
  await click('.awConfirm button:last-child');
  await p.waitForSelector('#automatic:enabled');
  if (await p.isChecked('#automatic')) await click('#automatic');
  await p.waitForSelector('#automatic:enabled');
  await click('#closeSettings');
  let count = 0;
  for (const view of 'dabc') {
    await p.evaluate(v=>workspace.changeTheme(v),view);
    await p.waitForSelector('#screen');
    assert.equal(await p.locator('[data-demo]').count(),0);
    await click('#settingsButton');
    await click('#runtimeTab');
    for(const theme of ['light','dark']) for(const font of ['normal','small','large','xl']) {
      await p.evaluate(([theme,font])=>{
        for(const [key,value] of Object.entries({theme,font}))
          document.querySelector('input[name='+key+'][value='+value+']').click();
      },[theme,font]);
      await click('#runtimeTab');
      assert.equal(await p.locator('#sourceTrigger, #source').count(),0);
      assert.ok(await p.isVisible('#settings[open]'));
      await click('#backgroundTab');
      assert.equal(await p.locator('[name=recordMode]:checked').count(),1);
      assert.equal(await p.locator('[name=recordMode]:checked').getAttribute('value'),'login');
      count++;
    }
    await click('#runtimeTab');
    await click('#closeSettings');
    await p.waitForSelector('#screen');
  }
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(800,570));
  if(await p.isVisible('#partTrigger')) {await check('part');await cancel('part');}
  await click('#settingsButton');
  await click('#runtimeTab');
  assert.equal(await p.evaluate(()=>sample),false);
  await p.waitForSelector('#automatic:enabled');
  assert.ok(await p.isVisible('#syncMinutes') && await p.isDisabled('#syncMinutes button:first-child'));
  await click('#backgroundTab');
  await p.waitForSelector('[name=recordMode]:checked');
  await click('#runtimeTab');
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1200,800));
  for(const theme of ['light','dark']){
    await p.evaluate(t=>{
      workspace.changeTheme('d');
      document.querySelector('input[name=theme][value='+t+']').click();
      document.querySelector('input[name=font][value=normal]').click();
    },theme);
    await p.waitForSelector('#automatic:enabled');
    await p.waitForTimeout(200);
    await click('#backgroundTab');
    await p.waitForSelector('[name=recordMode]:checked');
    await p.locator('#settings').screenshot({path:file('settings-'+theme+'.png'),scale:'css'});
    await click('#runtimeTab');
  }
  assert.deepEqual(errors,[]);
  console.log(count,'组启动卡片、禁用、切页、小窗口和空库通过',[...opened]);
} finally { await app.close(); }
