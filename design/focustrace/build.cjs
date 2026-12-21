const fs=require('node:fs'), path=require('node:path');
const file=n=>path.join(__dirname,n);
const read=n=>fs.readFileSync(file(n),'utf8');
const output=path.resolve(__dirname,'../../desktop/dist/focustrace');
const source=n=>fs.readFileSync(path.resolve(__dirname,'..',n),'utf8');
const summary=require('../../shared/contracts/summary.cjs').example();
const loadSvg=name=>read(name+'.svg').trim().replace(' xmlns="http://www.w3.org/2000/svg"','');
const sign=loadSvg('sign'), word=loadSvg('word');
const badge='data:image/svg+xml,'+encodeURIComponent(sign.replace('<svg','<svg xmlns="http://www.w3.org/2000/svg"').replace('currentColor','#05ad95'));
const script=s=>'<script>'+s.replaceAll('</script','<\\/script')+'</script>';
let html=source('today-v4.html');
const extras=['range-charts','trends','applications','review-visual','review'];
const scripts=[...html.matchAll(/<script defer src="([^"]+)"><\/script>/g)].map(m=>m[1]).filter(n=>n!=='brand.js');
const css=[...html.matchAll(/<link rel="stylesheet" href="([^"]+)" \/>/g)].map(m=>m[1]);
scripts.splice(scripts.indexOf('workspace.js'),0,...extras.map(n=>n+'.js'));
css.splice(css.indexOf('pickers.css'),0,...extras.map(n=>n+'.css'));
const combine=files=>files.map(source).join('\n');
let quick=source('quick.html').replace(/<link rel="stylesheet"[^\n]+/g,'').replace(/<script defer src="quick.js"><\/script>/,'<style>'+combine(['day.css','quick.css'])+'</style>').replace('</body>',()=>script(`window.quickView={listen:()=>()=>{},getSummary:async()=>({ok:true,data:{...window.parent.motionPreviewState(),summary:`+JSON.stringify(summary)+`}}),close:()=>parent.motionClose(),total:()=>parent.motionTotal(),app:i=>parent.motionApp(i)};`+source('quick.js').replace(/el\('logo'\).src = .+;/,"el('logo').src = '"+badge+"';"))+'</body>');
html=html.replace(/<link rel="stylesheet" [^\n]+|<script defer src="[^"]+"><\/script>/g,'')
.replace(/<!-- brand:identity -->[\s\S]*?<!-- \/brand:identity -->/,()=>'<button id="identity" title="重播开场" aria-label="FocusTrace · 重播开场">'+sign+word+'</button>')
.replace(/<!-- brand:stage -->[\s\S]*?<!-- \/brand:stage -->/,'')
.replace('assets/timetrace.ico',badge)
.replace('<script src="appearance.js"></script>',()=>script(source('appearance.js').replaceAll('timetrace.','focus-motion-preview.') )+'<style>'+combine(css)+'\n'+read('identity.css')+'</style>')
.replace(/<span id="sourceLabel">.*?<\/span>/,'<span id="sourceLabel" hidden>示例数据</span><button id="motionSync" title="模拟一次同步" aria-label="演示同步"><svg viewBox="0 0 24 24" class="uiIcon"><path d="M4 10a8 8 0 0 1 14-4l2 3m0-5v5h-5M20 14a8 8 0 0 1-14 4l-2-3m0 5v-5h5"/></svg><span>演示同步</span></button><button id="motionQuick" title="打开速览" aria-label="打开速览"><svg class="uiIcon" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 15v-2m4 2V8m4 7v-5"/></svg><span>速览</span></button>')
.replace('</body>',()=>read('identity.fragment').replaceAll('%%SIGN%%',sign).replaceAll('%%WORD%%',word)+scripts.map(n=>script(source(n).replace('const sampleOnly = desktop && window.timeTrace?.mode !== \'local\';','const sampleOnly = true;'))).join('\n')+script(read('identity.js').replace('%%QUICK%%',()=>JSON.stringify(quick)))+'</body>')
.replaceAll('时迹','FocusTrace');
if (!html.includes('const sampleOnly = true;') || !html.includes('id="identity"') ||
    html.includes('%%QUICK%%') || /<script[^>]+src=/.test(html)) throw Error('预览模板已变化，请检查资源及示例模式');
fs.mkdirSync(output,{recursive:true});
const target=path.join(output,'FocusTrace.html');
fs.writeFileSync(target,html);
console.log(target);
