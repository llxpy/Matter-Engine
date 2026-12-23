import { precisionParts, cableLoop } from "./precision.mjs";
// Bay 07. Local coordinates are across the door, height above slab, depth inside.
// Boxes also populate the coarse occupancy field sampled by the indoor shader.
function workshop({ box, tube, vertex, lamps, random, finish, power }) {
  const P = (x, y, d) => [11 + d, 0.2 + y, 13.5 + x],
    pi = Math.PI,
    { cos, sin } = Math;
  const iron = 0x45494c,
    zinc = 0x9aa5a2,
    black = 0x202328,
    green = finish("工柜", 0x36615e),
    red = 0xa53c24,
    ochre = 0xe5a438,
    white = 0xe0dbc3,
    wood = 0x985831;
  const cement = 15,
    paint = 16,
    metal = 17,
    timber = 18,
    rubber = 19,
    lit = 20;
  const volume = new Uint8Array(256 * 128 * 256);
  const clamp = (v, n) => Math.max(0, Math.min(Math.round(v * 24), n));
  function B(x, y, d, w, h, l, c, k = paint) {
    box(...P(x, y, d), l, h, w, c, k);
    if (k === lit) return;
    const a = clamp(x + 5.33 - w / 2, 256),
      b = clamp(x + 5.33 + w / 2, 256);
    const top = clamp(y + 0.35 + h, 128),
      end = clamp(d + 1 + l / 2, 256);
    for (let z = clamp(d + 1 - l / 2, 256); z < end; z++)
      for (let j = clamp(y + 0.35, 128); j < top; j++) {
        const o = (z * 128 + j) * 256;
        volume.fill(255, o + a, o + b);
      }
  }
  const T = (a, b, r, c, k = metal, n = 12, r2 = r) =>
    tube(P(...a), P(...b), r, r2, c, k, n);
  function disc(x, y, z, r, c, k = metal, n = 24) {
    T([x, y, z], [x, y, z - 0.001], r, c, k, n, 0);
  }
  function wire(fn, r, c, k = rubber, segments = 26) {
    let a = fn(0);
    for (let i = 1; i <= segments; i++) {
      const b = fn(i / segments);
      T(a, b, r, c, k, 7);
      a = b;
    }
  }
  function hoop(x, y, z, r, thick, c, k = metal) {
    wire(
      (t) => [x + r * cos(t * pi * 2), y + r * sin(t * pi * 2), z],
      thick,
      c,
      k,
      40,
    );
  }
  function can(x, y, z, r, h, c, k = paint) {
    T([x, y, z], [x, y + h, z], r, c, k, 32);
    T([x, y + h, z], [x, y + h + 0.0005, z], r, c, k, 32, 0);
    for (const v of [0.012, 0.965])
      T(
        [x, y + h * v, z],
        [x, y + h * (v + 0.024), z],
        r * 1.025,
        zinc,
        metal,
        32,
      );
  }
  // UV for a flat decal uses the otherwise unused vertex colour channels.
  function sign(x, y, z, w, h, id, flat = false) {
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ])
      vertex(
        P(
          x + w * (u - 0.5),
          flat ? y : y - h * v,
          z + (flat ? (v - 0.5) * h : 0),
        ),
        flat ? [0, 1, 0] : [-1, 0, 0],
        u * 0xff0000 + v * 0xff00 + id,
        21,
      );
  }
  function bolt(x, y, z, r = 0.016) {
    T([x, y, z], [x, y, z - r * 0.75], r, zinc, metal, 6);
    disc(x, y, z - r * 0.75, r, zinc, metal, 6);
    B(x, y - 0.0016, z - r * 0.84, r * 1.31, 0.0032, 0.002, black, rubber);
  }
  function sheet(x, y, z, w, h, c, k = paint) {
    B(x, y, z, w, h, 0.07, c, k);
    for (const s of [-1, 1])
      for (const v of [0.045, h - 0.045])
        bolt(x + s * (w / 2 - 0.045), y + v, z - 0.036);
  }
  // A service apron and slatted fences close the gap between neighbouring buildings.
  box(192, -0.23, 30, 362, 0.34, 746, 0x605c56, 10);
  for (const side of [-1, 1]) {
    B(side * 8.68, 0, 0.98, 8.008, 2.37, 0.154, 0x436165);
    for (let j = 0; j < 48; j++)
      B(
        side * (4.82 + j * 0.165),
        0,
        0.875,
        0.061,
        2.39,
        0.086,
        0x687571,
        metal,
      );
    for (let j = 0; j < 5; j++)
      B(side * (4.82 + j * 1.9), 0, 0.795, 0.127, 2.53, 0.154, iron);
  }
  // Reinforced shell, saw-cut slab, shutter tracks, structural steel and service pipes.
  B(0, -0.17, 3.7, 9.6, 0.17, 7.8, 0x858580, cement);
  B(0, 0, 7.52, 9.6, 4.65, 0.24, 0xa7a294, cement);
  B(0, 0, 7.394, 9.46, 1.49, 0.024, 0x3b6869, cement);
  B(0, 1.49, 7.39, 9.46, 0.046, 0.026, ochre);
  B(0, 4.55, 3.65, 9.7, 0.2, 7.96, iron, metal);
  for (const s of [-1, 1]) {
    B(s * 4.69, 0, 3.7, 0.22, 4.6, 7.6, 0x9a9b8e, cement);
    B(s * 4.568, 0, 3.7, 0.04, 1.5, 7.6, 0x3a6361, cement);
    B(s * 4.56, 1.49, 3.7, 0.03, 0.056, 7.6, ochre);
    B(s * 4.04, 0, 0.05, 1.21, 4.6, 0.23, iron);
    B(s * 3.45, 0, 0, 0.17, 3.83, 0.32, ochre, 22);
    B(s * 3.55, 0, -0.15, 0.073, 3.86, 0.1, zinc, metal);
    for (let i = 0; i < 10; i++) bolt(3.55 * s, 0.17 + i * 0.37, -0.21, 0.023);
    for (let j = 0; j < 6; j++) {
      const d = 0.15 + j * 1.412;
      B(s * 4.44, 0, d, 0.17, 4.57, 0.24, iron, metal);
      B(s * 4.34, 0, d, 0.055, 4.54, 0.34, zinc, metal);
      T([s * 4.34, 3.02, d], [s * 3.04, 4.25, d], 0.092, iron, metal, 6);
      if (s > 0) {
        B(0, 4.24, d, 9.1, 0.22, 0.09, iron, metal);
        B(0, 4.21, d, 9.1, 0.059, 0.255, zinc, metal);
      }
    }
    for (let j = 0; j < 3; j++) {
      const x = s * (3.13 + 0.33 * j),
        r = 0.061 + j * 0.024;
      T([x, 3.88, -0.13], [x, 3.88, 7.41], r, [red, zinc, iron][j], paint, 20);
      for (let i = 0; i < 6; i++)
        T(
          [x, 3.88, 0.13 + i * 1.412],
          [x, 3.88, 0.22 + i * 1.412],
          r + 0.024,
          zinc,
          metal,
          18,
        );
    }
    B(s * 2.09, 0.003, 3.1, 0.083, 0.002, 6.1, ochre, 23);
  }
  for (let i = 0; i < 54; i++)
    B(-4.54 + i * 0.171, 4.494, 3.69, 0.078, 0.058, 7.98, 0x777570, metal);
  for (let j = 0; j < 7; j++)
    B(0, 3.51 + j * 0.159, -0.04, 9.4, 0.153, 0.19, 0x455653);
  sign(0, 4.49, -0.152, 3.61, 0.79, 0);
  for (let j = 0; j < 6; j++)
    B(0, 3.02 + j * 0.091, 0.098, 6.88, 0.082, 0.064, 0x7d8482, metal);
  B(0, 2.993, 0.086, 6.8, 0.052, 0.08, black, rubber);
  for (let j = 0; j < 5; j++) {
    const d = 0.8 + j * 1.48;
    wire(
      (t) => [
        -4.26 + 8.55 * t,
        4.09 - (0.43 + 0.14 * sin(j)) * sin(t * pi),
        d + 0.16 * sin(3 * t),
      ],
      0.018,
      black,
    );
  }
  for (const [x, d] of [
    [-2.5, 2.58],
    [1.14, 4.48],
    [-0.18, 6.24],
  ]) {
    const y = d > 6 ? 2.418 : 3.23;
    for (const s of [-1, 1])
      T([x + s * 0.68, y, d], [x + s * 0.68, 4.5, d], 0.008, black);
    B(x, y, d, 1.72, 0.095, 0.34, iron, metal);
    for (const s of [-1, 1])
      B(
        x,
        y - 0.034,
        d + s * 0.085,
        1.62,
        0.045,
        0.056,
        d > 6 ? 0xffac58 : 0xb1ecff,
        d > 6 && power === 0 ? metal : lit,
      );
    if (d < 6 || power > 0)
      lamps.push([P(x, y - 0.052, d), d > 6 ? 0xffb461 : 0xa3e5ff, 0.63]);
  }
  // Service wall, conduits, radial extractor and mesh guard.
  for (let i = 0; i < 5; i++) {
    const y = 3.39 + i * 0.145;
    T([-4.5, y, 7.17], [4.5, y, 7.17], 0.043, i === 1 ? red : zinc, metal);
    for (let j = 0; j < 8; j++)
      B(j * 1.2 - 4.18, y - 0.064, 7.17, 0.054, 0.125, 0.134, iron, metal);
  }
  sheet(-3.33, 2.02, 7.308, 1.32, 1.31, iron);
  disc(-3.33, 2.68, 7.245, 0.588, black, rubber, 48);
  for (let i = 0; i < 8; i++) {
    const a = (pi * i) / 4;
    T(
      [-3.33 + 0.11 * cos(a), 2.68 + 0.11 * sin(a), 7.225],
      [-3.33 + 0.455 * cos(a + 0.39), 2.68 + 0.455 * sin(a + 0.39), 7.22],
      0.054,
      0x747772,
      metal,
      9,
      0.103,
    );
    T(
      [-3.33, 2.68, 7.134],
      [-3.33 + 0.59 * cos(a), 2.68 + 0.59 * sin(a), 7.134],
      0.009,
      zinc,
    );
  }
  for (let j = 0; j < 10; j++)
    hoop(-3.33, 2.68, 7.144, 0.145 + j * 0.05, 0.008, j === 9 ? zinc : iron);
  disc(-3.33, 2.68, 7.106, 0.109, red);
  sign(-0.47, 3.32, 7.354, 2.91, 0.635, 0);
  sign(1.43, 3.29, 7.36, 0.62, 0.72, 1);
  for (const x of [-2.41, 1.98]) {
    for (let j = 0; j < 3; j++)
      T([x + j * 0.078, 0.04, 7.24], [x + j * 0.078, 3.38, 7.24], 0.023, zinc);
    sheet(x + 0.065, 1.61, 7.115, 0.391, 0.62, green);
    sign(x + 0.065, 2.135, 7.074, 0.27, 0.314, 1);
  }
  // Workbench, timber grain, powder-coated drawers and perforated backboard.
  B(-0.27, 0.015, 6.72, 3.92, 0.841, 1.127, iron);
  for (const side of [-1, 1]) {
    const x = -0.27 + side * 1.37;
    B(x, 0, 6.62, 1.06, 0.941, 1.16, side < 0 ? red : green);
    for (let j = 0; j < 5; j++) {
      const y = 0.078 + j * 0.166;
      B(x, y, 6.02, 0.975, 0.153, 0.083, side < 0 ? 0xb5442d : green);
      B(x, y + 0.086, 5.968, 0.88, 0.033, 0.039, zinc, metal);
      B(x, y + 0.055, 5.975, 0.85, 0.031, 0.021, black, rubber);
      sign(x - 0.346, y + 0.049, 5.974, 0.163, 0.04, 5);
    }
  }
  for (let j = 0; j < 4; j++)
    B(-0.27, 0.942, 6.025 + j * 0.368, 4.04, 0.09, 0.365, wood, timber);
  B(-0.27, 0.931, 5.839, 4.06, 0.088, 0.02, zinc, metal);
  for (let i = 0; i < 16; i++) bolt(-2.16 + 0.25 * i, 0.976, 5.828, 0.012);
  sheet(-0.23, 1.119, 7.278, 3.61, 1.312, 0x414a48, 24);
  for (let i = 0; i < 13; i++) {
    const x = -1.886 + i * 0.103,
      l = 0.389 - 0.016 * i;
    T([x, 2.257, 7.165], [x, 2.315, 7.238], 0.011, zinc);
    hoop(x, 2.246, 7.158, 0.035, 0.008, zinc);
    T([x, 2.216, 7.154], [x, 2.246 - l, 7.154], 0.019, zinc, metal, 8, 0.013);
    for (const s of [-1, 1])
      T([x, 2.25 - l, 7.154], [x + s * 0.025, 2.198 - l, 7.154], 0.014, zinc);
  }
  for (let i = 0; i < 7; i++) {
    const x = 0.033 + i * 0.096;
    T([x, 1.925, 7.136], [x, 2.25, 7.136], 0.009, zinc);
    T(
      [x, 2.128, 7.136],
      [x, 2.29, 7.136],
      0.029,
      i % 3 ? red : ochre,
      rubber,
      14,
    );
  }
  B(0.335, 2.091, 7.141, 0.754, 0.045, 0.134, zinc, metal);
  // Reserve the outside diameter, not just the centreline, for every bundle.
  const rx = 0.116,
    ry = 0.376,
    cable = 0.013,
    peg = 0.015,
    pegY = 2.27;
  const pitch = 2 * (rx + cable) + 0.02;
  const centerY = pegY + peg + cable - ry;
  for (let j = -1; j <= 1; j++) {
    const x = 1.156 + j * pitch;
    for (let i = 0; i < 4; i++) {
      const depth = 7.022 + i * (2 * cable + 0.001);
      cableLoop(
        vertex,
        P(x, centerY, depth),
        rx,
        ry,
        cable,
        j === 0 ? 0xd35a25 : black,
        rubber,
      );
    }
    T([x, pegY, 7.26], [x, pegY, 6.936], peg, zinc);
    disc(x, pegY, 6.936, peg, zinc);
  }
  // Bench motor: cast feet, fins, split housing, rings and axial vent grille.
  const { lathe, bevel, socket } = precisionParts(vertex, P);
  const mx = -0.47,
    my = 1.36;
  const shell = (rows, c = green, k = 25, steps = 144) =>
    lathe(mx, my, rows, c, k, steps);
  for (const s of [-1, 1]) {
    const x = mx + 0.191 * s;
    bevel(x, 1.032, 6.5, 0.153, 0.052, 0.683, 0.012, green);
    bevel(x, 1.076, 6.503, 0.105, 0.202, 0.424, 0.022, green);
    for (const d of [6.215, 6.775]) {
      can(x, 1.084, d, 0.033, 0.005, 0x514633, 26);
      T([x, 1.089, d], [x, 1.113, d], 0.023, zinc, 26, 6);
      T([x, 1.113, d], [x, 1.117, d], 0.023, zinc, 26, 6, 0.019);
      T([x, 1.117, d], [x, 1.1171, d], 0.019, zinc, 26, 6, 0);
    }
  }
  // A dark recessed fan behind the dished guard, with rolled wire hoops.
  shell(
    [
      [6.272, 0, 1],
      [6.272, 0.24, 1],
      [6.29, 0.25],
      [6.83, 0.25],
      [6.865, 0.247],
      [6.876, 0.226],
      [6.876, 0, 1],
    ],
    green,
  );
  shell(
    [
      [6.265, 0, 1],
      [6.265, 0.225, 1],
    ],
    0x121517,
    19,
  );
  for (let i = 0; i < 9; i++) {
    const a = (i * 2 * pi) / 9;
    T(
      [mx + 0.033 * cos(a), my + 0.033 * sin(a), 6.21],
      [mx + 0.17 * cos(a + 0.51), my + 0.17 * sin(a + 0.51), 6.23],
      0.014,
      0x353b3c,
      17,
      14,
      0.034,
    );
  }
  for (let i = 0; i < 13; i++) {
    const z = 6.315 + 0.039 * i;
    shell(
      [
        [z - 0.008, 0.247, 1],
        [z - 0.006, 0.275],
        [z - 0.005, 0.282],
        [z - 0.003, 0.285],
        [z + 0.003, 0.285],
        [z + 0.005, 0.282],
        [z + 0.006, 0.275],
        [z + 0.009, 0.247, 1],
      ],
      green,
      25,
      100,
    );
  }
  shell([
    [6.181, 0.206, 1],
    [6.145, 0.21],
    [6.133, 0.216],
    [6.129, 0.222],
    [6.129, 0.253],
    [6.133, 0.265],
    [6.143, 0.273],
    [6.159, 0.277],
    [6.195, 0.277],
    [6.204, 0.273],
    [6.208, 0.265],
    [6.208, 0.245, 1],
  ]);
  shell(
    [
      [6.208, 0.211, 1],
      [6.208, 0.269, 1],
      [6.22, 0.269, 1],
      [6.22, 0.211, 1],
    ],
    0x2e2723,
    19,
  );
  shell([
    [6.218, 0.216, 1],
    [6.218, 0.275],
    [6.222, 0.284],
    [6.229, 0.286],
    [6.247, 0.286],
    [6.255, 0.28],
    [6.257, 0.268],
    [6.271, 0.258],
    [6.29, 0.26],
    [6.302, 0.253],
    [6.303, 0.224, 1],
  ]);
  const loop = (depth, radius, thickness, c, k = 26) => {
    const profile = Array.from({ length: 11 }, (_, i) => [
      depth + thickness * sin((pi * i) / 5),
      radius + thickness * cos((pi * i) / 5),
    ]);
    shell(profile, c, k, Math.max(40, Math.round(620 * radius)));
  };
  for (let i = 0; i < 12; i++) {
    const r = 0.051 + i * 0.0147;
    loop(6.085 + 0.038 * (r / 0.217) ** 2, r, 0.00252, 0x898881);
  }
  loop(6.123, 0.218, 0.006, 0xaba795);
  loop(6.128, 0.258, 0.0014, 0x908775);
  for (let j = 0; j < 12; j++) {
    const a = (j * pi) / 6;
    wire(
      (t) => {
        const r = 0.041 + 0.178 * t;
        return [
          mx + r * cos(a),
          my + r * sin(a),
          6.081 + 0.038 * (r / 0.217) ** 2,
        ];
      },
      0.003,
      0x858784,
      26,
      8,
    );
    socket(mx + 0.241 * cos(a), my + 0.241 * sin(a), 6.128, 0.0126, a + 0.15);
  }
  shell(
    [
      [6.063, 0, 1],
      [6.063, 0.052],
      [6.065, 0.057],
      [6.069, 0.061],
      [6.093, 0.061],
      [6.095, 0.048],
    ],
    green,
  );
  loop(6.061, 0.052, 0.0016, 0xc0b9a3);
  sign(mx, my + 0.015, 6.061, 0.088, 0.03, 3);
  bevel(mx, 1.607, 6.505, 0.306, 0.139, 0.255, 0.022, green);
  bevel(mx, 1.741, 6.505, 0.322, 0.01, 0.267, 0.004, black, 19);
  bevel(mx, 1.75, 6.505, 0.335, 0.03, 0.28, 0.01, green);
  bevel(mx, 1.637, 6.375, 0.228, 0.084, 0.008, 0.003, 0xb4ad8f, 26);
  sign(mx, 1.715, 6.37, 0.181, 0.069, 5);
  for (const s of [-1, 1]) socket(mx + 0.103 * s, 1.678, 6.37, 0.005, 0.17);
  T(
    [mx + 0.147, 1.671, 6.492],
    [mx + 0.194, 1.671, 6.492],
    0.034,
    0xa28350,
    26,
    6,
  );
  for (let j = 0; j < 9; j++)
    T(
      [mx + 0.193 + j * 0.006, 1.671, 6.492],
      [mx + 0.197 + j * 0.006, 1.671, 6.492],
      0.029 - j * 0.001,
      0x282829,
      19,
      24,
    );
  wire(
    (t) => [
      mx + 0.208 + 0.47 * t,
      1.671 - 0.617 * t * t,
      6.492 + 0.086 * sin(t * pi),
    ],
    0.016,
    black,
    rubber,
    48,
  );
  // Test instruments and loose leads resting on the wooden top.
  const meter = 0.3;
  bevel(meter, 1.032, 6.292, 0.302, 0.491, 0.141, 0.027, ochre, 16);
  for (const side of [-1, 1]) {
    for (const y of [1.079, 1.477])
      socket(meter + side * 0.111, y, 6.191, 0.0075, 0.34);
    for (let j = 0; j < 15; j++)
      bevel(
        meter + 0.145 * side,
        1.127 + j * 0.015,
        6.289,
        0.014,
        0.008,
        0.074,
        0.003,
        black,
        19,
        1,
      );
  }
  bevel(meter, 1.057, 6.211, 0.258, 0.442, 0.038, 0.012, 0x293235, rubber);
  sign(meter, 1.47, 6.188, 0.212, 0.102, 2);
  lathe(
    meter,
    1.229,
    [
      [6.159, 0, 1],
      [6.159, 0.072],
      [6.163, 0.08],
      [6.173, 0.082],
      [6.192, 0.082],
    ],
    black,
    19,
    72,
  );
  for (let j = 0; j < 52; j++) {
    const a = (pi * j) / 26;
    T(
      [meter + 0.08 * cos(a), 1.229 + 0.08 * sin(a), 6.162],
      [meter + 0.08 * cos(a), 1.229 + 0.08 * sin(a), 6.183],
      0.0023,
      0x4c4b4b,
      19,
      6,
    );
  }
  for (let i = 0; i < 15; i++) {
    const a = i * 0.385 - 0.98;
    T(
      [meter + 0.094 * cos(a), 1.229 + 0.094 * sin(a), 6.17],
      [meter + 0.111 * cos(a), 1.229 + 0.111 * sin(a), 6.17],
      0.0026,
      white,
    );
  }
  T(
    [meter - 0.046, 1.183, 6.151],
    [meter + 0.046, 1.275, 6.151],
    0.02,
    0x4d504c,
    rubber,
  );
  for (const s of [-1, 1]) {
    const x = meter + s * 0.075,
      c = s < 0 ? black : 0xd33618;
    disc(x, 1.11, 6.182, 0.023, c);
    wire(
      (t) => [
        x + 0.33 * t + 0.24 * sin(2 * pi * t),
        1.046 + 0.064 * (1 - t) ** 6 + 0.008 * s,
        6.175 - 0.272 * sin(pi * t) + 0.092 * t + 0.022 * s,
      ],
      0.007,
      c,
    );
    T([x + 0.33, 1.055, 6.267], [x + 0.353, 1.055, 6.643], 0.017, c, rubber);
    T([x + 0.353, 1.055, 6.643], [x + 0.355, 1.055, 6.743], 0.005, zinc);
  }
  sign(-1.419, 1.035, 6.211, 0.622, 0.54, 4, true);
  for (let i = 0; i < 8; i++) {
    const x = -1.78 + random() * 0.725,
      d = 6.1 + random() * 0.232;
    can(x, 1.037, d, 0.022, 0.016, zinc, metal);
    T([x, 1.054, d], [x, 1.055, d], 0.01, black, rubber, 9, 0);
  }
  for (let i = 0; i < 5; i++) {
    const x = -2.024 + i * 0.21,
      h = 0.254 + 0.193 * random();
    can(x, 1.032, 6.792, 0.087, h, i % 2 ? ochre : red);
    can(x, 1.032 + h, 6.792, 0.062, 0.049, black, rubber);
    sign(
      x,
      1.032 + h - 0.049,
      6.701,
      0.117,
      i % 2 ? 0.042 : 0.106,
      i % 2 ? 5 : 1,
    );
  }
  // A hinged clipboard and a taped inspection card.
  sheet(-1.458, 1.233, 7.137, 0.526, 0.526, wood, timber);
  sign(-1.458, 1.721, 7.091, 0.477, 0.455, 4);
  B(-1.458, 1.698, 7.067, 0.211, 0.057, 0.025, zinc, metal);
  B(-1.458, 1.746, 7.063, 0.167, 0.017, 0.046, black, rubber);
  T([-0.67, 1.87, 7.197], [-0.67, 1.87, 7.084], 0.012, iron);
  for (let i = 0; i < 3; i++)
    hoop(-0.67, 1.697, 7.111 + 0.026 * i, 0.15, 0.012, 0x87361c, rubber);
  B(1.159, 1.032, 6.623, 0.779, 0.354, 0.46, iron);
  B(1.159, 1.375, 6.623, 0.807, 0.054, 0.474, black, rubber);
  for (let i = 0; i < 4; i++) {
    const x = 0.894 + i * 0.175;
    disc(x, 1.169, 6.376, 0.055, black);
    bolt(x, 1.169, 6.359, 0.022);
    B(x, 1.294, 6.38, 0.098, 0.026, 0.03, i % 2 ? 0xf45716 : 0x49fb96, lit);
  }
  sign(1.144, 1.086, 6.383, 0.484, 0.042, 5);
  // Timber shelving, dated cartons, transport cases, stock and taped labels.
  function carton(x, y, d, w, h, l) {
    B(x, y, d, w, h, l, random() > 0.5 ? 0xb58655 : 0xc29463, timber);
    B(x, y, d - l / 2 - 0.003, 0.076, h, 0.009, 0xdfb57d);
    B(x, y + h, d, 0.076, 0.004, l, 0xdfb57d);
    sign(
      x - w * 0.237,
      y + h * 0.725,
      d - l / 2 - 0.01,
      w * 0.329,
      h * 0.27,
      5,
    );
  }
  for (const x of [3.312, -3.372]) {
    for (const s of [-1, 1])
      for (const d of [6.29, 7.134])
        B(x + s * 0.889, 0.01, d, 0.066, 2.93, 0.071, iron, metal);
    for (let j = 0; j < (x > 0 ? 5 : 3); j++) {
      const y = 0.1 + j * 0.632;
      B(x, y, 6.715, 1.906, 0.078, 0.956, red);
      B(x, y + 0.078, 6.715, 1.87, 0.022, 0.892, wood, timber);
      for (let i = 0; i < 3; i++) {
        if (random() < 0.19) continue;
        const x0 = x + (i - 1) * 0.585;
        if (random() < 0.72)
          carton(x0, y + 0.1, 6.632, 0.52, 0.27 + random() * 0.233, 0.613);
        else
          for (let k = 0; k < 3; k++)
            can(
              x0 + (k - 1) * 0.161,
              y + 0.1,
              6.416,
              0.074,
              0.329,
              k === 1 ? red : green,
            );
      }
    }
  }
  for (let i = 0; i < 5; i++) {
    const d = 1.12 + i * 1.052;
    B(-4.012, 0, d, 0.637, 2.233, 0.945, green);
    B(-3.67, 0.044, d, 0.046, 2.151, 0.892, i === 1 ? red : green);
    for (let j = 0; j < 7; j++)
      B(-3.638, 1.832 + j * 0.041, d, 0.027, 0.019, 0.552, black, rubber);
    B(-3.623, 0.917, d - 0.281, 0.055, 0.223, 0.054, zinc, metal);
    for (let j = 0; j < 2; j++)
      B(-3.622, 0.26 + j * 1.277, d + 0.419, 0.055, 0.111, 0.036, zinc, metal);
    const x = 3.42 + (i % 2) * 0.437;
    if (i < 3) {
      can(x, 0, d, 0.342, 0.904, i === 0 ? green : red);
      for (const y of [0.245, 0.661]) can(x, y, d, 0.356, 0.037, iron, metal);
      can(x, 0.905, d + 0.19, 0.05, 0.027, zinc);
    } else carton(x, 0, d, 0.871, 0.635, 0.929);
  }
  for (let j = 0; j < 5; j++)
    wire(
      (t) => [
        -2.6 + 0.48 * cos(t * pi * 2),
        0.024 + j * 0.037,
        4.36 + 0.492 * sin(t * pi * 2),
      ],
      0.021,
      black,
    );
  wire(
    (t) => [-2.12 + t * 1.39, 0.024, 4.36 + 0.96 * sin(t * pi * 1.27)],
    0.021,
    black,
  );
  for (let j = 0; j < 3; j++) {
    const x = 2.43 + 0.442 * j;
    B(x, 0, 4.845, 0.411, 0.063, 0.431, black, rubber);
    T([x, 0.063, 4.845], [x, 0.721, 4.845], 0.177, 0xed591b, paint, 24, 0.03);
    for (const y of [0.31, 0.484])
      T(
        [x, y, 4.845],
        [x, y + 0.093, 4.845],
        0.194 - 0.224 * y,
        white,
        paint,
        24,
        0.174 - 0.224 * y,
      );
  }
  for (let j = 0; j < 32; j++) {
    const x = random() * 5.62 - 2.81,
      d = random() * 5.4;
    if (j % 6 === 0) sign(x, 0.006, d, 0.22, 0.317, 4, true);
    else
      B(
        x,
        0.002,
        d,
        0.019 + random() * 0.079,
        0.006,
        0.024 + random() * 0.094,
        random() > 0.5 ? 0x53473a : 0x8c7156,
        rubber,
      );
  }
  return volume;
}
// A local atlas keeps equipment markings readable even in the offline player.
function workshopLabels() {
  const atlas = document.createElement("canvas");
  atlas.width = 1024;
  atlas.height = 6 * 256;
  const ctx = atlas.getContext("2d");
  ctx.textBaseline = "middle";
  const rect = (x, y, w, h, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };
  const txt = (s, x, y, size, c, font = "Arial") => {
    ctx.fillStyle = c;
    ctx.font = `bold ${size}px ${font}`;
    ctx.fillText(s, x, y, 1000 - x);
  };
  for (let j = 0; j < 6; j++) {
    ctx.save();
    ctx.translate(0, j * 256);
    const ink = "#20272a",
      ivory = "#e7dfbd",
      orange = "#faac34";
    rect(0, 0, 1024, 256, ivory);
    if (j === 0) {
      rect(0, 0, 1024, 256, ink);
      rect(12, 12, 1000, 232, orange);
      rect(234, 17, 772, 222, ink);
      txt("07", 22, 139, 172, ink);
      txt("HARBOR   /   SERVICE", 268, 99, 69, ivory);
      txt("E L E C T R I C A L     •     M A R I N E", 276, 182, 36, orange);
    }
    if (j === 1) {
      rect(0, 0, 256, 256, orange);
      rect(7, 7, 242, 242, ink);
      rect(12, 12, 232, 173, orange);
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(141, 22);
      for (const v of [
        [85, 108],
        [124, 108],
        [106, 173],
        [173, 73],
        [134, 73],
      ])
        ctx.lineTo(...v);
      ctx.fill();
      txt("CAUTION", 19, 218, 45, ivory);
    }
    if (j === 2) {
      ctx.scale(0.5, 1);
      rect(0, 0, 1024, 256, "#9bad87");
      txt("12.84", 34, 129, 213, "#24311f", "Consolas");
      txt("V", 863, 130, 106, ink);
    }
    if (j === 3) {
      ctx.scale(0.75, 1);
      rect(0, 0, 1024, 256, "#18433a");
      txt("M • 071", 48, 139, 209, ivory);
    }
    if (j === 4) {
      ctx.scale(0.31, 1);
      rect(30, 23, 952, 37, ink);
      txt("MOTOR   /   07    -    SERVICE RECORD", 57, 42, 31, ivory);
      for (let i = 0; i < 10; i++) {
        rect(30, 78 + i * 16, 936, 1, ink);
        txt(
          "0" +
            i +
            "   |    MTR-713     /       " +
            (24 + 3 * i) +
            "      /      2026      /      CHECKED      +",
          39,
          70 + i * 16,
          12,
          ink,
        );
      }
      for (let i = 0; i < 5; i++) rect(627 + i * 68, 76, 2, 142, ink);
    }
    if (j === 5) {
      ctx.scale(0.69, 1);
      txt("MB-071  /  24 V", 29, 64, 78, ink);
      for (let i = 0; i < 142; i++)
        rect(34 + i * 6.66, 112, 2 + (i % 4), 101, ink);
    }
    ctx.restore();
  }
  return atlas;
}
export { workshop, workshopLabels };
