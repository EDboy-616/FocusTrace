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
    skin: ['auto', 'jade', 'blue', 'amber', 'violet'],
    font: ['normal', 'small', 'large', 'xl'],
    motion: ['normal', 'reduce'],
  };
  const prefs = {};
  for (const [key, values] of Object.entries(choices)) {
    const saved = read(key);
    prefs[key] = values.includes(saved) ? saved : values[0];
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
    function sync() {
      for (const radio of document.querySelectorAll('.choices input[type=radio]'))
        radio.checked = prefs[radio.name] === radio.value;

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
    document.getElementById('settingsButton').onclick = () => {
      sheet.classList.toggle('opening', html.dataset.motion !== 'reduce');
      sheet.showModal();
      sheet.querySelector('.sheetBody').scrollTop = 0;
    };
    sheet.addEventListener('animationend', (e) => {
      if (e.target === sheet) sheet.classList.remove('opening');
    });
    sheet.querySelector('#closeSettings').onclick = sheet.querySelector('#doneSettings').onclick = () =>
      sheet.close();
    document.addEventListener('change', ({ target }) => {
      if (!Object.hasOwn(choices, target.name)) return;
      set(target.name, target === motion ? (target.checked ? 'reduce' : 'normal') : target.value);
      update();
    });
    sheet.querySelector('#resetSettings').onclick = () => {
      for (const [key, values] of Object.entries(choices)) set(key, values[0]);
      update();
    };
  }
  return { init };
})();
