import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../design/interaction.js', import.meta.url), 'utf8');

function fixture({ forced = false, custom = true } = {}) {
  class Pane {
    dataset = {};
    scrollTop = 0;
    scrollLeft = 0;
    clientHeight = 180;
    scrollHeight = 720;
    animations = [];
    animate(frames) {
      const effect = { frames, cancel() { this.canceled = true; } };
      this.animations.push(effect);
      return effect;
    }
  }
  const page = new Pane();
  const document = {
    documentElement: page,
    addEventListener(type, handler) {
      if (type === 'scroll') this.onScroll = handler;
    },
  };
  const restore = runInNewContext(source + '\nrestoreScroll', {
    document, window: { addEventListener() {} }, HTMLElement: Pane,
    CSS: { supports: () => custom }, matchMedia: () => ({ matches: forced }),
    setTimeout: () => 1, clearTimeout() {},
  });
  function scroll(pane, top, left = 0) {
    pane.scrollTop = top;
    pane.scrollLeft = left;
    document.onScroll({ target: pane === page ? document : pane });
  }
  return { page, list: new Pane(), scroll, restore };
}

test('页面和内层列表首次触底或触顶轻弹正文内容，反向滚动立即取消，不改写真实滚动位置', () => {
  const { page, list, scroll } = fixture();
  scroll(page, 535);
  assert.equal(page.animations.length, 0);
  scroll(page, 539.5);
  scroll(page, 540);
  scroll(list, 540);
  assert.equal(page.animations.length, 1);
  assert.equal(list.animations.length, 1);
  const pulse = Array.from(list.animations[0].frames, (frame) => parseFloat(frame['--scroll-pulse']));
  assert.ok(pulse[0] === 0 && pulse[1] < 0 && pulse[2] > 0 && pulse.at(-1) === 0);
  assert.ok(Math.max(...pulse.map(Math.abs)) <= 5);
  assert.equal(list.scrollTop, 540);
  scroll(list, 300);
  assert.equal(list.animations[0].canceled, true);
  assert.ok(!page.animations[0].canceled);

  const top = fixture();
  top.scroll(top.page, 300);
  assert.equal(top.page.animations.length, 0);
  top.scroll(top.page, 1);
  assert.equal(top.page.animations.length, 1);
  const lift = Array.from(top.page.animations[0].frames, (frame) => parseFloat(frame['--scroll-pulse']));
  assert.ok(lift[0] === 0 && lift[1] > 0 && lift[2] < 0 && lift.at(-1) === 0);
  assert.ok(Math.max(...lift.map(Math.abs)) <= 5);
  top.scroll(top.page, 40);
  assert.equal(top.page.animations[0].canceled, true);
  assert.equal(top.page.scrollTop, 40);
});

test('恢复阅读位置、横向滑动、减少动态效果和系统高对比度都不触发回弹', () => {
  const { page, list, scroll, restore } = fixture();
  restore(list, 540);
  scroll(list, 540);
  assert.equal(list.dataset.scroll, undefined);
  scroll(list, 540, 82);
  assert.equal(list.animations.length, 0);
  page.dataset.motion = 'reduce';
  scroll(page, 540);
  assert.equal(page.animations.length, 0);
  for (const options of [{ forced: true }, { custom: false }]) {
    const run = fixture(options);
    run.scroll(run.list, 540);
    assert.equal(run.list.animations.length, 0);
  }
});
