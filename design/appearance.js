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
  const views = ['a', 'b', 'c', 'd'];
  const names = ['潮汐', '手札', '星轨', '日轮'];
  // 旧版固定色及已保存的四主题分配继续使用原色板。色轴以 OKLCH 色相角存储。
  const presets = { jade: 165, blue: 262, amber: 38, violet: 302 };
  const hue = skin => presets[skin] ?? Number(skin.slice(1));
  const validSkin = skin => typeof skin === 'string' &&
    (Object.hasOwn(presets, skin) || /^h(?:[0-9]|[1-9][0-9]|[12][0-9]{2}|3[0-5][0-9])$/.test(skin));
  const start = read('startup');
  const savedView = views.includes(start) ? start : read('view');
  const currentView = () => html.dataset.view || (views.includes(savedView) ? savedView : 'd');
  let order = [], shuffled = false;
  try {
    const saved = JSON.parse(read('skinShuffle'));
    if (Array.isArray(saved?.order) && saved.order.length === views.length &&
        saved.order.every(validSkin) && new Set(saved.order.map(hue)).size === views.length) {
      order = saved.order;
      shuffled = saved.active === true;
    }
  } catch {}
  const pick = values => values[Math.floor(Math.random() * values.length)];
  const spectrum = Array.from({ length: 360 }, (_, i) => i);
  function distance(a, b) {
    const gap = Math.abs(a - b);
    return Math.min(gap, 360 - gap);
  }
  function shuffle() {
    const index = views.indexOf(currentView());
    const next = [];
    // 先选当前主题，兼顾刚刚手选的颜色。最后一项至多排除 3 × 95 + 59 个角度。
    for (let step = 0; step < views.length; step++) {
      const i = (index + step) % views.length;
      const candidates = spectrum.filter(angle =>
        (step !== 0 || !prefs.skin || distance(angle, hue(prefs.skin)) >= 30) &&
        (!order[i] || distance(angle, hue(order[i])) >= 30) &&
        next.every(skin => distance(angle, hue(skin)) >= 48));
      next[i] = 'h' + pick(candidates);
    }
    order = next;
    set('skin', order[index]);
    setShuffle(true);
  }
  function setShuffle(active) {
    shuffled = active;
    save('skinShuffle', JSON.stringify({ active, order }));
  }
  const prefs = {};
  for (const [key, values] of Object.entries(choices)) {
    const saved = read(key);
    if (key === 'skin' && !validSkin(saved)) {
      // 早期版本未必保存过「随主题」。先沿用当时可见的色系，再与布局解绑。
      const legacy = { a:'blue', b:'amber', c:'violet', d:'jade' };
      const existing = ['skin','view','startup','theme','font','motion','includeEstimates','intro','guide']
        .some(name => read(name) != null);
      if (existing) set('skin', legacy[currentView()]);
      else if (!shuffled) shuffle();
    } else prefs[key] = key === 'skin' || values.includes(saved) ? saved : values[0];
  }

  if (shuffled) prefs.skin = order[views.indexOf(currentView())];
  const effectiveTheme = () => prefs.theme === 'system' ? (colorScheme.matches ? 'dark' : 'light') : prefs.theme;
  let restore;
  function apply() {
    const theme = effectiveTheme();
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
    if (current.skin !== prefs.skin && prefs.skin.startsWith('h'))
      html.style.setProperty('--hue', hue(prefs.skin));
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
    if (key === 'skin' ? !validSkin(value) : !choices[key]?.includes(value)) return;
    prefs[key] = value;
    save(key, value);
  }
  apply();
  colorScheme.addEventListener('change', apply);

  let syncColors;
  function viewChanged() {
    if (!shuffled) return;
    set('skin', order[views.indexOf(currentView())]);
    apply();
    syncColors();
  }
  function init() {
    const sheet = document.getElementById('settings');
    const motion = sheet.querySelector('#reduceMotion');
    let origin, reveal;
    function clickPoint(event, control) {
      if (event.detail) return { x: event.clientX, y: event.clientY };
      const box = control.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    }
    // label 转发给隐藏单选框的点击会丢失坐标，先记下原始点击。键盘用选项中心。
    document.getElementById('lightList').addEventListener('click', event => {
      const label = event.target.closest('label');
      if (!label || (event.target.tagName === 'INPUT' && origin)) return;
      origin = clickPoint(event, label);
      requestAnimationFrame(() => { origin = null; });
    }, true);
    function switchTheme() {
      const point = origin;
      origin = null;
      reveal?.skipTransition();
      if (!point || !document.startViewTransition || document.hidden || html.dataset.motion === 'reduce' ||
          html.dataset.theme === effectiveTheme() || html.hasAttribute('data-time-change')) return update();
      const { x, y } = point;
      const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)));
      html.style.setProperty('--scheme-center', x + 'px ' + y + 'px');
      html.style.setProperty('--scheme-radius', radius + 'px');
      html.dataset.schemeChange = 'capture';
      const transition = reveal = document.startViewTransition(() => {
        if (reveal !== transition) return;
        html.dataset.schemeChange = 'reveal';
        update();
      });
      transition.ready.catch(() => {});
      transition.finished.finally(() => {
        if (reveal !== transition) return;
        reveal = null;
        delete html.dataset.schemeChange;
        html.style.removeProperty('--scheme-center');
        html.style.removeProperty('--scheme-radius');
      });
    }
    // 与顶栏使用相同的输入源，同时让键盘焦点留在设置内。
    const modes = sheet.querySelector('.schemeSettings > div');
    for (const input of document.querySelectorAll('#lightList input')) {
      const button = document.createElement('button');
      button.innerHTML = input.nextElementSibling.innerHTML;
      button.dataset.scheme = input.value;
      button.onclick = event => {
        if (input.checked) return;
        origin = event && clickPoint(event, button);
        input.checked = true;
        input.dispatchEvent(new Event('change', { bubbles:true }));
      };
      modes.append(button);
    }
    const slider = sheet.querySelector('#accentHue');
    const marks = sheet.querySelector('#hueMarks');
    const readout = sheet.querySelector('#hueValue');
    function showHue(angle, random) {
      const label = (random ? names[views.indexOf(currentView())] : '统一') + ' · ' + angle + '°';
      slider.value = String(angle);
      slider.setAttribute('aria-valuetext', label);
      readout.textContent = label;
    }
    syncColors = () => {
      const index = views.indexOf(currentView());
      const random = sheet.querySelector('#randomSkin');
      random.setAttribute('aria-pressed', shuffled);
      showHue(hue(prefs.skin), shuffled);
      marks.replaceChildren();
      if (shuffled) {
        for (const [i, skin] of order.entries()) {
          if (i === index) continue;
          const mark = document.createElement('i');
          mark.style.left = (100 * hue(skin) / 359) + '%';
          marks.append(mark);
        }
      }
      for (const card of document.querySelectorAll('.viewChoices button[data-view]')) {
        if (shuffled) {
          const color = order[views.indexOf(card.dataset.view)];
          card.dataset.palette = color;
          card.style.setProperty('--card-hue', hue(color));
        } else {
          delete card.dataset.palette;
          card.style.removeProperty('--card-hue');
        }
      }
      for (const radio of document.querySelectorAll('.choices input[type=radio]'))
        radio.checked = prefs[radio.name] === radio.value;
    };
    function sync() {
      syncColors();
      for (const button of modes.children)
        button.setAttribute('aria-pressed', button.dataset.scheme === prefs.theme);

      motion.checked = html.dataset.motion === 'reduce';
      motion.disabled = reduced.matches;
      sheet.querySelector('#motionHint').textContent = reduced.matches
        ? '系统已开启减少动态效果'
        : '';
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
    function fixColor(value) {
      delete html.dataset.previewHue;
      if (shuffled) setShuffle(false);
      set('skin', value);
      update();
    }
    // 拖动只更新 CSS。到 change 时才写入本地偏好并通知速览。
    slider.oninput = () => {
      html.style.setProperty('--hue', slider.value);
      // 拖回起点时浏览器可能不派发 change，立即还原原有的主题标记和状态。
      if (+slider.value === hue(prefs.skin)) {
        delete html.dataset.previewHue;
        return syncColors();
      }
      html.dataset.previewHue = '';
      marks.replaceChildren();
      showHue(slider.value, false);
    };
    slider.onchange = () => fixColor('h' + slider.value);
    slider.onclick = () => {
      if (shuffled || !prefs.skin.startsWith('h')) fixColor('h' + slider.value);
    };
    // 点当前已勾选的色点也可以从随机切回固定色，此时原生单选框不派发 change。
    sheet.querySelector('.skins').addEventListener('click', ({ target }) => {
      if (shuffled && target.name === 'skin' && target.value === prefs.skin) fixColor(target.value);
    });
    document.addEventListener('change', ({ target }) => {
      if (!Object.hasOwn(choices, target.name)) return;
      if (target.name === 'skin') return fixColor(target.value);
      set(target.name, target === motion ? (target.checked ? 'reduce' : 'normal') : target.value);
      if (target.name === 'theme') return switchTheme();
      update();
    });
    sheet.querySelector('#randomSkin').onclick = () => {
      shuffle();
      update();
    };
    sheet.querySelector('#resetSettings').onclick = () => {
      for (const [key, values] of Object.entries(choices))
        if (key !== 'skin') set(key, values[0]);
      shuffle();
      update();
    };
  }
  return { init, viewChanged };
})();
