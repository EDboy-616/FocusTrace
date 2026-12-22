// Read-only inspection of both release names and the unpacked Windows payload.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync, createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const require=createRequire(import.meta.url), asar=require('@electron/asar');
const desktop=dirname(dirname(fileURLToPath(import.meta.url)));
const {version}=require('../package.json'), {product,profile,appId,repository}=require('../main/identity.cjs');
const dir=join(desktop,'dist',process.env.TIMETRACE_STAGE==='1'?'candidate':'','v'+version,'installer');
const flat=join(dir,'win-unpacked'), ui=join(flat,'win-unpacked'), res=join(ui,'resources');
const archive=join(res,'app.asar');
assert.deepEqual([product,profile,appId,repository],['HourInk','FocusTrace','local.focustrace','EDboy-616/FocusTrace']);
const files=asar.listPackage(archive).map(f=>f.slice(1).replaceAll('\\','/'));
const bytes=f=>asar.extractFile(archive,join(f));
const source=f=>bytes(f).toString();
assert.equal(JSON.parse(source('package.json')).version,version);
assert(bytes('src/aw-importer/sync.mjs').equals(readFileSync(join(desktop,'../src/aw-importer/sync.mjs'))));
for(const file of files.filter(f=>f.startsWith('design/') && /\.(css|js|html)$/.test(f))){
  const text=source(file);
  if(file!=='design/app-names.js')assert.doesNotMatch(text,/FocusTrace|时迹|See where your attention goes/i,file);
  assert(!file.endsWith('sample.js'));
}
for(const f of ['HourInk.exe','ActivityWatch.txt','LICENSE.ActivityWatch.txt','THIRD-PARTY.txt','Rust-library.html',
  'win-unpacked/HourInk.exe','win-unpacked/LICENSE.electron.txt','win-unpacked/LICENSES.chromium.html',
  'win-unpacked/LICENSE.HourInk.txt','win-unpacked/resources/Recording.exe','win-unpacked/resources/WindowsIcons.exe'])
  assert(statSync(join(flat,f)).size>0,f);
assert(!existsSync(join(flat,'FocusTrace.exe')));
const ico=readFileSync(join(res,'HourInk.ico'));
assert(ico.equals(bytes('design/assets/hourink.ico')));
const sizes=Array.from({length:ico.readUInt16LE(4)},(_,i)=>ico[6+i*16]||256);
for(const n of [16,20,24,32,48,256])assert(sizes.includes(n));
const aw=require('../workers/component.cjs');
await aw.verify(join(res,aw.name));
const assets=[];
for(const prefix of [product,profile]){
  const name=prefix+'-Setup-'+version+'-win-x64.exe', file=join(dir,name), hash=createHash('sha256');
  for await(const chunk of createReadStream(file))hash.update(chunk);
  const digest=hash.digest('hex');
  assert.equal(readFileSync(file+'.sha256','utf8').trim(),digest+'  '+name);
  assets.push({name,size:statSync(file).size,digest:'sha256:'+digest,state:'uploaded'});
}
assert.equal(assets[0].digest,assets[1].digest);
const check=require('../main/updates.cjs');
const release=await check.latest('0.9.5',async()=>Response.json({tag_name:'v'+version,prerelease:false,draft:false,assets}));
assert(release.url.endsWith('/'+assets[0].name));
assert.equal(await check.latest(version,async()=>Response.json({tag_name:'v'+version,prerelease:false,draft:false,assets})),null);
console.log('Release payload, renderer, notices, source, icons, AW and compatibility alias verified',assets);
