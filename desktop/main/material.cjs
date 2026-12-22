// Windows 11 22H2 起支持 DWM 的短时窗口背景。未知环境始终保留不透明底色。
function chooseMaterial(platform, version, theme, accelerated) {
  if (theme.inForcedColorsMode || theme.shouldUseHighContrastColors) return 'contrast';
  const [major, , build] = version.split('.').map(Number);
  return platform === 'win32' && major >= 10 && build >= 22621 &&
    theme.prefersReducedTransparency === false && accelerated ? 'acrylic' : 'solid';
}

function applyMaterial(win, wanted, previous, dark) {
  const opaque = dark ? '#101318' : '#f7f9f7';
  if (wanted === 'acrylic') {
    if (previous === wanted) return wanted;
    try {
      win.setBackgroundMaterial('acrylic');
      win.setBackgroundColor('#00000000');
      return wanted;
    } catch {
      wanted = 'solid';
    }
  }
  // 切换时先铺好不透明底色。即使驱动或系统拒绝更新材质，文字也有背景。
  win.setBackgroundColor(opaque);
  if (previous === 'acrylic') {
    try { win.setBackgroundMaterial('none'); } catch {}
  }
  return wanted;
}
// DWM 材质会铺满整个矩形，即使 HWND 已设置区域。亚克力用系统自身的圆角，
// 其余窗口显式关闭系统底板，留给页面在透明画布上画出 14 DIP 的轮廓。
function quickFrame(nativeFrame) {
  return nativeFrame
    ? { thickFrame:true, roundedCorners:true, backgroundMaterial:'none' }
    : { thickFrame:false, transparent:true, backgroundMaterial:'none', backgroundColor:'#00000000' };
}

// setShape 只限制点击范围。按每行最宽处向外取整，保留圆弧的抗锯齿像素。
function quickShape({ width, height }) {
  const radius = Math.min(14, Math.floor(Math.min(width, height) / 2));
  const rects = [];
  for (let y = 0; y < radius; y++) {
    const x = Math.floor(radius - Math.sqrt(radius ** 2 - (radius - y - 1) ** 2));
    const strip = { x, y, width: width - 2*x, height: 1 };
    rects.push(strip, { ...strip, y: height - 1 - y });
  }
  if (height > 2*radius) rects.push({ x:0, y:radius, width, height:height - 2*radius });
  return rects;
}
module.exports = { chooseMaterial, applyMaterial, quickFrame, quickShape };
