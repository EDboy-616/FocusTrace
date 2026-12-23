const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],stage=$('.stage'),vars=stage.style;
const reduced=matchMedia('(prefers-reduced-motion:reduce)'),phone=matchMedia('(max-aspect-ratio:11/10)');
const data=[["清晨","日轮","总览","时间花在了","哪里？","今天的 4 小时 36 分里，WPS 文字占了 38%。色块越大，用时越长。"],["清晨","日轮","展开其他","零散的 18 分钟，","也有去处。","展开「其他应用」，8 个小色块各自归位。写代码用了 5 分钟，翻找文件用了 4 分钟。"],["午后","潮汐","总览","哪一个小时，","最忙？","下午 2 点到 3 点，整整一小时都有使用记录。在潮汐的起伏里，一眼找到这段高峰。"],["午后","潮汐","趋势","把一小时，","放回一周。","过去 7 天一共用了 31 小时 14 分。周三的波峰最密，累计用时 5 小时 22 分。"],["黄昏","手札","总览","翻开今天的","时间手札。","按上午、下午和晚上，一段段翻看。上午的 2 小时，分成了两段。"],["黄昏","手札","回看","上午十点半，","我在做什么？","在回看里输入 10:30。那时刚从文档切到浏览器，这一段持续了 16 分钟。"],["入夜","星轨","总览","一颗星，","一条轨迹。","每个应用都有自己的轨道。沿着光点回望，今天有 3 段时间用来写文档。"],["入夜","星轨","应用","一周的轨迹，","一目了然。","点开 Microsoft Edge，过去 7 天用了 10 小时 31 分。再选一天，就能找到每次打开的时刻。"]],bridges=[["从清晨<i>，</i>到月下","HourInk 静静记录应用用时，陪你看见时间的去向。"],["日光漫过山谷","午后 · 潮汐"],["把今天翻一页","黄昏 · 手札"],["看见一天的星轨","入夜 · 星轨"]],icons=["<svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" stroke=\"currentColor\" stroke-width=\"1.55\" stroke-linejoin=\"round\" stroke-linecap=\"round\" fill=\"none\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"5\"/><path d=\"M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2\"/></svg>","<svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" stroke=\"currentColor\" stroke-width=\"1.55\" stroke-linejoin=\"round\" stroke-linecap=\"round\" fill=\"none\" aria-hidden=\"true\"><path d=\"M2 9q2.5-4 5-1t5 0 5 0 5 0M2 14q2.5-4 5-1t5 0 5 0 5 0M2 19q2.5-4 5-1t5 0 5 0 5 0\"/></svg>","<svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" stroke=\"currentColor\" stroke-width=\"1.55\" stroke-linejoin=\"round\" stroke-linecap=\"round\" fill=\"none\" aria-hidden=\"true\"><path d=\"M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14\"/></svg>","<svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" stroke=\"currentColor\" stroke-width=\"1.55\" stroke-linejoin=\"round\" stroke-linecap=\"round\" fill=\"none\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"7.5\"/><ellipse cx=\"12\" cy=\"12\" rx=\"12\" ry=\"3.4\" transform=\"rotate(-30 12 12)\"/></svg>"];
let ctx,seed=152,ww;
const sets=[ ['#fffaf1','#ffefd1','#ffce97','#ffeac3','#f79a37','#351f14','#a55b27',['#dfac7d','#cd9566','#b87b56','#985f42','#71432f','#402a21','#251e19']],
 ['#b3e3e9','#c4e8df','#d8e9dc','#e0ebe3','#fffaca','#16383b','#2a6b6b',['#adcebf','#8eb9ab','#72a4a0','#598889','#366365','#23454a','#122d32']],
 ['#fecbb5','#fdb398','#ff996f','#ffc489','#fa6137','#51212a','#a73a27',['#e48766','#cb715f','#b15d54','#8d4849','#66343d','#452533','#301c27']],
 ['#0a1126','#172746','#514d78','#ae8d91','#ffda9b','#fff5de','#f5bf77',['#666276','#494963','#353c55','#273248','#20293b','#101c2d','#0a0f1b']]
];

