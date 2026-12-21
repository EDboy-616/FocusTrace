// 在两个全新 QA 目录中直接检查打包的 Electron 界面。Rust 托盘唤醒另行测量。
// 只截取渲染页并在内存比较，不截系统桌面。材质的 DWM 属性另见 check-material.mjs。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright';
import utils from 'playwright-core/lib/utilsBundle';

const reference = new Map();
const results = [];
function compare(name, previous, next, titleHeight = 0, { logo = false } = {}) {
  const a = utils.PNG.sync.read(previous), b = utils.PNG.sync.read(next);
  assert.deepEqual([a.width,a.height], [b.width,b.height], name);
  let changed = 0, strong = 0, total = 0;
  // v0.5.2 changes the title strip (C2 + D3 lockup) and the quick-view C2 mark.
  // Compare all main content below the strip; quick view pixels are reported.
  const offset = titleHeight * a.width * 4;
  // 速览左上角 36 × 34 DIP 是新增的 C2 标识，不计入画面差异；其余像素照常比较。
  const logoBox = logo ? { x: 0, y: 0, w: Math.round(36 * a.width / 336), h: Math.round(34 * a.height / 296) } : null;
  for (let i = offset; i < a.data.length; i += 4) {
    const p = i / 4, x = p % a.width, y = Math.floor(p / a.width);
    if (logoBox && x < logoBox.w && y < logoBox.h) continue;
    total++;
    let delta = 0;
    for (let c = i; c < i + 4; c++) delta = Math.max(delta, Math.abs(a.data[c] - b.data[c]));
    if (delta) changed++;
    if (delta > 8) strong++;
  }
  // 允许字体和 SVG 边缘少量抗锯齿误差，同时报告所有逐像素差异。
  assert.ok(strong / total <= 0.0005, name + ' 差异较大像素数 ' + strong);
  return changed;
}

async function changeTheme(page, view, theme) {
  return page.evaluate(async ([v,t]) => {
    await dayMotion.settle(document.documentElement);
    document.querySelector('input[name=theme][value=' + t + ']').click();
    await workspace.changeTheme(v);
    const active = document.querySelector('#screen').getAnimations({subtree:true})
      .filter(a => a.id === 'timetrace' && a.playState === 'running');
    const effects = active.map(({effect}) => [effect.getTiming(),effect.getKeyframes()]);
    await Promise.all(active.map(a => a.finished));
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const root = document.documentElement;
    return {view:root.dataset.view, theme:root.dataset.theme, motion:root.dataset.motion, effects};
  }, [view,theme]);
}

// 在不同 DPI 的屏幕间移动后，等待合成面与页面像素尺寸一致。避免整页截图改变窗口大小。
async function capture(page,scale) {
  const session=await page.context().newCDPSession(page);
  try {
    let [w,h]=[0,0];
    for (let i=0;i<6;i++) {
      await page.waitForTimeout(85);
      const [width,height,dpi]=await page.evaluate(()=>[innerWidth,innerHeight,devicePixelRatio]);
      if (dpi!==scale || width!==w || height!==h) {
        [w,h]=[width,height];
        continue;
      }
      const {data}=await session.send('Page.captureScreenshot', {format:'png', captureBeyondViewport:false});
      const image=Buffer.from(data,'base64');
      const [x,y]=[image.readUInt32BE(16),image.readUInt32BE(20)];
      if (Math.abs(x-width*dpi)<=2 && Math.abs(y-height*dpi)<=2) return image;
      console.log('等待合成尺寸稳定',x,y,width,height,dpi);
    }
    throw Error('截图尺寸不匹配 '+[w,h,scale]);
  } finally { await session.detach().catch(e=>{if (!page.isClosed()) throw e;}); }
}

async function openCard(app, display, view, theme, attempt=1) {
  const fresh = app.waitForEvent('window',{timeout:5000});
  const {x,y,width,height} = display.area;
  await app.evaluate(({app},icon) => app.timeTraceQA.toggle(0,icon),
    {x:x + Math.round(width * .75), y:y + height, width:18, height:18});
  const q = await fresh;
  try {
    return await readCard(q,display,view,theme);
  } catch (error) {
    if (!q.isClosed() || attempt>=3) throw error;
    console.log('速览失焦，重试',display.scale,view,theme,attempt);
    return openCard(app,display,view,theme,attempt+1);
  }
}

