// 只为当前操作涉及的内容播放一次动画。同步刷新与系统“减少动态效果”优先。
const dayMotion = (() => {
  const enabled = () => document.documentElement.dataset.motion !== 'reduce' && !!Element.prototype.animate;
  const easing = 'cubic-bezier(.2,.78,.2,1)';
  function play(el, frames, duration, delay = 0) {
    el.animate(frames, { duration, delay, easing, fill: 'backwards' });
  }
  function stagger(parent, selector, frames, duration, interval = 18, limit = 16) {
    const nodes = parent.querySelectorAll(selector);
    for (let i = 0; i < Math.min(nodes.length, limit); i++)
      play(nodes[i], frames, duration, Math.min(190, i * interval));
  }
  const rise = { opacity: [0, 1], translate: ['0 10px', '0 0'] };
  const reveal = { clipPath: ['inset(0 100% 0 0)', 'inset(0 0% 0 0)'] };
  function rows(parent) {
    stagger(parent, '.icon,.dot', { opacity: [0, 1], scale: [0.65, 1] }, 380);
    stagger(
      parent,
      '.duration,.pct,.piece span:nth-last-child(2),.piece em,.parts strong,.parts em,.session > em,.track > span:nth-last-child(-n+2)',
      rise,
      360,
      10,
      32,
    );
    stagger(parent, '.meter i,.stripe', { transformOrigin: ['left', 'left'], scale: ['0 1', '1 1'] }, 580, 30);
  }
  // 最终值始终留在 DOM 中，不让滚动读数改变布局、复制结果或读屏内容。
  function count(parent) {
    const digits = Array.from(parent.querySelectorAll('.big b'));
    if (!digits.length) return;
    const start = performance.now();
    function frame(now) {
      const progress = Math.min(1, Math.max(0, (now - start) / 480));
      const done = progress === 1 || !digits[0].isConnected || !enabled();
      for (const digit of digits) {
        if (done) delete digit.dataset.count;
        else digit.dataset.count = Math.round(Number(digit.textContent) * (1 - (1 - progress) ** 3));
      }
      if (!done) requestAnimationFrame(frame);
    }
    frame(start);
  }
  function screen(parent, reason, previous, current) {
    if (!enabled() || reason === 'silent') return;
    const full = ['load', 'view', 'part', 'start', 'end'].includes(reason);
    if (full) {
      const dir = current > previous ? 1 : -1;
      play(
        parent,
        { opacity: [0.1, 1], translate: [reason === 'view' ? dir * 52 + 'px 0' : '0 16px', '0 0'] },
        410,
      );
      const ring = parent.querySelector('.ring');
      if (ring) {
        ring.classList.add('reveal');
        ring.addEventListener('animationend', () => ring.classList.remove('reveal'), { once: true });
      }
      count(parent);
      rows(parent);
      stagger(parent, '.sub,.parts,.selection h2', rise, 410, 45);
    }
    if (full || reason === 'step') {
      stagger(parent, '.scale span', { opacity: [0, 1], translate: ['-9px 0', '0 0'] }, 360, 45);
      stagger(parent, '.bin small', rise, 360, 10, 96);
      stagger(parent, '.stack', { transform: ['scaleY(0)', 'scaleY(1)'] }, 540, 14, 96);
    }
    if (full || reason === 'zoom' || reason === 'move') {
      stagger(parent, '.ticks span', rise, 360, 24);
      stagger(parent, '.rail', reveal, 590, 25);
    }
    if (full || reason === 'gap') stagger(parent, '.session', rise, 360, 24);
    if (reason === 'more') {
      stagger(parent, '.appLine', rise, 350);
      stagger(parent, '.appLine .meter i', reveal, 540);
    }
    if (reason === 'track' || reason === 'trackApp') {
      const selection = parent.querySelector('.selection');
      play(selection, rise, 330);
      rows(selection);
      stagger(parent, '.track[aria-pressed=true] .rail', reveal, 470);
    }
  }
  function details(dialog) {
    if (!enabled()) return;
    stagger(dialog, '.line', rise, 310, 22, 10);
    stagger(dialog, '.icon', { scale: [0.7, 1] }, 350, 22, 10);
    stagger(dialog, '#detailTitle,.line > span:last-child', rise, 360, 22, 10);
  }
  function report(dialog) {
    if (!enabled()) return;
    play(dialog, { opacity: [0, 1], translate: ['0 15px', '0 0'] }, 280);
    stagger(dialog, '.compareBar .meter i', reveal, 510, 45);
    stagger(dialog, '.hourPlot i', { transform: ['scaleY(0)', 'scaleY(1)'] }, 480, 18, 26);
    stagger(dialog, '.reportRow:not(.tableHeader)', rise, 340, 26, 9);
  }
  function sessions(list) {
    if (enabled()) stagger(list, '.session:nth-child(n+6)', rise, 280, 22);
  }
  return { screen, details, report, sessions };
})();
