// Meter-scale coastal district. The JSON stores a repeatable plan, not triangle soup.
const coastDefaults = {
  种子: 713,
  楼栋: 9,
  棕榈密度: 1,
  车辆: 9,
  湿度: 0.92,
  太阳高度: 6,
  太阳方位: -23,
  雾量: 1,
  画质: "高",
  楼高: 1,
};
function coastConfig(input) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("街区需要参数对象");
  const bounds = {
    种子: [0, 2147483647, true],
    楼栋: [3, 12, true],
    棕榈密度: [0.25, 1.6],
    车辆: [0, 18, true],
    湿度: [0, 1],
    太阳高度: [1, 55],
    太阳方位: [-85, 85],
    雾量: [0.15, 2],
    楼高: [0.6, 1.6],
  };
  for (const [key, v] of Object.entries(input)) {
    if (key === "画质" && ["高", "标准"].includes(v)) continue;
    const b = bounds[key];
    if (
      !Array.isArray(b) ||
      !Number.isFinite(v) ||
      v < b[0] ||
      v > b[1] ||
      (b[2] && !Number.isInteger(v))
    )
      throw Error("无效街区参数：" + key);
  }
  return { ...coastDefaults, ...input };
}
function coastRandom(seed) {
  let n = seed >>> 0;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}
