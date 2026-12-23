export default function ({
  portrait: P,
  T,
  canvas,
  renderer,
  cam,
  cat,
  letters,
  img,
  pi,
  tau,
  cos,
  sin,
  mix,
  cl,
  s,
  out,
  snap,
  ramp,
  rand,
  v,
  xyz,
  add,
  group,
  lit,
  flat,
  mesh,
  plane,
  tex,
  art,
  text,
  word,
  rounded,
  block,
  shade,
  ui,
  line,
  tube,
  ball,
  glow,
  stage,
  ticks,
  circle,
}) {
  const brass = lit('#ffc05d', 0.76, 0.22),
    white = lit('#ffffff', 0.065, 0.27),
    ink = lit('#18181e', 0.3, 0.23);
  function icon(p) {
    let m = group(p);
    block(m, 4.85, 4.85, 1.1, 0.37, ink, 0, 0, 0, 0.14);
    block(m, 4.83, 4.83, 1.08, 0.06, lit('#ca9457', 0.85, 0.23), 0, 0, -0.44, 0.037);
    block(m, 4.8, 4.8, 1.06, 0.1, ink, 0, 0, -0.49, 0.09);
    function pts(d, z) {
      let path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      let len = path.getTotalLength();
      return Array.from({ length: Math.ceil(len) + 1 }, (_, j) => {
        let a = path.getPointAtLength((j / Math.ceil(len)) * len);
        return v((a.x - 50) * 0.044, (48 - a.y) * 0.044, z);
      });
    }
    for (let i = 0; i < 2; i++)
      for (let section of cat[i].slice(1).split('M')) {
        let coords = pts('M' + section, 0.058);
        let r = i ? 0.078 : 0.113;
        tube(m, coords, r, white, coords.length * 2, 12);
        for (let b of [coords[0], coords.at(-1)]) ball(m, r, white, ...b.toArray());
      }
    let shape = new T.Shape(pts(cat[2], 0).map((pt) => new T.Vector2(pt.x, pt.y)));
    mesh(
      m,
      new T.ExtrudeGeometry(shape, {
        depth: 0.12,
        bevelSize: 0.022,
        bevelThickness: 0.019,
        bevelSegments: 6,
      }),
      brass,
      0,
      0,
      0.01,
    );
    return m;
  }

  // One set, one camera, one material family. All groups share the same fill light.
  const scene = stage(['#fffefa', '#faf8f2', '#eee8dd'], true);
  const poses = [0, 4, 12, 20, 28, 36, 42, 44, 48],
    names = ['start', 'sun', 'week', 'orbit', 'paper', 'four', 'lock', 'end'];
  const boards = names.map((name) => {
    let b = group(scene);
    b.name = name;
    return b;
  });
  const [first, sun, tide, sky, book, gallery, secure, finale] = boards;
  const charcoal = '#201f22',
    whisky = '#946124',
    shadeInk = '#422d1a',
    teal = '#00786f',
    rust = '#b44728',
    plum = '#6747b4',
    umber = '#9d4c30';
  const studio = group(scene, 0, 0, -7.5);
  const dialInk = lit('#f9f1df', 0.19, 0.33),
    greyGold = lit('#e2c99b', 0.32, 0.32);
  const outer = group(studio);
  ticks(outer, 7.18, 120, greyGold, 0.095, 0.274, 0.024);
  for (let [r, z, c] of [
    [6.92, -0.035, '#e0d1ba'],
    [7.45, 0.12, '#d2b788'],
    [7.57, 0.16, '#e8d9c3'],
  ])
    circle(outer, r, c, z, 0.9);
  const simple = mesh(outer, new T.TorusGeometry(7.37, 0.043, 12, 288), dialInk);
  const pin = ball(outer, 0.115, brass, 7.45, 0, 0.15);
  const brassLoop = group(studio, 0, 0, -0.25);
  mesh(brassLoop, new T.TorusGeometry(7.69, 0.014, 10, 320), brass);
  ball(brassLoop, 0.132, brass, 0, -7.69, 0);
  const rills = group(scene, 0, 0, -4.68);
  for (let j = 0; j < 15; j++) {
    let pts = Array.from({ length: 160 }, (_, i) => {
      let x = (i - 80) * 0.194;
      return v(
        x,
        0.91 * sin(0.4 * x + 0.047 * j) + 0.044 * j + 0.52 * cos(x * 0.23 + 0.21 * j),
        0.33 * sin(x * 0.66),
      );
    });
    line(rills, pts, '#c6a16e', 0.246);
  }
  function base(t) {
    const k = s(1.62, 2.69, t),
      last = s(43.35, 45.37, t),
      mag = mix(P ? 1.55 : 1.74, P ? 1.49 : 1.4, last);
    studio.scale.setScalar(mix(1, mag, k));
    studio.rotation.set(
      0.24 - 0.14 * k + 0.048 * cos(0.47 * t),
      0.47 - 0.32 * k + 0.083 * sin(0.81 * t),
      0.31 + 0.106 * t,
    );
    outer.rotation.z = 0.35 * t + 0.28 * sin(t * 1.25);
    brassLoop.rotation.set(0.49 - 0.33 * k, 0.25 * cos(t * 0.71), 0.056 * t);
    studio.position.x = 0.53 * sin(0.66 * t) * k;
    studio.position.y = 0.6 * cos(0.46 * t) * k;
    if (P) {
      const buffer = s(12.006, 12.624, t) * (1 - s(35.197, 35.985, t));
      studio.scale.multiplyScalar(1 + 0.071 * buffer);
      studio.position.x *= 1 - 0.69 * buffer;
      studio.position.y *= 1 - 0.814 * buffer;
      studio.rotation.x *= 1 - 0.712 * buffer;
      studio.rotation.y *= 1 - 0.72 * buffer;
      brassLoop.rotation.x *= 1 - 0.74 * buffer;
      brassLoop.rotation.y *= 1 - 0.75 * buffer;
    }
    rills.position.y = mix(P ? -9.64 : -5.62, P ? -7.56 : -5.32, last) + 0.44 * sin(0.86 * t);
    rills.rotation.z = 0.12 * sin(t * 0.43);
  }
  // A consistent miniature physical pointer. Click motion and sound use the same master time.
  const arrowFill = lit('#ffb33e', 0.3, 0.28);
  function pointer(p, color = rust, scale = 1) {
    const root = group(p),
      touch = group(root),
      f = group(root),
      a = group(f);
    let sh = new T.Shape();
    sh.moveTo(0.01, -0.07);
    sh.quadraticCurveTo(-0.019, 0.026, 0.078, -0.012);
    sh.lineTo(0.622, -0.389);
    sh.quadraticCurveTo(0.699, -0.46, 0.607, -0.471);
    sh.lineTo(0.36, -0.5);
    sh.lineTo(0.199, -0.696);
    sh.quadraticCurveTo(0.145, -0.769, 0.13, -0.673);
    sh.closePath();
    let g = new T.ExtrudeGeometry(sh, {
      depth: 0.062,
      bevelEnabled: true,
      bevelThickness: 0.026,
      bevelSize: 0.026,
      bevelSegments: 5,
      curveSegments: 16,
    });
    const outline = mesh(a, g, lit('#fffefd', 0.09, 0.31), -0.032, 0.038, -0.083);
    outline.scale.set(1.136, 1.136, 1);
    const crown = mesh(a, g, arrowFill);
    const dark = mesh(a, g, flat('#352010', 0.26), 0.063, -0.094, -0.12);
    const disk = mesh(touch, new T.RingGeometry(0.34, 0.377, 80), flat(color, 0.88));
    const pip = mesh(touch, new T.CircleGeometry(0.203, 48), flat(color, 0.32));
    return (u, x, y, tap, z = 0.21, angle = 0, hold = 0.39) => {
      let d = u - tap,
        b = s(-1, -0.31, d),
        away = s(hold, hold + 0.6, d),
        push = s(-0.05, 0.1, d) * (1 - s(0.11, 0.27, d)),
        grow = cl(d / 0.57);
      root.visible = d >= -1.04 && d < hold + 0.68;
      xyz(root, x, y, z + 0.014);
      root.scale.setScalar(scale);
      let pop = (1 - s(0.19, 0.6, d)) * sin(Math.max(d - 0.11, 0) * 22) * 0.08;
      xyz(
        f,
        (1 - b) * 2.84 + away * 1.62,
        -(1 - b) * 1.73 + sin(pi * b) * 0.467 - away * 1.1,
        0.169 - 0.132 * push + 0.12 * (1 - b + away),
      );
      f.scale.setScalar(Math.max(0.003, (1 - 0.207 * push + pop) * (1 - away) * s(-1.025, -0.71, d)));
      f.rotation.set(
        -0.139 + 0.118 * push,
        0.174 - 0.23 * push,
        -0.128 + angle + 0.22 * (1 - b) - 0.38 * away,
      );
      dark.material.opacity = 0.27 * (1 - push);
      dark.position.x = 0.075 - 0.056 * push;
      touch.visible = d >= 0 && d < 0.59;
      disk.scale.setScalar(0.33 + 1.37 * out(0, 0.57, d));
      disk.material.opacity = 0.84 * (1 - grow);
      pip.material.opacity = 0.28 * (1 - grow) ** 2;
    };
  }
  function press(t) {
    return s(-0.058, 0.087, t) * (1 - s(0.09, 0.23, t));
  }
  function rebound(t) {
    t = Math.max(0, t - 0.088);
    return Math.exp(-5.74 * t) * sin(t * 15.66);
  }
  function ping(t) {
    return 1 - 0.047 * press(t) + 0.064 * rebound(t - 0.04);
  }
  function spring(t) {
    if (t <= 0) return 0.001;
    return Math.max(0.001, 1 - Math.exp(-6.64 * t) * (cos(t * 11.4) + 0.5825 * sin(t * 11.4)));
  }
  function label(p, str, sub, col, y = 2.94) {
    let a = group(p, 0, P ? 5.85 : y, 0);
    const title = text(a, str, P ? 0.67 : 0.671, 0, 0, 0, charcoal, 660, undefined, 2);
    const l = text(a, sub, P ? 0.375 : 0.351, 0, 0.784, 0, col, 620, undefined, 17);
    return a;
  }
  function card(p, id, w, x, y, z, rect, R = 0.172, edge = '#d9d0bd', shadow = 0.19) {
    let a = ui(p, id, w, x, y, z, rect, R, 0.072, edge, shadow);
    a.userData.px = w / (rect?.[2] || 1280);
    return a;
  }
  function stack(p, ids, w, x, y, z, rect, R = 0.172, edge = '#d3c8b4') {
    let g = group(p, x, y, z),
      unit = w / rect[2],
      o = card(g, ids[0], w, 0, 0, 0, rect, R, edge, 0.186);
    let main = o.children[0],
      maps = ids.map((id, i) => {
        if (i === 0) return main.material.map;
        let [x, y, width, height] = rect;
        return tex(
          canvas(width * 2, height * 2, (c, w, h) => c.drawImage(img[id], x * 2, y * 2, w, h, 0, 0, w, h)),
        );
      });
    return {
      g,
      set(i) {
        main.material.map = maps[i];
      },
      cx: (x) => (x - rect[0] - rect[2] / 2) * unit,
      cy: (y) => (rect[1] + rect[3] / 2 - y) * unit,
      unit,
    };
  }
  const badge = icon(first),
    pointer0 = pointer(badge, '#ffca6d', 0.96);
  const shade0 = shade(first, 4.28, 0.44, 0.218, 0.44, 0.214, 0, -3.12, -1.54, '#503a26');
  const brand = word(first, P ? 7.85 : 10.1, -0.02, 0.66, 0.08, false, true);
  const tagline = text(
    first,
    '电脑用时记录与回看',
    P ? 0.423 : 0.411,
    0,
    P ? -3.19 : -1.61,
    0,
    '#615443',
    530,
    undefined,
    18,
  );
  function opening(u) {
    let fly = 1 - out(0.01, 1.34, u),
      unfold = s(1.62, 2.64, u),
      d = u - 1.5,
      push = press(d),
      kick = rebound(d);
    cam.position.z -= 9.82 * fly;
    cam.rotation.z = -0.34 * fly;
    let sx = P ? 0 : -4.12,
      sy = P ? 1.39 : 0.56;
    xyz(
      badge,
      sx * unfold + 0.31 * fly,
      sy * unfold - 0.64 * fly + 0.092 * sin(u * 3.65) + 0.18 * kick,
      -0.231 * push,
    );
    badge.scale.setScalar((1.067 - (P ? 0.405 : 0.567) * unfold) * (1 - 0.067 * push + 0.087 * kick));
    badge.rotation.set(
      0.53 * fly - 0.117 + 0.077 * sin(u * 1.66),
      1.43 * fly - 0.296 + 0.23 * s(1.45, 2.62, u) + 0.125 * sin(2.24 * u) + 0.08 * kick,
      0.09 * cos(u * 2.09) - 0.527 * fly + 0.117 * kick,
    );
    pointer0(u, 1.73, -1.46, 1.5, 0.194, 0, 0.057);
    xyz(shade0, sx * unfold * 1.1, -3.16 + (P ? 2.52 : 2.06) * unfold, -1.48);
    shade0.scale.setScalar(1 - 0.45 * unfold);
    shade0.material.opacity = 0.223 * (1 - fly);
    brand.position.x = (P ? -0.94 : 0.092) + (P ? 0.58 : 2.4) * (1 - s(1.88, 2.74, u));
    brand.position.y = (P ? -1.74 : 0.57) - 0.135 * (1 - unfold);
    brand.material.opacity = s(1.96, 2.63, u);
    tagline.position.y = (P ? -3.24 : -1.65) - 0.37 * (1 - out(2.19, 2.94, u));
    tagline.material.opacity = s(2.19, 2.89, u);
  }

  // Day overview. Each square has its own bevel and its own pivot.
  const sunGrid = group(sun),
    sunData = group(sun),
    sFront = group(sunGrid),
    sBack = group(sunGrid);
  const hour = text(sunData, '4', 1.72, -1.64, 0.03, 0, charcoal, 720);
  text(sunData, '小时', 0.427, -0.577, -0.264, 0, charcoal, 640);
  text(sunData, '36', 1.61, 0.83, 0.01, 0, charcoal, 720);
  text(sunData, '分', 0.427, 2.119, -0.249, 0, charcoal, 630);
  text(sunData, '日轮', 0.417, 0.02, 1.376, 0, rust, 640, undefined, 19);
  text(sunData, '今天的电脑用时', 0.471, 0.02, -1.05, 0, '#4a392c', 550, undefined, 6);
  const bar = card(
    sun,
    'd0',
    P ? 7.32 : 13.78,
    0,
    P ? -3.69 : -2.99,
    0,
    [43, 579, 1194, 125],
    0.124,
    '#dfccba',
    0.129,
  );
  const unit = P ? 0.00925 : 0.0111;
  let layoutA = [
    [425, 168, 303, 381, '#ffa783'],
    [737, 168, 309, 268, '#b8cafe'],
    [1055, 168, 182, 268, '#b0ddca'],
    [737, 445, 307, 104, '#ffda8d'],
    [1053, 445, 184, 104, '#bfcee0'],
  ];
  let layoutB = [
    [425, 204, 448, 137],
    [879, 204, 358, 137],
    [425, 347, 400, 92],
    [831, 347, 267, 92],
    [1104, 347, 133, 92],
    [425, 445, 203, 104],
    [634, 445, 203, 104],
    [843, 445, 204, 104],
    [1054, 446, 182, 103],
  ];
  function layouts(p, arr, id) {
    return arr.map(([x, y, w, h, c], i) => {
      let X = (x + w / 2 - 831) * unit,
        Y = (358.5 - y - h / 2) * unit;
      let o = ui(
        p,
        id,
        w * unit,
        X,
        Y,
        0,
        [x, y, w, h],
        (id === 'd0' ? 16 : 12) * unit,
        0.069,
        c || '#e1d4ca',
        0.21,
      );
      return { X, Y, o };
    });
  }
  let tiles = layouts(sFront, layoutA, 'd0'),
    extras = layouts(sBack, layoutB, 'd0x');
  const count = card(
    sBack,
    'd0x',
    264 * unit,
    -274 * unit,
    177 * unit,
    0,
    [425, 162, 264, 37],
    0.067,
    '#e7dcc7',
    0.058,
  );
  const more = pointer(sunGrid, '#a45320', 0.936);
  function day(u) {
    let d = u - 4,
      f = 1 - out(-0.34, 1.448, u),
      look = s(2, 3.88, u) * (1 - s(4.54, 6.22, u));

    xyz(
      sunGrid,
      P ? -0.092 * look : 2.38 - 0.17 * look,
      P ? -0.11 : 0.476,
      0.41 + 0.22 * sin(0.91 * u) + look * 0.36,
    );
    sunGrid.rotation.set(
      -0.052 + 0.091 * sin(0.74 * u),
      -0.238 + 0.19 * s(0, 3.9, u) + 0.138 * s(4, 7.96, u),
      0.08 * cos(0.738 * u) - 0.16 * f,
    );
    sunGrid.scale.setScalar(1 + look * 0.016);
    sunData.position.set(P ? 0 : -4.76, P ? 3.68 : 0.53, 0.03);
    sunData.scale.setScalar(P ? 1.015 : 0.883);
    sunData.rotation.y = 0.062 * sin(0.718 * u);
    bar.position.y = (P ? -3.62 : -2.86) - 0.88 * (1 - out(0.57, 1.77, u));
    bar.scale.setScalar(0.973 + 0.027 * s(1, 2, u));
    bar.rotation.set(0.074, 0, 0.014 * sin(1.23 * u));
    sFront.visible = d < 0.61;
    sBack.visible = d > 0.04;
    tiles.forEach(({ o, X, Y }, i) => {
      let lag = i * 0.232 + 0.12,
        a = spring(u - lag + 0.09),
        expel = s(0.045, 0.31, d - 0.064 * (4 - i)),
        t = u - lag;
      let size = Math.max(0.002, Math.min(1.052, a) * (1 - expel) * (i === 4 ? 1 - 0.127 * press(d) : 1));
      o.visible = size > 0.006;
      o.scale.set(size, size * (1 - 0.04 * Math.exp(-cl(t) * 4) * sin(t * 16)), size);
      xyz(
        o,
        X,
        Y + 0.24 * (1 - cl(a)) + (i < 3 ? 0.61 * expel : 0) + 0.06 * sin(u * 2.06 + i),
        0.15 * cos(u * 2.21 - 0.86 * i) +
          0.277 * (1 - cl(a)) +
          0.33 * expel -
          (i === 4 ? 0.18 * press(d) : 0),
      );
      o.rotation.set(
        (1 - cl(a)) * 0.55,
        0.58 * (1 - cl(a)) - 0.14 * expel,
        0.015 * sin(1.9 * u + i) + 0.19 * (1 - cl(a)),
      );
    });
    extras.forEach(({ o, X, Y }, j) => {
      let lag = 0.238 + (8 - j) * 0.038,
        a = spring(d - lag),
        z = 1 - cl(a),
        size = Math.min(1.021, a);
      o.visible = a > 0.001;
      o.scale.setScalar(size);
      xyz(o, X, Y + 0.12 * z, 0.08 * sin(1.79 * u - j * 0.44) + 0.19 * z);
      o.rotation.set(-0.54 * z, 0.31 * z, 0.032 * z);
    });
    count.scale.setScalar(spring(d - 0.57));
    more(u, 331 * unit, -124 * unit, 4, 0.24, -0.07, 0.018);
  }
  // Seven actual daily rows. The lift follows the chosen day, never the axes.
  const weekName = label(tide, '哪天用时最多？', '潮汐', teal, 3.04);
  const namesW = ['a1', 'a1x', 'a1y'];
  const chart = stack(
    tide,
    namesW,
    P ? 7.53 : 8.88,
    P ? 0 : -2.45,
    P ? 1.42 : -0.689,
    0,
    [43, 295, 795, 506],
    0.226,
    '#a9cbc3',
  );
  const details = stack(
    tide,
    namesW,
    P ? 5.67 : 3.624,
    P ? 0 : 4.51,
    P ? -3.797 : -0.591,
    0,
    P ? [867, 159, 370, 287] : [867, 159, 370, 642],
    0.19,
    '#95beb5',
  );
  const p1 = pointer(chart.g, teal, 0.916),
    p2 = pointer(chart.g, teal, 0.916);
  const crest = group(tide, 0, 0, -4.96);
  for (let i = 0; i < 19; i++) {
    const pts = Array.from({ length: 121 }, (_, j) => {
      let x = (j - 60) * 0.225;
      return v(
        x,
        0.39 * cos(x * 0.62 + i * 0.114) + 0.075 * i + 0.65 * sin(0.633 * x - 0.044 * i),
        i * 0.043,
      );
    });
    line(crest, pts, '#6ab5aa', 0.3);
  }
  const dotRow = group(chart.g);
  const highlight = mesh(dotRow, new T.RingGeometry(0.137, 0.151, 64), flat('#028975', 0.69));
  function week(u) {
    const tap = u < 4.45 ? 3 : 5.5,
      d = u - tap,
      i = u < 3.107 ? 0 : u < 5.607 ? 1 : 2,
      first = 1 - out(-0.33, 1.58, u),
      active = s(3.03, 3.92, u) * (1 - s(4.4, 5.45, u)) + s(5.53, 6.38, u);
    const reaction = rebound(d);
    chart.set(i);
    details.set(i);
    chart.g.rotation.set(
      0.084 + first * 0.23 - 0.126 * s(0, 7, u),
      0.236 * first - 0.119 + 0.138 * s(0, 7, u),
      0.041 * cos(u * 0.8),
    );
    xyz(chart.g, P ? 0 : -2.44, P ? 1.41 : -0.685, 0.28 - 0.094 * press(d) - 0.08 * active);
    chart.g.scale.setScalar((1 - 0.015 * press(d) + 0.007 * reaction) * (P ? 0.994 : 1));
    details.g.rotation.set(
      P ? -0.036 : 0.024,
      -0.58 * first + 0.146 * cos(u * 0.67) + reaction * 0.235,
      0.043 * sin(0.62 * u) - 0.02,
    );
    details.g.scale.setScalar(0.966 * ping(d));
    xyz(
      details.g,
      P ? 0 : 4.57,
      (P ? -3.78 : -0.554) + 0.15 * reaction,
      0.12 + 0.57 * active + 0.422 * reaction,
    );
    crest.rotation.z = 0.079 * sin(u * 0.91);
    crest.position.y = (P ? -9.26 : -5.78) + 0.46 * sin(u * 1.6);
    p1(u, chart.cx(160), chart.cy(666), 3, 0.113, 0.08, 0.39);
    p2(u, chart.cx(160), chart.cy(556), 5.5, 0.113, 0.08, 0.52);
    weekName.position.y = P ? 5.805 : 3.002;
    xyz(dotRow, chart.cx(716), chart.cy(i === 0 ? 720 : i === 1 ? 665 : 556), 0.021);
    highlight.material.opacity = 0.78 * s(0.1, 0.26, d) * (1 - s(0.28, 0.736, d));
    dotRow.scale.setScalar(0.41 + 1.54 * out(0.082, 0.75, d));
  }

  // A small brass satellite travels around the actual dial when the app changes.
  const starName = label(sky, '每个应用用了多久？', '星轨', plum, 3.01);
  const current = ['c2', 'c2x', 'c2y'],
    purpleEdge = '#c9c4e1';
  const apps = stack(sky, current, P ? 5.47 : 4.91, 0, 0, 0, [43, 159, 314, 269], 0.214, purpleEdge);
  const totals = stack(sky, current, P ? 7.64 : 8.41, 0, 0, 0, [386, 159, 851, 289], 0.204, purpleEdge);
  const times = stack(sky, current, P ? 4.65 : 5.14, 0, 0, 0, [709, 459, 526, 266], 0.172, purpleEdge);
  const r = P ? 1.275 : 1.263;
  const dial = stack(sky, current, 2 * r, 0, 0, 0, [422, 460, 268, 268], r - 0.001, '#b6a4db');
  const path = group(dial.g, 0, 0, 0.019);
  mesh(path, new T.TorusGeometry(r + 0.067, 0.018, 8, 180), lit('#dbd0ec', 0.26, 0.22));
  ball(path, 0.124, brass, r + 0.067, 0, 0.04);
  const edge = pointer(apps.g, plum, 0.92),
    chat = pointer(apps.g, plum, 0.92);
  function orbit(u) {
    let tap = u < 4 ? 2.5 : 5.5,
      d = u - tap,
      sel = u < 2.6 ? 0 : u < 5.6 ? 1 : 2;
    let push = press(d),
      kick = rebound(d),
      a = 1 - out(-0.22, 1.15, u);
    let turn = out(2.59, 3.86, u) + out(5.59, 6.86, u),
      follow = s(-0.1, 1.03, d) * (1 - s(1.2, 2.55, d));
    for (const card of [apps, totals, dial, times]) card.set(sel);
    xyz(apps.g, P ? 0 : -4.537, P ? 2.631 : -0.391, 0.24 + 0.198 * sin(1.1 * u) - push * 0.14);
    apps.g.rotation.set(
      0.016 + 0.088 * sin(u * 0.93),
      -0.173 + 0.198 * sin(0.54 * u) + 0.443 * a,
      0.042 * cos(0.92 * u),
    );
    apps.g.scale.setScalar(1 - 0.022 * push + 0.019 * kick);
    xyz(totals.g, P ? 0 : 2.58, P ? -1.418 : 0.694, 0.076 + 0.193 * follow + 0.35 * kick);
    totals.g.rotation.set(
      0.026 + 0.056 * cos(1.01 * u),
      -0.22 * a + 0.069 * cos(0.743 * u) + 0.12 * kick,
      0.021 * sin(u * 0.71),
    );
    totals.g.scale.setScalar(1 + 0.031 * kick);
    xyz(times.g, P ? 1.57 : 4.203, P ? -4.77 : -2.449, 0.11 + 0.16 * follow + 0.24 * rebound(d - 0.108));
    times.g.rotation.set(
      -0.08 * sin(0.74 * u),
      -0.14 * a + 0.098 * cos(0.621 * u) + 0.096 * rebound(d - 0.108),
      -0.021 * sin(0.857 * u),
    );
    xyz(dial.g, P ? -2.55 : -0.131, (P ? -4.76 : -2.442) + 0.1 * kick, 0.194 + 0.44 * kick + 0.26 * follow);
    dial.g.rotation.set(
      0.094 * cos(0.95 * u),
      -0.14 + 0.26 * sin(0.71 * u) + 0.32 * kick,
      0.037 * cos(1.03 * u) - 0.12 * kick,
    );
    dial.g.scale.setScalar(1 - 0.04 * push + 0.068 * kick);
    path.rotation.z = 0.52 - u * 0.826 - turn * 4.9;
    edge(u, apps.cx(167), apps.cy(352), 2.5, 0.11, 0.09, 0.34);
    chat(u, apps.cx(158), apps.cy(402), 5.5, 0.11, 0.09, 0.34);
  }
  // The raised top sheet rocks independently of the paper stack below.
  const journalName = label(book, '刚才在做什么？', '手札', umber, 3.026);
  const paperIds = ['b3', 'b3x', 'b3y'];
  const list = stack(book, paperIds, P ? 7.58 : 6.03, 0, 0, 0, [41, 211, 523, 245], 0.121, '#d1baa4');
  const ledger = group(book),
    sheetWidth = P ? 7.03 : 7.32;
  const topPage = stack(ledger, paperIds, sheetWidth, 0, 0, 0, [585, 223, 663, 440], 0.106, '#dbc5a7');
  const under = [0, 1, 2].map((i) =>
    block(
      ledger,
      sheetWidth,
      (sheetWidth * 440) / 663,
      0.11,
      0.064,
      lit(['#c49469', '#f3dfc5', '#f9edda'][i], 0.03, 0.5),
      0,
      0,
      -0.68 + 0.158 * i,
      0.024,
    ),
  );
  const bookShade = shade(
    ledger,
    sheetWidth,
    sheetWidth * 0.662,
    0.17,
    0.24,
    0.2,
    0.04,
    -0.25,
    -0.82,
    '#6c4732',
  );
  const pick = pointer(list.g, umber, 0.953),
    choose = pointer(list.g, umber, 0.953);
  function journal(u) {
    let d = u - (u < 4 ? 2.5 : 5.5),
      i = u < 2.607 ? 0 : u < 5.607 ? 1 : 2,
      turn = rebound(d),
      step = s(-0.034, 0.16, d) * (1 - s(0.16, 0.57, d)),
      a = 1 - out(-0.33, 1.33, u);
    list.set(i);
    topPage.set(i);
    xyz(list.g, P ? 0 : -4.037, P ? 2.23 : -0.499, 0.093 + 0.145 * cos(0.984 * u) - 0.134 * press(d));
    list.g.rotation.set(0.114 * cos(u * 0.8), 0.26 * a - 0.102 + 0.12 * sin(0.69 * u), 0.031 * cos(0.98 * u));
    list.g.scale.setScalar(1 - 0.027 * press(d) + 0.033 * turn);
    xyz(
      ledger,
      P ? 0 : 3.011,
      (P ? -2.826 : -0.565) + 0.127 * turn,
      0.087 + 0.143 * sin(u * 1.02) + 0.11 * turn,
    );
    ledger.rotation.set(
      0.01 + 0.09 * cos(u * 0.97),
      -0.51 * a + 0.094 * cos(u * 0.779),
      -0.032 * cos(u * 0.884),
    );
    topPage.g.rotation.set(0.035 * turn, -0.117 * step - 0.057 * turn, -0.054 * turn);
    topPage.g.position.z = 0.114 + 0.475 * step + 0.261 * turn;
    under.forEach((sheet, j) => {
      let k = 3 - j;
      sheet.rotation.z = -0.027 * k - 0.046 * rebound(d - j * 0.034);
      sheet.position.x = 0.047 * k;
      sheet.position.y = -0.041 * k + 0.076 * rebound(d - 0.023 * j);
    });
    pick(u, list.cx(304), list.cy(360), 2.5, 0.111, 0.095, 0.341);
    choose(u, list.cx(278), list.cy(424), 5.5, 0.111, 0.095, 0.341);
  }

  // All four panels are parallel, with a common pivot and constant depth order.
  // Center coordinates compensate for perspective before settling into the grid.
  const fan = group(gallery);
  const all = ['d0', 'a0', 'c0', 'b0'].map((id) =>
    ui(fan, id, 6.8, 0, 0, 0, null, 0.182, 0.075, '#b8a98d', 0.245),
  );
  const spreadCursor = pointer(fan, whisky, 1.052);
  const motto = text(
    gallery,
    '同一天，四种视角',
    P ? 0.713 : 0.777,
    0,
    2.78,
    0.2,
    charcoal,
    680,
    undefined,
    4,
  );
  const tags = ['日轮', '潮汐', '星轨', '手札'].map((name, i) =>
    text(gallery, name, P ? 0.421 : 0.374, 0, 0, 0.1, [rust, teal, plum, umber][i], 650, undefined, 22),
  );
  function four(u) {
    const arrival = 1 - out(-0.28, 1.176, u),
      pop = rebound(u - 2),
      still = 1 - s(2.06, 3.164, u),
      tilt = s(0.04, 1.47, u);
    fan.rotation.set(
      0.21 * arrival + 0.138 * still,
      -0.52 * arrival + 0.208 * cos(u * 1.54) * still,
      -0.31 * arrival + 0.052 * still,
    );
    xyz(fan, 0, 0, -0.18 * press(u - 2) + 0.132 * pop);
    fan.scale.setScalar(1 - 0.041 * still - 0.049 * press(u - 2) + 0.028 * pop);
    all.forEach((o, j) => {
      const a = j - 1.5,
        depth = -1.47 + 0.64 * j,
        fix = (15 - depth) / 15,
        delay = 0.056 * (3 - j);
      const velocity = s(2.076 + delay, 3.028 + delay, u),
        springBack = rebound(u - 2.929 - delay);
      const dx = P ? ((j % 2) - 0.5) * 4.054 : a * 3.82,
        dy = P ? (j < 2 ? 2.32 : -2.11) : -0.005;
      const mx = a * (P ? 0.637 : 1.728) * (0.64 + 0.36 * tilt);
      const my = (P ? 0.01 : -0.47) - Math.abs(a) * 0.296 + 0.14 * a + 0.068 * sin(2.62 * u + j * 0.64);
      const x = mix(mx, dx, velocity) + 0.061 * springBack * Math.sign(dx);
      const y = mix(my, dy, velocity) + 0.166 * springBack;
      const width = mix(P ? 5.54 : 7.49, P ? 3.738 : 3.568, velocity);
      xyz(o, x * fix, y * fix, depth);
      o.scale.setScalar(((fix * width) / 6.8) * (1 + 0.037 * springBack));
      o.rotation.set(
        0,
        0,
        (-a * (P ? 0.231 : 0.145) * (0.18 + 0.82 * tilt) + 0.25 * arrival) * (1 - velocity) +
          0.018 * springBack,
      );
      const tag = tags[j],
        q = s(2.814 + delay, 3.369 + delay, u);
      xyz(tag, dx, dy - (P ? 1.77 : 1.94) - 0.246 * (1 - q), 0);
      tag.material.opacity = q;
    });
    spreadCursor(u, P ? 1.55 : 2.3, P ? -0.433 : -0.84, 2, 0.573, 0.091, 0.07);
    motto.position.y = (P ? 5.42 : 3.143) + 0.38 * (1 - out(0.16, 0.972, u));
    motto.material.opacity = s(0.36, 0.966, u);
    return gallery;
  }
  function audit() {
    let narrow = Infinity,
      minimumGutter = Infinity,
      margin = Infinity,
      clear = 0,
      n = 0,
      allMargin = Infinity;
    for (let i = 0; i < 360; i++)
      for (let k of [-0.005, 0, 0.005]) {
        const u = Math.max(0, i / 60 + k);
        cam.rotation.set(0, 0, 0);
        xyz(cam, 0, 0, 15);
        four(u);
        gallery.updateMatrixWorld(true);
        cam.updateMatrixWorld(true);
        let bounds = all.map((o) => {
          let b = new T.Box3();
          for (let m of o.children.slice(0, 2)) {
            m.geometry.computeBoundingBox();
            b.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrix));
          }
          let slab = b.clone().applyMatrix4(o.matrix);
          let screen = b
            .clone()
            .applyMatrix4(o.matrixWorld)
            .applyMatrix4(cam.matrixWorldInverse)
            .applyMatrix4(cam.projectionMatrix);
          return { slab, screen };
        });
        for (let j = 0; j < 3; j++)
          narrow = Math.min(narrow, bounds[j + 1].slab.min.z - bounds[j].slab.max.z);
        if (u >= 0.71 && u <= 5.4) {
          for (let { screen: b } of bounds)
            allMargin = Math.min(
              allMargin,
              (1 + Math.min(b.min.x, -b.max.x)) * (P ? 540 : 960),
              (1 + Math.min(b.min.y, -b.max.y)) * (P ? 960 : 540),
            );
        }
        if (u >= 3.4 && u <= 5.36 && k === 0) {
          clear++;
          for (let j = 0; j < 4; j++) {
            let a = bounds[j].screen;
            margin = Math.min(
              margin,
              (1 + Math.min(a.min.x, -a.max.x)) * (P ? 540 : 960),
              (1 + Math.min(a.min.y, -a.max.y)) * (P ? 960 : 540),
            );
            for (let k = j + 1; k < 4; k++) {
              let b = bounds[k].screen;
              minimumGutter = Math.min(
                minimumGutter,
                Math.max((b.min.x - a.max.x) * (P ? 540 : 960), (a.min.y - b.max.y) * (P ? 960 : 540)),
              );
            }
          }
        }
        n++;
      }
    if (allMargin < 27 || narrow < 0.18 || minimumGutter < 10 || margin < 32 || clear < 78)
      throw Error(JSON.stringify({ n, narrow, minimumGutter, margin, clear }));
    return {
      allMargin,
      portrait: P,
      positions: n,
      frames: 360,
      depthClearance: narrow,
      fullyOpenFrames: clear,
      minimumGutterPx: minimumGutter,
      marginPx: margin,
    };
  }

  // A brass shackle drops into its seat. The scene never reads a real account.
  const safe = secure,
    pad = group(safe);
  const case1 = block(pad, 2.65, 1.93, 0.36, 0.24, ink, 0, -0.49, 0, 0.09);
  block(pad, 2.61, 1.91, 0.345, 0.08, brass, 0, -0.49, -0.31, 0.05);
  const clasp = group(pad, 0, 0.14, -0.16);
  const pts = [v(-0.881, -0.24, 0), v(-0.881, 0.721, 0)];
  for (let i = 0; i <= 48; i++)
    pts.push(v(-0.881 * cos((pi * i) / 48), 0.81 + 0.881 * sin((pi * i) / 48), 0));
  pts.push(v(0.881, 0.72, 0), v(0.881, -0.24, 0));
  tube(clasp, pts, 0.144, brass, 144, 16);
  const key = group(pad, 0, -0.44, 0.054);
  ball(key, 0.205, brass, 0, 0.119);
  block(key, 0.159, 0.46, 0.075, 0.043, brass, 0, -0.174, 0, 0.019);
  const shadow2 = shade(safe, 2.7, 0.32, 0.13, 0.24, 0.21, 0, -1.51, -1);
  const legend = text(
    safe,
    '使用记录保存在本机',
    P ? 0.651 : 0.74,
    0,
    P ? -2.02 : -2.32,
    0,
    '#211e1a',
    700,
    undefined,
    7,
  );
  function privacy(u) {
    const rise = 1 - out(-0.39, 0.54, u),
      land = s(0.247, 0.507, u),
      release = rebound(u - 0.415);
    xyz(pad, 0, (P ? 0.88 : 0.286) + rise * 0.71 - 0.126 * release, 0);
    pad.rotation.set(
      -0.21 * rise - 0.09 + 0.044 * cos(4 * u),
      0.347 - 0.214 * u + 0.75 * rise,
      0.167 * rise + 0.04 * release,
    );
    pad.scale.setScalar((P ? 1.37 : 1.012) * (1 - 0.57 * rise - 0.036 * release));
    clasp.position.y = 0.071 + 0.704 * (1 - land) + 0.193 * release;
    key.rotation.z = -pi * 0.45 * (1 - s(0.414, 0.846, u));
    xyz(shadow2, 0, P ? -1.357 : -1.417, -1);
    shadow2.material.opacity = 0.247 * (1 - rise);
    legend.material.opacity = s(-0.28, 0.41, u);
    legend.position.y = (P ? -2.348 : -2.264) - 0.738 * rise;
  }
  // Draw the five approved signature paths at constant arc length, including the underline.
  const lockup = group(finale, 0, P ? 0.781 : 0.628, 0.057),
    nameWidth = P ? 7.13 : 9.54;
  const inkCanvas = canvas(2592, 720, () => {}),
    sign = art(lockup, inkCanvas, nameWidth);
  const chunks = letters.flatMap((d) =>
    d
      .slice(1)
      .split('M')
      .map((part) => {
        let line = 'M' + part,
          measure = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        measure.setAttribute('d', line);
        return { stroke: new Path2D(line), length: measure.getTotalLength() };
      }),
  );
  const fullLength = chunks.reduce((n, part) => n + part.length, 0);
  const phrase = text(
    finale,
    '看见时间的去向',
    P ? 0.511 : 0.542,
    0,
    P ? -1.341 : -1.433,
    0,
    '#4d3e2c',
    570,
    undefined,
    21,
  );
  let lastPage = -1;
  function close(u) {
    let pen = s(0.29, 2.174, u),
      moon = spring(u - 0.393),
      lift = 1 - out(-0.191, 1.05, u);
    lockup.rotation.set(0.13 * lift, -0.29 * lift, -0.056 * lift);
    lockup.position.z = -1.04 * lift + 0.031 * sin((u * pi) / 2);
    phrase.position.y = (P ? -1.341 : -1.433) - 0.324 * (1 - out(1.53, 2.54, u));
    phrase.material.opacity = s(1.54, 2.57, u);
    if (pen === 1 && lastPage === 1) return;
    lastPage = pen;
    let c = inkCanvas.getContext('2d');
    c.clearRect(0, 0, 2592, 720);
    c.save();
    c.scale(4, 4);
    c.strokeStyle = '#101012';
    c.lineCap = c.lineJoin = 'round';
    c.save();
    c.translate(0, 18);
    c.scale(1.32, 1.32);
    c.lineWidth = 5.2;
    c.stroke(new Path2D(cat[0]));
    c.lineWidth = 3.5;
    c.stroke(new Path2D(cat[1]));
    c.translate(54, 11);
    c.scale(moon, moon);
    c.translate(-54, -11);
    c.fillStyle = '#e3a02c';
    c.fill(new Path2D(cat[2]), 'evenodd');
    c.restore();
    c.translate(395, 90);
    c.rotate(-pi / 36);
    c.translate(-240, -70);
    c.lineWidth = 6.1;
    let mark = pen * fullLength;
    for (const item of chunks) {
      if (mark <= 0.001) break;
      if (mark + 1e-3 < item.length) c.setLineDash([mark, item.length + 4]);
      c.stroke(item.stroke);
      mark -= item.length;
    }
    c.restore();
    sign.material.map.needsUpdate = true;
  }

  // A single continuous side-to-side tracking shot. Between actions the camera settles.
  const drawBoards = [opening, day, week, orbit, journal, four, privacy, close];
  function draw(t) {
    base(t);
    let pressTimes = [8, 15, 17.5, 22.5, 25.5, 30.5, 33.5],
      focus = 0;
    for (let tap of pressTimes) {
      let d = t - tap;
      focus += s(-1.19, -0.09, d) * (1 - s(0.12, 1.26, d));
    }
    cam.position.z -= focus * (P ? 0.431 : 0.32);
    for (let j = 0; j < boards.length; j++) {
      let start = poses[j],
        u = t - start,
        end = poses[j + 1],
        q = boards[j];
      q.visible = u > -0.66 && t < end + 0.66;
      if (!q.visible) continue;
      const arrive = j ? 1 - s(-0.595, j === 6 ? 0.482 : 0.71, u) : 0;
      const leave = j === 7 ? 0 : s(-0.595, j === 5 ? 0.482 : 0.71, t - end);
      let shift = arrive - leave;
      xyz(q, shift * (P ? 10.26 : 16.74), 0.68 * shift, -0.145 * Math.abs(shift));
      q.rotation.set(0.038 * shift, 0.317 * shift, 0.075 * shift);
      q.scale.setScalar(1 - 0.089 * Math.abs(shift));
      drawBoards[j](u);
    }
    return scene;
  }
  return {
    draw,
    blur(t) {
      return poses.slice(1, -1).some((k) => Math.abs(t - k) < 0.52) || t < 0.49
        ? 5
        : [1.5, 4.5, 5, 8, 8.5, 9, 15, 17.5, 22.5, 25.5, 30.5, 33.5, 38, 39, 42.5, 44.62].some(
              (k) => Math.abs(t - k) < 0.36,
            )
          ? 3
          : 1;
    },
    audit,
  };
}
