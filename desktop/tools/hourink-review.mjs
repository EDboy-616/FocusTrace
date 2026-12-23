// Exercise the real opening at fixed animation times, then fully decode each film.
import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url)), site=resolve(process.argv[2]||join(root,'../HourInk-site'));
const dir=join(root,'desktop/dist/launch-hourink/preview'),frames=join(dir,'frames');
mkdirSync(frames,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.PREVIEW_BROWSER||undefined});
try{
  const p=await browser.newPage({viewport:{width:1240,height:760}});
  await p.goto(pathToFileURL(join(site,'demo/index.html')).href+'?demo&v=d');
  await p.waitForSelector('#screen .big');
  await p.waitForTimeout(750);
  await p.evaluate(()=>{
    const native=setTimeout;
    window.launchFlight=null;
    window.setTimeout=(cb,delay,...args)=>delay===1880?(window.launchFlight=cb,0):delay===2430?0:native(cb,delay,...args);
    window.focusBrand.replay();
    window.setTimeout=native;
    window.stageTracks=()=>document.querySelector('#ft-stage').getAnimations({subtree:true});
    for(const a of window.stageTracks())a.pause();
    window.startTracks=window.stageTracks();
    const nib=document.querySelector('#ft-name .word path');
    const offsets=[160,230,340].map(t=>{
      for(const a of startTracks)a.currentTime=t;
      return parseFloat(getComputedStyle(nib).strokeDashoffset);
    });
    if(!(offsets[0]>offsets[1] && offsets[1]>offsets[2]))throw Error('Ink is static');
  });
  for(let j=0;j<51;j++){
    await p.evaluate(t=>{
      if(t<1880){ for(const a of startTracks)a.currentTime=t; }
      else if(t<2430){
        if(!window.lastTracks){
          for(const a of startTracks)a.currentTime=1879;
          launchFlight();window.lastTracks=stageTracks().filter(a=>!startTracks.includes(a));
          for(const a of lastTracks)a.pause();
        }
        for(const a of lastTracks)a.currentTime=t-1880;
      }else focusBrand.finish();
    },j*1000/16);
    await p.screenshot({path:join(frames,j+'.png')});
  }
}finally{await browser.close()}
// README generation owns the public GIF. Keep review output in the ignored build directory.
const gif=join(root,'docs/images/hourink-intro.gif');
const log=execFileSync(process.env.FFMPEG||'ffmpeg',['-nostdin','-hide_banner','-loglevel','error',
  '-xerror','-progress','pipe:1','-i',gif,'-f','null','-'],{windowsHide:true,encoding:'utf8'});
assert.equal(Number([...log.matchAll(/^frame=\s*(\d+)\s*$/gm)].at(-1)?.[1]),51);
execFileSync(process.execPath,[join(root,'desktop/tools/hourink-film.mjs'),'--verify'],{stdio:'inherit',windowsHide:true});
