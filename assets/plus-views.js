(() => {
  const root=document.querySelector('.a-views');
  if(!root)return;
  const $=s=>root.querySelector(s);
  const modes=[...root.querySelectorAll('[data-mode]')], theme=$('.theater'), stage=$('.theater-v');
  const frame=stage.querySelector('button'), link=$('.sub-try'), label=link.querySelector('span');
  const still=matchMedia('(prefers-reduced-motion: reduce)');
  const palette={d:['#ffdfd3','#a63720'],a:['#c9f3ed','#066a60'],b:['#f9e5c8','#8c501e'],c:['#e5deff','#563fa5']};
  const css=document.createElement('style');
  css.textContent=`
  .a-views .theater-v{touch-action:pan-y pinch-zoom;width:100%;box-shadow:inset 0 0 0 1px #5a6a9e12}
  .a-views .theater-v:before{background:radial-gradient(ellipse at 17% 33%,#fff9,transparent 56%),radial-gradient(ellipse at 83% 99%,#ffffffcf,transparent 50%),linear-gradient(137deg,#fff4,transparent 70%)}
  .a-views .av-orbits{position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;transition:color .55s;color:var(--ink2)}
  .a-views .av-orbits .av-flare{transform-box:fill-box;transform-origin:center;animation:av-shimmer 3.2s ease-in-out infinite alternate}
  @keyframes av-shimmer{0%{opacity:.44;transform:scale(.55)}100%{opacity:1;transform:scale(1.12)}}
  .a-views .theater-v button:first-of-type{isolation:isolate;position:relative;aspect-ratio:1280 / 820;width:100%;border-radius:15px;touch-action:pan-y pinch-zoom;box-shadow:0 20px 36px -18px #11293980,0 0 0 1px #0002}
  .a-views .theater-v img{position:absolute;inset:0;pointer-events:none;user-select:none;box-shadow:none;border-radius:inherit}
  .a-views .theater-v .av-edge{position:absolute;inset:0;pointer-events:none;overflow:hidden;border-radius:inherit}
  .a-views .av-edge i{position:absolute;border:1px solid #fffe;border-radius:50%;box-shadow:0 0 16px 2px #ffffffa6,inset 0 0 17px 3px #ffffffd9;width:200%;aspect-ratio:1;left:var(--cx);top:var(--cy);translate:-50% -50%}
  .a-views .theater-list button svg{transition:transform .45s cubic-bezier(.2,.8,.24,1);overflow:visible}
  .a-views .theater-list button[aria-pressed=true] svg{transform:scale(1.08)}
  .a-views .theater-list button:not([aria-pressed=true]):not(:hover) svg{transform:scale(.88)}
  .a-views .sub-try svg{transition:transform .3s}
  .a-views .sub-try:hover svg{transform:translateX(4px)}
  @media(max-width:760px){.a-views .theater-v button:first-of-type{border-radius:10px}}
  `;
  document.head.append(css);

  // The thin tracks extend behind the real view. Only their edges catch the light.
  const trails=[
    'M-65 435 Q90 237 395 88 T931 -12',
    'M-41 297 Q149 84 399 40 T925 79',
    'M-58 505 Q226 666 659 508 T914 159',
    'M-44 376 Q106 587 432 589 T941 314'
  ];
  stage.insertAdjacentHTML('afterbegin',`<svg class="av-orbits" viewBox="0 0 840 600" preserveAspectRatio="none" aria-hidden="true" fill="none">
    ${trails.map((d,i)=>`<path d="${d}" stroke="currentColor" opacity=".21" stroke-width=".85"/>
      <path d="${d}" stroke="white" opacity=".67" stroke-width="1.35" transform="translate(0 ${i%2?9:-10})"/>
      <path d="${d}" stroke="currentColor" opacity=".25" stroke-dasharray="1 6" transform="translate(0 ${i%2?18:-23})"/>
      <path class="av-trace" d="${d}" stroke="white" stroke-linecap="round" stroke-width="3" pathLength="100" stroke-dasharray="10 100"/>`).join('')}
    ${[[125,28,1],[621,34,.65],[799,97,.8],[26,375,1.2],[802,513,1.22],[168,548,.9],[249,573,.52],[734,581,.6],[52,529,.7],[428,14,.72],[760,62,.55]].map(([x,y,s],i)=>
      `<g transform="translate(${x},${y}) scale(${s})"><circle r="16" fill="white" opacity=".22"/><path class="av-flare" style="animation-delay:-${i*.59}s" d="M0-13Q1-1 11 0Q1 1 0 13Q-1 1-11 0Q-1-1 0-13" fill="white" stroke="currentColor" stroke-opacity=".22"/></g>`).join('')}
  </svg>`);
  const loops=[...stage.querySelectorAll('.av-trace')].map((p,i)=>
    p.animate([{strokeDashoffset:10},{strokeDashoffset:-100}],{duration:5500+i*850,delay:-i*1700,iterations:Infinity,direction:i%2?'reverse':'normal'}));
  let inView=false, unveiled=false;
  function motion(){loops.forEach(a=>inView&&!still.matches&&!document.documentElement.matches('.still,[data-site-modal]')?a.play():a.pause())}
  new IntersectionObserver(([entry])=>{
    inView=entry.isIntersecting;
    if(inView&&!unveiled&&!still.matches){
      unveiled=true;
      stage.querySelector(".av-orbits").animate([{transform:"scale(1.26) rotate(-9deg)",opacity:0},{transform:"none",opacity:1}],{duration:1480,easing:ease});
      frame.animate([{transform:"translateY(14px) scale(.965)"},{transform:"none"}],{duration:870,easing:ease});
    }
    motion()
  }).observe(stage);
  still.addEventListener('change',motion);new MutationObserver(motion).observe(document.documentElement,{attributes:true,attributeFilter:['class','data-site-modal']});
  const ease='cubic-bezier(.18,.75,.23,1)';
  const image=frame.querySelector('img');
  let selected, seq=0, suppressUntil=0;
  label.setAttribute('aria-live','polite');
  const scheme=matchMedia('(prefers-color-scheme: dark)');
  const assetFor=key=>'assets/'+key+(scheme.matches?'-dark':'')+'.png';
  scheme.addEventListener('change',()=>{
    seq++;
    image.src=assetFor(selected.dataset.mode);
  });
  function select(btn) {
    if(btn===selected)return;
    const prev=selected, num=++seq;
    selected=btn;
    const key=btn.dataset.mode, name=btn.querySelector('strong').textContent;
    for(const b of modes)b.setAttribute('aria-pressed',String(b===btn));
    theme.style.setProperty('--veil',palette[key][0]);
    theme.style.setProperty('--ink2',palette[key][1]);
    frame.dataset.try=link.dataset.try=key;
    label.textContent='体验'+name;
    frame.setAttribute('aria-label','打开'+name+'示例');
    image.alt=name+'总览示例';
    frame.querySelectorAll('.av-edge,.av-past').forEach(e=>e.remove());
    image.getAnimations().forEach(a=>a.cancel());
    if(!prev||still.matches||document.documentElement.classList.contains('still')){image.src=assetFor(key);return}
    btn.querySelectorAll('svg>*').forEach((part,i)=>{
      part.style.transformBox='fill-box';
      part.style.transformOrigin='center';
      const start={a:'translateY(5px) scaleY(.38)',b:'translateX(-8px)',c:'rotate(-108deg) scale(.65)',d:'translateY(-9px) scale(.65)'}[key];
      part.animate([{transform:start,opacity:.4},{transform:'scale(1.12)',offset:.61},{transform:'none'}],{duration:560,delay:i*80,easing:ease,fill:'backwards'});
    });
    label.animate([{opacity:.2,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:420,easing:ease});
    const pre=new Image();
    pre.src=assetFor(key);
    pre.decode().catch(()=>{}).then(()=>{
      if(num!==seq)return;
      const past=image.cloneNode();
      past.className='av-past';
      past.alt='';
      past.setAttribute('aria-hidden','true');
      past.style.zIndex="-1";frame.append(past);
      image.src=pre.src;
      const [x,y]={a:[53,70],b:[24,32],c:[36,48],d:[48,51]}[key];
      const origin=x+'% '+y+'%';
      const edge=document.createElement('i');
      edge.className='av-edge';
      edge.style.cssText='--cx:'+x+'%;--cy:'+y+'%';
      const ring=document.createElement('i');
      edge.append(ring);
      frame.append(edge);
      const fx={duration:660,easing:'cubic-bezier(.23,.68,.19,1)'};
      const width=frame.clientWidth;
      image.animate([{clipPath:'circle(0px at '+origin+')'},{clipPath:'circle('+width+'px at '+origin+')'}],fx).onfinish=()=>{past.remove();edge.remove()};
      ring.animate([{transform:'scale(0)',opacity:.85},{transform:'scale(1)',opacity:0}],fx);
    });
  }
  modes.forEach((btn,i)=>{
    btn.addEventListener('click',()=>select(btn));
    btn.addEventListener('keydown',e=>{
      const step={ArrowUp:-1,ArrowDown:1,ArrowLeft:-1,ArrowRight:1}[e.key];
      if(!step)return;
      e.preventDefault();
      const next=modes[(i+step+modes.length)%modes.length];
      next.focus({preventScroll:true});
      select(next);
    });
  });
  let start;
  stage.addEventListener('pointerdown',e=>{if(e.isPrimary&&e.button===0){start=e;suppressUntil=0}});
  stage.addEventListener('pointercancel',()=>{start=null});
  stage.addEventListener('pointerup',e=>{
    if(!start||e.pointerId!==start.pointerId)return;
    const dx=e.clientX-start.clientX,dy=e.clientY-start.clientY;
    start=null;
    if(Math.abs(dx)<36||Math.abs(dx)<Math.abs(dy)*1.5)return;
    suppressUntil=performance.now()+450;
    select(modes[(modes.indexOf(selected)+(dx<0?1:-1)+modes.length)%modes.length]);
  });
  stage.addEventListener('click',e=>{
    if(e.detail&&performance.now()<suppressUntil){e.stopPropagation();e.preventDefault()}
  },true);
  select(modes.find(b=>b.getAttribute('aria-pressed')==='true'));
})();


