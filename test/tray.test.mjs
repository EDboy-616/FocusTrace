import test from 'node:test';
import assert from 'node:assert/strict';
import surface from '../desktop/main/material.cjs';
import bounds from '../desktop/main/position.cjs';
import summary from '../shared/contracts/summary.cjs';
import { dayBounds } from '../src/aw-importer/calendar.mjs';
import { preview } from '../test-support/design.mjs';

test('Mac 速览在所在屏菜单图标下居中，负坐标与缩放仍用 DIP，左右不越界',()=>{
  const left={scaleFactor:2,bounds:{x:-1440,y:-200,width:1440,height:900},
    workArea:{x:-1420,y:-176,width:1400,height:850}};
  const screen={getDisplayMatching:()=>left,getDisplayNearestPoint:()=>assert.fail('图标有效')};
  const place=x=>bounds.menuPlacement(screen,{x,y:-200,width:24,height:24},{x:102,y:30});
  assert.deepEqual(place(-660),{x:-816,y:-166,width:336,height:296});
  assert.equal(place(-1440).x,-1410);
  assert.equal(place(-24).x,-366);
  left.workArea.y=-200;
  assert.equal(place(-660).y,-166);
});

test('Mac 菜单图标为空、无效或拔屏后已在屏外，回退到指针屏并裁剪工作区',()=>{
  const primary={bounds:{x:0,y:0,width:1440,height:900},workArea:{x:0,y:28,width:1440,height:840}};
  const cursor={x:680,y:55};
  const screen={getDisplayMatching:()=>primary,getDisplayNearestPoint:p=>{assert.deepEqual(p,cursor);return primary;}};
  for (const icon of [null,{x:2,y:2,width:0,height:22},{x:NaN,y:0,width:16,height:20},
    {x:-640,y:0,width:16,height:20}])
    assert.deepEqual(bounds.menuPlacement(screen,icon,cursor),{x:512,y:65,width:336,height:296});
  primary.workArea={x:510,y:28,width:230,height:170};
  assert.deepEqual(bounds.menuPlacement(screen,null,cursor),{x:520,y:38,width:210,height:150});
});

test('速览材质仅在受支持的 Windows 和透明偏好允许时启用，高对比度优先', () => {
  const theme = {prefersReducedTransparency:false};
  const choose = (prefs, system='10.0.26300', gpu=true) =>
    surface.chooseMaterial('win32',system,prefs,gpu);
  assert.equal(choose(theme,'10.0.22621'),'acrylic');
  assert.equal(choose(theme,'10.0.22000'),'solid');
  assert.equal(choose(theme,'10.0.19045'),'solid');
  assert.equal(choose(theme,'unknown'),'solid');
  assert.equal(choose(theme,undefined,false),'solid');
  assert.equal(choose({}),'solid');
  assert.equal(choose({prefersReducedTransparency:true}),'solid');
  assert.equal(choose({...theme,shouldUseHighContrastColors:true}),'contrast');
  assert.equal(choose({...theme,inForcedColorsMode:true}),'contrast');
  assert.equal(surface.chooseMaterial('linux','10.0.26300',theme,true),'solid');
});

test('窗口只在需要时切换材质，失败或系统偏好变化时恢复不透明背景', () => {
  const actions=[];
  const win={setBackgroundMaterial:m=>actions.push(m),setBackgroundColor:c=>actions.push(c)};
  assert.equal(surface.applyMaterial(win,'acrylic','solid',false),'acrylic');
  assert.equal(surface.applyMaterial(win,'acrylic','acrylic',true),'acrylic');
  assert.deepEqual(actions,['acrylic','#00000000']);
  assert.equal(surface.applyMaterial(win,'solid','acrylic',true),'solid');
  assert.deepEqual(actions.slice(2),['#101318','none']);
  win.setBackgroundMaterial=()=>{ throw Error('material unavailable'); };
  assert.equal(surface.applyMaterial(win,'acrylic','solid',false),'solid');
  assert.equal(actions.at(-1),'#f7f9f7');
});

