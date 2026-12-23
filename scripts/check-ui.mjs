// 基于正式渲染入口的合成数据回归。禁止向本机服务和外部网络发请求。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: process.env.PREVIEW_BROWSER || undefined });
const page = await browser.newPage({ viewport: { width:1280, height:820 } });
page.setDefaultTimeout(4000);
const issues = [];
page.on('pageerror', e => issues.push(e.message));
await page.route(/^https?:/, route => route.abort());
const click = selector => page.locator(selector).first().click();
const settle = () => page.evaluate(async () => {
  await workspace.ready;
  await dayMotion.settle(document.documentElement);
});
const tab = async name => {
  await click('#pages [data-page=' + name + ']');
  await settle();
  assert.equal(await page.getAttribute('html','data-page'), name);
};
const day = (n, active = '') => '#explore [data-day="2026-12-' + n + '"][aria-pressed' + active + ']:visible';
const theme = async v => {
  await click('#themeToggle');
  await click('#themeList [data-view=' + v + ']');
  await settle();
  assert.equal(await page.getAttribute('html', 'data-view'), v);
};
const text = s => page.locator(s).first().innerText().then(t => t.replace(/\s/g,''));
// 鼠标仅切换选中态。键盘重绘后焦点留在该行，且只在应用名下画线。
async function checkReviewFocus(view, scheme) {
  const id = view + '/' + scheme;
  const current = '.reviewHit[aria-pressed=true]';
  const focused = page.locator('.reviewHit:focus');
  const appearance = () => focused.evaluate(el => ({
    outline:getComputedStyle(el).outlineStyle,
    label:getComputedStyle(el.querySelector('.reviewText b')).textDecorationLine,
    selected:el.getAttribute('aria-pressed'),
  }));
  await tab('review');
  await click(current + ' + .reviewHit b');
  assert.match(await text(current),/Edge.*10:24:00/);
  assert.deepEqual(await appearance(), {outline:'none',label:'none',selected:'true'}, id);
  await page.keyboard.press('Tab');
  assert.deepEqual(await appearance(), {outline:'none',label:'underline',selected:'false'}, id);
  const hit = await focused.getAttribute('data-hit');
  await page.keyboard.press('Enter');
  assert.equal(await focused.getAttribute('data-hit'), hit);
  assert.deepEqual(await appearance(), {outline:'none',label:'underline',selected:'true'}, id);
  await click(current + ' + .reviewHit');
  assert.deepEqual(await appearance(), {outline:'none',label:'none',selected:'true'}, id);
  await tab('overview');
}

