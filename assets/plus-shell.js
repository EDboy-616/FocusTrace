(() => {
const $=s=>document.querySelector(s), frame=$('.shell-frame'), iframe=frame.querySelector('iframe'), canvas=$('#silk');
const quiet=matchMedia('(prefers-reduced-motion: reduce)');
const ctx=canvas.getContext('2d'), pi=Math.PI;
function drawRibbons(){
 const g=ctx;
 g.setTransform(1.5,0,0,1.5,0,0);
 g.clearRect(0,0,1600,1100);
 const curves=[
  [[-50,282,220,272,147,742,861,666],[-55,484,350,668,446,538,862,713],['#bde7ff08','#c5e9ff9c','#b4d8ff74','#78b5ff44','#aad4ff10']],
  [[-30,381,209,291,195,663,864,641],[-32,634,155,646,330,416,857,658],['#ffffff04','#f3fcffc0','#b3d2ffcb','#a5cfff82','#d0e7ff10']],
  [[-50,395,207,347,198,702,831,723],[-50,759,231,563,384,548,838,724],['#c5f0ff31','#80c8ffcf','#5996fcba','#a7cbff66','#8e9eff00']],
  [[-40,587,217,354,346,658,923,795],[-40,743,269,759,250,720,900,815],['#ffffffb3','#b3e7ffad','#719dffaa','#6e8effa7','#8dcbff00']],
  [[-66,550,200,453,369,726,885,791],[-66,748,264,798,358,796,876,755],['#c8efff80','#5694ffc4','#1d5bf1da','#79a6ff91','#9cc7ff04']],
  [[-71,713,115,472,369,560,821,810],[-71,981,285,684,568,870,825,836],['#f8fdffbe','#a7dafe99','#5e8aff95','#98acff61','#cefcff04']],
  [[-80,828,240,574,290,696,917,891],[-80,868,246,794,404,1033,916,922],['#c6e8ff24','#ffffffef','#deedffbb','#c1cdfb99','#ffffff22']]
 ];
 for(let side=0;side<2;side++){
  g.save();if(side){g.translate(1600,-82);g.scale(-1,1.055)}
  curves.forEach(([a,b,colors],j)=>{
   g.save();
   if(side)g.transform(1,Math.sin(j*2.3)*.27,0,1,0,Math.sin(j*.9)*35);
   const path=(u)=>{
    const s=a.map((x,i)=>x+(b[i]-x)*u);g.moveTo(s[0],s[1]);g.bezierCurveTo(...s.slice(2))
   };
   for(let k=0;k<4;k++){
    let r=g.createLinearGradient(0,0,771,0);
    function mix(c,d,u){const vals=[1,3,5,7].map(i=>Math.round(parseInt(c.slice(i,i+2),16)*(1-u)+parseInt(d.slice(i,i+2),16)*u));return 'rgba('+vals.slice(0,3).join(',')+','+vals[3]/255+')'}
    for(let i=0;i<=60;i++){
     let u=(i/60+k)/4;
     g.beginPath();path(u);
     let pct=u*4-k;
     g.strokeStyle=mix(colors[k],colors[k+1],pct);g.lineWidth=1.8;g.stroke()
    }
   }
   g.lineWidth=side?.83:.65;
   for(let i=0;i<19;i++){
    g.beginPath();path(i*.055);
    g.strokeStyle=i===1||i===17?'#ffffff85':'#ffffff2e';g.stroke()
   }
   g.restore();
  });
  g.restore()
 }
}
drawRibbons();
new ResizeObserver(()=>{iframe.style.transform='scale('+frame.clientWidth/1200+')';iframe.tabIndex=innerWidth<760?-1:0}).observe(frame);
const topnav=$('.a-top nav'),toggle=$('.burger');
function open(v){toggle.setAttribute('aria-expanded',v?'true':'false');topnav.classList.toggle('open',v)}
toggle.onclick=()=>open(!topnav.classList.contains('open'));
document.addEventListener('click',e=>{if(!e.target.closest('.burger'))open(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')open(false)})
})();

