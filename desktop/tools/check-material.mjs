// 只修改此随机 QA 实例内的主题测试值。通过 Windows 只读接口核对该窗口的实际 DWM 属性。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { previewUi } from './preview.mjs';
import { _electron as electron, chromium } from 'playwright';
import { tmpdir } from 'node:os';

const executablePath=previewUi;
const env={...process.env,TIMETRACE_QA:randomUUID().replaceAll('-',''),TIMETRACE_BENCH:'0'};
const a=await electron.launch({executablePath,env,cwd:tmpdir()});
try {
  const main=await a.firstWindow();
  await main.waitForSelector('#screen .big');
  const actual=await a.evaluate(({nativeTheme:t,app})=>({
    version:process.getSystemVersion(), contrast:t.inForcedColorsMode || t.shouldUseHighContrastColors,
    reduced:t.prefersReducedTransparency, gpu:app.isHardwareAccelerationEnabled(),
  }));
  const ready=a.waitForEvent('window',{timeout:5000});
  await a.evaluate(({app})=>app.timeTraceQA.toggle());
  const q=await ready;
  q.setDefaultTimeout(4000);
  await q.waitForSelector('#amount');
  const material=()=>q.evaluate(()=>document.documentElement.dataset.material);
  console.log('当前环境',actual,await material());
  const supported=Number(actual.version.split('.')[2])>=22621 && actual.gpu && !actual.contrast;
  assert.equal(await material(),actual.contrast?'contrast':supported && !actual.reduced?'acrylic':'solid');
  await q.waitForFunction(()=>!document.hidden);
  if (process.platform==='win32') {
    const handle=await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()
      .find(w=>w.webContents.getURL().endsWith('quick.html')).getNativeWindowHandle().readBigUInt64LE().toString());
    assert.match(handle,/^[0-9]+$/);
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
    if (supported) {
      const backdrop=()=>Number(execFileSync('pwsh',['-NoProfile','-Command',`
        $ErrorActionPreference = 'Stop'
        Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices;
        public class Probe { [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out int value, int size); }'
        $value = 0
        if ([Probe]::DwmGetWindowAttribute([IntPtr]${handle},38,[ref]$value,4) -ne 0) { throw '无法读取窗口材质' }
        $value
      `],{windowsHide:true,encoding:'utf8'}).trim());
      for(const reduced of [false,true]) {
        await a.evaluate(({nativeTheme:t},value)=>{
          Object.defineProperty(t,'prefersReducedTransparency',{configurable:true,value});
          t.emit('updated');
        },reduced);
        await q.waitForFunction(expected=>document.documentElement.dataset.material===expected,reduced?'solid':'acrylic');
        const value=backdrop();
        console.log('应用内模拟',await material(),'DWM',value);
        assert.equal(value,reduced?1:3);
      }
    }
  }
} finally { await a.close(); }

// 只测本地界面本身的透明度和颜色，使用极端的纯黑/纯白衬底，不截图用户桌面。
const browser=await chromium.launch({executablePath:process.env.PREVIEW_BROWSER});
try {
  const p=await browser.newPage({viewport:{width:336,height:296}});
  await p.addInitScript(()=>{
    window.quickView={listen(){return ()=>{};},getSummary:()=>new Promise(()=>{})};
  });
  await p.goto(new URL('../../design/quick.html',import.meta.url).href);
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
