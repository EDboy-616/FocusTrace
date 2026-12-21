'use strict';

// 动效试稿共享同一时钟。所有位置都由秒数确定，预览缩放时保留当前相位。
const TAU = Math.PI * 2;
const cap = x => Math.max(0,Math.min(1,x));
const unit = x => x-Math.floor(x);

function disc(c,x,y,r,paint,alpha=1) {
  c.beginPath();
  c.arc(x,y,r,0,TAU);
  c.globalAlpha = alpha;
  c.fillStyle = paint;
  c.fill();
}
function shine(c,x,y,r,color,alpha) {
  const g = c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);
  g.addColorStop(1,color+'00');
  disc(c,x,y,r,g,alpha);
}
function lens(c,x,y,r,color,alpha) {
  shine(c,x,y,r*1.7,color,alpha*.25);
  c.beginPath();
  c.moveTo(x-r,y);
  for (const [u,v] of [[0,-1],[1,0],[0,1],[-1,0]]) c.quadraticCurveTo(x,y,x+r*u,y+r*v);
  c.fillStyle=color;
  c.globalAlpha=alpha;
  c.fill();
}

// G · 多个紧支撑的球形场。对等值面求梯度，融合处的高光也随轮廓连续流动。
const droplets = new WeakMap();
function drawAmber(c,w,h,t,flow,gap,dark) {
  const scale = Math.min(devicePixelRatio,1.65,810/w,160/h);
  const W = Math.round(w*scale), H = Math.round(h*scale);
  let buffer = droplets.get(c);
  if (!buffer || buffer.W!==W || buffer.H!==H) {
    const bitmap=document.createElement('canvas');
    bitmap.width=W;
    bitmap.height=H;
    const ctx=bitmap.getContext('2d');
    buffer={W,H,bitmap,ctx,image:ctx.createImageData(W,H),field:new Float32Array(W*H)};
    droplets.set(c,buffer);
  }
  const {bitmap,ctx,image,field} = buffer;
  image.data.fill(0);
  field.fill(0);
  const radius=Math.min(.345*H,.095*W)*(.75+.25*flow);
  const stretch=Math.max(1,Math.min(1.85,.31*W/H));
  const split = u => u + Math.tanh((u-.5)*10)*.088*gap;
  function sphere(u,y,size) {
    const cx=W*split(u), cy=H/2+y*radius;
    const r=radius*size*1.58;
    if (r<.5) return;
    const rx=r*(1+(stretch-1)*cap((size-.1)/.18));
    const left=Math.max(0,Math.floor(cx-rx)), right=Math.min(W,Math.ceil(cx+rx));
    const bottom=Math.min(H,Math.ceil(cy+r));
    const inv=1/(r*r), invX=1/(rx*rx);
    for (let j=Math.max(0,Math.floor(cy-r));j<bottom;j++) {
      const row=1-(j-cy)*(j-cy)*inv;
      for (let i=left;i<right;i++) {
        const d=row-(i-cx)*(i-cx)*invX;
        if (d>0) field[j*W+i]+=d*d*d;
      }
    }
  }
  for (let i=0;i<5;i++) {
    const a=t*1.6-i*1.5;
    const u=.152+.174*i+.066*Math.sin(a*.93);
    const size=(.43+.37*Math.sin(Math.PI*i/4)+.16*Math.sin(a))*(i===2?1-gap:1);
    sphere(u,.32*Math.sin(a*.78),size);
  }
  for (let i=0;i<4;i++) {
    const a=unit(t/6.4+i*.25);
    const u=i%2 ? a : 1-a;
    sphere(u,.36*Math.sin(TAU*a+i*2),(.28+.14*Math.cos(2*TAU*a))*Math.sin(Math.PI*a)*(1-gap));
  }
  for (let i=0;i<8;i++) {
    const a=t*.9+i*4.1;
    sphere(.092+i*.116+.024*Math.sin(a),.89*Math.sin(a*.7),.079+.055*Math.cos(2*a));
  }
  const px=image.data;
  for (let p=W+1;p<field.length-W-1;p++) {
    const m=field[p];
    if (m<.17) continue;
    const dx=field[p-1]-field[p+1], dy=field[p-W]-field[p+W];
    const mag=Math.sqrt(dx*dx+dy*dy);
    const strength=Math.sqrt(cap(1-Math.cbrt(m))/.4);
    const nx=dx*strength/(mag+.0001), ny=dy*strength/(mag+.0001);
    const nz=Math.sqrt(cap(1-nx*nx-ny*ny));
    const shine=cap(.86*nz-.36*nx-.36*ny);
    const glint=shine**50 + .36*shine**8;
    const caustic=cap(.68*ny+.68*nz+.27*nx)**11;
    const rim=(1-nz)**2;
    const lit=.5+.5*Math.sin((p%W)*6/W-t*.76);
    px[4*p]=249+caustic*45+glint*80-40*rim;
    px[4*p+1]=73+54*ny+59*lit+58*rim+98*caustic+215*glint;
    px[4*p+2]=24+27*lit+54*rim+48*caustic+225*glint;
    px[4*p+3]=255*cap((m-.216)/(mag*.62+.001)+.5);
  }
  ctx.putImageData(image,0,0);
  shine(c,w*.5,0,h*.49,'#ff9437',dark?.16:.09);
  c.globalAlpha=1;
  c.drawImage(bitmap,0,-h/2,w,h);
}