function rnd(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
function noiseRaster(){
 const buf=document.createElement('canvas');buf.width=buf.height=220;
 const g=buf.getContext('2d'),m=g.createImageData(220,220);
 for(let i=0;i<m.data.length;i+=4){m.data[i]=m.data[i+1]=m.data[i+2]=rnd()>.5?255:0;m.data[i+3]=rnd()*10}
 g.putImageData(m,0,0);$('.texture').style.backgroundImage='url('+buf.toDataURL()+')'
}
function range(start,end,height,rough=.51){
 let pts=[start,end];
 for(let n=0;n<11;n++){const next=[];for(let i=1;i<pts.length;i++)next.push(pts[i-1],(pts[i]+pts[i-1])/2+(rnd()-.49)*height);
 next.push(end);height*=rough;pts=next}
 return pts
}
function gradient(y1,y2,stops){const g=ctx.createLinearGradient(0,y1,0,y2);stops.forEach((col,i)=>g.addColorStop(i/(stops.length-1),col));return g}
function circle(x,y,size,c){ctx.beginPath();ctx.arc(x,y,size,0,Math.PI*2);ctx.fillStyle=c;ctx.fill()}
function mountain(vals,base,color,width=ww){
 ctx.beginPath();ctx.moveTo(0,base);vals.forEach((v,i)=>ctx.lineTo(i*width/(vals.length-1),v));ctx.lineTo(width,base);ctx.closePath();ctx.fillStyle=color;ctx.fill()
}
function pine(x,y,h,color){
 const lean=(rnd()-.5)*h*.26;ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=Math.max(.5,h/42);
 ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+lean,y-h);ctx.stroke();
 for(let i=0;i<10;i++){
 let a=(i+1)/11,top=x+lean*(1-a*.8),l=y-h+h*(.1+a*.75),w=h*(.013+.13*a)*(.65+rnd()*.45);
 ctx.beginPath();ctx.moveTo(top,l-h*.14);ctx.lineTo(top+w,l);ctx.lineTo(top,l-h*.032);ctx.lineTo(top-w,l+h*.015);ctx.closePath();ctx.fill()
 }
}
function draw(canvas,k){
 const sw=canvas.clientWidth, sh=canvas.clientHeight, narrow=sw<720,
 d=Math.min(1.55,devicePixelRatio||1,2140/sw), w=ww=sw,h=sh;
 if(!w||!h)return;
 canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);ctx=canvas.getContext('2d');ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);seed=8052;
 const [bg,sky,haze,gold,sun,fg,accent,inks]=sets[k];
 const sx=w*.5,r=Math.min(w*.116,h*.07),hor=h*.633;
 const ridges=[];
 for(let m=0;m<4;m++){
   seed=85+26*m;
   const a=range(-.241+.031*m,-.252+.04*m,.16,.59);
   for(let j=0;j<a.length;j++){
      const p=j/2048,t=Math.abs(.5-p)*2;
      a[j]=hor + h*(-.081+m*.032+a[j]*(.22+.60*t)+.055*(1-t)+.012*Math.sin(p*28+m)+.012*Math.sin(p*16-m*4));
   }
   ridges.push(a);
   mountain(a,hor+1,gradient(Math.min(...a),hor,[inks[m],inks[m]+'b6',gold+'9a']))
 }
 ctx.fillStyle=gradient(hor,h*.85,[gold,haze,inks[1],inks[3]]);ctx.fillRect(0,hor,w,h-hor);
 ctx.save();ctx.translate(0,hor*1.47);ctx.scale(1,-.47);ctx.globalAlpha=.28;
 ridges.forEach((a,m)=>mountain(a,hor,inks[m]));ctx.restore();
 seed=14;for(let i=0;i<1230;i++){
   const a=rnd(),l=hor+h*a*.205,b=sx+(rnd()+rnd()-1)*r*(1+a*2.6),brite=i%3;
   ctx.fillStyle=brite?'#fffcde'+Math.floor(30+rnd()*116).toString(16):inks[0]+'50';ctx.fillRect(brite?b:w*rnd(),l,(.2+rnd())*w*(.004+a*.016),(.4+rnd())*(.4+a))
 }
 const ledgeX=narrow?.793:.731;let catY;
 for(let m=0;m<4;m++){
  seed=13+59*m;const left=m%2===0,front=m>=2;
  const a=range(0,0,front?.038:.055,.62),mask=[];
  for(let j=0;j<a.length;j++){
    let x=j/2048,p=left?x:1-x;
    const v=front?(left?.601:.58)+p*(left?.61:.57):.47+p*(left?.61:.54);
    const rise= (!left&&front)?.06*Math.exp(-Math.pow((x-ledgeX)*10,2)):0;
    a[j]=h*(v+a[j]+.011*Math.sin(p*24+m*2)+.009*Math.cos(p*43)-rise);
    if(!front)a[j]=Math.min(a[j],h*(.674+p*.06))+Math.max(0,p-.4)*h*.82;
    if(m===3&&j===Math.round(ledgeX*2048))catY=a[j];
  }
  const col=inks[front?6:4];mountain(a,h,gradient(h*.51,h*.91,[col,inks[6]]));
  for(let i=0;i<(narrow?95:355);i++){
    const p=rnd()*.48,j=Math.round((left?p:1-p)*2048);
    if(!left&&front&&Math.abs(j/2048-ledgeX)<.062)continue;
    const tall=front?h*.10:h*.052;
    pine(j/2048*w,a[j]+2,rnd()**2*tall*(1-p*1.7)+2,col);
  }
 }
 const s=Math.min(w/1000,h/700)*(narrow?2.18:1.15);
 ctx.save();ctx.translate(w*ledgeX,catY+6);ctx.scale(s,s);ctx.fillStyle=inks[6];
 ctx.fill(new Path2D('M-10 0 Q-17 -3 -15 -15 Q-13 -26 -12 -32 C-21 -36 -21 -43 -20 -55 L-12 -49 Q-6 -51 0 -49 L8 -55 L8 -39 Q7 -34 2 -31 Q5 -24 10 -20 Q20 -6 10 0Z'));
 ctx.lineCap='round';ctx.lineWidth=5.8;ctx.strokeStyle=inks[6];ctx.stroke(new Path2D('M6 -5 C23 -9 25 1 38 -4 Q44 -6 44 -11'));ctx.restore();

}