const open = () => page.goto(new URL('../design/today-v4.html?demo',import.meta.url).href);
try {
  await open();
  await settle();
  // 连续切向相反方向。核对每次起点来自旧指示线的屏幕坐标，且文案不跟着位移。
  const motion = await page.evaluate(async () => {
    const frame = () => new Promise(done => requestAnimationFrame(done));
    const mark = document.querySelector('#pages .pageMark');
    const center = el => { const r = el.getBoundingClientRect(); return r.x + r.width / 2; };
    const root = document.documentElement;
    const sequence = ['review','trends','apps','overview'];
    let max = 0, gap = 0, count = 0;
    for (let i = 0; i < 16; i++) {
      const name = sequence[i%4];
      const start = center(mark);
      document.querySelector('#pages [data-page=' + name + ']').click();
      const line = mark.getAnimations().find(a => a.id === 'timetrace');
      if ((!line && Math.abs(center(mark)-start) > .5) || (line && line.effect.getTiming().duration !== 310)) throw Error('切页指示线未接续 ' + name+' '+start+' '+center(mark)+' '+mark.parentElement.dataset.page);
      gap = Math.max(gap, Math.abs(center(mark) - start));
      await workspace.ready;
      if (root.dataset.page !== name || mark.parentElement.dataset.page !== name) throw Error(name);
      const panel = document.querySelector('#screen:not([hidden]),#explore:not([hidden])');
      for (const a of panel.getAnimations({subtree:true}).filter(a => a.id === 'timetrace')) {
        if (a.effect.target.closest('input,.big,#reviewBar')) throw Error('操作区或读数发生位移');
        max = Math.max(max, a.effect.getComputedTiming().endTime);
        count++;
      }
      await frame();
      await frame();
    }
    await dayMotion.settle(root);
    return { max, gap, count, error: Math.abs(center(mark) - center(mark.parentElement)) };
  });
  assert.ok(motion.gap <= 1 && motion.error <= 1 && motion.max <= 500 && motion.count, JSON.stringify(motion));
  console.log('16 次快速切页',motion);
  await page.evaluate(() => document.querySelector('#pages [data-page=trends]').click());
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.waitForSelector('html[data-motion=reduce]');
  await settle();
  assert.equal(await page.evaluate(() => document.getAnimations().filter(a=>a.id==='timetrace').length), 0);
  await tab('overview');
  let min = Infinity;
  for (const v of 'dabc') {
    await theme(v);
    assert.equal(await page.getAttribute('html','data-palette'),'signature');
    assert.match(await text('#screen [data-total]'),/4小时36分/);
    assert.match(await text('#screen'),/1小时44分/);
    assert.match(await text('#screen'),/60分钟?/);
    for (const scheme of ['dark','light']) {
      await click('#settingsButton');
      await click('#settings [data-scheme=' + scheme + ']');
      await click('#closeSettings');
      const contrast = await page.evaluate(() => {
        const css = sel => getComputedStyle(document.querySelector(sel));
        const lum = s => s.match(/\d+/g).slice(0,3).reduce((sum,x,i) => {
          const c = Number(x) / 255;
          return sum + [.2126,.7152,.0722][i] * (c<=.04045? c/12.92:((c+.055)/1.055)**2.4);
        }, .05);
        const bg = lum(css('body').backgroundColor);
        const brand = css('#identity .word path').stroke;
        if (css('body > header').backgroundColor !== css('body').backgroundColor ||
          brand !== css('#identity .sign path').stroke) throw Error('顶栏与画布不一致');
        return [brand,css('#pages [aria-current]').color,css('#pages button:not([aria-current])').color,
          css('[data-total]').color].map(c => Math.max(bg/lum(c),lum(c)/bg));
      });
      await checkReviewFocus(v,scheme);
      min = Math.min(min,...contrast);
      assert.ok(Math.min(...contrast)>=4.5,v+'/'+scheme+' '+contrast);
    }
    await tab('trends');
    await click(day(17));
    await tab('apps');
    assert.equal(await page.inputValue('#date'),'2026-12-17');
    await tab('trends');
    assert.ok(await page.locator(day(17,'=true')).count());
    await tab('apps');
    await page.fill('#findProgram','PotPlayer');
    await click('.apProgram[data-key=potplayermini64]');
    const total = await text('.apValue');
    await click(day(15));
    assert.equal(await text('.apValue'),total);
    assert.match(await text('.apAbsent'),/没有|无记录/);
    assert.match(await text('[data-browse]'),/12月19日/);
    await click('[data-browse]');
    await settle();
    assert.equal(await page.inputValue('#date'),'2026-12-19');
    assert.match(await text('.reviewHit[aria-pressed=true]'),/PotPlayer.*20:00/);
    await page.fill('#reviewQuery','NoSuchApp7246');
    await page.waitForSelector('.reviewEmpty');
    assert.equal(await page.locator('.reviewHit,.reviewSelection,#reviewInfo button:enabled').count(),0);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'reviewQuery');
    assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(history.state)),/NoSuchApp7246/);
    await page.fill('#reviewQuery','');
    await tab('overview');
    await page.evaluate(async () => {
      document.querySelector('#start').value='14:15';
      document.querySelector('#end').value='14:45';
      document.querySelector('.periodPicker [data-part="4"]').click();
      await workspace.ready;
    });
    assert.match(await text('#screen [data-total]'),/^30分/);
    assert.match(await text('#screen'),/Edge/);
    await click('.periodPicker [data-part="0"]');
    await settle();
    console.log(v,'回看选中与键盘焦点、读数、日期、累计值、无记录日跳转、清空旧详情和自定义时段通过');
  }
  console.log('八组定稿配色，顶栏、品牌主体和主读数最低对比度', min.toFixed(3));
  // 月图不假设七天、固定的应用清单或连续记录。只在此离线页面替换合成样本。
  await page.evaluate(() => {
    const long = 'longapp'.repeat(40) + '.exe';
    periodData.example = date => {
      if (date.endsWith('-03')) return {date, events:[]};
      if (date.endsWith('-06')) return {date, events:[], failed:true};
      const events = Array.from({length:288}, (_, i) => [i*5, i*5+3, i%4 === 0 ? long : 'app'+i%37+'.exe']);
      return {date, events};
    };
    document.querySelector('#date').value = '2026-10-19';
    document.querySelector('#date').dispatchEvent(new Event('change'));
  });
  await settle();
  await tab('trends');
  await click('#period [data-period=month]');
  await settle();
  for (const v of 'dabc') {
    await theme(v);
    for (const name of ['trends','apps','review']) {
      await tab(name);
      const result = await page.evaluate(() => {
        const el = document.querySelector('#explore');
        const active = [...el.querySelectorAll('.reviewHit[aria-pressed=true],.apProgram[aria-pressed=true],.trLine[aria-pressed=true],.rcWave[aria-pressed=true]')];
        return { text:el.innerText.replace(/\s/g,''), month:document.querySelector('#period [aria-pressed=true]').dataset.period,
          extra: Math.max(0,document.documentElement.scrollWidth-innerWidth),
          decoration: active.filter(node => {
            const css=getComputedStyle(node);
            return css.backgroundImage !== 'none' || css.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
              css.boxShadow !== 'none' || parseFloat(css.borderLeftWidth) > 0;
          }).map(node => node.className) };
      });
      const id = v+'/'+name;
      assert.equal(result.month,'month',id);
      assert.ok(!result.text.includes('NaN') && !result.text.includes('undefined'),id);
      if (name === 'trends') assert.ok(result.text.includes('29天'),id+' '+result.text.slice(0,120));
      if (name === 'apps') assert.ok(result.text.includes('longapp'),id);
      assert.equal(result.extra,0,id);
      assert.deepEqual(result.decoration,[],id);
    }
  }
  console.log('31 天自然月、8352 条合成记录、长名称、空日、读取失败和选择状态通过');
  assert.deepEqual(issues,[]);
} finally { await browser.close(); }