async function readCard(q,display,view,theme) {
  q.setDefaultTimeout(5000);
  await q.waitForFunction(([v,t,scale]) => {
    const root = document.documentElement;
    return !document.hidden && devicePixelRatio === scale && root.dataset.view === v &&
      root.dataset.theme === t && document.querySelectorAll('#apps button').length === 3;
  }, [view,theme,display.scale]);
  // 真实系统光标可能正停在速览卡片上（例如右下角托盘附近），Windows 会在窗口出现后重新触发悬停，
  // 给 #total 或应用行加上 7% 底色，干扰与旧版的逐像素对照。截图前让页面不响应指针并合成移动一次，清掉悬停状态。
  await q.evaluate(() => { document.documentElement.style.pointerEvents = 'none'; });
  await q.mouse.move(4,4);
  await q.waitForFunction(() => !document.querySelector('#total:hover, #open:hover, #close:hover, #apps button:hover'), null, { timeout: 2000 });
  await q.keyboard.press('PageDown');
  const info = await q.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const root = document.documentElement;
    const nested = Array.from(document.querySelectorAll('*')).some(n =>
      /scroll|auto/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight);
    return {
      scroll: !!(nested || scrollX || scrollY || root.scrollWidth > innerWidth || root.scrollHeight > innerHeight),
      animations: document.getAnimations().length, material: root.dataset.material,
      total: (await quickView.getSummary()).data.summary.total,
    };
  });
  assert.equal(info.scroll, false);
  assert.equal(info.animations, 0);
  assert.equal(info.total, 16560000);
  const image = await capture(q,display.scale);
  const closed = q.waitForEvent('close');
  await q.keyboard.press('Escape');
  await closed;
  return {material:info.material, image};
}

// Test live palette changes with animations enabled, before the old 220 ms
// interpolation could finish. Compare the actual foreground and chart tokens.
async function checkColors(app,page) {
  const fresh = app.waitForEvent('window',{timeout:5000});
  await app.evaluate(({app})=>app.timeTraceQA.toggle());
  const q=await fresh;
  await q.waitForSelector('#amount');
  const palette = () => {
    const root = document.documentElement;
    const css = getComputedStyle(root);
    return [root.dataset.view,root.dataset.theme,root.dataset.skin,
      getComputedStyle(document.querySelector('#identity .sign, #logo')).color,
      ...['--ink','--canvas','--accent','--c0','--c1','--c2','--c3'].map(key=>css.getPropertyValue(key))];
  };
  const system = theme => app.evaluate(({nativeTheme},value)=>{nativeTheme.themeSource=value;},theme);
  const compare = async (view,theme,skin) => {
    await q.waitForFunction(([v,t,s])=>{
      const a=document.documentElement.dataset;
      return a.view===v && a.theme===t && a.skin===s;
    },[view,theme,skin],{timeout:3000});
    assert.deepEqual(await q.evaluate(palette),await page.evaluate(palette));
  };
  for (const view of 'abcd') {
    await page.evaluate(v=>workspace.changeTheme(v),view);
    for (const theme of ['light','dark']) for (const skin of ['jade','blue','amber','violet']) {
      const result=await page.evaluate(([t,s])=>{
        document.querySelector('input[name=theme][value='+t+']').click();
        document.querySelector('input[name=skin][value='+s+']').click();
        const bg=getComputedStyle(document.body).backgroundColor;
        const canvas=getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim();
        const rgb=canvas.slice(1).match(/../g).map(hex=>parseInt(hex,16)).join(', ');
        const logo=getComputedStyle(document.querySelector('#identity .sign')).color;
        const trace=getComputedStyle(document.querySelector('#identity .word path:last-child')).stroke;
        return [bg==='rgb('+rgb+')',logo===trace,document.getAnimations().filter(a=>a.transitionProperty?.includes('color')).length];
      },[theme,skin]);
      assert.deepEqual(result,[true,true,0],view+'/'+theme+'/'+skin);
      await compare(view,theme,skin);
    }
  }
  await system('dark');
  await page.evaluate(()=>document.querySelector('input[name=theme][value=system]').click());
  await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-recolor'));
  await system('light');
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='light');
  await compare('d','light','violet');
  await page.evaluate(()=>document.querySelector('input[name=theme][value=light]').click());
  await system('dark');
  await page.waitForTimeout(250);
  assert.equal((await page.evaluate(palette))[1],'light');
  assert.equal((await q.evaluate(palette))[1],'light');
  const closed=q.waitForEvent('close');
  await q.keyboard.press('Escape');
  await closed;
  console.log('四主题 × 两种明暗 × 四种强调色即时应用，跟随系统和固定浅色均与速览一致');
}

