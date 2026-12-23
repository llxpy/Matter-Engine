import { PoseUploads } from "./poses.mjs";
import { ResourceScheduler } from "./resources.mjs";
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
    this.resources = new ResourceScheduler();
    this.transforms = new Float32Array(256 * 8);
    this.uploads = new PoseUploads();
    gl.uniformBlockBinding(
      this.program,
      gl.getUniformBlockIndex(this.program, "PartTransforms"),
      0,
    );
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

  setMotion(state) {
    const next =
      !this.poseDirty &&
      !state.full &&
      this.poses === state.byId &&
      state.sequence === this.poseSequence + 1;
    this.poseChanges = next ? state.changes : null;
    // A conservative high-water mark between full tables keeps camera-only
    // redraws and sparse ticks from scanning sleeping transforms for depth.
    if (!next) this.displacement = 0;
    for (const p of this.poseChanges ?? state.分块) {
      this.displacement = Math.max(
        this.displacement,
        Math.hypot(p.重心[0] - p.原重心[0], p.重心[2] - p.原重心[2]),
      );
    }
    this.poses = state.byId;
    this.poseSequence = state.sequence;
    this.poseDirty = true;
  }
  // Part slots are stable until a topology edit. Both passes read the same
  // GPU table, so a camera-only redraw needs no transform upload.
  bindTransforms() {
    const gl = this.gl,
      data = this.transforms;
    if (!this.poseLease) {
      this.poseLease = this.resources.acquire(Symbol("poses"), () => {
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
        gl.bufferData(gl.UNIFORM_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
        return {
          value: buffer,
          bytes: data.byteLength,
          dispose: () => gl.deleteBuffer(buffer),
        };
      });
      data.fill(NaN);
      this.poseChanges = null;
      this.poseDirty = true;
    }
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.poseLease.value);
    if (!this.poseDirty) return;
    // If a reader skipped a frame or changed worlds, compare the complete
    // cached table. A delta alone only describes the last read.
    const delta = this.poseChanges;
    const pending = this.uploads;
    for (let j = 0; j < (delta ?? this.groups).length; j++) {
      const i = delta ? this.slotById.get(delta[j].首编号) : j;
      if (i === undefined) continue;
      const p = this.poses?.get(this.groups[i].id),
        k = i * 8;
      // Compare at the actual GPU precision, preserving f64 for picking.
      const x = Math.fround(p?.重心[0] ?? 0),
        y = Math.fround(p?.重心[1] ?? 0),
        z = Math.fround(p?.重心[2] ?? 0),
        a = Math.fround(p?.原重心[0] ?? 0),
        b = Math.fround(p?.原重心[1] ?? 0),
        c = Math.fround(p?.原重心[2] ?? 0),
        cos = Math.fround(p?.cos ?? 1),
        sin = Math.fround(p?.sin ?? 0);
      if (
        data[k] === a &&
        data[k + 1] === b &&
        data[k + 2] === c &&
        data[k + 3] === cos &&
        data[k + 4] === x &&
        data[k + 5] === y &&
        data[k + 6] === z &&
        data[k + 7] === sin
      )
        continue;
      data[k] = a;
      data[k + 1] = b;
      data[k + 2] = c;
      data[k + 3] = cos;
      data[k + 4] = x;
      data[k + 5] = y;
      data[k + 6] = z;
      data[k + 7] = sin;
      pending.mark(i);
    }
    this.uploadBytes = pending.flush(gl, data);
    this.poseDirty = false;
  }
  transform(v, id, inverse = false, vector = false) {
    const pose = this.poses?.get(id);
    if (!pose) return v;
    const from = inverse ? pose.重心 : pose.原重心,
      to = inverse ? pose.原重心 : pose.重心;
    const x = v[0] - (vector ? 0 : from[0]),
      z = v[2] - (vector ? 0 : from[2]);
    const c = pose.cos,
      s = inverse ? -pose.sin : pose.sin;
    return [
      x * c - z * s + (vector ? 0 : to[0]),
      v[1] + (vector ? 0 : to[1] - from[1]),
      x * s + z * c + (vector ? 0 : to[2]),
    ];
  }
  localPoint(p, f) {
    const pose = this.poses?.get(f.Part);
    if (!pose) return this.point(p, f.High);
    const y = f.High + pose.重心[1] - pose.原重心[1],
      [x, z] = this.point(p, y);
    const v = this.transform([x, y, z], f.Part, true);
    return [v[0], v[2]];
  }
  pick(p) {
    const { 射线起点: origin, 方向: direction } = this.ray(p);
    let a = origin,
      d = direction,
      lastPart;
    let closest = Infinity,
      hit = null;
    for (const { v, f } of this.rows) {
      if (this.level && this.poses?.get(f.Part)?.hidden) continue;
      // Local edits can split a group into several runs. Reuse each run's ray.
      if (lastPart !== f.Part) {
        a = this.transform(origin, f.Part, true);
        d = this.transform(direction, f.Part, true, true);
        lastPart = f.Part;
      }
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
  gridBuffers(vertices, indices, selection, slots) {
    const gl = this.gl;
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
    this.partVbo = slots ? gl.createBuffer() : null;
    if (slots) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
      gl.bufferData(gl.ARRAY_BUFFER, slots, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(7);
      gl.vertexAttribPointer(7, 1, gl.UNSIGNED_BYTE, false, 0, 0);
    }
    gl.bindVertexArray(null);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.flags);
    gl.bufferData(gl.ARRAY_BUFFER, selection.byteLength, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);
    const { vao, vbo, ebo, flags, partVbo } = this;
    return {
      bytes:
        vertices.byteLength +
        indices.byteLength +
        selection.byteLength +
        (slots?.byteLength ?? 0),
      dispose() {
        gl.deleteVertexArray(vao);
        if (partVbo) gl.deleteBuffer(partVbo);
        for (const buffer of [vbo, ebo, flags]) gl.deleteBuffer(buffer);
      },
    };
  }
  writeQuad({ v, f }, vertices, i) {
    const params = resolveStyle(f, this.styles);
    if (f.Cut) {
      for (let k = 0; k < 6; k++) params[k] *= 0.39;
      params[10] = 0.92;
    }
    if (f.Stress) {
      const t = 0.22 + (0.72 * f.Stress) / 100;
      for (let k = 0; k < 6; k++)
        params[k] += ([1, 0.38, 0.1][k % 3] - params[k]) * t;
    }
    for (let j = 0; j < 4; j++) {
      const off = i * 80 + j * 20;
      vertices.set(v[j], off);
      vertices.set(normals[f.Side], off + 3);
      vertices.set(params, off + 6);
    }
  }
  addSlot({ f }, i) {
    const key = `${f.Cell.X},${f.Cell.Z}`;
    if (!this.slots.has(key)) this.slots.set(key, new Set());
    this.slots.get(key).add(i);
  }
  // A bond edit changes only surface topology, never the height or footprint.
  // Other edit types and capacity growth use the normal complete mesh path.
  patchBonds(events, request) {
    if (
      !this.slots ||
      !events?.length ||
      !events.every(
        (e) => e.连接 || (this.dynamic && !e.失败 && e.指令?.动作 === "物理步"),
      )
    )
      return false;
    const cells = new Map();
    for (const e of events)
      for (const { X, Z } of e.更新格 ?? []) cells.set(`${X},${Z}`, [X, Z]);
    if (!cells.size || cells.size > 65536) return false;
    const m = request({
      动作: this.dynamic ? "局部网格" : "网格",
      范围: [...cells.values()],
    });
    const holes = [];
    for (const key of cells.keys())
      for (const i of this.slots.get(key) ?? []) holes.push(i);
    const count = m.Faces?.length || 0;
    if ((this.rows.length - holes.length + count) * 80 > this.gridSize)
      return false;
    if (this.dynamic) {
      // A split preserves the original minimum ID on one child. Append slots
      // for new IDs; never renumber unrelated faces to match the sorted table.
      if (
        !this.poses ||
        this.groups.some((g) => !this.poses.has(g.id)) ||
        m.Faces?.some((f) => !this.poses.has(f.Part))
      )
        return false;
      for (const id of this.poses.keys()) {
        if (this.slotById.has(id)) continue;
        this.slotById.set(id, this.groups.length);
        this.groups.push({ id });
      }
    }
    this.aim = null;
    this.snapshot = null;
    for (const key of cells.keys()) this.slots.delete(key);
    holes.sort((a, b) => a - b);
    const changed = new Set();
    for (let j = 0; j < count; j++) {
      const slot = holes[j] ?? this.rows.length;
      const row = { f: m.Faces[j], v: m.Vertices.slice(4 * j, 4 * j + 4) };
      this.rows[slot] = row;
      this.addSlot(row, slot);
      changed.add(slot);
    }
    // Consume holes from the back so the dense tail is always a live quad.
    for (let j = holes.length - 1; j >= count; j--) {
      const slot = holes[j],
        tail = this.rows.pop();
      if (slot === this.rows.length) continue;
      const { X, Z } = tail.f.Cell,
        owner = this.slots.get(`${X},${Z}`);
      owner.delete(this.rows.length);
      owner.add(slot);
      this.rows[slot] = tail;
      changed.add(slot);
    }
    const slots = [...changed]
      .filter((i) => i < this.rows.length)
      .sort((a, b) => a - b);
    const gl = this.gl,
      buf = new Float32Array(slots.length * 80),
      partSlots = this.dynamic ? new Uint8Array(slots.length * 4) : null;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    for (let first = 0; first < slots.length; ) {
      let end = first;
      do {
        const row = this.rows[slots[end]];
        this.writeQuad(row, buf, end);
        partSlots?.fill(this.slotById.get(row.f.Part), end * 4, end * 4 + 4);
        end++;
      } while (end < slots.length && slots[end] === slots[end - 1] + 1);
      gl.bufferSubData(
        gl.ARRAY_BUFFER,
        slots[first] * 320,
        buf,
        first * 80,
        (end - first) * 80,
      );
      if (partSlots) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
        gl.bufferSubData(
          gl.ARRAY_BUFFER,
          slots[first] * 4,
          partSlots,
          first * 4,
          (end - first) * 4,
        );
        gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      }
      first = end;
    }
    this.lastPatch = { cells: cells.size, quads: slots.length };
    return true;
  }
  clearAim() {
    if (!this.aim) return;
    this.aim = null;
    this.draw();
  }
  mesh(m, scene) {
    this.aim = null;
    this.level = !!scene.对象;
    this.dynamic = !!scene.分块动力学 || this.level;
    this.poses = null;
    this.poseChanges = null;
    this.slotById = new Map();
    this.uploadBytes = 0;
    this.displacement = 0;
    this.poseDirty = true;
    this.groups = [];
    this.lattice = !!scene.界面?.点击载荷 || !!scene.分块动力学;
    if (scene.街区) {
      const key = JSON.stringify([scene.街区, scene.材质]);
      if (this.bay && this.bayKey === key) return;
      if (this.bay?.updateLook(scene)) {
        this.bayKey = key;
        this.snapshot = m;
        return;
      }
      const next = new BayRenderer(this.gl, scene, this.resources);
      this.gridLease?.release();
      this.gridLease = this.selection = null;
      this.poseLease?.release();
      this.poseLease = null;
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
      n = m.Faces?.length || 0;
    this.styles = new Map((scene.材质 || []).map((t) => [t.名称, t]));
    this.high = 0;
    this.snapshot = m;
    // Spare slots are reserved only in brush mode. Every quad has the same
    // winding, so opening a crack requires zero index-buffer changes.
    this.slots = this.lattice ? new Map() : null;
    const capacity = this.slots
      ? n + Math.min(1024, Math.max(32, Math.ceil(n / 4)))
      : n;
    const vertices = new Float32Array(capacity * 80);
    this.rows = (m.Faces || []).map((f, i) => {
      this.high = Math.max(this.high, f.High);
      return { v: m.Vertices.slice(i * 4, i * 4 + 4), f };
    });
    if (this.dynamic) this.rows.sort((a, b) => a.f.Part - b.f.Part);
    const partSlots = this.dynamic ? new Uint8Array(capacity * 4) : null;
    this.rows.forEach((row, i) => {
      const id = row.f.Part;
      if (!i || this.groups.at(-1).id !== id) {
        this.slotById.set(id, this.groups.length);
        this.groups.push({ id });
      }
      partSlots?.fill(this.groups.length - 1, i * 4, i * 4 + 4);
      this.writeQuad(row, vertices, i);
      if (this.slots) this.addSlot(row, i);
    });
    const indices = new Uint32Array(capacity * 6);
    indices.set(m.Indices || []);
    for (let i = n; i < capacity; i++) {
      const k = i * 4;
      indices.set([k, k + 1, k + 2, k, k + 2, k + 3], i * 6);
    }
    this.selection = new Uint8Array(capacity * 4);
    this.lastPatch = null;
    if (
      this.gridLease &&
      !!this.partVbo === !!partSlots &&
      this.gridSize === vertices.length &&
      this.indexSize === indices.length
    ) {
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices);
      gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, indices);
      if (partSlots) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, partSlots);
      }
      gl.bindVertexArray(null);
    } else {
      this.gridLease?.release();
      this.gridLease = this.resources.acquire(Symbol("grid"), () =>
        this.gridBuffers(vertices, indices, this.selection, partSlots),
      );
      this.gridSize = vertices.length;
      this.indexSize = indices.length;
    }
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
    if (this.dynamic)
      rows = rows.map(({ v, f }) => ({
        v: v.map((p) => this.transform(p, f.Part)),
      }));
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
    if (
      this.dynamic &&
      !this.level &&
      !predicate &&
      (!this.poses?.size ||
        [...this.poses.values()].every((p) =>
          p.原重心.every((x, i) => x === p.重心[i]),
        ))
    )
      this.base *= 0.7;
    this.pan = [(-(l + q) * this.base) / 2, (-(t + b) * this.base) / 2];
  }

  draw(selected = null) {
    if (this.bay) {
      this.bay.draw();
      return;
    }
    this.resize();
    this.camera();
    this.scale = this.base * this.zoom;
    this.offsetX = this.w / 2 + this.pan[0];
    this.offsetY = this.h / 2 + this.pan[1] + 5;
    // Reserve the dock before projecting, so both picking and rendering use
    // the same visible region. Compact canvases stack the controls above it.
    const dock =
      this.lattice &&
      this.canvas.parentElement.querySelector("#hud[data-bonds]:not([hidden])");
    if (dock) {
      dock.toggleAttribute("data-small", this.w < 1040 || this.h < 530);
      const vertical = this.w < 620 && this.h >= 520;
      const extent = vertical ? this.h : this.w;
      const inset = Math.min(
        extent * 0.54,
        (vertical ? dock.offsetHeight : dock.offsetWidth) + 20,
      );
      this.scale *= (extent - inset) / extent;
      if (vertical) this.offsetY += ((dock.style.top ? 1 : -1) * inset) / 2;
      else this.offsetX += ((dock.style.left ? 1 : -1) * inset) / 2;
    }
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
      this.grid || (this.dynamic && !this.level)
        ? Math.max(1, 2 ** Math.ceil(Math.log2(13 / this.scale)))
        : 0,
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!this.rows.length) return;
    // Pure transforms and camera rotation do not affect local bounds or
    // highlight flags. Editor predicates can change without changing identity.
    const refreshRows =
      !this.dynamic ||
      this.newMesh ||
      selected ||
      this.hadSelection ||
      this.lastAim !== this.aim ||
      this.lastCenter !== this.center;
    let changed = this.newMesh,
      far = refreshRows ? 1 : this.localFar;
    if (refreshRows) {
      for (let i = 0; i < this.rows.length; i++) {
        const { f } = this.rows[i],
          flag = Number(
            !!selected?.(f) ||
              !!(
                this.aim &&
                f.Side === "top" &&
                this.aim.some((c) => c.X === f.Cell.X && c.Z === f.Cell.Z)
              ),
          );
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
      this.hadSelection = !!selected;
      this.lastAim = this.aim;
      this.lastCenter = this.center;
      this.localFar = far;
    }
    if (changed) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.flags);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.selection);
      this.newMesh = false;
    }
    loc = setup(this.program);
    gl.uniform3fv(loc("center"), this.center);
    if (this.dynamic) far = far * 2 + this.displacement;
    gl.uniform2f(loc("depth"), this.up, far);
    gl.uniform1i(loc("wire"), this.wire ? 1 : 0);
    gl.uniform1i(loc("lattice"), this.lattice ? 1 : 0);
    gl.bindVertexArray(this.vao);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    this.bindTransforms();
    const shadow = loc("shadowPass");
    const drawGroups = () =>
      gl.drawElements(gl.TRIANGLES, this.rows.length * 6, gl.UNSIGNED_INT, 0);
    if (this.dynamic) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1i(shadow, 1);
      drawGroups();
      gl.disable(gl.BLEND);
      gl.clear(gl.DEPTH_BUFFER_BIT);
    }
    gl.uniform1i(shadow, 0);
    drawGroups();
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(null);
  }
}
export { Viewport };
