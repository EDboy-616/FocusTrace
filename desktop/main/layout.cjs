const fs = require('node:fs');
const clamp = (n, low, high) => Math.min(high, Math.max(n, low));

function valid(rect) {
  return rect && ['width', 'height', 'x', 'y'].every(key => Number.isSafeInteger(rect[key])) &&
    rect.width > 0 && rect.height > 0;
}

function layout(saved, displays, fallback, compact = false) {
  const rect = saved?.bounds;
  const display = valid(rect) && displays.find(d => d.id === saved.displayId);
  const area = (display || fallback).workArea;
  const minWidth = Math.min(compact ? 640 : 760, area.width);
  const minHeight = Math.min(compact ? 480 : 520, area.height);
  const width = clamp(valid(rect) ? rect.width : 1280, minWidth, area.width);
  const height = clamp(valid(rect) ? rect.height : 820, minHeight, area.height);
  function position(key, size, available) {
    const left = area[key];
    return display ? clamp(rect[key], left, left + available - size) :
      left + Math.floor((available - size) / 2);
  }
  return {
    minWidth, minHeight,
    bounds: { width, height, x: position('x', width, area.width), y: position('y', height, area.height) },
    maximized: !!valid(rect) && saved.maximized === true,
  };
}

function read(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { return null; }
}

function save(file, state) {
  try {
    fs.writeFileSync(file + '.tmp', JSON.stringify(state));
    fs.renameSync(file + '.tmp', file);
  } catch {
    console.warn('窗口位置未能保存。');
  }
}

module.exports = { layout, read, save };
