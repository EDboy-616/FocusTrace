(() => {
 const $=s=>document.querySelector(s), root=document.documentElement;
 const stage=$('#ft-stage'), guide=$('#ft-guide'), symbol=$('#identity .sign'), word=$('#identity .word'), quick=$('#ft-quick');
 const active=()=>root.dataset.motion!=='reduce' && !matchMedia('(prefers-reduced-motion:reduce)').matches;
 const ease='cubic-bezier(.2,.78,.2,1)', flight='cubic-bezier(.64,.01,.28,1)';
 const play=(el,frames,duration,delay=0,easing=ease,fill='backwards')=>el.animate(frames,{duration,delay,fill,easing});
 const stop=el=>el.getAnimations({subtree:true}).forEach(a=>a.cancel());
 const center=el=>{const b=el.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]};
 const svg=(el,attrs)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',el);for (const k in attrs)n.setAttribute(k,attrs[k]);return n};
 const accent=()=>getComputedStyle(root).getPropertyValue('--accent').trim();
 const notice=msg=>{
  const n=$('#ft-notice');stop(n);n.textContent=msg;
  play(n,[{opacity:0},{opacity:1,offset:.13},{opacity:1,offset:.8},{opacity:0}],1700,0,'linear');
 };
 function spark(d,color,ms=500){
   if(!active()||!stage.hidden)return;
   const holder=$('#ft-path'),dot=$('#ft-glint'),line=$('#ft-thread');
   stop(holder);
   holder.style.visibility='visible';
   line.setAttribute('d',d);
   line.setAttribute('stroke',color);line.setAttribute('stroke-width','2.1');
   let l=line.getTotalLength();line.style.strokeDasharray=l+' '+l;
   play(line,[{strokeDashoffset:l,opacity:.12},{strokeDashoffset:0,opacity:.9,offset:.62},{strokeDashoffset:-l,opacity:0}],ms,0,flight,'both');
   dot.setAttribute('fill',color);
   dot.style.offsetPath='path("'+d+'")';
   const a=play(dot,[{offsetDistance:'0%',opacity:0},{offsetDistance:'10%',opacity:1,offset:.16},{offsetDistance:'100%',opacity:1,offset:.87},{offsetDistance:'100%',opacity:0}],ms,0,flight,'both');
   a.onfinish=()=>{holder.style.visibility='hidden';stop(holder)};
 }
 function stroke(at,mode){
   if(!active())return;
   stop(at);
   const shapes={
    a:['none','translateY(-4px) rotate(-11deg)','translateY(2px) rotate(7deg)','none'],
    b:['none','skewX(-18deg) translateX(2px)','skewX(4deg)','none'],
    c:['none','rotate(-23deg) scale(.89)','rotate(12deg) scale(1.1)','none'],
    d:['none','scale(1.25,.73) translateY(3px)','scale(.94,1.15)','none'],
    flick:['none','rotate(-10deg) scale(.87)','rotate(6deg) scale(1.08)','none']
   };
   play(at,{transform:shapes[mode]||shapes.flick},mode==='flick'?350:610);
 }
 function traceMark(){
   const fig=$('#ft-figure .sign'),path=fig.querySelector('path');
   fig.querySelectorAll('defs').forEach(el=>el.remove());
   const defs=svg('defs',{}),mask=svg('mask',{id:'writeFT',maskUnits:'userSpaceOnUse',x:-8,y:-8,width:128,height:125});
   for (const [d,ms,delay] of [['M4 92 Q23 100 30 73 L40 26 Q48 -1 65 9 L71 19',600,305],['M1 54 C22 25 77 47 108 20',455,595],['M74 34 Q63 73 66 84 Q69 99 87 85',350,790]]){
     const pen=svg('path',{d,stroke:'white','stroke-linecap':'round',fill:'none','stroke-width':23,pathLength:1,'stroke-dasharray':'1 1.65'});
     mask.append(pen);
     play(pen,[{opacity:0},{opacity:1}],50,delay,'linear');
     play(pen,[{strokeDashoffset:'1.27'},{strokeDashoffset:'0'}],ms,delay,'cubic-bezier(.4,0,.24,1)','both');
   }
   defs.append(mask);fig.append(defs);
   path.setAttribute('mask','url(#writeFT)');
 }
 function rain(){
   const g=$('#threads');g.replaceChildren();
   const colors=['#8ab5ff','#ff9869','#bfaaff','#34e7b9'];
   const routes=[
    'M-70 198 C350 58 368 623 720 392',
    'M1410 -70 C1310 388 848 80 720 392',
    'M1430 950 C1480 345 654 811 720 392',
    'M-120 848 C529 824 75 214 720 392'
   ];
   routes.forEach((d,i)=>{
    const color=colors[i],delay=i*50;
    const p=svg('path',{d,stroke:color,'stroke-linecap':'round','stroke-width':2,fill:'none',pathLength:1,'stroke-dasharray':'.26 1.5'});
    const dot=svg('circle',{r:7,fill:color});
    dot.style.offsetPath='path("'+d+'")';g.append(p,dot);
    play(p,[{strokeDashoffset:.26,opacity:0},{strokeDashoffset:-.09,opacity:.84,offset:.29},{strokeDashoffset:-1,opacity:0}],855,delay,flight,'both');
    play(dot,[{offsetDistance:'0%',opacity:0},{offsetDistance:'32%',opacity:1,offset:.30},{offsetDistance:'94%',opacity:1,offset:.83},{offsetDistance:'100%',opacity:0}],780,delay,flight,'both');
   });
 }
 let endIntro,flightTimer;
 function finish(){
   clearTimeout(endIntro);clearTimeout(flightTimer);
   stage.hidden=true;stop(stage);$('#ft-figure path').removeAttribute('mask');
   root.style.overflow='';
 }
 const hidePop=()=>{quick.hidden=true;$('#motionQuick').setAttribute('aria-expanded','false')};
 function intro(){
   hidePop();finish();
   if(!active()){notice('已开启减少动态效果');return}
   stage.hidden=false;root.style.overflow='hidden';
   $('#ft-path').style.visibility='hidden';
   const figure=$('#ft-figure'),name=$('#ft-name'),motto=$('#ft-motto');
   const dif=(name.getBoundingClientRect().width+parseFloat(getComputedStyle($('#ft-lockup')).gap))/2;
   rain();traceMark();
   play(figure,[{transform:'translateX('+dif+'px) scale(.6)',opacity:0},{transform:'translateX('+dif+'px) scale(1.1)',opacity:1,offset:.28},{transform:'translateX('+dif+'px) scale(1)',offset:.58},{transform:'none'}],1300,320,flight);
   play(name,[{clipPath:'inset(0 101% 0 0)',transform:'translateX(-28px)'},{clipPath:'inset(0 -1% 0 0)',transform:'translateX(0)'}],650,1130,flight);
   play(motto,[{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'none'}],535,1550);
   flightTimer=setTimeout(()=>{
     if(stage.hidden)return;
     $('#ft-figure path').removeAttribute('mask');
     play(motto,[{opacity:1},{opacity:0,transform:'translateY(-5px)'}],180,0,ease,'both');
     play($('#ft-skip'),[{opacity:1},{opacity:0}],150,0,ease,'both');
     for (const [el,dest] of [[figure,symbol],[name,word]]){
       const [x,y]=center(el),[tx,ty]=center(dest);
       const k=dest.getBoundingClientRect().width/el.getBoundingClientRect().width;
       play(el,[{transform:'none'},{transform:'translate('+(tx-x)+'px,'+(ty-y)+'px) scale('+k+')'}],740,0,flight,'both');
     }
     play(stage,[{opacity:1},{opacity:0}],385,390,ease,'both');
   },2610);
   endIntro=setTimeout(finish,3400);
 }
 $('#identity').onclick=intro;stage.onclick=finish;
 window.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!stage.hidden)finish();hidePop()}});
 window.addEventListener('resize',()=>{if(!stage.hidden)finish()});
 document.addEventListener('keydown',e=>{if(!stage.hidden&&['Tab','Enter',' '].includes(e.key)){finish();e.preventDefault()}},true);
 const arrow=()=>{
   const b=$('#pages [aria-current]'); if(!b)return;
   const [x,y]=center(symbol),[tx,ty]=center(b);
   const yy=ty+b.getBoundingClientRect().height/2-1;
   spark('M'+x+' '+y+' Q'+(x+31)+' '+yy+' '+(x+63)+' '+yy+' T'+tx+' '+yy,accent(),430);
 };
 let lastView=root.dataset.view,lastPage=root.dataset.page;
 new MutationObserver(()=>{
   if(!active()&&!stage.hidden)finish();
   if(lastView!==root.dataset.view){
     lastView=root.dataset.view;lastPage=root.dataset.page;stroke(symbol,lastView);
     if(active())play(word,[{opacity:.25,clipPath:'inset(0 95% 0 0)'},{opacity:1,clipPath:'inset(0 -1% 0 0)'}],430);
     hidePop();
   }else if(lastPage!==root.dataset.page){
     lastPage=root.dataset.page;stroke(symbol,'flick');arrow();
   }
 }).observe(root,{attributes:true,attributeFilter:['data-page','data-view','data-motion']});
 const sync=$('#motionSync');
 function runSync(){
   if(sync.disabled)return;
   hidePop();sync.disabled=true;
   const label=sync.querySelector('span');
   label.textContent='同步中';
   if(active()){
     play(sync.querySelector('svg'),[{transform:'rotate(0)'},{transform:'rotate(360deg)'}],780);
     const [x,y]=center(symbol);
     spark('M'+(x-12)+' '+(y+11)+' Q'+(x-7)+' '+(y+16)+' '+(x-4)+' '+y+' T'+(x+6)+' '+(y-10)+' L'+(x+2)+' '+(y+7)+' Q'+(x+2)+' '+(y+16)+' '+(x+12)+' '+(y+8),'#23d8ab',880);
   }
   setTimeout(()=>{
     label.textContent='已完成';stroke(symbol,'d');
     notice('同步演示完成 · 示例数据未改变');
     setTimeout(()=>{label.textContent='演示同步';sync.disabled=false},1300);
   },900);
 }
 sync.onclick=runSync;
 const frame=quick.querySelector('iframe');
 window.motionPreviewState=()=>({view:root.dataset.view,theme:root.dataset.theme,skin:root.dataset.skin,motion:root.dataset.motion,font:root.dataset.font,sample:true});
 window.motionClose=hidePop;
 window.motionTotal=()=>{hidePop();workspace.fromTray()};
 window.motionApp=i=>{hidePop();workspace.fromTray(['wps','msedge','weixin'][i])};
 function showPop(){
   if(!quick.hidden)return hidePop();
   frame.srcdoc=%%QUICK%%;
   quick.hidden=false;$('#motionQuick').setAttribute('aria-expanded','true');
   if(!active())return;
   const [x,y]=center(symbol),r=quick.getBoundingClientRect();
   spark('M'+x+' '+y+' C'+(x+240)+' '+y+' '+(r.left-155)+' '+r.top+' '+(r.left+26)+' '+(r.top+23),'#09c4a1',580);
   play(quick,[{opacity:0,transform:'translateY(10px) scale(.96)'},{opacity:1,transform:'none'}],320,225);
 }
 $('#motionQuick').onclick=showPop;
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('#ft-quick,#motionQuick,[data-play=quick]'))hidePop()});
 guide.onclick=e=>{
  const target=e.target.closest('button'),key=target?.dataset.play;
  if(key && active()){
   target.setAttribute('data-busy','');
   setTimeout(()=>target.removeAttribute('data-busy'),470);
  }
  if(key==='intro')intro();
  if(key==='theme') workspace.changeTheme('abcd'[('abcd'.indexOf(root.dataset.view)+1)%4]);
  if(key==='page'){
   const items=[...document.querySelectorAll('#pages button')];
   items[(items.indexOf($('#pages [aria-current]'))+1)%4].click();
  }
  if(key==='sync')runSync();
  if(key==='quick')showPop();
  if(key==='hide'){guide.hidden=true;$('#ft-show').hidden=false}
 };
 $('#ft-show').onclick=()=>{guide.hidden=false;$('#ft-show').hidden=true};
 if(active())intro();
})();
