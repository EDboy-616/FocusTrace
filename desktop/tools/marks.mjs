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
const sea='#006B59', ink='#102A25', mint='#83DFBB';
const svg=(w,h,body,attrs='')=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" ${attrs}>${body}</svg>`;
// The ink surface and hourglass form the outside contour. The droplet is negative space.
const glass='M11 16Q11 9 18 10C55 17 61 1 83 6Q90 7 89 15C87 31 74 40 65 46Q59 50 65 54C76 61 87 71 89 86Q90 93 83 93H17Q10 93 11 86C13 71 24 61 35 54Q41 50 35 46C25 40 13 31 11 16Z';
const drop='M50 45C46 55 36 64 36 72C36 80 42 85 50 85C58 85 64 80 64 72C64 64 54 55 50 45Z';
const smallDrop='M50 43C45 54 34 62 34 71C34 80 41 85 50 85C59 85 66 80 66 71C66 62 55 54 50 43Z';
const mark=(colour='currentColor',small=false)=>`<path fill="${colour}" fill-rule="evenodd" d="${glass}${small?smallDrop:drop}"/>`;
// Custom lettering. The terminal on r echoes the droplet; the I has a narrow waist.
const letters=[
'M1 4H28V8C21 9 21 10 21 16V31H46V16C46 10 46 9 39 8V4H66V8C60 9 60 10 60 16V52C60 58 60 59 66 60V64H39V60C46 59 46 58 46 52V37H21V52C21 58 21 59 28 60V64H1V60C7 59 7 58 7 52V16C7 10 7 9 1 8Z',
'M91 19C105 19 114 28 114 42C114 56 104 65 91 65C77 65 68 56 68 42C68 28 78 19 91 19ZM90 24C84 24 82 31 82 40C82 49 84 60 92 60C98 60 100 53 100 44C100 35 98 24 90 24Z',
'M115 21L133 19V47C133 54 135 57 140 57C143 57 146 55 148 52V32C148 27 148 26 142 25V21L161 19V52C161 57 162 58 165 58V62L149 65L148 58C145 62 139 65 133 65C124 65 120 60 120 50V32C120 27 120 26 115 25Z',
'M168 23L185 19L186 29C190 20 197 18 204 17C201 24 207 26 204 31C201 37 192 36 191 29Q189 30 186 36V53Q186 60 194 60V64H168V60Q173 60 173 53V33Q173 27 168 27Z',
'M210 4H239V8Q231 9 231 16Q229 34 231 52Q231 59 239 60V64H210V60Q218 59 218 52Q220 34 218 16Q218 9 210 8Z',
'M241 23L258 19L259 26C263 22 268 19 274 19C284 19 288 25 288 35V53Q288 60 292 60V64H270V60Q275 60 275 53V37C275 30 273 27 268 27Q263 27 259 32V53Q259 60 264 60V64H241V60Q246 60 246 53V34Q246 27 241 27Z',
'M294 5L313 1V41L324 30Q330 24 322 24V20H342V24Q336 25 331 30L323 37L337 55Q341 60 346 60V64Q331 68 325 60L313 44V53Q313 60 318 60V64H295V60Q300 60 300 53V16Q300 9 294 9Z'];
const word=(colour='currentColor')=>`<g fill="${colour}" fill-rule="evenodd">${letters.map(d=>'<path d="'+d+'"/>').join('')}</g>`;
const lock=(m=sea,w=ink)=>svg(431,100,mark(m)+'<g transform="translate(110 19) scale(.925 .94)">'+word(w)+'</g>');
const tile=(small=false)=>svg(100,100,`<rect width="100" height="100" rx="${small?23:26}" fill="${sea}"/><g transform="${small?'translate(5 5) scale(.90)':'translate(9 9) scale(.82)'}">${mark('#FFF',small)}</g>`);
for (const [key,m,w] of [['light',sea,ink],['dark',mint,'#F8FFFD'],['black','#000','#000'],['white','#FFF','#FFF']]) {
  save('lockup-'+key+'.svg',lock(m,w));
  save('mark-'+key+'.svg',svg(100,100,mark(m)));
  save('word-'+key+'.svg',svg(346,66,word(w)));
}
save('app.svg',tile());
save('favicon.svg',tile(true));
const sign=id=>svg(100,100,mark(),id+'class="sign" aria-hidden="true"');
for (const page of ['today-v4','quick']) {
  const path='../'+page+'.html',html=readFileSync(resolve(dest,path),'utf8');
  const next=page==='quick'?html.replace(/<svg [^>]*id="logo"[^>]*>.*?<\/svg>/,sign('id="logo" ')):
    html.replace(/(<button id="identity"[^>]*>).*?(<\/button>)/,'$1'+sign('')+svg(346,66,word(),'class="word" aria-hidden="true"')+'$2');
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
      save('HourInkTemplate-'+n+'.png',await raster(svg(100,100,mark('#000',true)),n));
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
  <div class="row"><article>${lock()}<div>看见时间的去向</div></article><article>${lock(mint,'white')}<div>看见时间的去向</div></article></div>
  <section class="row">${tile()}${svg(100,100,mark(ink))}${[16,20,24].map(n=>'<span><img width="'+n+'" src="data:image/png;base64,'+png[sizes.indexOf(n)].toString('base64')+'">'+n+' px</span>').join('')}${[ink,sea,mint].map(c=>'<span><i style="background:'+c+'"></i>'+c+'</span>').join('')}</section>
  <footer><b>HourInk</b><small>WINDOWS　 /　 WEB　 /　 macOS</small></footer>`);
  await page.screenshot({path:resolve(dest,'identity.png')});
} finally {await browser.close()}
