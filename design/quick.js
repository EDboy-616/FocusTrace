'use strict';
const el = id => document.getElementById(id);
const bridge = window.quickView;
function applyHue(skin) {
  if (skin?.startsWith('h')) document.documentElement.style.setProperty('--hue', skin.slice(1));
}
applyHue(document.documentElement.dataset.skin);
const duration = (ms, big = false) => {
  const minutes = Math.round(ms/60000);
  if (ms > 0 && ms < 60000) {
    const seconds = Math.round(ms/1000);
    return seconds ? seconds + (big ? '<small>秒</small>' : ' 秒') : '不足 1 秒';
  }
  const h = Math.floor(minutes/60), m = minutes%60;
  if (!big) return (h ? h+'小时' : '') + (m || !h ? m+'分' : '');
  return (h ? h+'<small>小时</small>' : '') + m+'<small>分</small>';
};
const color = i => 'var(--c'+Math.min(i,4)+')';
const periods = ['上午','下午','晚上'];
const sum = values => values.reduce((n,v)=>n+v,0);
function chapters(s) {
  s.periods.forEach((part,i) => {
    const line = document.createElement('div');
    line.className = 'period';
    line.style.setProperty('--color',color(i));
    line.style.setProperty('--share',part.ms/s.total*100+'%');
    line.innerHTML = '<span>'+periods[i]+'</span><strong></strong><b>'+duration(part.ms)+'</b>';
    line.querySelector('strong').textContent = part.name || '—';
    el('plot').append(line);
  });
}
function chart(view,s) {
  const plot = el('plot');
  plot.replaceChildren();
  if (!s.total) return plot.setAttribute('aria-label','暂无活动记录');
  if (view === 'b' || view === 'c')
    plot.setAttribute('aria-label',s.periods.map((part,i) => periods[i]+duration(part.ms)).join('，'));
  if (view === 'b') return chapters(s);
  const maximum = Math.max(...s.hourly), peak = s.hourly.indexOf(maximum);
  const x = i => (i+.5)*320/24;
  const y = n => 80-n/Math.max(1,maximum)*55;
  let svg = view === 'c' ? '' : [0,6,12,18,24].map(h=>'<text y="99" text-anchor="'+(!h?'start':h===24?'end':'middle')+
    '" x="'+(h*320/24)+'">'+String(h).padStart(2,'0')+'</text>').join('');
  if (view === 'a') {
    let path = 'M0 80';
    s.hourly.forEach((n,i) => {
      const mid = i*320/24;
      path += ' C'+mid+' '+y(s.hourly[i-1]||0)+' '+mid+' '+y(n)+' '+x(i)+' '+y(n);
    });
    svg += '<defs><linearGradient id="ocean" x2="0" y2="1"><stop stop-color="var(--c0)" stop-opacity=".52"/>'+
      '<stop offset="1" stop-color="var(--c0)" stop-opacity=".03"/></linearGradient></defs>'+
      '<path d="'+path+' L320 80Z" fill="url(#ocean)"/><path d="'+path+'" fill="none" stroke="var(--c0)" stroke-width="2.6"/>'+
      '<circle cx="'+x(peak)+'" cy="25" r="4" fill="var(--c0)"/>'+
      '<text x="'+Math.min(218,Math.max(1,x(peak)-47))+'" y="12">'+peak+' 时 · '+duration(s.hourly[peak])+'</text>';
  } else if (view === 'c') {
    svg = s.periods.map(({ms:n},i) => {
      const r = 45-i*12, cy=28+i*29;
      return '<circle cx="75" cy="53" r="'+r+'" fill="none" stroke="var(--line)" stroke-width="5"/>'+
        '<circle class="ring" cx="75" cy="53" r="'+r+'" fill="none" stroke="'+color(i)+'" stroke-width="'+(n?6:0)+
        '" transform="rotate(-90 75 53)" pathLength="100" stroke-linecap="round" stroke-dasharray="'+n/s.total*100+' 100"/>'+
        '<circle cx="141" cy="'+(cy-4)+'" r="4" fill="'+color(i)+'"/><text x="153" y="'+cy+'">'+
        periods[i]+'</text><text x="215" y="'+cy+'" text-anchor="end">'+Math.round(n/s.total*100)+
        '%</text><text x="315" y="'+cy+'" text-anchor="end">'+duration(n)+'</text>';
    }).join('')+'<path d="M75 41L78 50L87 53L78 56L75 65L72 56L63 53L72 50Z" fill="var(--accent)"/>';
  } else {
    const bars = s.hourly.map((n,i)=>{
      const height = (80-y(n))*.27;
      return '<rect x="'+(x(i)-4)+'" y="'+(80-height)+'" width="8" rx="2" height="'+Math.max(1,height)+
        '" fill="'+(n?'var(--accent)':'var(--line)')+'"/>';
    }).join('');
    const blocks = s.top.slice(0,4).map(a=>a.ms);
    const other = s.total-sum(blocks);
    if (other > 0) blocks.push(other);
    function tile(list,start,left,top,w,h) {
      if (list.length===1) return '<rect rx="5" x="'+left+'" y="'+top+'" width="'+w+'" height="'+h+'" fill="'+color(start)+'"/>'+
        (start===0 ? '<rect rx="5" x="'+left+'" y="'+top+'" width="'+w+'" height="'+h+'" fill="url(#engraving)"/>' : '');
      const total = sum(list);
      const split = list.length > 3 && list[0] < total*.36 ? 2 : 1;
      const a = list.slice(0,split), b=list.slice(split);
      const ratio = Math.max(.19,Math.min(.81,sum(a)/total));
      const n = ((w>=h?w:h)-4)*ratio;
      return w>=h ? tile(a,start,left,top,n,h)+tile(b,start+split,left+n+4,top,w-n-4,h)
        : tile(a,start,left,top,w,n)+tile(b,start+split,left,top+n+4,w,h-n-4);
    }
    svg += '<defs><pattern id="engraving" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(38)">'+
      '<path d="M0 0V6" stroke="white" stroke-width="1.4" opacity=".21"/></pattern></defs>'+
      tile(blocks,0,0,2,320,56)+bars;
  }
  // SVG 仅拼装摘要中的数值。应用名称始终用 textContent。
  plot.innerHTML = '<svg viewBox="0 0 320 106" aria-hidden="true" preserveAspectRatio="'+(view==='c'?'xMidYMid meet':'none')+'">'+svg+'</svg>';
  if (view !== 'c') plot.setAttribute('aria-label','峰值 '+peak+' 时，'+duration(s.hourly[peak]));
}
function draw(state) {
  const { view, theme, skin, palette = 'custom', motion, font, material = 'solid', sample, paused, summary:s } = state;
  applyHue(skin);
  Object.assign(document.documentElement.dataset,{view,theme,skin,palette,motion,font,material});
  el('content').hidden = !s;
  el('empty').hidden = !!s;
  if (!s) {
    el('empty').textContent = '暂时读不到用时记录';
    el('state').textContent = '';
    return;
  }
  const [,m,d] = s.date.split('-');
  el('label').textContent = sample ? '示例用时' : '今日用时'+(s.estimates?' · 含估算':'');
  el('amount').innerHTML = duration(s.total,true);
  el('change').innerHTML = s.delta == null ? '昨日同期 —' : '较昨日同期<b>'+
    (s.delta === 0 ? '持平' : (s.delta>0?'↑ ':'↓ ')+duration(Math.abs(s.delta)))+'</b>';
  chart(view,s);
  const apps = el('apps');
  apps.replaceChildren();
  s.top.slice(0,3).forEach((a,i) => {
    const item = document.createElement('button');
    const ratio = s.total ? a.ms/s.total*100 : 0;
    item.innerHTML = '<i></i><span class="name"></span><span class="track" aria-hidden="true"></span>'+
      '<span class="share"></span><b>'+duration(a.ms)+'</b>';
    item.style.setProperty('--color',color(i));
    item.style.setProperty('--ratio',ratio+'%');
    item.querySelector('.name').textContent = a.name;
    item.querySelector('.share').textContent = (ratio && ratio<.5 ? '<1' : Math.round(ratio))+'%';
    item.title = a.name;
    item.onclick = () => bridge.app(i);
    apps.append(item);
  });
  const stamp = s.through && new Date(s.through);
  const time = stamp && (stamp.toDateString()===new Date().toDateString() ? '' :
    (stamp.getMonth()+1)+'/'+stamp.getDate()+' ')+stamp.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const health = state.health;
  const missing = state.macOS && [health?.window,health?.afk].some(value=>value==='missing' || value==='empty');
  const flag = !state.authorized && state.authorized !== undefined ? '未授权' : paused ? '暂停' :
    health && health.state !== 'online' ? (health.installation === 'stopped' ? '未启动' : '离线') :
    missing ? '检查来源' : state.quality === 'stale' ? '记录延迟' : state.quality === 'gap' ? '有缺口' :
    s.offline ? '离线' : s.pending ? '待确认' : '';
  el('state').toggleAttribute('data-warn',!!flag);
  el('state').textContent = sample ? Number(m)+' 月 '+Number(d)+' 日' :
    flag ? flag+(time?' · '+time:'') : time?'更新到 '+time:'还没同步';
  el('state').title = time ? '记录更新到 '+time : el('state').textContent;
}
el('total').onclick = el('open').onclick = () => bridge.total();
// 内嵌预览的主界面就在卡片后方，收起卡片即可回到原页。
el('openMain').onclick = () => bridge.openMain ? bridge.openMain() : bridge.close();
window.addEventListener('keydown', e => { if (e.key==='Escape') bridge.close(); });
el('close').onclick = () => bridge.close();
const off = bridge.listen(draw);
window.addEventListener('pagehide',off,{once:true});
const unavailable = () => { el('empty').textContent = '暂时读不到用时记录'; };
bridge.getSummary().then(result => result.ok ? draw(result.data) : unavailable())
  .catch(unavailable).finally(() => window.dispatchEvent(new Event('quick-rendered')));
