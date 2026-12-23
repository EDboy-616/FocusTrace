// Run 'node desktop/tools/hourink-film.mjs' from this checkout. Requires desktop
// Playwright, Chromium (or PREVIEW_BROWSER) and FFmpeg with libx264 (or FFMPEG).
// Regenerates both films and posters in desktop/dist/launch-hourink/films only.
// --reuse keeps plates, including the application's randomized sun prints.
// --film and --vertical render a single cut. --proof creates contact sheets.
// --verify decodes both tracks and tests HTML5 playback and seeking in Chromium.
import { chromium } from 'playwright';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { letters, cat } from './signature.mjs';
import { score } from './hourink-score.mjs';
import { capture, plates, out, viewport } from './hourink-film-views.mjs';

const flag = name => process.argv.includes('--' + name);
const fps = 60, seconds = 40;
const binary = process.env.FFMPEG || 'ffmpeg';
const cuts = [
  { key:'film', w:1920, h:1080, poster:'cover.png' },
  { key:'vertical', w:1080, h:1920, poster:'vertical-cover.png' },
].filter(c => flag(c.key) || !flag('vertical') && !flag('film'));

// The musical score resolves every two seconds. The four 8-second chapters
// start on a beat. In each, one real click leads to the next demo state.
function paint({ sources, layout, artwork, viewport, seconds }) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { alpha:false, willReadFrequently:true });
  const img = {};
  const loaded = Promise.all(Object.entries(sources).map(async ([key,src]) => {
    const im = new Image(); im.src = src; await im.decode(); img[key] = im;
  }));
  const tau = 2*Math.PI;
  const clamp=x=>Math.max(0,Math.min(x,1)),ease=x=>1-(1-clamp(x))**4;
  const smooth = n => .5 - .5*Math.cos(Math.PI*clamp(n));
  const label=(s,x,y,size,weight,color,align='left')=>{
    ctx.font=weight+' '+size+'px "Segoe UI","Microsoft YaHei UI",sans-serif';
    ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(s,x,y);
  };
  const box=(x,y,w,h,r,c)=>{
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=c;ctx.fill();
  };
  function art(key,x,y,w,r=0){
    const im=img[key],h=w*im.height/im.width;
    ctx.save();
    if(r){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.clip()}
    ctx.drawImage(im,x,y,w,h);ctx.restore();
  }
  function clock(x,y,r,t,color,alpha){
    ctx.save();ctx.translate(x,y);
    for(let i=0;i<60;i++){
      ctx.rotate(Math.PI/30);
      ctx.globalAlpha=alpha*(i%5?.36:1)*(.75+.25*Math.sin(t*2-i*.12));
      box(-2,-r,i%5?2.5:5,i%5?r*.031:r*.061,2,color);
    }
    ctx.rotate(t*.37+.64);ctx.globalAlpha=alpha;
    box(-10,-r-8,20,20,10,color);ctx.restore();
  }
  const tracks=artwork.letters.map((d,i)=>{
    const line=document.createElementNS('http://www.w3.org/2000/svg','path');
    line.setAttribute('d',d);
    const [start,duration]=[[130,255],[355,365],[688,190],[838,337],[1140,190]][i];
    return {start,duration,path:new Path2D(d),length:line.getTotalLength()+12};
  });
  const [body,eyes,moon]=artwork.cat.map(d=>new Path2D(d));
  function signature(x,y,w,t,end){
    ctx.save();ctx.translate(x,y);ctx.scale(w/648,w/648);
    ctx.strokeStyle=end?'#FFFFFF':'#000000';
    ctx.lineCap=ctx.lineJoin='round';
    ctx.save();ctx.translate(0,18);ctx.scale(1.32,1.32);
    ctx.globalAlpha=ease(t/.41);ctx.lineWidth=5.2;ctx.stroke(body);
    ctx.globalAlpha=ease((t-.22)/.18);ctx.lineWidth=3.5;ctx.stroke(eyes);
    ctx.globalAlpha=ease((t-.32)/.44);ctx.translate(0,(1-ctx.globalAlpha)*8);
    ctx.fillStyle='#E3A02C';ctx.fill(moon,'evenodd');ctx.restore();
    ctx.translate(155+240,20+70);ctx.rotate(-Math.PI/36);ctx.translate(-240,-70);
    ctx.lineWidth=6.1;
    for(const {path,length,start,duration} of tracks){
      const progress=clamp((t*1000-start)/duration);
      if(!progress)continue;
      ctx.setLineDash([length,length]);
      ctx.lineDashOffset=length*(1-progress);
      ctx.stroke(path);
    }
    ctx.restore();
  }
  const chapters = [
    { id:'d', name:'日轮', title:'时间花在哪？', value:'4 小时 36 分',
      hint:['今天用过的应用，','用一幅图就能看清。'],
      bg:'#FFF4EA', ink:'#241F20', muted:'#715F58', accent:'#BC4524', edge:'#FFFFFF' },
    { id:'a', name:'潮汐', title:'高峰在几点？', value:'14:00 – 15:00',
      hint:['沿着波峰和低谷，','对照一周的节奏。'],
      bg:'#092629', ink:'#F3FFFB', muted:'#B2D3CE', accent:'#76EDD2', edge:'#326467', dark:true },
    { id:'c', name:'星轨', title:'换个应用看看', value:'WPS 文字',
      hint:['点选应用，','沿着圆环读出每天的用时。'],
      bg:'#11152E', ink:'#F9FAFF', muted:'#C7CEE6', accent:'#B5ADFF', edge:'#424A72', dark:true },
    { id:'b', name:'手札', title:'接着做什么？', value:'10:24',
      hint:['从文档切到浏览器，','前后两条记录连起来看。'],
      bg:'#F7F0E3', ink:'#2A231E', muted:'#73604F', accent:'#99472B', edge:'#FDF9F2' },
  ];
  const tabs = ['总览','趋势','应用','回看'];
  const paperOf = { d:'#FAF9F6', a:'#0B1B1E', c:'#0A1222', b:'#FAF6ED' };

  function backdrop(w,h,palette,x,y,r,t) {
    const {bg,accent,dark} = palette;
    box(0,0,w,h,0,bg);
    const g = ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,accent + (dark?'29':'2D'));
    g.addColorStop(1,accent + '00');
    box(0,0,w,h,0,g);
    clock(x,y,r,t*.54,accent,dark?.23:.2);
  }
  function pageRail(x,y,w,height,selected,chapter) {
    const {accent,muted} = chapter;
    for(let i=0;i<tabs.length;i++) {
      const color = i===selected ? accent : muted;
      const cx=x+w/4*i;
      label(tabs[i],cx,y,height,i===selected?700:400,color);
      if (i===selected) box(cx,y+height*.87,height*2,4,3,accent);
    }
  }
  // Portrait uses real isolated UI areas, cut at DOM component boundaries.
  // In particular no desktop frame is squashed to fit a phone.
  function portrait(id) {
    const l=layout[id], first=(rect,h) => [rect[0],rect[1],rect[2],h];
    switch(id) {
      case 'd0': return [first(l.sunSummary,157),l.sunFrame];
      case 'a0': return [[42,164,1196,494],[42,671,1196,125]];
      case 'c0': return [[405,143,470,485]];
      case 'b0': return [l.bookMast,l.bookBody];
      case 'a1': return [l.trGraphic,first(l.trReading,126)];
      case 'd1': case 'b1': case 'c1': return [l.trGraphic];
      case 'c2': return [first(l.apIndex,219),l.apSky];
      case 'a2': return [l.apCoast,[42,437,680,364]];
      case 'd2': return [l.apPalette];
      case 'b2': return [l.apArticle];
      case 'a3': case 'd3': return [[42,203,1196,l.reviewIndex[1]-221],l.reviewInfo];
      case 'c3': return [[42,203,529,436],l.reviewInfo];
      case 'b3': return [first(l.reviewIndex,172),l.reviewInfo];
    }
  }
  function pointer(x,y,t,accent) {
    if(t<-.81 || t>.58)return;
    const k=1-ease((t+.81)/.75), wave=ease(t/.55);
    const alpha=smooth((t+.81)/.24)*(1-smooth((t-.14)/.44));
    ctx.save();
    ctx.translate(x-82*k,y+33*k);
    ctx.globalAlpha=alpha;
    if(t>=0) {
      ctx.beginPath();ctx.arc(0,0,16+wave*47,0,tau);
      ctx.strokeStyle=accent;ctx.lineWidth=3;ctx.stroke();
    }
    const r=13-5*Math.exp(-900*t*t);
    ctx.shadowColor='#0211235F';ctx.shadowBlur=12;
    box(-r,-r,2*r,2*r,r,'#FFFFFF');
    ctx.shadowColor='transparent';
    box(3-r,3-r,2*r-6,2*r-6,r-3,accent);
    ctx.restore();
  }
  function plate(id,rect,x,y,w,chapter,click,tall) {
    const [sx,sy,sw,sh]=rect, h=w*sh/sw, scale=w/sw, r=tall?36:25;
    const p=tall?12:3;
    ctx.save();ctx.translate(x,y);
    ctx.shadowColor=chapter.dark?'#00000050':'#321E121C';
    ctx.shadowBlur=38;ctx.shadowOffsetY=17;
    box(-p,-p,w+2*p,h+2*p,r+p,chapter.edge);
    ctx.shadowColor='transparent';
    if(tall)box(1-p,1-p,w+2*p-2,h+2*p-2,r+p-1,paperOf[id[0]]);
    ctx.save();
    ctx.beginPath();ctx.roundRect(0,0,w,h,r);ctx.clip();
    const draw = key => {
      const im=img[key], dpr=im.width/viewport.width;
      ctx.drawImage(im,sx*dpr,sy*dpr,sw*dpr,sh*dpr,0,0,w,h);
    };
    if (click<.24) draw(id);
    if (click>0) {
      ctx.globalAlpha=smooth(click/.24);
      draw(id+'x');
    }
    ctx.restore();
    const target=layout[id].target;
    if(target) {
      const tx=(target[0]-sx)*scale,ty=(target[1]-sy)*scale;
      if(tx>=0 && tx<=w && ty>=0 && ty<=h)pointer(tx,ty,click,chapter.accent);
    }
    ctx.restore();
  }
  function phone(id,chapter,click,entry,zoom) {
    const rects=portrait(id);
    const dims=rects.map(([,,w,h])=>Math.min(906,(id==='c2' && w<350 ? 1.22 : 1.99)*w));
    const heights=rects.map(([,,w,h],i)=>dims[i]*h/w);
    const height=heights.reduce((a,b)=>a+b)+54*(rects.length-1);
    const scale=Math.min(1,952/height)*zoom;
    ctx.save();ctx.translate(540,1098+(1-entry)*95);ctx.scale(scale,scale);
    let top=-height/2;
    rects.forEach((rect,i)=>{
      plate(id,rect,-dims[i]/2,top,dims[i],chapter,click,true);
      top+=heights[i]+54;
    });
    ctx.restore();
  }
  function chapterFrame(w,h,t,scene,chapter,poster) {
    const tall=h>w, n=chapters.indexOf(chapter);
    const {name,title,value,accent,ink,muted,dark,hint}=chapter;
    let page=0,u=scene;
    // Main demonstration lasts 3.5 s. Other pages keep the same page rail
    // and narrating text so only the preview changes on the quicker beats.
    while (page<3 && u>=(page===n?3.5:1.5))u-=page++===n?3.5:1.5;
    const id=chapter.id+page, primary=page===n;
    const click=primary&&!poster ? u-1.76 : -20;
    const entry=poster?1:ease(scene/.54);
    const change=poster?1:ease(u/.4);
    const z=poster?1:1+.025*smooth(u/(primary?3.5:1.5));
    const left=tall?86:88;
    backdrop(w,h,chapter,tall?540:1300,tall?1120:540,tall?646:704,t);
    art(dark?'dark':'light',left,tall?128:68,poster?342:254);
    if (!poster)label('0'+(n+1)+'    /    '+name,w-left,tall?165:101,tall?35:30,600,accent,'right');
    ctx.save();
    ctx.globalAlpha=entry;
    const x=left,y=(tall?317:347)+34*(1-entry);
    label(poster?'看见时间的去向':title,x,y,tall?83:poster?68:72,700,ink);
    if(poster) {
      label('四种主题，回看一天。',x,y+120,tall?52:41,500,accent);
      label('Windows x64     /     免费开源',x,tall?1696:918,tall?35:30,500,muted);
    } else {
      const edge=id==='c2' && click>0;
      const reading=edge ? 'Microsoft Edge' : value;
      label(reading,x,y+(tall?105:114),tall?64:58,600,accent);
      if(tall)label(hint.join(''),x,y+207,39,400,muted);
      else hint.forEach((s,j)=>label(s,x,y+221+j*54,34,400,muted));
      pageRail(x,tall?1652:825,tall?970:458,tall?38:27,page,chapter);
    }
    ctx.restore();
    if(tall)phone(id,chapter,click,change,z);
    else {
      const width=(poster?1226:1232)*z;
      const height=width*viewport.height/viewport.width;
      plate(id,[0,0,viewport.width,viewport.height],1226-width/2+32*(1-change),539-height/2+25*(1-entry),width,chapter,click,false);
    }
    if(!poster) {
      const y=tall?1780:1014;
      const progress=clamp((t-2.5)/32);
      label('示例数据',left,y-40,tall?26:23,500,muted);
      label('09:10    —    20:30',w-left,y-40,tall?26:23,500,muted,'right');
      box(left,y,w-2*left,4,2,accent+'30');
      const width=(w-2*left)*progress;
      if (width>0)box(left,y,width,4,2,accent);
      box(left+width-7,y-5,14,14,7,accent);
    }
  }
  function titles(w,h,t,end) {
    const tall=h>w;
    const bg=end?'#050607':'#FFFCF8',fg=end?'#FFFFFF':'#121519',gold='#E3A02C';
    box(0,0,w,h,0,bg);
    clock(w/2,h/2,460,t,gold,.48);
    const width=(tall?658:728)*(1+.02*smooth(t/3));
    signature((w-width)/2,h/2-width*.21,width,t,end);
    ctx.save();ctx.globalAlpha=ease((t-1.07)/.38);
    label('看见时间的去向',w/2,h/2+119,tall?50:48,500,fg,'center');
    if(end) {
      ctx.globalAlpha=ease((t-1.33)/.38);
      label('Windows x64     /     免费开源',w/2,h/2+198,29,500,gold,'center');
      label('github.com/EDboy-616/HourInk',w/2,h/2+266,26,500,'#DADCE1','center');
    }
    ctx.restore();
  }
  function privacy(w,h,t) {
    const tall=h>w, black='#171819', gold='#B87514';
    box(0,0,w,h,0,'#FFFCF8');
    clock(w/2,h/2,459,t+3,gold,.33);
    ctx.save();ctx.translate(w/2,h/2-121);
    const entry=ease(t/.46);
    ctx.globalAlpha=entry;
    ctx.strokeStyle=black;ctx.lineWidth=10;ctx.lineJoin='round';ctx.lineCap='round';
    ctx.save();
    ctx.translate(0,-(1-ease((t-.31)/.47))*36);
    ctx.beginPath();ctx.moveTo(-40,8);ctx.lineTo(-40,-24);ctx.arc(0,-24,40,Math.PI,tau);ctx.lineTo(40,8);ctx.stroke();
    ctx.restore();
    ctx.beginPath();ctx.roundRect(-65,5,130,99,20);ctx.fillStyle='#FFFCF8';ctx.fill();ctx.stroke();
    ctx.fillStyle='#E3A02C';ctx.beginPath();ctx.arc(0,48,13,0,tau);ctx.fill();
    box(-5,54,10,23,5,'#E3A02C');
    ctx.globalAlpha=ease((t-.22)/.47);
    label('记录保存在本机',0,216,tall?69:76,700,black,'center');
    ctx.globalAlpha=ease((t-.53)/.38);
    label('窗口标题，默认隐藏',0,318,tall?43:40,400,'#775624','center');
    ctx.restore();
  }
  window.draw=({w,h,t,poster=false,proof=false})=>{
    const tall=h>w,W=tall?1080:1920,H=tall?1920:1080;
    if (canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    ctx.setTransform(w/W,0,0,h/H,0,0);
    if (poster)chapterFrame(W,H,0,0,chapters[0],true);
    else if (t<2.5) titles(W,H,t,false);
    else if (t<34.5) {
      const i=Math.floor((t-2.5)/8), scene=t-2.5-i*8;
      chapterFrame(W,H,t,scene,chapters[i],false);
      if (scene<.29) {
        const x=(W+96)*ease(scene/.29)-96;
        box(x,0,W+96,H,0,i?chapters[i-1].bg:'#FFFCF8');
        box(x,0,12,H,0,chapters[i].accent);
      }
    } else if(t<37)privacy(W,H,t-34.5);
    else titles(W,H,t-37,true);
    if(!poster && t>seconds-.35) {
      ctx.globalAlpha=smooth((t-seconds+.35)/.35);
      box(0,0,W,H,0,'#050607');ctx.globalAlpha=1;
    }
    return canvas.toDataURL(poster?'image/png':'image/jpeg',proof?.92:.977).split(',')[1];
  };
  return loaded;
}

