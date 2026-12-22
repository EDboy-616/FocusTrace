// 只修改此随机 QA 实例内的主题测试值。通过 Windows 只读接口核对该窗口的实际 DWM 属性。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { previewLaunch } from './preview.mjs';
import { _electron as electron, chromium } from 'playwright';
import utils from 'playwright-core/lib/utilsBundle';
import { tmpdir } from 'node:os';

// 在圆弧两侧分别取样。原生区域检查无法发现矩形页面底色或抗锯齿丢失。
function checkCorners(png,scale) {
  const {width,height,data}=utils.PNG.sync.read(png);
  const alpha=(x,y)=>data[(x+y*width)*4+3];
  const radius=14*scale;
  for (const left of [true,false]) for (const top of [true,false]) {
    let smooth=false;
    for (let x=0;x<radius;x++) for(let y=0;y<radius;y++) {
      const a=alpha(left?x:width-1-x,top?y:height-1-y);
      const distance=Math.hypot(radius-x-.5,radius-y-.5)-radius;
      if (distance>1) assert.equal(a,0,`圆角外有底色 ${scale}× (${x},${y})`);
      if (distance< -1) assert.equal(a,255,`圆角内有缺口 ${scale}× (${x},${y})`);
      if (a>0 && a<255) smooth=true;
    }
    assert.ok(smooth,'圆弧缺少抗锯齿');
  }
}

const env={...process.env,TIMETRACE_QA:randomUUID().replaceAll('-',''),TIMETRACE_QA_DATA:'0',TIMETRACE_BENCH:'0'};
const a=await electron.launch({...previewLaunch(),env,cwd:tmpdir()});
try {
  const main=await a.firstWindow();
  await main.waitForSelector('#screen .big');
  const actual=await a.evaluate(({nativeTheme:t,app})=>({
    version:process.getSystemVersion(), contrast:t.inForcedColorsMode || t.shouldUseHighContrastColors,
    reduced:t.prefersReducedTransparency, gpu:app.isHardwareAccelerationEnabled(),
  }));
  console.log('当前环境',actual);
  const dwm=process.platform==='win32' && Number(actual.version.split('.')[2])>=22621;
  const supported=dwm && actual.gpu && !actual.contrast;
  const reduce=value=>a.evaluate(({nativeTheme:t},value)=>{
    Object.defineProperty(t,'prefersReducedTransparency',{configurable:true,value});
    t.emit('updated');
  },value);
  for (const reduced of supported ? [actual.reduced,!actual.reduced] : [actual.reduced]) {
    if (reduced!==actual.reduced) await reduce(reduced);
    const ready=a.waitForEvent('window',{timeout:5000});
    await a.evaluate(({app})=>app.timeTraceQA.toggle());
    const q=await ready;
    q.setDefaultTimeout(4000);
    await q.waitForSelector('#amount');
    await q.waitForFunction(()=>!document.hidden && innerWidth===336 && innerHeight===296);
    const acrylic=supported && reduced===false;
    const expected=actual.contrast?'contrast':acrylic?'acrylic':'solid';
    assert.deepEqual(await q.evaluate(()=>[document.documentElement.dataset.material,
      document.documentElement.dataset.frame]),[expected,acrylic?'native':'custom']);
    if (process.platform!=='win32') continue;
    const handle=await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()
      .find(w=>w.webContents.getURL().endsWith('quick.html')).getNativeWindowHandle().readBigUInt64LE().toString());
    assert.match(handle,/^[0-9]+$/);
    if (!acrylic) {
      const png=await a.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()
        .find(w=>w.webContents.getURL().endsWith('quick.html')).webContents.capturePage()).toPNG().toString('base64'));
      checkCorners(Buffer.from(png,'base64'),await q.evaluate(()=>devicePixelRatio));
      const region=execFileSync('pwsh',['-NoProfile','-Command',`
      $ErrorActionPreference = 'Stop'
      Add-Type -TypeDefinition 'using System;
      using System.Runtime.InteropServices;
      public class ShapeProbe {
        [StructLayout(LayoutKind.Sequential)] public struct Box {public int l,t,r,b;}
        [DllImport("user32.dll")] public static extern int GetWindowRgn(IntPtr h, IntPtr r);
        [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Box b);
        [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
        [DllImport("gdi32.dll")] public static extern IntPtr CreateRectRgn(int x,int y,int r,int b);
        [DllImport("gdi32.dll")] public static extern bool PtInRegion(IntPtr r,int x,int y);
        [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr r);
        public static string Check(IntPtr h){
          SetThreadDpiAwarenessContext((IntPtr)(-4));
          var r=CreateRectRgn(0,0,0,0);
          try{
            Box b;
            if(!GetWindowRect(h,out b) || GetWindowRgn(h,r)!=3) throw new Exception("Missing rounded region");
            int w=b.r-b.l, ht=b.b-b.t;
            foreach(int x in new[]{0,w-1}) foreach(int y in new[]{0,ht-1})
              if(PtInRegion(r,x,y) || !PtInRegion(r,x,ht/2) || !PtInRegion(r,w/2,y))
                throw new Exception("Square corner or missing edge: "+x+","+y+" of "+w+"x"+ht);
            return w+"x"+ht;
          }finally{DeleteObject(r);}
        }
      }'
      [ShapeProbe]::Check([IntPtr]${handle})
    `],{windowsHide:true,encoding:'utf8'}).trim();
      console.log('窗口四角和边缘通过',region);
    }
    if (dwm) {
      const attribute=id=>Number(execFileSync('pwsh',['-NoProfile','-Command',`
        $ErrorActionPreference = 'Stop'
        Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices;
        public class Probe { [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out int value, int size); }'
        $value = 0
        if ([Probe]::DwmGetWindowAttribute([IntPtr]${handle},${id},[ref]$value,4) -ne 0) { throw '无法读取窗口属性' }
        $value
      `],{windowsHide:true,encoding:'utf8'}).trim());
      // 只设置窗口区域时，Windows 仍可能在圆角后面合成矩形 Mica 底板。
      assert.equal(attribute(38),acrylic?3:1);
      if (acrylic) {
        assert.equal(attribute(33),2,'亚克力必须由 DWM 原生圆角裁剪');
        await reduce(true);
        await q.waitForFunction(()=>document.documentElement.dataset.material==='solid');
        assert.equal(attribute(38),1);
      }
    }
    console.log(expected,'窗口材质与轮廓通过');
    await Promise.all([q.waitForEvent('close'),q.keyboard.press('Escape')]);
  }
} finally { await a.close(); }

