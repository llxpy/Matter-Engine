// Orthographic viewport. Only faces returned by Matter are selectable.
function tint(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.min(255, Math.round(v * k))).join(",")})`;
}
function path(ctx, points, fill, stroke = fill, width = 0.72) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (let j = 1; j < points.length; j++) ctx.lineTo(...points[j]);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}
function line(ctx, a, b, color, width = 1) {
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.lineTo(...b);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}
function contains(p, [x, y]) {
  let pos = false,
    neg = false;
  for (let i = 0; i < p.length; i++) {
    const [a, b] = p[i],
      [c, d] = p[(i + 1) % p.length],
      cross = (c - a) * (y - b) - (d - b) * (x - a);
    if (cross > 0) pos = true;
    if (cross < 0) neg = true;
  }
  return pos !== neg;
}
class Viewport {
  constructor(canvas, small = false) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.small = small;
    this.rows = [];
    this.grid = true;
    this.wire = false;
    this.zoom = 1;
    this.pan = [0, 0];
    this.a = 0.59;
    this.pitch = 0.565;
    this.up = 0.78;
    this.center = [0.5, 0, 0.5];
    this.base = 36;
  }
  camera() {
    this.sa = Math.sin(this.a);
    this.ca = Math.cos(this.a);
    this.se = Math.sin(this.pitch);
    this.ce = Math.cos(this.pitch);
  }
  project([x, y, z]) {
    const [cx, cy, cz] = this.center;
    x -= cx;
    y -= cy;
    z -= cz;
    return [
      this.offsetX + this.scale * (x * this.ca - z * this.sa),
      this.offsetY +
        this.scale *
          ((x * this.sa + z * this.ca) * this.se - y * this.up * this.ce),
    ];
  }
  point([u, v], y = 0) {
    const [x0, y0, z0] = this.center,
      side = (u - this.offsetX) / this.scale,
      deep =
        ((v - this.offsetY) / this.scale + (y - y0) * this.up * this.ce) /
        this.se;
    return [
      side * this.ca + deep * this.sa + x0,
      -side * this.sa + deep * this.ca + z0,
    ];
  }
  ray(p) {
    const y = this.high + 10,
      [x, z] = this.point(p, y);
    return {
      射线起点: [x, y, z],
      方向: [-this.sa * this.ce, -this.se / this.up, -this.ca * this.ce],
    };
  }
  pick(p) {
    for (let i = this.drawn.length - 1; i >= 0; i--) {
      const r = this.drawn[i];
      if (contains(r.points, p)) return r.f;
    }
    return null;
  }
  gridAt(p) {
    let f = this.pick(p);
    return f ? [f.Cell.X, f.Cell.Z] : this.point(p).map(Math.floor);
  }
  resize() {
    const el = this.canvas,
      dpr = this.small ? 1 : Math.min(2, window.devicePixelRatio || 1);
    this.w = this.small ? 200 : Math.max(1, el.clientWidth);
    this.h = this.small ? 160 : Math.max(1, el.clientHeight);
    if (
      el.width !== Math.round(this.w * dpr) ||
      el.height !== Math.round(this.h * dpr)
    ) {
      el.width = Math.round(this.w * dpr);
      el.height = Math.round(this.h * dpr);
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  mesh(m) {
    this.high = 0;
    this.heights = new Map();
    this.rows = (m.Faces || []).map((f, i) => {
      const x = f.Cell.X,
        z = f.Cell.Z,
        h = f.High;
      this.high = Math.max(this.high, h);
      this.heights.set(
        `${x},${z}`,
        Math.max(h, this.heights.get(`${x},${z}`) || 0),
      );
      return {
        f,
        v: m.Vertices.slice(i * 4, i * 4 + 4),
        x,
        z,
        h,
        type: tag(f),
      };
    });
  }
  fit(predicate = null, orient = false) {
    if (orient) {
      this.a = 0.59;
      this.pitch = 0.565;
    }
    this.camera();
    this.resize();
    this.pan = [0, 0];
    this.zoom = 1;
    let rows = predicate ? this.rows.filter((r) => predicate(r.f)) : this.rows;
    if (!rows.length) rows = this.rows;
    if (!rows.length) {
      this.base = 40;
      this.center = [0, 0, 0];
      return;
    }
    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    for (const r of rows)
      for (const v of r.v)
        for (let i = 0; i < 3; i++) {
          min[i] = Math.min(min[i], v[i]);
          max[i] = Math.max(max[i], v[i]);
        }
    this.center = min.map((v, i) => (v + max[i]) / 2);
    this.offsetX = 0;
    this.offsetY = 0;
    this.scale = 1;
    let l = Infinity,
      t = Infinity,
      b = -Infinity,
      q = -Infinity;
    for (const r of rows)
      for (const v of r.v) {
        const [u, w] = this.project(v);
        l = Math.min(l, u);
        q = Math.max(q, u);
        t = Math.min(t, w);
        b = Math.max(b, w);
      }
    const pad = this.small ? 0.88 : predicate ? 0.59 : 0.88;
    this.base = Math.max(
      0.0000001,
      Math.min(
        (this.w * pad) / Math.max(q - l, 0.1),
        Math.max(this.h - (this.small ? 6 : 92), this.h * 0.69) /
          Math.max(b - t, 0.1),
        this.small ? 135 : 100,
      ),
    );
    this.pan = [(-(l + q) * this.base) / 2, (-(t + b) * this.base) / 2];
  }
  draw(selected = () => false, ghost = null) {
    this.resize();
    this.camera();
    this.scale = this.base * this.zoom;
    this.offsetX = this.w / 2 + this.pan[0];
    this.offsetY = this.h / 2 + this.pan[1] + (this.small ? 0 : 5);
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (!this.small) this.background();
    const eye = {
      top: 1,
      bottom: -1,
      "+x": this.sa,
      "-x": -this.sa,
      "+z": this.ca,
      "-z": -this.ca,
    };
    this.drawn = this.rows.filter((r) => eye[r.f.Side] > 0.00001);
    for (const r of this.drawn) r.depth = r.x * this.sa + r.z * this.ca;
    this.drawn.sort(
      (a, b) => a.depth - b.depth || a.h - b.h || a.f.Low - b.f.Low,
    );
    const outline = new Map();
    for (const r of this.drawn) {
      const p = (r.points = r.v.map((v) => this.project(v)));
      const yes = selected(r.f);
      this.paint(r, p);
      if (yes && !this.small) {
        path(ctx, p, "#9effca23", null);
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) % 4,
            a = r.v[i].join(),
            b = r.v[j].join(),
            k = a < b ? `${a}:${b}` : `${b}:${a}`;
          if (outline.has(k)) outline.delete(k);
          else outline.set(k, [p[i], p[j]]);
        }
      }
    }
    for (const [a, b] of outline.values()) line(ctx, a, b, "#a1ffda", 2);
    if (ghost) {
      const [x, z] = ghost,
        y = (this.heights.get(`${x},${z}`) || 0) + 0.02;
      path(
        ctx,
        [
          [x, y, z],
          [x + 1, y, z],
          [x + 1, y, z + 1],
          [x, y, z + 1],
        ].map((v) => this.project(v)),
        "#90ffcb66",
        "#b2ffe0",
        2,
      );
    }
  }
  background() {
    const c = this.ctx,
      w = this.w,
      h = this.h;
    const g = c.createRadialGradient(
      w / 2,
      h * 0.44,
      0,
      w / 2,
      h * 0.5,
      Math.max(w, h) * 0.71,
    );
    g.addColorStop(0, "#414d5d");
    g.addColorStop(1, "#252d39");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    const center = this.point([w / 2, h / 2]),
      step = Math.max(1, 2 ** Math.ceil(Math.log2(13 / this.scale))),
      half = Math.ceil((w + h) / this.scale / this.se / step) * step;
    const [x, z] = center.map((v) => Math.round(v / step) * step);
    if (this.grid)
      for (let i = -half; i <= half; i += step) {
        for (const k of [0, 1]) {
          const axis = (k ? z : x) + i,
            a = k ? [x - half, 0, axis] : [axis, 0, z - half],
            b = k ? [x + half, 0, axis] : [axis, 0, z + half];
          const color =
            axis === 0
              ? k
                ? "#c783874f"
                : "#77a5cd60"
              : axis % (step * 5) === 0
                ? "#9eb6cf30"
                : "#9eb6cf16";
          line(c, this.project(a), this.project(b), color);
        }
      }
    if (this.rows.length && this.heights.size < 3000) {
      c.save();
      c.fillStyle = "#0a121d42";
      c.filter = "blur(9px)";
      c.beginPath();
      for (const key of this.heights.keys()) {
        const [u, v] = key.split(",").map(Number);
        const p = [
          [0, 0],
          [0, 1],
          [1, 1],
          [1, 0],
        ].map(([dx, dz]) => this.project([u + dx + 0.35, -0.18, v + dz]));
        c.moveTo(...p[0]);
        for (let j = 1; j < 4; j++) c.lineTo(...p[j]);
        c.closePath();
      }
      c.fill();
      c.restore();
    }
  }
  paint(r, p) {
    const ctx = this.ctx,
      { x, z, h, f, type } = r,
      top = f.Side === "top",
      seed = Math.abs((x * 71 + z * 107 + x * z * 31) % 53);
    const light = top
      ? 1.07
      : f.Side === "+x"
        ? 0.68
        : f.Side === "-z"
          ? 0.64
          : 0.86;
    const shade =
      top &&
      ((this.heights.get(`${x - 1},${z}`) || 0) > h + 1 ||
        (this.heights.get(`${x},${z - 1}`) || 0) > h + 1);
    const tintK =
      light *
      (shade ? 0.84 : 1) *
      (1 + (seed / 53 - 0.5) * (f.Body ? 0.06 : 0.13));
    const base = hue(type);
    path(ctx, p, tint(base, tintK));
    const local = (u, v) =>
      [0, 1].map(
        (i) => p[0][i] + u * (p[1][i] - p[0][i]) + v * (p[3][i] - p[0][i]),
      );
    const patch = (u, v, w, t, color) =>
      path(
        ctx,
        [local(u, v), local(u + w, v), local(u + w, v + t), local(u, v + t)],
        color,
        null,
      );
    if (this.scale > 10) {
      if (top) {
        if (type === "河水" || type === "冰") {
          patch(0.18, 0.15, 0.05, 0.55, "#d5ffff88");
          if (seed % 2 === 1) patch(0.42, 0.54, 0.04, 0.3, "#d5ffff66");
        } else if (type === "木板") {
          line(ctx, p[0], p[1], "#4c3728ac", 1.4);
          patch(0.2, 0.15, 0.45, 0.04, "#ffe3a257");
          patch(0.68, 0.56, 0.22, 0.06, "#55392144");
        } else if (["草地", "苔藓", "草甸"].includes(type)) {
          patch(0.1 + seed / 120, 0.23, 0.15, 0.08, "#366d382e");
          patch(0.3, 0.48, 0.08, 0.14, "#eeffa54d");
          if (seed % 11 === 1) {
            patch(0.29, 0.55, 0.18, 0.18, "#fff5aa");
            patch(0.63, 0.33, 0.2, 0.2, "#ffd066");
          }
        } else if (["红瓦", "屋檐", "屋脊"].includes(type))
          patch(0.02, 0, 0.05, 1, "#61291742");
        line(ctx, p[0], p[1], "#ffffff22", 0.7);
      } else if (type === "墙体") {
        const xSide = f.Side.endsWith("x");
        const panel = (u, v, w, d, color) =>
          xSide ? patch(v, u, d, w, color) : patch(u, v, w, d, color);
        if ((xSide ? z : x) % 3 === 1 && f.Side === "+z") {
          panel(0.08, 0, 0.84, 0.78, "#67402b");
          panel(0.18, 0, 0.64, 0.67, "#855237");
          panel(0.58, 0.32, 0.12, 0.05, "#ffca63");
        } else {
          panel(0.1, 0.26, 0.8, 0.49, "#774532");
          panel(0.18, 0.31, 0.64, 0.37, "#ffdf92");
          panel(0.46, 0.3, 0.07, 0.4, "#955735");
          panel(0.16, 0.49, 0.7, 0.04, "#955735");
        }
      } else if (type === "树干" || type === "木桩") {
        line(ctx, p[0], p[1], "#ffe8a547", 1.2);
      } else if (type === "泥土" || type === "页岩") {
        patch(0.21, 0.15, 0.2, 0.18, "#27253a26");
        patch(0.65, 0.6, 0.22, 0.17, "#ffffff12");
      } else if (type === "晶石" || type === "矿脉")
        path(ctx, [p[0], p[1], p[2]], "#eadbff4f", null);
    }
    if (this.wire) path(ctx, p, null, "#cbe8ff80", 0.85);
  }
}
import { tag, hue } from "./catalog.mjs";
export { Viewport };
