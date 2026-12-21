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
  // Leave room for two snapped windows on a narrow/high-DPI desktop.
  const minWidth = Math.min(compact || area.width < 1520 ? 640 : 760, area.width);
  const minHeight = Math.min(compact ? 480 : 520, area.height);
  const width = clamp(valid(rect) ? rect.width : 1280, minWidth, area.width);
  const height = clamp(valid(rect) ? rect.height : 820, minHeight, area.height);
  function position(key, size, available) {
    const left = area[key];
    const space = available - size;
    if (!display) return left + Math.floor(space / 2);
    // Keep the same fraction of the movable range, including edge alignment.
    // Old profiles only contain absolute DIP coordinates.
    const old = saved.workArea, axis = key === 'x' ? 'width' : 'height';
    if (!valid(old) || (old[key] === left && old[axis] === available))
      return clamp(rect[key], left, left + space);
    const span = old[axis] - rect[axis];
    const fraction = span > 0 ? clamp((rect[key] - old[key]) / span, 0, 1) : 0.5;
    return left + Math.round(space * fraction);
  }
  return {
    minWidth, minHeight,
    bounds: { width, height, x: position('x', width, area.width), y: position('y', height, area.height) },
    maximized: !!valid(rect) && saved.maximized === true,
  };
}

// A window deliberately spanning two monitors can stay there. Only rescue a
// lost title bar or one whose system controls are outside every work area.
function reachable(rect, displays) {
  const right = rect.x + rect.width;
  return displays.some(({workArea:a}) =>
    right <= a.x + a.width + 8 && right - Math.min(200,rect.width) >= a.x - 8 &&
    rect.y >= a.y - 8 && rect.y + Math.min(48,rect.height) <= a.y + a.height);
}

// Fractional DPI can round the outer bounds up by one DIP. Compensate once,
// never feed the measured error back into a resize loop.
function place(win, target) {
  const wanted = target.bounds;
  const actual = win.getBounds();
  if (Object.keys(wanted).every(k => actual[k] === wanted[k])) return;
  win.setBounds(wanted);
  const measured = win.getBounds();
  if (measured.width > wanted.width || measured.height > wanted.height) {
    win.setBounds({
      ...wanted,
      width: Math.max(target.minWidth, wanted.width - Math.max(0, measured.width - wanted.width)),
      height: Math.max(target.minHeight, wanted.height - Math.max(0, measured.height - wanted.height)),
    });
  }
}

function trackWindow(win, screen, file, compact) {
  let dragging = false, sizing = false, pending = false, timer, last, preferred, maximized = false;
  const snapshot = () => {
    const bounds = win.getNormalBounds();
    const display = screen.getDisplayMatching(bounds);
    return {bounds, displayId:display.id, workArea:display.workArea, scale:display.scaleFactor};
  };
  const normal = () => !win.isMinimized() && !win.isMaximized() && !win.isFullScreen() && !win.isSnapped();
  function fit() {
    if (win.isDestroyed() || dragging || !normal()) return;
    const displays = screen.getAllDisplays();
    if (!displays.length) return;
    const state = snapshot();
    const same = last && last.displayId === state.displayId &&
      Object.keys(state.bounds).every(k => last.bounds[k] === state.bounds[k]);
    // If Windows already moved the window, start with the new bounds.
    const previous = pending && same ? last : state;
    const next = layout(previous, displays, screen.getPrimaryDisplay(), compact);
    // setPosition and native DPI changes may apply the new scale twice. Restore
    // the prior DIP size only on a move, never during an explicit edge resize.
    const axes = ['width','height'];
    const moved = preferred && last && last.scale !== state.scale && !sizing;
    // On fractional scales even setPosition(x, y) at the current position can
    // round an edge outwards. Electron may send only a resize event in that case.
    // Keep the last intentional size, never correcting a user's will-resize.
    const sameOrigin = last && last.displayId === state.displayId &&
      last.bounds.x === state.bounds.x && last.bounds.y === state.bounds.y;
    const stable = sameOrigin && !moved ? last.bounds : preferred;
    const rounding = stable && !same && !sizing && !Number.isInteger(state.scale) &&
      axes.every(k => Math.abs(stable[k] - state.bounds[k]) <= 2) &&
      axes.some(k => stable[k] !== state.bounds[k]);
    if (!moved && !rounding && (!same || sizing))
      preferred = {width:state.bounds.width, height:state.bounds.height};
    sizing = false;
    if (moved || rounding) {
      // Clamp using the intended DIP size. The interim bounds may be larger
      // than the new work area, even though the intended size fits.
      const origin = pending && same ? next.bounds : state.bounds;
      const {width,height} = stable;
      next.bounds = layout({...state,bounds:{...origin,width,height}},
        displays, screen.getPrimaryDisplay(), compact).bounds;
    }
    const [w,h] = win.getMinimumSize();
    const adjust = pending || moved || rounding || !reachable(state.bounds, displays);
    pending = false;
    if (w !== next.minWidth || h !== next.minHeight)
      win.setMinimumSize(next.minWidth, next.minHeight);
    if (adjust) place(win, next);
    last = snapshot();
  }
  function schedule() {
    clearTimeout(timer);
    if (!dragging) timer = setTimeout(fit, 150);
  }
  function changed() {
    pending = true;
    schedule();
  }
  if (process.platform === 'win32') {
    win.hookWindowMessage(0x0231, () => {
      dragging = true;
      sizing = false;
      if (normal()) {
        last = snapshot();
        preferred ??= {width:last.bounds.width, height:last.bounds.height};
      }
      clearTimeout(timer);
      win.webContents.send('window.navigate',{page:'moving'});
    });
    win.hookWindowMessage(0x0232, () => {
      dragging = false;
      win.webContents.send('window.navigate',{page:'settled'});
      schedule();
    });
    // WM_DPICHANGED can arrive in the middle of a native move. Let Windows
    // apply its suggested rectangle, then check the resulting title bar.
    win.hookWindowMessage(0x02e0, schedule);
    win.on('will-resize', () => { sizing = true; });
  }
  win.on('maximize', () => { maximized = true; });
  win.on('unmaximize', () => { maximized = false; schedule(); });
  for (const event of ['restore','moved','resize','leave-full-screen','show']) win.on(event,schedule);
  win.on('close', () => {
    const state = snapshot();
    state.maximized = win.isMinimized() ? maximized : win.isMaximized();
    save(file, state);
  });
  win.once('closed', () => clearTimeout(timer));
  return changed;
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

module.exports = { layout, reachable, place, trackWindow, read, save };
