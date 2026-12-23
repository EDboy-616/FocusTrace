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
const ink='#14203B';
const day=['#FF7041','#12B6AF','#192C63','#2465F5'];
const night=['#FF9565','#4BDED0','#F7FAFF','#75A3FF'];
const mono=c=>[c,c,c,c];
const svg=(w,h,body,attrs='')=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" ${attrs}>${body}</svg>`;
// Daybreak: three swashes and a rising sun. Separate contours preserve the
// gaps in a one-colour print. The centre swash takes the selected UI accent.
const strokes=[
  ['sun','M11 22a16 16 0 1 0 32 0a16 16 0 1 0 -32 0Z'],
  ['tide','M4 51C37 56 48 17 69 8A46 46 0 0 1 87 23C52 26 48 63 8 69A46 46 0 0 1 4 51Z'],
  ['base','M39 95C61 83 77 54 94 65A46 46 0 0 1 39 95Z'],
  ['band','M12 76C50 70 62 26 92 32A46 46 0 0 1 95.5 57C69 44 54 86 29 91A46 46 0 0 1 12 76Z'],
];
const mark=palette=>strokes.map(([key,d],i)=>`<path class="${key}" fill="${palette[i]}" d="${d}"/>`).join('');
// The angled terminals of the letters follow the rising strokes.
const letters=[
'M2 6L13 3V29H42V6L53 3V64H42V39H13V64H2Z',
'M83 17C97 17 107 27 107 41S97 65 83 65S59 55 59 41S69 17 83 17ZM83 26C76 26 70 32 70 41S76 56 83 56S96 50 96 41S90 26 83 26Z',
'M113 20L124 17V44C124 52 128 55 133 55C140 55 145 50 145 42V20L156 17V64H145L144 58C141 62 136 65 130 65C119 65 113 59 113 46Z',
'M164 20L175 17L176 26C180 19 186 16 196 17L193 29C182 28 175 34 175 44V64H164Z',
'M202 4H233V12L223 13V55L233 56V64H202V56L212 55V13L202 12Z',
'M240 20L251 17L252 24C255 20 260 17 266 17C277 17 283 23 283 36V64H272V38C272 30 268 27 263 27C256 27 251 32 251 40V64H240Z',
'M291 4L302 1V38L322 18H337L318 38L339 64H324L310 46L302 53V64H291Z'];
const word=(colour='currentColor')=>`<g fill="${colour}" fill-rule="evenodd">${letters.map(d=>'<path d="'+d+'"/>').join('')}</g>`;
const lock=(m=day,w=ink)=>svg(431,100,mark(m)+'<g transform="translate(109 19) scale(.94)">'+word(w)+'</g>');
const tile=(small=false)=>svg(100,100,`<rect width="100" height="100" rx="${small?23:26}" fill="#FAFBFF"/><g transform="${small?'translate(3 3) scale(.94)':'translate(8 8) scale(.84)'}">${mark(day)}</g>`);
for (const [key,m,w] of [['light',day,ink],['dark',night,'#FFF'],['black',mono('#000'),'#000'],['white',mono('#FFF'),'#FFF']]) {
  save('lockup-'+key+'.svg',lock(m,w));
  save('mark-'+key+'.svg',svg(100,100,mark(m)));
  save('word-'+key+'.svg',svg(341,66,word(w)));
}
save('app.svg',tile());
save('favicon.svg',tile(true));
const sign=id=>svg(100,100,mark([day[0],'color-mix(in srgb, #16C5B4 80%, var(--accent))','var(--ink)','currentColor']),id+'class="sign" aria-hidden="true"');
for (const page of ['today-v4','quick']) {
  const path='../'+page+'.html',html=readFileSync(resolve(dest,path),'utf8');
  const next=page==='quick'?html.replace(/<svg [^>]*id="logo"[^>]*>.*?<\/svg>/,sign('id="logo" ')):
    html.replace(/(<button id="identity"[^>]*>).*?(<\/button>)/,'$1'+sign('')+svg(341,66,word(),'class="word" aria-hidden="true"')+'$2');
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
      save('HourInkTemplate-'+n+'.png',await raster(svg(100,100,mark(mono('#000'))),n));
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
  await page.setContent(`<!doctype html><style>*{box-sizing:border-box}body{margin:0;background:#F1F5FC;color:${ink};font:24px "Microsoft YaHei UI";padding:60px 72px}header,footer,.row{display:flex;align-items:center;justify-content:space-between}header{margin-bottom:42px}small{font:600 16px Segoe UI;letter-spacing:3px}article{height:390px;width:50%;display:grid;align-content:center;justify-items:center;background:white;border-radius:36px 0 0 36px;gap:30px}article+article{background:${ink};color:white;border-radius:0 36px 36px 0}article svg{width:465px}section{margin:26px 0 44px;background:white;border-radius:32px;padding:44px 60px}section svg{width:114px}span{display:grid;gap:14px;font:600 17px Segoe UI;letter-spacing:1px}i{width:135px;height:58px;border-radius:12px}footer{font:24px Segoe UI}</style><header><b>HourInk　 /　品牌识别</b><small>DAYBREAK　 /　 01</small></header>
  <div class="row"><article>${lock()}<div>看见时间的去向</div></article><article>${lock(night,'white')}<div>看见时间的去向</div></article></div>
  <section class="row">${tile()}${svg(100,100,mark(mono(ink)))}${[16,20,24].map(n=>'<span><img width="'+n+'" src="data:image/png;base64,'+png[sizes.indexOf(n)].toString('base64')+'">'+n+' px</span>').join('')}${[day[0],day[1],day[3],day[2]].map(c=>'<span><i style="background:'+c+'"></i>'+c+'</span>').join('')}</section>
  <footer><b>HourInk</b><small>WINDOWS　 /　 WEB　 /　 macOS</small></footer>`);
  await page.screenshot({path:resolve(dest,'identity.png')});
} finally {await browser.close()}
