// The editable project is data only. Gameplay actors are not particle IDs.
import { blankWorld, normalize, unique } from "./catalog.mjs";
import { patterns, validateLook } from "./look.mjs";
const projectFormat = "matter-project/1";
const roles = [
  "装饰",
  "玩家",
  "障碍",
  "收集",
  "危险",
  "开关",
  "门",
  "出口",
  "补给",
];
// Shape and behaviour are independent: any mesh can carry any role.
const kit = [
  ["探险者", "玩家", "#eaf1fa", [0.76, 1.65, 0.76]],
  ["能量芯", "收集", "#ffbc43", [0.58, 0.8, 0.58]],
  ["传送门", "出口", "#44e0ce", [2.3, 2.6, 0.55]],
  ["货箱", "障碍", "#d88b47", [1.5, 1.5, 1.5]],
  ["隔离墙", "障碍", "#758ba0", [3, 1.3, 0.65]],
  ["地刺", "危险", "#fe6558", [1.6, 0.4, 1.6]],
  ["踏板", "开关", "#6caeff", [1.35, 0.2, 1.35]],
  ["闸门", "门", "#76a5fc", [3, 2, 0.5]],
  ["医疗箱", "补给", "#69c898", [0.85, 0.7, 0.75]],
  ["立方体", "障碍", "#9aaabc", [1, 1, 1]],
  ["松树", "装饰", "#347e70", [1.8, 3.3, 1.8]],
  ["路灯", "装饰", "#97bbde", [0.65, 2.8, 0.65]],
];
const makeActor = (shape, x = 0, z = 0) => {
  const asset = kit.find((k) => k[0] === shape);
  if (!asset) throw Error("找不到造型：" + shape);
  const [造型, 行为, 颜色, 尺寸] = asset;
  return {
    名称: 造型,
    造型,
    行为,
    颜色,
    尺寸: [...尺寸],
    位置: [x, 0, z],
    旋转: 0,
    纹理: "纯色",
    数值: 行为 === "玩家" ? 4 : 行为 === "出口" ? 0 : 1,
    通道: "A",
    目标: "",
    提示: "",
  };
};
function newLevel(名称 = "关卡 1") {
  const s = normalize(blankWorld(名称));
  s.对象 = [];
  s.界面 = {
    提示: "WASD 或方向键移动",
    完成文案: "任务完成",
    主题色: "#83e4f3",
  };
  s.材质 = ["#526273", "#566778", "#364656", "#d99e51"].map((底色, i) => ({
    名称: ["甲板", "拼板", "包边", "警戒线"][i],
    底色,
    纹理: "金属",
    金属度: 0.28,
    粗糙度: 0.65,
  }));
  for (let z = -5; z <= 5; z++)
    for (let x = -8; x <= 8; x++) {
      const edge = Math.abs(z) === 5 || Math.abs(x) === 8;
      s.地格.push({
        位置: [x, z],
        各层: [
          {
            材料: edge
              ? Math.abs(x) === 7
                ? "警戒线"
                : "包边"
              : (x + z) % 2
                ? "甲板"
                : "拼板",
            数量: 1,
          },
        ],
      });
    }
  return s;
}
function newProject(名称 = "未命名游戏", starter = false) {
  const s = newLevel(starter ? "中转站" : "关卡 1");
  if (starter) {
    const add = (name, x, z, rot = 0, extras = {}) => {
      const a = makeActor(name, x, z);
      s.对象.push({ ...a, 名称: unique(s.对象, name), 旋转: rot, ...extras });
    };
    add("探险者", -4, 2);
    add("能量芯", -3, -2);
    add("能量芯", 3, 2);
    add("传送门", 5, -3, 0, { 数值: 2 });
    add("货箱", -6, -2);
    add("货箱", -6, -3.65, 0, { 颜色: "#8092a4" });
    add("货箱", -4.35, -3.65);
    add("隔离墙", 0, -2, 1);
    add("隔离墙", 0, 1, 1);
    add("货箱", 5, 1);
    add("路灯", -7, 3);
    add("路灯", 7, -4);
    add("地刺", 2, -2);
    add("隔离墙", 4, 4);
    add("隔离墙", -5, 4);
    s.界面.提示 = "收集两枚能量芯，抵达青色传送门";
  }
  return {
    格式: projectFormat,
    名称,
    入口: s.名称,
    当前: s.名称,
    场景: [s],
    预制体: [],
  };
}
function activeLevel(p) {
  return p.场景.find((s) => s.名称 === p.当前);
}
function changeLevelName(p, from, to) {
  if (p.场景.some((s) => s.名称 === to && s.名称 !== from))
    throw Error("场景名称重复");
  for (const s of p.场景) {
    if (s.名称 === from) s.名称 = to;
    for (const a of s.对象) if (a.目标 === from) a.目标 = to;
  }
  for (const a of p.预制体) if (a.目标 === from) a.目标 = to;
  if (p.当前 === from) p.当前 = to;
  if (p.入口 === from) p.入口 = to;
}
function actorSize(a) {
  const [w, h, d] = a.尺寸;
  return a.旋转 % 2 ? [d, h, w] : [w, h, d];
}
const validLabel = (v) => typeof v === "string" && !!v.trim() && v.length <= 80;
const colliderModes = ["按行为", "实体", "穿过"];
const isSolid = (a) =>
  a.碰撞 === "实体" ||
  ((a.碰撞 ?? "按行为") === "按行为" && ["门", "障碍"].includes(a.行为));
