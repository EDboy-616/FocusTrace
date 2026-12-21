'use strict';

// 设置栏和动效预览使用同一套星流和时钟。位置、闪烁与色带都以秒为单位。
const syncStardust = (() => {
  const tau = Math.PI*2;
  const cap = x => Math.max(0, Math.min(1, x));
  const unit = x => x-Math.floor(x);
  const smooth = x => x*x*(3-2*x);

  function createClock(initial = 'live') {
    let time = 0, flow = Number(initial === 'live'), gap = Number(initial === 'down');
    return (state,dt,still) => {
      const approach = (x,y) => still ? y : x + Math.sign(y-x)*Math.min(Math.abs(y-x),dt/.55);
      const active = Number(state === 'live'), split = Number(state === 'down');
      flow = approach(flow,active);
      gap = approach(gap,split);
      const speed = state === 'pause' ? flow : .15+.85*flow;
      if (!still) time += dt*speed;
      return {time, flow:smooth(flow), gap:smooth(gap),
        moving:!still && (speed > 0 || flow !== active || gap !== split)};
    };
  }

  // 首尾相连的色带，预先插值，避免每一帧给每颗星单独拼颜色字符串。
  function spectrum(stops) {
    return Array.from({length:stops.length*64}, (_,i) => {
      const j = Math.floor(i/64), a = stops[j], b = stops[(j+1)%stops.length], f = (i%64)/64;
      const blend = shift => Math.round(((a >> shift)&255)*(1-f) + ((b >> shift)&255)*f);
      return '#'+((blend(16)<<16) + (blend(8)<<8) + blend(0)).toString(16).padStart(6,'0');
    });
  }
  let light, dark;

  function glow(c,x,y,r,color,alpha) {
    const g = c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);
    g.addColorStop(1,color+'00');
    c.globalAlpha = alpha;
    c.fillStyle = g;
    c.fillRect(x-r,y-r,2*r,2*r);
  }

  function draw(c,w,h,t,flow,gap,isDark) {
    const scale = Math.min(h/105,w/390,1.45);
    const height = Math.min(h*.42,w*.127) * (.35+.65*flow);
    const count = Math.round(Math.min(740,w*1.45,h*7));
    const palette = isDark
      ? dark ??= spectrum([0x47ffe1,0x4bddff,0x659dff,0x9e82ff,0xdd81ff,0xff70ba,0xff947b,0xffd257,0x83f68c])
      : light ??= spectrum([0x00afa0,0x009be6,0x215aff,0x733bfa,0xc12aed,0xf12782,0xff5d3c,0xf49e06,0x28b455]);
    // 44px 高的同步栏中，极细的星点会被背景吃掉，给小尺寸保留最小半径。
    const radiusBase = .54 + .14*cap((90-h)/46);
    // 主色带平滑折返。两股星尘的颜色略微错开，在交汇处仍能分出层次。
    const drift = .37*Math.sin(.76*t) + .085*Math.sin(.39*t);
    for (let j=0;j<2;j++) {
      const dir = j ? 1 : -1;
      const shift = drift + dir*.032*Math.sin(1.17*t+.7);
      const tint = (p,z=.5) => palette[Math.floor(unit(.86*p-shift+.048*(z-.5))*palette.length)];
      const spine = u => .47*Math.sin(u*tau*1.22 - dir*.8*t + j*1.9) +
        .17*Math.sin(u*tau*2.1 + .78*t + j*2);
      const offset = .5 + .23*Math.sin(.58*t+3*j);
      glow(c,w*offset,spine(offset)*height*.45,h*.37,tint(offset),(isDark ? .17 : .11)*(1-gap));
      for (let i=0;i<count;i++) {
        const z = unit(i*.61803399+.123*j);
        const p = unit(i*.75487766 + dir*t*(.079+.094*z) + j*.5);
        const fade = cap(Math.min(p,1-p)*7)*cap((Math.abs(p-.5)-gap*.095)*16+1-gap);
        if (fade<=0) continue;
        const envelope = Math.sin(Math.PI*p);
        const x = p*w;
        const scatter = Math.sin(i*37.5+.65*t)*Math.cos(i*6.71-t*.39);
        const y = height*(.26+.74*envelope)*(spine(p)+scatter*(.89-z*.79));
        const flash = .5+.5*Math.cos(p*tau*2.2-dir*t*2.4+i*.36);
        const alpha = cap(fade*(.35+.65*z)*(.53+.47*flash)*(isDark?1.38:1.2));
        const r = radiusBase+scale*(.14+.98*z*z*z);
        const color = tint(p,z);
        c.beginPath();
        if (i%93===12) {
          const radius = 6*scale;
          glow(c,x,y,radius*1.7,color,fade*.28);
          c.moveTo(x-radius,y);
          c.quadraticCurveTo(x,y,x,y-radius);
          c.quadraticCurveTo(x,y,x+radius,y);
          c.quadraticCurveTo(x,y,x,y+radius);
          c.quadraticCurveTo(x,y,x-radius,y);
          c.fillStyle=color;
          c.globalAlpha=fade*(.42+.58*flash);
          c.fill();
        } else if (i%7===3) {
          const tail = .018*dir*(.3+z);
          c.moveTo(x,y);
          c.lineTo(x-tail*w,y+(spine(p-tail)-spine(p))*height*envelope);
          c.lineWidth=r;
          c.strokeStyle=color;
          c.globalAlpha=alpha*.68;
          c.stroke();
        } else {
          c.arc(x,y,r,0,tau);
          c.fillStyle=color;
          c.globalAlpha=alpha;
          c.fill();
        }
      }
    }
  }
  return {draw, createClock};
})();