const canvases=all('.art canvas'),points=all('.jump'),shots=all('.slides img');
const frame=$('.frame'),notes=$('.notes'),story=$('.story'),open=$('.prologue'),end=$('.endcap'),modal=$('#zoom');
const orbit=$('.orbit'),flock=$('.flock'),landscape=$('.landscape');
const clamp=t=>Math.min(1,Math.max(0,t)),lerp=(a,b,t)=>a+(b-a)*t;
function smooth(a,b,t){const u=clamp((t-a)/(b-a));return u*u*(3-2*u)}
const mix=(a,b,t)=>'#'+[1,3,5].map(i=>Math.round(lerp(parseInt(a.slice(i,i+2),16),parseInt(b.slice(i,i+2),16),t)).toString(16).padStart(2,'0')).join('');
const palette=[
 ['#ffb188','#ffbd7c','#ffd99d','#fba44f','#3f241a','#382117','#fff7e7'],
 ['#89d2dc','#83d7d0','#e0f9ea','#ffec9f','#153237','#0f3035','#edffff'],
 ['#ed9a91','#ffa677','#ffcca4','#e86145','#461c27','#361928','#fff3df'],
 ['#111730','#272b59','#4f4a91','#b8a8ff','#f4f2ff','#ffefd9','#18182e']
];
let tone=-1;
function colorAt(p){
 const a=Math.min(3,Math.floor(p/3)),b=Math.min(3,a+1),phase=a===b?0:Math.round(80*smooth(a===2?2.31:2.19,2.94,p-a*3))/80;
 if(a+phase===tone)return;
 tone=a+phase;
 const skies=sets[a].slice(0,7).map((v,i)=>mix(v,sets[b][i],phase)),ui=palette[a].map((v,i)=>mix(v,palette[b][i],phase));
 const [bg,sky,haze,gold,sun]=skies;
 const night=clamp(tone-2),logo=night>.51?1:0;
 if(a===2&&b===3){
   const twilight=smooth(.16,.5,night)*(1-smooth(.53,.86,night));
   for(const i of [4,5,6])ui[i]=palette[logo?3:2][i];
   // Strengthen small type just as the sky reaches its middle tones.
   ui[4]=mix(ui[4],logo?'#ffffff':'#0d070c',twilight);
   skies[6]=sets[logo?3:2][6];
 }
 if(stage.hasAttribute('data-night')!==!!logo)stage.toggleAttribute('data-night',!!logo);
 const props={'--sky':'linear-gradient('+bg+' 0%,'+bg+' 11%,'+sky+' 31%,'+haze+' 54%,'+gold+' 64%)',
  '--backdrop':'linear-gradient(168deg,'+ui[0]+','+ui[1]+' 45%,'+haze+' 76%,'+ui[0]+')',
  '--wash':ui[2]+Math.round(201-128*night).toString(16),'--ink':ui[4],'--deep':ui[5],'--paper':ui[6],'--glow':ui[3]+'53',
  '--gold1':sun,'--gold2':a===0?mix('#ffc36c',sets[1][3],phase):gold,'--accent':skies[6],'--night':night,'--logo':logo};
 for(const key in props)vars.setProperty(key,props[key]);
 if(stars.hidden!==(night===0))stars.hidden=night===0;
 $('meta[name=theme-color]').content=bg;
 canvases.forEach((canvas,i)=>{canvas.style.opacity=i===a?1:i===b?phase:0});
 $('.disc').style.opacity=1-night;$('.luna').style.opacity=night;$('.noon').style.background='linear-gradient(#fffef0,'+mix(ui[2],'#fff1cf',.65)+' 66%,'+ui[3]+')'
}
let slidePair=null;
function swapShot(index,prev,sign,pop){
 const adjacent=pop&&prev>=0&&!reduced.matches&&Math.floor(index/2)===Math.floor(prev/2);
 // Keep the moving edge in place if the user reverses a swipe mid-transition.
 if(adjacent&&slidePair&&slidePair.ids.includes(index)&&slidePair.ids.includes(prev)){
   slidePair.moves.forEach(a=>a.reverse());
   return;
 }
 if(slidePair){
   slidePair.moves.forEach(a=>a.cancel());
   slidePair=null;
 }
 shots.forEach((img,i)=>{
   img.style.visibility=i===index?'visible':'hidden';
   img.style.zIndex=i===index?'2':'1';
 });
 if(!adjacent)return;
 const from=shots[prev],to=shots[index];
 from.style.visibility='visible';
 const timing={duration:405,easing:'cubic-bezier(.25,.68,.25,1)',fill:'both'};
 const moves=[
   from.animate([{transform:'translateX(0)'},{transform:'translateX('+(-12*sign)+'%)'}],timing),
   to.animate([{transform:'translateX('+(100*sign)+'%)'},{transform:'translateX(0)'}],timing)
 ];
 slidePair={moves,ids:[prev,index]};
 moves[1].onfinish=()=>{
   if(slidePair?.moves!==moves)return;
   from.style.visibility=prev===shot?'visible':'hidden';
   to.style.visibility=index===shot?'visible':'hidden';
   slidePair=null;
   moves.forEach(a=>a.cancel());
 };
}
let shot=-1,bridge=-1,lastStep=-1;
function setShot(index,pop){
 if(shot===index)return;
 const prev=shot,sign=prev>index?-1:1;shot=index;
 const [at,skin,page,lineA,lineB,caption]=data[index];
 const current=shots[index];
 swapShot(index,prev,sign,pop);
 notes.getAnimations().forEach(a=>a.cancel());
 if(!reduced.matches&&pop&&prev>=0&&Math.floor(index/2)===Math.floor(prev/2)){
   notes.animate([{translate:'0 '+(10*sign)+'px',opacity:.45},{translate:'none',opacity:1}],{duration:360,easing:'ease-out'});
 }
 $('.sigil').innerHTML=icons[Math.floor(index/2)];$('.theme').textContent=skin;$('.mode').textContent=page;
 $('.notes h2').innerHTML=lineA+'<br>'+lineB;$('.notes p').textContent=caption;
 frame.setAttribute('aria-label','放大查看'+current.alt)
}
const clock=$('time'),clockPoints=[[0,390],[1.32,550],[2.26,642],[3,780],[4.37,840],[5.35,948],[6,1100],[7.6,1170],[8.3,1210],[9,1260],[10.55,1320],[11.26,1371],[12,1410]];
function tick(p){
 const n=clockPoints.findIndex(it=>it[0]>=p), [a,t]=clockPoints[Math.max(0,n-1)],[b,u]=clockPoints[Math.max(0,n)];
 const total=Math.round(lerp(t,u,(p-a)/(b-a||1))),next=String(Math.floor(total/60)).padStart(2,'0')+':'+String(total%60).padStart(2,'0');
 if(clock.textContent!==next)clock.textContent=next
}
function reveal(el,alpha,hit=true){
 const on=alpha>.5;
 if(el.dataset.on!==String(on))el.dataset.on=String(on);
 if(el.inert!==(!on||!hit))el.inert=!on||!hit;
}
const topDownload=$('header .pill'),lastDownload=$('.endcap .download'),nav=$('header nav');
// The final scene owns the download action. Keep keyboard focus on the same action on return.
function showEnd(visible){
 if(end.dataset.on===String(visible))return;
 const transfer=document.activeElement===(visible?topDownload:lastDownload);
 const animate=!reduced.matches&&end.hasAttribute('data-on');
 const left=animate?nav.getBoundingClientRect().left:0;
 reveal(end,visible);
 topDownload.hidden=visible;
 if(animate){
   const dx=left-nav.getBoundingClientRect().left;
   for(const item of nav.children){
     item.getAnimations().filter(a=>a.id==='download-handoff').forEach(a=>a.cancel());
     if(item!==topDownload){
       item.animate([{translate:dx+'px 0'},{translate:'none'}],
         {id:'download-handoff',duration:245,easing:'cubic-bezier(.2,.75,.2,1)'});
     }else if(!visible){
       item.animate([{opacity:0},{opacity:1}],
         {id:'download-handoff',duration:165,delay:145,fill:'backwards'});
     }
   }
 }
 if(transfer)(visible?lastDownload:topDownload).focus({preventScroll:true});
}
const stops=[0,1.5,2.1,3,4.5,5.1,6,7.5,8.1,9,10.5,11.1,12];
let W=0,H=0,total=1,D=0,cur=0,moonY=.585;
const ruler=$('.ruler'),skyLayer=$('.sky'),veil=$('.veil'),noon=$('.noon'),stars=$('.stars');
function render(p){
 const k=Math.min(3,Math.floor(p/3)),t=p-k*3;
 const time=Math.round(p/3),nearest=p-time*3;
 const cam=smooth(.08,.77,t)*(1-smooth(2.38,2.95,t));
 const alpha=Number(t>=.458 && t<2.598);
 const hero=Number(time<4&&!alpha);
 const finish=Number(p>=11.598),dusk=smooth(11.48,12,p);
 const mobile=phone.matches,rm=reduced.matches,cin=rm?Number(cam>.5):cam;
 colorAt(p);tick(p);ruler.style.setProperty('--progress',p/12);
 skyLayer.style.opacity=noon.style.opacity=cin;
 veil.style.setProperty('--end',dusk);
 if(time!==bridge&&time<4){
   bridge=time;
   $('.message h1').innerHTML=bridges[time][0];$('.message p').textContent=bridges[time][1];
   $('.read').style.display=time===0?'inline-flex':'none'
 }
 if(alpha){
   const threshold=shot===k*2+1?1.648:1.665;
   setShot(k*2+Number(t>=threshold),Math.abs(cur-p)<.7&&!dragging);
 }
 reveal(open,hero);showEnd(Boolean(finish));reveal(story,alpha);
 if(lastStep!==k){points.forEach((b,i)=>b.setAttribute('aria-pressed',i===k));lastStep=k}
 if($('.prior').disabled!==(p<.035))$('.prior').disabled=p<.035;
 if($('.next').disabled!==(p>11.97))$('.next').disabled=p>11.97;
 const span=clamp((t-.65)/1.95),pan=rm?0:span-.5;
 const stretch=mobile?.157:.225;
 const intro=rm?0:Math.sin(p*1.17)*.006;
 const mid=(t-1.45)/1.55;
 const discProgress=rm?alpha:smooth(.386,.97,t)*(1-smooth(2.23,2.59,t));
 const finalRise=smooth(11.24,11.63,p);
 const size=lerp(Math.min(W*.255,H*(.155-.015*smooth(2,3,tone)))/D,1+pan*.12,discProgress);
 const x=lerp(.5,mobile?.57:.539,discProgress)+intro;
 const y=lerp(.52+finalRise*(moonY-.52),(mobile?.607:.432)-pan*.08,discProgress);
 orbit.style.transform='translate3d('+(x*W-D/2)+'px,'+(y*H-D/2)+'px,0) scale('+size+')';
 $('.hours').style.transform='rotate('+(rm?0:p*19)+'deg)';
 $('.hours').style.opacity=.25+.5*discProgress;$('.luna').style.transform='rotate('+(-12+16*cin)+'deg)';
 landscape.style.transform='translate3d(0,'+((stretch*cin+finalRise*Math.min(.146,moonY-.435))*H)+'px,0) scale('+(1+cin*(rm?0:.065+.04*span))+')';
 flock.style.transform='translate3d('+(-cin*.09*W)+'px,'+(-cin*.22*H)+'px,0)';
 flock.style.opacity=(1-clamp(tone-2))*(.84-.67*cin)*(1-smooth(.24,.63,cin));
 if(!rm){
  open.style.transform='translate3d(0,'+(-nearest*H*.105)+'px,0) scale('+(1-nearest*.035)+')';
  notes.style.transform='translate3d(0,'+((1-cin)*Math.sign(-mid)*21-pan*9)+'px,0)';
  const turn=mobile?0:(2.9*pan-1.05);
  const sy=(1-cin)*Math.sign(-mid)*(mobile?54:90)-pan*13;
  frame.style.transform='translate3d(0,'+sy+'px,0) rotateZ('+turn+'deg) rotateY('+(mobile?0:-5+span*5)+'deg) scale('+(.983+pan*.065-.10*(1-cin))+')';
  end.style.transform='translate3d(0,'+((1-dusk)*5)+'px,0)'
 }
 cur=p
}
let waiting=0,resizeFrame=0,dragging=false;
function position(){return clamp(window.scrollY/total)*12}
function listen(){
 if(waiting)return;
 let last=0;
 waiting=requestAnimationFrame(function follow(now){
   const target=position(),d=target-cur;
   if(flight||dragging||reduced.matches||Math.abs(d)<.00055||Math.abs(d)>.9){
     render(target);waiting=0;
     return;
   }
   // Time-based damping keeps the same response on 60 Hz and 120 Hz screens.
   const dt=last?Math.min(48,now-last):1000/60;
   last=now;
   render(cur+d*(1-Math.exp(-dt/(phone.matches?31:43))));
   waiting=requestAnimationFrame(follow);
 })
}
let paintTimer,paintKey='',previousPageHeight=0;
function resize(){
 const oldTotal=total,pageHeight=$('#day').offsetHeight;
 W=stage.clientWidth;H=stage.clientHeight;D=orbit.offsetWidth;
 total=Math.max(1,document.documentElement.scrollHeight-document.documentElement.clientHeight);
 moonY=Math.min(.626,Math.max(.544,(end.offsetTop+end.offsetHeight)/H+.10));
 // Re-anchor on rotation or window resize. Browser chrome alone leaves the svh track unchanged.
 if(previousPageHeight&&pageHeight!==previousPageHeight&&Math.abs(oldTotal-total)>1){
   interrupt();
   window.scrollTo({top:total*cur/12,behavior:'instant'});
 }
 previousPageHeight=pageHeight;
 const key=[W,H,devicePixelRatio].join('/');
 clearTimeout(paintTimer);
 if(key!==paintKey){
   const paint=()=>{canvases.forEach(draw);paintKey=key};
   if(!paintKey)paint();
   else paintTimer=setTimeout(paint,145);
 }
 render(position());
}
let goal=null,flight=0;
function interrupt(){cancelAnimationFrame(flight);flight=0;goal=null}
for(const e of ['wheel','touchstart'])window.addEventListener(e,interrupt,{passive:true});
window.addEventListener('pointerdown',e=>{if(!e.target.closest('.travel'))interrupt()},{passive:true});
function go(p){
 if($('dialog[open]'))return;
 interrupt();
 const from=position(),distance=Math.abs(p-from),long=distance>1.85;
 const to=n=>window.scrollTo({left:0,top:Math.round(total*n/12),behavior:'instant'});
 if(long||reduced.matches||distance<.045){
    to(p);
    render(position());
    if(long&&!reduced.matches){
      const incoming=[open,story,end].find(el=>el.dataset.on==='true');
      incoming?.animate([{translate:'0 '+(p<from?-12:12)+'px'},{translate:'none'}],{duration:360,easing:'ease-out'});
    }
    return;
 } goal=p;
 const begin=performance.now(),duration=450+distance*285;
 const step=now=>{
   const phase=clamp((now-begin)/duration),alpha=.5-.5*Math.cos(phase*Math.PI);
   to(lerp(from,p,alpha));
   if(phase<1)flight=requestAnimationFrame(step);
   else{flight=0;goal=null;listen()}
 };
 flight=requestAnimationFrame(step);
}
function travel(dir){const p=goal??position();go(dir===1?(stops.find(s=>s>p+.045)??12):([...stops].reverse().find(s=>s<p-.045)??0))}
$('.read').onclick=()=>go(1.5);$('.clock').onclick=$('#top').onclick=()=>go(0);
const rail=$('.rail');
let down=null,ignoreClick=false;
function seek(x){
 const box=rail.getBoundingClientRect();
 window.scrollTo({top:clamp((x-box.left)/box.width)*total,behavior:'instant'})
}
rail.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||e.button!==0)return;
 ignoreClick=false;down=e.clientX;
});
rail.addEventListener('pointermove',e=>{
 if(down==null||!e.isPrimary)return;
 if(!dragging&&Math.abs(e.clientX-down)>4){
   rail.setPointerCapture(e.pointerId);dragging=true;rail.classList.add('grabbing');ignoreClick=true;
 }
 if(dragging)seek(e.clientX);
});
function activateRail(target,x){
 const button=target?.closest('.jump');
 if(button)go(3*points.indexOf(button)+1.5);
 else seek(x);
}
function drop(e){
 if(down==null||!e.isPrimary)return;
 if(e.type==='pointerup'){
   if(dragging)seek(e.clientX);
   // Mobile browsers may suppress click following a quick horizontal fling.
   else if(e.pointerType==='touch'&&Math.abs(e.clientX-down)<=4){
     const hit=document.elementFromPoint(e.clientX,e.clientY);
     if(rail.contains(hit)){
       ignoreClick=true;
       activateRail(hit,e.clientX);
     }
   }
 }
 dragging=false;down=null;rail.classList.remove('grabbing');
}
window.addEventListener('pointerup',drop);
window.addEventListener('pointercancel',drop);
rail.addEventListener('lostpointercapture',e=>{if(e.target===rail)drop(e)});
rail.addEventListener('click',e=>{
 if(ignoreClick&&e.detail)return;
 activateRail(e.target,e.clientX);
});
$('.prior').onclick=()=>travel(-1);$('.next').onclick=()=>travel(1);
// Load the native-resolution screenshot, sample app and movie only on demand.
const zoomButton=$('#scale'),viewer=$('.viewer'),largePhoto=$('.viewer img');
const info=$('#info'),preview=$('#preview'),media=$('#media');
function scalePhoto(zoomed,x=.5,y=.5){
 zoomButton.textContent=zoomed?'适应':'放大';
 zoomButton.setAttribute('aria-pressed',String(zoomed));
 viewer.classList.toggle('magnified',zoomed);
 viewer.scrollLeft=x*viewer.scrollWidth-viewer.clientWidth/2;
 viewer.scrollTop=y*viewer.scrollHeight-viewer.clientHeight/2;
}
function enlarge(event){
 if(shot<0)return;
 interrupt();
 const selected=shots[shot];
 largePhoto.src=selected.dataset.full;
 largePhoto.alt=selected.alt;
 $('#zoom strong').textContent=selected.alt;
 const r=selected.getBoundingClientRect();
 const tapped=event?.detail&&event.clientY>=r.top&&event.clientY<=r.bottom;
 const x=tapped?(event.clientX-r.left)/r.width:.5;
 const y=tapped?(event.clientY-r.top)/r.height:.5;
 modal.showModal();
 // A fit-to-width copy is almost the same size as the inline picture on a phone.
 scalePhoto(innerWidth<740||innerHeight<540,x,y);
}
frame.onclick=$('.enlarge').onclick=enlarge;
zoomButton.onclick=()=>scalePhoto(!viewer.classList.contains('magnified'));
largePhoto.onclick=e=>{
 const rect=largePhoto.getBoundingClientRect();
 scalePhoto(!viewer.classList.contains('magnified'),(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height);
};
function showInfo(){
 interrupt();
 if(!info.open)info.showModal();
 info.scrollTop=0;
}
$('.more').onclick=showInfo;
all('dialog').forEach(dialog=>{
 dialog.querySelector('.close').onclick=()=>dialog.close();
 // Close on the backdrop, never when a swipe starts inside the content.
 let outside=false;
 dialog.addEventListener('pointerdown',e=>{outside=e.target===dialog});
 dialog.addEventListener('click',e=>{if(outside&&e.target===dialog)dialog.close()});
});
function showMedia(title,kind){
 $('#preview-title').textContent=title;
 preview.dataset.kind=kind;
 preview.showModal();
}
$('#play-film').onclick=()=>{
 // Choose once per viewing. Rotating a phone should not fetch a second film or lose the playhead.
 const touch=matchMedia('(pointer:coarse)').matches;
 const portrait=phone.matches ? touch||innerWidth<=700 : touch&&innerHeight<=540;
 const video=document.createElement('video');
 video.controls=true;
 video.playsInline=true;
 video.setAttribute('aria-label','HourInk 产品短片');
 video.poster=portrait?'assets/brand-in-portrait.jpg':'assets/brand-in.jpg?v=09';
 video.src=portrait?'assets/film-portrait.mp4':'assets/film.mp4?v=09';
 preview.dataset.format=portrait?'portrait':'landscape';
 media.replaceChildren(video);
 showMedia('HourInk · 产品短片','film');
 video.play().catch(()=>{});
};
const demoOrigin=location.protocol==='file:'?'*':location.origin;
const sampleThemes=['d','a','b','c'];
function sendSample(payload){
 $('#media iframe')?.contentWindow?.postMessage(payload,demoOrigin);
}
function markSample(id){
 all('#media [data-v]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v===id)));
}
$('#try-demo').onclick=()=>{
 const key=sampleThemes[lastStep]||'d';
 media.innerHTML='<div class="choices">'+sampleThemes.map((id,i)=>'<button data-v="'+id+'">'+data[i*2][1]+'</button>').join('')+'</div><iframe title="HourInk 示例界面"></iframe>';
 const sample=$('#media iframe');
 sample.addEventListener('load',()=>sendSample({hourInkPaused:reduced.matches}));
 all('.choices button').forEach(b=>b.onclick=()=>{
   markSample(b.dataset.v);
   sendSample({hourInkView:b.dataset.v});
 });
 markSample(key);
 sample.src='demo/index.html?demo&system&v='+key;
 showMedia('在线体验 · 示例数据','demo');
};
window.addEventListener('message',e=>{
 const sample=$('#media iframe');
 if(!sample||e.source!==sample.contentWindow||e.origin!==location.origin)return;
 if(sampleThemes.includes(e.data?.hourInkView))markSample(e.data.hourInkView);
});
reduced.addEventListener('change',()=>sendSample({hourInkPaused:reduced.matches}));
preview.addEventListener('close',()=>{
 const v=$('#media video');
 if(v){v.pause();v.removeAttribute('src');v.load()}
 delete preview.dataset.format;
 media.replaceChildren();
});
function followLink(){
 if(location.hash==='#views')go(1.5);
 if(location.hash==='#faq'||location.hash==='#local'){
   showInfo();
   const topic=all('.faq details')[location.hash==='#local'?3:0];
   topic.open=true;
   topic.querySelector('summary').focus();
 }
}
window.addEventListener('hashchange',followLink);
window.addEventListener('keydown',e=>{
 if($('dialog[open]')||e.ctrlKey||e.altKey||e.metaKey)return;
 if(e.key.startsWith('Arrow')){e.preventDefault();travel(['ArrowRight','ArrowDown'].includes(e.key)?1:-1)}else if(['PageDown','PageUp','End','Home',' '].includes(e.key)){interrupt()}
});
window.addEventListener('scroll',listen,{passive:true});
window.addEventListener('resize',()=>{cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(resize)});
reduced.addEventListener('change',()=>{if(reduced.matches){
   interrupt();
   [open,frame,end,notes,story].forEach(el=>{el.style.transform='';el.getAnimations().forEach(a=>a.cancel())});
   swapShot(shot,-1,1,false);
 }resize()});
noiseRaster();$('.stars').innerHTML=Array.from({length:280},(_,i)=>{
 const r=.5+1.9*(rnd()**4);
 return '<i class="'+(i%19?'':'glow')+'" style="top:'+rnd()*78+'%;left:'+rnd()*100+'%;width:'+r+'px;height:'+r+'px;opacity:'+(rnd()*.68+.3)+';animation-delay:-'+(i%11)+'s"></i>'
}).join('');
resize();document.fonts.ready.then(resize)
followLink();