test('托盘四边、负坐标副屏、任务栏图标不可见与小屏均留在工作区', () => {
  const area = { x:-1700, y:-250, width:1700, height:1000 };
  const icon = (x,y) => ({ x,y,width:20,height:20 });
  assert.equal(bounds(area,icon(-560,755)).y,444);
  assert.equal(bounds(area,icon(-560,-280)).y,-240);
  assert.equal(bounds(area,icon(-1730,0)).x,-1690);
  assert.equal(bounds(area,icon(4,0)).x,-346);
  assert.deepEqual(bounds(area,{}, {x:-2,y:745}), {x:-346,y:444,width:336,height:296});
  assert.deepEqual(bounds({x:0,y:0,width:320,height:280}, null, {x:1,y:1}),
    {x:10,y:10,width:300,height:260});
});

test('速览与日轮示例共用事件，按毫秒计算同期和前三应用', () => {
  const run = preview();
  const result = summary.example();
  assert.equal(result.total, run('minutes*60000'));
  assert.equal(result.delta, run('(minutes-comparison.minutes)*60000'));
  assert.deepEqual(result.top.slice(0,3).map(a=>a.key),JSON.parse(run('JSON.stringify(apps.slice(0,3).map(a=>a.key))')));
});

test('摘要剥离路径、窗口标题和原始记录，并在确认截止点裁剪估算和重叠', () => {
  const day = { ...dayBounds('2026-01-02','UTC'),
    events:[[0,20,'C:/secret/browser.exe','secret title'],[10,11,'other.exe'],[21,26,'BROWSER.EXE']],
    sampling:{ estimates:[[20,21,'browser.exe']] } };
  day.sync = {at:new Date(day.startMs+22*60000).toISOString(),ok:false};
  const prior = {...dayBounds('2026-01-01','UTC'),events:[[12,72,'old.exe']]};
  const measured = summary.summarize(day,prior);
  assert.equal(measured.total,21*60000);
  assert.equal(measured.delta,11*60000);
  assert.equal(measured.offline,true);
  assert.doesNotMatch(JSON.stringify(measured),/secret|events|old.exe|title|sampling/);
  const estimated = summary.summarize(day,prior,true);
  assert.equal(estimated.total,22*60000);
  assert.equal(estimated.top[0].ms,21*60000);
  assert.equal(estimated.top[0].key,'browser');
  assert.equal(estimated.periods[0].name,'browser');
});

test('23/25 小时日按照当地时钟分桶，回拨小时计两次，空白日不虚构同期', () => {
  for (const [date,length] of [['2026-03-08',23],['2026-11-01',25]]) {
    const day = dayBounds(date,'America/New_York');
    day.events = [[0,length*60,'app']];
    const snapshot = summary.summarize(day,{events:[]});
    assert.equal(snapshot.total,length*3600000);
    assert.equal(snapshot.hourly.reduce((a,b)=>a+b,0),snapshot.total);
    assert.equal(snapshot.hourly[length===23?2:1],length===23?0:7200000);
    assert.equal(snapshot.delta,null);
  }
  assert.equal(summary.summarize({events:[]},{events:[]}).total,0);
});

test('角落速览以任务栏方向为准，失效的图标坐标回退到指针所在屏幕',()=>{
  const left={bounds:{x:-1707,y:-343,width:1707,height:1067},workArea:{x:-1707,y:-343,width:1707,height:1019}};
  const primary={bounds:{x:0,y:0,width:1920,height:1080},workArea:{x:48,y:0,width:1872,height:1080}};
  const screen={getDisplayMatching:()=>left,getDisplayNearestPoint:()=>primary};
  const cursor={x:50,y:1078};
  assert.deepEqual(bounds.placement(screen,{x:-18,y:690,width:16,height:24},cursor),
    {x:-346,y:370,width:336,height:296});
  assert.deepEqual(bounds.placement(screen,{x:-5180,y:800,width:20,height:20},cursor),
    {x:58,y:774,width:336,height:296});
});