// 只测本地界面本身的透明度和颜色，使用极端的纯黑/纯白衬底，不截图用户桌面。
const browser=await chromium.launch({executablePath:process.env.PREVIEW_BROWSER});
try {
  async function preview(deviceScaleFactor) {
    const p=await browser.newPage({viewport:{width:336,height:296},deviceScaleFactor});
    await p.addInitScript(()=>{
      window.quickView={listen(){return ()=>{};},getSummary:()=>new Promise(()=>{})};
    });
    await p.goto(new URL('../../design/quick.html',import.meta.url).href);
    return p;
  }
  for (const scale of [1,1.25,1.5,1.75,2]) {
    const p=await preview(scale);
    for (const theme of ['light','dark','contrast']) {
      await p.emulateMedia({forcedColors:theme==='contrast'?'active':'none'});
      await p.evaluate(theme=>Object.assign(document.documentElement.dataset,
        {theme,material:theme==='contrast'?'contrast':'solid'}),theme);
      assert.equal(await p.evaluate(()=>devicePixelRatio),scale);
      checkCorners(await p.screenshot({omitBackground:true}),scale);
    }
    await p.close();
  }
  console.log('五档缩放、浅色、深色与强制颜色的圆角透明度通过');
  const p=await preview(1);
  const session=await p.context().newCDPSession(p);
  await session.send('Emulation.setEmulatedMedia',{features:[
    {name:'prefers-reduced-transparency',value:'no-preference'},
  ]});
  assert.ok(await p.evaluate(()=>matchMedia('(prefers-reduced-transparency:no-preference)').matches));
  await p.addStyleTag({content:'body > * {visibility:hidden}'});
  const worst={};
  for (const material of ['solid','acrylic']) for(const theme of ['light','dark']) {
    const key=material+' '+theme;
    worst[key]={primary:100,secondary:100,accent:100};
    for (const view of 'abcd') for (const skin of ['auto','jade','blue','amber','violet']) {
      await p.evaluate(state=>Object.assign(document.documentElement.dataset,state),{theme,view,skin,material});
      const pixels=await p.screenshot({omitBackground:true});
      const values=await p.evaluate(async src=>{
        const img=new Image();
        img.src='data:image/png;base64,'+src;
        await img.decode();
        const canvas=document.createElement('canvas');
        canvas.width=img.width; canvas.height=img.height;
        const c=canvas.getContext('2d',{willReadFrequently:true});
        function lum(r,g,b) {
          const f=v=>v<=10.31475 ? v/3294.6 : ((v/255+.055)/1.055)**2.4;
          return f(r)*.2126+f(g)*.7152+f(b)*.0722;
        }
        const result={};
        const textColors={primary:'#amount',secondary:'#change',accent:'#change b'};
        document.querySelector('#change').innerHTML='<b>0</b>';
        for(const [key,selector] of Object.entries(textColors)) {
          c.fillStyle=getComputedStyle(document.querySelector(selector)).color;
          c.fillRect(0,0,1,1);
          result[key]=lum(...c.getImageData(0,0,1,1).data);
        }
        c.clearRect(0,0,img.width,img.height); c.drawImage(img,0,0);
        const alpha=c.getImageData(160,150,1,1).data[3];
        const low={primary:100,secondary:100,accent:100};
        for(const color of ['white','black']) {
          c.fillStyle=color;
          c.fillRect(0,0,img.width,img.height);
          c.drawImage(img,0,0);
          const data=c.getImageData(12,10,img.width-24,img.height-20).data;
          for(let i=0;i<data.length;i+=4*23) {
            const base=lum(data[i],data[i+1],data[i+2]);
            for(const key in result) {
              const ratio=(result[key]+.05)/(base+.05);
              low[key]=Math.min(low[key],Math.max(ratio,1/ratio));
            }
          }
        }
        return {alpha,low};
      },pixels.toString('base64'));
      assert.ok(material==='solid'?values.alpha===255:values.alpha<255 && values.alpha>=175,
        key+' alpha '+values.alpha);
      for (const k in values.low) worst[key][k]=Math.min(worst[key][k],values.low[k]);
    }
  }
  console.table(worst);
  for(const row of Object.values(worst)) assert.ok(Math.min(...Object.values(row))>=4.5);
} finally { await browser.close(); }
