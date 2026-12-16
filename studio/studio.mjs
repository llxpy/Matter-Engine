import { coastScene } from "./coast.mjs";
import { physicalScene } from "./look.mjs";
import { gameUI, GameRun, mountHUD } from "./player.mjs";
import { exportGame } from "./export.mjs";
import { initMatter } from "../web/matter.mjs";
import { blankWorld, island, bench, normalize, hue } from "./catalog.mjs";
import { Viewport } from "./viewport.mjs";
import { icon } from "./icons.mjs";

const $ = (id) => document.getElementById(id),
  all = (q) => [...document.querySelectorAll(q)];
const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
import { chatPayload, readPlan, applyPlan, checkScene } from "./agent.mjs";
const cacheKey = "matter.studio.scene.v1";
let view,
  runner,
  hudUpdate,
  preview = false;
const glyph = {
  实例: "box",
  刚体: "cube",
  地格: "layers",
  材料: "brush",
  容器: "folder",
  规则: "bolt",
  模型: "wire",
  场景: "home",
  材质: "brush",
};
const labels = {
  实例: "模型实例",
  刚体: "独立刚体",
  地格: "地格",
  材料: "材料",
  容器: "容器",
  规则: "因果规则",
  模型: "模型模板",
  场景: "世界设置",
  材质: "程序化材质",
};
const folded = new Set(["材料", "模型", "地格", "容器", "规则"]);
let engine,
  doc,
  session,
  state,
  cells,
  pick = ["实例", 0],
  tool = "select";
let playing = false,
  paused = false,
  timer,
  clock = 0,
  pending = 0,
  revision = 0,
  elapsed = 0;
let undo = [],
  redo = [],
  toastTime,
  drag = null,
  logCount = 0,
  busy = null,
  history = [];
