import { workshopLabels } from "./workshop.mjs";
import { linkProgram, gridVertex, hardwareContext } from "./raster.mjs";
import { coastVertex, coastSky, coastFragment } from "./coast-shaders.mjs";
import {
  cityGeometry,
  coupeGeometry,
  coupeColor,
  coastConfig,
  coastRandom,
  coastAdd,
  coastUnit,
  coastCross,
} from "./coast.mjs";
import { ResourceScheduler, visibleSphere } from "./resources.mjs";

function uploadGeometry(gl, data) {
  const vao = gl.createVertexArray(),
    vbo = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  for (let i = 0; i < 4; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, i === 3 ? 1 : 3, gl.FLOAT, false, 40, i * 12);
  }
  gl.bindVertexArray(null);
  return {
    value: { vao, count: data.length / 10 },
    bytes: data.byteLength,
    dispose() {
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(vbo);
    },
  };
}
function districtKey(scene) {
  const cfg = coastConfig(scene.街区);
  // The unlit fixture currently has different geometry and occupancy.
  return JSON.stringify([
    cfg.种子,
    cfg.车辆,
    cfg.楼栋,
    cfg.楼高,
    cfg.棕榈密度,
    cfg.台灯 === 0,
    scene.材质?.filter((m) => m.名称 !== "车漆"),
  ]);
}
function gatherCars(gl, program, cars) {
  gl.useProgram(program);
  gl.uniform1i(gl.getUniformLocation(program, "carCount"), cars.length);
  if (cars.length)
    gl.uniform2fv(
      gl.getUniformLocation(program, "vehicles[0]"),
      new Float32Array(cars.flatMap((c) => c.slice(0, 2))),
    );
}
class BayRenderer {
  constructor(gl, scene, resources = new ResourceScheduler()) {
    this.resources = resources;
    this.models = new Map();
    this.gl = gl;
    this.canvas = gl.canvas;
    this.cfg = coastConfig(scene.街区);
    this.key = districtKey(scene);
    this.high = this.cfg.画质 === "高";

    this.textures = [];
    this.programs = [];
    this.frames = [];
    try {
      this.initialize(scene);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }
  initialize(scene) {
    const { gl, resources } = this;
    const program = (v, f) => {
      const id = linkProgram(gl, v, f);
      this.programs.push(id);
      return id;
    };
    this.main = program(coastVertex, coastFragment);
    this.sky = program(gridVertex, coastSky);
    this.depth = program(
      coastVertex,
      `#version 300 es
 precision highp float;void main(){}`,
    );

    const {
      cars,
      shopStart,
      occupancy,

      data,
      groundEnd,
      groundDetails,
      glowStart,
      count,
    } = cityGeometry(scene);
    gatherCars(gl, this.main, cars);
    this.cars = cars.map(([x, z, front]) => ({
      position: [x, 0.8, z],
      near: Math.abs(z) < 35,
      placement: [x, z, front],
    }));
    this.updatePaint(scene);
    this.staticCount = count;
    this.shopStart = shopStart;
    this.glowStart = glowStart;
    this.groundEnd = groundEnd;
    this.groundDetails = groundDetails;
    this.geometry = resources.acquire(Symbol("district"), () =>
      uploadGeometry(gl, data),
    );
    this.vao = this.geometry.value.vao;
    const rnd = coastRandom(this.cfg.种子),
      tex = this.newTexture(0, true);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      256,
      256,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      Uint8Array.from({ length: 65536 }, () => rnd() * 255),
    );
    this.noise = tex;

    this.shadowTarget = this.newFrame();
    this.shadow = this.newTexture(2);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_COMPARE_MODE,
      gl.COMPARE_REF_TO_TEXTURE,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.newTexture(4);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      workshopLabels(),
    );
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    const volume = gl.createTexture();
    this.textures.push(volume);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_3D, volume);
    gl.texImage3D(
      gl.TEXTURE_3D,
      0,
      gl.R8,
      256,
      128,
      256,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      occupancy,
    );
    for (const axis of [
      gl.TEXTURE_WRAP_S,
      gl.TEXTURE_WRAP_T,
      gl.TEXTURE_WRAP_R,
    ])
      gl.texParameteri(gl.TEXTURE_3D, axis, gl.CLAMP_TO_EDGE);
    gl.texParameteri(
      gl.TEXTURE_3D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    gl.generateMipmap(gl.TEXTURE_3D);
    this.camera(this.cfg.初始机位);
    this.updateSun();
    this.renderShadow();
    this.benchDepth(shopStart);
    this.count =
      count +
      this.cars.reduce((n, c) => n + this.models.get(c.near).value.count, 0);
    this.captureStreet();
  }
  updatePaint(scene) {
    const gl = this.gl,
      paint = scene.材质?.find((m) => m.名称 === "车漆");
    gl.useProgram(this.main);
    gl.uniform1f(
      gl.getUniformLocation(this.main, "coatRoughness"),
      paint?.粗糙度 ?? 0.19,
    );
    this.cars.forEach((car, i) => {
      const color = paint?.底色
        ? parseInt(paint.底色.slice(1), 16)
        : coupeColor(i);
      car.paint = [color >> 16, (color >> 8) & 255, color & 255].map(
        (v) => v / 255,
      );
    });
  }
  updateLook(scene) {
    if (this.testing || this.key !== districtKey(scene)) return false;
    this.cancelPhoto?.();
    const prev = this.cfg,
      next = coastConfig(scene.街区);
    this.cfg = next;
    this.updatePaint(scene);
    if (prev.初始机位 !== next.初始机位) this.camera(next.初始机位);
    const sun =
      prev.太阳高度 !== next.太阳高度 || prev.太阳方位 !== next.太阳方位;
    if (prev.画质 !== next.画质) this.high = next.画质 === "高";
    if (sun || prev.画质 !== next.画质) {
      this.updateSun();
      this.renderShadow();
    }
    if (
      sun ||
      ["台灯", "磨损", "雾量", "湿度", "画质"].some((k) => prev[k] !== next[k])
    )
      this.captureStreet();
    return true;
  }
  // Static perspective shadow, looking down from the task light at the worktop.
  benchDepth(start) {
    const g = this.gl,
      tex = this.newTexture(6),
      fbo = this.newFrame();
    g.texStorage2D(g.TEXTURE_2D, 1, g.DEPTH_COMPONENT24, 2048, 2048);
    g.texParameteri(
      g.TEXTURE_2D,
      g.TEXTURE_COMPARE_MODE,
      g.COMPARE_REF_TO_TEXTURE,
    );
    g.bindFramebuffer(g.FRAMEBUFFER, fbo);
    g.framebufferTexture2D(
      g.FRAMEBUFFER,
      g.DEPTH_ATTACHMENT,
      g.TEXTURE_2D,
      tex,
      0,
    );
    g.drawBuffers([g.NONE]);
    g.readBuffer(g.NONE);
    this.ensure();
    g.viewport(0, 0, 2048, 2048);
    g.clear(g.DEPTH_BUFFER_BIT);
    g.useProgram(this.depth);
    const local = g.getUniformLocation(this.depth, "localPass");
    g.uniform1i(local, 1);
    g.bindVertexArray(this.vao);
    g.drawArrays(g.TRIANGLES, start, this.glowStart - start);
    g.bindVertexArray(null);
    g.uniform1i(local, 0);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
  }
  // Rasterize the surroundings once per scene; cars cannot reflect themselves.
  captureStreet() {
    const g = this.gl,
      size = 512;
    const probe = this.probe ?? g.createTexture(),
      target = g.createFramebuffer(),
      depth = g.createRenderbuffer();
    const saved = {
      eye: this.eye,
      w: this.w,
      h: this.h,
      fov: this.fov,
      high: this.high,
    };

    g.activeTexture(g.TEXTURE3);
    g.bindTexture(g.TEXTURE_CUBE_MAP, probe);
    if (!this.probe) {
      this.probe = probe;
      this.textures.push(probe);
      g.texStorage2D(g.TEXTURE_CUBE_MAP, 10, g.RGBA8, size, size);
    }
    g.texParameteri(
      g.TEXTURE_CUBE_MAP,
      g.TEXTURE_MIN_FILTER,
      g.LINEAR_MIPMAP_LINEAR,
    );
    g.bindTexture(g.TEXTURE_CUBE_MAP, null);
    g.bindFramebuffer(g.FRAMEBUFFER, target);
    g.bindRenderbuffer(g.RENDERBUFFER, depth);
    g.renderbufferStorage(g.RENDERBUFFER, g.DEPTH_COMPONENT24, size, size);
    g.framebufferRenderbuffer(
      g.FRAMEBUFFER,
      g.DEPTH_ATTACHMENT,
      g.RENDERBUFFER,
      depth,
    );
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, this.noise);
    this.w = this.h = size;
    this.eye = [4.6, 1.22, 2.6];
    this.fov = 90;
    this.high = false;
    g.viewport(0, 0, size, size);
    const axes = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];
    try {
      for (const [i, dir] of axes.entries()) {
        this.forward = dir;
        this.up = dir[1] ? [0, 0, dir[1]] : [0, -1, 0];
        this.right = coastCross(this.up, dir);
        g.framebufferTexture2D(
          g.FRAMEBUFFER,
          g.COLOR_ATTACHMENT0,
          g.TEXTURE_CUBE_MAP_POSITIVE_X + i,
          probe,
          0,
        );
        this.ensure();
        g.clear(g.DEPTH_BUFFER_BIT);
        g.disable(g.DEPTH_TEST);
        this.setUniforms(this.sky, false, true);
        g.drawArrays(g.TRIANGLES, 0, 3);
        this.setUniforms(this.main, false, true);
        g.enable(g.DEPTH_TEST);
        g.bindVertexArray(this.vao);
        g.drawArrays(g.TRIANGLES, 0, this.glowStart);
        g.bindVertexArray(null);
      }
    } finally {
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      g.deleteFramebuffer(target);
      g.deleteRenderbuffer(depth);
      Object.assign(this, saved);
    }
    g.activeTexture(g.TEXTURE3);
    g.bindTexture(g.TEXTURE_CUBE_MAP, probe);
    g.generateMipmap(g.TEXTURE_CUBE_MAP);
  }
  newTexture(unit, repeat = false) {
    const g = this.gl,
      t = g.createTexture();
    this.textures.push(t);
    g.activeTexture(g.TEXTURE0 + unit);
    g.bindTexture(g.TEXTURE_2D, t);
    for (const p of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER])
      g.texParameteri(g.TEXTURE_2D, p, g.LINEAR);
    for (const p of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T])
      g.texParameteri(g.TEXTURE_2D, p, repeat ? g.REPEAT : g.CLAMP_TO_EDGE);
    return t;
  }
  newFrame() {
    const t = this.gl.createFramebuffer();
    this.frames.push(t);
    return t;
  }
  dispose() {
    this.cancelPhoto?.();
    const g = this.gl;
    this.geometry?.release();
    this.mirror?.release();
    for (const lease of this.models.values()) lease.release();
    this.models.clear();
    this.resources.trim();
    this.textures.forEach((t) => g.deleteTexture(t));
    this.frames.forEach((t) => g.deleteFramebuffer(t));
    this.programs.forEach((t) => g.deleteProgram(t));
    delete this.canvas.dataset.photo;
  }
  camera(i) {
    this.shot = i;
    const [x, y, z, yaw, pitch, fov] = [
      [1.55, 1.46, 12.6, 0.022, 0.084, 62],
      [-8.5, 1.66, 5, 0.79, 0.21, 63],
      [1.2, 11.6, 22, -0.13, -0.19, 58],
      [2.1, 1.08, 7.55, 0.683, -0.055, 36],
      [-3.0, 1.12, -0.16, -0.75, -0.07, 38],
      [12.32, 1.685, 11.593, 1.913, 0.027, 55],
      [15.57, 1.93, 13.84, 1.19, -0.23, 43],
      [12.76, 1.67, 15.81, -0.812, 0.038, 66],
      [5.12, 1.56, 10.57, 1.92, 0.092, 57],
      [16.02, 1.92, 13.83, 1.044, -0.234, 37],
    ][i - 1];
    this.eye = [x, y, z];
    this.yaw = yaw;
    this.pitch = pitch;
    this.fov = fov;
  }
  updateSun() {
    const rad = Math.PI / 180,
      e = this.cfg.太阳高度 * rad,
      a = this.cfg.太阳方位 * rad;
    this.sun = [
      Math.sin(a) * Math.cos(e),
      Math.sin(e),
      -Math.cos(a) * Math.cos(e),
    ];
  }
  ensure() {
    const g = this.gl;
    if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE)
      throw Error("显卡无法创建街景渲染缓冲区");
  }
  // Keep bodies required by any pass; shadow maps outlive the meshes that cast them.
  scheduleCars(shadow = false) {
    const needed = new Set();
    for (const car of this.cars) {
      car.visible = shadow || visibleSphere(this, car.position, 2.7);
      car.reflected =
        !shadow && this.high && visibleSphere(this, car.position, 2.7, true);
      if (car.visible || car.reflected) needed.add(car.near);
    }
    for (const [near, lease] of this.models) {
      if (!needed.has(near)) {
        this.models.delete(near);
        lease.release(true);
      }
    }
    for (const near of needed) {
      if (!this.models.has(near))
        this.models.set(
          near,
          this.resources.acquire(near ? "coupe:near" : "coupe:far", () =>
            uploadGeometry(this.gl, coupeGeometry(near)),
          ),
        );
    }
  }
  drawCars(program, mirror) {
    const g = this.gl,
      placement = g.getUniformLocation(program, "placement"),
      paint = g.getUniformLocation(program, "vehiclePaint");
    for (const car of this.cars) {
      if (!(mirror ? car.reflected : car.visible)) continue;
      const model = this.models.get(car.near).value;
      g.bindVertexArray(model.vao);
      g.uniform3fv(placement, car.placement);
      if (paint) g.uniform3fv(paint, car.paint);
      g.drawArrays(g.TRIANGLES, 0, model.count);
    }
    g.uniform3f(placement, 0, 0, 0);
    g.bindVertexArray(this.vao);
  }
  renderShadow() {
    this.scheduleCars(true);
    const g = this.gl,
      s = this.high ? 2048 : 1024;
    g.activeTexture(g.TEXTURE2);
    g.bindTexture(g.TEXTURE_2D, this.shadow);
    g.texImage2D(
      g.TEXTURE_2D,
      0,
      g.DEPTH_COMPONENT24,
      s,
      s,
      0,
      g.DEPTH_COMPONENT,
      g.UNSIGNED_INT,
      null,
    );
    g.bindFramebuffer(g.FRAMEBUFFER, this.shadowTarget);
    g.framebufferTexture2D(
      g.FRAMEBUFFER,
      g.DEPTH_ATTACHMENT,
      g.TEXTURE_2D,
      this.shadow,
      0,
    );
    g.drawBuffers([g.NONE]);
    g.readBuffer(g.NONE);
    this.ensure();
    g.viewport(0, 0, s, s);
    g.clear(g.DEPTH_BUFFER_BIT);
    g.enable(g.DEPTH_TEST);
    g.disable(g.CULL_FACE);
    g.useProgram(this.depth);
    g.uniform1i(g.getUniformLocation(this.depth, "shadowPass"), 1);
    g.uniform3fv(g.getUniformLocation(this.depth, "sun"), this.sun);
    g.bindVertexArray(this.vao);
    g.drawArrays(
      g.TRIANGLES,
      this.groundDetails,
      this.glowStart - this.groundDetails,
    );
    this.drawCars(this.depth, false);
    g.bindVertexArray(null);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
  }
  resize() {
    const el = this.canvas,
      g = this.gl,
      dpr = window.devicePixelRatio || 1,
      w = Math.max(1, Math.round(el.clientWidth * dpr)),
      h = Math.max(1, Math.round(el.clientHeight * dpr));
    if (this.w !== w || this.h !== h) {
      this.w = el.width = w;
      this.h = el.height = h;
    }
    this.scheduleMirror(this.high);
  }
  scheduleMirror(required) {
    const { gl: g, w, h } = this;
    if (
      this.mirror &&
      (!required || this.mirror.value.w !== w || this.mirror.value.h !== h)
    ) {
      this.mirror.release();
      this.mirror = null;
    }
    if (!required || this.mirror) return;
    this.mirror = this.resources.acquire(Symbol("mirror"), () => {
      const color = g.createTexture(),
        target = g.createFramebuffer(),
        depth = g.createRenderbuffer();
      const dispose = () => {
        g.deleteFramebuffer(target);
        g.deleteRenderbuffer(depth);
        g.deleteTexture(color);
      };
      try {
        g.activeTexture(g.TEXTURE1);
        g.bindTexture(g.TEXTURE_2D, color);
        for (const p of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER])
          g.texParameteri(g.TEXTURE_2D, p, g.LINEAR);
        for (const p of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T])
          g.texParameteri(g.TEXTURE_2D, p, g.CLAMP_TO_EDGE);
        g.texImage2D(
          g.TEXTURE_2D,
          0,
          g.RGBA8,
          w,
          h,
          0,
          g.RGBA,
          g.UNSIGNED_BYTE,
          null,
        );
        g.bindFramebuffer(g.FRAMEBUFFER, target);
        g.framebufferTexture2D(
          g.FRAMEBUFFER,
          g.COLOR_ATTACHMENT0,
          g.TEXTURE_2D,
          color,
          0,
        );
        g.bindRenderbuffer(g.RENDERBUFFER, depth);
        g.renderbufferStorage(g.RENDERBUFFER, g.DEPTH_COMPONENT24, w, h);
        g.framebufferRenderbuffer(
          g.FRAMEBUFFER,
          g.DEPTH_ATTACHMENT,
          g.RENDERBUFFER,
          depth,
        );
        this.ensure();
        return { value: { color, target, w, h }, bytes: w * h * 8, dispose };
      } catch (e) {
        dispose();
        throw e;
      } finally {
        g.bindFramebuffer(g.FRAMEBUFFER, null);
      }
    });
  }
  basis() {
    const { yaw: a, pitch: e } = this;
    this.forward = [
      Math.sin(a) * Math.cos(e),
      Math.sin(e),
      -Math.cos(a) * Math.cos(e),
    ];
    this.right = [Math.cos(a), 0, Math.sin(a)];
    this.up = coastCross(this.right, this.forward);
  }
  setUniforms(program, mirror, capture = false) {
    const g = this.gl;
    g.useProgram(program);
    const u = (name) => g.getUniformLocation(program, name);
    for (const [key, v] of Object.entries({
      eye: this.eye,
      rightAxis: this.right,
      forwardAxis: this.forward,
      upAxis: this.up,
      sun: this.sun,
    }))
      g.uniform3fv(u(key), v);
    const f = Math.tan((this.fov * Math.PI) / 360);
    g.uniform2f(u("aperture"), (f * this.w) / this.h, f);
    g.uniform2fv(u("lens"), this.lens ?? [0, 0]);
    g.uniform2f(u("res"), this.w, this.h);
    g.uniform1f(u("benchPower"), this.cfg.台灯);
    g.uniform1f(u("patina"), this.cfg.磨损);
    g.uniform1f(u("wetness"), this.cfg.湿度);
    g.uniform1f(u("haze"), this.cfg.雾量);
    for (const [key, v] of Object.entries({
      mirror: +mirror,
      capture: +capture,
      streetEnv: 3,
      labels: 4,
      occupancy: 5,
      benchShadow: 6,
      grainTex: 0,
      mirrorTex: 1,
      shadowTex: 2,
      highQuality: +this.high,
    }))
      g.uniform1i(u(key), v);
  }
  pass(mirror) {
    const g = this.gl;
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(
      g.TEXTURE_2D,
      mirror || this.lens || !this.high ? this.noise : this.mirror.value.color,
    );
    g.bindFramebuffer(
      g.FRAMEBUFFER,
      mirror || this.lens ? this.mirror.value.target : null,
    );
    g.viewport(0, 0, this.w, this.h);
    g.disable(g.CULL_FACE);
    g.disable(g.DEPTH_TEST);
    g.clear(g.DEPTH_BUFFER_BIT);
    this.setUniforms(this.sky, mirror);
    g.drawArrays(g.TRIANGLES, 0, 3);
    this.setUniforms(this.main, mirror);
    g.enable(g.DEPTH_TEST);
    g.bindVertexArray(this.vao);
    const start = this.lens ? this.shopStart : mirror ? this.groundDetails : 0;
    g.drawArrays(g.TRIANGLES, start, this.glowStart - start);
    if (!this.lens) this.drawCars(this.main, mirror);
    if (this.high) {
      g.enable(g.BLEND);
      g.blendFunc(g.ONE, g.ONE);
      g.depthMask(false);
      g.drawArrays(
        g.TRIANGLES,
        this.glowStart,
        this.staticCount - this.glowStart,
      );
      g.depthMask(true);
      g.disable(g.BLEND);
    }
    g.bindVertexArray(null);
  }
  draw() {
    this.cancelPhoto?.();
    delete this.canvas.dataset.photo;
    this.resize();
    this.basis();
    this.scheduleCars();
    if (this.high) this.pass(true);
    this.pass(false);
    this.canvas.dataset.triangles = this.count / 3;
    this.canvas.dataset.quality = this.high ? "高" : "标准";
  }
  turn(dx, dy) {
    this.yaw += dx * 0.003;
    this.pitch = Math.max(-1.38, Math.min(1.38, this.pitch - dy * 0.003));
  }
  walk(keys, dt) {
    const speed = dt * (keys.has("shift") ? 12 : this.eye[0] > 10.3 ? 1.55 : 5);
    const prev = this.eye;
    const delta = (a, b) => speed * (Number(keys.has(a)) - Number(keys.has(b)));
    this.eye = coastAdd(this.eye, this.right, delta("d", "a"));
    this.eye = coastAdd(
      this.eye,
      [Math.sin(this.yaw), 0, -Math.cos(this.yaw)],
      delta("w", "s"),
    );
    this.eye[1] = Math.max(0.43, Math.min(70, this.eye[1] + delta("e", "q")));
    // Keep the free camera in the aisle; enter and leave only through the open shutter.
    if (
      prev[0] <= 10.3 &&
      (Math.abs(this.eye[2] - 13.5) > 3.23 || this.eye[1] > 3.0)
    ) {
      this.eye[0] = Math.min(this.eye[0], 10.3);
    }
    if (this.eye[0] > 10.3) {
      const side = this.eye[0] > 15.33 ? 1.96 : 3.21;
      this.eye[2] = Math.max(13.5 - side, Math.min(13.5 + side, this.eye[2]));
      this.eye[1] = Math.min(this.eye[1], this.eye[0] > 11.42 ? 3.82 : 3.0);
    }
    this.eye[0] = Math.max(-14.5, Math.min(16.58, this.eye[0]));
    this.eye[2] = Math.max(-205, Math.min(48, this.eye[2]));
  }
}
// Two identical 72-frame tracking shots, measured at the actual drawing-buffer size.
async function compareBay(bay, signal) {
  const el = document.getElementById("notice");
  const { eye, yaw, pitch, high, fov } = bay;
  const results = {};
  const gl = bay.gl,
    ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const queries = [];
  const frame = () => new Promise(requestAnimationFrame);
  try {
    for (const quality of [true, false]) {
      bay.high = quality;
      bay.renderShadow();
      bay.camera(1);
      const name = quality ? "高" : "标准";
      el.textContent = `正在测试${name}画质 · 请保持窗口可见`;
      const samples = [];
      let last;
      const gpu = [];
      if (ext) gl.getParameter(ext.GPU_DISJOINT_EXT);
      for (let i = -12; i < 72; i++) {
        const t = await frame();
        if (signal.aborted) return;
        if (document.hidden) throw Error("切回画面后按 B 重新测速");
        if (i >= 0) samples.push(t - last);
        last = t;
        const u = Math.max(0, i) / 72;
        bay.eye = [1.55 - 0.7 * u, 1.46 + u * 0.44, 12.6 - 6.7 * u];
        bay.yaw = 0.022 + 0.18 * Math.sin(u * 6.28);
        const query = ext && i >= 0 ? gl.createQuery() : null;
        if (query) {
          queries.push(query);
          gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
        }
        bay.draw();
        if (query) gl.endQuery(ext.TIME_ELAPSED_EXT);
      }
      results[name] =
        Math.round(720000 / samples.reduce((n, v) => n + v, 0)) / 10;
      if (queries.length) {
        for (
          let n = 0;
          n < 15 &&
          !gl.getQueryParameter(queries.at(-1), gl.QUERY_RESULT_AVAILABLE);
          n++
        ) {
          await frame();
          if (signal.aborted) return;
        }
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT))
          for (const query of queries)
            if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE))
              gpu.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
        for (const query of queries.splice(0)) gl.deleteQuery(query);
        if (gpu.length === 72)
          results[name + "GPU"] = +(
            gpu.reduce((a, b) => a + b, 0) / gpu.length
          ).toFixed(2);
      }
    }
    const line = (k) =>
      `${k} ${results[k]} FPS` +
      (results[k + "GPU"] ? ` · GPU ${results[k + "GPU"]} ms` : "");
    bay.canvas.dataset.benchmark = JSON.stringify(results);
    el.textContent = `${bay.w} × ${bay.h}  ·  ${line("高")}  /  ${line("标准")}`;
  } catch (e) {
    el.textContent = e.message;
  } finally {
    for (const q of queries) gl.deleteQuery(q);
    if (!signal.aborted) {
      Object.assign(bay, { eye, yaw, pitch, high, fov });
      bay.renderShadow();
      bay.draw();
      const msg = el.textContent;
      setTimeout(() => {
        if (!signal.aborted && msg === el.textContent) el.textContent = "";
      }, 9500);
    }
    bay.testing = false;
  }
}
// Fixed-focus inspection still. Sample an aperture disk with parallel cameras
// and off-axis projection, averaging linearised samples in a half-float target.
function inspectMotor(bay) {
  bay.camera(10);
  bay.draw();
  const g = bay.gl,
    { eye, w, h } = bay,
    steps = 40;
  const state = bay.canvas.dataset;
  if (!g.getExtension("EXT_color_buffer_float")) {
    state.photo = "single";
    return;
  }
  if (!bay.photoProgram) {
    bay.photoProgram = linkProgram(
      g,
      gridVertex,
      `#version 300 es
    precision highp float;
    uniform sampler2D imageTex; uniform float weight;out vec4 frag;
    void main(){vec3 rgb=texelFetch(imageTex,ivec2(gl_FragCoord.xy),0).rgb;
    frag=vec4(weight>0.?rgb*rgb*weight:sqrt(max(rgb*(-weight),vec3(0.))),1.);}`,
    );
    bay.programs.push(bay.photoProgram);
  }
  bay.scheduleMirror(true);
  const accumulation = bay.resources.acquire(Symbol("photo"), () => {
    const sum = g.createTexture(),
      target = g.createFramebuffer();
    return {
      value: { sum, target },
      bytes: w * h * 8,
      dispose() {
        g.deleteTexture(sum);
        g.deleteFramebuffer(target);
      },
    };
  });
  const { sum, target } = accumulation.value;
  const use = (tex) => {
    g.activeTexture(g.TEXTURE7);
    g.bindTexture(g.TEXTURE_2D, tex);
  };
  function release() {
    cancelAnimationFrame(handle);
    bay.cancelPhoto = null;
    accumulation.release();
    if (!bay.high) bay.scheduleMirror(false);
  }
  let handle = 0;
  {
    use(sum);
    g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA16F, w, h);
    for (const p of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER])
      g.texParameteri(g.TEXTURE_2D, p, g.NEAREST);
  }
  g.bindFramebuffer(g.FRAMEBUFFER, target);
  g.framebufferTexture2D(
    g.FRAMEBUFFER,
    g.COLOR_ATTACHMENT0,
    g.TEXTURE_2D,
    sum,
    0,
  );
  if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE) {
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    release();
    state.photo = "single";
    return;
  }
  g.clearBufferfv(g.COLOR, 0, new Float32Array(4));
  g.bindFramebuffer(g.FRAMEBUFFER, null);
  const program = bay.photoProgram;
  const blit = (weight) => {
    g.useProgram(program);
    g.uniform1i(g.getUniformLocation(program, "imageTex"), 7);
    g.uniform1f(g.getUniformLocation(program, "weight"), weight);
    g.drawArrays(g.TRIANGLES, 0, 3);
  };
  let i = 0;
  function sample() {
    const r = 0.015 * Math.sqrt((((i * 17) % steps) + 0.5) / steps),
      a = i * 2.39996323,
      dx = r * Math.cos(a),
      dy = r * Math.sin(a);
    bay.eye = coastAdd(coastAdd(eye, bay.right, dx), bay.up, dy);
    const f = Math.tan((bay.fov * Math.PI) / 360),
      focus = 1.38;
    bay.lens = [
      (dx * h) / (focus * f * w) + ((((i * 0.754877666) % 1) - 0.5) * 2) / w,
      dy / (focus * f) + ((((i * 0.56984029) % 1) - 0.5) * 2) / h,
    ];
    bay.pass(false);
    bay.lens = null;
    bay.eye = eye;
    use(bay.mirror.value.color);
    g.bindFramebuffer(g.FRAMEBUFFER, target);
    g.disable(g.DEPTH_TEST);
    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE);
    blit(1 / steps);
    g.disable(g.BLEND);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    use(sum);
    blit(-steps / ++i);
    if (i < steps) handle = requestAnimationFrame(sample);
    else {
      release();
      state.photo = "ready";
    }
  }
  bay.cancelPhoto = release;
  state.photo = "sampling";
  handle = requestAnimationFrame(sample);
}

