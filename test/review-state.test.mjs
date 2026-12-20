import assert from 'node:assert/strict';
import test from 'node:test';
import { preview } from '../test-support/design.mjs';

test('窗口暂时没有尺寸时不提交无效时刻，恢复后继续按现有刻度定位', () => {
  const seek = preview()('seekReviewTime');
  let width = 0;
  const strip = {
    dataset: { seek: 'hour', from: '600', to: '660' },
    getAttribute: () => '600',
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height: 16 }),
  };
  const pointer = { clientX: 30, clientY: 8 };
  assert.equal(seek(strip, pointer), undefined);
  width = 120;
  assert.equal(seek(strip, pointer), 615);
});

test('潮汐跨格的片段分别计入两格，全天波形和所选应用保留毫秒精度', () => {
  const html = preview()(`
    const snapshot = { date: demo.date, events: [[14.498, 15.5, 'wps.exe'], [15.5, 30, 'msedge.exe']] };
    const source = periodData.model([snapshot], 0, [0,1440], demo.date).days[0];
    reviewVisual({ view: 'a', day: source, at: 15, row: source.original[0] })
  `);
  const paths = [...html.matchAll(/<path d="M0 ([\d.]+)H[\d.]+C[\d.]+ [\d.]+ [\d.]+ ([\d.]+)/g)];
  // 坐标 96 是空格，满 15 分钟对应 6。首格两个图层均为 30.12 秒，次格为 15 分钟和 30 秒。
  assert.deepEqual(paths.map((m) => m.slice(1)), [['92.99', '6.00'], ['92.99', '93.00']]);
});

test('切入标题搜索时释放旧结果事件，中文输入结束后只处理一次检索', () => {
  const run = preview();
  run(`
    sample = true;
    const controls = {
      state: { date: demo.date, period: 'day', key: '' }, raw: [demo],
      scope: '全天', model: periodData.model([demo], 0, [0,1440], demo.date)
    };
    reviewPage.show({}, controls);
    const results = $('#reviewResults'), field = $('#reviewQuery');
    field.focus = () => {};
    field.value = '10:30';
    field.oncompositionend({});
  `);
  assert.match(run('results.innerHTML'), /10:30:00/);
  assert.equal(run('const click = results.onclick; field.oninput({}); results.onclick === click'), true);
  run("$('#reviewPrivate').onchange({target:{checked:true}})");
  assert.equal(run('field.value'), '');
  assert.match(run('results.innerHTML'), /示例数据不含窗口标题/);
  for (const event of ['onclick', 'onkeydown', 'onpointerdown']) assert.equal(run('results.' + event), null);
});