// H · 双层轨道穿过球体前后。按景深拆成两次绘制，行星可以遮挡背面的卫星。
function drawRings(c,w,h,t,flow,gap,dark) {
  const mint = dark ? '#5cffe6' : '#00ab91';
  const teal = dark ? '#77d7ff' : '#08678c';
  const gold = dark ? '#ffe9a9' : '#f39d36';
  const s=Math.min(1.6,h/96,w/290);
  function pearl(x,y,r,bright,base) {
    const grad=c.createRadialGradient(x-r*.35,y-r*.47,r*.04,x,y,r);
    for (const [offset,tone] of [[0,'#ffffff'],[.23,bright],[.72,base],[.94,'#095678'],[1,'#69ebd5']])
      grad.addColorStop(offset,tone);
    disc(c,x,y,r,grad);
    disc(c,x-r*.36,y-r*.4,r*.13,'white',.74);
  }
  function system(cx,width,size,direction) {
    c.save();
    c.translate(cx,0);
    const core=size*(.232+.018*Math.sin(t*1.6));
    const colors=[mint,teal,mint];
    const paths=[];
    shine(c,0,0,size*.54,mint,dark?.21:.15);
    for (let i=0;i<3;i++) {
      const a=[.43,.318,.23][i]*width;
      const b=size*(.12+.064*i+.032*Math.sin(t*.82+i));
      const tilt=size*([.12,-.21,.19][i]+.062*Math.sin(.69*t+i*2))*(.56+.44*flow);
      const speed=direction*[.71,-.92,1.24][i];
      const satellite=unit((speed*t+[.55,2.8,4.25][i])/TAU)*TAU;
      const point=angle=>[a*Math.cos(angle),b*Math.sin(angle)+tilt*Math.cos(angle)];
      paths.push({point,satellite,color:colors[i]});
    }
    for (const front of [false,true]) {
      if (front) {
        pearl(0,0,core,'#adffeb','#0cbaa3');
        c.save();
        c.beginPath(); c.arc(0,0,core,0,TAU); c.clip();
        c.rotate(-.32+.24*Math.sin(t*.6));
        for (let i=0;i<4;i++) {
          const y=core*(i*.31-.5+.15*Math.cos(t+i));
          c.beginPath();
          c.moveTo(-core,y-.4*core);
          c.quadraticCurveTo(.15*core,y+.5*core,core,y-.3*core);
          c.strokeStyle='#d3fff9';
          c.lineWidth=i===2?core*.18:core*.06;
          c.globalAlpha=.32;
          c.stroke();
        }
        c.restore();
      }
      paths.forEach(({point,satellite,color},i)=>{
        c.beginPath();
        for (let j=0;j<=76;j++) c.lineTo(...point((front?0:Math.PI)+Math.PI*j/76));
        c.strokeStyle=color;
        c.lineWidth=(front?1.3:.93)*Math.max(.8,s);
        c.globalAlpha=front?.78:.46;
        c.stroke();
        if (front!==(Math.sin(satellite)>=0)) return;
        const [x,y]=point(satellite);
        const r=(front?4.7:3.2)*Math.max(.65,s)*(1-gap*.23);
        const tint=i===1?gold:color;
        shine(c,x,y,r*3.4,tint,.39);
        disc(c,x,y,r,tint);
        disc(c,x-r*.24,y-r*.23,r*.34,'white',.77);
      });
    }
    c.restore();
  }
  for (let i=0;i<36;i++) {
    const x=unit(.618*i+.07), y=Math.sin(i*15+t*.55)*h*.34;
    const flicker=.5+.5*Math.cos(t*1.65+i*2);
    if (i%9===1) lens(c,x*w,y,4*s,teal,.34+.5*flicker);
    else disc(c,x*w,y,.84*s,mint,.25+.46*flicker);
  }
  const size=Math.min(h*.91,w*.34);
  system(w*(.5-gap*.26),w*(1-gap*.54),size*(1-.3*gap),1);
  if (gap>.001) system(w*(.5+gap*.26),w*.46*gap,size*.7*gap,-1);
}