const obj = () => doc[pick[0]]?.[pick[1]];
const cellStr = (x, z) => `${x}, ${z}`;
function title(kind, o) {
  if (kind === "地格")
    return `${o.各层.at(-1)?.材料 || "空格"}  [${o.位置.join(", ")}]`;
  if (kind === "容器") return `${o.名称} · ${o.材料}`;
  return o?.名称 || doc.名称;
}
function log(text, error = false) {
  const el = document.createElement("div");
  if (error) el.className = "warn";
  el.innerHTML = `<span>${String(logCount + 1).padStart(3, "0")}</span>${esc(text)}`;
  $("console").append(el);
  if ($("console").childElementCount > 150) $("console").firstChild.remove();
  $("console").scrollTop = $("console").scrollHeight;
  $("messages").textContent = ++logCount;
}
function say(text, error = false) {
  clearTimeout(toastTime);
  $("notice").textContent = text;
  $("notice").style.borderColor = error ? "#fa897d" : "#7ce9c15a";
  toastTime = setTimeout(
    () => ($("notice").textContent = ""),
    error ? 4800 : 2300,
  );
  log(text, error);
}
function fail(e) {
  say(e.message || String(e), true);
}
function request(c) {
  const r = session.request(c);
  clock = r.时刻;
  pending = r.待执行;
  revision = r.版本;
  if (r.错误) throw Error(r.错误);
  return r.结果;
}
function saveDraft() {
  try {
    localStorage.setItem(cacheKey, JSON.stringify(doc));
    $("saved").textContent = "草稿已保存";
  } catch {
    $("saved").textContent = "请导出场景";
  }
}
function compile(scene, verifySteps = false) {
  const range = checkScene(scene);
  if (verifySteps && scene.步骤.length) {
    const trial = engine.create(physicalScene(scene));
    try {
      for (const [i, c] of scene.步骤.entries()) {
        const r = trial.request(c);
        if (r.错误) throw Error(`第 ${i + 1} 步：${r.错误}`);
        if (Array.isArray(r.结果)) {
          const bad = r.结果.find((e) => e.失败);
          if (bad) throw Error(bad.失败);
        }
      }
    } finally {
      trial.close();
    }
  }
  const next = engine.create(physicalScene(scene));
  try {
    const probe = next.request({ 动作: "状态" });
    if (probe.错误) throw Error(probe.错误);
    const mesh = range.length
      ? next.request({ 动作: "网格", 范围: range })
      : { 结果: {} };
    if (mesh.错误) throw Error(mesh.错误);
    view.mesh(mesh.结果, scene);
    session?.close();
    session = next;
    doc = scene;
    cells = range;
    state = probe.结果;
    clock = probe.时刻;
    pending = probe.待执行;
    revision = probe.版本;
  } catch (e) {
    next.close();
    throw e;
  }
}
function applyLook(next) {
  if (
    JSON.stringify(doc.材质) !== JSON.stringify(next.材质) ||
    JSON.stringify(doc.街区) !== JSON.stringify(next.街区)
  )
    view.mesh(view.snapshot, next);
  doc = next;
}
function historyPush(h, entry) {
  h.push(entry);
  if (h.length > 40) h.shift();
}
function restore(from, to) {
  if (busy || playing || !from.length) return;
  historyPush(to, { scene: doc, selection: pick });
  const old = from.pop();
  const preserveCamera =
    JSON.stringify(physicalScene(old.scene)) ===
    JSON.stringify(physicalScene(doc));
  if (preserveCamera) applyLook(old.scene);
  else compile(old.scene);
  pick = old.selection;
  history = [];
  if (!preserveCamera) view.fit();
  saveDraft();
  render();
}
function openScene(s) {
  const next = normalize(s);
  compile(next);
  preview = false;
  undo = [];
  redo = [];
  history = [];
  $("thread").replaceChildren();
  pick = next.街区
    ? ["场景", 0]
    : next.实例.length
      ? ["实例", 0]
      : next.刚体.length
        ? ["刚体", 0]
        : ["场景", 0];
  $("filter").value = "";
  view.fit(null, true);
  saveDraft();
  render();
  log(`已打开 ${doc.名称} · ${state.统计.Particles} 颗粒子`);
}
function hitInfo(f) {
  if (!f) return ["场景", 0];
  if (f.Body) {
    const b = doc.刚体.findIndex((o) => o.名称 === f.Body);
    if (b >= 0) return ["刚体", b];
    const index = doc.实例.findIndex((o) => f.Body.startsWith(o.名称 + "/"));
    if (index >= 0) return ["实例", index];
  } else {
    const i = doc.地格.findIndex(
      (o) => o.位置[0] === f.Cell.X && o.位置[1] === f.Cell.Z,
    );
    if (i >= 0) return ["地格", i];
    const instance = doc.实例.findIndex((o) => {
      const model = doc.模型.find((m) => m.名称 === o.模型);
      return (model?.地格 || []).some((l) => {
        let [x, z] = l.位置;
        for (let j = 0; j < o.旋转; j++) [x, z] = [-z, x];
        return x + o.起点[0] === f.Cell.X && z + o.起点[1] === f.Cell.Z;
      });
    });
    if (instance >= 0) return ["实例", instance];
  }
  return ["场景", 0];
}
function selected(f) {
  const [k, i] = pick,
    o = obj();
  if (!o) return false;
  if (k === "材质")
    return (
      f.Material === o.名称 ||
      f.Body === o.名称 ||
      f.Body?.startsWith(o.名称 + "/") ||
      f.Body?.endsWith("/" + o.名称)
    );
  if (k === "材料") return f.Material === o.名称;
  if (k === "地格")
    return !f.Body && o.位置[0] === f.Cell.X && o.位置[1] === f.Cell.Z;
  if (k === "刚体") return f.Body === o.名称;
  if (k === "实例")
    return f.Body
      ? f.Body.startsWith(o.名称 + "/")
      : !!doc.模型.find((m) => m.名称 === o.模型)?.地格?.length &&
          hitInfo(f)[1] === i &&
          hitInfo(f)[0] === "实例";
  return false;
}
function choose(kind, index = 0, scroll = false) {
  pick = [kind, index];
  if (scroll) folded.delete(kind);
  tree();
  inspect();
  paint();
  if (scroll)
    $("items").querySelector(".selected")?.scrollIntoView({ block: "nearest" });
}
function tree() {
  const term = $("filter").value.trim().toLowerCase();
  let html = `<button class="group ${pick[0] === "场景" ? "selected" : ""}" data-kind="场景" data-i="0">${icon("home")}<span>${esc(doc.名称)}</span></button>`;
  for (const k of [
    "实例",
    "刚体",
    "地格",
    "材质",
    "材料",
    "模型",
    "容器",
    "规则",
  ]) {
    const list = doc[k],
      collapse = !term && folded.has(k);
    let rows = "",
      shown = 0,
      matched = 0;
    if (!collapse)
      list.forEach((o, i) => {
        const label = title(k, o);
        if (term && !label.toLowerCase().includes(term)) return;
        matched++;
        if (shown >= 240 && !(pick[0] === k && pick[1] === i)) return;
        shown++;
        const mark =
          k === "材料" || k === "地格"
            ? `<i class="swatch" style="background:${hue(k === "材料" ? o.名称 : o.各层.at(-1)?.材料 || "")}"></i>`
            : icon(glyph[k]);
        rows += `<button data-kind="${k}" data-i="${i}" class="row ${pick[0] === k && pick[1] === i ? "selected" : ""}" title="${esc(label)}">${mark}<span>${esc(label)}</span></button>`;
      });
    if (term && !matched) continue;
    if (shown < matched)
      rows += '<div class="row muted">输入坐标查找更多地格</div>';
    html += `<button data-group="${k}" class="group">${icon(collapse ? "right" : "down")}<span>${labels[k]}</span><small>${term ? matched : list.length}</small></button>${rows}`;
  }
  $("items").innerHTML = html;
}
function paint() {
  const grid = view.grid,
    wire = view.wire;
  if (playing || preview) {
    view.grid = false;
    view.wire = false;
  }
  view.draw(playing || preview ? undefined : selected);
  view.grid = grid;
  view.wire = wire;
  if (view.bay) return;
  $("percent").textContent = Math.round(view.zoom * 100) + "%";
  const axes = [
    ["X", view.ca, view.sa * view.se, "#ff8e82"],
    ["Z", -view.sa, view.ca * view.se, "#76aaff"],
    ["Y", 0, -view.ce, "#88e2b2"],
  ];
  $("gizmo").innerHTML =
    `<svg viewBox="0 0 84 84">${axes.map(([l, x, y, c]) => `<path d="M42 42l${26 * x} ${26 * y}" stroke="${c}" stroke-width="2"/><circle cx="${42 + 30 * x}" cy="${42 + 30 * y}" r="8" fill="${c}"/><text x="${42 + 30 * x}" y="${45.6 + 30 * y}" text-anchor="middle" font-family="Arial" font-size="10" font-weight="700" fill="#182129">${l}</text>`).join("")}<circle cx="42" cy="42" r="3.5" fill="#dce4f2"/></svg>`;
}
function status() {
  if (playing) hudUpdate?.(runner.count, clock, paused);
  $("counts").textContent = view.bay
    ? `${doc.街区.楼栋} 栋 · ${Math.round(view.bay.count / 3).toLocaleString()} 三角形 · 透视光栅`
    : `${state.统计.Particles.toLocaleString()} 粒子　 ·　${state.统计.Columns} 地格　 ·　${view.rows.length * 2} 三角形`;
  $("status").textContent = playing
    ? `时刻 ${clock}　待执行 ${pending}`
    : "引擎就绪";
  $("mode").textContent = playing
    ? paused
      ? "已暂停"
      : "运行中"
    : "AI 创作模式";
}
function render() {
  $("name").value = doc.名称;
  document.title = doc.名称 + " · Matter Studio";
  for (const k of ["new", "open", "play", "step", "config", "export"])
    $(k).disabled = !!busy || (playing && ["new", "open"].includes(k));
  $("undo").disabled = !!busy || playing || !undo.length;
  $("redo").disabled = !!busy || playing || !redo.length;
  $("play").innerHTML = playing ? icon("stop") + "停止" : icon("play") + "运行";
  $("pause").disabled = !playing;
  $("pause").classList.toggle("selected", paused);
  document.body.classList.toggle("running", playing);
  for (const el of all("[data-tool]")) {
    el.classList.toggle("selected", tool === el.dataset.tool);
  }
  $("send").textContent = busy ? "取消" : config.model ? "发送" : "连接模型";
  $("send").disabled = playing;
  $("prompt").disabled = playing || !!busy;
  $("grid").classList.toggle("selected", view.grid);
  $("wire").classList.toggle("selected", view.wire);
  $("stage").classList.toggle("grab", tool === "pan");
  $("viewHint").textContent = playing
    ? "停止后还原场景"
    : "拖动旋转　·　中键平移　·　滚轮缩放";
  if (pick[0] !== "场景" && !obj()) pick = ["场景", 0];
  $("stage").parentElement.classList.toggle("preview", preview || playing);
  document.body.classList.toggle("city", !!view.bay);
  $("prompt").placeholder = view.bay
    ? "例如：太阳再低一点，路面半干，楼房增至 11 栋，霓虹改成青色。"
    : "描述你想创建的场景，例如：生成一条雨后的滨海大道，日落，棕榈树和霓虹灯。";
  if (view.bay)
    $("viewHint").textContent =
      "WASD 移动 · Q/E 升降 · 6 车间 · 7 工台 · 0 微距 · 8 街景 · 9 入口 · G 画质 · B 测速";
  $("stage").parentElement.classList.toggle("activeGame", playing);
  $("uiPreview").disabled = playing;
  $("uiPreview").classList.toggle("selected", preview || playing);
  if (preview && !playing) {
    mountHUD($("hud"), gameUI(doc), null, null)(0, 0, false);
  }
  if (!preview && !playing) $("hud").hidden = true;
  tree();
  inspect();
  status();
  paint();
}
const field = (label, html) =>
  `<div class="line"><label>${label}</label>${html}</div>`;