// Exercise only the QA window. No global mouse input or desktop capture.
async function checkMove(app,page) {
  const edge = phase => app.evaluate(({BrowserWindow},phase) => {
    const w = BrowserWindow.getAllWindows()[0];
    w.webContents.send('window.navigate',{page:phase});
    return [0x0231,0x0232].every(msg=>w.isWindowMessageHooked(msg));
  },phase);
  await page.evaluate(()=>dayMotion.settle(document.documentElement));
  assert.ok(await edge('moving'));
  await page.waitForFunction(()=>windowMoving);
  const original = await page.locator('.sunTile').first().elementHandle();
  await page.evaluate(()=>{for(let i=0;i<30;i++) render('silent');});
  await page.waitForTimeout(500);
  await app.evaluate(({BrowserWindow})=>{
    const w = BrowserWindow.getAllWindows()[0], [x,y] = w.getPosition();
    w.setPosition(x+18,y+12);
    w.setPosition(x,y);
  });
  assert.ok(await original.evaluate(el=>el.isConnected && redrawAfterMove));
  await edge('settled');
  await page.waitForFunction(el=>!el.isConnected && !windowMoving && !redrawAfterMove,original);
  await original.dispose();
  console.log('移动窗口期间合并多次静默重绘，结束后恢复绘制');
}