function loadPlates() {
  const layout=JSON.parse(readFileSync(join(plates, 'layout.json')));
  const sources={};
  for(const key in layout) sources[key]='data:image/png;base64,'+readFileSync(join(plates,key+'.png')).toString('base64');
  for(const key of ['light','dark']) {
    const svg=readFileSync(new URL('../../design/hourink/lockup-'+key+'.svg',import.meta.url),'utf8');
    sources[key]='data:image/svg+xml;base64,'+Buffer.from(svg.replace('<svg ','<svg width="1944" height="540" ')).toString('base64');
  }
  return { sources, layout, artwork:{letters,cat}, viewport, seconds };
}

const run=(...args)=>execFileSync(binary,['-hide_banner','-nostdin','-y','-loglevel','error',...args],
  {windowsHide:true,encoding:'utf8',stdio:['ignore','pipe','pipe']});

function verify(cut) {
  const mp4=join(out,cut.key+'.mp4');
  mkdirSync(plates,{recursive:true});
  const log=run('-xerror','-progress','pipe:1','-i',mp4,'-map','0:v','-map','0:a','-f','null','-');
  const frames=Number([...log.matchAll(/^frame=\s*(\d+)\s*$/gm)].at(-1)?.[1]);
  assert.equal(frames,seconds*fps);
  console.log('Decoded video and audio',mp4,frames,'frames');
  const tile=cut.w>cut.h ? 'fps=1,scale=300:-2,tile=5x8' : 'fps=1,scale=164:-2,tile=8x5';
  run('-i',mp4,'-vf',tile,'-frames:v','1','-q:v','2',join(plates,cut.key+'-check.jpg'));
}

