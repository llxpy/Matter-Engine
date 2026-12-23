import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initMatter } from './matter.mjs';

const recipe = await readFile(new URL('../motion.json', import.meta.url), 'utf8');
const wasm = await readFile(new URL('matter.wasm', import.meta.url));

test('motion frames preserve queued fractures and agree with the command path through sleep', async () => {
  const runtime = await initMatter(wasm);
  try {
    const fast = runtime.create(recipe), reference = runtime.create(recipe);
    const cut = { 动作: '施力', 位置: [0, 0], 邻格: [1, 0], 载荷: 240 };
    const step = { 动作: '推进', 时长: 1 };
    const initial = fast.motionFrame();
    const buffer = initial.分块[0].重心.buffer;
    assert.deepEqual(fast.request(cut), reference.request(cut));
    for (let i = 0; i < 3; i++) {
      assert.equal(fast.motionFrame(true), null);
      assert.deepEqual(fast.request(step), reference.request(step));
    }
    const split = fast.motionFrame();
    assert.equal(split.分块.length, 2);
    const right = split.byId.get(29);
    const held = reference.motionFrame();
    assert.notEqual(held.分块[0].重心.buffer, buffer);
    for (let i = 0; i < 210; i++) {
      const actual = fast.motionFrame(true);
      if (i === 0) {
        assert.equal(actual.full, false);
        assert.equal(actual.byteLength, 64 + 2 * 80);
      }
      const cmd = reference.request(step);
      const { 结果: expected } = reference.request({ 动作: '运动' });
      assert.equal(actual.时刻, cmd.时刻);
      assert.equal(actual.版本, cmd.版本);
      assert.equal(actual.moved, !!cmd.结果?.length);
      assert.equal(actual.碰撞次数, expected.碰撞次数);
      assert.equal(actual.落地次数, expected.落地次数);
      assert.equal(actual.byId.get(29), right);
      assert.equal(actual.分块[0].重心.buffer, buffer);
      for (const part of expected.分块) {
        const pose = actual.byId.get(part.首编号);
        for (const [k,v] of Object.entries(part)) {
          assert.deepEqual(Array.isArray(v) ? [...pose[k]] : pose[k], v);
        }
      }
    }
    assert.equal(held.时刻, 3);
    assert.ok(right.休眠);
    assert.equal(fast.save(), reference.save());
    const restored = runtime.load(fast.save());
    assert.equal(restored.motionFrame().byId.get(29).转角, right.转角);
    fast.close();
    assert.throws(() => fast.motionFrame(true), /关闭/);
    assert.equal(restored.motionFrame().时刻, 213);
  } finally { runtime.close(); }
});

test('static sessions reject motion reads without advancing the clock', async () => {
  const runtime = await initMatter(wasm);
  try {
    const session = runtime.create({...JSON.parse(recipe), 分块动力学: false});
    assert.throws(() => session.motionFrame(true), /未启用/);
    assert.equal(session.request({ 动作: '状态' }).时刻, 0);
  } finally { runtime.close(); }
});


