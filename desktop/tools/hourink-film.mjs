// Re-render from the static example views and original vector paths. No desktop recording.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyFileSync,writeFileSync,readFileSync } from 'node:fs';
import { letters, cat } from './signature.mjs';
import { score } from './hourink-score.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)), site=resolve(process.argv[2]||join(root,'../HourInk-site'));
const dir=join(root,'desktop/dist/hourink/media'), web=join(site,'assets');
const sources=Object.fromEntries(Object.entries({d:web+'/d.png',a:web+'/a.png',b:web+'/b.png',c:web+'/c.png',quick:web+'/tray.png',review:dir+'/review.png',trends:dir+'/trends.png',
  light:root+'/design/hourink/lockup-light.svg',dark:root+'/design/hourink/lockup-dark.svg'}).map(([k,f])=>{
  const svg=f.endsWith('.svg');
  const bytes=svg?Buffer.from(readFileSync(f,'utf8').replace('<svg ','<svg width="1944" height="540" ')):readFileSync(f);
  return [k,'data:image/'+(svg?'svg+xml':'png')+';base64,'+bytes.toString('base64')];
}));
const artwork={letters,cat};
const browser=await chromium.launch({executablePath:process.env.PREVIEW_BROWSER||undefined});
const page=await browser.newPage();
await page.evaluate(async ({sources,artwork})=>{
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:false});
  const img={};
  for(const [k,src] of Object.entries(sources)){
    const im=new Image();im.src=src;await im.decode();img[k]=im;
  }
  const ink='#14203B',paper='#F3F7FF',blue='#2465F5',sky='#74CCFF';
  const clamp=x=>Math.max(0,Math.min(x,1)),ease=x=>1-(1-clamp(x))**4;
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
  const copy={
    d:['日轮','时间花在哪？','4 小时 36 分','色块越大，用时越长。','#1558D4','#EEF4FF'],
    a:['潮汐','何时最忙？','14:00 – 15:00','看一天的起伏，找到最忙的一小时。','#77F1D2','#102E32'],
    b:['手札','从第一条读起','09:10','按早、中、晚，重读一天的片段。','#9B4D25','#FFF3E7'],
    c:['星轨','最常用的是谁？','WPS 文字','点选一颗星，回到对应的时间段。','#D4B4FF','#211C35'],
    trends:['趋势','把一天放进一周','近 7 天','比较每天的用时，看看节奏的变化。','#1C61CA','#EFF4FF'],
    review:['回看','找回那一段','09:10 – 10:24','按应用或时间，回到当时的记录。','#175EC7','#EEF4FF'],
    quick:['托盘速览','不打断手头的事','单击托盘','记录保存在本机，随时看今日用时。',blue,paper],
  };
  function frame({w,h,t,total,sequence,cover}){
    const tall=h>w,W=tall?1080:1920,H=tall?1920:1080;
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    ctx.setTransform(w/W,0,0,h/H,0,0);
    const n=sequence.length, span=total/n, i=Math.min(n-1,Math.floor(t/span)), key=sequence[i], u=t-i*span;
    const entry=cover||i===0?1:ease(u/.56);
    const end=key==='end',intro=key==='intro';
    if(intro||end){
      const bg=end?'#000':'#fff',fg=end?'#E3A02C':blue;
      box(0,0,W,H,0,bg);
      clock(W/2,H/2,Math.min(W,H)*.45,t,fg,.47);
      const size=tall?162:185;
      const x=(W-size*4.31)/2,y=H/2-size*.79;
      signature(x,y-size*.10,size*4.31,u,end);
      ctx.save();ctx.globalAlpha=ease((u-1.14)/.42);
      label(end?'看见时间的去向':'一笔一画，写下一天',W/2,H/2+size*.83,48,500,end?'#F6FEFC':ink,'center');
      if(end) label('Windows x64     /     免费开源',W/2,H/2+size*1.42,29,500,fg,'center');
      ctx.restore();
    }else{
      let [chapter,title,big,sub,accent,bg]=copy[key];
      const dark=key==='a'||key==='c',fg=dark?'#F9FEFD':ink, muted=dark?'#C8D7DD':'#47616B';
      if(cover){chapter='看见时间的去向';title='看见时间的去向';big='';sub='四种视图，回看每一小时。';bg=paper;accent=blue}
      box(0,0,W,H,0,bg);
      clock(tall?540:1365,tall?1100:550,tall?650:653,t,accent,.29);
      art(dark?'dark':'light',tall?76:98,tall?110:75,cover?375:280);
      if(!cover)label('0'+(i+(sequence[0]==='intro'?0:1))+'     /     '+chapter,W-(tall?76:103),tall?137:103,32,600,accent,'right');
      const left=tall?76:98,base=tall?395:407;
      ctx.save();ctx.globalAlpha=entry;
      label(title,left,base+(1-entry)*34,tall?80:cover?72:title.length>=7?61:69,700,fg);
      label(big,left,base+126,58,600,accent);
      if(!tall && !cover){
        const parts=sub.split('，');
        parts.forEach((p,j)=>label(p+(j===0 && parts.length>1?'，':''),left,base+248+j*56,37,400,muted));
      }else label(sub,left,base+(cover?122:244),tall?41:42,400,muted);
      ctx.restore();
      const q=key==='quick',width=tall?(q?762:990):(q?760:cover?1148:1186),
        height=width*img[key].height/img[key].width;
      const x=tall?(W-width)/2:q?895:W-width-90;
      const y=(tall?1120:540)-height/2+(1-entry)*70;
      const zoom=1+.018*clamp(u/span);
      ctx.save();ctx.translate(x+width/2,y+height/2);ctx.scale(zoom,zoom);
      const l=-width/2,top=-height/2;
      ctx.shadowColor='#071F3326';ctx.shadowBlur=46;ctx.shadowOffsetY=24;
      box(l-4,top-4,width+8,height+8,32,dark?'#4C5668':'#FFFFFF');
      ctx.shadowColor='transparent';
      art(key,l,top,width,28);
      ctx.restore();
      // A continuous timeline of sample activity, with the playhead at current progress.
      const a=left,b=W-left,yy=tall?H-205:H-108;
      if(!cover){
        label('示例数据',a,yy-42,26,500,muted);
        label('09:10     —     20:30',b,yy-42,26,500,muted,'right');
        box(a,yy,b-a,5,3,dark?'#425460':'#D2DFDF');
        const f=(b-a)*clamp(sequence[0]==='intro'?(t-span)/(total-2*span):t/total);
        if(f>0)box(a,yy,f,5,3,accent);box(a+f-9,yy-7,19,19,10,accent);
      }else label('Windows x64     /     本机时间记录',left,887,31,600,accent);
    }
    if(!cover && i>0 && u<.31){
      const v=ease(u/.31);
      box((W+90)*v-90,0,W+95,H,0,i%2?blue:ink);

    }
    return canvas.toDataURL(cover?'image/png':'image/jpeg',.935).split(',')[1];
  }
  window.draw=frame;
},{sources,artwork});
const render=async o=>Buffer.from(await page.evaluate(o=>window.draw(o),o),'base64');
try {
  writeFileSync(join(web,'cover.png'),await render({w:1600,h:900,total:1,t:0,sequence:['d'],cover:true}));
  const films=[
    ['film',1920,1080,28,['intro','d','a','b','c','review','quick','end']],
    ['vertical',1080,1920,15,['intro','d','a','quick','end']],
    ['short',1920,1080,15,['intro','d','b','quick','end']],
    ['silent',1280,720,12,['d','a','b','c']],
  ];
  for(const [key,w,h,total,sequence] of films){
    if(process.argv[3] && key!==process.argv[3])continue;
    const audio=join(dir,'score-'+total+'.f32'),fps=30;
    if(key!=='silent')score(audio,total);
    const out=join(dir,key+'.mp4');
    const ff=spawn(process.env.FFMPEG||'ffmpeg',['-y','-loglevel','error','-f','image2pipe','-vcodec','mjpeg','-framerate',String(fps),'-i','pipe:0',
      ...(key==='silent'?['-an']:['-f','f32le','-ar','48000','-ac','2','-i',audio,'-c:a','aac','-b:a','160k']),
      '-c:v','libx264','-pix_fmt','yuv420p','-crf','16','-preset','veryfast','-threads','6','-movflags','+faststart','-metadata','title=HourInk · 看见时间的去向',out],
      {stdio:['pipe','ignore','inherit'],windowsHide:true});
    const finish=once(ff,'close');
    for(let j=0;j<fps*total;j++){
      const buffer=await render({w,h,total,sequence,t:j/fps});
      if(j===60 && key==='film')writeFileSync(join(web,'brand-in.jpg'),buffer);
      if(!ff.stdin.write(buffer))await once(ff.stdin,'drain');
    }
    ff.stdin.end();if((await finish)[0])throw Error(key);
    if(key==='film')copyFileSync(out,join(web,'film.mp4'));
    console.log('Rendered',out);
  }
} finally {await browser.close()}