// Test a private, local HTML5 player. The video comes only from the encoded
// MP4 through a Blob URL. A codec-enabled Chromium is required for this test.
async function playback(browser,cut) {
  const p=await browser.newPage();
  try {
    await p.setContent('<input type=file><video muted playsinline></video>');
    await p.setInputFiles('input',join(out,cut.key+'.mp4'));
    await p.evaluate(()=>{
      const video=document.querySelector('video');
      video.src=URL.createObjectURL(document.querySelector('input').files[0]);
    });
    await p.waitForFunction(()=>document.querySelector('video').readyState>=2,null,{timeout:8000});
    const player=p.locator('video');
    const [width,height,duration]=await player.evaluate(el=>[el.videoWidth,el.videoHeight,el.duration]);
    assert.deepEqual([width,height],[cut.w,cut.h]);
    assert(Math.abs(seconds-duration)<.04);
    for(const at of [0,seconds/2,seconds-1]) {
      await player.evaluate(async(el,at)=>{el.currentTime=at;await el.play();},at);
      await p.waitForFunction(at=>{
        const v=document.querySelector('video');
        return v.readyState>=2 && !v.paused && !v.seeking && v.currentTime>at+.25;
      },at,{timeout:6000});
      await player.evaluate(el=>el.pause());
    }
    console.log('Played and sought',cut.key,width,height,duration+'s');
  } finally { await p.close(); }
}

