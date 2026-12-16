import { BayRenderer, bindBay } from "./bay.mjs";
import { resolveStyle } from "./look.mjs";
import {
  linkProgram,
  hardwareContext,
  sceneVertex,
  sceneFragment,
  gridVertex,
  gridFragment,
} from "./raster.mjs";
const normals = {
  top: [0, 1, 0],
  bottom: [0, -1, 0],
  "+x": [1, 0, 0],
  "-x": [-1, 0, 0],
  "+z": [0, 0, 1],
  "-z": [0, 0, -1],
};
class Viewport {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = (this.gl = hardwareContext(canvas));
    this.program = linkProgram(gl, sceneVertex, sceneFragment);
    this.sky = linkProgram(gl, gridVertex, gridFragment);
    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer();
    this.ebo = gl.createBuffer();
    this.flags = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ebo);
    let offset = 0;
    [3, 3, 3, 3, 4, 4].forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, 80, offset);
      offset += size * 4;
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.flags);
    gl.enableVertexAttribArray(6);
    gl.vertexAttribPointer(6, 1, gl.UNSIGNED_BYTE, false, 0, 0);
    gl.bindVertexArray(null);
    canvas.addEventListener("webglcontextlost", () => {
      const el = document.getElementById("notice");
      if (el) el.textContent = "显卡上下文已丢失，请重新打开页面。";
    });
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
    const { 射线起点: a, 方向: d } = this.ray(p);
    let closest = Infinity,
      hit = null;
    for (const { v, f } of this.rows) {
      const n = normals[f.Side],
        i = n[0] ? 0 : n[1] ? 1 : 2;
      if (n[i] * d[i] >= 0) continue;
      const t = (v[0][i] - a[i]) / d[i];
      if (t < 0 || t >= closest) continue;
      if (
        v[0].every(
          (x, k) =>
            k === i ||
            (a[k] + t * d[k] >= Math.min(x, v[2][k]) &&
              a[k] + t * d[k] <= Math.max(x, v[2][k])),
        )
      ) {
        closest = t;
        hit = f;
      }
    }
    return hit;
  }
  gridAt(p) {
    const f = this.pick(p);
    return f ? [f.Cell.X, f.Cell.Z] : this.point(p).map(Math.floor);
  }
  resize() {
    const el = this.canvas,
      dpr = window.devicePixelRatio || 1;
    this.w = Math.max(1, el.clientWidth);
    this.h = Math.max(1, el.clientHeight);
    const w = Math.round(this.w * dpr),
      h = Math.round(this.h * dpr);
    if (el.width !== w || el.height !== h) {
      el.width = w;
      el.height = h;
    }
  }
  mesh(m, scene) {
    if (scene.街区) {
      const key = JSON.stringify([scene.街区, scene.材质]);
      if (this.bay && this.bayKey === key) return;
      const next = new BayRenderer(this.gl, scene);
      if (this.bay && this.bay.cfg.初始机位 === next.cfg.初始机位) {
        const { eye, yaw, pitch, fov } = this.bay;
        Object.assign(next, { eye, yaw, pitch, fov });
      }
      this.releaseBay?.();
      this.bay = next;
      this.bayKey = key;
      this.snapshot = m;
      this.rows = [];
      this.releaseBay = bindBay(next);
      return;
    }
    if (this.bay) {
      this.releaseBay();
      this.releaseBay = null;
      this.bay = null;
      delete this.canvas.dataset.triangles;
      delete this.canvas.dataset.quality;
    }

    const gl = this.gl,
      styles = new Map((scene.材质 || []).map((t) => [t.名称, t]));
    this.high = 0;
    const vertices = new Float32Array((m.Faces?.length || 0) * 80);
    this.snapshot = m;
    this.rows = (m.Faces || []).map((f, i) => {
      this.high = Math.max(this.high, f.High);
      const v = m.Vertices.slice(4 * i, 4 * i + 4),
        params = resolveStyle(f, styles);
      for (let j = 0; j < 4; j++) {
        const off = i * 80 + j * 20;
        vertices.set(v[j], off);
        vertices.set(normals[f.Side], off + 3);
        vertices.set(params, off + 6);
      }
      return { v, f };
    });
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.bufferData(
      gl.ELEMENT_ARRAY_BUFFER,
      new Uint32Array(m.Indices || []),
      gl.STATIC_DRAW,
    );
    gl.bindVertexArray(null);
    this.selection = new Uint8Array(this.rows.length * 4);
    this.newMesh = true;
  }
  fit(predicate = null, orient = false) {
    if (this.bay) {
      if (orient) this.bay.camera(this.bay.cfg.初始机位);
      this.resize();
      return;
    }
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
    const pad = predicate ? 0.59 : 0.88;
    this.base = Math.max(
      0.0000001,
      Math.min(
        (this.w * pad) / Math.max(q - l, 0.1),
        Math.max(this.h - 92, this.h * 0.69) / Math.max(b - t, 0.1),
        100,
      ),
    );
    this.pan = [(-(l + q) * this.base) / 2, (-(t + b) * this.base) / 2];
  }

  draw(selected = () => false) {
    if (this.bay) {
      this.bay.draw();
      return;
    }
    this.resize();
    this.camera();
    this.scale = this.base * this.zoom;
    this.offsetX = this.w / 2 + this.pan[0];
    this.offsetY = this.h / 2 + this.pan[1] + 5;
    const gl = this.gl;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    const setup = (program) => {
      gl.useProgram(program);
      const loc = (k) => gl.getUniformLocation(program, k);
      gl.uniform4f(loc("camera"), this.ca, this.sa, this.ce, this.se);
      gl.uniform4f(
        loc("screen"),
        (2 * this.offsetX) / this.w - 1,
        1 - (2 * this.offsetY) / this.h,
        (2 * this.scale) / this.w,
        (2 * this.scale) / this.h,
      );
      return loc;
    };
    let loc = setup(this.sky);
    gl.uniform3f(
      loc("center"),
      this.center[0],
      this.center[1] * this.up,
      this.center[2],
    );
    gl.uniform1f(
      loc("stepSize"),
      this.grid ? Math.max(1, 2 ** Math.ceil(Math.log2(13 / this.scale))) : 0,
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!this.rows.length) return;
    let changed = this.newMesh,
      far = 1;
    for (let i = 0; i < this.rows.length; i++) {
      const { f } = this.rows[i],
        flag = Number(!!selected(f));
      if (this.selection[4 * i] !== flag) {
        this.selection.fill(flag, i * 4, i * 4 + 4);
        changed = true;
      }
      far = Math.max(
        far,
        Math.abs(f.Cell.X - this.center[0]) +
          Math.abs(f.Cell.Z - this.center[2]) +
          Math.max(this.center[1], this.high - this.center[1]) +
          4,
      );
    }
    if (changed) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.flags);
      gl.bufferData(gl.ARRAY_BUFFER, this.selection, gl.DYNAMIC_DRAW);
      this.newMesh = false;
    }
    loc = setup(this.program);
    gl.uniform3fv(loc("center"), this.center);
    gl.uniform2f(loc("depth"), this.up, far);
    gl.uniform1i(loc("wire"), this.wire ? 1 : 0);
    gl.bindVertexArray(this.vao);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.drawElements(gl.TRIANGLES, this.rows.length * 6, gl.UNSIGNED_INT, 0);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(null);
  }
}
export { Viewport };
