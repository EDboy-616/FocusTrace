// Exercise the real opening at fixed animation times, then fully decode each film.
import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url)), site=resolve(process.argv[2]||join(root,'../HourInk-site'));
const dir=join(root,'desktop/dist/hourink/media'),frames=join(dir,'frames');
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
    // Sample the actual contour, including the channel through the hourglass.
    const path=document.querySelector('#ft-figure .sign path');
    const shapes=[160,400,620].map(t=>{
      for(const a of startTracks)a.currentTime=t;
      return getComputedStyle(path).d.split('Z')[1];
    });
    if(shapes.some(s=>!s) || new Set(shapes).size!==3)throw Error('Ink drop is static');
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
const ff=(...args)=>execFileSync(process.env.FFMPEG||'ffmpeg',['-nostdin','-y','-hide_banner',...args],{windowsHide:true,encoding:'utf8',stdio:['ignore','pipe','pipe']});
ff('-loglevel','error','-framerate','16','-i',join(frames,'%d.png'),'-vf','scale=744:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse=dither=bayer',join(root,'docs/images/hourink-intro.gif'));
let lines=[];
for(const [name,seconds] of Object.entries({film:28,short:15,vertical:15,silent:12})){
  const file=join(dir,name+'.mp4');
  const result=ff('-xerror','-loglevel','error','-progress','pipe:1','-i',file,'-map','0','-f','null','-');
  const n=Number([...result.matchAll(/^frame=(\d+)$/gm)].at(-1)?.[1]);
  assert.equal(n,seconds*30);
  const audio=ff('-loglevel','error','-i',file,'-map','0:a?','-map','0:v','-f','streamhash','-hash','sha256','pipe:1');
  assert.equal(audio.includes(',a,'),name!=='silent');
  const entry=name+' '+n+' frames\n'+audio;
  lines.push(entry);console.log(entry);
  ff('-loglevel','error','-i',file,'-vf',name==='vertical'?'fps=1/3,scale=240:-1,tile=5x1':'fps=1,scale=320:-1,tile=4x'+Math.ceil(seconds/4),'-frames:v','1',join(dir,name+'-review.jpg'));
}
writeFileSync(join(dir,'decoded.txt'),lines.join('\n'));
