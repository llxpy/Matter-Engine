import { coastAdd, coastUnit } from "./surface.mjs";
// A surface of revolution with explicit profiles. Each (depth, radius) pair
// defines a cross section; a third value marks a crease rather than a fillet.
function precisionParts(vertex, point) {
  const tau = Math.PI * 2,
    emit = (p, n, c, k) => vertex(point(...p), [n[2], n[1], n[0]], c, k);
  function lathe(x, y, rows, c, k = 25, steps = 112, phase = 0) {
    const section = rows.map(([z, r, sharp], i) => {
      const a = rows[Math.max(0, i - 1)],
        b = rows[Math.min(rows.length - 1, i + 1)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return { z, r, sharp, n: [(b[0] - a[0]) / len, (a[1] - b[1]) / len] };
    });
    function put(row, i, flat) {
      const a = (tau * i) / steps + phase,
        cs = Math.cos(a),
        sn = Math.sin(a),
        [r, z] = row.sharp || steps <= 8 ? flat : row.n;
      const dir = steps <= 8 ? (tau * (slice + 0.5)) / steps + phase : a;
      emit(
        [x + cs * row.r, y + sn * row.r, row.z],
        [r * Math.cos(dir), r * Math.sin(dir), z],
        c,
        k,
      );
    }
    let slice;
    for (let j = 1; j < section.length; j++) {
      const a = section[j - 1],
        b = section[j],
        len = Math.hypot(b.z - a.z, a.r - b.r) || 1;
      const flat = [(b.z - a.z) / len, (a.r - b.r) / len];
      for (slice = 0; slice < steps; slice++) {
        if (a.r) {
          put(a, slice, flat);
          put(a, slice + 1, flat);
          put(b, slice + 1, flat);
        }
        if (b.r) {
          put(a, slice, flat);
          put(b, slice + 1, flat);
          put(b, slice, flat);
        }
      }
    }
  }
  // Project a subdivided box onto a smaller core with a spherical offset.
  function bevel(x, y, z, w, h, d, r, c, k = 25, segments = 4) {
    const center = [x, y + h * 0.5, z],
      half = [w * 0.5, h * 0.5, d * 0.5];
    r = Math.min(r, ...half);
    const axis = half.map((a) =>
      Array.from({ length: 2 * segments + 2 }, (_, i) =>
        i <= segments
          ? -a + (r * i) / segments
          : a - (r * (2 * segments + 1 - i)) / segments,
      ),
    );
    for (let fixed = 0; fixed < 3; fixed++)
      for (const side of [-1, 1]) {
        const u = (fixed + 1) % 3,
          v = (fixed + 2) % 3;
        const samples = axis[u].map((s) =>
          axis[v].map((t) => {
            const p = [0, 0, 0];
            p[u] = s;
            p[v] = t;
            p[fixed] = side * half[fixed];
            const core = p.map((a, i) =>
              Math.max(r - half[i], Math.min(half[i] - r, a)),
            );
            const n = coastUnit(coastAdd(p, core, -1));
            return [coastAdd(center, coastAdd(core, n, r)), n];
          }),
        );
        const put = (i, j) => emit(...samples[i][j], c, k);
        for (let i = 0; i < axis[u].length - 1; i++)
          for (let j = 0; j < axis[v].length - 1; j++) {
            put(i, j);
            put(i + 1, j);
            put(i + 1, j + 1);
            put(i, j);
            put(i + 1, j + 1);
            put(i, j + 1);
          }
      }
  }
  function socket(x, y, z, r, angle) {
    const shape = (rows, n, c = 0xb6ada1, k = 26) =>
      lathe(
        x,
        y,
        rows.map(([u, v]) => [z + u * r, v * r, 1]),
        c,
        k,
        n,
        angle,
      );
    shape(
      [
        [-0.14, 0.45],
        [-0.14, 1.28],
        [-0.09, 1.34],
        [0, 1.34],
      ],
      32,
      0x898276,
    );
    shape(
      [
        [-0.11, 1],
        [-0.76, 1],
        [-0.9, 0.84],
        [-0.9, 0.54],
        [-0.86, 0.453],
        [-0.48, 0.453],
      ],
      6,
    );
    shape(
      [
        [-0.48, 0],
        [-0.48, 0.46],
      ],
      6,
      0x1e1915,
      19,
    );
  }
  return { lathe, bevel, socket };
}
// Sweep one continuous tube in the wall's Z/Y plane. Adjacent faces share
// rings (including at the seam) so bends do not split into open cylinders.
function cableLoop(vertex, [depth, y, x], rx, ry, radius, color, material) {
  const steps = 48,
    sides = 8,
    tau = 2 * Math.PI;
  const ring = (i) => {
    const a = (tau * i) / steps,
      u = Math.cos(a),
      v = Math.sin(a);
    const len = Math.hypot(ry * u, rx * v);
    const nx = (ry * u) / len,
      ny = (rx * v) / len;
    return Array.from({ length: sides }, (_, j) => {
      const b = (tau * j) / sides,
        radial = Math.cos(b);
      const n = [Math.sin(b), ny * radial, nx * radial];
      return [coastAdd([depth, y + ry * v, x + rx * u], n, radius), n];
    });
  };
  const emit = ([p, n]) => vertex(p, n, color, material);
  const first = ring(0);
  let prev = first;
  for (let i = 1; i <= steps; i++) {
    const next = i === steps ? first : ring(i);
    for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides;
      emit(prev[j]);
      emit(prev[k]);
      emit(next[k]);
      emit(prev[j]);
      emit(next[k]);
      emit(next[j]);
    }
    prev = next;
  }
}
export { precisionParts, cableLoop };
