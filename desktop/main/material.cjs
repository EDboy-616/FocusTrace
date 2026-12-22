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
// Clip the native background and hit area along with the CSS rim. Electron uses DIP.
function quickShape({ width, height }) {
  const radius = Math.min(14, Math.floor(Math.min(width, height) / 2));
  const rects = [];
  for (let y = 0; y < radius; y++) {
    const x = Math.round(radius - Math.sqrt(radius ** 2 - (radius - y - 0.5) ** 2));
    const strip = { x, y, width: width - 2*x, height: 1 };
    rects.push(strip, { ...strip, y: height - 1 - y });
  }
  if (height > 2*radius) rects.push({ x:0, y:radius, width, height:height - 2*radius });
  return rects;
}
module.exports = { chooseMaterial, applyMaterial, quickShape };
