'use strict';

// 日轮的版画底纹。方形画布向右对齐裁切，主纹落在卡片中部偏右，避开左上角应用名。
const sunPatterns = (() => {
  const variants = 5;
  const r = (n) => Math.round(n * 10) / 10;
  const point = (x, y) => r(x) + ' ' + r(y);
  const polar = (x, y, radius, angle) =>
    point(x + radius * Math.cos(angle), y + radius * Math.sin(angle));
  const circle = (x, y, radius) =>
    'M' + point(x - radius, y) + 'a' + radius + ' ' + radius + ' 0 1 0 ' + 2 * radius +
    ' 0a' + radius + ' ' + radius + ' 0 1 0 ' + -2 * radius + ' 0';
  const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('');
  const ink = (path, weight = 1, dash = '') =>
    `<path d="${path}" stroke-width="${weight}" vector-effect="non-scaling-stroke"${dash ? ' stroke-dasharray="' + dash + '"' : ''}/>`;
  const solid = (path) => `<path d="${path}" stroke="none" fill="currentColor"/>`;
  const tau = 2 * Math.PI;

  const designs = [
    // 日晕：成组的同心环，偶尔叠加一圈细点。
    (v, x, y) => {
      const gap = [10, 14, 12, 9, 16][v];
      return ink(repeat(24, (i) => circle(x, y, 20 + gap * i))) +
        ink(repeat(8, (i) => circle(x, y, 23 + gap * (i * 3 + v % 3))), 0.85, v % 2 ? '1 4' : '');
    },
    // 晨光：交替的长短射线，内缘呈不同瓣数的光芒。
    (v, x, y) => {
      const n = 68 + v * 10;
      return ink(circle(x, y, 27) + circle(x, y, 31)) + ink(repeat(n, (i) => {
        const a = tau * i / n;
        const start = 37 + 14 * (1 + Math.sin((v + 3) * a)) + (i % 2) * 11;
        return 'M' + polar(x, y, start, a) + 'L' + polar(x, y, 300, a);
      }));
    },
    // 山影：斜切的曲线和悬在山脊上方的太阳。
    (v) => {
      const ridge = (i) => {
        const h = 9 * i;
        return `M-15 ${154 + h}C75 ${55 + h} ${102 + v * 17} ${208 + h - i * 2} 265 ${38 + v * 7 + h}`;
      };
      return ink(repeat(25, ridge), 1.1) + ink(circle(173, 88, 23 + v * 2)) +
        solid(circle(173, 88, 18 + v * 2));
    },
    // 花窗：同一顶点绕轴旋转的椭圆，像细线雕刻的花瓣。
    (v, x, y) => {
      const n = [10, 16, 12, 21, 14][v];
      const b = 18 + v * 5;
      return ink(repeat(n, (i) => {
        const a = tau * i / n;
        const rotation = r(a * 360 / tau);
        return 'M' + point(x, y) + `A82 ${b} ${rotation} 1 1 ` + polar(x, y, 164, a) +
          `A82 ${b} ${rotation} 1 1 ` + point(x, y);
      }), 0.85);
    },
    // 晶面：折线围绕不同轴心逐层旋转。
    (v, x, y) => {
      const n = [6, 4, 8, 5, 3][v];
      return ink(repeat(25, (i) => repeat(n, (j) =>
        (j ? 'L' : 'M') + polar(x, y, 18 + 12 * i, tau * j / n + i * (v + 1) * 0.011 - 0.6)) + 'Z'));
    },
    // 日落：实心上半轮，下半轮按弦长留出一道道反光。
    (v, x, y) => {
      const radius = 46 + v * 7;
      const bars = 6 + v;
      return solid(`M${x - radius} ${y}a${radius} ${radius} 0 0 1 ${2 * radius} 0Z`) +
        ink(repeat(bars, (i) => {
          const h = radius * (i + 0.5) / bars;
          const w = Math.sqrt(radius ** 2 - h ** 2);
          return 'M' + point(x - w, y + h) + 'h' + r(2 * w);
        }), 2.3) + ink(repeat(12, (i) => circle(x, y, radius + 8 + i * 12)), 0.85);
    },
    // 瓦纹：错列的拱弧，组内间距有疏密之分。
    (v) => {
      const s = [28, 40, 33, 52, 46][v];
      return ink(repeat(Math.ceil(240 / s) + 2, (row) =>
        repeat(Math.ceil(120 / s) + 2, (col) => {
          const x = (2 * col - row % 2) * s, y = row * s;
          return repeat(2 + v % 3, (i) => {
            const d = s - i * 5;
            return `M${x - d} ${y}a${d} ${d} 0 0 1 ${2 * d} 0`;
          });
        })), 0.9);
    },
    // 晷盘：长刻与短刻共用轴心，刻针投下一片窄影。
    (v, x, y) => {
      const n = 72 + 12 * v;
      const a = 2 + v * 0.61;
      return ink([14, 55, 82, 86, 103, 132].map((d) => circle(x, y, d)).join('')) +
        ink(repeat(n, (i) => {
          const theta = tau * i / n;
          return 'M' + polar(x, y, i % 6 ? 72 : 58, theta) + 'L' + polar(x, y, 79, theta);
        }), 1.2) + ink(circle(x, y, 125), 1.55, '1 6') +
        solid('M' + point(x, y) + 'L' + polar(x, y, 134, a) + 'L' + polar(x, y, 47, a + 0.42) + 'Z');
    },
    // 绢带：两束交叉的细丝，在不同高度汇聚。
    (v) => ink(repeat(27, (i) => {
      const a = 6 * i, b = v * 27;
      return `M-5 ${94 + a}C${94 + b} ${-64 + a} ${92 + a} ${294 - b} 252 ${24 + a}`;
    }), 0.95),
    // 点阵：沿螺旋分布的细点，疏密随距离变化。
    (v, x, y) => solid(repeat(365, (i) => {
      const a = i * [2.4, 0.62, 2.08, 1.04, 1.745][v];
      const d = 8.8 * Math.sqrt(i);
      return circle(x + d * Math.cos(a), y + d * Math.sin(a), r(2.55 - d * 0.011));
    })),
    // 折扇：错开的平行折线，转角沿一条弧线移动。
    (v) => ink(repeat(33, (i) => {
      const y = -72 + 11 * i;
      const x = r(169 + 40 * Math.sin(i / (3 + v)));
      return `M-10 ${y + 65}L${x} ${y}L248 ${y + 48 - 18 * v}`;
    }), 1.1),
    // 食相：稍稍错心的圆彼此相切，形成月牙形的细密线条。
    (v, x, y) => ink(repeat(30, (i) => {
      const a = 1.7 + v * 0.82;
      return circle(x + 4.1 * i * Math.cos(a), y + 4.1 * i * Math.sin(a), 32 + i * 6);
    }), 0.95),
  ];

  // 每次启动重新抽取。12 类各抽一次再重新洗牌，只在内存保留应用的基础纹样。
  const chosen = new Map();
  const pool = [];
  const rest = Symbol('其他应用');
  const prints = new Map();
  // 把日月、放射几何和横向线纹交错发出，避免首屏全是近似的圆盘。
  function shuffle() {
    const groups = [[0, 5, 7, 11], [1, 3, 4, 9], [2, 6, 8, 10]];
    const take = list => list.splice(Math.floor(Math.random() * list.length), 1)[0];
    while (groups[0].length) {
      const round = groups.slice();
      while (round.length) pool.push(take(take(round)));
    }
  }
  function base(key) {
    if (!chosen.has(key)) {
      if (!pool.length) shuffle();
      const family = pool.pop();
      chosen.set(key, family * variants + Math.floor(Math.random() * variants));
    }
    return chosen.get(key);
  }
  // 步长 5 和类别数 12 互质，能遍历所有纹样类别。
  const advance = (id, n) => (id + n * 5 * variants) % (designs.length * variants);
  function assign(items) {
    const ids = items.map((app) => base(app.more ? rest : app.key));
    const family = (id) => Math.floor(id / variants);
    const reserved = new Set(ids.map(family));
    const used = new Set();
    return ids.map((id) => {
      // 同一应用的多条记录或不同批次撞纹时只在本组避让，不冲掉其他页面的分配。
      if (used.has(family(id)) && reserved.size < designs.length) {
        do id = advance(id, 1);
        while (reserved.has(family(id)));
        reserved.add(family(id));
      }
      used.add(family(id));
      return id;
    });
  }
  // 只有总览首块有常驻动效。把入场与循环分在两层，避免重写彼此的变换。
  function movingPrint(texture, family, x, y, id) {
    // 原画 240 × 240，四侧各留 48 个单位，旋转和横移时仍覆盖卡片边缘。
    const pct = value => (100 * value / 336) + '%';
    const shift = (x, y) => `translate(${pct(x)},${pct(y)})`;
    let motion;
    switch (family) {
      case 0: case 5: case 11: motion = 'scale(1.115)'; break;
      case 2: motion = shift(0, -12); break;
      case 6: motion = shift(-10, -8); break;
      case 8: motion = shift(0, 13); break;
      case 10: motion = shift(-6, 10); break;
      default: motion = 'rotate(18deg)';
    }
    return `<span class="sunArt" data-pattern="${id}" aria-hidden="true">
      <span class="sunWheel" style="--sun-pivot:${pct(x + 48)} ${pct(y + 48)};--sun-travel:${motion}">
        <svg class="ambient sunSweep" viewBox="-48 -48 336 336" aria-hidden="true" focusable="false"
          fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${texture}</svg>
      </span>
    </span>`;
  }
  function draw(id, moving = false) {
    const key = moving ? 'hero-' + id : id;
    if (prints.has(key)) return prints.get(key);
    const v = id % variants;
    const x = [177, 203, 189, 218, 168][v];
    const y = [116, 145, 92, 119, 139][v];
    const family = Math.floor(id / variants);
    const texture = designs[family](v, x, y);
    const svg = moving ? movingPrint(texture, family, x, y, id) : `<svg class="sunArt" data-pattern="${id}" viewBox="0 0 240 240" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${texture}</svg>`;
    prints.set(key, svg);
    return svg;
  }
  // 应用本身沿用总览的图案。细分日期或时段时，每块跨五类，七日内不重复。
  function forApp(key, offset = 0) {
    return draw(advance(base(key), offset));
  }
  return { assign, draw, forApp };
})();