function checkActor(a) {
  const vec = (v, lo, hi) =>
    Array.isArray(v) &&
    v.length === 3 &&
    v.every((n) => Number.isFinite(n) && n >= lo && n <= hi);
  if (
    !validLabel(a?.名称) ||
    !kit.some((k) => k[0] === a.造型) ||
    !roles.includes(a.行为) ||
    (a.碰撞 !== undefined && !colliderModes.includes(a.碰撞)) ||
    (a.感应距离 !== undefined &&
      (!Number.isFinite(a.感应距离) || a.感应距离 < 0 || a.感应距离 > 8)) ||
    !vec(a.位置, -10000, 10000) ||
    !vec(a.尺寸, 0.1, 64) ||
    ![0, 1, 2, 3].includes(a.旋转) ||
    !patterns.includes(a.纹理) ||
    typeof a.颜色 !== "string" ||
    !/^#[0-9a-f]{6}$/i.test(a.颜色) ||
    !Number.isInteger(a.数值) ||
    a.数值 < 0 ||
    a.数值 > 9999 ||
    !["目标", "通道", "提示"].every(
      (k) => typeof a[k] === "string" && a[k].length <= 100,
    ) ||
    (["开关", "门"].includes(a.行为) && !validLabel(a.通道)) ||
    (a.行为 === "玩家" && (a.数值 < 1 || a.数值 > 12))
  )
    throw Error(
      `对象「${a?.名称 ?? ""}」参数无效：检查尺寸、坐标、行为、碰撞模式和感应距离（0 至 8 格）`,
    );
}
const triggers = ["接触", "得分达到", "经过秒数"];
const effects = ["提示", "移除对象", "加分", "恢复", "伤害", "胜利", "失败"];
const canTrigger = (a) =>
  a.行为 !== "玩家" && (!isSolid(a) || (a.感应距离 ?? 0) > 0);
function checkEvents(s) {
  if (s.事件 === undefined) return;
  if (!Array.isArray(s.事件) || s.事件.length > 64)
    throw Error("每关最多 64 条事件");
  const byName = new Map(s.对象.map((a) => [a.名称, a]));
  const count = (n) => Number.isInteger(n) && n >= 0 && n <= 9999;
  for (const [i, r] of s.事件.entries()) {
    const bad = (why) => {
      throw Error("「" + s.名称 + "」事件 " + (i + 1) + "：" + why);
    };
    if (!triggers.includes(r?.当) || !effects.includes(r.执行))
      bad("不支持的条件或动作");
    if (r.当 === "接触") {
      if (!byName.has(r.条件) || !canTrigger(byName.get(r.条件)))
        bad(
          "请先修改接触对象「" + r.条件 + "」，实体对象需设置大于 0 的感应距离",
        );
    } else if (!count(r.条件)) bad("条件必须为 0 至 9999 的整数");
    if (r.执行 === "移除对象") {
      if (!byName.has(r.参数) || byName.get(r.参数).行为 === "玩家")
        bad("请先修改移除目标「" + r.参数 + "」");
    } else if (r.执行 === "提示") {
      if (typeof r.参数 !== "string" || !r.参数.trim() || r.参数.length > 100)
        bad("请填写 1 至 100 字的提示");
    } else if (
      !["胜利", "失败"].includes(r.执行) &&
      (!count(r.参数) || !r.参数)
    )
      bad("动作数值应为 1 至 9999 的整数");
  }
}
function checkLevel(s, play = false) {
  if (
    !validLabel(s.名称) ||
    s.街区 ||
    s.分块动力学 ||
    s.步骤.length ||
    s.规则.length ||
    !Array.isArray(s.对象) ||
    s.对象.length > 255
  )
    throw Error(
      "游戏关卡需要静态地形、有效名称，最多 255 个游戏对象。动力学与因果脚本请使用独立场景。",
    );
  validateLook(s);
  const names = new Set();
  let players = 0;
  for (const a of s.对象) {
    checkActor(a);
    if (names.has(a.名称)) throw Error("对象名称重复：" + a.名称);
    names.add(a.名称);
    if (a.行为 === "玩家") players++;
  }
  checkEvents(s);
  if (players > 1 || (play && !players))
    throw Error(`「${s.名称}」需要且只能有一个玩家。请从资源库放置探险者。`);
}
function checkProject(p) {
  if (
    p.格式 !== projectFormat ||
    !validLabel(p.名称) ||
    !Array.isArray(p.场景) ||
    !p.场景.length ||
    p.场景.length > 32 ||
    !Array.isArray(p.预制体) ||
    p.预制体.length > 128
  )
    throw Error("项目格式或名称无效，最多 32 个关卡、128 个预制体");
  const names = new Set(p.场景.map((s) => s.名称));
  if (names.size !== p.场景.length || !names.has(p.入口) || !names.has(p.当前))
    throw Error("请检查场景名称与启动关卡");
  for (const a of p.预制体) checkActor(a);
  for (const s of p.场景) {
    checkLevel(s);
    for (const a of s.对象)
      if (a.行为 === "出口" && a.目标 && !names.has(a.目标))
        throw Error(`${s.名称} / ${a.名称} 引用了不存在的场景「${a.目标}」`);
  }
}
export {
  projectFormat,
  colliderModes,
  isSolid,
  triggers,
  effects,
  canTrigger,
  kit,
  roles,
  makeActor,
  newLevel,
  newProject,
  activeLevel,
  changeLevelName,
  actorSize,
  checkActor,
  checkLevel,
  checkProject,
};
