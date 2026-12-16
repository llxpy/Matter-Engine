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
