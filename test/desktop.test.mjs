import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { preview } from '../test-support/design.mjs';
import { dayBounds } from '../src/aw-importer/calendar.mjs';
import contract from '../shared/contracts/v1.cjs';
import assets from '../desktop/main/assets.cjs';
import layoutModule from '../desktop/main/layout.cjs';

const { layout } = layoutModule;
const normal = { id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
const small = { id: 2, workArea: { x: -600, y: -12, width: 600, height: 410 } };

test('桌面按工作区 DIP 居中，恢复正常边界和最大化，拔屏或非法状态回退', () => {
  const first = layout(null, [normal], normal);
  assert.deepEqual(first.bounds, { x: 320, y: 110, width: 1280, height: 820 });
  assert.deepEqual(layout({ bounds: {} }, [normal], normal), first);
  const old = { bounds: { x: -999, y: -600, width: 850, height: 540 }, displayId: 2, maximized: true };
  assert.deepEqual(layout(old, [normal, small], normal).bounds, small.workArea);
  assert.deepEqual(layout(old, [normal], normal), {
    bounds: { x: 535, y: 250, width: 850, height: 540 }, minWidth: 760, minHeight: 520, maximized: true,
  });
  old.displayId = 1;
  assert.deepEqual(layout(old, [normal], normal).bounds, { x: 0, y: 0, width: 850, height: 540 });
  assert.equal(layout(old, [normal], normal, true).minWidth, 640);
});

test('资源协议只读正式页面与明列的静态文件，拒绝其他来源和本机路径', () => {
  const { asset, files, entry } = assets;
  assert.equal(asset(entry + '?demo=&page=review'), 'today-v4.html');
  for (const file of files) {
    assert.equal(asset('timetrace://app/' + file), file);
    assert.ok(readFileSync(new URL('../design/' + file, import.meta.url)).length);
  }
  for (const path of ['api/day', 'reports/day-icons/wps.png', 'day.js/../package.json', '%2fday.js', 'today.html'])
    assert.equal(asset('timetrace://app/' + path), undefined);
  for (const origin of ['file:', 'http://localhost:5175', 'timetrace://host', 'timetrace://user@app'])
    assert.equal(asset(origin + '/day.js'), undefined);
});

test('所有随桌面发布的下拉框默认隐藏原生外观，防止漏接主题菜单', () => {
  for (const file of assets.files.filter(name => /\.(html|js)$/.test(name))) {
    const source = readFileSync(new URL('../design/' + file, import.meta.url), 'utf8');
    for (const [tag] of source.matchAll(/<select\b[^>]*>/gi))
      assert.match(tag, /\shidden[\s>]/, file + ' 需要使用 pickers.sync 生成主题菜单');
  }
});

test('v1 单日按网页原样例输出 UTC 毫秒，不携带标题，区分无记录与非法日期', () => {
  const run = preview();
  const sample = date => run('periodData.example(' + JSON.stringify(date) + ')');
  const get = (date, timeZone = 'Asia/Shanghai') => contract.getDay({ date, timeZone }, dayBounds, sample);
  const result = get('2026-12-19').data;
  assert.equal(result.events.length, 17);
  assert.equal(result.events.reduce((n, e) => n + e.endMs - e.startMs, 0), 276 * 60000);
  assert.deepEqual(result.events[0], {
    app: 'wps.exe', startMs: Date.UTC(2026, 11, 19, 1, 10), endMs: Date.UTC(2026, 11, 19, 2, 24),
  });
  assert.equal(get('2026-12-09').data.events.length, 0);
  assert.equal(get('2026-03-08', 'America/New_York').data.dayMinutes, 1380);
  assert.equal(get('2026-11-01', 'America/New_York').data.dayMinutes, 1500);
  assert.equal(get('2026-02-30').error.code, 'INVALID_ARGUMENT');
  assert.equal(get('2026-12-19', 'xyz').error.code, 'INVALID_ARGUMENT');
});

test('v1 示例状态与唤醒只接受空参数，拒绝额外指令', () => {
  let calls = 0;
  const dispatch = (name, input) => contract.dispatch(name, input, () => calls++);
  assert.deepEqual(dispatch('sync.getStatus', {}), {
    ok: true, data: { mode: 'sample', syncing: false, confirmedThroughMs: null },
  });
  for (const input of [null, 1, [], { path: 'file' }])
    assert.equal(dispatch('window.openMain', input).error.code, 'INVALID_ARGUMENT');
  assert.equal(dispatch('sync.run', {}).error.code, 'UNAVAILABLE');
  assert.deepEqual(dispatch('window.openMain', {}), { ok: true, data: { visible: true } });
  assert.equal(calls, 1);
});

test('屏幕原点、工作区和 DPI 改变后保留相对位置与逻辑尺寸，不累计放大',()=>{
  const secondary={ id:2, workArea:{x:-1707,y:-343,width:1707,height:1019} };
  const old={ displayId:2, bounds:{ x:960,y:250,width:960,height:540 }, workArea:normal.workArea };
  const result=layout(old,[normal,secondary],normal);
  assert.deepEqual(result.bounds,{x:-960,y:-103,width:960,height:540});
  assert.deepEqual(layout({...old,bounds:result.bounds,workArea:secondary.workArea},[normal,secondary],normal),result);
  for (const factor of [1,1.25,1.5,1.75,2]) for (const [w,h] of [[1920,1080],[2560,1440],[3840,2160],[1080,1920]]) {
    const area={x:-Math.floor(w/factor),y:-123,width:Math.floor(w/factor),height:Math.floor(h/factor)-48};
    const display={id:2,scaleFactor:factor,workArea:area};
    const {bounds:b}=layout(old,[display],display);
    assert.equal(b.width,Math.min(960,area.width));
    assert.equal(b.x+b.width,0);
    assert.ok(b.y>=area.y && b.y+b.height<=area.y+area.height);
  }
});

test('可跨屏放置，丢失系统按钮或标题栏时需要救回',()=>{
  const displays=[normal,{id:2,workArea:{x:-1707,y:-343,width:1707,height:1019}}];
  const rect={x:-500,y:120,width:1000,height:650};
  assert.ok(layoutModule.reachable(rect,displays));
  assert.equal(layoutModule.reachable({...rect,x:1300},displays),false);
  assert.equal(layoutModule.reachable({...rect,y:-180},displays),false);
  assert.ok(layoutModule.reachable({...rect,x:-1600,y:-180},displays));
});

test('175% 同屏移动校正边缘取整，保留手动调整的 1 DIP 且不循环重排',{skip:process.platform!=='win32'},async t=>{
  const {EventEmitter}=await import('node:events');
  const win=new EventEmitter(), display={...normal,scaleFactor:1.75};
  let rect={x:54,y:42,width:1280,height:795}, writes=0;
  Object.assign(win,{
    isMinimized:()=>false,isSnapped:()=>false,isMaximized:()=>false,isFullScreen:()=>false,isDestroyed:()=>false,
    getNormalBounds:()=>rect,getBounds:()=>rect,getMinimumSize:()=>[760,520],hookWindowMessage(){},
    setBounds:b=>{rect={...b,height:b.height+2};writes++;win.emit('resize');},
  });
  const screen={getAllDisplays:()=>[display],getDisplayMatching:()=>display,getPrimaryDisplay:()=>display};
  t.mock.timers.enable({apis:['setTimeout']});
  layoutModule.trackWindow(win,screen,'',false);
  const settle=()=>{ t.mock.timers.tick(200); t.mock.timers.tick(200); };
  win.emit('show');settle();
  for(let i=0;i<4;i++){
    rect={...rect,height:rect.height+2};
    win.emit('resize');settle();
    assert.equal(rect.height,795);
    assert.equal(writes,(i+1)*2);
  }
  win.emit('will-resize');
  rect={...rect,height:796};
  win.emit('resize');settle();
  assert.equal(rect.height,796);
  assert.equal(writes,8);
  win.emit('closed');
});

test('窗口最小化、吸附或移动期间延迟校正，拔屏后恢复到可见位置',{skip:process.platform!=='win32'},async t=>{
  const {EventEmitter}=await import('node:events');
  const win=new EventEmitter(), hooks=new Map(), changes=[];
  let minimized=true,snapped=false,rect={x:-1600,y:-80,width:900,height:600};
  Object.assign(win,{
    isMinimized:()=>minimized,isSnapped:()=>snapped,isMaximized:()=>false,isFullScreen:()=>false,isDestroyed:()=>false,
    getNormalBounds:()=>rect,getBounds:()=>rect,getMinimumSize:()=>[760,520],
    setBounds:b=>{rect=b;changes.push(b);},webContents:{send(){}},hookWindowMessage:(k,fn)=>hooks.set(k,fn),
  });
  const screen={getAllDisplays:()=>[normal],getDisplayMatching:()=>normal,getPrimaryDisplay:()=>normal};
  t.mock.timers.enable({apis:['setTimeout']});
  const changed=layoutModule.trackWindow(win,screen,'',false);
  changed();t.mock.timers.tick(300);
  minimized=false;snapped=true;win.emit('restore');t.mock.timers.tick(300);
  snapped=false;hooks.get(0x231)();changed();hooks.get(0x2e0)();t.mock.timers.tick(500);
  assert.equal(changes.length,0);
  hooks.get(0x232)();t.mock.timers.tick(300);
  assert.equal(changes.length,1);
  assert.ok(layoutModule.reachable(rect,[normal]));
  win.emit('closed');
});
