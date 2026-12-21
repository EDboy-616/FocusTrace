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

test('精确到秒的搜索不捎上下一秒，切换搜索和定位不沿用上次的筛选结果', () => {
  const run = preview();
  run(`
    const raw = [{ date: demo.date, events: [[30/60,32/60,'wps.exe'],[32/60,35/60,'msedge.exe']] }];
    const controls = {
      state: { date: demo.date, period:'day', key:'' }, raw, scope:'全天',
      model:periodData.model(raw, 0, [0,1440], demo.date)
    };
    reviewPage.show({}, controls);
    const field = $('#reviewQuery');
    function search(value) {
      field.value = value;
      field.oninput({});
      return $('#reviewResults').innerHTML;
    }
  `);
  const first = run("search('00:00:31')");
  assert.match(first, /匹配 1 条/);
  assert.match(first, /class="reviewSelection"><strong>00:00:31/);
  assert.match(run("search('EDGE.EXE')"), /class="reviewSelection"><strong>00:00:32/);
  assert.match(run("search('00:00')"), /匹配 2 条/);
});

test('标题核对同日原始边界，刷新、延迟响应和关闭开关都不会复用旧标题', async () => {
  const run = preview();
  run(`
    sample = false;
    const raw = [demoPrior, demo].map(({ date }) => ({ date, events: [[10,30,'wps.exe']] }));
    const controls = {
      state:{ date: demo.date, period:'week', key:'' }, raw, scope:'全天',
      model:periodData.model(raw, 0, [0,1440], demo.date),
      redraw() { reviewPage.show({}, controls); }
    };
    const AbortController = class { signal = {}; abort() { this.signal.aborted = true; } };
    const AbortSignal = { any() {}, timeout() {} };
    let requestSearch, finish;
    setTimeout = fn => { requestSearch = fn; };
    requestData = () => new Promise(resolve => {
      finish = () => resolve({ ok:true, json:async () => ({ days:[
        {date:demo.date, events:[[10,30,'wps.exe','<private>'],[10,31,'wps.exe','stale']]},
      ]}) });
    });
    refresh = () => {};
    $('#reviewBar').dataset = { app:'' };
    controls.redraw();
    const field = $('#reviewQuery');
    field.focus = () => {};
    const toggle = checked => $('#reviewPrivate').onchange({target:{checked}});
    const results = () => $('#reviewResults').innerHTML;
    function search(value) {
      field.value = value;
      field.oninput({});
      const pending = requestSearch();
      finish();
      return pending;
    }
    toggle(true);
  `);
  await run("search('private')");
  const html = run('controls.redraw(); results()');
  assert.match(html, /匹配 1 条/);
  assert.match(html, /&lt;private&gt;/);
  assert.doesNotMatch(html, /stale|<private>/);
  await run("const pending = search('late'); toggle(false); pending");
  assert.equal(run('field.value'), '');
  assert.doesNotMatch(run('controls.redraw(); results()'), /private|stale/);
});
