'use strict';

// J · 双鲤。两尾鱼在水面下沿同一圈游动，断开时各自绕行。
function drawKoi(ctx, w, h, t, flow, gap, dark) {
  const tau = 2*Math.PI, {sin,cos,min,max} = Math;
  const length = min(1.06*h, .32*w, 160)*(1-.1*gap);
  const radius = min(.221*h, .071*w);
  const run = w*(.785-.52*gap)-2*radius;
  const lap = 2*run + tau*radius;
  const water = dark ? '#7de0f1' : '#258b9e';
  const wave = (x,y,r,a) => {
    ctx.beginPath();
    ctx.ellipse(x,y,r,.45*r,-.17,0,tau);
    ctx.strokeStyle = water;
    ctx.globalAlpha = a;
    ctx.lineWidth = .8;
    ctx.stroke();
  };
  ctx.save();
  for (let i=0;i<16;i++) {
    const p = (t*.14+i*.382)%1;
    const x = w*(.04+.92*(i*.618%1))+5*cos(t+i);
    const y = h*(.355*sin(14.92*i+.7)-.035*p);
    const a = sin(p*Math.PI)*(1-gap);
    wave(x,y,h*(.015+.185*p),.17*a);
    wave(x,y,h*(.007+.075*p),.26*a);
  }
  ctx.globalAlpha = 1;
  for (const side of [-1,1]) {
    const vermilion = side===-1;
    const phase = t*4.8 + 2.3*side;
    const center = w*(.5 + side*.26*gap);
    const head = (t/13 + (vermilion ? .116 : .655))*lap;
    const scale = length/100;
    ctx.save();
    ctx.translate(center,0);
    ctx.scale(scale,scale);
    // 按从吻端到尾尖的弧长取样，转弯先传到鱼身，再传到尾鳍。
    function point(u,v) {
      let s = (head-u*scale)%lap;
      if (s<0) s+=lap;
      const dir = s<lap/2 ? 1 : -1;
      if (dir<0) s-=lap/2;
      const angle = max(0,s-run)/radius;
      const swing = (.7+.3*flow)*(1+min(u,100)**2*.00085)*sin(phase-u*.071);
      const r = radius-(v+swing)*scale;
      return [dir*((min(run,s)-run/2)+sin(angle)*r)/scale,-dir*r*cos(angle)/scale];
    }
    function shape(x,y,...curves) {
      const path = new Path2D();
      path.moveTo(...point(x,y));
      for (let i=0;i<curves.length;i+=6) {
        path.bezierCurveTo(...point(curves[i],curves[i+1]),...point(curves[i+2],curves[i+3]),
          ...point(curves[i+4],curves[i+5]));
      }
      return path;
    }
    function fill(path,col,a=1) {
      ctx.fillStyle = col; ctx.globalAlpha = a; ctx.fill(path);
    }
    function stroke(path,col,a,width) {
      ctx.lineWidth = width; ctx.strokeStyle = col; ctx.globalAlpha = a; ctx.stroke(path);
    }
    function spot(u,v,r,col,a=1) {
      const path = new Path2D();
      path.arc(...point(u,v),r,0,tau);
      fill(path,col,a);
    }
    const fin = vermilion ? '#ff9b6a' : dark ? '#60cdd1' : '#358496';
    const outline = vermilion ? '#cd582b' : '#19697c';
    const pigment = vermilion ? '#ea491f' : '#edac45';
    const light = vermilion ? '#ff8a27' : '#ffe087';
    // 细小的尾流沿鱼身走过的弧线向后散开，避免两尾鱼相遇时出现贯穿画面的实线。
    for (const d of [-1,1]) {
      const a = point(29,d*12), b = point(115,d*18);
      const fade = ctx.createLinearGradient(...a,...b);
      const ink = dark ? '122,223,237' : '41,151,170';
      fade.addColorStop(0,`rgba(${ink},0)`);
      fade.addColorStop(.35,`rgba(${ink},.35)`);
      fade.addColorStop(1,`rgba(${ink},0)`);
      const wake = new Path2D();
      wake.moveTo(...a);
      let p0 = a;
      for (let u=34;u<=114;u+=5) {
        const p1 = point(u,d*(12+(u-29)*.065));
        wake.quadraticCurveTo(...p0,(p0[0]+p1[0])/2,(p0[1]+p1[1])/2);
        p0 = p1;
      }
      stroke(wake,fade,.8,.9);
      for (let j=0;j<4;j++) {
        const p=(t*.23+.21*j+.19*d+1)%1;
        spot(46+p*62,d*(14+3*sin(j*3+p*5)),.8+.5*cos(j*5),water,.5*sin(Math.PI*p));
      }
    }
    const body = shape(0,0, 0,-5,7,-9,16,-10, 31,-12,43,-7,53,-4,
      59,-2.2,64,-2,68,-2, 69,-1,69,1,68,2, 64,2,59,2.2,53,4,
      43,7,31,12,16,10, 7,9,0,5,0,0);
    ctx.save();
    ctx.translate(1.5,4);
    fill(body,'#07546b',.14);
    ctx.restore();
    for (const d of [-1,1]) {
      const spread = d*(11+1.9*sin(phase-4.3));
      const tail = shape(62,0, 71,d*3,74,spread,85,spread,
        92,spread,98,d*7,101,d*5, 93,d*6,89,d*2,80,0, 74,-d,70,-d,62,0);
      fill(tail,fin,.56);
      stroke(tail,outline,.26,.55);
      ctx.save();
      ctx.clip(tail);
      for(let i=1;i<5;i++) {
        const v=spread*i/5;
        stroke(shape(66,0, 76,v*.7,79,v*1.26,93,v*.73),'#fff8df',.52,.6);
      }
      ctx.restore();
      const f = d*(17.5+1.7*sin(phase*.5));
      const wing = shape(16,7*d, 19,10*d,23,f,31,f, 39,f,36,12*d,28,d*7, 25,d*5,21,d*5,16,d*7);
      fill(wing,fin,.64);
      stroke(wing,outline,.3,.6);
      for(let i=1;i<=3;i++)
        stroke(shape(20,d*8, 22+i,d*10,25+i*2,d*14,28+2*i,f-d*i),'#fffbef',.62,.65);
      fill(shape(40,5*d, 41,8*d,48,13*d,52,11*d, 54,9*d,49,6*d,45,4*d),fin,.55);
    }
    const silk = ctx.createLinearGradient(...point(3,0),...point(64,0));
    silk.addColorStop(0,vermilion?'#fff6e3':'#103e54');
    silk.addColorStop(.5,vermilion?'#ffe8d4':'#147487');
    silk.addColorStop(1,vermilion?'#ffd9b7':'#53b5b2');
    fill(body,silk);
    stroke(body,vermilion?'#dd9968':'#61bfd4',.7,.7);
    ctx.save();
    ctx.clip(body);
    fill(shape(1,-2, 4,-8,9,-9,14,-5, 18,-3,10,0,14,3,
      10,8,4,6,4,2, 4,1,0,1,1,-2),pigment);
    fill(shape(17,9, 24,5,19,2,23,-1, 25,-4,23,-8,21,-11,
      28,-13,36,-10,37,-7, 41,-1,32,-2,33,2, 34,8,26,11,17,9),pigment);
    fill(shape(40,0, 42,-2,47,-1,48,-6, 53,-5,59,-3,56,1,
      54,5,50,2,46,6, 42,6,38,3,40,0),pigment);
    for (const [x,y,r] of [[16,-7,2.8],[23,-4,3.7],[29,6,2],[38,-4,2.5],[53,2,2.6],[61,-2,1.5]])
      spot(x,y,r,light,.94);
    stroke(shape(4,-1, 18,-6,37,-4,55,-1),'#fffde9',.39,1.5);
    stroke(shape(23,1, 30,2,42,1,54,0),'#4c342a',.25,1);
    for (let i=0;i<14;i++) spot(16+i*2.5,5*sin(i*2.4),.8,'#fff5c5',.62);
    ctx.restore();
    for (const d of [-1,1]) {
      spot(8,d*7,1.38,'#122e3a');
      spot(7.7,d*7,.5,'#fff');
      stroke(shape(3,d*3, 1,d*5,2,d*7,4,d*8),outline,.68,.65);
    }
    ctx.restore();
  }
  ctx.restore();
}
