'use strict';

// 用原生轻触关闭浮层。不会锁住总览，也不触发授权或同步。
(() => {
  const api = window.timeTrace.desktop;
  function guide(replay = false) {
    if (document.querySelector('dialog[open], #ftGuide') || document.hidden) return;
    const card = document.createElement('aside');
    card.id = 'ftGuide';
    card.popover = 'auto';
    card.setAttribute('aria-labelledby','guideTitle');
    card.innerHTML = `
      <div aria-live="polite"><strong id="guideTitle"></strong><p></p></div>
      <footer><button type="button">跳过</button>
        <span aria-hidden="true"></span><button type="button"></button></footer>`;
    document.body.append(card);
    const [skip,next] = card.querySelectorAll('button');
    let second = false;
    function place() {
      const label = $('#sourceLabel');
      const wide = label.getClientRects().length > 0;
      const target = second ? (wide ? label : $('#settingsButton')) : $('#pages [data-page="overview"]');
      const rect = target.getBoundingClientRect();
      const mid = rect.left + rect.width/2;
      card.dataset.step = second ? '2' : '1';
      $('#guideTitle').textContent = second ? '随时查看同步状态' : sample ? '先用示例逛一逛' : '从今天的用时开始';
      card.querySelector('p').textContent = second ?
        (wide ? '点这里打开「数据与同步」。' : '打开设置，选择「数据与同步」。')+
        (api.macOS ? (sample ? '示例模式不会读取本机活动。' : '授权读取 ActivityWatch 后，可以同步或暂停导入。') :
          sample ? '切换到本机记录，授权后再同步。' : '可以立即同步，也可以暂停读取。') :
        (sample ? '这里是示例数据，还没读取你的活动。' : '总览会显示今天各应用的使用时间。')+
        '想看哪天最忙，点「趋势」。';
      next.textContent = second ? '知道了' : '下一步';
      const left = Math.max(14,Math.min(innerWidth-card.offsetWidth-14,mid-card.offsetWidth/2));
      card.style.left = left+'px';
      card.style.top = Math.max(64,rect.bottom+14)+'px';
      card.style.setProperty('--tip',Math.max(18,Math.min(card.offsetWidth-18,mid-left))+'px');
    }
    skip.onclick = () => card.hidePopover();
    next.onclick = () => {
      if (second) return card.hidePopover();
      second = true;
      place();
    };
    card.addEventListener('beforetoggle',event=>{
      if (event.newState !== 'closed') return;
      window.removeEventListener('resize',place);
      card.remove();
    });
    card.showPopover();
    place();
    window.addEventListener('resize',place);
    save('guide','done');
    if (replay) next.focus();
  }
  $('#replayGuide').onclick = () => {
    $('#closeSettings').click();
    $('#settings').addEventListener('close',()=>guide(true),{once:true});
  };
  if (!api.guide || read('guide')) return;
  const stage = $('#ft-stage');
  function ready() {
    if (!stage.hidden || document.hidden) return;
    observer.disconnect();
    document.removeEventListener('visibilitychange',ready);
    requestAnimationFrame(()=>guide());
  }
  const observer = new MutationObserver(ready);
  observer.observe(stage,{attributes:true,attributeFilter:['hidden']});
  document.addEventListener('visibilitychange',ready);
  ready();
})();
