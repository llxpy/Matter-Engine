import assert from "node:assert/strict";
import test from "node:test";
import { applyPlan, checkScene, readPlan, chatPayload } from "./agent.mjs";
import { island, blankWorld } from "./catalog.mjs";

test("both response formats use the same edit plan, without exposing credentials", () => {
  const config = { model: "sample", key: "secret-for-test", mode: "tools" };
  const req = chatPayload(config, island(), ["实例", 0], [], "转桥");
  assert.equal(
    JSON.parse(req.messages.at(-1).content).当前状态.选中[1].名称,
    "木桥",
  );
  assert.ok(!JSON.stringify(req).includes(config.key));
  const plan = {
    summary: "转桥",
    operations: [{ op: "put", kind: "实例", value: { 名称: "木桥", 旋转: 1 } }],
  };
  const content = JSON.stringify(plan);
  const result = (message) => readPlan({ choices: [{ message }] });
  assert.deepEqual(result({ content }), plan);
  assert.deepEqual(
    result({
      tool_calls: [{ function: { name: "edit_scene", arguments: content } }],
    }),
    plan,
  );
  assert.throws(() =>
    result({
      tool_calls: [{ function: { name: "run_code", arguments: content } }],
    }),
  );
});

test("bad operations never mutate the input; oversized expansions fail before rendering", () => {
  const src = blankWorld("original");
  const rename = { op: "rename", value: "changed" };
  assert.throws(() => applyPlan(src, [rename, { op: "script" }]));
  assert.equal(src.名称, "original");
  assert.throws(() =>
    applyPlan(src, [
      {
        op: "fill",
        from: [0, 0],
        to: [500, 500],
        value: [{ 材料: "雪", 数量: 3 }],
      },
    ]),
  );
  const { scene } = applyPlan(src, [
    {
      op: "put",
      kind: "刚体",
      value: { 名称: "板", 起点: [0, 0], 尺寸: [1000, 1000, 1] },
    },
  ]);
  assert.throws(() => checkScene(scene));
});

test("one plan can generate terrain, apply a layer by material and instantiate a prefab", () => {
  const { scene } = applyPlan(blankWorld(), [
    {
      op: "fill",
      from: [-1, -1],
      to: [1, 1],
      value: [{ 材料: "草地", 数量: 4 }],
    },
    {
      op: "cover",
      from: [0, 0],
      to: [0, 0],
      match: ["草地"],
      value: [{ 材料: "积雪", 数量: 3 }],
    },
    {
      op: "put",
      kind: "实例",
      value: { 名称: "树", 模型: "云杉", 起点: [0, 0] },
    },
  ]);
  assert.equal(checkScene(scene).length, 9);
  assert.equal(scene.地格.filter((c) => c.各层.length === 2).length, 1);
  assert.equal(scene.模型[0].名称, "云杉");
});

import { physicalScene, resolveStyle } from "./look.mjs";
import { hardwareContext } from "./raster.mjs";

test("a follow-up changes only the requested finish and leaves the physics recipe intact", () => {
  const initial = island();
  const put = (value) => ({ op: "put", kind: "材质", value });
  const one = applyPlan(initial, [
    put({ 名称: "木桥", 底色: "#2043ad", 纹理: "大理石", 尺度: 1 }),
    { op: "ui", value: { 标题: "溪谷", 目标数量: 3 } },
  ]).scene;
  const two = applyPlan(one, [
    put({ 名称: "木桥", 尺度: 2.5 }),
    { op: "ui", value: { 位置: "右下" } },
  ]).scene;
  assert.deepEqual(physicalScene(two), initial);
  assert.equal(one.材质[0].尺度, 1);
  assert.equal(two.界面.标题, "溪谷");
  const req = chatPayload(
    { model: "sample", mode: "tools" },
    two,
    ["实例", 0],
    [],
    "细一点",
  );
  assert.deepEqual(
    JSON.parse(req.messages.at(-1).content).当前状态.场景.材质,
    two.材质,
  );
  const material = resolveStyle(
    { Body: "木桥/木板" },
    new Map(two.材质.map((m) => [m.名称, m])),
  );
  assert.deepEqual(material.slice(0, 3), [32 / 255, 67 / 255, 173 / 255]);
  assert.equal(material[7], 2.5);
  assert.throws(() => applyPlan(two, [put({ 名称: "木桥", 粗糙度: -1 })]));
  assert.throws(() => applyPlan(two, [put({ 名称: "木桥", 代码: "x" })]));
  assert.throws(() =>
    applyPlan(two, [{ op: "ui", value: { 主题色: "url(invalid)" } }]),
  );
});
test("a missing or software renderer cannot run a visual session", () => {
  for (const renderer of [
    null,
    "ANGLE (Google, Vulkan SwiftShader Device)",
    "Microsoft Basic Render Driver",
    "Mesa llvmpipe",
  ]) {
    const canvas = {
      getContext(type) {
        assert.equal(type, "webgl2");
        return (
          renderer && { getExtension: () => ({}), getParameter: () => renderer }
        );
      },
    };
    assert.throws(() => hardwareContext(canvas), /硬件显卡/);
  }
});

import { coastScene, cityGeometry } from "./coast.mjs";

test("the same saved district regenerates identical geometry without external assets", () => {
  const scene = coastScene({ 种子: 127, 楼栋: 4, 车辆: 2 });
  const restored = JSON.parse(JSON.stringify(scene));
  const mesh = cityGeometry(scene);
  assert.ok(mesh.count > 0 && mesh.count % 3 === 0);
  assert.ok(mesh.data.every(Number.isFinite));
  assert.deepEqual(cityGeometry(restored).data, mesh.data);
  assert.notDeepEqual(coastScene({ ...scene.街区, 种子: 128 }).刚体, scene.刚体);
  restored.刚体[0].尺寸[2] += 1;
  assert.throws(() => checkScene(restored), /街区建筑/);
});

test("a coast plan replaces the previous world and later edits retain unmentioned settings", () => {
  const coast = (value) => ({ op: "coast", value });
  const first = applyPlan(island(), [
    coast({ 种子: 77, 楼栋: 6 }),
    { op: "ui", value: { 标题: "潮汐" } },
    { op: "put", kind: "材质", value: { 名称: "霓虹", 底色: "#ff88cc" } },
  ]).scene;
  checkScene(first);
  assert.equal(first.地格.length, 0);
  const next = applyPlan(first, [coast({ 湿度: 0.3, 楼栋: 8 })]).scene;
  checkScene(next);
  assert.deepEqual(next.刚体.slice(0, 6), first.刚体);
  assert.equal(next.刚体.length, 8);
  assert.equal(next.街区.种子, 77);
  assert.equal(next.界面.标题, "潮汐");
  assert.deepEqual(next.材质, first.材质);
  const before = structuredClone(next);
  for (const bad of [{ 湿度: 1.1 }, { 楼栋: 2.5 }, { 车辆: 99 }, null, []]) {
    assert.throws(() => applyPlan(next, [coast({ 种子: 0 }), coast(bad)]));
  }
  assert.deepEqual(next, before);
});
