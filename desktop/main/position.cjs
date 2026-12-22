// 托盘图标、鼠标和工作区均使用 DIP，负坐标的副屏也独立夹取。
function quickBounds(area, icon, cursor, screen) {
  const gap = 10;
  const width = Math.max(1, Math.min(336, area.width - gap*2));
  const height = Math.max(1, Math.min(296, area.height - gap*2));
  const right = area.x + area.width, bottom = area.y + area.height;
  const x = icon?.width ? icon.x + icon.width/2 : cursor.x;
  const y = icon?.height ? icon.y + icon.height/2 : cursor.y;
  const near = [Math.abs(bottom-y),Math.abs(area.y-y),Math.abs(right-x),Math.abs(area.x-x)];
  // At corners (or in the overflow panel) the nearest edge can be wrong.
  // Prefer the inset used by the taskbar on this specific monitor.
  const inset = screen ? [screen.y+screen.height-bottom,area.y-screen.y,
    screen.x+screen.width-right,area.x-screen.x] : [];
  const reserved = inset.map((size,i)=>size > 2 ? near[i] : Infinity);
  const distances = reserved.some(Number.isFinite) ? reserved : near;
  const edge = distances.indexOf(Math.min(...distances));
  const fit = (v,a,b) => Math.round(Math.max(a+gap, Math.min(v,b-gap)));
  return { width, height,
    x: fit(edge === 2 ? right : edge === 3 ? area.x : x-width/2, area.x, right-width),
    y: fit(edge === 0 ? bottom : edge === 1 ? area.y : y-height/2, area.y, bottom-height),
  };
}

// macOS 菜单栏在顶部。工作区可能已经扣除了菜单栏高度，不能重复计算。
function menuBounds(area, icon, cursor) {
  const gap = 10;
  function fit(origin, size, preferred, anchor, center) {
    const inset = Math.min(gap, Math.floor((size-1)/2));
    const length = Math.min(preferred, size-2*inset);
    const start = Math.round(anchor + (center ? -length/2 : gap));
    return [Math.max(origin+inset, Math.min(start, origin+size-inset-length)), length];
  }
  const [x,width] = fit(area.x,area.width,336,icon ? icon.x+icon.width/2 : cursor.x,true);
  const [y,height] = fit(area.y,area.height,296,icon ? icon.y+icon.height : cursor.y,false);
  return {x,y,width,height};
}

function placement(screen, icon, cursor, calculate = quickBounds) {
  if (icon?.width > 0 && icon.height > 0 && [icon.x,icon.y,icon.width,icon.height].every(Number.isFinite)) {
    const display = screen.getDisplayMatching(icon);
    const b = display.bounds;
    const x = icon.x + icon.width/2, y = icon.y + icon.height/2;
    if (x >= b.x && x < b.x+b.width && y >= b.y && y < b.y+b.height)
      return calculate(display.workArea, icon, cursor, b);
  }
  const display = screen.getDisplayNearestPoint(cursor);
  return calculate(display.workArea, null, cursor, display.bounds);
}

module.exports = quickBounds;
module.exports.placement = placement;
module.exports.menuPlacement = (screen,icon,cursor) => placement(screen,icon,cursor,menuBounds);
