import assert from 'node:assert/strict';
import test from 'node:test';
import { preview } from '../test-support/design.mjs';

function review() {
  const run = preview();
  run(`
    sample = false;
    document.documentElement.dataset.motion = 'reduce';
    const panel = {};
    const stamp = today();
    const snapshot = { date: stamp, events: [[675, 690, 'wps.exe'], [835, 838, 'msedge.exe']] };
    const state = { date: stamp, key: '', focus: null, period: 'day' };
    const controls = {
      state, raw: [snapshot], scope: '全天',
      change(diff) { Object.assign(state, diff); show() }
    };
    function show(part = 0, wall = [0, 1440]) {
      controls.model = periodData.model(controls.raw, part, wall, stamp);
      $('#reviewBar').dataset = { app: state.key };
      reviewPage.show(panel, controls);
      return $('#reviewResults').innerHTML;
    }
    function click(dataset, figure = false) {
      const button = { dataset, closest: () => figure, classList: { contains: () => false } };
      $('#reviewResults').onclick({type:'click', target:{closest:s => s === 'button' ? button : null}});
      return $('#reviewResults').innerHTML;
    }
    function search(value) {
      const input = $('#reviewQuery');
      input.value = value;
      input.oninput({});
      return $('#reviewResults').innerHTML;
    }
  `);
  return run;
}

function reading(html) {
  return html.match(/class="reviewSelection"><strong>([^<]+)/)?.[1];
}

test('四套回看按本机当天最后记录的末毫秒定位，更新可越过分页边界', () => {
  for (const theme of 'abcd') {
    const run = review();
    const first = run(`view = '${theme}'; show()`);
    assert.equal(reading(first), '13:57:59');
    assert.equal(run('reviewPage.followingLatest'), true);
    const next = run(`
      snapshot.events.push(...Array.from({length:79}, (_, i) => [880+i, 881+i, 'wps.exe']));
      show()
    `);
    assert.equal(reading(next), '15:58:59');
    assert.match(next, /class="reviewHit" data-hit="80" aria-pressed="true"/);
    assert.doesNotMatch(next, /class="reviewHit" data-hit="79"/);
    assert.equal(run('state.focus'), null);
    assert.equal(reading(run('snapshot.events.at(-1)[1] = 960; show()')), '15:59:59');
  }
});

test('跟随当前应用和时段的最后有效片段，没记录时等待，历史和示例仍从首条回放', () => {
  const run = review();
  assert.equal(reading(run("state.key='wps'; show()")), '11:29:59');
  assert.equal(reading(run('show(2, [720, 1080])')), undefined);
  assert.equal(reading(run(`snapshot.events.push([841, 910, 'wps.exe']); show(4, [840, 900])`)), '14:59:59');
  assert.equal(reading(run('sample = true; show()')), '11:15:00');
  assert.equal(run('reviewPage.followingLatest'), false);
  assert.equal(reading(run('sample = false; snapshot.date = state.date = periodData.shift(stamp, -1); show()')), '11:15:00');
  assert.equal(run('reviewPage.followingLatest'), false);
});

test('手动翻页不抢回末页，选回今天恢复跟随，点中具体片段后留在指定位置', () => {
  const run = review();
  run(`snapshot.events = Array.from({length:81}, (_, i) => [600+i, 601+i, 'wps.exe']); show()`);
  run("click({pageHits:'-1'})");
  assert.equal(run('reviewPage.followingLatest'), false);
  const page = run("snapshot.events.push([847,850,'msedge.exe']); show()");
  assert.match(page, /class="reviewHit" data-hit="0"/);
  assert.doesNotMatch(page, /class="reviewHit" data-hit="81"/);
  assert.equal(reading(page), '11:20:59');
  assert.equal(reading(run('click({reviewDay:stamp})')), '14:09:59');
  assert.equal(run('reviewPage.followingLatest'), true);
  run("click({hit:'80'})");
  assert.equal(reading(run('snapshot.events.at(-1)[1] = 860; show()')), '11:20:00');
  assert.equal(run('reviewPage.followingLatest'), false);
});

test('搜索与潮汐试探保持用户选中时刻，清空或复位后跟随新数据', () => {
  const run = review();
  run("view='a'; show()");
  assert.equal(reading(run("search('11:20')")), '11:20:00');
  assert.equal(run('reviewPage.followingLatest'), false);
  assert.equal(reading(run("snapshot.events.push([847,850,'wps.exe']); show()")), '11:20:00');
  assert.equal(reading(run("search('wps')")), '11:15:00');
  assert.equal(reading(run("search('')")), '14:09:59');
  run("click({reviewAt:'675'}, true)");
  assert.equal(run('reviewPage.followingLatest'), false);
  assert.equal(reading(run('snapshot.events.at(-1)[1] = 855; show()')), '11:15:00');
  assert.equal(reading(run("reviewPage.resetSeek(); $('#reviewResults').innerHTML")), '14:14:59');
  assert.equal(run('reviewPage.followingLatest'), true);
});

test('主动滚离末条时暂停跟随，静默更新保留读数，再选当日重新定位', () => {
  const run = review();
  run(`
    const list = $('#reviewMatches');
    list.getBoundingClientRect = () => ({bottom: 400});
    const hit = {isConnected:true, getBoundingClientRect:()=>({top:420})};
    list.querySelector = () => hit;
    show();
    list.onscroll();
  `);
  assert.equal(run('reviewPage.followingLatest'), false);
  assert.equal(reading(run("snapshot.events.push([847,850,'wps.exe']); show()")), '13:57:59');
  assert.equal(reading(run('click({reviewDay:stamp})')), '14:09:59');
  assert.equal(run('reviewPage.followingLatest'), true);
});

test('回拨日仅跟随同步确认的最后一毫秒，并区分重复钟点', () => {
  const run = review();
  const before = run(`
    snapshot.startMs = Date.parse(stamp + 'T00:00:00Z');
    snapshot.dayMinutes = 1500;
    snapshot.offsets = [{at:0, offset:0}, {at:120, offset:-60}];
    snapshot.events = [[60,120,'wps.exe'],[120,180,'wps.exe']];
    snapshot.sync = {at:stamp + 'T02:00:00Z'};
    show()
  `);
  assert.equal(reading(before), '01:59:59¹');
  assert.equal(reading(run("snapshot.sync.at = stamp + 'T03:00:00Z'; show()")), '01:59:59²');
});
