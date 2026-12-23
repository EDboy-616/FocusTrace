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
// Rebuild and validate the two masters before consuming any generated asset.
await import('../../docs/brand/HourInk-E08/render.mjs');
const {master,vector}=await import('./signature.mjs');
for(const name of ['app','favicon'])save(name+'.svg',vector(name));
for(const name of ['mark','word','lockup']){
  for(const [theme,mono,ink] of [['light','black','#000000'],['dark','white','#FFFFFF']]){
    const src=vector(name+'-'+theme);
    save(name+'-'+theme+'.svg',src);
    save(name+'-'+mono+'.svg',src.replaceAll('#E3A02C',ink));
  }
}
const inline=(name,id='')=>vector(name+'-light')
  .replace('role="img" aria-label="HourInk"',id+'class="'+(name==='mark'?'sign':'word')+'" aria-hidden="true"')
  .replaceAll('#000000','currentColor').replace('<path d="M50 3','<path class="moon" d="M50 3');
function update(path,re,replace){
  const src=readFileSync(path,'utf8');
  if(!re.test(src))throw Error('Missing brand slot in '+path);
  writeFileSync(path,src.replace(re,replace));
}
const identity=path=>update(path,/(<button id="identity"[^>]*>).*?(<\/button>)/s,'$1'+inline('mark')+inline('word')+'$2');
identity(resolve(root,'design/today-v4.html'));
update(resolve(root,'design/quick.html'),/<svg [^>]*id="logo"[^>]*>.*?<\/svg>/s,inline('mark','id="logo" '));
if(process.argv[2]){
  const site=resolve(process.argv[2]);
  identity(resolve(site,'demo/index.html'));
  for(const file of ['brand.css','brand.js','day.css','runtime.css'])save(resolve(site,'demo',file),readFileSync(resolve(root,'design',file)));
  for(const [file,key] of [['hourink','lockup-light'],['hourink-dark','lockup-dark'],['favicon','favicon']])
    save(resolve(site,'assets',file+'.svg'),vector(key));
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
    const bytes=n===40||n===96 ? await raster(vector('app'),n) : master('icon-'+n+'.png');
    png.push(bytes);
    if(n<=32) {
      save('tray-'+n+'.png',bytes);
      save('HourInkTemplate-'+n+'.png',await raster(vector('mark-light').replace('#E3A02C','#000000').replace('width="5.2"','width="7.12"').replace('width="3.5"','width="4.8"'),n));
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
  save('../assets/hourink.png',master('icon-1024.png'));
  save('../../docs/images/hourink.svg',vector('lockup-light'));
  save('../../docs/images/hourink-dark.svg',vector('lockup-dark'));
  save('identity.png',master('preview.png'));
} finally {await browser.close()}
