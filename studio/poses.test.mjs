import test from "node:test";
import assert from "node:assert/strict";
import { PoseUploads } from "./poses.mjs";

test("GPU pose ranges keep distant edits separate and cap fragmented transfers", () => {
  const uploads = new PoseUploads();
  const cpu = new Float32Array(256 * 8),
    gpu = cpu.slice();
  let calls, bytes;
  const gl = {
    UNIFORM_BUFFER: 1,
    bufferSubData(type, offset, data, start, size) {
      assert.equal(type, this.UNIFORM_BUFFER);
      gpu.set(data.subarray(start, start + size), offset / 4);
      calls++;
      bytes += size * 4;
    },
  };
  const run = (slots) => {
    calls = bytes = 0;
    for (const slot of slots) {
      uploads.mark(slot);
      cpu.fill(cpu[slot * 8] + 1, slot * 8, slot * 8 + 8);
    }
    const submitted = uploads.flush(gl, cpu);
    assert.equal(submitted, bytes);
    assert.deepEqual(gpu, cpu);
    assert.ok(calls <= 16);
    return [calls, bytes];
  };
  assert.deepEqual(run([255, 0, 255]), [2, 64]);
  assert.deepEqual(run([]), [0, 0]);
  assert.deepEqual(run([7, 6, 4, 5]), [1, 128]);
  assert.deepEqual(run(Array.from({ length: 256 }, (_, i) => i)), [1, 8192]);
  assert.deepEqual(run(Array.from({ length: 128 }, (_, i) => i * 2)), [
    16,
    240 * 32,
  ]);
  assert.deepEqual(run([...Array.from({ length: 16 }, (_, i) => 16 * i), 2]), [
    16,
    18 * 32,
  ]);
});
