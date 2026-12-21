'use strict';

// 小画布只在状态行可见时工作。轨迹和服务检查各自使用独立时钟。
function syncWave(canvas, shown, peak = 15, lanes = 4) {
  const root = document.documentElement;
  const ctx = canvas.getContext('2d'), reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let frame, state, travel = 0, gap = 0, phase = 0, last = 0, color, visible = false;
  function draw(now) {
    frame = 0;
    if (!shown() || !visible) return;
    const w = canvas.clientWidth, h = canvas.clientHeight, scale = devicePixelRatio;
    if (!w || !h) return;
    const still = reduce.matches || root.dataset.motion === 'reduce';
    const live = state === 'live', down = state === 'down';
    const dt = Math.min(60,now-last);
    last = now;
    if (canvas.width !== Math.round(w*scale) || canvas.height !== Math.round(h*scale)) {
      canvas.width = Math.round(w*scale);
      canvas.height = Math.round(h*scale);
    }
    ctx.setTransform(scale,0,0,scale,0,scale*h/2);
    ctx.clearRect(0,-h/2,w,h);
    const approach = (a,b) => still ? b : a+Math.sign(b-a)*Math.min(Math.abs(b-a),dt/550);
    gap = approach(gap,down && (travel===0 || still) ? 1 : 0);
    travel = approach(travel,live && !gap ? 1 : 0);
    const tau = Math.PI*2;
    phase = still ? 0 : (phase+tau*dt/9600)%tau;
    const angle = phase-.085*Math.sin(phase*2)+.055*Math.sin(phase);
    const k = travel*travel*(3-2*travel);
    // 两端收成一束，线条在中段分开。光点与拖尾共用两条主线的坐标。
    const amplitude = Math.min(peak, h/2-7)*k;
    function y(p,side,lane=0) {
      const envelope = Math.sin(Math.PI*p)**7;
      const offset = lane/lanes;
      const ripple = Math.sin(2.25*tau*(p-.5) + side*2*phase + offset*4.6);
      const sway = Math.sin(tau*p - 3*phase);
      return amplitude*envelope*(side*(.66-.71*offset) + .27*ripple + .07*sway);
    }
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineCap = 'round';
    function pin(p,dy) {
      for (const [r,a] of [[7,.11],[3.5,1]]) {
        ctx.globalAlpha=a; ctx.beginPath(); ctx.arc(p*w,dy,r,0,tau); ctx.fill();
      }
      ctx.globalAlpha=1;
    }
    if (gap) {
      for (const side of [-1,1]) {
        const p = .5+side*.17*gap;
        ctx.beginPath(); ctx.moveTo(side<0?1:w-1,0);
        ctx.bezierCurveTo(w*p-side*w*.18,0,w*p-side*w*.14,side*gap*7,w*p,side*gap*7);
        ctx.lineWidth=1.6; ctx.stroke(); pin(p,side*gap*7);
      }
    } else {
      for (let lane=lanes-1;lane>=0;lane--) {
        ctx.lineWidth = lane ? .9 : 1.35;
        for (const side of [1,-1]) {
          ctx.beginPath();
          ctx.globalAlpha = lane ? .34 - .14*lane/lanes : side === 1 ? .56 : .8;
          for (let i=0;i<=96;i++) ctx.lineTo(w*i/96,y(i/96,side,lane));
          ctx.stroke();
        }
      }
      if (!k) pin(.5,0);
      else for (const side of [1,-1]) {
        const x = .5 - side*.4*k*Math.sin(angle);
        const tail = side*Math.min(.11,48/w)*k*Math.cos(angle);
        for (let i=12;i>0;i--) {
          const p = x + tail*i/12;
          ctx.beginPath();
          ctx.globalAlpha = k*(1-i/13)*.38;
          ctx.arc(w*p,y(p,side),2-i/12,0,tau);
          ctx.fill();
        }
        pin(x,y(x,side));
      }
    }
    if (!still && (live || travel || gap!==Number(down))) frame=requestAnimationFrame(draw);
  }
  function wave(mode=state) {
    state=mode;
    cancelAnimationFrame(frame);
    if (!shown() || !visible) return;
    color=getComputedStyle(canvas).color;
    frame=requestAnimationFrame(draw);
  }
  new IntersectionObserver(([entry])=>{ visible=entry.isIntersecting; wave(); }).observe(canvas);
  new ResizeObserver(()=>wave()).observe(canvas);
  new MutationObserver(()=>wave()).observe(root,{attributes:true,attributeFilter:['data-theme','data-skin','data-motion']});
  reduce.addEventListener('change',()=>wave());
  return wave;
}
