import { hue, tag } from "./catalog.mjs";
const patterns = [
  "纯色",
  "岩石",
  "木纹",
  "大理石",
  "冰晶",
  "金属",
  "水波",
  "草叶",
  "砖瓦",
  "窗格",
];
const natural = {
  木板: "木纹",
  木桩: "木纹",
  树干: "木纹",
  河水: "水波",
  冰: "冰晶",
  矿脉: "冰晶",
  晶石: "冰晶",
  岩石: "岩石",
  泥土: "岩石",
  页岩: "岩石",
  草地: "草叶",
  草甸: "草叶",
  苔藓: "草叶",
  红瓦: "砖瓦",
  墙体: "窗格",
};
const colorOK = (v) => typeof v === "string" && /^#[\da-f]{6}$/i.test(v);
const interval =
  (lo, hi, int = false) =>
  (v) =>
    Number.isFinite(v) && (!int || Number.isInteger(v)) && v >= lo && v <= hi;
const unit = interval(0, 1),
  shortText = (v) => typeof v === "string" && v.length <= 100,
  flag = (v) => typeof v === "boolean";
const visualFields = {
  名称: (v) => shortText(v) && v.trim(),
  底色: colorOK,
  辅色: colorOK,
  纹理: (v) => patterns.includes(v),
  尺度: interval(0.05, 64),
  强度: unit,
  粗糙度: unit,
  金属度: unit,
  自发光: unit,
  凹凸: unit,
  种子: interval(0, 65535, true),
};
const uiFields = {
  标题: shortText,
  提示: shortText,
  目标材料: shortText,
  完成文案: shortText,
  暂停文字: shortText,
  重开文字: shortText,
  主题色: colorOK,
  面板色: colorOK,
  文字色: colorOK,
  位置: (v) => ["左上", "左下", "右上", "右下"].includes(v),
  字号: interval(12, 28, true),
  透明度: unit,
  显示计时: flag,
  显示进度: flag,
  允许采集: flag,
  点击载荷: interval(0, 1000000, true),
  目标数量: interval(1, 100000, true),
};
function validateFields(input, schema) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("材质或 UI 需要参数对象");
  for (const [k, v] of Object.entries(input))
    if (!Object.hasOwn(schema, k) || !schema[k](v))
      throw Error("无效的材质或 UI 属性：" + k);
}
function validateLook(scene) {
  const styles = scene.材质 ?? [],
    seen = new Set();
  if (!Array.isArray(styles) || styles.length > 512)
    throw Error("材质列表无效或超过 512 项");
  for (const m of styles) {
    validateFields(m, visualFields);
    if (!m.名称 || seen.has(m.名称)) throw Error("材质名称为空或重复");
    seen.add(m.名称);
  }
  validateFields(scene.界面 ?? {}, uiFields);
}
function physicalScene({ 材质, 界面, 对象, 事件, ...recipe }) {
  return recipe;
}
function resolveStyle(f, map) {
  const label = tag(f),
    target = f.Body || f.Material,
    group = f.Body?.split("/")[0];
  const m = {
    ...map.get(label),
    ...map.get(group),
    ...map.get(target),
    ...f.style,
  };
  const name =
    m.纹理 ?? (Object.hasOwn(natural, label) ? natural[label] : "纯色");
  const glossy = ["冰晶", "金属", "水波"].includes(name),
    base = m.底色 ?? hue(label);
  const other =
    m.辅色 ??
    (name === "水波" ? "#c7ffff" : name === "冰晶" ? "#f3faff" : null);
  const rgb = (hex) =>
    [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return [
    ...rgb(base),
    ...(other ? rgb(other) : rgb(base).map((v) => v * 0.48)),
    patterns.indexOf(name),
    m.尺度 ?? 1,
    m.强度 ?? 0.65,
    m.种子 ?? 0,
    m.粗糙度 ?? (glossy ? 0.25 : 0.78),
    m.金属度 ?? (name === "金属" ? 0.9 : 0),
    m.自发光 ?? 0,
    m.凹凸 ?? 0.16,
  ];
}
export {
  patterns,
  validateFields,
  uiFields,
  validateLook,
  physicalScene,
  resolveStyle,
};
