// Model primitives in a unit box. Shared by the GPU mesh and asset thumbnails.

function actorBoxes(a) {
  const boxes = [],
    ink = "#202d3d",
    steel = "#576a80",
    light = "#f4f9ff",
    glow = "#77ecff",
    c = a.颜色;
  // centers XZ, bottom Y, width/height/depth
  const b = (x, y, z, w, h, d, color = c, lit = 0) =>
    boxes.push({ x, y, z, w, h, d, color, lit });
  const pair = (fn) => {
    fn(-1);
    fn(1);
  };
  switch (a.造型) {
    case "探险者":
      pair((i) => {
        b(0.19 * i, 0, 0, 0.29, 0.29, 0.45, ink);
        b(0.19 * i, 0.04, 0.12, 0.32, 0.13, 0.43, steel);
        b(0.42 * i, 0.32, 0, 0.16, 0.28, 0.4);
        b(0.4 * i, 0.26, 0.1, 0.19, 0.1, 0.34, ink);
      });
      b(0, 0.26, 0, 0.55, 0.37, 0.48);
      b(0, 0.3, 0, 0.59, 0.09, 0.52, "#f79245");
      b(0, 0.33, -0.33, 0.53, 0.29, 0.23, steel);
      b(0, 0.6, 0, 0.82, 0.4, 0.76);
      b(0, 0.66, 0.22, 0.87, 0.23, 0.42, ink);
      b(0, 0.73, 0.44, 0.58, 0.05, 0.04, glow, 0.6);
      b(0, 0.43, 0.25, 0.3, 0.11, 0.05, steel);
      break;
    case "货箱":
      b(0, 0.04, 0, 0.9, 0.92, 0.9);
      b(0, 0, 0, 1, 0.11, 1, ink);
      b(0, 0.89, 0, 1, 0.11, 1, steel);
      b(0, 0.98, 0, 0.72, 0.02, 0.68);
      pair((i) => {
        b(i * 0.29, 0.11, 0, 0.09, 0.78, 0.97, ink);
        b(0, 0.11, i * 0.29, 0.97, 0.78, 0.09, ink);
        b(i * 0.29, 0.82, 0, 0.1, 0.09, 0.995, light);
      });
      b(0, 0.48, 0.46, 0.26, 0.16, 0.04, light);
      b(0, 0.52, 0.49, 0.17, 0.04, 0.02, ink);
      break;
    case "隔离墙":
      b(0, 0, 0, 1, 0.17, 1, ink);
      b(0, 0.17, 0, 0.98, 0.74, 0.66);
      b(0, 0.91, 0, 1, 0.09, 0.76, steel);
      pair((i) => b(i * 0.42, 0.67, 0, 0.06, 0.21, 0.7, "#ffc364"));
      break;
    case "传送门":
    case "闸门":
      pair((i) => {
        b(i * 0.42, 0, 0, 0.16, 0.97, 0.85, ink);
        b(i * 0.42, 0.04, 0, 0.19, 0.21, 1, steel);
        b(i * 0.41, 0.26, 0, 0.055, 0.61, 0.92, c, 0.45);
      });
      b(0, 0.88, 0, 1, 0.12, 0.98, steel);
      b(0, 0.91, 0, 0.5, 0.046, 1, c, 0.6);
      b(0, 0.005, 0, 0.72, 0.03, 0.84, c, 0.4);
      if (a.造型 === "闸门")
        for (let i = -2; i <= 2; i++) b(i * 0.14, 0.04, 0, 0.09, 0.84, 0.36);
      break;
    case "能量芯":
      b(0, 0.06, 0, 0.82, 0.1, 0.82, ink);
      b(0, 0.26, 0, 0.68, 0.54, 0.68, c, 0.36);
      b(0, 0.83, 0, 0.54, 0.13, 0.54, light, 0.2);
      pair((i) => b(i * 0.4, 0.32, 0, 0.09, 0.36, 0.4));
      break;
    case "地刺":
      b(0, 0, 0, 1, 0.23, 1, ink);
      for (const x of [-0.33, 0, 0.33])
        for (const z of [-0.33, 0, 0.33]) {
          b(x, 0.23, z, 0.22, 0.36, 0.22);
          b(x, 0.59, z, 0.12, 0.41, 0.12, c, 0.4);
        }
      break;
    case "踏板":
      b(0, 0, 0, 1, 0.5, 1, ink);
      b(0, 0.5, 0, 0.8, 0.5, 0.8, c, 0.35);
      b(0, 0.99, 0, 0.5, 0.01, 0.13, light);
      break;
    case "医疗箱":
      b(0, 0, 0, 1, 0.9, 1);
      b(0, 0.9, 0, 1, 0.1, 1, ink);
      b(0, 0.34, 0.5, 0.58, 0.2, 0.02, light);
      b(0, 0.16, 0.5, 0.18, 0.56, 0.02, light);
      break;
    case "松树":
      b(0, 0, 0, 0.21, 0.44, 0.21, "#724d3b");
      b(0, 0.24, 0, 1, 0.31, 1);
      b(0, 0.55, 0, 0.69, 0.27, 0.69);
      b(0, 0.82, 0, 0.33, 0.18, 0.33);
      break;
    case "路灯":
      b(0, 0, 0, 1, 0.09, 1, ink);
      b(0, 0.09, 0, 0.34, 0.64, 0.34, steel);
      b(0, 0.73, 0, 0.73, 0.23, 0.73, c, 0.65);
      b(0, 0.96, 0, 1, 0.04, 1, ink);
      break;
    default:
      b(0, 0, 0, 1, 1, 1);
  }
  return boxes;
}
const boxFaces = [
  ["top", 2, 6, 7, 3],
  ["bottom", 0, 1, 5, 4],
  ["+x", 1, 3, 7, 5],
  ["-x", 0, 4, 6, 2],
  ["+z", 4, 5, 7, 6],
  ["-z", 0, 2, 3, 1],
];
function levelSurface(mesh) {
  const floors = new Map(),
    walls = new Set();
  for (const f of mesh.Faces ?? []) {
    const key = `${f.Cell.X},${f.Cell.Z}`;
    if (f.Body) walls.add(key);
    else if (f.Side === "top") floors.set(key, f.High);
  }
  return {
    walls,
    floors,
    height: (x, z) => floors.get(`${Math.round(x)},${Math.round(z)}`) ?? 0,
  };
}
function levelMesh(scene, base, surface = levelSurface(base)) {
  const m = {
    Faces: [...(base.Faces ?? [])],
    Vertices: [...(base.Vertices ?? [])],
    Indices: [...(base.Indices ?? [])],
  };
  for (const f of m.Faces) f.Part = 0;
  scene.对象.forEach((a, i) => {
    const [x, y, z] = a.位置,
      [w, h, d] = a.尺寸,
      ground = surface.height(x, z) + y;
    for (const box of actorBoxes(a)) {
      const corners = Array.from({ length: 8 }, (_, j) => {
        let dx = (box.x + (j & 1 ? 0.5 : -0.5) * box.w) * w,
          dz = (box.z + (j & 4 ? 0.5 : -0.5) * box.d) * d;
        for (let k = 0; k < a.旋转; k++) [dx, dz] = [-dz, dx];
        return [
          x + 0.5 + dx,
          ground + (box.y + (j & 2 ? box.h : 0)) * h,
          z + 0.5 + dz,
        ];
      });
      const style = {
        底色: box.color,
        纹理: box.color === a.颜色 ? a.纹理 : "纯色",
        自发光: box.lit,
        粗糙度: 0.47,
      };
      for (const [side, ...order] of boxFaces) {
        let Side = side;
        const loop = ["+x", "+z", "-x", "-z"];
        if (loop.includes(side)) Side = loop[(loop.indexOf(side) + a.旋转) % 4];
        const n = m.Vertices.length;
        m.Vertices.push(...order.map((j) => corners[j]));
        m.Indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
        m.Faces.push({
          Body: a.名称,
          Cell: { X: x, Z: z },
          Side,
          Part: i + 1,
          Actor: i,
          High: ground + h,
          Low: ground,
          style,
        });
      }
    }
  });
  return m;
}
export { actorBoxes, levelMesh, levelSurface };
