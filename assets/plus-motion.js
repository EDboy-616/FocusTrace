(()=>{
'use strict';
const $=q=>document.querySelector(q);
const host=$('.a-hero'), glass=$('.hero-stage'), ribbon=$('#silk');
const track=$('#dial'), flight=$('#flight'), field=$('.celestial');
const ink=track.getContext('2d'),pen=flight.getContext('2d');
const motion=matchMedia('(prefers-reduced-motion: reduce)'),fine=matchMedia('(pointer: fine)');
const {PI,cos,sin,min,max,abs,round}=Math,rad=PI/180;
const clamp=x=>min(1,max(0,x)),ease=x=>{x=clamp(x);return x*x*(3-2*x)};
let W,H,Y,R,V,lean,cy,cx,scale,dpr,phone,gate,raf,last=0,time=0;
let paused=false,visible=true,dx=0,dy=0,mx=0,my=0,focus=-1;
const points=[
 {at:232,app:'WPS 文字',letter:'W',span:'09:10 – 10:24',shade:'#225bfa',tint:'#60c5ff'},
 {at:311,app:'Microsoft Edge',letter:'E',span:'14:00 – 14:56',shade:'#1569e5',tint:'#48e2ce'},
 {at:393.75,app:'PotPlayer',letter:'P',span:'20:00 – 20:30',shade:'#754ce9',tint:'#dbacff'}
];
const planets=points.map((p,i)=>{
 const b=document.createElement('button');b.className='planet';b.style.setProperty('--color',p.shade);b.style.setProperty('--light',p.tint);
 b.setAttribute('aria-expanded','false');b.setAttribute('aria-label',p.app+' 示例记录 '+p.span);
 b.innerHTML='<span class="peek" aria-hidden="true"><b>'+p.letter+'</b><span><strong>'+p.app+'</strong><small>'+p.span+'</small></span></span>';
 b.addEventListener('click',()=>select(focus===i?-1:i));$('.planets').append(b);return b
});
function select(i){
 focus=i;planets.forEach((b,j)=>{b.classList.toggle('active',j===i);b.setAttribute('aria-expanded',String(j===i))})
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.planet'))select(-1)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')select(-1)});
function pos(a,p=0){
 a*=rad;
 const c=cos(a),s=sin(a);
 const x=cx+(R+p*scale)*c,y=cy+(V+p*scale*.86)*s-lean*c;
 return [x,y]
}
function path(c,a,b,r=0,off=0){
 c.beginPath();
 const n=Math.ceil(abs(b-a)/1.2);
 for(let i=0;i<=n;i++){
  const t=a+(b-a)*i/n,[x,y]=pos(t,r);
  c.lineTo(x,y+off)
 }
}
function arc(c,a,b,r,co,w,off=0){
 path(c,a,b,r,off);c.strokeStyle=co;c.lineWidth=w*scale;c.stroke()
}
function star(c,x,y,r,color,spread=3){
 c.save();c.translate(x,y);
 const fog=c.createRadialGradient(0,0,r*.14,0,0,r*spread);
 fog.addColorStop(0,color+'f4');fog.addColorStop(.3,color+'65');fog.addColorStop(1,color+'00');
 c.fillStyle=fog;c.fillRect(-r*spread,-r*spread,2*r*spread,2*r*spread);
 c.fillStyle='#fff';c.beginPath();c.moveTo(0,-r);
 for(let i=0;i<4;i++){c.quadraticCurveTo(r*.075,-r*.075,r,0);c.rotate(PI/2)}
 c.closePath();c.fill();c.restore()
}
function dot(c,x,y,r,color){
 c.beginPath();c.arc(x,y,r,0,2*PI);c.fillStyle=color;c.fill()
}
function alpha(x){return ease((abs(x-cx)-gate)/max(56,R*(phone?.26:.31)))}
function draw(){
 const c=ink;c.clearRect(0,0,W,H);c.lineCap='round';
 let salt=4807;
 const rand=()=>((salt=(Math.imul(salt,1664525)+1013904223)>>>0)/4294967296);
 for(let side of [0,1]){
  const a=side?270:107,b=side?440:270;
  const line=c.createLinearGradient(0,Y-290,0,Y+V*1.2);
  line.addColorStop(0,'#63b7ff');line.addColorStop(.36,side?'#909fff':'#55affe');line.addColorStop(.7,side?'#435bff':'#2276ff');line.addColorStop(1,'#95a8ff');
  c.save();c.shadowColor=side?'#7183ffb0':'#409dff99';c.shadowBlur=15*scale*dpr;
  arc(c,a,b,0,'#fff9',13.5);c.restore();
  arc(c,a,b,0,'#ffffffeb',13);
  c.globalAlpha=.6;arc(c,a,b,0,line,11);c.globalAlpha=1;
  arc(c,a,b,1.6,'#ffffffa0',7);
  arc(c,a,b,-1,'#ffffff83',3);
  arc(c,a,b,2,'#ffffffae',1.3);
  arc(c,a,b,6.9,'#638eff6e',.8);
  arc(c,a,b,-8,'#89baff8a',1.1);
  arc(c,a,b,-13,'#ffffffde',1);
  arc(c,a,b,33,'#ffffffbc',1.6);
  arc(c,a,b,34,'#73b0ff72',.75);
  arc(c,a,b,42,'#ffffff8c',1);
  arc(c,a,b,62,'#ffffffae',1.15);
  arc(c,a,b,64,'#7b9aff5b',.72);
  arc(c,a,b,95,'#ffffffa0',.9);
  arc(c,a,b,-51,'#ffffffa5',1.4);
  arc(c,a,b,-78,'#84b6ff5b',.85);
  for(let j=0;j<12;j++)arc(c,a,b,45+1.14*j,'#ffffff46',.55);
 }
 // Small calibrated ticks follow the projected 24-hour dial.
 for(let i=82;i<=338;i++){
  const a=i*1.25,major=i%12===0,mid=i%3===0;
  const u=pos(a,11),v=pos(a,major?29:mid?24:19);
  c.beginPath();c.moveTo(...u);c.lineTo(...v);c.lineWidth=scale*(major?2.2:mid?1.2:1);
  c.strokeStyle=major?'#3069eea6':mid?'#5087f98c':'#527ce651';c.stroke();
 }
 for(let i of [9,15,18,6]){
  if(phone)continue;
  const [x,y]=pos(90+i*15,52);
  if(x<17||x>W-17)continue;
  const f=13*scale;c.fillStyle='#3664b6';c.font='600 '+f+'px Segoe UI, sans-serif';c.textAlign='center';c.textBaseline='middle';
  dot(c,x,y,15*scale,'#ffffffcb');c.fillStyle='#4874c4';c.fillText(String(i).padStart(2,'0'),x,y)
 }
 const lines=[[129,190,'#6496ff'],[191.5,222,'#227eff'],[222.8,251,'#3fbffc'],[286,325,'#6174ff'],[326,367,'#4a73fc'],[368,414,'#9684fe']];
 for(const [a,b,tint] of lines){
  arc(c,a,b,0,tint+'83',8);
  arc(c,a,b,-2,tint+'a0',3.7);
  arc(c,a,b,.75,'#ffffffc2',2.8);
  arc(c,a,b,3,tint+'6c',2);
  arc(c,a,b,4.4,'#ffffffe1',1);
 }
 for(let i=0;i<(phone?115:290);i++){
  const a=110+rand()*315,r=rand()*219-94,[x,y]=pos(a,r);
  c.globalAlpha=.25+rand()*.75;dot(c,x,y,scale*(rand()*1.55+.45),rand()>.27?'#fff':'#74a1ff')
 }
 c.globalAlpha=1;
 // The white space around the headline stays clear at all sizes.
 const mask=c.createLinearGradient(0,0,W,0);
 const p=gate/W,d=max(56,R*(phone?.26:.31))/W;
 mask.addColorStop(0,'#000');mask.addColorStop(max(0,.5-p-d),'#000');mask.addColorStop(.5-p,'#0000');mask.addColorStop(.5+p,'#0000');mask.addColorStop(min(1,.5+p+d),'#000');mask.addColorStop(1,'#000');
 c.globalCompositeOperation='destination-in';c.fillStyle=mask;c.fillRect(0,0,W,H);c.globalCompositeOperation='source-over';
}
const travelers=[
 [148,251,0,0.51,6.1,'#156cff',11],
 [241,134,62,.15,7.6,'#579dff',7],
 [283,408,0,.48,7.3,'#5b61ff',11.5],
 [404,282,34,.12,6.3,'#7788ff',7],
 [147,245,-51,.44,5.6,'#1997ff',6],
 [294,422,-51,.48,6.2,'#6677ff',6]
];
function dynamic(t){
 const c=pen;c.clearRect(0,0,W,H);
 for(let [a,b,r,phase,dur,tint,size] of travelers){
  const v=(phase+t/dur)%1,k=a+(b-a)*v,[x,y]=pos(k,r);
  if(x<-110||x>W+110)continue;
  const life=ease(v*7)*ease((1-v)*7),sign=Math.sign(a-b);
  let val=life*alpha(x);
  c.lineCap='butt';
  for(let j=0;j<22;j++){
    let angle=k+j*.77*sign,[tx,ty]=pos(angle,r),[nx,ny]=pos(angle+.8*sign,r);
    c.globalAlpha=life*alpha(tx)*((1-j/22)**2);
    if(c.globalAlpha<.01)continue;
    c.beginPath();c.moveTo(tx,ty);c.lineTo(nx,ny);c.strokeStyle=tint+'65';c.lineWidth=(size-.16*j)*scale;c.stroke();
    c.strokeStyle='white';c.lineWidth=(size*.34-.065*j)*scale;c.stroke()
  }
  c.globalAlpha=val;
  star(c,x,y,scale*size*(1+.1*cos(7*t)),tint,3.4)
 }
 for(let n=0;n<24;n++){
  const a=n%2===0?157+(n*23.81)%88:295+(n*17.7)%103;
  let [x,y]=pos(a,-90+(n*104.5)%235);
  const l=.5+.5*sin(t*1.75+n*7.6);
  c.globalAlpha=(.28+.72*l)*alpha(x);
  star(c,x,y,scale*((n%4===0?5.8:2.8)+l*2.9),n%3===0?'#65b9ff':'#95b3ff',2.35)
 }
 c.globalAlpha=1;
}
function resize(){
 if(!host.clientWidth)return;
 W=host.clientWidth;Y=glass.offsetTop;phone=W<=760;
 R=phone?W*.492:min(W*.454,glass.offsetWidth*.5+max(168,min(280,(W-1100)*.295)));cx=W/2;
 scale=phone?min(1,W/536):min(1.26,max(.74,W/1440));V=phone?min(190,W*.265):min(396,R*.542);
 cy=Y+(phone?V*.19:V*.34);lean=phone?V*.15:V*.168;
 gate=phone?W*.24:min(W*.276,max(235,min(362,W*.22)));
 H=min(host.offsetHeight,Math.ceil(cy+V+143));
 dpr=min(2,devicePixelRatio||1);
 for(let c of [ink,pen]){
   const e=c.canvas,k=c===ink?min(2,max(1.36,dpr)):min(1.5,dpr);
   e.width=round(W*k);e.height=round(H*k);e.style.width=W+'px';e.style.height=H+'px';
   c.setTransform(k,0,0,k,0,0)
 }
 planets.forEach((b,i)=>{
  const [x,y]=pos(i===0&&W<1120?229:i===1&&W<1120?313:points[i].at);b.style.left=x+'px';b.style.top=y+'px';
  b.hidden=phone||x<85||x>W-85||(y>Y-32&&abs(x-cx)<glass.offsetWidth/2+24)||(abs(x-cx)<225);
  b.style.display=b.hidden?'none':'grid'
 });
 draw();dynamic(time)
}
function update(t){
 if(!last)last=t;
 if(t-last>=1000/45-1){
  const dt=min(.055,(t-last)*.001);last=t;time+=dt;
  dx+=(mx-dx)*dt*3.4;dy+=(my-dy)*dt*3.4;
  ribbon.style.transform='translate3d('+(dx*19+sin(time*.69)*7)+'px,'+(dy*13+sin(time*.99)*9)+'px,0)';
  let tr='translate3d('+(dx*7)+'px,'+(dy*6)+'px,0)';
  field.style.transform=tr;$('.planets').style.transform=tr;
  dynamic(time)
 }
 raf=requestAnimationFrame(update)
}
function play(){
 cancelAnimationFrame(raf);last=0;
 const reduced=paused||motion.matches,still=reduced||document.documentElement.hasAttribute('data-site-modal');
 host.classList.toggle('paused',still);document.documentElement.classList.toggle('still',reduced);
 if(!still&&visible&&!document.hidden)raf=requestAnimationFrame(update)
}
host.addEventListener('pointermove',e=>{if(!fine.matches||motion.matches)return;mx=e.clientX/W-.5;my=e.clientY/innerHeight-.5},{passive:true});
host.addEventListener('pointerleave',()=>{mx=my=0});
$('.motion').onclick=e=>{paused=!paused;const b=e.currentTarget;b.title=paused?'播放动效':'暂停动效';b.setAttribute('aria-label',b.title);play()};
new IntersectionObserver(([s])=>{visible=s.isIntersecting;play()}).observe(host);
new ResizeObserver(resize).observe(host);
new MutationObserver(play).observe(document.documentElement,{attributes:true,attributeFilter:['data-site-modal']});
document.addEventListener('visibilitychange',play);motion.addEventListener('change',play);
resize();play();
})();


