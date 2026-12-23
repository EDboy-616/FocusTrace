import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const script = name => readFileSync(new URL('../design/' + name + '.js', import.meta.url), 'utf8');
const colors = ['jade', 'blue', 'amber', 'violet'];

// 只模拟页面表单和存储。所有偏好与启动项回执都留在内存中。
function elements() {
  const fields = new Map();
  const element = () => ({
    children: [], dataset: {}, classList: { remove() {} },
    style: { setProperty(key, value) { this[key] = String(value); } },
    replaceChildren() { this.children = []; },
    append(child) { this.children.push(child); },
    cloneNode: () => element(), prepend() {}, after() {}, closest: () => ({}),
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
  document.querySelectorAll = key => key === '#lightList input' ? schemes :
    key === '.choices input[type=radio]' ? [...schemes, ...skins] : [];
  const localStorage = {
    getItem: key => prefs[key.slice('timetrace.'.length)] ?? null,
    setItem(key, value) { prefs[key.slice('timetrace.'.length)] = value; },
  };
  runInNewContext(script('appearance') + '\nappearance.init();', {
    document, localStorage, Event, Math: { random, floor:Math.floor, min:Math.min, abs:Math.abs },
    matchMedia: () => ({ matches:false, addEventListener() {} }),
    requestAnimationFrame: callback => callback(), cancelAnimationFrame() {},
  });
  return { $, skins, root:document.documentElement.dataset };
}

test('首次使用定稿配色，固定颜色和旧版随主题按原色系迁移，重开不再随机', () => {
  const fresh = {};
  assert.equal(appearance(fresh, () => 0.99).root.skin, 'h28');
  const order = JSON.parse(fresh.skinShuffle).order;
  assert.deepEqual(order, ['h181','h51','h286','h28']);
  for (const [i,view] of [...'abcd'].entries()) {
    const {root, $} = appearance({...fresh,view});
    assert.equal(root.skin, order[i]);
    assert.equal(root.palette, 'signature');
    assert.equal($('#randomSkin')['aria-pressed'], 'false');
  }
  const unexpected = () => assert.fail('已保存的配色不应重抽');
  assert.equal(appearance(fresh, unexpected).root.skin, 'h28');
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

test('色轴实时预览，松手保存，手动选色与明暗同步，重置外观保留布局与估算偏好', () => {
  const prefs = { skin:'blue', view:'d', font:'xl', includeEstimates:'yes' };
  const { $, skins, root } = appearance(prefs);
  const slider = $('#accentHue');
  for (const angle of [0, 37, 150, 359]) {
    const before = prefs.skin;
    slider.value = String(angle);
    slider.oninput();
    assert.equal(prefs.skin, before);
    slider.onchange();
    assert.equal(root.skin, 'h' + angle);
    assert.equal(appearance(prefs).root.skin, root.skin);
    assert.ok(!skins.some(option => option.checked));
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

test('随机为四个主题分配不同颜色，手选后重开再随机也避开上一轮每个主题的颜色', () => {
  const prefs = { skin:'jade', view:'d' };
  const views = ['a', 'b', 'c', 'd'];
  const restore = view => appearance({ ...prefs, view }, () => assert.fail('重开不重新抽色')).root.skin;
  let previous;
  for (let i = 0; i < 12; i++) {
    prefs.view = views[i % 4];
    const { $, skins, root } = appearance(prefs, () => i % 2 ? 0.99 : 0);
    if (i % 2) {
      skins[i % 4].dispatchEvent();
      assert.deepEqual(views.map(restore), views.map(() => colors[i % 4]));
    }
    const before = root.skin;
    $('#randomSkin').onclick();
    const current = views.map(restore);
    const angles = current.map(s => Number(s.slice(1)));
    const gap = (a,b) => Math.min(Math.abs(a-b), 360-Math.abs(a-b));
    assert.ok(angles.every(a => a >= 0 && a <= 359));
    assert.ok(angles.every((a,j) => angles.slice(0,j).every(b => gap(a,b) >= 48)));
    assert.equal($('#hueMarks').children.length, 3);
    assert.notEqual(root.skin, before);
    assert.equal(root.skin, current[i % 4]);
    if (previous) assert.ok(angles.every((a,j) => gap(a, previous[j]) >= 30));
    previous = angles;
  }
});
