import * as T from 'three';
export async function init({ key, w, h, cat, letters, preview }) {
  const pi = Math.PI,
    tau = pi * 2,
    cos = Math.cos,
    sin = Math.sin,
    mix = (a, b, f) => a + (b - a) * f,
    cl = (x) => Math.max(0, Math.min(1, x)),
    s = (a, b, x) => 0.5 - 0.5 * cos(pi * cl((x - a) / (b - a))),
    out = (a, b, x) => 1 - (1 - cl((x - a) / (b - a))) ** 4,
    snap = (a, b, x) => {
      let u = cl((x - a) / (b - a));
      return 1 - Math.exp(-u * 7.5) * (cos(u * 9) + 0.3 * sin(u * 9));
    },
    ramp = (a, b, x) => cl((x - a) / (b - a)) ** 3;
  let seed = 61771;
  const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const renderer = new T.WebGLRenderer({
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setSize(w, h);
  const portrait = h > w,
    F = 15,
    cam = new T.PerspectiveCamera((2 * Math.atan((portrait ? 8 : 4.5) / F) * 180) / pi, w / h, 0.04, 160);
  cam.position.z = F;
  const master = document.createElement('canvas');
  master.width = w;
  master.height = h;
  const mc = master.getContext('2d', { alpha: false });
  const img = {};
  await Promise.all(
    ['d0', 'a0', 'a1', 'c0', 'b0', 'b3x', 'c2', 'c2x', 'd0x', 'a1x', 'b3', 'a1y', 'c2y', 'b3y'].map(
      async (key) => {
        let im = new Image();
        im.src = '/' + key + '.png';
        await im.decode();
        img[key] = im;
      },
    ),
  );
  const v = (x, y, z) => new T.Vector3(x, y, z),
    xyz = (q, x = 0, y = 0, z = 0) => {
      q.position.set(x, y, z);
      return q;
    },
    add = (p, m, x = 0, y = 0, z = 0) => {
      p.add(m);
      return xyz(m, x, y, z);
    },
    group = (p, ...a) => add(p, new T.Group(), ...a),
    lit = (color, metalness = 0, roughness = 0.48) =>
      new T.MeshStandardMaterial({ color, roughness, metalness }),
    flat = (color, opacity = 1) =>
      new T.MeshBasicMaterial({
        color,
        transparent: opacity < 1,
        opacity,
        side: T.DoubleSide,
        depthWrite: opacity === 1,
      }),
    mesh = (p, geo, mat, ...a) => add(p, new T.Mesh(geo, mat), ...a),
    plane = (p, w, h, mat, ...a) => mesh(p, new T.PlaneGeometry(w, h), mat, ...a);
  function canvas(W, H, paint) {
    let can = document.createElement('canvas');
    can.width = W;
    can.height = H;
    let c = can.getContext('2d');
    paint(c, W, H);
    return can;
  }
  function tex(can) {
    let tx = new T.CanvasTexture(can);
    tx.colorSpace = T.SRGBColorSpace;
    tx.anisotropy = 8;
    return tx;
  }
  function art(p, can, W, x = 0, y = 0, z = 0, blend = false) {
    let mat = new T.MeshBasicMaterial({
      map: tex(can),
      transparent: true,
      side: T.FrontSide,
      depthWrite: false,
      blending: blend ? T.AdditiveBlending : T.NormalBlending,
    });
    return plane(p, W, (W * can.height) / can.width, mat, x, y, z);
  }
  const typeface = '"Segoe UI","Microsoft YaHei UI",sans-serif';
  function text(p, str, size, x, y, z, color = '#161515', weight = 650, family = typeface, spacing = 0) {
    let H = 172,
      style = weight + ' 100px ' + family,
      cnv = document.createElement('canvas'),
      c = cnv.getContext('2d');
    c.font = style;
    c.letterSpacing = spacing + 'px';
    let W = Math.ceil(c.measureText(str).width) + 40;
    return art(
      p,
      canvas(W, H, (c) => {
        c.font = style;
        c.letterSpacing = spacing + 'px';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = color;
        c.fillText(str, W / 2 + spacing / 2, H / 2);
      }),
      W * 0.01 * size,
      x,
      y,
      z,
    );
  }
  function word(parent, W, x, y, z, light = false, signOnly = false) {
    let c = canvas(2592, 720, (c) => {
      c.scale(4, 4);
      c.strokeStyle = light ? '#fff' : '#101012';
      c.lineCap = c.lineJoin = 'round';
      if (!signOnly) {
        c.save();
        c.translate(0, 18);
        c.scale(1.32, 1.32);
        c.lineWidth = 5.2;
        c.stroke(new Path2D(cat[0]));
        c.lineWidth = 3.5;
        c.stroke(new Path2D(cat[1]));
        c.fillStyle = '#E3A02C';
        c.fill(new Path2D(cat[2]), 'evenodd');
        c.restore();
      }
      c.translate(395, 90);
      c.rotate(-pi / 36);
      c.translate(-240, -70);
      c.lineWidth = 6.1;
      for (let d of letters) c.stroke(new Path2D(d));
    });
    return art(parent, c, W, x, y, z);
  }
  function rounded(w, h, r) {
    let a = w / 2,
      b = h / 2,
      k = 0.55228475 * r;
    r = Math.min(r, a, b);
    let s = new T.Shape();
    s.moveTo(a - r, b);
    s.lineTo(-a + r, b);
    s.bezierCurveTo(-a + r - k, b, -a, b - r + k, -a, b - r);
    s.lineTo(-a, -b + r);
    s.bezierCurveTo(-a, -b + r - k, -a + r - k, -b, -a + r, -b);
    s.lineTo(a - r, -b);
    s.bezierCurveTo(a - r + k, -b, a, -b + r - k, a, -b + r);
    s.lineTo(a, b - r);
    s.bezierCurveTo(a, b - r + k, a - r + k, b, a - r, b);
    return s;
  }
  function block(p, W, H, R, D, mat, x = 0, y = 0, z = 0, bev = 0.03) {
    const g = new T.ExtrudeGeometry(rounded(W - 2 * bev, H - 2 * bev, Math.max(0.001, R - bev)), {
      depth: D,
      bevelEnabled: true,
      bevelSegments: 6,
      bevelSize: bev,
      bevelThickness: bev,
      curveSegments: 15,
    });
    g.translate(0, 0, -D - bev);
    return mesh(p, g, mat, x, y, z);
  }
  function shade(p, W, H, R, blur, opacity = 1, x = 0, y = 0, z = 0, col = '#00112e') {
    let m = 1100 / (W + blur * 4);
    let im = canvas(Math.round((W + blur * 4) * m), Math.round((H + blur * 4) * m), (c, w, h) => {
      c.fillStyle = col;
      c.filter = 'blur(' + blur * m + 'px)';
      c.beginPath();
      c.roundRect(blur * 2 * m, blur * 2 * m, W * m, H * m, R * m);
      c.fill();
    });
    const a = art(p, im, W + blur * 4, x, y, z);
    a.material.opacity = opacity;
    return a;
  }
  function ui(p, id, W, x, y, z, rect = null, R = 0.18, th = 0.064, edge = '#948c82', shadow = 0) {
    let q = group(p, x, y, z),
      [u, b, k, j] = rect || [0, 0, 1280, 820],
      H = (W * j) / k;
    let can = canvas(k * 2, j * 2, (c) =>
      c.drawImage(img[id], u * 2, b * 2, k * 2, j * 2, 0, 0, k * 2, j * 2),
    );
    let g = new T.ShapeGeometry(rounded(W, H, R), 24);
    let pos = g.attributes.position,
      uv = g.attributes.uv;
    for (let n = 0; n < pos.count; n++) uv.setXY(n, pos.getX(n) / W + 0.5, pos.getY(n) / H + 0.5);
    mesh(q, g, new T.MeshBasicMaterial({ map: tex(can) }));
    if (th) block(q, W + 0.024, H + 0.024, R + 0.012, th, lit(edge, 0.32, 0.35), 0, 0, -0.005, 0.024);
    if (shadow) shade(q, W, H, R, 0.22, shadow, 0.03, -0.19, -th - 0.07);
    return q;
  }
  function line(p, pts, col, op = 1) {
    return add(
      p,
      new T.Line(
        new T.BufferGeometry().setFromPoints(pts),
        new T.LineBasicMaterial({ color: col, opacity: op, transparent: true, depthWrite: false }),
      ),
    );
  }
  function tube(p, pts, r, mat, n = 150, m = 10) {
    return mesh(p, new T.TubeGeometry(new T.CatmullRomCurve3(pts), n, r, m, false), mat);
  }
  function ball(p, r, mat, x = 0, y = 0, z = 0) {
    return mesh(p, new T.SphereGeometry(r, 28, 20), mat, x, y, z);
  }
  function glow(p, r, col, x, y, z, opacity = 1) {
    let c = canvas(320, 320, (c) => {
      let g = c.createRadialGradient(160, 160, 0, 160, 160, 160);
      for (let [k, v] of [
        [0, 'ff'],
        [0.05, 'cd'],
        [0.18, '55'],
        [0.5, '16'],
        [1, '00'],
      ])
        g.addColorStop(k, '#ffffff' + v);
      c.fillStyle = g;
      c.fillRect(0, 0, 320, 320);
    });
    let m = new T.SpriteMaterial({
      map: tex(c),
      color: col,
      blending: T.AdditiveBlending,
      opacity,
      transparent: true,
      depthWrite: false,
    });
    let b = add(p, new T.Sprite(m), x, y, z);
    b.scale.set(r, r, 1);
    return b;
  }
  const env = tex(
    canvas(1024, 512, (c, w, h) => {
      c.fillStyle = '#32343c';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffffff';
      c.fillRect(0, 30, 1024, 74);
      c.fillRect(124, 80, 85, 312);
      c.fillRect(628, 100, 180, 172);
      c.fillRect(0, 344, 1024, 26);
      c.fillStyle = '#a0a6ab';
      c.fillRect(0, 390, 1024, 122);
      c.fillStyle = '#777775';
      c.fillRect(30, 0, 45, 470);
    }),
  );
  env.mapping = T.EquirectangularReflectionMapping;
  function stage(palette, studio = false) {
    let scene = new T.Scene();
    scene.background = tex(
      canvas(portrait ? 1080 : 1920, portrait ? 1920 : 1080, (c, w, h) => {
        let g = c.createRadialGradient(0.49 * w, 0.33 * h, 2, 0.5 * w, 0.47 * h, 0.59 * Math.max(w, h));
        for (let i = 0; i < palette.length; i++) g.addColorStop(i / (palette.length - 1), palette[i]);
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        let d = c.getImageData(0, 0, w, h);
        for (let i = 0; i < d.data.length; i += 4) {
          let k = (rand() - 0.5) * 3;
          for (let j = 0; j < 3; j++) d.data[i + j] += k;
        }
        c.putImageData(d, 0, 0);
      }),
    );
    if (studio) {
      scene.environment = env;
      scene.environmentIntensity = 0.84;
      add(scene, new T.HemisphereLight('#fffdf6', '#9e9fab', 0.74));
      add(scene, new T.DirectionalLight('#fffaf2', 2.35), 4, 7, 6);
      add(scene, new T.DirectionalLight('#ffedd6', 2), -7, 2, -3);
    }
    return scene;
  }
  function ticks(p, r, n, c, d = 0.09, l = 0.23, b = 0.014) {
    let m = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), c, n),
      q = new T.Object3D();
    for (let i = 0; i < n; i++) {
      let a = (i / n) * tau;
      let len = i % 5 ? d : l;
      q.rotation.z = a;
      q.position.set(-(r - len / 2) * sin(a), (r - len / 2) * cos(a), 0);
      q.scale.set(i % 5 ? b : b * 1.75, len, b);
      q.updateMatrix();
      m.setMatrixAt(i, q.matrix);
    }
    p.add(m);
    return m;
  }
  function circle(p, r, col, z = 0, op = 0.65) {
    let a = line(
      p,
      Array.from({ length: 241 }, (_, i) => v(r * cos((tau * i) / 240), r * sin((tau * i) / 240), 0)),
      col,
      op,
    );
    a.position.z = z;
    return a;
  }
  const kit = {
    portrait,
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
  };

  const make = (await import('./studio.js')).default;
  const direct = make(kit);

  window.audit = direct.audit;
  window.shot = (t, quality) => {
    let N = preview ? 1 : direct.blur(t);
    for (let i = 0; i < N; i++) {
      let at = Math.max(0, t - (((N - 1) * 0.5 - i) / N) * 0.012);
      cam.rotation.set(0, 0, 0);
      xyz(cam, 0, 0, F);
      const scene = direct.draw(at);
      renderer.render(scene, cam);
      mc.globalAlpha = 1 / (i + 1);
      mc.drawImage(renderer.domElement, 0, 0);
    }
    mc.globalAlpha = 1;
    if (renderer.getContext().isContextLost()) throw Error('WebGL context lost');
    return master.toDataURL('image/jpeg', quality).split(',')[1];
  };
}
