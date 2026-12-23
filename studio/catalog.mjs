// Templates are ordinary Matter recipes. All geometry, including built-in examples,
// comes from the same session API used by games.
const body = (名称, x, z, w, d, h) => ({ 名称, 起点: [x, z], 尺寸: [w, d, h] });
const layer = (材料, 数量) => ({ 材料, 数量 });
const palette = {
  草甸: "#8fc96b",
  草地: "#87bc65",
  苔藓: "#74ae5f",
  泥土: "#926748",
  页岩: "#526278",
  河水: "#36b9cc",
  冰: "#91e5ef",
  细砂: "#eec580",
  积雪: "#eef5ff",
  岩石: "#8793a3",
  木板: "#ce945a",
  木桩: "#965d3f",
  树干: "#854b2f",
  松针: "#258060",
  新叶: "#35a16d",
  树梢: "#6cc36f",
  树叶: "#80b93f",
  叶冠: "#add559",
  石基: "#697787",
  墙体: "#e8b976",
  屋檐: "#a14636",
  红瓦: "#d55d40",
  屋脊: "#ec7b4a",
  烟囱: "#6d5960",
  晶石: "#a790ed",
  矿脉: "#7a69bf",
};
const prefabs = {
  云杉: [
    body("树干", 0, 0, 1, 1, 2),
    body("松针", -1, -1, 3, 3, 2),
    body("新叶", -1, 0, 3, 1, 1),
    body("树梢", 0, 0, 1, 1, 2),
  ],
  阔叶树: [
    body("树干", 0, 0, 1, 1, 2),
    body("树叶", -1, -1, 3, 3, 2),
    body("叶冠", -1, -1, 2, 2, 1),
  ],
  木桥: [
    body("木板", -2, -1, 5, 3, 1),
    ...[-1, 1].flatMap((z, i) =>
      [-2, 2].map((x, j) => body(`木桩${i * 2 + j}`, x, z, 1, 1, 1)),
    ),
  ],
  小屋: [
    body("石基", -1, -1, 3, 3, 1),
    body("墙体", -1, -1, 3, 3, 3),
    body("屋檐", -2, -2, 5, 5, 1),
    body("红瓦", -1, -2, 3, 5, 1),
    body("屋脊", 0, -2, 1, 5, 1),
    body("烟囱", 1, -1, 1, 1, 2),
  ],
  紫晶: [body("矿脉", 0, 0, 1, 1, 2), body("晶石", 0, 0, 1, 1, 1)],
};
const standardMaterials = [
  ["草地", 4],
  ["河水", 6],
  ["积雪", 3],
  ["细砂", 4],
  ["岩石", 2],
  ["泥土", 4],
  ["页岩", 2],
  ["冰", 4],
  ["草甸", 4],
  ["苔藓", 4],
];
const materialSpec = ([名称, 粒子密度]) => ({ 名称, 粒子密度 });
const catalog = [
  "草地",
  "岩石",
  "积雪",
  "河水",
  "云杉",
  "阔叶树",
  "木桥",
  "小屋",
  "紫晶",
];
const terrain = (s, x, z, 各层) => s.地格.push({ 位置: [x, z], 各层 });
function blankWorld(名称 = "未命名场景") {
  return {
    名称,
    材料: standardMaterials.map(materialSpec),
    模型: [],
    实例: [],
    地格: [],
    容器: [],
    刚体: [],
    规则: [],
    步骤: [],
  };
}
function unique(list, base) {
  const names = new Set(list.map((o) => o.名称));
  let name = base,
    k = 2;
  while (names.has(name)) name = `${base} ${k++}`;
  return name;
}
function addAsset(s, type, x, z) {
  if (prefabs[type]) {
    let template = s.模型.find((m) => m.名称 === type);
    if (!template) {
      template = { 名称: type, 刚体: structuredClone(prefabs[type]) };
      s.模型.push(template);
    }
    s.实例.push({
      名称: unique([...s.实例, ...s.刚体], type),
      模型: type,
      起点: [x, z],
      旋转: 0,
    });
    return ["实例", s.实例.length - 1];
  }
  if (type === "刚体") {
    s.刚体.push(body(unique([...s.刚体, ...s.实例], "木板"), x, z, 2, 1, 1));
    return ["刚体", s.刚体.length - 1];
  }
  let spec = s.材料.find((m) => m.名称 === type);
  if (!spec) {
    spec = materialSpec(
      standardMaterials.find(([m]) => m === type) ?? [type, 1],
    );
    s.材料.push(spec);
  }
  const l = layer(type, spec.粒子密度 * (type === "岩石" ? 2 : 1));
  const i = s.地格.findIndex((c) => c.位置[0] === x && c.位置[1] === z);
  if (i !== -1) {
    s.地格[i].各层.push(l);
    return ["地格", i];
  }
  terrain(s, x, z, [l]);
  return ["地格", s.地格.length - 1];
}
function island() {
  const s = blankWorld("松溪浮岛");
  for (let z = -6; z <= 6; z++)
    for (let x = -8; x <= 8; x++) {
      const n = Math.abs((x * 97 + z * 139 + x * z * 23) % 17);
      if ((x * x) / 87 + (z * z) / 55 > 1.08 + n * 0.009) continue;
      const river = z < -3 ? -1 : z > 3 ? 1 : 0;
      const water = Math.abs(x - river) <= 1;
      const edge = Math.abs(x - river) === 2 && Math.abs(z) > 1;
      const soil =
        (x * x) / 87 + (z * z) / 55 > 0.84 && n < 8 && !water && Math.abs(z) > 2
          ? 1
          : 2;
      const top = water
        ? "河水"
        : edge && n < 10
          ? "细砂"
          : n < 4
            ? "苔藓"
            : n > 10
              ? "草甸"
              : "草地";
      terrain(s, x, z, [
        layer("页岩", 2),
        layer("泥土", water ? 4 : 4 * soil),
        layer(top, water ? 6 : 4),
      ]);
    }
  for (const [type, x, z] of [
    ["木桥", 0, 0],
    ["小屋", 4, -3],
    ["云杉", -6, -3],
    ["云杉", -4, 0],
    ["阔叶树", -6, 3],
    ["云杉", -3, 5],
    ["阔叶树", 7, 1],
    ["云杉", 6, 4],
    ["紫晶", -7, 0],
    ["紫晶", 4, 4],
    ["紫晶", 3, 5],
  ])
    addAsset(s, type, x, z);
  for (const [x, z] of [
    [-2, -3],
    [-3, -4],
    [2, 3],
    [3, 3],
    [8, 0],
    [-5, 5],
    [-4, 4],
  ]) {
    const c = s.地格.find((g) => g.位置[0] === x && g.位置[1] === z);
    if (c) c.各层.push(layer("岩石", 2));
  }
  return s;
}
function bench() {
  const s = blankWorld("联动工坊");
  s.模型.push({
    名称: "升降台",
    地格: [{ 位置: [0, 0], 各层: [layer("细砂", 16)] }],
    刚体: [body("木板", -1, -1, 3, 3, 1)],
  });
  s.实例 = [-4, 0, 4].map((x, i) => ({
    名称: ["甲台", "乙台", "丙台"][i],
    模型: "升降台",
    起点: [x, 0],
  }));
  s.容器.push({ 名称: "料仓", 材料: "细砂", 数量: 16 });
  s.规则 = [
    {
      名称: "甲降乙升",
      物体: "甲台/木板",
      变化: "下降",
      延迟: 3,
      执行: { 动作: "放置", 容器: "料仓", 材料: "细砂", 数量: 8, 位置: [0, 0] },
    },
    {
      名称: "乙升丙升",
      物体: "乙台/木板",
      变化: "升高",
      延迟: 3,
      执行: { 动作: "放置", 容器: "料仓", 材料: "细砂", 数量: 8, 位置: [4, 0] },
    },
  ];
  s.步骤 = [
    { 动作: "调密度", 位置: [-4, 0], 粒子密度: 8 },
    { 动作: "推进", 时长: 6 },
  ];
  return s;
}
function tearLab() {
  const s = blankWorld("接缝撕裂实验");
  s.材料 = [
    { 名称: "木板", 粒子密度: 4 },
    {
      名称: "接缝",
      粒子密度: 4,
      物理: { 单粒质量: 1, 断裂阈值: 3, 回弹千分比: 100 },
    },
  ];
  const panel = {
    名称: "拼接板",
    物理: { 单粒质量: 2, 断裂阈值: 20, 回弹千分比: 250 },
    地格: [],
  };
  for (let z = -1; z <= 1; z++)
    for (let x = -4; x <= 4; x++)
      terrain(panel, x, z, [layer(x === 0 ? "接缝" : "木板", 4)]);
  s.模型 = [panel];
  s.实例 = [
    { 名称: "试件", 模型: "拼接板", 起点: [0, 2] },
    { 名称: "对照", 模型: "拼接板", 起点: [0, -2] },
  ];
  s.材质 = [
    {
      名称: "木板",
      纹理: "木纹",
      底色: "#99572d",
      辅色: "#e8b379",
      尺度: 1.6,
      粗糙度: 0.7,
    },
    { 名称: "接缝", 底色: "#159b9b", 粗糙度: 0.35 },
  ];
  s.界面 = {
    标题: "接缝撕裂实验",
    提示: "相同的两块板，只对试件的青色接缝施力。拆下的粒子移到右侧，可拖动旋转观察。",
    位置: "左上",
    允许采集: false,
    显示进度: false,
    主题色: "#64e1d8",
    重开文字: "重放",
  };
  for (let z = 1; z <= 3; z++)
    s.步骤.push(
      { 动作: "推进", 时长: z === 1 ? 4 : 3 },
      { 动作: "撕裂", 位置: [0, z], 载荷: 12, 数量: 4, 容器: "收集盒" },
      { 动作: "放置", 位置: [6, z], 数量: 4, 材料: "接缝", 容器: "收集盒" },
    );
  return s;
}
function bondLab() {
  const s = blankWorld("裂纹工坊");
  s.材料 = [
    { 名称: "陶板", 粒子密度: 4 },
    {
      名称: "铜缝",
      粒子密度: 4,
      物理: { 单粒质量: 1, 断裂阈值: 3, 回弹千分比: 80 },
    },
  ];
  const plate = {
    名称: "陶瓷拼板",
    地格: [],
    物理: { 单粒质量: 2, 断裂阈值: 18, 回弹千分比: 120 },
  };
  for (let z = -3; z <= 3; z++)
    for (let x = -6; x <= 6; x++)
      terrain(plate, x, z, [layer(x === 0 ? "铜缝" : "陶板", 4)]);
  s.模型 = [plate];
  s.实例 = [{ 名称: "拼板", 模型: plate.名称, 起点: [0, 0] }];
  s.材质 = [
    {
      名称: "陶板",
      纹理: "大理石",
      底色: "#58969e",
      辅色: "#dce9d9",
      强度: 0.72,
      尺度: 0.38,
      粗糙度: 0.37,
      凹凸: 0.065,
    },
    {
      名称: "铜缝",
      纹理: "金属",
      底色: "#d99154",
      辅色: "#ffc085",
      金属度: 0.72,
      粗糙度: 0.43,
    },
  ];
  s.界面 = {
    标题: "裂纹工坊",
    提示: "点击格线施力，试试铜色接缝和青色陶板。拖动旋转，滚轮缩放。",
    主题色: "#7de6d4",
    允许采集: false,
    点击载荷: 240,
    显示计时: false,
    重开文字: "重置拼板",
  };
  return s;
}
function motionLab() {
  const s = bondLab();
  s.分块动力学 = true;
  s.名称 = s.界面.标题 = "分块动力学";
  s.界面.提示 =
    "在中心施力让拼板分开。切换到推动，点击边角使它旋转，或让两块相撞。";
  s.模型[0].物理.回弹千分比 = 420;
  s.材料[1].物理.回弹千分比 = 300;
  return s;
}
// An ordinary recipe: two edge impulses, 240 loose tiles and one connected
// central plate. All subsequent propagation is handled by the solver.
function relayLab() {
  const s = motionLab(),
    plate = s.模型[0];
  s.名称 = s.界面.标题 = "连锁碰撞场";
  s.界面.提示 =
    "两角的铜块会先撞向邻块。试试在中心施力，或切到推动，点击任意一块。";
  s.界面.重开文字 = "重置阵列";
  s.实例[0].名称 = "阵列";
  plate.地格 = [];
  plate.物理.回弹千分比 = 920;
  s.材料[1].物理.回弹千分比 = 900;
  for (let z = -8; z < 8; z++) {
    for (let x = -8; x < 8; x++) {
      const center = x >= -2 && x < 2 && z >= -2 && z < 2;
      const copper = center ? x === -1 : x === z && (x === -8 || x === 7);
      terrain(plate, center ? x - 1 : x * 2, center ? z - 1 : z * 2, [
        layer(copper ? "铜缝" : "陶板", 4),
      ]);
    }
  }
  s.步骤 = [
    { 动作: "推动", 位置: [-16, -16], 冲量: [32, 6, 0] },
    { 动作: "推动", 位置: [14, 14], 冲量: [-32, 6, 0] },
  ];
  return s;
}
function normalize(s) {
  for (const k of [
    "材料",
    "模型",
    "实例",
    "地格",
    "容器",
    "刚体",
    "规则",
    "步骤",
    "材质",
  ])
    s[k] ??= [];
  for (const c of s.地格) c.各层 ??= [];
  return s;
}
function tag(f) {
  return (
    f.Material ||
    f.Body.split("/")
      .at(-1)
      .replace(/[\d ]+$/, "")
  );
}
function hue(name) {
  if (Object.hasOwn(palette, name)) return palette[name];
  let h = 0;
  for (const c of name) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return ["#aea1ed", "#cd9d61", "#86aecb", "#da8971", "#85bdae", "#9ab075"][
    h % 6
  ];
}
// Get occupied coordinates, including rotated prefab bodies that overhang the ground.
function footprint(scene) {
  const cells = new Map();
  function visit(t, [ox, oz], turns = 0) {
    function put(x, z) {
      for (let i = 0; i < turns; i++) [x, z] = [-z, x];
      x += ox;
      z += oz;
      cells.set(`${x},${z}`, [x, z]);
      if (cells.size > 16384) throw Error("编辑器单场景最多预览 16,384 格");
    }
    for (const c of t.地格 ?? []) put(...c.位置);
    for (const b of t.刚体 ?? [])
      for (let i = 0; i < b.尺寸[0]; i++)
        for (let j = 0; j < b.尺寸[1]; j++) put(b.起点[0] + i, b.起点[1] + j);
  }
  visit(scene, [0, 0]);
  for (const o of scene.实例)
    visit(
      scene.模型.find((t) => t.名称 === o.模型),
      o.起点,
      o.旋转,
    );
  return [...cells.values()];
}
export {
  body,
  layer,
  prefabs,
  catalog,
  blankWorld,
  addAsset,
  unique,
  island,
  bench,
  tearLab,
  bondLab,
  motionLab,
  relayLab,
  normalize,
  footprint,
  hue,
  tag,
};
