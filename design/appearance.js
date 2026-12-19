// 在首帧前恢复偏好，避免深色界面闪白。四个视图只维护一套偏好。
const appearance = (() => {
  const html = document.documentElement;
  const colorScheme = matchMedia('(prefers-color-scheme: dark)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const choices = {
    theme: ['light', 'dark', 'system'],
    skin: ['auto', 'jade', 'blue', 'amber', 'violet'],
    font: ['normal', 'small', 'large', 'xl'],
    startup: ['last', 'a', 'b', 'c', 'd'],
    motion: ['normal', 'reduce'],
  };
  const prefs = {};
  for (const [key, values] of Object.entries(choices)) {
    let saved;
    try {
      saved = localStorage.getItem('timetrace.' + key);
    } catch {}
    prefs[key] = values.includes(saved) ? saved : values[0];
  }

  function apply() {
    html.dataset.theme = prefs.theme === 'system' ? (colorScheme.matches ? 'dark' : 'light') : prefs.theme;
    html.dataset.skin = prefs.skin;
    html.dataset.font = prefs.font;
    html.dataset.motion = reduced.matches ? 'reduce' : prefs.motion;
    if (html.dataset.motion === 'reduce') {
      document.querySelector('.ring.reveal')?.classList.remove('reveal');
      document.getElementById('settings')?.classList.remove('opening');
      document.getAnimations().forEach((a) => a.finish());
    }
  }
  function set(key, value) {
    if (!choices[key]?.includes(value)) return;
    prefs[key] = value;
    try {
      localStorage.setItem('timetrace.' + key, value);
    } catch {}
  }
  apply();
  colorScheme.addEventListener('change', apply);

  function init() {
    const sheet = document.getElementById('settings');
    const motion = sheet.querySelector('#reduceMotion');
    function sync() {
      for (const radio of sheet.querySelectorAll('input[type=radio]'))
        radio.checked = prefs[radio.name] === radio.value;
      sheet.querySelector('#startup').value = prefs.startup;
      motion.checked = html.dataset.motion === 'reduce';
      motion.disabled = reduced.matches;
      sheet.querySelector('#motionHint').textContent = reduced.matches
        ? '系统已开启减少动态效果'
        : '关闭切换、图表和数字动画';
    }
    reduced.addEventListener('change', () => {
      apply();
      sync();
    });
    sync();
    document.getElementById('settingsButton').onclick = () => {
      sheet.classList.toggle('opening', html.dataset.motion !== 'reduce');
      sheet.showModal();
      sheet.querySelector('.sheetBody').scrollTop = 0;
    };
    sheet.addEventListener('animationend', (e) => {
      if (e.animationName === 'enterSettings') sheet.classList.remove('opening');
    });
    sheet.querySelector('#closeSettings').onclick = sheet.querySelector('#doneSettings').onclick = () =>
      sheet.close();
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet && e.clientX < sheet.getBoundingClientRect().left) sheet.close();
    });
    sheet.addEventListener('change', ({ target }) => {
      if (!target.name) return;
      set(target.name, target === motion ? (target.checked ? 'reduce' : 'normal') : target.value);
      apply();
      sync();
    });
    sheet.querySelector('#resetSettings').onclick = () => {
      for (const key of ['theme', 'skin', 'font', 'motion']) set(key, choices[key][0]);
      apply();
      sync();
    };
  }
  return { init, startup: prefs.startup };
})();