function verifyCoast(scene) {
  const recipe = coastScene(scene.街区);
  if (
    scene.刚体?.length !== recipe.刚体.length ||
    scene.刚体.some((b, i) => {
      const src = recipe.刚体[i];
      return (
        src.名称 !== b.名称 ||
        JSON.stringify(src.起点) !== JSON.stringify(b.起点) ||
        JSON.stringify(src.尺寸) !== JSON.stringify(b.尺寸)
      );
    }) ||
    ["地格", "模型", "实例", "步骤", "规则", "容器", "材料"].some(
      (k) => scene[k]?.length,
    )
  )
    throw Error("街区建筑由参数生成，请通过街区配置修改布局");
}
function coastScene(input = {}) {
  const cfg = coastConfig(input),
    rnd = coastRandom(cfg.种子),
    blocks = [];
  let z = 6;
  for (let i = 0; i < cfg.楼栋; i++) {
    const w = 16 + Math.floor(rnd() * 8),
      levels = Math.round(
        (i === 0 ? 4 : i === 1 ? 7 : 3 + rnd() * 9) * cfg.楼高,
      );
    blocks.push({
      名称: "海景楼 " + (i + 1),
      起点: [11, z - w],
      尺寸: [13, w, 5 + 3 * levels],
    });
    z -= w + (i % 3 === 0 ? 9 : 3);
  }
  return {
    名称: "暮湾大道",
    街区: cfg,
    材料: [],
    模型: [],
    地格: [],
    实例: [],
    容器: [],
    规则: [],
    步骤: [],
    刚体: blocks,
    材质: [],
    界面: {
      标题: "暮湾大道",
      提示: "WASD 漫游 · 1–3 机位 · B 测速 · H 隐藏",
      位置: "左下",
      字号: 12,
      显示计时: false,
      允许采集: false,
    },
  };
}
const coastAdd = (a, b, k = 1) => [
  a[0] + k * b[0],
  a[1] + k * b[1],
  a[2] + k * b[2],
];
const coastCross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const coastUnit = (a) => {
  const d = Math.hypot(...a) || 1;
  return a.map((v) => v / d);
};
function cityGeometry(scene) {
  const cfg = coastConfig(scene.街区),
    rnd = coastRandom(cfg.种子),
    pi = Math.PI,
    cos = Math.cos,
    sin = Math.sin;
  const add = coastAdd,
    unit = coastUnit,
    cross = coastCross,
    up = [0, 1, 0];
  let data = new Float32Array(1048576),
    offset = 0;
  const styles = new Map(scene.材质.map((v) => [v.名称, v]));
  const finish = (key, base) =>
    styles.has(key) && styles.get(key).底色
      ? parseInt(styles.get(key).底色.slice(1), 16)
      : base;
  // Vertex: position, flat normal, sRGB, material ID. Geometry is batched by pass.
  function vertex(a, n, c, k) {
    if (offset + 10 > data.length) {
      const next = new Float32Array(data.length * 2);
      next.set(data);
      data = next;
    }
    data[offset++] = a[0];
    data[offset++] = a[1];
    data[offset++] = a[2];
    data[offset++] = n[0];
    data[offset++] = n[1];
    data[offset++] = n[2];
    data[offset++] = (c >> 16) / 255;
    data[offset++] = ((c >> 8) & 255) / 255;
    data[offset++] = (c & 255) / 255;
    data[offset++] = k;
  }
  function quad(a, b, c, d, col, k = 0, normal) {
    const n = normal ?? unit(cross(add(b, a, -1), add(d, a, -1)));
    vertex(a, n, col, k);
    vertex(b, n, col, k);
    vertex(c, n, col, k);
    if (c !== d) {
      vertex(a, n, col, k);
      vertex(c, n, col, k);
      vertex(d, n, col, k);
    }
  }
  function box(x, y, z, w, h, d, col, k = 0) {
    const a = x - w / 2,
      b = x + w / 2,
      l = z - d / 2,
      r = z + d / 2,
      t = y + h;
    const A = [a, y, l],
      B = [b, y, l],
      C = [b, y, r],
      D = [a, y, r],
      E = [a, t, l],
      F = [b, t, l],
      G = [b, t, r],
      H = [a, t, r];
    quad(A, D, H, E, col, k);
    quad(B, F, G, C, col, k);
    quad(A, E, F, B, col, k);
    quad(C, G, H, D, col, k);
    quad(E, H, G, F, col, k);
    if (y > 0.2) quad(A, B, C, D, col, k);
  }
  function tube(a, b, r, s, col, k = 0, num = 7) {
    const v = unit(add(b, a, -1)),
      u = unit(cross(v, Math.abs(v[1]) > 0.88 ? [1, 0, 0] : up)),
      w = cross(u, v);
    let c, d;
    for (let i = 0; i <= num; i++) {
      const t = (2 * pi * i) / num,
        dir = add(
          u.map((x) => x * cos(t)),
          w,
          sin(t),
        );
      const p = add(a, dir, r),
        q = add(b, dir, s);
      if (i) quad(c, p, q, d, col, k);
      c = p;
      d = q;
    }
  }
  const lamps = [];
  const steel = 0x343941,
    stone = 0xb7aca3,
    cream = 0xf2dfcb,
    hot = 0xffb461,
    pink = finish("霓虹", 0xff416c);
  // Material IDs: 1 asphalt 2 sea 3 glazing 4 emissive 5 foliage 6 curb 7 paint 8 tower 9 auto 10 concrete.
  const planes = () => offset / 10;
  function plane(x, x1, z, z1, y, col, k) {
    quad([x, y, z], [x, y, z1], [x1, y, z1], [x1, y, z], col, k, up);
  }
  plane(-9, 11, -520, 170, 0, finish("路面", 0x32323d), 1);
  plane(-1300, -15, -1500, 1400, -1, finish("海水", 0x1b6374), 2);
  const groundEnd = planes();
  plane(-9, 11, -520, 170, -0.032, 0x292e33, 0);
  box(-12, 0.0, -175, 6, 0.2, 690, stone, 10);
  box(9.75, 0, -175, 4.5, 0.19, 690, stone, 10);
  for (const x of [-8.88, 7.55]) box(x, 0, -175, 0.27, 0.235, 690, 0xd0c6af, 6);
  for (const x of [-8.5, 7.15, -0.58, -0.39])
    plane(
      x,
      x + 0.09,
      -350,
      120,
      0.012,
      x < 0 && x > -1 ? 0xf6b330 : 0xf5eee0,
      7,
    );
  for (let z = -290; z < 98; z += 8)
    for (const x of [-4.45, 3.5])
      plane(x, x + 0.12, z, z + 3, 0.012, 0xeeeadd, 7);
  for (const z of [-17, -95, -172])
    for (let i = -8; i < 7; i++)
      plane(i, i + 0.52, z, z + 3.7, 0.016, 0xe4e5d9, 7);
  box(-14.9, -1, -178, 0.42, 1.55, 690, 0xd1c6b6);
  for (let z = -270; z < 86; z += 3.6)
    box(-14.91, 0.54, z, 0.08, 0.72, 0.08, steel);
  for (const y of [0.83, 1.26]) box(-14.91, y, -110, 0.09, 0.06, 410, steel);
  const cars = Array.from({ length: cfg.车辆 }, (_, i) => [
    [5.83, -6.62, 1.55, -2.67][i % 4],
    i === 0 ? 3 : i === 1 ? -4 : -3 - i * 9 - coastRandom(i + cfg.种子)() * 6,
    [0xb3152b, 0xc3d4dc, 0x172936, 0xe5c184, 0x263844][i % 5],
    i % 2 === 0 ? -1 : 1,
  ]);
  const groundDetails = planes();
  function palm(x, z, h, lean) {
    const far = Math.abs(z) > 60,
      steps = far ? 4 : 11,
      a = rnd() * 6.28;
    let p = [x + 0.38 * sin(a), 0.12, z + 0.55 * sin(a)];
    for (let i = 1; i <= steps; i++) {
      const t = i / steps,
        q = [
          x + lean * t * t + 0.38 * sin(4 * t + a),
          0.16 + h * t,
          z + 0.55 * sin(a + 2 * t),
        ];
      tube(
        p,
        q,
        0.23 - 0.111 * t,
        0.215 - 0.113 * t,
        i % 2 ? 0x785744 : 0x8f6751,
        11,
        far ? 5 : 9,
      );
      p = q;
    }
    const count = far ? 11 : 19;
    for (let i = 0; i < count; i++) {
      const ang = i * 2.4 + rnd() * 0.48,
        along = [cos(ang), 0, sin(ang)],
        across = [-sin(ang), 0, cos(ang)],
        level = i / count,
        L = (2.9 + rnd() * 1.9) * (1 - level * 0.39),
        rise = 2.5 + level * 4,
        fall = 5.6 - level * 2.45 + rnd() * 0.45;
      const point = (t) => add(add(p, along, t * L), up, t * (rise - fall * t));
      const leaf = [0x31452a, 0x456128, 0x576728, 0x263924, 0x698337][i % 5];
      const parts = far ? 6 : 12;
      for (let j = 0; j < parts; j++) {
        const t = j / parts,
          b = point(t),
          c = point((j + 1) / parts),
          width = 0.52 * Math.pow(sin((t + 0.5 / parts) * pi), 0.65);
        for (const side of [-1, 1]) {
          const edge = (pt, w) =>
            add(
              add(add(pt, along, w * 0.45), up, -w * (0.3 + rnd() * 0.5)),
              across,
              w * side,
            );
          const a = edge(b, width * 0.68),
            d = edge(c, width * 0.67);
          quad(b, c, d, a, leaf, 5);
          if (!far) {
            for (let f = 0; f < 3; f++) {
              const st = t + f / parts / 3,
                root = point(st),
                tip = edge(root, width * (1.05 + rnd() * 0.45));
              quad(root, point(st + 0.026), tip, tip, leaf, 5);
            }
          }
        }
      }
    }
  }
  for (const side of [-1, 1])
    for (let z = 35; z > -201; z -= (10 + rnd() * 6) / cfg.棕榈密度) {
      const x = side < 0 ? -10.3 - rnd() * 2 : 8.45;
      if (Math.abs(z + 16) < 3 || Math.abs(z - 4) < 3) continue;
      palm(x, z, 7 + rnd() * 6, side * (rnd() * 2 - 1));
    }
  palm(-10.2, 3, 10.9, 1.2);
  palm(8.55, 2, 10.4, -0.45);
  for (let z = 28; z > -220; z -= 23) {
    for (const side of [-1, 1]) {
      const x = side < 0 ? -9.3 : 7.91,
        l = x - side * 2;
      tube([x, 0.2, z], [x, 6.3, z], 0.103, 0.054, steel);
      tube([x, 6.28, z], [x - side * 0.45, 6.9, z], 0.06, 0.05, steel);
      tube([x - side * 0.45, 6.9, z], [l, 7.1, z], 0.052, 0.043, steel);
      lamps.push([[l, 6.97, z], 0xffba6c, 1.36]);
      box(l, 7.02, z, 0.84, 0.15, 0.36, steel);
      box(l, 6.99, z, 0.72, 0.065, 0.31, 0xffdd99, 4);
      box(x, 0.2, z, 0.26, 0.55, 0.26, steel);
    }
  }
  function hotel(block, i) {
    const [x, z] = block.起点,
      [depth, w, h] = block.尺寸,
      c = z + w / 2,
      m = x + depth / 2;
    const color = finish(
      block.名称,
      [0xf8c29e, 0xb3e1d8, 0xf4dcbb, 0xedd6bd, 0xe5f8fe][i % 5],
    );
    const light = i % 2 ? 0x43e8ee : pink;
    box(m, 0.15, c, depth, h, w, color, 10);
    const floors = Math.floor((h - 5) / 3);
    for (let j = 0; j < floors; j++) {
      const y = 4.65 + 3 * j;
      box(x - 0.14, y, c, 0.32, 2.48, w - 0.7, 0x41627a, 3);
      box(m, y, z + w + 0.024, depth - 0.7, 2.46, 0.08, 0x4c667a, 3);
      box(x - 0.55, y - 0.26, c, 1.57, 0.26, w + 0.5, cream);
      box(m, y - 0.26, z + w + 0.31, depth + 0.4, 0.26, 0.93, cream);
      if (i % 2 === 1 || j < 2) {
        box(x - 1.23, y + 0.69, c, 0.057, 0.055, w, steel);
        box(x - 1.23, y + 0.15, c, 0.033, 0.033, w, steel);
      }
      if (j === 0 || j === floors - 1)
        box(x - 1.346, y - 0.158, c, 0.024, 0.068, w + 0.42, light, 4);
    }
    for (let q = 0.51; q < w; q += 2.3) {
      box(x - 0.295, 4.5, z + q, 0.21, h - 4.4, 0.14, cream);
      if (i < 4) box(x - 1.23, 4.39, z + q, 0.042, 3 * floors, 0.04, steel);
    }
    for (let q = 0.56; q < depth; q += 2.1)
      box(x + q, 4.48, z + w + 0.12, 0.17, h - 4.5, 0.22, color);
    box(m, h - 0.25, c, depth + 0.67, 0.51, w + 1, cream);
    box(m + 2, h, c, 6, 1.8, w * 0.48, 0xa7aaa0);
    box(x - 0.11, 0.2, c, 0.33, 3.73, w - 0.33, 0x252937, 3);
    box(x - 1, 3.61, c, 2.55, 0.41, w + 0.45, color);
    box(x - 2.28, 3.72, c, 0.06, 0.108, w + 0.45, light, 4);
    for (let t = z + 0.24; t < z + w; t += 3.5) {
      box(x - 1.62, 0.17, t, 0.43, 3.46, 0.44, color);
      box(x - 0.38, 0.19, t, 0.11, 3.46, 0.11, steel);
      box(x - 1.3, 3.57, t + 1, 0.86, 0.09, 0.22, hot, 4);
    }
    if (i < 6) {
      box(x - 0.83, 5, z + w - 0.92, 1.55, 8, 0.49, 0x273347);
      box(x - 1.63, 5, z + w - 0.91, 0.05, 8, 0.53, light, 4);
      neon(x - 0.88, 12.17, z + w - 0.65, i % 2 ? "LUNA" : "VISTA", light);
    }
  }
  function neon(x, y, z, txt, col) {
    const strokes = {
      V: "00 14 20",
      I: "00 20|10 14|04 24",
      S: "20 00 02 22 24 04",
      T: "00 20|10 14",
      A: "04 10 24|03 23",
      L: "00 04 24",
      U: "00 04 24 20",
      N: "04 00 24 20",
    };
    for (const char of txt) {
      for (const line of strokes[char].split("|")) {
        let last;
        for (const s of line.split(" ")) {
          const p = [x + (+s[0] - 1) * 0.365, y - s[1] * 0.28, z];
          if (last) tube(last, p, 0.051, 0.051, col, 4, 5);
          last = p;
        }
      }
      y -= 1.49;
    }
  }
  scene.刚体.forEach(hotel);
  // Far city and the opposite shore.
  for (let i = 0; i < 135; i++) {
    const x = -79 + rnd() * 299,
      z = -270 - rnd() * 190,
      h = 16 + rnd() ** 2 * 120,
      w = 8 + rnd() * 18;
    box(x, -2, z, w, h, w * 0.86, 0x58677b, 8);
    if (i % 3 === 0) box(x, h - 2, z, w * 0.68, 4, w * 0.62, 0x586b7c, 8);
  }
  for (let i = 0; i < 48; i++)
    box(
      38 + rnd() * 100,
      0,
      110 - rnd() * 355,
      17,
      22 + rnd() ** 2 * 90,
      16,
      0x96a7ad,
      8,
    );
  for (let i = 0; i < 30; i++)
    box(
      -220 - rnd() * 230,
      -1,
      -295 + rnd() * 310,
      15,
      10 + rnd() ** 2 * 61,
      18,
      0x77929a,
      8,
    );
  function car(x, z, col, front) {
    const p = (u, y, v) => [x + front * u, y, z + front * v];
    const cube = (u, y, v, w, h, d, c, k = 0) =>
      box(...p(u, y, v), w, h, d, c, k);
    // Longitudinal sections through a coupe, from rear bumper to bonnet.
    const profile = [
      [-2.31, 0.76, 0.68, 0.72],
      [-2.24, 0.92, 0.82, 0.85],
      [-1.85, 0.989, 0.88, 0.92],
      [-1.49, 0.99, 0.9, 0.98],
      [-0.88, 0.974, 0.89, 1.32],
      [-0.54, 0.96, 0.9, 1.41],
      [0.33, 0.96, 0.89, 1.41],
      [1.12, 0.995, 0.855, 0.93],
      [1.58, 0.998, 0.82, 0.84],
      [2.14, 0.96, 0.71, 0.75],
      [2.31, 0.84, 0.6, 0.63],
    ];
    let prev;
    for (const [v, w, b, h] of profile) {
      const s = [
        [0, 0.17],
        [w * 0.92, 0.18],
        [w, 0.37],
        [w, b - 0.09],
        [w * 0.925, b],
        [w * 0.85, b + 0.016],
        [w * 0.68, h - 0.04],
        [w * 0.53, h],
        [0, h],
      ];
      if (prev)
        for (const side of [-1, 1])
          for (let i = 0; i < s.length - 1; i++) {
            const point = (a, j, d) => p(a[j][0] * side, a[j][1], d);
            const glass =
              v >= -0.88 &&
              v <= 1.12 &&
              (i === 5 || (i > 5 && (v === 1.12 || v === -0.88)));
            quad(
              point(s, i, v),
              point(prev.s, i, prev.v),
              point(prev.s, i + 1, prev.v),
              point(s, i + 1, v),
              glass ? 0x203244 : i === 0 ? 0x15141a : col,
              glass ? 3 : 9,
            );
          }
      prev = { s, v };
    }
    // Lens trim, grille, air intakes, sills and bumper details.
    cube(0, 0.24, -2.33, 1.64, 0.16, 0.045, 0x101218);
    cube(0, 0.58, -2.332, 1.66, 0.117, 0.036, 0x310d18);
    cube(0, 0.637, -2.356, 1.46, 0.016, 0.012, 0xfe1120, 4);
    cube(0, 0.415, -2.342, 0.58, 0.19, 0.032, 0x121322);
    cube(0, 0.441, -2.365, 0.407, 0.116, 0.017, 0xe1d6ac);
    cube(0, 0.544, -1.45, 1.61, 0.44, 0.145, col, 9);
    cube(0, 0.765, -2.15, 1.69, 0.04, 0.28, col, 9);
    cube(0, 0.505, 2.32, 1.61, 0.13, 0.029, 0x1a1d23);
    for (let j = -5; j <= 5; j++)
      cube(j * 0.098, 0.26, 2.35, 0.018, 0.19, 0.016, 0x63656c, 9);
    for (const u of [-1, 1]) {
      cube(0.65 * u, 0.285, 2.325, 0.29, 0.135, 0.045, 0x101119);
      cube(u * 0.56, 0.61, -2.36, 0.464, 0.045, 0.03, 0xfb1722, 4);
      cube(u * 0.977, 0.177, 0, 0.063, 0.066, 2.22, 0x151a21);
      cube(0.617 * u, 0.24, -2.367, 0.187, 0.075, 0.042, 0x939eac, 9);
      cube(0.617 * u, 0.255, -2.39, 0.157, 0.045, 0.018, 0x08090b);
      tube(
        p(u * 0.847, 0.879, 0.929),
        p(u * 0.664, 1.38, 0.353),
        0.036,
        0.045,
        col,
        9,
      );
      tube(
        p(u * 0.837, 0.875, -1.258),
        p(u * 0.656, 1.354, -0.554),
        0.038,
        0.061,
        col,
        9,
      );
      tube(
        p(u * 0.878, 0.919, -1.26),
        p(u * 0.878, 0.873, 0.948),
        0.017,
        0.016,
        0x959b9b,
        9,
      );
    }
    cube(0, 0.18, -2.27, 1.6, 0.53, 0.09, col, 9);
    cube(0, 0.17, 2.26, 1.74, 0.44, 0.09, col, 9);
    cube(0, 0.26, 2.32, 1.24, 0.19, 0.04, 0x181925);
    cube(0, 0.47, -2.33, 0.48, 0.15, 0.015, 0xeee9d8);
    for (const side of [-1, 1]) {
      lamps.push(
        [p(side * 0.58, 0.59, -2.41), 0xff1324, 0.56],
        [p(side * 0.642, 0.545, 2.4), 0xffe2ae, 0.77],
      );
      cube(side * 0.58, 0.575, -2.363, 0.48, 0.019, 0.03, 0xff1d20, 4);
      cube(side * 0.642, 0.53, 2.354, 0.39, 0.041, 0.05, 0xffebb9, 4);
      cube(side * 1.008, 0.89, 0.63, 0.235, 0.14, 0.22, col, 9);
      cube(side * 0.967, 0.74, -0.29, 0.025, 0.042, 0.18, 0xaea99c);
      tube(
        p(side * 0.831, 0.86, -0.18),
        p(side * 0.658, 1.38, -0.19),
        0.046,
        0.039,
        steel,
      );
      for (const d of [-1.43, 1.47]) {
        const axle = (u) => p(side * u, 0.37, d);
        tube(axle(0.737), axle(1.026), 0.37, 0.37, 0x11121a, 0, 16);
        tube(axle(1.027), axle(1.032), 0.366, 0.02, 0x191922, 0, 20);
        tube(axle(1.034), axle(1.036), 0.267, 0.246, 0xb3b0a4, 9, 20);
        for (let i = 0; i < 9; i++) {
          const a = (2 * pi * i) / 9;
          tube(
            axle(1.04),
            add(axle(1.04), [0, cos(a), sin(a)], 0.24),
            0.034,
            0.016,
            0xa6a7a6,
            9,
            4,
          );
        }
      }
    }
  }
  for (const args of cars) car(...args);
  for (const z of [-16, -98]) {
    tube([7.8, 0.22, z], [7.8, 6.13, z], 0.12, 0.09, steel);
    tube([7.8, 6.1, z], [-2, 6.1, z], 0.1, 0.07, steel);
    for (const x of [1.5, 5.2]) {
      lamps.push([[x, 5.86, z + 0.22], 0xff2311, 0.84]);
      box(x, 4.95, z, 0.4, 1.15, 0.3, 0x252632);
      for (let i = 0; i < 3; i++)
        box(
          x,
          5.06 + 0.34 * i,
          z + 0.16,
          0.205,
          0.23,
          0.055,
          i === 2 ? 0xff3325 : 0x232933,
          i === 2 ? 4 : 0,
        );
    }
  }
  // Seafront seating and planting beds use a separate RNG so adding props never shifts a building.
  const greenery = coastRandom(cfg.种子 + 33);
  for (let z = 23; z > -158; z -= 17) {
    const x = -13.2;
    for (const t of [-0.79, 0.79]) {
      box(x, 0.2, z + t, 0.46, 0.41, 0.077, steel);
      box(x + 0.26, 0.5, z + t, 0.053, 0.69, 0.077, steel);
    }
    for (let t = 0; t < 4; t++) {
      box(x - 0.24 + t * 0.129, 0.61, z, 0.107, 0.052, 2.2, 0x9d6137);
      box(x + 0.257, 0.751 + t * 0.12, z, 0.06, 0.096, 2.2, 0x90512d);
    }
    box(8.56, 0.19, z, 0.97, 0.49, 2.65, 0x957966, 10);
    box(8.56, 0.68, z, 1.06, 0.092, 2.75, cream);
    for (let i = 0; i < 64; i++) {
      const a = greenery() * 6.28,
        p = [8.56, 0.77, z + greenery() * 2.33 - 1.16],
        q = add(p, [cos(a), 0.8 + greenery(), sin(a)], 0.55);
      quad(
        p,
        add(p, [0.21 * cos(a + 1), 0.066, 0.21 * sin(a + 1)]),
        q,
        q,
        i % 3 ? 0x354a25 : 0x657b36,
        5,
      );
    }
  }
  const glowStart = planes();
  for (const [p, c, r] of lamps)
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ])
      vertex(p, [u, v, r], c, 12);
  return {
    cars,
    data: data.slice(0, offset),
    groundEnd,
    groundDetails,
    glowStart,
    count: planes(),
  };
}
export {
  verifyCoast,
  coastScene,
  coastConfig,
  coastRandom,
  cityGeometry,
  coastAdd,
  coastUnit,
  coastCross,
};