test('sparse pose packets merge skipped ticks, wakes, splits and sleep across sessions', async () => {
  const runtime = await initMatter(wasm);
  try {
    const scene = JSON.parse(await readFile(new URL('../relay.json', import.meta.url)));
    const a = runtime.create(scene), b = runtime.create(scene);
    const frame = a.motionFrame(), other = b.motionFrame();
    assert.equal(frame.byteLength, 64 + 241 * 128);
    assert.equal(frame.awake, 0);
    assert.equal(a.motionFrame().byteLength, 64);
    const held = frame.分块[30], center = held.重心;
    const command = (s, c) => {
      const reply = s.request(c);
      assert.equal(reply.错误, undefined);
      return reply.结果;
    };
    const verify = (s, m) => {
      const snapshot = command(s, {动作:'运动'});
      assert.equal(m.awake, snapshot.分块.filter(p => !p.休眠).length);
      assert.equal(m.byId.size, snapshot.分块.length);
      assert.equal(m.碰撞次数, snapshot.碰撞次数);
      for (const p of snapshot.分块) {
        const pose = m.byId.get(p.首编号);
        for (const [k, v] of Object.entries(p))
          assert.deepEqual(Array.isArray(v) ? [...pose[k]] : pose[k], v);
      }
    };
    for (const c of scene.步骤) command(a,c);
    assert.equal(a.motionFrame().byteLength, 224);
    for (let i = 0; i < 24; i++) {
      const m = a.motionFrame(true);
      if (i < 4) assert.equal(m.byteLength, 224);
      assert.equal(m.分块[30].重心, center);
      verify(a, m);
      assert.equal(b.motionFrame(true).byteLength, 64);
      assert.equal(other.awake, 0);
    }
    assert.ok(frame.碰撞次数 > 0);
    command(a, {动作:'推进',时长:250});
    verify(a, a.motionFrame());
    assert.equal(frame.awake,0);
    assert.ok(frame.changes.length > 2 && frame.changes.length < 241);
    const copy = runtime.load(a.save());
    assert.equal(copy.motionFrame().changes.length, 241);
    // Loading a ceramic seam damages neighbors but leaves the graph connected.
    command(a, {动作:'施力',位置:[-1,-1],邻格:[0,-1],载荷:240});
    assert.equal(a.motionFrame(true), null);
    command(a, {动作:'推进',时长:4});
    assert.equal(a.motionFrame().byteLength, 64);
    assert.equal(frame.分块.length, 241);
    // The copper seam is weaker, so the same load splits the plate.
    command(a, {动作:'施力',位置:[-2,-1],邻格:[-1,-1],载荷:240});
    assert.equal(a.motionFrame(true), null);
    command(a, {动作:'推进',时长:4});
    assert.equal(a.motionFrame().changes.length, 242);
    verify(a,frame);
    verify(b,other);
    verify(copy,copy.motionFrame());
    assert.equal(copy.motionFrame().byteLength,64);
  } finally {runtime.close();}
});


test('camera deltas are session-local and survive skipped edits without serializing views', async () => {
  const runtime = await initMatter(wasm);
  try {
    const recipe = JSON.parse(await readFile(new URL('../factory.json', import.meta.url)));
    const s = runtime.create(recipe);
    const frame = (session, id, xs) => {
      const r = session.request({动作:'视野', 观察者:id, 范围:xs.map(x => [x,0])});
      assert.equal(r.错误, undefined);
      return ['重建','移出'].map(key => (r.结果[key] ?? []).map(c => c.X));
    };
    const before = s.save();
    assert.deepEqual(frame(s, undefined, [0,4]), [[0,4],[]]);
    assert.deepEqual(frame(s, 7, [0,4,8]), [[0,4,8],[]]);
    for (const id of [-1,8,1.5,null]) {
      assert.ok(s.request({动作:'视野', 观察者:id, 范围:[]}).错误);
    }
    assert.ok(s.request({...recipe.步骤[1], 观察者:7}).错误);
    assert.ok(s.request({动作:'推进', 时长:5, 观察者:7}).错误);
    assert.deepEqual(frame(s, 0, [0,4]), [[],[]]);
    assert.equal(s.save(), before);
    const edited = s.request(recipe.步骤[1]);
    assert.equal(edited.待执行, 1);
    assert.ok(s.request({动作:'视野', 观察者:7, 范围:[], 版本:edited.版本 - 1}).错误);
    assert.deepEqual(frame(s, 0, [0,4]), [[0],[]]);
    const copy = runtime.load(s.save());
    assert.deepEqual(frame(copy, 7, [0,4,8]), [[0,4,8],[]]);
    assert.deepEqual(frame(s, 7, [0,4,8]), [[0],[]]);
    assert.deepEqual(frame(s, 0, []), [[],[0,4]]);
    assert.equal(s.request({动作:'推进', 时长:5}).待执行, 0);
    assert.deepEqual(frame(s, 7, [0,4,8]), [[4,8],[]]);
    assert.deepEqual(frame(s, 0, [0,4]), [[0,4],[]]);
    assert.deepEqual(frame(s, 7, [0,4,8]), [[],[]]);
  } finally { runtime.close(); }
});
