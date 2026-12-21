import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const script = name => readFileSync(new URL('../design/' + name + '.js', import.meta.url), 'utf8');
const colors = ['jade', 'blue', 'amber', 'violet'];
const flush = () => new Promise(resolve => setImmediate(resolve));

// 只模拟页面表单和存储。所有偏好与启动项回执都留在内存中。
function elements() {
  const fields = new Map();
  const element = () => ({
    children: [], dataset: {}, classList: { remove() {} },
    append(child) { this.children.push(child); },
    prepend() {}, after() {}, closest: () => ({}),
    setAttribute(key, value) { this[key] = String(value); },
    addEventListener(type, callback) { this['on' + type] = callback; },
    querySelector: key => $(key),
  });
  function $(key) {
    if (!fields.has(key)) fields.set(key, element());
    return fields.get(key);
  }
  const document = Object.assign(element(), {
    documentElement: element(), createElement: element,
    getElementById: id => $('#' + id), getAnimations: () => [],
  });
  return { $, document };
}

function appearance(prefs, random = () => 0) {
  const { $, document } = elements();
  const radios = (name, values) => values.map(value => ({
    name, value, nextElementSibling: { innerHTML:value },
    dispatchEvent() { document.onchange({ target:this }); },
  }));
  const schemes = radios('theme', ['light','dark','system']);
  const skins = radios('skin', colors);
  document.querySelectorAll = key => key === '#lightList input' ? schemes : [...schemes, ...skins];
  const localStorage = {
    getItem: key => prefs[key.slice('timetrace.'.length)] ?? null,
    setItem(key, value) { prefs[key.slice('timetrace.'.length)] = value; },
  };
  runInNewContext(script('appearance') + '\nappearance.init();', {
    document, localStorage, Event, Math: { random, floor:Math.floor },
    matchMedia: () => ({ matches:false, addEventListener() {} }),
    requestAnimationFrame: callback => callback(), cancelAnimationFrame() {},
  });
  return { $, skins, root:document.documentElement.dataset };
}

test('首次随机一次，固定颜色和旧版随主题按原色系迁移，重开不再随机', () => {
  const fresh = {};
  assert.equal(appearance(fresh, () => 0.99).root.skin, 'violet');
  assert.deepEqual(fresh, { skin:'violet' });
  const unexpected = () => assert.fail('已保存的配色不应重抽');
  assert.equal(appearance(fresh, unexpected).root.skin, 'violet');
  for (const [view, expected] of Object.entries({ a:'blue', b:'amber', c:'violet', d:'jade' })) {
    const prefs = { skin:'auto', view, theme:'dark', font:'xl', motion:'reduce' };
    assert.equal(appearance(prefs, unexpected).root.skin, expected);
    assert.deepEqual(prefs, { skin:expected, view, theme:'dark', font:'xl', motion:'reduce' });
    assert.equal(appearance({ view }, unexpected).root.skin, expected);
    prefs.view = view === 'a' ? 'd' : 'a';
    assert.equal(appearance(prefs, unexpected).root.skin, expected);
  }
  assert.equal(appearance({ view:'a', startup:'b' }, unexpected).root.skin, 'amber');
  assert.doesNotThrow(() => appearance(null));
});

test('连续随机一轮不重复，手动选色与明暗同步，重置外观保留布局与估算偏好', () => {
  const prefs = { skin:'blue', view:'d', font:'xl', includeEstimates:'yes' };
  const { $, skins, root } = appearance(prefs);
  for (let round = 0; round < 4; round++) {
    const seen = new Set([root.skin]);
    for (let i = 0; i < 3; i++) {
      $('#randomSkin').onclick();
      assert.equal(root.skin, prefs.skin);
      assert.equal(skins.find(option => option.checked).value, root.skin);
      seen.add(root.skin);
    }
    assert.equal(seen.size, 4);
  }
  skins[2].dispatchEvent();
  $('.schemeSettings > div').children[1].onclick();
  assert.equal(root.theme, 'dark');
  assert.equal(root.skin, 'amber');
  assert.equal($('.schemeSettings > div').children[1]['aria-pressed'], 'true');
  $('#resetSettings').onclick();
  assert.notEqual(root.skin, 'amber');
  assert.equal(root.skin, prefs.skin);
  assert.equal(root.theme, 'light');
  assert.equal(root.font, 'normal');
  assert.equal(prefs.view, 'd');
  assert.equal(prefs.includeEstimates, 'yes');
});

function desktop(installed = true) {
  const { $, document } = elements();
  const calls = [], results = [];
  const api = {
    installed, prototype:true, update:async () => ({ ok:false }), listen() {},
    async startup(value) { calls.push(value); return results.shift(); },
  };
  runInNewContext(script('desktop'), {
    $, document, window:{ timeTrace:{ desktop:api }, addEventListener() {} },
    pickers:{ sync() {} }, estimateSwitch:$('#includeEstimates'), MutationObserver:class { observe() {} },
  });
  const open = () => $('.settingsPages').onclick?.({ target:{ closest:() => true } });
  return { open, calls, results, input:$('#desktopStartup'), hint:$('#loginHint'), retry:$('#retryLogin') };
}

test('登录启动查询失败时不显示假开关，可重试，未安装原型不会查询', async () => {
  const prototype = desktop(false);
  prototype.open();
  assert.deepEqual(prototype.calls, []);
  const { open, results, input, retry, hint } = desktop();
  results.push({ ok:false }, { ok:true, data:{ enabled:true } });
  open();
  assert.match(hint.textContent, /正在读取/);
  await flush();
  assert.ok(input.hidden && input.disabled);
  assert.equal(retry.hidden, false);
  await retry.onclick();
  assert.ok(!input.hidden && !input.disabled && input.checked && retry.hidden);
});

test('登录启动写入中防止重复提交，保存失败回读并回退，重试确认后才切换', async () => {
  const { open, calls, results, input, retry, hint } = desktop();
  const enabled = value => ({ ok:true, data:{ enabled:value } });
  results.push(enabled(false), { ok:false }, enabled(false), enabled(true));
  open();
  await flush();
  input.checked = true;
  const saving = input.onchange();
  assert.ok(!input.checked && input.disabled);
  assert.match(hint.textContent, /正在保存/);
  open();
  await saving;
  assert.ok(!input.checked && !retry.hidden);
  await retry.onclick();
  assert.ok(input.checked && !input.disabled && retry.hidden);
  assert.deepEqual(calls, [undefined, true, undefined, true]);
});
