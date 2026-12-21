// 玻璃棱片。局部坐标原点在画布左侧中点，时间单位为秒。
function drawPrism(ctx, w, h, t, flow, gap, dark) {
  const count = 2 * Math.round(Math.min(30, Math.max(10, w / (h * .29))));
  const step = .92 * w / count;
  const height = Math.min(h * .75, w * .19);
  const sweep = t * 1.46;
  const violet = dark ? '#a580ff' : '#6b29e0';
  const blue = dark ? '#558cff' : '#2742d0';
  const rose = dark ? '#ffb3ee' : '#ef83dd';
  const ice = dark ? '#e7f6ff' : '#8bc2ff';
  const strength = flow * (1-gap);

  // 两侧用同一连续相位驱动，玻璃的宽面与棱边随扭转交替露出。
  for (let i = 0; i < count; i++) {
    const u = (i+.5) * 2/count - 1;
    const side = Math.sign(u);
    const a = Math.abs(u);
    const taper = 1-u*u;
    const phase = Math.sqrt(u*u+.06) * 9.8 + u * 1.9 - sweep;
    const twist = Math.sin(phase);
    const face = Math.cos(phase);
    const light = (.5+.5*Math.cos(a*8.5+sweep*1.45+side*.56))**5;
    const x = w/2 + step*count/2*(u + side*gap*.21*(1-a));
    const y = height*.045*taper*strength*Math.sin(u*6+sweep);
    const len = height * (.15+.85*taper) * (.62+.38*strength)
      * (.94+.06*Math.sin(3*u-t*.95) - .12*strength*twist*twist);
    const lean = .27 + strength*.41*twist;
    const dy = .5*len*Math.cos(lean);
    const dx = .5*len*Math.sin(lean);
    const width = step*(1.42+strength*.52*face)*(1-.2*gap);
    const slant = Math.min(.5*len,width*(.32-.23*twist*strength));
    const shine = .18+.82*light*strength;
    const gradient = ctx.createLinearGradient(x+dx, y-dy, x-dx, y+dy);
    gradient.addColorStop(0,ice);
    gradient.addColorStop(.18,blue);
    gradient.addColorStop(.54+.14*face,violet);
    gradient.addColorStop(.94,rose);
    gradient.addColorStop(1,violet);
    ctx.globalAlpha = (.47+.4*shine) * (.07+.93*Math.sqrt(taper)) * (1-.46*gap);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(x+dx-width/2, y-dy+slant/2);
    ctx.lineTo(x+dx+width/2, y-dy-slant/2);
    ctx.lineTo(x-dx+width/2, y+dy-slant/2);
    ctx.lineTo(x-dx-width/2, y+dy+slant/2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = ice;
    ctx.globalAlpha *= .28 + light*strength*.39;
    ctx.beginPath();
    ctx.moveTo(x+dx+width/2, y-dy-slant/2);
    ctx.lineTo(x-dx+width/2, y+dy-slant/2);
    ctx.lineTo(x-dx-width/2, y+dy+slant/2);
    ctx.closePath();
    ctx.fill();
    // 反光与片面扭转相向传播，光带掠过时露出第二道窄棱。
    ctx.strokeStyle = '#ffffff';
    if (light*strength>.02) {
      ctx.lineWidth = width*.24;
      ctx.globalAlpha = .67*light*strength*taper;
      ctx.beginPath();
      ctx.moveTo(x+dx, y-dy);
      ctx.lineTo(x-dx+width*.33, y+dy-slant*.33);
      ctx.stroke();
    }
    ctx.globalAlpha = (.29+.68*shine) * (1-.5*gap) * Math.sqrt(taper);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x+dx-width/2, y-dy+slant/2);
    ctx.lineTo(x+dx+width/2, y-dy-slant/2);
    ctx.lineTo(x-dx+width/2, y+dy-slant/2);
    ctx.stroke();
  }
}
