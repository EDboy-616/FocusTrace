// Render local design assets only. Run from the repository root with the desktop dependencies.
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const require=createRequire(new URL('../../../desktop/package.json',import.meta.url));
const {chromium}=require('playwright');
const {PNG}=require('playwright-core/lib/utilsBundle');
const url=f=>new URL(f,import.meta.url);
const read=f=>readFileSync(url(f),'utf8').replace(/\r\n/g,'\n').trim();
const save=(file,data)=>writeFileSync(url(file),data);
const hash=str=>createHash('sha256').update(str).digest('hex');
const origin=read('08-original.svg');
const signature=read('../HourInk-E/HourInk-E-padded.svg');
assert.equal(hash(origin),'d156d0731dc2590b665e2dafd84c9416e4e504e0b30c398aa56dd66a7608e53f');
assert.equal(hash(signature),'8fda2fceca4bea22ebd85067dff23e6fe96ec9c5f689e97cca62795125b7cc39');
const black='#000000',white='#FFFFFF',gold='#E3A02C';
const inner=s=>s.slice(s.indexOf('>')+1,s.lastIndexOf('</svg>'));
const mark=(ink,moon=gold)=>inner(origin).replaceAll('#18243D',ink).replace('#E3A02C',moon);
const word=ink=>inner(signature).replaceAll('currentColor',ink);
const svg=(w,h,body)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="HourInk">${body}</svg>`;
const lock=(ink,moon)=>`<g transform="translate(0 18) scale(1.32)">${mark(ink,moon)}</g><g transform="translate(155 20)">${word(ink)}</g>`;
const bg=(w,h,ink)=>`<rect width="${w}" height="${h}" fill="${ink}"/>`;
const tile=(small=false)=>{
 const cut=small?mark(white).replace('width="5.2"','width="7.12"').replace('width="3.5"','width="4.8"'):mark(white);
 return svg(100,100,`<rect width="100" height="100" rx="24" fill="${black}"/><g transform="${small?'translate(5 5) scale(.90)':'translate(9 9) scale(.82)'}">${cut}</g>`);
};
const primary=svg(960,360,bg(960,360,black)+'<g transform="translate(124 80) scale(1.1)">'+lock(white,gold)+'</g>');
save('HourInk.svg',primary);
save('app.svg',tile());
save('favicon.svg',tile(true));
for(const [key,color] of [['light',black],['dark',white]]){
 save('mark-'+key+'.svg',svg(100,100,mark(color)));
 save('lockup-'+key+'.svg',svg(648,180,lock(color)));
 save('word-'+key+'.svg',signature.replaceAll('currentColor',color));
 save('mono-'+key+'.svg',svg(648,180,lock(color,color)));
}
const browser=await chromium.launch({executablePath:process.env.PREVIEW_BROWSER});
try{
 const p=await browser.newPage();
 await p.route('**/*',r=>r.abort());
 async function snap(source,w,h=w){
   await p.setViewportSize({width:w,height:h});
   await p.setContent('<!doctype html><style>body{margin:0}svg{display:block}</style>'+source);
   return p.screenshot({omitBackground:true});
 }
 const hero=await snap(primary,1200,450);
 save('HourInk.png',hero);
 const icons={};
 for(const size of [16,20,24,32,48,64,128,256,512,1024]){
  const rendered=await snap(tile(size<=24),size);
  icons[size]=rendered;
  save('icon-'+size+'.png',rendered);
  const data=PNG.sync.read(rendered).data;
  assert.equal(data[3],0);
  const pixel=(x,y)=>data.readUInt32BE(4*(size*y+x));
  assert.equal(pixel(Math.floor(size/2),size-2),0x000000ff);
  if(size>=64)assert(data.includes(Buffer.from([227,160,44,255])));
 }
 const icon=n=>'<img width="'+n+'" height="'+n+'" src="data:image/png;base64,'+icons[n].toString('base64')+'">';
 const proofs=`<!doctype html><meta charset=utf-8><style>
 *{box-sizing:border-box}body{margin:0;background:white;color:black;font:16px "Segoe UI",sans-serif}
 header{background:#000;display:grid;place-content:center;height:392px}header svg{width:798px}
 section{height:220px;display:flex;align-items:center;justify-content:space-evenly;padding:0 34px}
 article{display:flex;gap:28px;align-items:center}section svg{width:372px}figure{display:grid;justify-items:center;align-items:center;grid-template-rows:76px auto;margin:0;gap:3px}
 figcaption{font-size:14px;color:#606060;font-variant-numeric:tabular-nums}i{height:88px;width:1px;background:#ddd}
 </style><header>${read('lockup-dark.svg')}</header><section>${icon(128)}<i></i><article>${[48,32,24,20,16].map(n=>'<figure>'+icon(n)+'<figcaption>'+n+' px</figcaption></figure>').join('')}</article><i></i>${read('lockup-light.svg')}</section>`;
 await p.setViewportSize({width:1120,height:612});
 await p.setContent(proofs);
 await p.screenshot({path:url('preview.png').pathname.replace(/^\/(.:)/,'$1')});
 console.log('Verified E + 08 source hashes, 10 icon sizes, black background and transparent corners');
}finally{await browser.close()}