// I · 连续的双面缎带。投影后的上下边相交时换面，细密的纵向纹理跟随扭转。
function drawSilk(c,w,h,t,flow,gap,dark) {
  const A=Math.min(h*.46,w*.145)*(.52+.48*flow);
  const steps=Math.ceil(w/2.5);
  const colors=dark ? ['#ad7dff','#ff68c4','#ff9394','#ffc982'] : ['#6f34cd','#d61d8b','#f04b77','#ff9955'];
  function ribbon(origin,width,phase,direction) {
    const edge=[], gradient=c.createLinearGradient(origin,0,origin+width,0);
    colors.forEach((v,i)=>gradient.addColorStop(i/3,v));
    for (let i=0;i<=steps;i++) {
      const p=i/steps;
      const env=Math.sin(Math.PI*p)**.68;
      const theta=p*TAU*1.26-phase;
      const twist=theta*1.32+.72*Math.sin(p*TAU-phase*.7)+.9;
      const mid=A*env*(.42*Math.sin(theta)+.095*Math.sin(theta*2+.9));
      const radius=A*(.12+.38*env);
      const dx=radius*.62*Math.sin(twist);
      const dy=radius*Math.cos(twist);
      const x=origin+width*p;
      edge.push([x-dx,mid-dy,x+dx,mid+dy,Math.sin(twist)]);
    }
    const surface=(from,to)=>{
      c.beginPath();
      for (let i=from;i<=to;i++) c.lineTo(edge[i][0],edge[i][1]);
      for (let i=to;i>=from;i--) c.lineTo(edge[i][2],edge[i][3]);
      c.closePath();
    };
    let start=0;
    for (let i=1;i<=steps;i++) {
      if (i!==steps && (edge[i][3]>edge[i][1])===(edge[i-1][3]>edge[i-1][1])) continue;
      const back=edge[i-1][1]>edge[i-1][3];
      surface(start,i);
      c.fillStyle=gradient; c.globalAlpha=1; c.fill();
      const shade=c.createLinearGradient(origin,0,origin+width,0);
      for (let j=0;j<=48;j++) {
        const k=j/48, light=edge[Math.round(k*steps)][4]*direction;
        const specular=Math.max(0,1-1.9*Math.abs(light-.29));
        const glow=.63*specular**2 + .19*(1-light*light);
        const shadow=.34*Math.abs(light)**3+(back?.18:0);
        shade.addColorStop(k,glow>shadow?'rgba(255,242,242,'+(glow-shadow)+')':'rgba(59,5,104,'+(shadow-glow)+')');
      }
      c.fillStyle=shade; c.fill();
      start=i;
    }
    c.lineJoin='round';
    for (let j=0;j<=16;j++) {
      const f=j/16;
      c.beginPath();
      for (const [x,y,u,v] of edge) c.lineTo(x+(u-x)*f,y+(v-y)*f);
      c.strokeStyle='#fff4ef';
      c.globalAlpha=j===0||j===16?.78:j%4===0?.28:.14;
      c.lineWidth=j===0||j===16?1:.65;
      c.stroke();
    }
  }
  c.save();
  c.beginPath();
  const inset=gap*w*.095;
  c.rect(0,-h/2,w/2-inset,h);
  c.rect(w/2+inset,-h/2,w/2-inset,h);
  c.clip();
  ribbon(.04*w,.92*w,.95*t-.42,1);
  c.restore();
}
