'use strict';

function read(key) {
  try {
    return localStorage.getItem('timetrace.' + key);
  } catch {}
}
function save(key, v) {
  try {
    localStorage.setItem('timetrace.' + key, v);
  } catch {}
}

// 在首帧前恢复偏好，避免深色界面闪白。四个视图只维护一套偏好。
const appearance = (() => {
  const html = document.documentElement;
  const colorScheme = matchMedia('(prefers-color-scheme: dark)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const choices = {
    theme: ['light', 'dark', 'system'],
    skin: ['jade', 'blue', 'amber', 'violet'],
    font: ['normal', 'small', 'large', 'xl'],
    motion: ['normal', 'reduce'],
  };
  // 一轮内只取未出现过的颜色。换轮后也不连续抽到相同的颜色。
  let remaining = [];
  function draw(current) {
    if (!remaining.length) remaining = choices.skin.filter(value => value !== current);
    return remaining.splice(Math.floor(Math.random() * remaining.length), 1)[0];
  }
  const prefs = {};
  for (const [key, values] of Object.entries(choices)) {
    const saved = read(key);
    if (key === 'skin' && !values.includes(saved)) {
      // 早期版本未必保存过「随主题」。先沿用当时可见的色系，再与布局解绑。
      const legacy = { a:'blue', b:'amber', c:'violet', d:'jade' };
      const existing = ['skin','view','startup','theme','font','motion','includeEstimates','intro','guide']
        .some(name => read(name) != null);
      const start = read('startup');
      const view = Object.hasOwn(legacy, start) ? start : read('view');
      set('skin', existing ? (Object.hasOwn(legacy, view) ? legacy[view] : 'jade') : draw());
    } else prefs[key] = values.includes(saved) ? saved : values[0];
  }

  let restore;
  function apply() {
    const theme = prefs.theme === 'system' ? (colorScheme.matches ? 'dark' : 'light') : prefs.theme;
    const motion = reduced.matches ? 'reduce' : prefs.motion;
    const current = html.dataset;
    // 仅换色的这一帧跳过逐个控件的颜色插值，图表动效和交互反馈照常。
    if (current.theme && (theme !== current.theme || current.skin !== prefs.skin)) {
      current.recolor = '';
      cancelAnimationFrame(restore);
      restore = requestAnimationFrame(() => {
        restore = requestAnimationFrame(() => { delete current.recolor; });
      });
    }
    const finish = motion === 'reduce' && motion !== current.motion;
    const next = { theme, skin:prefs.skin, font:prefs.font, motion, scheme:prefs.theme };
    for (const [key,value] of Object.entries(next))
      if (current[key] !== value) current[key] = value;
    if (finish) {
      document.getElementById('settings')?.classList.remove('opening');
      // 无限旋转的同步图标没有结束帧，finish() 会抛出 InvalidStateError。
      for (const a of document.getAnimations()) {
        if (a.effect?.getComputedTiming().endTime === Infinity) a.cancel();
        else a.finish();
      }
    }
  }
  function set(key, value) {
    if (!choices[key]?.includes(value)) return;
    prefs[key] = value;
    save(key, value);
  }
  apply();
  colorScheme.addEventListener('change', apply);

  function init() {
    const sheet = document.getElementById('settings');
    const motion = sheet.querySelector('#reduceMotion');
    // 与顶栏使用相同的输入源，同时让键盘焦点留在设置内。
    const modes = sheet.querySelector('.schemeSettings > div');
    for (const input of document.querySelectorAll('#lightList input')) {
      const button = document.createElement('button');
      button.innerHTML = input.nextElementSibling.innerHTML;
      button.dataset.scheme = input.value;
      button.onclick = () => {
        if (input.checked) return;
        input.checked = true;
        input.dispatchEvent(new Event('change', { bubbles:true }));
      };
      modes.append(button);
    }
    function sync() {
      for (const radio of document.querySelectorAll('.choices input[type=radio]'))
        radio.checked = prefs[radio.name] === radio.value;
      for (const button of modes.children)
        button.setAttribute('aria-pressed', button.dataset.scheme === prefs.theme);

      motion.checked = html.dataset.motion === 'reduce';
      motion.disabled = reduced.matches;
      sheet.querySelector('#motionHint').textContent = reduced.matches
        ? '系统已开启减少动态效果'
        : '关闭切换、图表和数字动画';
    }
    function update() {
      apply();
      sync();
    }
    reduced.addEventListener('change', update);
    sync();
    const trigger = document.getElementById('settingsButton');
    const main = document.querySelector('main');
    let top, inner;
    function back() {
      if (!sheet.open) return;
      sheet.close();
      main.scrollTop = inner;
      window.scrollTo(0, top);
      trigger.focus({ preventScroll: true });
      if (html.dataset.motion !== 'reduce')
        main.animate({ opacity: [.6, 1] }, { duration: 200, easing: 'ease-out' });
    }
    trigger.onclick = () => {
      if (sheet.open) return back();
      top = window.scrollY;
      inner = main.scrollTop;
      sheet.classList.toggle('opening', html.dataset.motion !== 'reduce');
      sheet.show();
      trigger.setAttribute('aria-expanded','true');
      sheet.querySelector('.sheetBody').scrollTop = 0;
    };
    sheet.addEventListener('close', () => {
      if (!sheet.open) trigger.setAttribute('aria-expanded','false');
    });
    document.getElementById('pages').addEventListener('click', e => {
      if (sheet.open && e.target.closest('button')) sheet.close();
    }, true);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && sheet.open && !e.defaultPrevented && !e.isComposing &&
          !document.querySelector('.toolPanel:not([hidden]), dialog:modal')) {
        e.preventDefault();
        back();
      }
    });
    sheet.addEventListener('animationend', (e) => {
      if (e.target === sheet) sheet.classList.remove('opening');
    });
    sheet.querySelector('#closeSettings').onclick = back;
    document.addEventListener('change', ({ target }) => {
      if (!Object.hasOwn(choices, target.name)) return;
      if (target.name === 'skin') remaining = [];
      set(target.name, target === motion ? (target.checked ? 'reduce' : 'normal') : target.value);
      update();
    });
    sheet.querySelector('#randomSkin').onclick = () => {
      set('skin', draw(prefs.skin));
      update();
    };
    sheet.querySelector('#resetSettings').onclick = () => {
      remaining = [];
      for (const [key, values] of Object.entries(choices))
        set(key, key === 'skin' ? draw(prefs.skin) : values[0]);
      update();
    };
  }
  return { init };
})();
