const path=require('node:path'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const {chromium}=require(path.resolve(__dirname,'../../desktop/node_modules/playwright'));
const file=n=>path.resolve(__dirname,'../../desktop/dist/focustrace',n);
(async()=>{
 const b=await chromium.launch({executablePath:process.env.PREVIEW_BROWSER});
 try{
 const p=await b.newPage({viewport:{width:1300,height:804}});
 p.setDefaultTimeout(4000);
 const errors=[];
 p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)});
 p.on('request',r=>{if(!r.url().startsWith('file:')&&!r.url().startsWith('data:'))errors.push(r.url().slice(0,50))});
 const wait=t=>p.waitForTimeout(t);
 const play=n=>p.click('[data-play="'+n+'"]');

 await p.goto(pathToFileURL(file('FocusTrace.html')).href);
 assert.ok(await p.isVisible('#ft-stage'));
 assert.equal(await p.evaluate(()=>sampleOnly && sample),true);
 await p.waitForSelector('#ft-stage',{state:'hidden',timeout:7000});
 await play('page');await p.waitForSelector('.trends');
 await play('page');await p.waitForSelector('#findProgram');
 await play('page');await p.waitForSelector('#reviewMatches');
 await play('page');
 for(let i=0;i<4;i++){
   await play('theme');await wait(200);
   await play('quick');await p.frameLocator('#ft-quick iframe').locator('#apps button').first().waitFor();
   await p.frameLocator('#ft-quick iframe').locator('#close').click();
 }
 await play('sync');await wait(965);assert.equal(await p.innerText('#motionSync span'),'已完成');
 await play('intro');await p.keyboard.press('Escape');
 await play('hide');await p.click('#ft-show');
 for (const width of [1550,1261,1150,1051,960,760,640,380]){
  await p.setViewportSize({width,height:790});await wait(120);
  console.log(width,await p.evaluate(()=>[document.documentElement.scrollWidth,document.querySelector('header').offsetHeight,document.querySelector('#ft-guide').offsetWidth]));
 }
 await p.emulateMedia({reducedMotion:'reduce'});await p.reload();await wait(180);
 assert.equal(await p.isVisible('#ft-stage'),false);assert.deepEqual(errors,[]);
 console.log('passed');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
