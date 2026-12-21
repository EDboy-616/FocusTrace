import assert from 'node:assert/strict';
import test from 'node:test';
import { preview } from '../test-support/design.mjs';

test('下拉菜单贴齐按钮边缘，保留半像素坐标并在底部向上展开', () => {
  const { placement } = preview()('pickers');
  const size = { width: 128.5, height: 189 };
  const left = { left: 34.5, right: 145, top: 36, bottom: 74 };
  const right = { left: 672, right: 780.5, top: 514, bottom: 552 };
  const down = placement(left, size, 800, 600, true);
  assert.equal(down.left, left.left);
  assert.equal(down.top, left.bottom + 6);
  const up = placement(right, size, 800, 600, true);
  assert.equal(up.left + size.width, right.right);
  assert.equal(up.top + size.height, right.top - 6);
});

test('矮窗口的长菜单在可用高度内滚动，日期与时间面板居中保留确认区', () => {
  const { placement } = preview()('pickers');
  const box = { left: 3, right: 180, top: 130, bottom: 176 };
  const size = { width: 260, height: 368 };
  const list = placement(box, size, 320, 312, true);
  assert.equal(list.top + list.maxHeight, 312 - 8);
  const form = placement(box, size, 320, 312, false);
  assert.equal(form.top, 8);
  assert.equal(form.left, 30);
  assert.equal(form.maxHeight, 312 - 16);
});

test('窗口缩小使触发器离开视口时，编辑面板仍能完整操作', () => {
  const { placement } = preview()('pickers');
  for (const top of [-160, 520]) {
    const box = { left: 490, right: 590, top, bottom: top + 42 };
    const panel = placement(box, { width: 260, height: 350 }, 320, 300, false);
    assert.equal(panel.side, 'center');
    assert.equal(panel.top, 8);
    assert.equal(panel.maxHeight, 284);
    assert.ok(panel.left >= 8 && panel.left + 260 <= 312);
  }
});

test('自定义时段支持键入、中文冒号和数字键盘输入，拒绝无效钟点', () => {
  const { parseTime } = preview()('pickers');
  for (const input of ['9:03', '09:03', '9：03', '903', '0903'])
    assert.deepEqual([...parseTime(input)], [9, 3]);
  assert.deepEqual([...parseTime('0000')], [0, 0]);
  assert.deepEqual([...parseTime('23:59')], [23, 59]);
  for (const input of ['', '21', '-1:10', '9:3', '09:60', '24:01', '09:00:10'])
    assert.equal(parseTime(input), null);
});

test('下拉按钮与原字段保持一致，禁用、启用和切换值都更新', () => {
  const run = preview();
  run(`
    const optionField = {id:'trayMemory', getAttribute(){}, selectedOptions:[{text:'保留 1 分钟'}], disabled:true};
    pickers.sync(optionField);
  `);
  assert.equal(run("$('#trayMemoryTrigger').disabled"),true);
  assert.equal(run("$('#trayMemoryTrigger').textContent"),'保留 1 分钟');
  run("optionField.disabled=false; optionField.selectedOptions[0].text='不保留'; pickers.sync(optionField)");
  assert.equal(run("$('#trayMemoryTrigger').disabled"),false);
  assert.equal(run("$('#trayMemoryTrigger').textContent"),'不保留');
});

test('日轮一分钟时间线保留两个端点', () => {
  const ticks = preview()('ticks(560, 561)');
  assert.match(ticks, />09:20<.*>09:21</);
});
