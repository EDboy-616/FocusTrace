'use strict';

(() => {
  // 原生 ::backdrop 的事件目标是最上层 dialog。内容区内的留白也可能以 dialog 为目标。
  function onBackdrop(event) {
    const dialog = event.target;
    if (!(dialog instanceof HTMLDialogElement) || !dialog.matches(':modal')) return false;
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX >= rect.right ||
      event.clientY < rect.top ||
      event.clientY >= rect.bottom
    );
  }

  let press;
  function reset() {
    press = null;
  }
  document.addEventListener('pointerdown', (event) => {
    reset();
    if (event.isPrimary && event.button === 0 && onBackdrop(event))
      press = { dialog: event.target, id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  function checkMove(event) {
    if (!press || event.pointerId !== press.id) return;
    const tolerance = event.pointerType === 'touch' ? 10 : 5;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > tolerance) reset();
  }
  document.addEventListener('pointermove', checkMove, { passive: true });
  document.addEventListener('pointercancel', reset);
  window.addEventListener('blur', reset);
  document.addEventListener('pointerup', (event) => {
    checkMove(event);
    if (press && press.id === event.pointerId && press.dialog === event.target && onBackdrop(event))
      press.released = true;
    else reset();
  });
  // 等原生 click 确定了目标再关闭，避免触摸抬起后的点击落到下层。Esc 和焦点恢复由浏览器处理。
  document.addEventListener('click', (event) => {
    const close = press?.released && press.dialog === event.target && event.detail > 0 && onBackdrop(event);
    reset();
    if (close) event.target.close();
  });
})();

const restoreScroll = (() => {
  // 只压缩滑块的可见部分。内容和拖动位置始终由原生滚动区控制。
  const panes = new WeakMap();
  const customThumb = CSS.supports('selector(::-webkit-scrollbar)');
  const forcedColors = matchMedia('(forced-colors: active)');
  function position(pane) {
    let state = panes.get(pane);
    if (!state) {
      state = { top: 0, left: 0 };
      panes.set(pane, state);
    }
    return state;
  }
  function rebound(pane, previous, top) {
    if (!customThumb || !pane.animate || forcedColors.matches || document.documentElement.dataset.motion === 'reduce')
      return;
    const height = pane.clientHeight;
    const total = pane.scrollHeight;
    const end = total - height;
    // 允许缩放造成的亚像素误差。到达末端只触发一次，横向滚动不参与。
    if (end <= 0 || top < end - 1 || (previous > 0 && previous >= end - 1)) return;
    const size = Math.min(14, Math.max(4, height * height / total * 0.16));
    return pane.animate(
      [
        { '--scroll-pulse': '0px', easing: 'ease-out' },
        { '--scroll-pulse': size + 'px', offset: 0.23, easing: 'ease-in-out' },
        { '--scroll-pulse': -size * 0.4 + 'px', offset: 0.54, easing: 'ease-in-out' },
        { '--scroll-pulse': size * 0.12 + 'px', offset: 0.78, easing: 'ease-out' },
        { '--scroll-pulse': '0px' },
      ],
      { id: 'timetrace-scroll', duration: 390 },
    );
  }

  // 在捕获阶段覆盖文档、动态列表和弹窗。各滚动区独立回弹、淡出。
  document.addEventListener(
    'scroll',
    ({ target }) => {
      const pane = target === document ? document.documentElement : target;
      if (!(pane instanceof HTMLElement)) return;
      const state = position(pane);
      const top = pane.scrollTop;
      const left = pane.scrollLeft;
      if (top === state.top && left === state.left) return;
      if (top < state.top) state.bounce?.cancel();
      if (top > state.top) state.bounce = rebound(pane, state.top, top) || state.bounce;
      state.top = top;
      state.left = left;
      if (!state.timer) pane.dataset.scroll = 'active';
      clearTimeout(state.timer);
      state.timer = setTimeout(() => {
        state.timer = null;
        state.bounce = null;
        pane.dataset.scroll = hovered === pane ? 'hover' : 'idle';
      }, 650);
    },
    { capture: true, passive: true },
  );

  // 滚动条停稳后完全隐藏；指针靠近滚动区右缘时只显露对应区域，离开即收起。
  let hovered = null, pointing = false, pointX = 0, pointY = 0;
  function paneAt(x, y) {
    const start = document.elementFromPoint(x, y);
    if (!start) return null;
    if (document.documentElement.scrollHeight > innerHeight + 1 && x >= innerWidth - 16) return document.documentElement;
    for (let node = start; node; node = node.parentElement) {
      if (!(node instanceof HTMLElement) || node.scrollHeight <= node.clientHeight + 1) continue;
      const rect = node.getBoundingClientRect();
      if (x < rect.right - 16 || x > rect.right + 1 || y < rect.top || y > rect.bottom) continue;
      const overflow = getComputedStyle(node).overflowY;
      if (overflow === 'auto' || overflow === 'scroll') return node;
    }
    return null;
  }
  function setHover(pane) {
    if (hovered === pane) return;
    if (hovered && !position(hovered).timer) hovered.dataset.scroll = 'idle';
    hovered = pane;
    if (pane && !position(pane).timer) pane.dataset.scroll = 'hover';
  }
  document.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    pointX = event.clientX;
    pointY = event.clientY;
    if (pointing) return;
    pointing = true;
    requestAnimationFrame(() => {
      pointing = false;
      setHover(paneAt(pointX, pointY));
    });
  }, { passive: true });
  document.addEventListener('pointerleave', () => setHover(null), { passive: true });
  window.addEventListener('blur', () => setHover(null));

  // 重绘后记住浏览器实际恢复的位置，随后的 scroll 事件不再视为新操作。
  return (pane, top, left) => {
    if (left === undefined) pane.scrollTop = top;
    else pane.scrollTo(left, top);
    const state = position(pane);
    state.top = pane.scrollTop;
    state.left = pane.scrollLeft;
  };
})();
