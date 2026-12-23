import assert from "node:assert/strict";
import test, { after } from "node:test";
import { readFile } from "node:fs/promises";
import { initMatter } from "../web/matter.mjs";
import {
  newLevel,
  newProject,
  makeActor,
  checkProject,
  changeLevelName,
} from "./project.mjs";
import { loadLevel, checkBuild } from "./game.mjs";
import { applyPlan } from "./agent.mjs";
const engine = await initMatter(
  await readFile(new URL("../web/matter.wasm", import.meta.url)),
);
after(() => engine.close());
const runLevel = (s) => loadLevel(engine, s, true).run;
function walk(run, n, x = 1, z = 0) {
  for (let i = 0; i < n; i++) run.step(x, z);
}
test("Wasm ground, gaps, obstacles and invalid spawns are respected at maximum speed", () => {
  const s = newLevel();
  s.对象 = [{ ...makeActor("探险者"), 数值: 12 }, makeActor("立方体", 2)];
  let run = runLevel(s);
  walk(run, 40);
  assert.ok(run.hero.x >= 1 && run.hero.x < 1.2);
  s.对象[1].位置 = [0, 0, 0];
  assert.throws(() => runLevel(s), /出生点/);
  s.对象.pop();
  s.地格 = s.地格.filter((c) => c.位置[0] !== 2);
  run = runLevel(s);
  walk(run, 40);
  assert.ok(run.hero.x >= 1 && run.hero.x < 1.2);
});
test("One-shot rewards, per-channel doors and exits only change the play session", () => {
  const s = newLevel();
  s.对象 = [
    makeActor("探险者", -5),
    makeActor("能量芯", -3),
    makeActor("踏板", -1),
    makeActor("闸门", 1),
    { ...makeActor("闸门", 5), 名称: "另一道门", 通道: "B" },
    { ...makeActor("传送门", 3), 数值: 1 },
  ];
  const initial = structuredClone(s);
  const run = runLevel(s);
  walk(run, 180);
  assert.equal(run.score, 1);
  assert.equal(run.exit.名称, "传送门");
  assert.equal(run.objects[3].hidden, true);
  assert.ok(!run.objects[4].hidden);
  assert.deepEqual(s, initial);
  assert.equal(runLevel(s).score, 0);
});
test("Damage cooldown is one second; defeat freezes the simulation", () => {
  const s = newLevel();
  s.对象 = [makeActor("探险者"), makeActor("地刺")];
  const run = runLevel(s);
  walk(run, 60, 0);
  assert.equal(run.health, 2);
  run.step();
  assert.equal(run.health, 1);
  walk(run, 60, 0);
  assert.equal(run.health, 0);
  run.step(1, 0);
  assert.equal(run.hero.x, 0);
});
test("Scene references survive renames and build checks visit reachable scenes once", () => {
  const p = newProject("接力"),
    a = p.场景[0],
    b = newLevel("北站");
  p.场景.push(b);
  a.对象 = [makeActor("探险者"), { ...makeActor("传送门", 3), 目标: b.名称 }];
  p.预制体.push(structuredClone(a.对象[1]));
  const validate = () => {
    checkProject(p);
    return checkBuild(engine, p, p.入口);
  };
  assert.throws(validate, /玩家/);
  b.对象 = [makeActor("探险者"), { ...makeActor("传送门", 3), 目标: a.名称 }];
  changeLevelName(p, "北站", "终站");
  assert.equal(p.预制体[0].目标, "终站");
  assert.deepEqual([...validate()], [a.名称, "终站"]);
  b.对象[1].数值 = 3;
  assert.throws(validate, /只有 0 分/);
  a.对象[1].目标 = "不存在";
  assert.throws(validate, /引用/);
  a.对象[1].名称 = a.对象[0].名称;
  assert.throws(validate, /重复/);
});
test("AI creates actors and updates one field without replacing their other components", () => {
  const put = (value) => ({ op: "put", kind: "对象", value });
  const s = newLevel();
  const first = applyPlan(s, [
    put({ 名称: "主角", 造型: "探险者" }),
    put({ 名称: "撤离点", 造型: "传送门", 位置: [4, 0, 0] }),
  ]);
  const second = applyPlan(first.scene, [put({ 名称: "主角", 数值: 7 })]);
  assert.deepEqual(second.scene.对象[0], { ...first.scene.对象[0], 数值: 7 });
  assert.equal(s.对象.length, 0);
  assert.throws(
    () => applyPlan(second.scene, [put({ 名称: "副本", 造型: "探险者" })]),
    /玩家/,
  );
  const run = runLevel(second.scene);
  walk(run, 60);
  assert.equal(run.exit.名称, "撤离点");
});

test("Authored events run once per visit, in order, including contact with a consumed item", () => {
  const s = newLevel();
  s.对象 = [makeActor("探险者"), makeActor("能量芯"), makeActor("货箱", 3)];
  const ops = [
    { 当: "接触", 条件: "能量芯", 执行: "加分", 参数: 4 },
    { 当: "得分达到", 条件: 5, 执行: "移除对象", 参数: "货箱" },
    { 当: "经过秒数", 条件: 2, 执行: "失败" },
  ];
  const scene = applyPlan(s, [{ op: "events", value: ops }]).scene;
  const run = runLevel(scene);
  walk(run, 119);
  assert.equal(run.score, 5);
  assert.ok(run.hero.x > 4);
  assert.equal(run.health, 3);
  run.step();
  assert.equal(run.health, 0);
  assert.equal(runLevel(scene).pending.length, 3);
  assert.equal(scene.事件.length, 3);
  scene.对象.pop();
  assert.throws(() => runLevel(scene), /事件 2/);
});

test("A solid door senses the approach without expanding the collision box", () => {
  const s = newLevel();
  s.对象 = [makeActor("探险者"), makeActor("闸门", 4)];
  const scene = applyPlan(s, [
    {
      op: "put",
      kind: "对象",
      value: { 名称: "闸门", 碰撞: "实体", 感应距离: 1 },
    },
    {
      op: "events",
      value: [{ 当: "接触", 条件: "闸门", 执行: "加分", 参数: 2 }],
    },
  ]).scene;
  const run = runLevel(scene);
  walk(run, 15);
  assert.equal(run.score, 0);
  walk(run, 5);
  assert.equal(run.score, 2);
  walk(run, 120);
  assert.ok(run.hero.x > 2 && run.hero.x < 2.13);
  assert.equal(run.score, 2);
  scene.对象[1].碰撞 = "穿过";
  const pass = runLevel(scene);
  walk(pass, 90);
  assert.ok(pass.hero.x > 5);
  scene.对象[1].碰撞 = "实体";
  scene.对象[1].感应距离 = 0;
  assert.throws(() => runLevel(scene), /事件 1/);
});
test("A solid hazard damages without allowing passage and rejects invalid sensor settings", () => {
  const s = newLevel();
  s.对象 = [
    makeActor("探险者"),
    { ...makeActor("地刺", 3), 碰撞: "实体", 感应距离: 0.5 },
  ];
  const run = runLevel(s);
  walk(run, 45);
  assert.equal(run.health, 2);
  assert.ok(run.hero.x < 1.83);
  for (const n of [-1, 9, NaN, "2"]) {
    s.对象[1].感应距离 = n;
    assert.throws(() => runLevel(s), /感应距离/);
  }
});
