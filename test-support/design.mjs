import { readFileSync } from 'node:fs';
import { createContext, runInContext, Script } from 'node:vm';

// 按网页加载顺序运行真实脚本。只提供表单和事件绑定所需的浏览器接口，不启动服务或读取本机记录。
const scripts = [
  'appearance',
  'motion',
  'app-names', 'sample', 'comparison',
  'overview-deltas',
  'tide',
  'journal',
  'orbit',
  'sun-patterns',
  'mosaic',
  'transport',
  'day',
  'analysis',
  'interaction',
  'period-data',
  'pickers',
  'range-charts',
  'trends',
  'applications',
  'review-visual',
  'review',
].map((name) => {
  const file = new URL('../design/' + name + '.js', import.meta.url);
  return [name, new Script(readFileSync(file, 'utf8'), { filename: file.pathname })];
});

export function preview({ defer = [] } = {}) {
  const fields = new Map();
  function field(selector) {
    if (selector.startsWith('.')) return null;
    if (!fields.has(selector))
      fields.set(selector, { selectedIndex: 0, addEventListener() {}, querySelector: () => null });
    return fields.get(selector);
  }
  const context = createContext({
    document: {
      documentElement: { dataset: {}, style: { setProperty() {} } },
      getElementById: (id) => field('#' + id),
      querySelector: field,
      addEventListener() {},
    },
    window: { addEventListener() {} },
    CSS: { supports: () => true },
    location: { protocol: 'file:', search: '' },
    URL,
    URLSearchParams,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    ResizeObserver: class {},
    setInterval() {},
    setTimeout() {},
    clearTimeout,
    queueMicrotask() {},
  });
  for (const [name, script] of scripts) if (!defer.includes(name)) script.runInContext(context);
  const run = (script) => runInContext(script, context);
  run('currentDate = demo.date; data = demo; previousDay = demoPrior; timeline = dayClock(data); prepare()');
  return run;
}

export function navigationPreview({ defer, setup } = {}) {
  const run = preview({ defer });
  run(`
    appearance.init = appearance.viewChanged = () => {};
    const history = {
      replaceState(next, title, url) { this.state = next; location.href = url },
      pushState(next, title, url) { this.replaceState(next, title, url) }
    };
    location.protocol = 'http:';
    location.href = 'http://preview/today-v4.html?demo';
    let scrollY = 0;
    window.scrollTo = (x, y) => { scrollY = y };
    document.documentElement.scrollTo = window.scrollTo;
    window.addEventListener = (name, handler) => {
      if (name === 'popstate') window.onpopstate = handler;
    };
    document.querySelectorAll = () => [];
    $('#explore').querySelectorAll = () => [];
    for (const id of ['#screen', '#explore', '#reviewResults'])
      $(id).replaceChildren = () => { $(id).innerHTML = '' };
    $('#lightList input:checked').nextElementSibling = {};
    $('#lightList input:checked').getAttribute = $('#lightToggle').setAttribute = () => {};
    const frames = [];
    render = (reason = 'load') => frames.push({ reason, date: data?.date, view });
    $('#part').selectedIndex = 4;
    $('#start').defaultValue = '09:00';
    $('#end').defaultValue = '18:00';
    $('#start').value = '10:30';
    $('#end').value = '11:45';
    function tab(page) {
      $('#pages').onclick({target:{closest:()=>({dataset:{page}})}});
      return history.state;
    }
    function back(state) {
      history.state = state;
      window.onpopstate({ state });
    }
    params.set('page', 'apps');
    params.set('period', 'week');
  `);
  setup?.(run);
  run(readFileSync(new URL('../design/workspace.js', import.meta.url), 'utf8'));
  return run;
}
