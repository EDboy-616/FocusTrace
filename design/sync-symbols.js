'use strict';

// 只为侧滑设置样稿绘制端点。所有方案共用同一帧星流，便于比较符号本身。
const syncSymbols = (() => {
  const types = {pulse:'脉冲',spark:'星芒',meter:'声纹',orbit:'轨道'};
  const labels = {
    live:'记录正常', ready:'已连接，等待记录', pause:'同步已暂停',
    issue:'记录延迟', down:'连接断开', locked:'未授权', sample:'示例模式'
  };
  const paths = {
    live:'M12 20.4l5.3 5.3L28.5 14', ready:'M20 14v6l4.5 2.7',
    pause:'M16.6 14v12m6.8-12v12',
    issue:'M20 12.6v9.3m0 5.1v.3',
    down:'M13.6 13.6l12.8 12.8m-12.8 0 12.8-12.8',
    locked:'M14 18h12v10H14zM16.3 18v-3.4a3.7 3.7 0 1 1 7.4 0V18',
    sample:'M12 16l8-4 8 4-8 4zM12 21l8 4 8-4m-16 4.5 8 4 8-4'
  };
  const star = '<path class="solid" d="M20 1Q22.5 17.5 39 20Q22.5 22.5 20 39Q17.5 22.5 1 20Q17.5 17.5 20 1Z"/>';
  const sources = {
    pulse:'<path class="pulse-line" d="M8 20h6l3.5-8 5.3 16 3.3-8H32"/>',
    spark:'<g transform="translate(-1 2) scale(.92)">'+star+'</g>',
    meter:[9,14.5,20,25.5,31].map(x=>'<path class="bar" d="M'+x+' 9v22"/>').join(''),
    orbit:'<circle class="solid" cx="20" cy="20" r="5.6"/>'
  };
  function icon(type,key) {
    const frame = {
      pulse:'<circle cx="20" cy="20" r="16.4" stroke-width="2.25"/>',
      spark:'<g class="twinkle"><g transform="translate(28 -2) scale(.31)">'+star+'</g><g transform="translate(27 28) scale(.24)">'+star+'</g></g>',
      meter:'',
      orbit:'<circle cx="20" cy="20" r="14.6" stroke-width="2" opacity=".55"/>'+
        (key ? '<path d="M5.7 20.7C-5 36.5 9 36 20 31M34.3 19.3C45 3.5 31 4 20 9" stroke-width="1.5" opacity=".65"/>' :
          '<ellipse cx="20" cy="20" rx="21.4" ry="6.5" transform="rotate(-32 20 20)" opacity=".68" stroke-width="1.5"/>')+
        '<g class="satellite"><circle class="solid" cx="20" cy="5.4" r="3.3"/></g>'
    };
    let glyph = sources[type];
    if (key) {
      const scale = type==='spark' ? (key==='live' ? 1.55 : 1.25) : type==='orbit' ? .87 : 1;
      glyph = '<g transform="translate(20 20) scale('+scale+') translate(-20 -20)">'+
        (key==='ready' && (type==='meter'||type==='spark') ? '<circle cx="20" cy="20" r="10" stroke-width="2.2"/>' : '')+
        '<path class="mark" d="'+paths[key]+'"/></g>';
    }
    return '<svg viewBox="0 0 40 40" aria-hidden="true">'+frame[type]+glyph+'</svg>';
  }
  function create(element,interactive=false) {
    element.classList.add('starPair');
    element.innerHTML='<span class="sourceIcon"></span><canvas aria-hidden="true"></canvas><span class="resultIcon"></span>';
    const [source,canvas,result] = element.children;
    const ctx = canvas.getContext('2d');
    let bars, orbit, kind, current;
    for (const node of [source,result]) {
      node.setAttribute('role','img');
      if (interactive) node.tabIndex=0;
    }
    function label(node,text) {
      node.setAttribute('aria-label',text);
      node.dataset.tip=text;
    }
    function update(type,key) {
      if (kind===type && current===key) return;
      kind=element.dataset.type=type;
      current=element.dataset.status=key;
      source.innerHTML=icon(type,key==='sample'?'sample':null);
      result.innerHTML=icon(type,key);
      label(source,key==='sample'?'示例数据':'ActivityWatch');
      label(result,labels[key]);
      bars=source.querySelectorAll('.bar');
      orbit=element.querySelectorAll('.satellite');
    }
    function draw({time,flow,gap},dark,still) {
      const w=canvas.clientWidth,h=canvas.clientHeight,k=Math.min(2,devicePixelRatio);
      if (!w || !h) return;
      if (canvas.width!==Math.round(w*k) || canvas.height!==Math.round(h*k)) {
        canvas.width=Math.round(w*k);
        canvas.height=Math.round(h*k);
      }
      ctx.setTransform(k,0,0,k,0,h*k/2);
      ctx.clearRect(0,-h/2,w,h);
      syncStardust.draw(ctx,w,h,time,flow,gap,dark);
      // 两端交替亮起，收到回应时保留清晰的对勾。停止时回到静态图形。
      const strength = !still && current==='live' ? flow : 0;
      const phase = time*Math.PI/2.25;
      const beat = Math.cos(phase);
      source.style.setProperty('--beat',strength*Math.max(0,beat)**5);
      result.style.setProperty('--beat',strength*Math.max(0,-beat)**5);
      bars.forEach((bar,i)=>{
        const y = [.32,.7,1,.62,.35][i]+strength*.19*Math.sin(time*5+i*1.65);
        bar.style.transform='scaleY('+y+')';
      });
      orbit.forEach((node,i)=>{
        const angle=(i?155:-25)+(i?-1:1)*(current==='live' && !still ? time*39 : 0);
        node.style.transform='rotate('+angle+'deg)';
      });
    }
    return {draw,update};
  }
  return {types,labels,create};
})();
