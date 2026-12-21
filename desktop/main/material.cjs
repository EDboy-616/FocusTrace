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
module.exports = { chooseMaterial, applyMaterial };
