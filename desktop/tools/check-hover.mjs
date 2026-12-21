// 隔离示例窗口。每帧依次经过四格，记录输入处理时间和布局次数，不移动系统指针。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { _electron } from 'playwright';
import { previewUi } from './preview.mjs';

const env = { ...process.env, TIMETRACE_QA:randomUUID().replaceAll('-',''), TIMETRACE_QA_DATA:'0', TIMETRACE_BENCH:'0' };
const app = await _electron.launch({executablePath:previewUi, cwd:tmpdir(), env});
try {
  const page = await app.firstWindow({timeout:10000});
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  await page.waitForSelector('.timeHit',{timeout:8000});
  await page.locator('.timeHit').first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(1100);
  const session = await page.context().newCDPSession(page);
  await session.send('Performance.enable');
  const snapshot = async () => Object.fromEntries((await session.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
  for (const burst of [1,4]) {
    const before = await snapshot();
    const result = await page.evaluate(async burst=>{
      const hits = [...document.querySelectorAll('.timeHit')];
      const tip = document.querySelector('#chartTip');
      const move = el => el.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'mouse',clientX:100}));
      const frame = () => new Promise(resolve=>requestAnimationFrame(resolve));
      let last = await frame(), wrong = 0, target;
      const durations = [];
      for (let i=0;i<120;i++) {
        for (let j=0;j<burst;j++) {
          target = hits[(i*burst+j)%hits.length];
          move(target);
        }
        const now = await frame();
        durations.push(now-last);
        last = now;
        if (tip.hidden || !tip.querySelector('strong') || !target.ariaLabel.startsWith(tip.querySelector('strong').textContent)) wrong++;
      }
      move(target);
      document.querySelector('#screen').dispatchEvent(new PointerEvent('pointerleave'));
      await frame();
      durations.sort((a,b)=>a-b);
      return {bins:hits.length,wrong,hidden:tip.hidden,p95Ms:+durations[113].toFixed(2),over32:durations.filter(t=>t>32).length};
    },burst);
    const after = await snapshot();
    console.log(JSON.stringify({burst,...result,layouts:after.LayoutCount-before.LayoutCount,
      taskMs:Math.round(1000*(after.TaskDuration-before.TaskDuration))}));
    assert.ok(result.bins>4 && !result.wrong && result.hidden);
  }
  // 最后一条输入在提交绘制前失效时不能留下提示，键盘仍要立即读出。
  const checks = await page.evaluate(async () => {
    const [first, second] = document.querySelectorAll('.timeHit');
    const tip = document.querySelector('#chartTip');
    const move = () => second.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'mouse'}));
    const frame = () => new Promise(resolve=>requestAnimationFrame(resolve));
    move();
    document.querySelector('#screen').dispatchEvent(new PointerEvent('pointerleave'));
    await frame();
    const left = tip.hidden;
    first.focus({preventScroll:true});
    move();
    first.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    await frame();
    return {left,escaped:tip.hidden};
  });
  assert.deepEqual(checks,{left:true,escaped:true});
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(()=>!document.querySelector('#chartTip').hidden);
  assert.equal(await page.evaluate(()=>document.activeElement.ariaLabel.startsWith(
    document.querySelector('#chartTip strong').textContent)),true);
  assert.deepEqual(errors,[]);
} finally { await app.close(); }
