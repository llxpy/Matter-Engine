import { build, starter } from "./solid.mjs";
import assert from "node:assert/strict";
import test from "node:test";
const part = {
  ...starter,
  pattern: false,
  holes: [],
  r: 0,
  w: 10,
  h: 10,
  t: 12,
  shape: "poly",
  profile: [
    [0, 0],
    [0, 10],
    [4, 10],
    [4, 4],
    [10, 4],
    [10, 0],
  ],
};
test("concave extrusion and hole clearance", () => {
  const mesh = build(part);
  assert.equal(mesh.volume, 768);
  assert.equal(mesh.surface, 608);
  assert.throws(
    () => build({ ...part, holes: [{ x: 2, y: 2, d: 1 }] }),
    /孔超出/,
  );
  assert.ok(build({ ...part, holes: [{ x: -3, y: 2, d: 1 }] }).volume < 768);
});
test("crossed profile rejected", () =>
  assert.throws(
    () =>
      build({
        ...part,
        profile: [
          [0, 0],
          [1, 1],
          [0, 1],
          [1, 0],
        ],
      }),
    /自交/,
  ));
test("frustum volume", () =>
  assert.ok(Math.abs(build({ ...part, topScale: 0.5 }).volume - 448) < 1e-5));
test("fins displace expected volume", () => {
  for (const fins of [2, 12, 32])
    assert.ok(
      Math.abs(
        build({
          ...part,
          shape: "sink",
          fins,
          fin: 2,
          base: 5,
          w: 80,
          h: 30,
          t: 50,
        }).volume -
          (400 + 50 * fins) * 50,
      ) < 0.1,
    );
});

test('internal polygon openings remove volume and reject crossing or overlapping cuts',()=>{
 const plate={...part,shape:'rect',w:20,h:20,t:5,openings:[[[-2,-2],[2,-2],[2,2],[-2,2]]]};
 assert.ok(Math.abs(build(plate).volume-1920)<1e-8);
 assert.throws(()=>build({...plate,holes:[{x:0,y:0,d:1}]}),/重叠/);
 assert.throws(()=>build({...plate,openings:[...plate.openings,...plate.openings]}),/重叠/);
 assert.throws(()=>build({...plate,openings:[[[0,0],[11,0],[11,2],[0,2]]]}),/外轮廓/);
});
