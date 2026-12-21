'use strict';

// 所有选择面板都挂在触发器所在的模态层。原表单仍是筛选、历史恢复和统计的唯一数据源。
const pickers = (() => {
  let active;
  // 只有用户主动收起时才淡出；换页、换主题或触发器消失时立即移除。
  function close(restore = false, animate = false) {
    if (!active) return;
    const { anchor, panel } = active;
    active = null;
    anchor.setAttribute('aria-expanded', 'false');
    anchor.removeAttribute('aria-controls');
    anchor.removeAttribute('aria-activedescendant');
    dayMotion.dismiss(panel, animate, () => panel.remove());
    if (restore && anchor.isConnected) anchor.focus({ preventScroll: true });
  }
  const gap = 6,
    edge = 8;
  function placement(box, size, width, height, list) {
    const below = height - box.bottom - edge - gap;
    const above = box.top - edge - gap;
    const up = size.height > below && above > below;
    const offscreen = box.bottom < 0 || box.top > height;
    const center = offscreen || (!list && Math.max(above, below) < size.height);
    const maxHeight = center ? height - 2 * edge : Math.max(0, up ? above : below);
    const panelHeight = Math.min(size.height, maxHeight);
    const x =
      size.width > 0.75 * width
        ? (width - size.width) / 2
        : box.left < width / 2
          ? box.left
          : box.right - size.width;
    const left = Math.max(edge, Math.min(x, width - size.width - edge));
    const top = center ? (height - panelHeight) / 2 : up ? box.top - panelHeight - gap : box.bottom + gap;
    return { left, top, maxHeight, side: center ? 'center' : up ? 'above' : 'below' };
  }
  function place() {
    const { anchor, panel } = active;
    const box = anchor.getBoundingClientRect();
    active.anchorTop = box.top;
    const list = panel.matches('.pickList');
    // 顶层 popover 用视口坐标。抽屉内的菜单仍以抽屉的可见范围决定对齐与上下翻转。
    const modal = list && panel.parentElement.matches('dialog:modal') ? panel.parentElement.getBoundingClientRect() : null;
    const viewport = document.documentElement.clientWidth;
    const width = modal ? Math.min(viewport, modal.width) : Math.min(document.body.clientWidth, viewport);
    const height = modal ? Math.min(innerHeight, modal.height) : innerHeight;
    const x = modal ? Math.max(0, Math.min(modal.left, viewport - width)) : 0;
    const y = modal ? Math.max(0, Math.min(modal.top, innerHeight - height)) : 0;
    const relative = { left: box.left - x, right: box.right - x, top: box.top - y, bottom: box.bottom - y };
    panel.style.minWidth = Math.min(box.width, width - edge * 2) + 'px';
    panel.style.maxWidth = width - edge * 2 + 'px';
    panel.style.maxHeight = '';
    const pos = placement(relative, panel.getBoundingClientRect(), width, height, list);
    panel.style.maxHeight = pos.maxHeight + 'px';
    panel.style.left = pos.left + x + 'px';
    panel.style.top = pos.top + y + 'px';
    panel.dataset.side = pos.side;
  }
  function open(anchor, kind, label, build) {
    const same = active?.anchor === anchor;
    close();
    document.getElementById(anchor.id + 'Panel')?.remove();
    if (same) return;
    const panel = document.createElement('div');
    panel.className = 'pickerPanel ' + kind;
    panel.id = anchor.id + 'Panel';
    panel.setAttribute('aria-label', label);
    panel.setAttribute('role', kind === 'pickList' ? 'listbox' : 'dialog');
    panel.setAttribute('popover', 'manual');
    anchor.setAttribute('aria-controls', panel.id);
    anchor.setAttribute('aria-expanded', 'true');
    active = { anchor, panel };
    panel.addEventListener('click', (event) => event.stopPropagation());
    const dialog = anchor.closest('dialog');
    (dialog || document.body).append(panel);
    const ready = build(panel);
    panel.showPopover?.();
    place();
    ready?.();
    if (dialog && kind === 'pickList') {
      // 键盘可在抽屉滑入或面板切换完成前打开下拉，顶层菜单不会自动跟随 transform。
      const moving = [dialog, anchor.closest('.sheetBody, [role="tabpanel"]')].flatMap((el) => el?.getAnimations() || []);
      function follow() {
        if (active?.panel !== panel) return;
        place();
        if (moving.some((a) => a.playState === 'running')) requestAnimationFrame(follow);
      }
      if (moving.length) requestAnimationFrame(follow);
    }
  }

  // 焦点留在组合框，方向键只移动候选，确认后才刷新图表或切换数据源。
  function list(field, trigger, label) {
    trigger.focus({ preventScroll: true });
    open(trigger, 'pickList', label, (panel) => {
      let index = field.selectedIndex;
      const items = Array.from(field.options, (option, i) => {
        const item = document.createElement('div');
        item.id = panel.id + '-' + i;
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(i === index));
        item.textContent = option.text;
        item.onclick = () => choose(i);
        panel.append(item);
        return item;
      });
      function choose(i) {
        close(true);
        if (field.selectedIndex === i) return;
        field.selectedIndex = i;
        sync(field);
        field.dispatchEvent(new Event('change', { bubbles: true }));
        if (field.id === 'part' && !trigger.getClientRects().length)
          $('.periodPicker [aria-pressed="true"]')?.focus({ preventScroll: true });
      }
      function move(i, navigating = true) {
        items[index].classList.remove('candidate');
        index = Math.max(0, Math.min(items.length - 1, i));
        trigger.setAttribute('aria-activedescendant', items[index].id);
        items[index].classList.toggle('candidate', navigating);
        items[index].scrollIntoView({ block: 'nearest' });
      }
      active.key = (e) => {
        if (e.key === 'Enter' || e.key === ' ') choose(index);
        else if (e.key === 'ArrowDown') move(index + 1);
        else if (e.key === 'ArrowUp') move(index - 1);
        else if (e.key === 'Home') move(0);
        else if (e.key === 'End') move(items.length - 1);
        else return;
        e.preventDefault();
      };
      panel.onmousedown = (event) => event.preventDefault();
      return () => move(index, false);
    });
  }
  function sync(field) {
    if (active && !active.anchor.isConnected) close();
    if (!field) return;
    const id = field.id + 'Trigger';
    const label = field.getAttribute('aria-label');
    let trigger = document.getElementById(id);
    if (!trigger) {
      field.hidden = true;
      trigger = document.createElement('button');
      trigger.id = id;
      trigger.type = 'button';
      trigger.className = 'pickTrigger';
      trigger.setAttribute('role', 'combobox');
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.setAttribute('aria-label', label);
      trigger.onclick = () => list(field, trigger, label);
      trigger.onkeydown = (e) => {
        if (e.defaultPrevented || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        list(field, trigger, label);
        if (e.key === 'Home' || e.key === 'End') active.key(e);
      };
      field.after(trigger);
    }
    trigger.disabled = !!field.disabled;
    if (trigger.disabled && active?.anchor === trigger) close();
    const text = field.selectedOptions[0].text;
    if (trigger.textContent !== text) trigger.textContent = text;
  }

  function calendar(panel) {
    const date = $('#date');
    const { shift, month } = periodData;
    const bound = (value) => (value < date.min ? date.min : value > date.max ? date.max : value);
    let cursor = date.value,
      months = false;
    // 在一周里点选某天不会移动整周的起止点。
    const [from, to] = workspace.range();
    function choose(value) {
      close(true, true);
      date.value = value;
      date.dispatchEvent(new Event('change', { bubbles: true }));
    }
    function draw() {
      const year = cursor.slice(0, 4),
        ym = cursor.slice(0, 7);
      const title = year + '年' + (months ? '' : +cursor.slice(5, 7) + '月');
      const unit = months ? '年' : '月';
      const prefix = months ? year : ym;
      const edge = (limit) => (limit.startsWith(prefix) ? 'disabled' : '');
      const head = `<div class="calHead">
        <button data-shift="-1" aria-label="上一${unit}" ${edge(date.min)}></button>
        <button class="calHeading" aria-live="polite" title="${months ? '返回日期' : '选择月份'}">${title}</button>
        <button data-shift="1" aria-label="下一${unit}" ${edge(date.max)}></button></div>`;
      const entries = [];
      if (months) {
        for (let i = 1; i <= 12; i++) {
          const value = year + '-' + pad(i);
          entries.push(`<button data-month="${value}" ${value > date.max.slice(0, 7) ? 'disabled' : ''}
            tabindex="${value === ym ? 0 : -1}" aria-pressed="${date.value.startsWith(value)}">${i}月</button>`);
        }
      } else {
        for (const d of '一二三四五六日') entries.push('<span>' + d + '</span>');
        const first = ym + '-01';
        const offset = (new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7;
        for (let i = -offset; i < 42 - offset; i++) {
          const value = shift(first, i);
          const current = value === date.value;
          entries.push(`<button data-date="${value}" aria-label="${value}" tabindex="${value === cursor ? 0 : -1}"
            aria-pressed="${current}" ${value !== bound(value) ? 'disabled' : ''}
            class="${!value.startsWith(ym) ? 'adjacent ' : ''}${value >= from && value <= to ? 'within' : ''}">${+value.slice(-2)}</button>`);
        }
      }
      panel.innerHTML =
        head +
        `<div class="calGrid ${months ? 'months' : ''}">${entries.join('')}</div>
        <div class="pickerFoot"><button data-latest>${sample ? '示例日' : '今天'}</button></div>`;
    }
    function refresh(focus) {
      draw();
      place();
      // 翻月或切换选月视图时只让日历格淡入，面板位置和尺寸保持不动。
      const grid = panel.querySelector('.calGrid');
      if (grid && document.documentElement.dataset.motion !== 'reduce' &&
          typeof grid.animate === 'function' && typeof Element !== 'undefined')
        grid.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 170, easing: 'cubic-bezier(.2,.78,.2,1)' });
      const target = focus && panel.querySelector(focus);
      (target && !target.disabled ? target : panel.querySelector('[tabindex="0"]')).focus({
        preventScroll: true,
      });
    }
    panel.onclick = (event) => {
      const b = event.target.closest('button');
      if (!b) return;
      const d = b.dataset;
      if (d.date) return choose(d.date);
      if ('latest' in d) return choose(date.max);
      if (d.shift) {
        cursor = bound(month(cursor, +d.shift * (months ? 12 : 1)));
        return refresh('[data-shift="' + d.shift + '"]');
      }
      if (d.month) cursor = bound(d.month + '-01');
      months = !months;
      refresh();
    };
    active.key = (e) => {
      const jump = months ? 3 : 7;
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -jump, ArrowDown: jump }[e.key];
      if (e.key === 'PageUp' || e.key === 'PageDown')
        cursor = bound(month(cursor, (e.key === 'PageUp' ? -1 : 1) * (months || e.shiftKey ? 12 : 1)));
      else if (step) cursor = bound((months ? month : shift)(cursor, step));
      else return;
      e.preventDefault();
      refresh();
    };
    draw();
    return () => panel.querySelector('[tabindex="0"]').focus({ preventScroll: true });
  }

  function parseTime(text) {
    const parts = /^(\d{1,2})[:：]?(\d\d)$/.exec(text.trim());
    if (!parts || +parts[1] > 23 || +parts[2] > 59) return null;
    return [+parts[1], +parts[2]];
  }

  // 两端一起提交，取消不写入筛选。保留夏令时回拨日同一钟点可能出现两次的语义。
  function timeRange(panel) {
    const fields = [$('#start'), $('#end')];
    const labels = ['开始时间', '结束时间'];
    const units = ['小时', '分钟'];
    panel.innerHTML = `<div class="timeInputs">${fields
      .map(
        (field, i) =>
          `<label>${labels[i]}<input value="${field.value}" inputmode="numeric" maxlength="5" autocomplete="off"></label>`,
      )
      .join('')}</div>
    <div class="timeWheels">${units
      .map(
        (label, i) =>
          `<div><span>${label}</span><div role="listbox" aria-label="${label}" tabindex="0">${Array.from(
            { length: i ? 60 : 24 },
            (_, n) => `<div role="option" id="time-${i}-${n}" data-n="${n}">${pad(n)}</div>`,
          ).join('')}</div></div>`,
      )
      .join('')}</div><div role="alert" hidden></div>
    <div class="pickerFoot"><button data-cancel>取消</button><button data-apply>确定</button></div>`;
    const inputs = [...panel.querySelectorAll('input')];
    const wheels = [...panel.querySelectorAll('[role=listbox]')];
    const message = panel.querySelector('[role=alert]');
    let editing = 0;
    const format = (time) => time.map(pad).join(':');
    function reflect() {
      const time = parseTime(inputs[editing].value);
      if (!message.hidden) {
        message.hidden = true;
        place();
      }
      inputs.forEach((el, i) => el.parentElement.classList.toggle('editing', i === editing));
      wheels.forEach((wheel, i) => {
        wheel.querySelector('[aria-selected=true]')?.setAttribute('aria-selected', 'false');
        wheel.removeAttribute('aria-activedescendant');
        if (!time) return;
        const el = wheel.children[time[i]];
        el.setAttribute('aria-selected', 'true');
        wheel.setAttribute('aria-activedescendant', el.id);
        wheel.scrollTop = el.offsetTop - (wheel.clientHeight - el.offsetHeight) / 2;
      });
    }
    function commit() {
      const times = inputs.map((input) => parseTime(input.value));
      const wall = times.map((t) => t && t[0] * 60 + t[1]);
      if (times.includes(null) || (wall[0] >= wall[1] && !workspace.validRange(wall))) {
        message.textContent = times.includes(null) ? '请使用 24 小时制，如 09:30' : '结束时间应晚于开始时间';
        message.hidden = false;
        place();
        return;
      }
      const values = times.map(format);
      close(true);
      if (fields.every((field, i) => field.value === values[i])) return;
      fields.forEach((field, i) => (field.value = values[i]));
      fields[0].dispatchEvent(new Event('change', { bubbles: true }));
    }
    inputs.forEach((input, i) => {
      input.onfocus = () => {
        editing = i;
        input.select();
        reflect();
      };
      input.oninput = reflect;
      input.onblur = () => {
        const time = parseTime(input.value);
        if (time) input.value = format(time);
      };
      input.onkeydown = (event) => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        commit();
      };
    });
    wheels.forEach((wheel, i) => {
      function set(n) {
        const time = parseTime(inputs[editing].value) || [0, 0];
        time[i] = Math.max(0, Math.min(wheel.childElementCount - 1, n));
        inputs[editing].value = format(time);
        reflect();
      }
      wheel.onclick = (e) => {
        if (e.target.dataset.n) set(+e.target.dataset.n);
      };
      wheel.onkeydown = (e) => {
        const value = parseTime(inputs[editing].value)?.[i] || 0;
        if (e.key === 'Enter') commit();
        else if (e.key === 'ArrowDown') set(value + 1);
        else if (e.key === 'ArrowUp') set(value - 1);
        else if (e.key === 'Home') set(0);
        else if (e.key === 'End') set(wheel.childElementCount - 1);
        else return;
        e.preventDefault();
      };
    });
    panel.querySelector('[data-cancel]').onclick = () => close(true);
    panel.querySelector('[data-apply]').onclick = commit;
    return () => {
      reflect();
      if (matchMedia('(pointer: fine)').matches) inputs[0].focus({ preventScroll: true });
    };
  }

  function init() {
    const calendarButton = $('#calendar'), rangeButton = $('#range');
    if (calendarButton) calendarButton.onclick = () => open(calendarButton, 'calendarPanel', '选择日期', calendar);
    if (rangeButton) rangeButton.onclick = () => open(rangeButton, 'rangePanel', '编辑时段', timeRange);
    document.addEventListener(
      'keydown',
      (e) => {
        if (!active || e.isComposing || e.altKey || e.metaKey || e.ctrlKey) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          close(true, true);
        } else if (e.key === 'Tab' && active.panel.matches('.pickList')) close();
        else active.key?.(e);
      },
      true,
    );
    function outside(event) {
      if (!active || active.anchor.contains(event.target) || active.panel.contains(event.target)) return;
      close(false, event.type === 'pointerdown');
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    document.addEventListener(
      'scroll',
      (e) => {
        if (!active || !e.target.contains(active.anchor)) return;
        // 打开前的自动滚动有时在打开后才派发事件，仅在锚点确实移动时收起。
        if (Math.abs(active.anchor.getBoundingClientRect().top - active.anchorTop) > 1) close();
      },
      { capture: true, passive: true },
    );
    document.addEventListener(
      'close',
      (e) => {
        if (active && e.target.contains(active.anchor)) close();
      },
      true,
    );
    // 缩放窗口时保留未提交的时间和日历翻页。仅在触发器随布局消失时收起。
    window.addEventListener('resize', () => {
      if (!active) return;
      if (!active.anchor.getClientRects().length) return close();
      place();
    });
    window.addEventListener('blur', () => close());
  }
  return { init, sync, close, parseTime, placement };
})();
