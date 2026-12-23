import test from "node:test";
import assert from "node:assert/strict";
import { ResourceScheduler, visibleSphere } from "./resources.mjs";
import { cityGeometry, coastScene, coupeGeometry } from "./coast.mjs";

test("active users survive cache pressure; a warm hit refreshes eviction order", () => {
  const pool = new ResourceScheduler({ cacheBytes: 8, idleMs: 60000 });
  const disposed = [];
  const take = (name, bytes = 4) =>
    pool.acquire(name, () => ({
      bytes,
      value: { name },
      dispose: () => disposed.push(name),
    }));
  const a = take("active", 12),
    b = take("active", 12);
  assert.equal(a.value, b.value);
  a.release();
  a.release();
  const first = take("first");
  first.release(true);
  take("second").release(true);
  const again = take("first");
  assert.equal(again.value, first.value);
  again.release(true);
  take("third").release(true);
  assert.deepEqual(disposed, ["second"]);
  assert.equal(pool.stats().idleBytes, 8);
  pool.trim();
  assert.equal(pool.stats().bytes, 12);
  b.release(true);
  assert.equal(pool.stats().bytes, 0);
  assert.deepEqual(disposed, ["second", "first", "third", "active"]);
});

test("idle expiry, failed creation and active reacquisition are independent", async () => {
  const pool = new ResourceScheduler({ idleMs: 10 });
  const create = () => ({ bytes: 5, dispose() {} });
  assert.throws(
    () =>
      pool.acquire("x", () => {
        throw Error("allocation");
      }),
    /allocation/,
  );
  assert.equal(pool.stats().loads, 0);
  pool.acquire("x", create).release(true);
  const held = pool.acquire("x", create);
  pool.acquire("y", create).release(true);
  await new Promise((resolve) => setTimeout(resolve, 35));
  assert.equal(pool.stats().bytes, 5);
  assert.equal(pool.stats().active, 1);
  held.release();
  assert.equal(pool.stats().bytes, 0);
});

test("the reflection can require an object outside the main view", () => {
  const camera = {
    eye: [0, 0, 0],
    forward: [0, -0.6, -0.8],
    up: [0, 0.8, -0.6],
    right: [1, 0, 0],
    w: 900,
    h: 900,
    fov: 40,
  };
  assert.equal(visibleSphere(camera, [0, 6, -8], 1), false);
  assert.equal(visibleSphere(camera, [0, 6, -8], 1, true), true);
  assert.equal(visibleSphere(camera, [0, 6, 8], 1), false);
  assert.equal(visibleSphere(camera, [0, 0, 0], 1), true);
});

test("car count only adds small light billboards, and the culling bound encloses both meshes", () => {
  const empty = cityGeometry(coastScene({ 车辆: 0 }));
  const full = cityGeometry(coastScene({ 车辆: 18 }));
  assert.equal(full.count - empty.count, 18 * 4 * 6);
  for (const near of [true, false]) {
    const data = coupeGeometry(near);
    assert.ok(data.length > 0 && data.length % 30 === 0);
    let radius = 0;
    for (let i = 0; i < data.length; i += 10)
      radius = Math.max(
        radius,
        Math.hypot(data[i], data[i + 1] - 0.8, data[i + 2]),
      );
    assert.ok(radius <= 2.7);
  }
});
