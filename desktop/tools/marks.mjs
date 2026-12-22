// 软件图标均由同一矢量源直接渲染到各档尺寸。预览与交付共用图形。
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const dest = fileURLToPath(new URL('../icons/', import.meta.url));
mkdirSync(dest,{recursive:true});
const marks = [
  ['jade','FocusTrace','翡翠绿 · 取自页首的三道刻度','#16866e','#013f39',`
    <g transform="translate(14 0) skewX(-12)" fill="url(#gold)">
      <rect x="23" y="49" width="13" height="28" rx="6.5"/>
      <rect x="43" y="35" width="13" height="42" rx="6.5"/>
      <rect x="63" y="21" width="13" height="56" rx="6.5"/>
    </g>
    <circle cx="38" cy="30" r="8" fill="#ffd478"/>`],
  ['sun','日轮','暮蓝与金 · 日晷投下时间的影子','#253954','#101931',`
    <circle cx="50" cy="50" r="34" fill="url(#sun)"/>
    <path d="M50 16A34 34 0 0 1 79.45 67L50 50Z" fill="#fff1b0"/>
    <path d="M50 50L79.45 67A34 34 0 0 1 45 83.63Z" fill="#f57139"/>
    <path d="M50 29V50L67 60" stroke="#192039" fill="none" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`],
  ['orbit','星轨','蓝紫色 · 穿过轨道的星光','#7966ec','#331883',`
    <circle cx="49" cy="51" r="26" fill="none" stroke="url(#ice)" stroke-width="8"/>
    <path d="M23 51C-14 90 63 73 83 40" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/>
    <path d="M72 9Q75 24 89 26Q75 29 72 43Q69 29 55 26Q69 24 72 9" fill="#ffe095"/>`],
  ['wave','潮时','深海蓝 · 波峰汇成钟面','#118cdd','#103ea7',`
    <path d="M18 52A32 32 0 0 1 82 50" stroke="#fff" stroke-width="8" stroke-linecap="round" fill="none"/>
    <path d="M17 60C36 28 54 78 83 46Q77 83 47 83Q27 82 17 60" fill="url(#ice)"/>
    <path d="M42 53L61 35" stroke="#ffdf86" stroke-width="8" stroke-linecap="round"/>`]
];
marks.push(
  ['ribbon','折痕','极简  /  悬折字母 T','#101319','#101319',`
    <path d="M18 22H83L73 39H8Z" fill="#f5ffed" transform="translate(4 0)"/>
    <path d="M46 39H66L43 80H23Z" fill="#c9fd66"/>
    <path d="M46 39H66L57 55Z" fill="#77ba26"/>`],
  ['tile','拾光','极简  /  拼接版图','#1649ec','#1649ec',`
    <path d="M20 26Q20 20 26 20H46V80H26Q20 80 20 74Z" fill="#fff"/>
    <path d="M53 20H74Q80 20 80 26V46H53Z" fill="#b4eeff"/>
    <path d="M53 53H80V74Q80 80 74 80H53Z" fill="#ffde72"/>`],
  ['petal','花笺','极简  /  负形留白','#50213b','#50213b',`
    <g fill="#ffb2ba">
    <path id="leaf" d="M47 47H30Q17 47 17 34V17H34Q47 17 47 30Z"/>
    <use href="#leaf" transform="rotate(90 50 50)"/>
    <use href="#leaf" transform="rotate(180 50 50)"/>
    <use href="#leaf" transform="rotate(270 50 50)"/></g>
    <path d="M53 47V30Q53 17 66 17H83V34Q83 47 70 47Z" fill="#fff2ca"/>`],
  ['glass','山岚','拟态  /  磨砂叠片','#effafc','#bfd5e7',`
    <g transform="translate(50 50) scale(.88 .87)">
    <path d="M-35 20L-5 -23L36 18L7 35H-9Z" fill="#2a6580" filter="url(#blur)" opacity=".4"/>
    <rect x="-27" y="-27" width="54" height="54" rx="11" transform="rotate(45) translate(-7 -7)" fill="url(#violet)" />
    <rect x="-27" y="-27" width="54" height="54" rx="11" transform="rotate(45)" fill="url(#blue)" opacity=".9" stroke="#c3faff" stroke-width=".9"/>
    <rect x="-27" y="-27" width="54" height="54" rx="11" transform="rotate(45) translate(7 7)" fill="url(#aurora)" opacity=".83" stroke="#daffff" stroke-width="1"/>
    </g>`],
  ['folded','飞页','拟态  /  橙色折纸','#ff9845','#fa4426',`
    <path d="M25 30Q22 30 22 36V78L53 66V20Z" fill="#af2d13" opacity=".52" filter="url(#blur)"/>
    <path d="M21 28Q21 24 25 23L53 14V60L21 59Z" fill="url(#pearl)"/>
    <path d="M24 31L53 20L53 46L77 73L40 71Z" fill="#ffcb56"/>
    <path d="M21 27Q21 33 26 36L63 63L78 73Q77 76 73 77L48 85L24 66Q21 63 21 59Z" fill="url(#sun)"/>
    <path d="M47 51L78 27V73L57 58Z" fill="#ffefd2"/>
    <path d="M21 27L53 14V46Z" fill="#fff9e5"/>`],
  ['ink','印记','拟态  /  墨色压印','#404645','#101413',`
    <g stroke-linecap="round" stroke-width="12" fill="none" transform="skewX(-13) translate(11 0)">
    <path d="M31 73V44M52 73V28M73 73V56" stroke="#606765" filter="url(#blur)"/>
    <path d="M29 70V41M50 70V25M71 70V53" stroke="#030606" stroke-width="14" filter="url(#blur)"/>
    <path d="M30 71V42M51 71V26M72 71V54" stroke="url(#aurora)"/>
    </g><path d="M66 22L69 31L78 34L69 37L66 46L63 37L54 34L63 31Z" fill="#fae0a3" transform="translate(9 -4)"/>`]
);
// FocusTrace 当前图标：C2 连笔符号。16/20 px 只画符号，24 px 起放在深色圆角方块上。
const focusPath='M30 32C35 11 43 1 60 1C71 1 78 9 75 17C73 24 62 23 62 16C62 12 58 11 55 14C51 17 49 22 47 30C68 29 84 24 98 19C108 16 113 29 102 34C94 37 87 39 79 41L73 73C72 80 74 83 80 81C89 77 95 83 91 91C88 97 80 100 73 99C58 98 53 89 56 72L61 44L44 46L38 76C35 91 27 100 14 99C4 99 -2 94 1 85C3 79 9 75 15 78C20 80 22 76 23 70L27 48C20 49 15 52 11 56C4 63 -3 57 2 47C7 38 17 34 30 32Z';
const focusGlyph=(color,scale,x,y)=>`<g transform="translate(${x} ${y}) scale(${scale})" fill="${color}"><path d="${focusPath}"/></g>`;
const focusTile=`<rect x="2" y="2" width="96" height="96" rx="22" fill="#0b2539"/>`+focusGlyph('#28d8ad',.67,13.5,16.5);
const focusBare=focusGlyph('#28d8ad',.9,.9,5);
const focusSvg=art=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256">${art}</svg>`;
function svg([name,,,c,d,art]) {
  const grad = (id,a,b) => `<linearGradient id="${id}" x2=".6" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256">
    <defs>${grad('base',c,d)}${grad('sun','#fff49f','#ff933a')}${grad('gold','#fffde6','#94ffe3')}${grad('ice','#edffff','#67ddff')}${grad('cyan','#aeffff','#0281fd')}${grad('blue','#6af6fe','#2556e4')}${grad('teal','#04d9ad','#038278')}${grad('pink','#ffcb6f','#fc3469')}${grad('aurora','#bfffea','#00cdbd')}${grad('sky','#fff','#49dfff')}${grad('violet','#634ded','#2526a6')}
    ${grad('well','#7a8495','#fff')}${grad('inset','#a6b0c0','#e6ebf5')}${grad('pearl','#fff','#dee3ec')}${grad('graphite','#080909','#656769')}
    <linearGradient id="tangerine"><stop stop-color="#c34b0f"/><stop offset="1" stop-color="#ffa865"/></linearGradient>
    <filter id="blur" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="2.1"/></filter>
    <clipPath id="mask"><rect x="3" y="3" width="94" height="94" rx="22"/></clipPath>
    <linearGradient id="rim" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".6"/><stop offset=".56" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#071621" stop-opacity=".3"/></linearGradient></defs>
    ${['jade','sun','wave','orbit'].includes(name)?`<rect width="96" height="96" x="2" y="2" rx="23" fill="url(#base)" stroke="${c}" stroke-width="1.5"/>`:['ribbon','tile','petal'].includes(name)?`<rect x="3" y="3" width="94" height="94" rx="22" fill="url(#base)"/>`:`<g clip-path="url(#mask)"><rect width="100" height="100" fill="url(#base)"/><rect x="4" y="4" width="92" height="92" rx="21" stroke="url(#rim)" fill="none" stroke-width="2"/></g>`}${art}</svg>`;
}
const browser = await chromium.launch();
try {
  const page=await browser.newPage({viewport:{width:1120,height:450}});
  const sources = marks.map(mark => 'data:image/svg+xml;base64,'+Buffer.from(svg(mark)).toString('base64'));
  const uri = art => 'data:image/svg+xml;base64,'+Buffer.from(focusSvg(art)).toString('base64');
  function pack(sizes, encoded) {
    const header=Buffer.alloc(6+16*sizes.length);
    header.writeUInt16LE(1,2); header.writeUInt16LE(sizes.length,4);
    let offset=header.length;
    const images=encoded.map((data,j)=>{
      const buf=Buffer.from(data,'base64'), p=6+j*16;
      header[p]=header[p+1]=sizes[j]%256;
      header.writeUInt16LE(1,p+4); header.writeUInt16LE(32,p+6);
      header.writeUInt32LE(buf.length,p+8); header.writeUInt32LE(offset,p+12);
      offset+=buf.length; return buf;
    });
    return Buffer.concat([header,...images]);
  }
  async function raster(list, sizes, mixed) {
    return page.evaluate(async ({list,sizes,mixed}) => {
      const load = async src => { const img=new Image(); img.src=src; await img.decode(); return img; };
      const imgs = await Promise.all(list.map(load));
      return sizes.map(s => {
        const canvas=document.createElement('canvas'); canvas.width=canvas.height=s;
        const img = mixed ? (s<24 ? imgs[1] : imgs[0]) : imgs[0];
        canvas.getContext('2d').drawImage(img,0,0,s,s);
        return canvas.toDataURL().split(',')[1];
      });
    }, {list,sizes,mixed});
  }
  const iconSizes=[16,20,24,32,40,48,64,128,256];
  for (const [i,[name]] of marks.entries()) {
    const file = i < 4 ? new URL('../../design/assets/'+name+'.ico',import.meta.url) : dest+name+'.ico';
    writeFileSync(file, pack(iconSizes, await raster([sources[i]], iconSizes, false)));
  }
  // 程序与托盘图标：小尺寸只画 C2，大尺寸使用深色圆角方块；网页图标始终使用方块。
  writeFileSync(dest+'focustrace.ico', pack(iconSizes, await raster([uri(focusTile),uri(focusBare)], iconSizes, true)));
  const webSizes=[16,20,24,32,48,64];
  writeFileSync(new URL('../../design/assets/timetrace.ico',import.meta.url), pack(webSizes, await raster([uri(focusTile)], webSizes, false)));
  const focusSrc = uri(focusTile);
  await page.setContent(`<style>*{box-sizing:border-box}body{margin:0;color:#1a292b;background:#f2f4f4;font:15px 'Microsoft YaHei UI';padding:32px 40px}
    header,main,section,footer{display:flex;align-items:center}header{justify-content:space-between;margin-bottom:25px}
    strong{font-size:25px}small{font:600 12px 'Segoe UI';letter-spacing:2px;color:#50716c}main{gap:16px}
    article{border-radius:18px;flex:1;text-align:center;overflow:hidden;background:white;padding-top:26px}
    h2{margin:18px 0 6px;font-size:19px}p{margin:0 0 18px;color:#637275;font-size:13px}
    section,footer{justify-content:space-evenly;height:60px;background:#20272c}footer{background:#e4e9eb}
    b{font:600 14px 'Segoe UI';color:#66817d;margin-right:9px}</style>
    <header><strong>FocusTrace　软件图标</strong><small>FOCUSTRACE　/　WINDOWS　 ·　 32　24　16 PX</small></header>
    <main>${marks.slice(0,4).map(([,name,desc],i)=>{
      const img=w=>'<img width="'+w+'" src="'+sources[i]+'">';
      const line=[32,24,16].map(img).join('');
      return '<article>'+img(116)+'<h2><b>'+('ABCD'[i])+'</b>'+name+'</h2><p>'+desc+'</p><section>'+line+'</section><footer>'+line+'</footer></article>';
    }).join('')}</main>`);
  await page.screenshot({path:dest+'options.png',fullPage:true});
  await page.setViewportSize({width:1170,height:510});
  const board=[['FocusTrace','C2 连笔符号 · 当前程序与托盘图标',focusSrc],['印记','拟态  /  墨色压印 · v0.5.1 临时图标',sources[4]],['折痕','极简  /  悬折字母 T',sources[5]],['拾光','极简  /  拼接版图',sources[6]],['花笺','极简  /  负形留白',sources[7]],['山岚','拟态  /  磨砂叠片',sources[8]],['飞页','拟态  /  橙色折纸',sources[9]]];
  await page.setContent(`<style>*{box-sizing:border-box}body{margin:0;font:15px 'Microsoft YaHei UI';background:#f3f6fb;color:#162742}
    header,section,main,footer{display:flex;align-items:center}header{justify-content:space-between;margin:23px 46px}
    strong{font-size:24px}small{font:600 12px 'Segoe UI';letter-spacing:2px;color:#536788}main{height:220px}
    article{text-align:center;flex:1}h2{margin:10px 0 5px;font-size:19px}p{margin:0 0 15px;color:#586782;font-size:13px}
    section{background:radial-gradient(ellipse at 65% 110%,#245dff,transparent 52%),radial-gradient(ellipse at 35% -20%,#508ddd,transparent 60%),linear-gradient(112deg,#112450,#063c96 55%,#0a1d58);height:145px;color:white;text-shadow:0 1px 3px black}
    footer{height:57px;background:#dfe9ff}img{filter:drop-shadow(0 3px 2px #1226502b)}b{color:#7286a5;margin-right:12px}</style>
    <header><strong>FocusTrace　桌面图标</strong><small>EXE　 /　 DESKTOP 48 PX　 /　 TASKBAR 24 PX</small></header>
    ${['main','section','footer'].map((tag,j)=>'<'+tag+'>'+board.map(([name,desc,src],i)=>{
      const img='<img width="'+[112,48,24][j]+'" src="'+src+'">';
      return '<article>'+img+(!j?'<h2><b>'+(i+1)+'</b>'+name+'</h2><p>'+desc+'</p>':j===1?'<div>FocusTrace</div>':'')+'</article>';
    }).join('')+'</'+tag+'>').join('')}`);
  await page.screenshot({path:dest+'brand.png'});
} finally {await browser.close()}
