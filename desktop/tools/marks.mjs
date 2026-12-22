// Original HourInk geometry. All masters, small rasters and the inline UI share this source.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
const root=fileURLToPath(new URL('../../',import.meta.url)), dest=resolve(root,'design/hourink');
function save(file,data) {
  const path=resolve(dest,file);
  mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,data);
}
const sea='#00796F', ink='#122F39', mint='#71F2C5';
const svg=(w,h,body,attrs='')=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" ${attrs}>${body}</svg>`;
// Two sloped hour strokes joined by a swelling cross stroke. Detached one o'clock dot.
const mark=(colour='currentColor',drop=colour,small=false)=>`<g fill="none" stroke="${colour}" stroke-linecap="round" stroke-width="${small?19:17}"><path d="M34 17 18 83"/><path d="M12 59 C31 59 46 43 75 43"/><path d="M75 43 65 83"/></g><circle fill="${drop}" cx="82" cy="15" r="${small?11:10}"/>`;
// Draw letters independently. A barred capital I distinguishes Ink from lnk.
const letters=['M5 5V55M5 30H42M42 5V55','M92 36A18 19 0 1 1 56 36A18 19 0 1 1 92 36',
'M105 18V40Q105 55 119 55Q135 55 135 37V18M135 37V55','M151 18V55M151 36Q151 17 169 17',
'M184 5H208M196 5V55M184 55H208','M222 55V18M222 35Q222 17 238 17Q252 17 252 32V55',
'M268 5V55M298 18L269 42M282 32L300 55'];
const word=(colour='currentColor')=>`<g fill="none" stroke="${colour}" stroke-width="8.4" stroke-linecap="round" stroke-linejoin="round">${letters.map(d=>'<path d="'+d+'"/>').join('')}</g>`;
const lock=(m=sea,w=ink)=>svg(431,100,mark(m)+'<g transform="translate(117 19)">'+word(w)+'</g>');
const tile=(small=false)=>svg(100,100,`<rect width="100" height="100" rx="${small?23:26}" fill="${ink}"/><g transform="translate(9 9) scale(.82)">${mark('#FAFFFD',mint,small)}</g>`);
for (const [key,m,w] of [['light',sea,ink],['dark',mint,'#F8FFFD'],['black','#000','#000'],['white','#FFF','#FFF']]) {
  save('lockup-'+key+'.svg',lock(m,w));
  save('mark-'+key+'.svg',svg(100,100,mark(m)));
  save('word-'+key+'.svg',svg(306,61,word(w)));
}
save('app.svg',tile());
save('favicon.svg',tile(true));
const sign=id=>svg(100,100,mark(),id+'class="sign" aria-hidden="true"');
for (const page of ['today-v4','quick']) {
  const path='../'+page+'.html',html=readFileSync(resolve(dest,path),'utf8');
  const next=page==='quick'?html.replace(/<svg [^>]*id="logo"[^>]*>.*?<\/svg>/,sign('id="logo" ')):
    html.replace(/(<button id="identity"[^>]*>).*?(<\/button>)/,'$1'+sign('')+svg(306,61,word(),'class="word" aria-hidden="true"')+'$2');
  if (!next.includes(sign(page==='quick'?'id="logo" ':''))) throw Error('missing brand slot');
  save(path,next);
}
const browser=await chromium.launch({executablePath:process.env.PREVIEW_BROWSER||undefined});
try {
  const page=await browser.newPage();
  async function raster(src,n) {
    await page.setViewportSize({width:n,height:n});
    await page.setContent('<style>body{margin:0}svg{display:block}</style>'+src);
    return page.screenshot({omitBackground:true});
  }
  const sizes=[16,20,24,32,40,48,64,96,128,256], png=[];
  for(const n of sizes) {
    const bytes=await raster(tile(n<=24),n);
    png.push(bytes);
    if(n<=32) {
      save('tray-'+n+'.png',bytes);
      save('HourInkTemplate-'+n+'.png',await raster(svg(100,100,mark('#000','#000',true)),n));
    }
  }
  const header=Buffer.alloc(6+16*png.length);
  header.writeUInt16LE(1,2); header.writeUInt16LE(png.length,4);
  let offset=header.length;
  sizes.forEach((n,i)=>{
    const j=6+16*i;
    header[j]=header[j+1]=n%256;
    header.writeUInt16LE(1,j+4); header.writeUInt16LE(32,j+6);
    header.writeUInt32LE(png[i].length,j+8); header.writeUInt32LE(offset,j+12);
    offset+=png[i].length;
  });
  for (const path of ['../../desktop/icons/hourink.ico','../assets/hourink.ico']) save(path,Buffer.concat([header,...png]));
  save('../assets/hourink.png',await raster(tile(),1024));
  save('../../docs/images/hourink.svg',lock());
  await page.setViewportSize({width:1500,height:940});
  await page.setContent(`<!doctype html><style>*{box-sizing:border-box}body{margin:0;background:#eff4f0;color:${ink};font:24px "Microsoft YaHei UI";padding:60px 72px}header,footer,.row{display:flex;align-items:center;justify-content:space-between}header{margin-bottom:42px}small{font:600 16px Segoe UI;letter-spacing:3px}article{height:390px;width:50%;display:grid;align-content:center;justify-items:center;background:white;border-radius:36px 0 0 36px;gap:30px}article+article{background:${ink};color:white;border-radius:0 36px 36px 0}article svg{width:418px}section{margin:26px 0 44px;background:white;border-radius:32px;padding:44px 60px}section svg{width:114px}span{display:grid;gap:14px;font:600 17px Segoe UI;letter-spacing:1px}i{width:160px;height:58px;border-radius:12px}footer{font:24px Segoe UI}</style><header><b>HourInk　 /　品牌识别</b><small>01　 /　 IDENTITY　　 1.0</small></header>
  <div class="row"><article>${lock()}<div>看见时间的去向</div></article><article>${lock(mint,'white')}<div>Every hour leaves a mark.</div></article></div>
  <section class="row">${tile()}${svg(100,100,mark(ink))}${[16,20,24].map(n=>'<span><img width="'+n+'" src="data:image/png;base64,'+png[sizes.indexOf(n)].toString('base64')+'">'+n+' px</span>').join('')}${[ink,sea,mint].map(c=>'<span><i style="background:'+c+'"></i>'+c+'</span>').join('')}</section>
  <footer><b>HourInk</b><small>WINDOWS　 /　 WEB　 /　 macOS</small></footer>`);
  await page.screenshot({path:resolve(dest,'identity.png')});
} finally {await browser.close()}