async function check(version, baseline) {
  const folder=!baseline && process.env.TIMETRACE_STAGE==='1'?'../dist/candidate/v':'../dist/v';
  const executablePath = fileURLToPath(new URL(folder + version + '/win-unpacked/TimeTrace.exe',import.meta.url));
  const env = {...process.env, TIMETRACE_QA:randomUUID().replaceAll('-',''), TIMETRACE_QA_DATA:'0',
    TIMETRACE_BENCH:'0', TIMETRACE_IDLE_BENCH:'0'};
  // Run the actual v0.5.1 UI path with a test parent. Native end-to-end tests
  // separately drive the real Windows callbacks without a debugger attached.
  let server;
  if(!baseline) {
    env.TIMETRACE_RESIDENT_PIPE='\\\\.\\pipe\\TimeTrace-041-'+process.pid+'-'+Date.now();
    env.TIMETRACE_INITIAL='1 '+Date.now()+' main';
    server=createServer(socket=>{socket.resume();socket.on('error',()=>{});});
    server.listen(env.TIMETRACE_RESIDENT_PIPE);
    await once(server,'listening');
    server.unref();
  }
  const app = await _electron.launch({executablePath,env,cwd:tmpdir(),timeout:15000});
  const errors = [];
  app.context().on('weberror', e => errors.push(e.error().message));
  try {
    const page = await app.firstWindow({timeout:8000});
    page.setDefaultTimeout(5000);
    await page.waitForSelector('#screen .big');
    assert.equal(await page.evaluate(() => sampleOnly && sample && timeTrace.mode), 'sample');
    assert.equal(await page.evaluate(()=>!!timeTrace.desktop.prototype),!baseline);
    // 日轮每次启动会重新抽纹样。只在本次示例页面固定随机序列，不关闭动效。
    await page.addInitScript(() => {
      let state = 1234;
      Math.random = () => ((state = (Math.imul(state,1664525) + 1013904223) >>> 0) / 4294967296);
    });
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.reload();
    await page.waitForSelector('#screen .big');
    const {gpu,material,displays} = await app.evaluate(({app,screen,nativeTheme:t}) => {
      const gpu = app.isHardwareAccelerationEnabled();
      const acrylic = gpu && Number(process.getSystemVersion().split('.')[2]) >= 22621 &&
        t.prefersReducedTransparency === false;
      return {
        gpu, material:t.inForcedColorsMode || t.shouldUseHighContrastColors ? 'contrast' : acrylic ? 'acrylic' : 'solid',
        displays:screen.getAllDisplays().map(d=>({id:d.id,area:d.workArea,scale:d.scaleFactor})),
      };
    });
    assert.ok(gpu, '硬件加速未启用');
    for (const display of displays) {
      await app.evaluate(({BrowserWindow},r) => BrowserWindow.getAllWindows()[0].setBounds({
        x:r.x+30, y:r.y+30, width:Math.min(1120,r.width-60), height:Math.min(720,r.height-60),
      }), display.area);
      await page.waitForFunction(scale => devicePixelRatio === scale, display.scale);
      // Windows updates the device scale after the move and may readjust the bounds.
      // 分数缩放下跨屏后的延迟校正可能把窗口再减 1 DIP。等它稳定后反复设置，
      // 直到逻辑尺寸在 400 ms 后仍准确为 1040 × 660，两版才在相同尺寸下截图。
      await page.waitForTimeout(400);
      for (let i=0;i<6;i++) {
        await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1040,660));
        await page.waitForTimeout(450);
        if (await page.evaluate(scale=>devicePixelRatio===scale && innerWidth===1040 && innerHeight===660,display.scale)) break;
      }
      await page.waitForFunction(scale=>devicePixelRatio===scale && innerWidth===1040 && innerHeight===660,display.scale);
      for (const theme of ['light','dark']) for (const view of 'abcd') {
        const key = [display.id,display.scale,theme,view].join('/');
        console.log(version,key);
        await page.mouse.move(4,4);
        const main = await changeTheme(page,view,theme);
        assert.deepEqual([main.view,main.theme,main.motion],[view,theme,'normal'],key);
        assert.ok(main.effects.length, key + ' 缺少主窗口切换动效');
        const image = await capture(page,display.scale);
        const card = await openCard(app,display,view,theme);
        assert.equal(card.material,material,key);
        if (baseline) reference.set(key,{main,image,card});
        else {
          const prior = reference.get(key);
          assert.ok(prior,key);
          assert.deepEqual(main.effects,prior.main.effects,key + ' 动效关键帧或时序变化');
          assert.equal(card.material,prior.card.material,key);
          results.push({
            key, effects:main.effects.length, material, mainPixels:compare(key,prior.image,image,Math.ceil(56*display.scale)),
            // 速览的 C2 标识是新增品牌图形；其余区域（数字、图表、配色）仍按原容差逐像素比较。
            // 150% 屏上 v0.4.0 的速览会被系统放大到 340×302 DIP，v0.5 起校正为精确的 336×296 DIP，
            // 尺寸不同无法逐像素对照，改为核对新卡片确为 336×296 DIP。
            quickPixels:(() => {
              const a = utils.PNG.sync.read(prior.card.image), b = utils.PNG.sync.read(card.image);
              if (a.width !== b.width || a.height !== b.height) {
                assert.deepEqual([b.width, b.height], [Math.round(336 * display.scale), Math.round(296 * display.scale)], key + ' 速览尺寸');
                return '336×296 DIP';
              }
              return compare(key, prior.card.image, card.image, 0, { logo: true });
            })(),
          });
        }
      }
      console.log(version,display.scale,'倍屏，四主题、明暗与速览通过');
    }
    if (!baseline) {
      await checkMove(app,page);
      await checkColors(app,page);
      await page.click('#settingsButton');
      await page.click('#backgroundTab');
      await page.waitForSelector('#retainTray:enabled');
      for (const selector of ['#memorySaver','#trayMemoryTrigger','#desktopStartup']) {
        assert.equal(await page.locator(selector).count(),1,selector);
        assert.equal(await page.locator(selector).isVisible(),false,selector+' 不应在原型中显示');
      }
      assert.ok(await page.locator('#retainTray').isVisible());
      console.log('保留关窗选项，未展示画质、快速重开或登录开关');
    }
    assert.deepEqual(errors,[]);
  } finally {
    await app.close();
    server?.close();
  }
}
await check('0.4.0',true);
await check('0.8.5',false);
assert.ok(results.length && results.length === reference.size);
console.table(results);
console.log(results.length * 2, '个画面对照通过。Pixels 列为各画面逐像素差异数。');