function bindBay(bay) {
  const c = bay.canvas,
    keys = new Set(),
    events = new AbortController(),
    { signal } = events;
  let drag,
    frame,
    last = 0;
  const on = (el, name, fn) => el.addEventListener(name, fn, { signal });
  function motion(t) {
    frame = 0;
    if (!keys.size) return;
    bay.walk(keys, Math.min(0.08, (t - last) / 1000));
    last = t;
    bay.draw();
    frame = requestAnimationFrame(motion);
  }
  on(c, "pointerdown", (e) => {
    if (bay.testing) return;
    c.setPointerCapture(e.pointerId);
    c.focus();
    drag = [e.clientX, e.clientY];
  });
  on(c, "pointermove", (e) => {
    if (!drag) return;
    bay.turn(e.clientX - drag[0], e.clientY - drag[1]);
    drag = [e.clientX, e.clientY];
    bay.draw();
  });
  on(c, "lostpointercapture", () => (drag = null));
  on(c, "wheel", (e) => {
    e.preventDefault();
    if (bay.testing) return;
    bay.fov = Math.max(27, Math.min(96, bay.fov + e.deltaY * 0.022));
    bay.draw();
  });
  on(window, "keydown", (e) => {
    if (
      e.target.matches("textarea,input,select") ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      document.querySelector("dialog[open]")
    )
      return;
    const k = e.key.toLowerCase();
    if (bay.testing) return;
    if (k === "0" && !e.repeat) {
      keys.clear();
      drag = null;
      inspectMotor(bay);
      return;
    }
    if (k === "m" && !e.repeat) {
      const { bytes, idleBytes } = bay.resources.stats();
      const el = document.getElementById("notice");
      const msg = `网格与临时缓冲 ${(bytes / 1048576).toFixed(1)} MiB · 其中缓存 ${(idleBytes / 1048576).toFixed(1)} MiB · 可见候选 ${bay.cars.filter((v) => v.visible).length}/${bay.cars.length} 辆`;
      el.textContent = msg;
      setTimeout(() => {
        if (el.textContent === msg) el.textContent = "";
      }, 3500);
    }
    if (k === "b" && !e.repeat) {
      keys.clear();
      bay.testing = true;
      compareBay(bay, signal);
      return;
    }
    if (["1", "2", "3", "4", "5", "6", "7", "8", "9", "home"].includes(k)) {
      bay.camera(k === "home" ? bay.cfg.初始机位 : +k);
      bay.draw();
    }
    if (k === "h" && !e.repeat && !document.getElementById("items")) {
      const hud = document.getElementById("hud");
      hud.hidden = !hud.hidden;
    }
    if (k === "g" && !e.repeat) {
      bay.high = !bay.high;
      bay.renderShadow();
      bay.draw();
      const notice = document.getElementById("notice");
      notice.textContent = bay.high
        ? "高画质 · 平面反射 / 2048 阴影"
        : "标准 · 环境反射 / 1024 阴影";
      setTimeout(() => {
        if (!bay.testing) notice.textContent = "";
      }, 2000);
    }
    if (["w", "s", "a", "d", "q", "e", "shift"].includes(k)) {
      keys.add(k);
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(motion);
      }
    }
  });
  on(window, "keyup", (e) => keys.delete(e.key.toLowerCase()));
  on(window, "blur", () => keys.clear());
  on(window, "resize", () => bay.draw());
  return () => {
    if (bay.testing) document.getElementById("notice").textContent = "";
    events.abort();
    cancelAnimationFrame(frame);
    bay.dispose();
  };
}
export { BayRenderer, bindBay };
