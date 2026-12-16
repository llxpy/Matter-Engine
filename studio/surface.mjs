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
// Sample a continuous patch once per grid point. Central differences give the
// adjoining triangles a shared tangent frame; patch boundaries can stay sharp.
function surfacePatch(vertex, point, nu, nv, color, material) {
  const rows = Array.from({ length: nv + 1 }, (_, j) =>
    Array.from({ length: nu + 1 }, (_, i) => point(i / nu, j / nv)),
  );
  const normals = rows.map((row, j) =>
    row.map((_, i) => {
      const tangent = coastAdd(
        row[Math.min(i + 1, nu)],
        row[Math.max(0, i - 1)],
        -1,
      );
      const rise = coastAdd(
        rows[Math.min(j + 1, nv)][i],
        rows[Math.max(0, j - 1)][i],
        -1,
      );
      return coastUnit(coastCross(tangent, rise));
    }),
  );
  const put = (i, j) => vertex(rows[j][i], normals[j][i], color, material);
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      put(i, j);
      put(i + 1, j);
      put(i + 1, j + 1);
      put(i, j);
      put(i + 1, j + 1);
      put(i, j + 1);
    }
}
// Cubic Hermite interpolation with limited slopes avoids dents at extrema.
function shapeCurve(keys) {
  const slope = keys
    .slice(1)
    .map(([x, y], i) => (y - keys[i][1]) / (x - keys[i][0]));
  const m = keys.map((_, i) => {
    const a = slope[i - 1] ?? slope[0],
      b = slope[i] ?? a;
    return a * b > 0 ? (2 * a * b) / (a + b) : 0;
  });
  return (x) => {
    let i = 0;
    while (i < keys.length - 2 && keys[i + 1][0] < x) i++;
    const [x0, y0] = keys[i],
      [x1, y1] = keys[i + 1],
      d = x1 - x0,
      t = Math.min(1, Math.max(0, (x - x0) / d));
    return (
      y0 +
      (y1 - y0) * t * t * (3 - 2 * t) +
      d * t * (1 - t) * ((1 - t) * m[i] - t * m[i + 1])
    );
  };
}

export { coastAdd, coastUnit, coastCross, shapeCurve, surfacePatch };