const value = (label, v) =>
  field(label, `<span class="value">${esc(v)}</span>`);
const section = (i, name, content, extra = "") =>
  `<div class="block"><h3 data-icon="${i}">${icon(i)}${name}<small>${esc(extra)}</small></h3>${content}</div>`;
function inspect() {
  const [k] = pick,
    o = obj(),
    name = title(k, o),
    target = $("inspect");
  $("context").textContent = playing
    ? "停止运行后可继续创作"
    : "已选 · " + name;
  let html = `<div class="line object-title"><i>${icon(glyph[k])}</i><div><div class="cut title">${esc(name)}</div><small>${labels[k]}</small></div></div>`;
  if (o?.起点) {
    const bodies = (state.刚体 || []).filter((b) =>
      k === "刚体" ? o.名称 === b.Name : b.Name.startsWith(o.名称 + "/"),
    );
    html += section(
      "move",
      "变换",
      value("位置 X / Z", o.起点.join("  /  ")) +
        (o.模型
          ? value("模型", o.模型) + value("旋转", (o.旋转 || 0) * 90 + "°")
          : value("尺寸", o.尺寸.join(" × "))),
    );
    if (bodies.length)
      html += section(
        "layers",
        "支撑高度",
        bodies
          .map((b) => value(esc(b.Name.split("/").at(-1)), b.Bottom + " 格"))
          .join(""),
        "Y",
      );
  } else if (k === "地格") {
    const layers = request({ 动作: "观察", 位置: o.位置 }).剖面 || [];
    html += section(
      "layers",
      "实时剖面",
      layers
        .map((l) => value(esc(l.Material), `${l.Qty} 颗 · 密度 ${l.Density}`))
        .join("") || "该格已挖空",
    );
  } else if (o && k !== "材质")
    html += section(
      "layers",
      "定义",
      `<pre>${esc(JSON.stringify(o, null, 2))}</pre>`,
    );
  html += section(
    "cube",
    "世界状态",
    value("粒子总量", state.统计.Particles.toLocaleString()) +
      value("刚体", state.统计.Bodies) +
      value("因果规则", doc.规则.length) +
      value("运行步骤", doc.步骤.length) +
      value("待执行", pending),
  );
  if (doc.步骤.length)
    html += section(
      "bolt",
      "运行顺序",
      doc.步骤.map((c, i) => value(String(i + 1), c.动作)).join(""),
    );
  const finishes = doc.材质.filter(
    (m) =>
      m.名称 === o?.名称 ||
      m.名称.startsWith((o?.名称 ?? "") + "/") ||
      o?.各层?.some((l) => l.材料 === m.名称),
  );
  const properties = (data) =>
    Object.entries(data)
      .map(([key, v]) =>
        field(
          esc(key),
          `<span class="value">${typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? `<i class="swatch" style="background:${v}"></i> ` : ""}${esc(typeof v === "boolean" ? (v ? "开" : "关") : v)}</span>`,
        ),
      )
      .join("");
  if (finishes.length)
    html += section(
      "brush",
      "程序化材质",
      finishes.map((m) => properties(m)).join("<hr>"),
    );
  if (k === "场景" || preview)
    html += section("layers", "游戏 UI", properties(gameUI(doc)));
  if (doc.街区)
    html = section("layers", "滨海街区", properties(doc.街区)) + html;
  target.innerHTML = html;
}
function setTool(name) {
  tool = name;
  render();
}
function dialog(title, content) {
  $("dialogTitle").textContent = title;
  $("dialogContent").innerHTML = content;
  $("dialog").showModal();
}
function openNew() {
  dialog(
    "新建场景",
    "<p>请选择起始内容。当前编辑会保留在撤销记录中。</p>" +
      [
        ["空白场景", "描述要生成的地形和物体"],
        ["松溪浮岛", "包含材料、树木、小屋与桥梁"],
        ["联动工坊", "模型复用、压实与延迟联动"],
        ["暮湾大道 · 高画质", "自动生成滨海街区、湿路反射与日落光影"],
        ["七号维修间", "进入滨海车间，查看机械细节、旧化材质与局部照明"],
      ]
        .map(
          ([a, b], i) =>
            `<button class="outline" data-preset="${i}">${icon(["file", "layers", "bolt", "cube", "layers"][i])}<span>${a}<small>${b}</small></span></button>`,
        )
        .join(""),
  );
}
function help() {
  dialog(
    "操作指南",
    `<p><b>创作</b>连接兼容 OpenAI Chat Completions 的模型。选中物体，输入想要的变化，按 Enter 发送。修改按整轮撤销。</p><p><b>观察</b>拖动旋转，中键平移，滚轮缩放。F 聚焦，G 切换网格。检查器只读。</p><p><b>运行</b>空格开始或停止，停止后还原初态。新建 → 联动工坊可观察延迟联动。</p><p><b>保存</b>导出游戏可获得离线 HTML；Ctrl+S 导出场景初态，Ctrl+Z 撤销，Ctrl+Y 重做。草稿自动保存在本浏览器。</p>`,
  );
}
function replaceScene(s) {
  const old = { scene: doc, selection: pick };
  openScene(s);
  undo.push(old);
  render();
}
function download() {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(doc, null, 2) + "\n"], {
      type: "application/json",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = doc.名称.replace(/[\\/:*?"<>|]/g, "_") + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  say("已导出编辑场景：" + a.download);
}
function showTab(tab) {
  $("chat").hidden = tab !== "chat";
  $("console").hidden = tab === "chat";
  for (const b of all("[data-tab]"))
    b.classList.toggle("current", b.dataset.tab === tab);
  $("console").scrollTop = $("console").scrollHeight;
}
function refreshState(events = []) {
  const coords = new Map(cells.map((p) => [p.join(), p]));
  for (const e of events ?? []) {
    if (e.失败) say(e.失败, true);
    if (e.调度超限) say("待执行队列达到上限", true);
    if (e.规则) log(`时刻 ${e.时刻} · ${e.规则}`);
    for (const c of e.更新格 || []) coords.set(`${c.X},${c.Z}`, [c.X, c.Z]);
    for (const m of e.移动 || []) log(`${m.Name} · 高度 ${m.From} → ${m.To}`);
  }
  cells = [...coords.values()];
  state = request({ 动作: "状态" });
  view.mesh(cells.length ? request({ 动作: "网格", 范围: cells }) : {}, doc);
  status();
  paint();
  inspect();
}
function tick() {
  if (!playing) return;
  try {
    runner.tick();
    status();
  } catch (e) {
    paused = true;
    refreshState();
    render();
    fail(e);
  }
}
function start(single = false) {
  if (playing) return;
  compile(doc);
  playing = true;
  paused = single;
  runner = new GameRun(doc, request, refreshState);
  hudUpdate = mountHUD(
    $("hud"),
    runner.ui,
    () => $("pause").click(),
    () => {
      stop();
      start();
    },
  );
  log("已启动独立运行会话。");
  render();
  try {
    runner.script();
  } catch (e) {
    paused = true;
    render();
    fail(e);
  }
  timer = setInterval(() => {
    if (!paused) tick();
  }, 500);
}
function stop() {
  clearInterval(timer);
  playing = false;
  paused = false;
  compile(doc);
  render();
  log("停止运行，已还原编辑状态。");
}
function zoom(factor) {
  view.zoom = Math.min(6, Math.max(0.22, view.zoom * factor));
  paint();
}
function position(e) {
  const r = $("stage").getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}
function navigation() {
  const c = $("stage");
  c.oncontextmenu = (e) => e.preventDefault();
  c.onwheel = (e) => {
    if (view.bay) return;
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * 0.0013));
  };
  c.onpointerdown = (e) => {
    if (view.bay) return;
    if (drag) return;
    c.focus();
    c.setPointerCapture(e.pointerId);
    const p = position(e),
      f = view.pick(p);
    let op = e.button === 1 || tool === "pan" || e.shiftKey ? "pan" : "orbit";
    drag = {
      id: e.pointerId,
      start: p,
      op,
      f,
      button: e.button,
      pan: view.pan.slice(),
      a: view.a,
      pitch: view.pitch,
    };
  };
  c.onpointermove = (e) => {
    if (view.bay) return;
    const p = position(e),
      at = view.gridAt(p);
    $("cursor").textContent = `X ${at[0]}    Z ${at[1]}`;
    if (!drag || drag.id !== e.pointerId) return;
    const dx = p[0] - drag.start[0],
      dy = p[1] - drag.start[1];
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    c.classList.add("drag");
    if (drag.op === "pan") view.pan = [drag.pan[0] + dx, drag.pan[1] + dy];
    else if (drag.op === "orbit") {
      view.a = drag.a - dx * 0.009;
      view.pitch = Math.max(0.18, Math.min(1.45, drag.pitch + dy * 0.007));
    }
    paint();
  };
  function release() {
    drag = null;
    c.classList.remove("drag");
  }
  c.onpointercancel = () => {
    release();
    paint();
  };
  c.onpointerleave = () => {
    $("cursor").textContent = "";
  };
  c.onpointerup = (e) => {
    if (view.bay) return;
    if (!drag || drag.id !== e.pointerId) return;
    const { moved, op, f, button } = drag;
    release();
    if (!moved && button === 0 && op !== "pan") {
      if (playing && !paused) {
        try {
          runner.collect(view, position(e), cells, revision);
          status();
        } catch (err) {
          fail(err);
        }
      } else choose(...hitInfo(f), true);
    } else paint();
  };
  $("zoomIn").onclick = () => zoom(1.2);
  $("zoomOut").onclick = () => zoom(1 / 1.2);
  $("focus").onclick = () => {
    view.fit(selected);
    paint();
  };
  $("home").onclick = () => {
    view.fit(null, true);
    paint();
  };
  for (const k of ["grid", "wire"])
    $(k).onclick = () => {
      view[k] = !view[k];
      $(k).classList.toggle("selected", view[k]);
      paint();
    };
  for (const b of all("[data-tool]")) b.onclick = () => setTool(b.dataset.tool);
  new ResizeObserver(() => {
    if (view.bay) {
      view.draw();
      return;
    }
    if (!view.w) return;
    const ratio = Math.min(c.clientWidth / view.w, c.clientHeight / view.h);
    view.base *= ratio;
    view.pan = view.pan.map((v) => v * ratio);
    paint();
  }).observe(c);
}
function controls() {
  $("undo").onclick = () => restore(undo, redo);
  $("redo").onclick = () => restore(redo, undo);
  $("help").onclick = help;
  $("new").onclick = openNew;
  $("open").onclick = () => $("file").click();
  $("uiPreview").onclick = () => {
    preview = !preview;
    render();
  };
  $("export").onclick = async () => {
    try {
      await exportGame(doc);
      say("已导出独立 HTML 游戏 · 从场景初态开始");
    } catch (e) {
      fail(e);
    }
  };
  $("save").onclick = download;
  $("file").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = "";
    try {
      if (file.size > 16 * 1024 * 1024) throw Error("场景文件超过 16 MB");
      const raw = await file.text();
      if (busy || playing) return;
      replaceScene(JSON.parse(raw.replace(/^\uFEFF/, "")));
    } catch (e) {
      fail(e);
    }
  };
  $("close").onclick = () => $("dialog").close();
  $("dialogContent").onclick = (e) => {
    const b = e.target.closest("button");
    if (b?.dataset.preset === undefined) return;
    $("dialog").close();
    replaceScene(
      [
        () => blankWorld(),
        island,
        bench,
        coastScene,
        () => coastScene({ 初始机位: 6 }),
      ][b.dataset.preset](),
    );
  };
  $("filter").oninput = tree;
  $("items").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const group = b.dataset.group;
    if (group) {
      if (folded.has(group)) folded.delete(group);
      else folded.add(group);
      tree();
    } else choose(b.dataset.kind, +b.dataset.i);
  };
  $("items").ondblclick = (e) => {
    if (e.target.closest("[data-kind]")) $("focus").click();
  };
  $("play").onclick = () => {
    if (!view.bay) playing ? stop() : start();
  };
  $("pause").onclick = () => {
    if (playing) {
      paused = !paused;
      render();
    }
  };
  $("step").onclick = () => {
    if (!playing) start(true);
    paused = true;
    tick();
    render();
  };
  for (const b of all("[data-tab]")) b.onclick = () => showTab(b.dataset.tab);
  window.addEventListener("keydown", (e) => {
    if ($("dialog").open || e.isComposing) return;
    const k = e.key.toLowerCase(),
      mod = e.ctrlKey || e.metaKey;
    if (mod && k === "s") {
      e.preventDefault();
      download();
      return;
    }
    if (e.target.matches("input,select,textarea")) return;
    if (mod && ["z", "y", "o"].includes(k)) {
      e.preventDefault();
      $(k === "o" ? "open" : k === "y" || e.shiftKey ? "redo" : "undo").click();
      return;
    }
    if (mod || e.altKey) return;
    if (k === " ") {
      e.preventDefault();
      if (!e.repeat) $("play").click();
      return;
    }
    if (view.bay) return;
    if (k === "f") $("focus").click();
    if (k === "g") $("grid").click();
    if (k === "h") setTool("pan");
    if (k === "q") setTool("select");
  });
}

