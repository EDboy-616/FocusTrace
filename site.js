(() => {
'use strict';
const shell=document.createElement('div');
shell.id='ft-site-utilities';
document.body.append(shell);
const sh=shell.attachShadow({mode:'open'});
sh.innerHTML=`<style>
:host { color-scheme:light dark; }
*,*::before,*::after{box-sizing:border-box}
dialog{font:15px/1.6 "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;border:0;background:#fff;border-radius:24px;max-width:calc(100vw - 28px);max-height:calc(100dvh - 30px);margin:auto;padding:0;color:#122541;overflow:auto;box-shadow:0 35px 120px #07173359;overscroll-behavior:contain}
dialog::backdrop{background:#060f25a8;backdrop-filter:blur(11px)}
button,a{font:inherit;cursor:pointer;text-decoration:none;color:inherit;display:inline-flex;align-items:center;justify-content:center;gap:8px}
button{border:0;background:none}
:focus-visible{outline:3px solid #588aff;outline-offset:3px}
.close{position:absolute;top:14px;right:14px;width:38px;height:38px;background:#121e3110;color:#1d304b;border-radius:50%;z-index:3}
.close:hover{background:#25365420}
dialog.film{background:#11192b;border-radius:17px;overflow:hidden}
.film .close{background:#142138ab;color:white;box-shadow:0 0 0 1px #fff7}
.film video{width:min(92vw,150dvh);aspect-ratio:16/9;display:block;background:#101828;max-width:100%}
.get .text{max-width:460px;padding:36px 36px 30px}
.get img{display:block;width:171px;margin-bottom:24px}
h2{margin:0 0 12px;font-size:25px;letter-spacing:-.45px;line-height:1.45}
p{margin:0;color:#576980}
.get .button{background:#1759ea;color:white;border-radius:100px;width:100%;margin-top:23px;padding:12px;font-weight:650}
.get .button:hover{background:#104cc9}
.foot{font-size:13px;color:#536883;display:flex;gap:18px;justify-content:center;margin-top:14px}
.foot a{color:#154fc7}
.foot a:hover{text-decoration:underline}
.note{font-size:13px;margin-top:15px;padding-top:14px;border-top:1px solid #e3e7ee}
.demo{background:#f4f7fa;overflow:hidden}
.tools{display:flex;align-items:center;padding:13px 67px 13px 18px;gap:16px;background:white;border-bottom:1px solid #15213912;min-height:65px}
.tools strong{font-size:16px;white-space:nowrap}
.tools button,.hint button{border:1px solid #dae2ec;border-radius:30px;padding:6px 15px;color:#2d4264}
.tools button[aria-pressed=true]{background:#e5efff;color:#124da9;border-color:#a9c6f1}
.choices{display:flex;gap:6px}
.hint{display:flex;align-items:center;gap:12px;justify-content:space-between;background:white;padding:10px 19px;color:#596c82;font-size:13px}
.hint div{display:flex;align-items:center;gap:7px;white-space:nowrap}
.hint button{min-width:33px;padding:4px 10px;min-height:31px}
.hint button:hover,.tools button:hover{background:#e8eef7}
.window{overflow:auto;overscroll-behavior:contain;position:relative;max-width:100%}
.transform{position:relative;overflow:clip}
iframe{width:100%;height:100%;display:block;position:absolute;top:0;left:0;border:0;transform-origin:0 0;background:white}
@media(max-width:650px){.tools{gap:6px;min-height:57px;padding:10px 46px 10px 10px}.tools strong{display:none}.tools button{font-size:13px;padding:6px 9px}.choices{gap:3px}.hint{font-size:12px;gap:8px;padding:8px 11px}.hint button{min-width:28px;padding:4px 7px}.get .text{padding:28px 22px}.close{width:32px;height:32px;top:12px;right:10px}dialog{border-radius:16px}.window{min-width:min(290px,86vw)}}
@media(prefers-color-scheme:dark){
 dialog,.tools,.hint,.demo,iframe{color:#f2f6ff;background:#161f30;border-color:#39465a}
 .close,.tools button,.hint button{color:#d4e6ff;border-color:#495d7b}
 .close:hover,.tools button:hover,.hint button:hover,.tools button[aria-pressed=true]{background:#28436b;color:#fff}
 p,.foot,.hint{color:#bac9df}.foot a{color:#92bbff}.note{border-color:#384b66}
}
</style><dialog aria-label="HourInk" id="ft-dialog"><button class="close" aria-label="关闭" title="关闭"><svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m4 4 12 12M16 4 4 16"/></svg></button><section></section></dialog>`;
const dlg=sh.querySelector('dialog'), body=sh.querySelector('section');
const hero=document.querySelector('.shell-frame iframe');
const host=location.protocol==='file:'?'*':location.origin;
const send=(frame,data)=>frame?.contentWindow?.postMessage(data,host);
function syncMotion(){
 document.documentElement.toggleAttribute('data-site-modal',dlg.open);
 const paused=document.documentElement.classList.contains('still');
 send(hero,{hourInkPaused:paused||dlg.open});
 send(body.querySelector('iframe'),{hourInkPaused:paused});
}
hero.addEventListener('load',syncMotion);
new MutationObserver(syncMotion).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
new MutationObserver(syncMotion).observe(dlg,{attributes:true,attributeFilter:['open']});
syncMotion();
let restore,scroll,cleanup=()=>{};
const dismiss=()=>{if(dlg.open)dlg.close()};
sh.querySelector('.close').onclick=dismiss;
dlg.addEventListener('click',e=>{if(e.target!==dlg)return;let b=dlg.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dismiss()});
dlg.addEventListener('close',()=>{cleanup();cleanup=()=>{};body.replaceChildren();document.documentElement.style.overflow=scroll||'';restore?.focus({preventScroll:true})});
function open(kind,label,html){
 restore=document.activeElement;scroll=document.documentElement.style.overflow;
 dlg.className=kind;dlg.setAttribute('aria-label',label);body.innerHTML=html;
 document.documentElement.style.overflow='hidden';dlg.showModal();
}
function film(){
 open('film','HourInk 产品短片','<video aria-label="HourInk 产品短片，40 秒" src="assets/film.mp4" poster="assets/brand-in.jpg" controls playsinline webkit-playsinline></video>');
 const v=body.querySelector('video');cleanup=()=>{v.pause();v.removeAttribute('src');v.load()};v.play().catch(()=>{})
}
const releases='https://github.com/EDboy-616/HourInk/releases/';
const setup=releases+'download/v1.0.0/HourInk-Setup-1.0.0-win-x64.exe';
function download(){
 open('get','下载 Windows 版',`<div class="text"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/hourink-dark.svg"><img src="assets/hourink.svg" alt="HourInk"></picture><h2>Windows 版下载</h2><p>v1.0.0 · Windows x64</p><a class="button" href="${setup}" target="_blank" rel="noopener noreferrer">下载安装包 <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5"/></svg></a><div class="foot"><a href="${releases}latest" target="_blank" rel="noopener noreferrer">GitHub 正式版 ↗</a><a href="${setup}.sha256" target="_blank" rel="noopener noreferrer">SHA-256 校验文件</a></div><p class="note"><strong>从 FocusTrace v0.9.5 或更早版本升级时，请先备份并退出旧版，在原目录手动覆盖安装一次，无需卸载。此后可在「设置 → 关于」更新。</strong></p><p class="note">安装包尚未签名，Windows 可能提示未知发布者。安装时会准备官方 ActivityWatch。经你同意后，HourInk 才会读取本机记录。</p></div>`)
}
const names={d:'日轮',a:'潮汐',b:'手札',c:'星轨'};
function demo(k){
 if(!Object.hasOwn(names,k))k='d';
 open('demo','体验四种主题',`<div class="tools"><strong>示例体验</strong><div class="choices">${Object.entries(names).map(([id,n])=>'<button type="button" data-v="'+id+'">'+n+'</button>').join('')}</div></div><div class="window"><div class="transform"><iframe title="HourInk 示例界面"></iframe></div></div><div class="hint"><span>仅用示例数据</span><div><button type="button" data-zoom="-1" title="缩小" aria-label="缩小">−</button><button type="button" data-zoom="0" title="适应窗口">适应</button><button type="button" data-zoom="1" title="放大" aria-label="放大">＋</button></div></div>`);
 const frame=body.querySelector('iframe'),stage=body.querySelector('.window'),transform=body.querySelector('.transform'),buttons=Array.from(body.querySelectorAll('[data-v]'));
 let ratio=0;
 function resize(){
   // 窄屏使用应用本身的响应式布局，避免把整个桌面缩成一张小图。
   const width=Math.min(1280,innerWidth-28),height=Math.min(820,Math.max(165,innerHeight-155));
   const current=ratio?Math.max(0.75,Math.min(ratio,1.5)):1;
   stage.style.width=width+'px';stage.style.height=height+'px';
   transform.style.width=Math.ceil(width*current)+'px';transform.style.height=Math.ceil(height*current)+'px';
   transform.style.margin='0 auto';frame.style.width=width+'px';frame.style.height=height+'px';
   frame.style.transform='scale('+current+')';
   if(!ratio){stage.scrollLeft=0;stage.scrollTop=0}
   return current;
 }
 function mark(id){buttons.forEach(b=>b.setAttribute('aria-pressed',String(id===b.dataset.v)))}
 function receive(event){
  if(event.source!==frame.contentWindow||event.origin !== (host === '*' ? 'null' : host))return;
  if(Object.hasOwn(names,event.data?.hourInkView))mark(event.data.hourInkView);
 }
 window.addEventListener('message',receive);
 let chosen=k;
 frame.addEventListener('load',()=>{send(frame,{hourInkView:chosen});syncMotion()});
 buttons.forEach(b=>b.onclick=()=>{chosen=b.dataset.v;mark(chosen);send(frame,{hourInkView:chosen})});
 mark(k);frame.src='demo/index.html?demo&system&v='+k;
 body.querySelectorAll('[data-zoom]').forEach(btn=>btn.onclick=()=>{
  let z=Number(btn.dataset.zoom),old=resize(),x=(stage.scrollLeft+stage.clientWidth/2)/old,y=(stage.scrollTop+stage.clientHeight/2)/old;
  ratio=z?Math.min(1.5,Math.max(.1,old*(z<0?.735:1.36))):0;let next=resize();if(ratio){stage.scrollLeft=x*next-stage.clientWidth/2;stage.scrollTop=y*next-stage.clientHeight/2}
 });
 window.addEventListener('resize',resize);resize();
 cleanup=()=>{window.removeEventListener('resize',resize);window.removeEventListener('message',receive)}
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-try],[data-watch],[data-get]');if(!b||dlg.open)return;
 e.preventDefault();
 if(b.hasAttribute('data-try'))demo(b.dataset.try);else if(b.hasAttribute('data-watch'))film();else download();
});
})();
