// 托盘图标、鼠标和工作区均使用 DIP，负坐标的副屏也独立夹取。
function quickBounds(area, icon, cursor) {
  const gap = 10;
  const width = Math.max(1, Math.min(336, area.width - gap*2));
  const height = Math.max(1, Math.min(296, area.height - gap*2));
  const right = area.x + area.width, bottom = area.y + area.height;
  const x = icon?.width ? icon.x + icon.width/2 : cursor.x;
  const y = icon?.height ? icon.y + icon.height/2 : cursor.y;
  const near = [Math.abs(bottom-y),Math.abs(area.y-y),Math.abs(right-x),Math.abs(area.x-x)];
  const edge = near.indexOf(Math.min(...near));
  const fit = (v,a,b) => Math.round(Math.max(a+gap, Math.min(v,b-gap)));
  return { width, height,
    x: fit(edge === 2 ? right : edge === 3 ? area.x : x-width/2, area.x, right-width),
    y: fit(edge === 0 ? bottom : edge === 1 ? area.y : y-height/2, area.y, bottom-height),
  };
}

module.exports = quickBounds;