let config = { base: "", model: "", key: "", mode: "json" },
  hostConfig;
function message(who, text, style = "") {
  const row = document.createElement("div");
  row.className = style;
  const name = document.createElement("b");
  name.textContent = who;
  row.append(name, text);
  $("thread").append(row);
  if ($("thread").childElementCount > 60) $("thread").firstChild.remove();
  $("thread").scrollTop = $("thread").scrollHeight;
  return row;
}
function modelLabel() {
  $("config").innerHTML =
    icon("sliders") +
    '<span class="cut">' +
    esc(config.model || "模型设置") +
    "</span>";
  render();
}
async function completion(settings, payload, signal) {
  const r = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ base: settings.base, key: settings.key, payload }),
    signal,
  });
  if (!r.ok) throw Error((await r.text()).trim().slice(0, 200));
  return r.json();
}
function settings() {
  if (!hostConfig) {
    dialog(
      "连接模型",
      "<p>当前是离线预览。请从解压目录双击 <b>Matter Studio.exe</b>，在自动打开的工作台里连接模型。</p><p>本机服务代为请求模型，支持兼容 OpenAI Chat Completions 的接口。</p>",
    );
    return;
  }
  dialog(
    "模型设置 · Chat Completions",
    `<label>Base URL<input id="base" autocomplete="off"></label><label>模型名称<input id="model" placeholder="填写服务提供方的模型 ID" autocomplete="off"></label><label>API Key<input id="key" type="password" autocomplete="off"></label><label>输出协议<select id="protocol"><option value="json">JSON 文本</option><option value="tools">工具调用 · edit_scene</option></select></label><p class="muted">发送时会附带选中对象、场景摘要和最近三轮对话。密钥仅本次使用，切换地址需重新输入。</p><small id="connection" role="status"></small><div class="line"><button class="outline" id="test">测试连接</button><button class="solid" id="apply">本次使用</button></div>`,
  );
  for (const id of ["base", "key", "model"]) $(id).value = config[id];
  $("protocol").value = config.mode;
  const keyHint = () => {
    $("key").placeholder =
      hostConfig.hasKey && $("base").value.trim() === hostConfig.base
        ? "留空使用环境变量中的密钥"
        : "无需密钥时留空";
  };
  keyHint();
  $("base").oninput = () => {
    $("key").value = "";
    keyHint();
  };
  const read = () => {
    const data = {
      base: $("base").value.trim(),
      model: $("model").value.trim(),
      key: $("key").value.trim(),
      mode: $("protocol").value,
    };
    if (!data.base || !data.model) throw Error("请填写地址与模型名称");
    return data;
  };
  const note = $("connection"),
    test = $("test"),
    controller = new AbortController();
  $("dialog").onclose = () => {
    controller.abort();
    $("dialogContent").replaceChildren();
    $("dialog").onclose = null;
  };
  test.onclick = async () => {
    try {
      const data = read();
      test.disabled = true;
      note.textContent = "正在检查模型回复…";
      const payload = chatPayload(
        data,
        blankWorld(),
        ["场景", 0],
        [],
        "只测试连接，请返回 summary 为 OK 且 operations 为空的方案。",
      );
      readPlan(await completion(data, payload, controller.signal));
      note.textContent = "连接成功，模型已按协议回复。";
    } catch (e) {
      note.textContent = e.message;
    } finally {
      test.disabled = false;
    }
  };
  $("apply").onclick = () => {
    try {
      const data = read();
      if (config.base !== data.base || config.model !== data.model)
        history = [];
      config = data;
      $("dialog").close();
      modelLabel();
      $("prompt").focus();
    } catch (e) {
      note.textContent = e.message;
    }
  };
}
async function submit() {
  if (busy) {
    busy.abort();
    return;
  }
  if (playing) return;
  if (!config.model) {
    settings();
    return;
  }
  const text = $("prompt").value.trim();
  if (!text) {
    $("prompt").focus();
    return;
  }
  const before = { scene: doc, selection: pick },
    controller = new AbortController();
  busy = controller;
  showTab("chat");
  message("你", text, "user");
  const progress = message("Matter", "正在生成场景操作…");
  render();
  try {
    const response = await completion(
      config,
      chatPayload(config, doc, pick, history, text),
      controller.signal,
    );
    controller.signal.throwIfAborted();
    const { summary, operations } = readPlan(response);
    if (operations.length) {
      const next = applyPlan(before.scene, operations);
      const visualOnly = operations.every(
        (o) =>
          o.op === "ui" ||
          (["put", "remove"].includes(o.op) && o.kind === "材质"),
      );
      if (visualOnly) applyLook(next.scene);
      else
        compile(
          next.scene,
          operations.some((o) => o.op === "steps"),
        );
      pick = visualOnly ? before.selection : next.selection;
      if (operations.some((o) => o.op === "ui")) preview = true;
      historyPush(undo, before);
      redo = [];
      saveDraft();
      if (!visualOnly) view.fit();
      log(`已应用 ${operations.length} 项操作 · ${summary}`);
    }
    history = [
      ...history,
      { role: "user", content: text },
      { role: "assistant", content: summary.slice(0, 2000) },
    ].slice(-6);
    $("prompt").value = "";
    progress.remove();
    message(
      "Matter",
      operations.length
        ? `已应用 ${operations.length} 项修改 · ${summary}`
        : "未修改场景 · " + summary,
    );
  } catch (e) {
    progress.remove();
    const msg = controller.signal.aborted
      ? "已取消，场景未改动。"
      : "未应用：" + e.message;
    message("Matter", msg, "warn");
    log(msg, true);
  } finally {
    busy = null;
    render();
    $("prompt").focus();
  }
}
async function setupAI() {
  if (location.protocol === "http:")
    try {
      const r = await fetch("/api/config");
      if (r.ok) {
        hostConfig = await r.json();
        config.base = hostConfig.base;
        config.model = hostConfig.model;
      }
    } catch {}
  modelLabel();
  $("config").onclick = settings;
  $("send").onclick = submit;
  $("prompt").onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !e.repeat) {
      e.preventDefault();
      submit();
    }
  };
  message(
    "Matter",
    hostConfig
      ? config.model
        ? "选中对象或描述整个场景，发送后可一键撤销。"
        : "先连接模型，再用自然语言创建地形、物体和联动规则。"
      : "离线预览 · 双击 Matter Studio.exe 启动工作台后即可连接模型。",
  );
}
async function boot() {
  for (const el of all("[data-icon]")) {
    el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon));
    if (el.title) el.setAttribute("aria-label", el.title);
  }
  view = new Viewport($("stage"));
  $("gpu").title = $("stage").dataset.gpu;
  engine = await initMatter();
  let restored = false;
  try {
    const raw = localStorage.getItem(cacheKey);
    if (raw) {
      openScene(JSON.parse(raw));
      restored = true;
    }
  } catch (e) {
    log("读取草稿失败：" + e.message, true);
  }
  if (!restored) openScene(island());
  await setupAI();
  controls();
  navigation();
  render();
}
boot().catch((e) => {
  $("viewHint").textContent = "未能启动引擎";
  $("status").textContent = "启动失败";
  $("gpu").textContent = "硬件光栅未启动";
  for (const b of all("button")) b.disabled = true;
  $("notice").textContent = e.message;
  console.error(e);
});
