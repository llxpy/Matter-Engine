import earcut from "./earcut.mjs";
export const starter = {
  version: 1,
  shape: "rect",
  w: 90,
  h: 56,
  r: 6,
  t: 6,
  pattern: true,
  inset: 9,
  d: 5,
  holes: [{ x: 0, y: 0, d: 24 }],
};
// Store profiles in local coordinates; dimensions scale the bounding box.
function profile(m) {
  let pts = m.profile;
  if (m.shape === "sink") {
    const { fins: n, base, fin, w, h } = m;
    if (
      !Number.isInteger(n) ||
      n < 2 ||
      n > 64 ||
      ![base, fin].every(Number.isFinite) ||
      base <= 0 ||
      base >= h ||
      fin <= 0 ||
      fin * n >= w
    )
      throw Error("鳍片需 2–64 片，底板低于总高，片间必须留空");
    pts = [
      [0, 0],
      [w, 0],
    ];
    for (let i = n - 1; i >= 0; i--) {
      const x = (i * (w - fin)) / (n - 1);
      if (i < n - 1) pts.push([x + fin, base]);
      pts.push([x + fin, h], [x, h]);
      if (i) pts.push([x, base]);
    }
  }
  if (
    !Array.isArray(pts) ||
    pts.length < 3 ||
    pts.length > 256 ||
    !pts.every(
      (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite),
    )
  )
    throw Error("轮廓需要 3–256 个点");
  const axes = [0, 1].map((i) => {
    const vals = pts.map((p) => p[i]),
      lo = Math.min(...vals),
      span = Math.max(...vals) - lo;
    if (!(span > 0 && Number.isFinite(span))) throw Error("轮廓不能是一条线");
    return (x) => Math.fround(((x - lo) / span - 0.5) * (i ? m.h : m.w));
  });
  pts = pts.map(([x, y]) => [axes[0](x), axes[1](y)]);
  const cross = ([x, y], [u, v], [a, b]) =>
      (u - x) * (b - y) - (v - y) * (a - x),
    n = pts.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i],
      b = pts[(i + 1) % n];
    area += cross([0, 0], a, b);
    if (Math.abs(cross(a, b, pts[(i + 2) % n])) < 1e-7)
      throw Error("请去掉重复或连续共线的点");
    for (let j = i + 2; j < n; j++) {
      if (!i && j === n - 1) continue;
      const c = pts[j],
        d = pts[(j + 1) % n];
      if (
        [0, 1].some(
          (k) =>
            Math.max(a[k], b[k]) < Math.min(c[k], d[k]) ||
            Math.max(c[k], d[k]) < Math.min(a[k], b[k]),
        )
      )
        continue;
      if (
        cross(a, b, c) * cross(a, b, d) <= 0 &&
        cross(c, d, a) * cross(c, d, b) <= 0
      )
        throw Error("轮廓不能自交或自接触");
    }
  }
  return area < 0 ? pts.reverse() : pts;
}
function clearance(poly, x, y) {
  let inside = false,
    min = Infinity;
  poly.forEach(([u, v], i) => {
    const [a, b] = poly[(i + 1) % poly.length],
      dx = a - u,
      dy = b - v,
      k = Math.max(
        0,
        Math.min(1, ((x - u) * dx + (y - v) * dy) / (dx * dx + dy * dy)),
      );
    min = Math.min(min, Math.hypot(x - u - k * dx, y - v - k * dy));
    if (v > y !== b > y && x < u + (dx * (y - v)) / dy) inside = !inside;
  });
  return inside ? min : -min;
}
function disjoint(a,b){
 const side=([x,y],[u,v],[p,q])=>(u-x)*(q-y)-(v-y)*(p-x);
 return !a.some((p,i)=>{const q=a[(i+1)%a.length];return b.some((r,j)=>{const s=b[(j+1)%b.length];return [0,1].every(k=>Math.max(p[k],q[k])>=Math.min(r[k],s[k])&&Math.max(r[k],s[k])>=Math.min(p[k],q[k]))&&side(p,q,r)*side(p,q,s)<=0&&side(r,s,p)*side(r,s,q)<=0})});
}
export function build(m) {
  function check(ok, msg = "参数格式错误") {
    if (!ok) throw Error(msg);
  }
  const { w, h, r, t, shape, holes, pattern, inset, d } = m,
    round = shape === "disk";
  check(
    m.version === 1 &&
      ["rect", "disk", "poly", "sink"].includes(shape) &&
      Array.isArray(holes) &&
      holes.length <= 64 &&
      typeof pattern === "boolean",
  );
  check(
    [w, h, r, t, inset, d].every(Number.isFinite) &&
      w >= 1 &&
      h >= 1 &&
      w <= 2000 &&
      h <= 2000 &&
      t >= 0.1 &&
      t <= 2000 &&
      r >= 0 &&
      r <= Math.min(w, h) / 2 &&
      (!round || h === w),
    "检查尺寸：边长 1–2000，厚度至少 0.1，圆角不能超过短边一半",
  );
  const cuts = holes.slice(),
    a = w / 2,
    b = h / 2,
    R = round ? a : r;
  if (pattern) {
    check(
      shape === "rect" && inset > 0 && inset < Math.min(a, b),
      "四孔边距过大或轮廓不适用",
    );
    for (const i of [-1, 1])
      for (const j of [-1, 1])
        cuts.push({ x: i * (a - inset), y: j * (b - inset), d });
  }
  const rings = [],
    points = [],
    starts = [];
  function ring(x, y, A, B, radius) {
    const pts = [];
    let n = radius ? Math.max(12, Math.ceil(Math.sqrt(radius) * 6)) : 0;
    for (let i = 0; i < 4; i++)
      for (let j = 0; j <= n; j++) {
        let u = ((i + j / (n || 1)) * Math.PI) / 2;
        let p = [
          x +
            ([0, 3].includes(i) ? 1 : -1) * (A - radius) +
            radius * Math.cos(u),
          y + (i < 2 ? 1 : -1) * (B - radius) + radius * Math.sin(u),
        ].map((v) => Math.fround(+v.toFixed(7)));
        if (
          !pts.length ||
          [pts[0], pts.at(-1)].every(
            (q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 1e-5,
          )
        )
          pts.push(p);
      }
    if (rings.length) starts.push(points.length);
    rings.push(pts);
    points.push(...pts);
  }
  const scale = m.topScale === undefined ? 1 : m.topScale;
  check(
    Number.isFinite(scale) && scale >= 0.05 && scale <= 1,
    "顶面比例范围 0.05–1",
  );
  check(
    scale === 1 || !cuts.length,
    "收缩拉伸暂不支持通孔，请将顶面比例设为 1",
  );
  if (["poly", "sink"].includes(shape)) {
    rings.push(profile(m));
    points.push(...rings[0]);
  } else ring(0, 0, a, b, R);
  const openings=m.openings??[];
  check(Array.isArray(openings)&&openings.length<=16,'最多 16 个多边形开口');
  for(const raw of openings){
    check(Array.isArray(raw)&&raw.length>=3&&raw.length<=256&&raw.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)),'无效的开口轮廓');
    const bounds=[0,1].map(i=>[Math.min(...raw.map(p=>p[i])),Math.max(...raw.map(p=>p[i]))]);
    const loop=profile({shape:'poly',profile:raw,w:bounds[0][1]-bounds[0][0],h:bounds[1][1]-bounds[1][0]}).map(p=>p.map((x,i)=>Math.fround(x+(bounds[i][0]+bounds[i][1])/2)));
    check(loop.every(p=>clearance(rings[0],...p)>.03)&&disjoint(rings[0],loop),'开口必须完全位于外轮廓内');
    check(rings.slice(1).every(q=>disjoint(q,loop)&&clearance(q,...loop[0])<0&&clearance(loop,...q[0])<0),'开口不得重叠或嵌套');
    starts.push(points.length);rings.push(loop);points.push(...loop);
  }
  check(scale===1||!openings.length,'带开口的实体仅支持直拉伸');
  cuts.forEach(({ x, y, d }, i) => {
    check([x, y, d].every(Number.isFinite) && d >= 0.1, "孔径至少 0.1 mm");
    check(clearance(rings[0], x, y) > d / 2 + 0.03, "孔超出轮廓或太靠近边缘");
    check(rings.slice(1,1+openings.length).every(q=>clearance(q,x,y)<-d/2-.03),'通孔与多边形开口重叠');
    for (const q of cuts.slice(0, i))
      check(
        Math.hypot(x - q.x, y - q.y) > (q.d + d) / 2 + 0.03,
        "孔重叠或相切",
      );
    ring(x, y, d / 2, d / 2, d / 2);
  });
  const ids = earcut(points.flat(), starts),
    N = points.length,
    faces = [],
    edges = new Map(),
    verts = [
      ...points.map((p) => [...p, 0]),
      ...points.map((p) => [
        ...p.map((x) => Math.fround(x * scale)),
        Math.fround(t),
      ]),
    ];
  let volume = 0,
    surface = 0;
  function face(i, j, k) {
    for (const [u, v] of [
      [i, j],
      [j, k],
      [k, i],
    ]) {
      check(!edges.has(u + "," + v), "曲面重复");
      edges.set(u + "," + v, true);
    }
    const p = verts[i],
      q = verts[j],
      s = verts[k],
      [x, y, z] = q.map((v, l) => v - p[l]),
      [X, Y, Z] = s.map((v, l) => v - p[l]),
      normal = [y * Z - z * Y, z * X - x * Z, x * Y - y * X],
      len = Math.hypot(...normal);
    check(len > 0, "曲面退化，请调整尺寸");
    faces.push([...normal.map((v) => v / len), ...p, ...q, ...s]);
    surface += len / 2;
    volume += (normal[0] * p[0] + normal[1] * p[1] + normal[2] * p[2]) / 6;
  }
  for (let i = 0; i < ids.length; i += 3) {
    let [u, v, w] = ids.slice(i, i + 3);
    face(u + N, v + N, w + N);
    face(w, v, u);
  }
  let base = 0;
  for (const [idx, pts] of rings.entries()) {
    for (let i = 0; i < pts.length; i++) {
      let u = base + i,
        v = base + ((i + 1) % pts.length);
      if (idx) [u, v] = [v, u];
      face(u, v, v + N);
      face(u, v + N, u + N);
    }
    base += pts.length;
  }
  for (const key of edges.keys())
    check(
      edges.has(key.split(",").reverse().join(",")),
      "网格未闭合，请微调孔位",
    );
  check(volume > 0, "实体体积无效");
  return { faces, rings, cuts, volume, surface };
}
export function stl({ faces }) {
  const buffer = new ArrayBuffer(84 + 50 * faces.length),
    v = new DataView(buffer);
  v.setUint32(80, faces.length, true);
  faces.forEach((f, i) =>
    f.forEach((x, j) => v.setFloat32(84 + i * 50 + j * 4, x, true)),
  );
  return buffer;
}
