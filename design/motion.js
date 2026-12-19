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
    stagger(parent, '.icon', { opacity: [0, 1], scale: [0.65, 1] }, 380);
    stagger(
      parent,
      '.sunAmount,.sunPhases strong,.sunPhases em,.tideAmount,.tideKeySum,.orbitRatio,.orbitAmount',
      rise,
      360,
      10,
      32,
    );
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
      stagger(parent, '.sunTile', { opacity: [0, 1], scale: [0.95, 1], translate: ['0 12px', '0 0'] }, 510, 55);
      stagger(parent, '.sunPhases button, .sunSpan, .sunAll', rise, 420, 44);
      count(parent);
      rows(parent);
      stagger(parent, '.bookCaption, .sunCompare, .tideScope, .orbitStats h2', rise, 410, 45);
    }
    if (full || reason === 'step') {
      stagger(parent, '.tideY span', rise, 350, 30);
      stagger(parent, '.tideX span', rise, 360, 24);
      stagger(parent, '.tideWater', reveal, 620);
      stagger(parent, '.tideKey,.tideApp', rise, 350, 30);
    }
    if (full || reason === 'zoom' || reason === 'move') {
      stagger(parent, '.ticks span,.orbitLabels span', rise, 360, 24);
      stagger(parent, '.rail,.orbitStrip', reveal, 590, 25);
    }
    if (full || reason === 'gap') stagger(parent, '.bookEntry', rise, 360, 24);
    if (reason === 'more') {
      stagger(parent, '.appLine', rise, 350);
      stagger(parent, '.appLine .meter i', reveal, 540);
    }
    if (full || reason === 'track') {
      stagger(parent, '.orbitInner path, .orbitShare, .orbitStats', rise, 420, 30);
    }
  }
  function details(dialog) {
    if (!enabled()) return;
    stagger(dialog, '.line', rise, 310, 22, 10);
    stagger(dialog, '.line .meter i', reveal, 460, 22, 10);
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
  return { screen, details, report };
})();