async function encode(cut,page,audio) {
  const {key,w,h,poster}=cut;
  const render=async opts=>Buffer.from(await page.evaluate(arg=>window.draw(arg),{w,h,...opts}),'base64');
  writeFileSync(join(flag('proof')?plates:out,poster),await render({t:0,poster:true}));
  if (flag('proof')) {
    const times = [1.8,3.4,5,6.8,8.2,9.8,11.4,14.4,16.2,17.8,19.5,20.8,24.1,
      25.8,27.4,28.6,30.2,33.1,35.8,39.2];
    const dir = join(plates,key+'-');
    for(const [i,t] of times.entries())writeFileSync(dir+i+'.jpg',await render({t,proof:true,w:w/3,h:h/3}));
    run('-i',dir+'%d.jpg','-vf',w>h?'scale=380:-2,tile=4x5':'scale=272:-2,tile=5x4','-frames:v','1','-q:v','2',dir+'proof.jpg');
    return;
  }
  const file=join(out,key+'.mp4');
  const ff=spawn(binary,['-hide_banner','-loglevel','error','-y',
    '-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0',
    '-f','f32le','-ar','48000','-ac','2','-i',audio,
    '-c:a','aac','-b:a','192k','-filter_threads','2',
    '-vf','scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709',
    '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
    '-c:v','libx264','-pix_fmt','yuv420p','-preset','veryfast','-crf','15','-threads','5',
    '-movflags','+faststart','-metadata','title=HourInk v1.0.0 · 看见时间的去向',
    '-metadata','comment=https://github.com/EDboy-616/HourInk',file],
    {stdio:['pipe','ignore','inherit'],windowsHide:true});
  const done=once(ff,'close');
  try {
    for(let j=0;j<seconds*fps;j++) {
      const buffer=await render({t:j/fps});
      if(!ff.stdin.write(buffer))await once(ff.stdin,'drain');
      if(j%(fps*8)===0)console.log(key,j,'/',seconds*fps,new Date().toISOString());
    }
  } finally { ff.stdin.end(); }
  assert.equal((await done)[0],0);
  console.log('Rendered',file);
  verify(cut);
}

if (flag('verify')) {
  const browser=await chromium.launch({executablePath:process.env.PREVIEW_BROWSER||undefined});
  try {
    for(const cut of cuts) { verify(cut); await playback(browser,cut); }
  } finally { await browser.close(); }
} else {
  const browser=await chromium.launch({executablePath:process.env.PREVIEW_BROWSER||undefined});
  try {
    if(!flag('reuse'))await capture(browser);
    const page=await browser.newPage();
    await page.evaluate(paint,loadPlates());
    const audio=join(plates,'score-'+seconds+'.f32');
    if(!flag('proof'))score(audio,seconds);
    for(const cut of cuts) await encode(cut,page,audio);
  } finally { await browser.close(); }
}
