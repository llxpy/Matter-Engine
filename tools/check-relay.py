"""Verify fracture rendering against the full mesh of an exported 连锁碰撞场.

Usage: python tools/check-relay.py Matter-Kernel-Relay.html
Requires Python Playwright and Edge. GPU readback is confined to this test.
"""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

CHECK = r'''async () => {
  const { view, session, refresh, request, scene, footprint, runner } =
      window.lab,
    gl = view.gl;
  const all = footprint(scene),
    edits = [];
  const flat = (rows) =>
    rows
      .map(({ v, f }) =>
        JSON.stringify([
          v,
          f.Cell,
          f.Part,
          f.Side,
          f.Cut,
          f.Stress,
          f.Material,
        ]),
      )
      .sort()
      .join(";");
  let full = 0,
    checks = 0;
  const mesh = view.mesh.bind(view);
  view.mesh = (...args) => {
    full++;
    mesh(...args);
  };
  const check = () => {
    const m = request({ 动作: "局部网格", 范围: all });
    const ref = m.Faces.map((f, i) => ({
      f,
      v: m.Vertices.slice(4 * i, 4 * i + 4),
    }));
    if (flat(ref) !== flat(view.rows))
      throw Error("surface mismatch " + checks);
    const read = (type, buffer, data) => {
      gl.bindBuffer(type, buffer);
      gl.getBufferSubData(type, 0, data);
      return data;
    };
    const v = read(
      gl.ARRAY_BUFFER,
      view.vbo,
      new Float32Array(view.rows.length * 80),
    );
    const expected = new Float32Array(v.length);
    view.rows.forEach((row, i) => view.writeQuad(row, expected, i));
    if (v.some((x, i) => x !== expected[i]))
      throw Error("vertex mismatch " + checks);
    const slots = read(
      gl.ARRAY_BUFFER,
      view.partVbo,
      new Uint8Array(view.rows.length * 4),
    );
    const pose = read(
      gl.UNIFORM_BUFFER,
      view.poseLease.value,
      new Float32Array(256 * 8),
    );
    const q = request({ 动作: "运动" }),
      table = new Map(
        q.分块.map((p) => [
          p.首编号,
          [...p.原重心, Math.cos(p.转角), ...p.重心, Math.sin(p.转角)],
        ]),
      );
    for (const [i, s] of slots.entries()) {
      const id = view.rows[Math.floor(i / 4)].f.Part;
      if (
        view.groups[s].id !== id ||
        table.get(id).some((x, j) => Math.fround(x) !== pose[8 * s + j])
      )
        throw Error("pose mismatch " + checks + " " + id);
    }
    if (gl.getError()) throw Error("GL error");
    checks++;
  };
  const step = (n) => {
    const events = request({ 动作: "推进", 时长: n });
    if (events?.length) refresh(events);
    check();
  };
  step(250);
  const cut = (a, b, load) => {
    const e = request({ 动作: "施力", 位置: a, 邻格: b, 载荷: load });
    refresh([e]);
    check();
    edits.push([view.lastPatch?.quads, view.rows.length, view.groups.length]);
  };
  cut([-2, -1], [-1, -1], 240);
  for (let i = 0; i < 2; i++) {
    step(1);
    edits.push([view.lastPatch?.quads, view.rows.length, view.groups.length]);
  }
  step(9);
  cut([-3, -2], [-3, -1], 1000);
  step(1);
  step(90);
  session.motionFrame(true);
  session.motionFrame(true);
  const f = session.motionFrame(true);
  view.setMotion(f);
  view.draw();
  check();
  step(300);
  const mass = request({ 动作: "运动" }).分块.reduce(
    (sum, p) => sum + p.质量,
    0,
  );
  const audit = request({ 动作: "审计" });
  if (
    mass !== 2024 ||
    audit.Particles !== 1024 ||
    view.groups.length < 243 ||
    full !== 0
  )
    throw Error("unexpected rebuild or inventory mismatch");
  return { checks, edits, full, groups: view.groups.length, mass, audit };
}'''


def verify(path):
    source = path.read_text('utf8')
    key = 'runner = new GameRun(scene, request, refresh, readFrame);'
    if key not in source:
        raise ValueError('Expected a Matter game export')
    probe = key + 'window.lab={view,session,refresh,request,scene,footprint,runner};'
    with sync_playwright() as pw:
        edge = pw.chromium.launch(channel='msedge', headless=True)
        try:
            page = edge.new_page(viewport={'width':1440, 'height':900}, offline=True)
            page.set_content(source.replace(key, probe, 1))
            page.click('#toggle', timeout=10000)
            return page.evaluate(CHECK)
        finally:
            edge.close()


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    print(json.dumps(verify(Path(sys.argv[1])), indent=2))
