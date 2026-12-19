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

  // scroll 不冒泡，在捕获阶段同时覆盖文档、动态生成的列表和弹窗内的滚动区域。
  const timers = new WeakMap();
  document.addEventListener(
    'scroll',
    ({ target }) => {
      const pane = target === document ? document.documentElement : target;
      if (!(pane instanceof HTMLElement)) return;
      if (!timers.has(pane)) pane.dataset.scroll = 'active';
      clearTimeout(timers.get(pane));
      timers.set(
        pane,
        setTimeout(() => {
          timers.delete(pane);
          pane.dataset.scroll = 'idle';
        }, 750),
      );
    },
    { capture: true, passive: true },
  );
})();
