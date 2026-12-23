import { coastAdd, shapeCurve, surfacePatch } from "./surface.mjs";
// One local-space mesh per detail level. Placement and paint are draw parameters.
function buildCoupe({ vertex, tube, box }, near) {
  const col = 0xffffff;
  const p = (u, y, v) => [u, y, v];
  const { sin, cos, PI } = Math,
    dark = 0x10131a,
    alloy = 0xbfc4c9;
  const patch = (fn, n, m, c = col, k = 9) =>
    surfacePatch(
      vertex,
      fn,
      near ? n : Math.max(2, Math.ceil(n * 0.38)),
      near ? m : Math.max(2, Math.ceil(m * 0.48)),
      c,
      k,
    );
  const trim = (fn, n, r, color = dark, k = 0) => {
    let a = fn(0);
    for (let i = 1; i <= n; i++) {
      const b = fn(i / n);
      tube(a, b, r, r, color, k, near ? 7 : 4);
      a = b;
    }
  };
  const width = shapeCurve([
    [-2.3, 0.88],
    [-2.13, 0.967],
    [-1.45, 1.006],
    [-0.28, 0.942],
    [0.65, 0.953],
    [1.43, 0.989],
    [1.98, 0.953],
    [2.3, 0.856],
  ]);
  const height = shapeCurve([
    [-2.3, 0.835],
    [-2.17, 0.872],
    [-1.43, 0.898],
    [-0.69, 0.863],
    [0.61, 0.819],
    [1.43, 0.86],
    [1.95, 0.754],
    [2.3, 0.605],
  ]);
  const arch = (v) => Math.abs(Math.abs(v) - 1.43);
  const hem = (v) => {
    const d = arch(v);
    return d < 0.41
      ? 0.353 + Math.sqrt(0.41 ** 2 - d * d)
      : Math.max(0.142, 0.353 - (d - 0.41) * 4.8);
  };
  const sideX = (v, t) =>
    width(v) -
    0.057 * (1 - t) ** 4 -
    0.022 * t ** 8 -
    0.032 * Math.exp(-((t - 0.39) ** 2) * 22) * Math.min(1, arch(v) * 1.5) +
    0.012 * Math.sin(PI * t);
  const roofY = (u, v) =>
    height(v) +
    0.056 * (1 - u * u) -
    0.024 * u ** 8 -
    0.087 * Math.exp(-((v - 1.48) ** 2) * 2.5) * (1 - u * u) +
    0.013 * Math.exp(-((Math.abs(u) - 0.7) ** 2) * 128);
  const hood = (u, v) => p(0.902 * width(v) * u, roofY(u, v), v);
  const shoulder = (s, v, t) =>
    p(
      s * width(v) * (0.902 + 0.076 * sin((t * PI) / 2)),
      height(v) - 0.024 - 0.099 * (1 - cos((t * PI) / 2)),
      v,
    );
  const side = (s, v, t) => {
    const h = height(v) - 0.123,
      lo = Math.min(hem(v), h - 0.009),
      y = lo + (h - lo) * t;
    return p(
      s * (sideX(v, (y - 0.142) / (h - 0.142)) + 0.022 * (1 - width(v)) * t),
      y,
      v,
    );
  };
  const wheelOffset = 1.43;
  box(...p(0, 0.139, 0), 1.52, 0.47, 4.42, 0x0c0e16);

  patch((u, v) => hood(u * 2 - 1, 4.6 * v - 2.3), 34, 64);
  for (const s of [-1, 1]) {
    patch((t, v) => shoulder(s, 4.6 * v - 2.3, t), 9, 64);
    const breaks = [
      -2.3, -1.89, -1.84, -1.02, -0.97, 0.97, 1.02, 1.84, 1.89, 2.3,
    ];
    for (let i = 1; i < breaks.length; i++) {
      const a = breaks[i - 1],
        b = breaks[i],
        arc = i === 3 || i === 7;
      const at = (u) => a + (b - a) * (arc ? 0.5 - 0.5 * cos(u * PI) : u);
      patch(
        (u, t) => side(s, at(u), t),
        arc ? 32 : Math.ceil((b - a) * 11),
        10,
      );
      patch(
        (u, t) => coastAdd(side(s, at(u), 0), [-s * 0.225, 0, 0], t),
        arc ? 32 : 4,
        2,
        dark,
        0,
      );
    }
    for (const sign of [-1, 1]) {
      const v = sign * wheelOffset;
      trim(
        (t) => {
          const a = PI * t,
            l = v + 0.411 * cos(a);
          return p(s * (width(l) - 0.009), 0.353 + 0.41 * sin(a), l);
        },
        near ? 32 : 12,
        0.013,
        col,
        9,
      );
    }
    trim((t) => p(s * 0.931, 0.158, 1.02 - 2.04 * t), 3, 0.042, dark);
  }
  // End panels meet both fenders. Lamp lenses follow the same curvature.
  const panel = (end, u, y, offset = 0) =>
    p(u, y, end * (2.3 + 0.085 * (1 - (u / 0.88) ** 2) + offset));
  for (const end of [-1, 1]) {
    patch(
      (u, t) => {
        u = u * 2 - 1;
        const v = end * 2.3,
          y = 0.142 + (roofY(u, v) - 0.142) * t;
        const w = width(v) * (0.944 + 0.046 * sin(PI * t) - 0.042 * t ** 14);
        return panel(end, u * w, y);
      },
      36,
      18,
    );
    patch(
      (u, t) => {
        const v = end * 2.3,
          l = u * 2 - 1;
        return coastAdd(
          hood(l, v),
          [0, 0, end * 0.085 * (1 - ((l * 0.902 * width(v)) / 0.88) ** 2)],
          t,
        );
      },
      32,
      2,
    );
    for (const s of [-1, 1])
      patch(
        (u, t) => {
          const v = end * 2.3,
            edge = t < 0.75 ? side(s, v, t / 0.75) : shoulder(s, v, 4 - 4 * t);
          const l = edge[0] * (1 - u * 0.06);
          const bevel = 0.085 * (1 - (l / 0.88) ** 2) * sin((u * PI) / 2);
          return p(l, edge[1] - 0.004 * u, v + end * bevel);
        },
        6,
        24,
      );
  }
  // Curved roof, pillars, glass and a continuous seal around each side window.
  const crown = shapeCurve([
    [-1.62, 0.923],
    [-1.36, 1.035],
    [-0.74, 1.321],
    [-0.37, 1.399],
    [0.02, 1.396],
    [0.31, 1.326],
    [0.88, 0.986],
    [1.105, 0.831],
  ]);
  const belt = (v) => height(v) + 0.016;
  const span = (v) => 0.834 - 0.185 * Math.max(0, (crown(v) - belt(v)) / 0.55);
  const roof = (u, v) =>
    p(u * span(v), crown(v) - 0.048 * u * u - 0.018 * u ** 8, v);
  const window = (s, v, t) => {
    const y = roof(1, v)[1];
    return p(
      s * (0.846 + (span(v) - 0.846) * t + 0.012 * sin(t * PI)),
      belt(v) + (y - belt(v)) * t,
      v,
    );
  };
  for (const [a, b, k] of [
    [-1.62, -1.407, 9],
    [-1.407, -0.643, 13],
    [-0.643, 0.252, 9],
    [0.252, 1.052, 13],
    [1.052, 1.105, 9],
  ]) {
    patch(
      (u, t) => roof(u * 2 - 1, a + (b - a) * t),
      24,
      14,
      k === 9 ? col : dark,
      k,
    );
  }
  for (const s of [-1, 1]) {
    for (const [a, b, k] of [
      [-1.62, -1.14, 9],
      [-1.14, -0.411, 13],
      [-0.411, -0.317, 0],
      [-0.317, 0.268, 13],
      [0.268, 0.96, 13],
      [0.96, 1.105, 9],
    ]) {
      patch(
        (u, t) => {
          const v = a + (b - a) * u;
          return window(s, v, t);
        },
        10,
        7,
        k === 9 ? col : dark,
        k,
      );
    }
    trim((t) => roof(s, -1.58 + t * 2.64), 28, 0.029, col, 9);
    trim((t) => window(s, -1.15 + t * 2.105, 0), 22, 0.015, alloy, 14);
    trim((t) => window(s, -1.144, t), 4, 0.016, dark);
    trim((t) => window(s, 0.959, t), 4, 0.027, col, 9);
    trim((t) => p(s * 0.848, 0.909, 0.657 + t * 0.105), 3, 0.032, dark);
    patch(
      (u, t) => {
        const a = u * PI * 2,
          b = (t - 0.5) * PI;
        return p(
          s * (1.004 + 0.135 * cos(a) * cos(b)),
          0.944 + 0.062 * sin(b),
          0.727 + 0.084 * sin(a) * cos(b),
        );
      },
      18,
      10,
    );
    trim(
      (t) => p(s * (0.898 + 0.21 * t), 0.94, 0.682 - 0.031 * sin(PI * t)),
      8,
      0.009,
      dark,
    );
    if (near) {
      for (const d of [-0.668, 0.81])
        trim(
          (t) =>
            coastAdd(side(s, d - 0.087 * sin(t * PI), 0.08 + 0.91 * t), [
              s * 0.002,
              0,
              0,
            ]),
          14,
          0.0045,
          0x35111b,
        );
      trim(
        (t) => coastAdd(side(s, -0.55 + 0.193 * t, 0.796), [s * 0.009, 0, 0]),
        6,
        0.015,
        alloy,
        14,
      );
      trim(
        (t) =>
          coastAdd(side(s, -0.55 + 0.193 * t, 0.786), [s * 0.007, -0.009, 0]),
        5,
        0.014,
        dark,
      );
    }
    for (const d of [-wheelOffset, wheelOffset]) {
      const wheel = (r, a, w) =>
        p(s * (w + 0.009), 0.354 + r * sin(a), d + r * cos(a));
      const ring = (r1, r2, w1, w2, c, k = 0) =>
        patch(
          (u, t) => wheel(r1 + (r2 - r1) * t, 2 * PI * u, w1 + (w2 - w1) * t),
          48,
          2,
          c,
          k,
        );
      ring(0.354, 0.354, 0.724, 0.932, 0x19191e);
      ring(0.354, 0.331, 0.932, 0.962, 0x212226);
      ring(0.331, 0.285, 0.962, 0.974, 0x27272b);
      ring(0.285, 0.252, 0.974, 0.97, 0x16181e);
      ring(0.252, 0.001, 0.951, 0.951, 0x30313a);
      ring(0.254, 0.238, 0.975, 0.983, alloy, 14);
      ring(0.238, 0.226, 0.983, 0.959, 0x454855, 14);
      ring(0.199, 0.09, 0.954, 0.954, 0x71737b, 14);
      for (let i = 0; i < 5; i++) {
        const a = (2 * PI * i) / 5;
        for (const sign of [-1, 1]) {
          const spoke = (t, b) =>
            wheel(
              0.044 + 0.198 * t,
              a + sign * (0.036 + 0.22 * t * t) + b * (0.206 - 0.151 * t),
              0.987 - 0.014 * sin(t * PI),
            );
          patch((u, t) => spoke(t, 2 * u - 1), 2, 5, alloy, 14);
          patch(
            (u, t) => coastAdd(spoke(t, 1), [-s * 0.02, 0, 0], u),
            2,
            5,
            0x545560,
            14,
          );
        }
        if (near)
          tube(
            wheel(0.047, a, 0.984),
            wheel(0.047, a, 0.997),
            0.009,
            0.008,
            0x383841,
            14,
            7,
          );
      }
      ring(0.07, 0.04, 0.984, 0.992, 0x9fa3af, 14);
      ring(0.04, 0, 0.992, 0.995, 0x333441, 14);
    }
  }
  const band = (end, x0, x1, y, h, off, c, k = 0, bend = 0) =>
    patch(
      (u, t) => {
        const l = x0 + (x1 - x0) * u;
        return panel(end, l, y + h * t + bend * l * l, off);
      },
      22,
      3,
      c,
      k,
    );
  band(-1, -0.814, 0.814, 0.565, 0.157, 0.009, 0x190f18, 0, 0.026);
  band(-1, -0.782, 0.782, 0.625, 0.021, 0.016, 0xff0713, 4, 0.026);
  band(-1, -0.81, 0.81, 0.152, 0.143, 0.022, dark, 0, 0.045);
  band(-1, -0.276, 0.276, 0.329, 0.185, 0.014, dark);
  band(-1, -0.217, 0.217, 0.36, 0.123, 0.02, 0xdddac1);
  // Tapered fascia, inset split grille and layered lamp lenses.
  patch(
    (u, t) =>
      panel(1, (u * 2 - 1) * (0.55 - 0.094 * t), 0.169 + t * 0.218, 0.018),
    32,
    5,
    dark,
  );
  band(1, -0.782, 0.782, 0.128, 0.034, 0.036, dark, 0, 0.018);
  band(1, -0.774, 0.774, 0.159, 0.009, 0.04, 0x777881, 14, 0.018);
  band(-1, -0.746, 0.746, 0.758, 0.012, 0.022, 0x290e1a, 0, 0.033);
  band(-1, -0.785, 0.785, 0.777, 0.028, 0.033, col, 9, 0.03);
  for (const e of [-1, 1]) {
    const l = e * 0.053;
    trim(
      (t) =>
        panel(
          e,
          l * (2 * t - 1),
          e === 1 ? 0.477 : 0.545 + 0.031 * sin(PI * t),
          0.034,
        ),
      8,
      0.008,
      alloy,
      14,
    );
  }
  if (near)
    for (let i = -16; i <= 16; i++) {
      const l = i * 0.028;
      trim((t) => panel(1, l, 0.19 + 0.18 * t, 0.026), 1, 0.0035, 0x373841, 14);
    }
  for (let i = -3; i <= 3; i++)
    band(
      -1,
      i * 0.093 - 0.008,
      i * 0.093 + 0.008,
      0.123,
      0.118,
      0.041,
      0x14161b,
      14,
    );

  for (let i = 0; i < 4; i++)
    band(1, -0.48, 0.48, 0.209 + 0.042 * i, 0.012, 0.023, 0x636873, 14);
  for (const s of [-1, 1]) {
    band(-1, s * 0.422, s * 0.778, 0.584, 0.017, 0.02, 0xff1523, 4, 0.026);
    band(-1, s * 0.48, s * 0.778, 0.665, 0.021, 0.019, 0xff2231, 4, 0.026);
    patch(
      (u, t) =>
        panel(
          1,
          s * (0.344 + 0.447 * u + 0.041 * (1 - t)),
          0.453 + 0.042 * u + 0.107 * t - 0.038 * u * t,
          0.019,
        ),
      18,
      4,
      0x11151d,
      13,
    );
    for (let i = 0; i < 3; i++) {
      const l = 0.465 + 0.099 * i;
      band(
        1,
        s * l,
        s * (l + 0.064),
        0.478 + i * 0.009,
        0.032,
        0.032,
        0xffefbe,
        4,
      );
    }
    trim(
      (t) => panel(1, s * (0.397 + 0.401 * t), 0.548 + 0.009 * t, 0.028),
      10,
      0.009,
      0xffebcf,
      4,
    );
    trim(
      (t) => panel(1, s * (0.397 + 0.035 * t), 0.548 - 0.073 * t, 0.032),
      4,
      0.009,
      0xffebcf,
      4,
    );

    patch(
      (u, t) =>
        panel(
          1,
          s * (0.566 + 0.179 * u + 0.042 * t),
          0.194 + 0.196 * t + 0.008 * u,
          0.022,
        ),
      8,
      3,
      dark,
    );
    for (let j = 0; j < 3; j++)
      band(
        1,
        s * (0.59 + 0.01 * j),
        s * (0.751 + 0.01 * j),
        0.232 + 0.046 * j,
        0.012,
        0.036,
        0x727477,
        14,
      );
    for (let j = 0; j < 14; j++)
      band(
        -1,
        s * (0.452 + 0.023 * j),
        s * (0.456 + 0.023 * j),
        0.593,
        0.091,
        0.023,
        0x84202c,
        0,
        0.026,
      );
    for (const d of [0.55, 0.697]) {
      const rim = (a, r, l) =>
        panel(-1, s * d + 0.064 * r * cos(a), 0.228 + 0.043 * r * sin(a), l);
      patch(
        (u, t) => rim(2 * PI * u, 1 - 0.235 * t, 0.047 + 0.012 * t),
        22,
        2,
        alloy,
        14,
      );
      patch(
        (u, t) => rim(2 * PI * u, 0.765 * (1 - t), 0.058 - 0.028 * t),
        22,
        2,
        0x060709,
        0,
      );
    }
  }
}

// Billboards belong to the static glow pass, even when the body is off screen.
function coupeLights(lamps, x, z, front) {
  const offset = 2.3 + 0.085 * (1 - (0.617 / 0.88) ** 2) + 0.04;
  for (const s of [-1, 1])
    for (const end of [-1, 1])
      lamps.push([
        [
          x + front * 0.617 * s,
          end === 1 ? 0.528 : 0.63,
          z + front * end * offset,
        ],
        end === 1 ? 0xffe6bf : 0xff1023,
        end === 1 ? 0.62 : 0.45,
      ]);
}
export { buildCoupe, coupeLights };
