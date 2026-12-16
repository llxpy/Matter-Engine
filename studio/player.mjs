import { physicalScene, validateLook } from "./look.mjs";
import { footprint } from "./catalog.mjs";
import { initMatter } from "../web/matter.mjs";
import { verifyCoast } from "./coast.mjs";
import { BayRenderer, bindBay } from "./bay.mjs";
import { hardwareContext } from "./raster.mjs";
import { Viewport } from "./viewport.mjs";
const hudCSS = `#hud{position:absolute;z-index:3;width:max-content;max-width:min(360px,80%);padding:1em 1.15em;border:1px solid #ffffff23;border-radius:14px;box-shadow:0 6px 24px #080e1a40;line-height:1.48;overflow-wrap:anywhere;backdrop-filter:blur(12px);user-select:none;font-family:'Segoe UI','Microsoft YaHei',sans-serif}
#hud[hidden],#hud [hidden]{display:none}#hud strong{display:block;font-size:1.24em;letter-spacing:.02em}#hud p{margin:.4em 0;font-size:.9em;max-width:23em}#hud aside{display:flex;justify-content:space-between;flex-direction:row;gap:14px;background:none;margin-top:.7em;font-variant-numeric:tabular-nums}#hud progress{display:block;width:100%;height:6px;margin:.5em 0 .85em;accent-color:var(--ink);border:none;background:#ffffff29;border-radius:6px;overflow:hidden}#hud progress::-webkit-progress-bar{background:transparent}#hud progress::-webkit-progress-value{background:var(--ink)}#hud button{display:inline-flex;font:inherit;font-size:.86em;min-height:0;padding:.4em .9em;border-radius:7px;border:0;background:#ffffff18;color:inherit;cursor:pointer;margin:0 .5em 0 0}#hud #restart{background:var(--ink);color:#101821}#hud button:hover{filter:brightness(1.16)}#hud #result{color:var(--ink);font-weight:600}`;
function gameUI(scene) {
  const target = scene.界面?.目标材料;
  const quantity = (cells) =>
    (cells ?? []).reduce(
      (total, c) =>
        total +
        (c.各层 ?? []).reduce(
          (sum, l) => sum + (!target || l.材料 === target ? l.数量 : 0),
          0,
        ),
      0,
    );
  const models = new Map(scene.模型.map((m) => [m.名称, quantity(m.地格)]));
  const available = scene.实例.reduce(
    (sum, o) => sum + (models.get(o.模型) ?? 0),
    quantity(scene.地格),
  );
  const collect = available > 0;
  const ui = {
    标题: scene.名称,
    位置: "左上",
    主题色: "#7ce9c1",
    面板色: "#121e2b",
    文字色: "#f0f5ff",
    透明度: 0.9,
    字号: 14,
    显示计时: true,
    显示进度: true,
    目标材料: "",
    目标数量: Math.min(12, available || 12),
    暂停文字: "暂停",
    重开文字: "重新开始",
    完成文案: "收集完成！",
    允许采集: collect,
    ...scene.界面,
  };
  ui.提示 ??= ui.允许采集
    ? `点击外露的${ui.目标材料 || "材料"}收集粒子，拖动旋转视角。`
    : "拖动旋转，滚轮缩放。";
  return ui;
}
function mountHUD(el, ui, onPause, onRestart) {
  if (!document.getElementById("hud-css")) {
    const style = document.createElement("style");
    style.id = "hud-css";
    style.textContent = hudCSS;
    document.head.append(style);
  }
  el.hidden = false;
  el.innerHTML =
    '<strong></strong><p></p><aside><span></span><time></time></aside><progress></progress><p id="result"></p><button id="toggle"></button><button id="restart"></button>';
  const child = (q) => el.querySelector(q);
  el.style.cssText = "";
  el.style[ui.位置.endsWith("上") ? "top" : "bottom"] = "16px";
  el.style[ui.位置.startsWith("左") ? "left" : "right"] = "16px";
  el.style.setProperty("--ink", ui.主题色);
  el.style.color = ui.文字色;
  el.style.fontSize = ui.字号 + "px";
  el.style.background =
    ui.面板色 +
    Math.round(ui.透明度 * 255)
      .toString(16)
      .padStart(2, "0");
  child("strong").textContent = ui.标题;
  child("p").textContent = ui.提示;
  child("#restart").textContent = ui.重开文字;
  child("#toggle").onclick = onPause;
  child("#restart").onclick = onRestart;
  const score = child("span"),
    bar = child("progress"),
    time = child("time");
  bar.max = ui.目标数量;
  score.hidden = bar.hidden = !ui.显示进度 || !ui.允许采集;
  time.hidden = !ui.显示计时;
  return (count, tick, paused) => {
    score.textContent = `${ui.目标材料 || "粒子"}  ${count} / ${ui.目标数量}`;
    bar.value = count;
    time.textContent = (tick / 2).toFixed(1) + " s";
    child("#toggle").textContent = paused ? "继续" : ui.暂停文字;
    child("#result").textContent = count >= ui.目标数量 ? ui.完成文案 : "";
  };
}
// Both the Studio play button and the exported player advance exactly these steps.
class GameRun {
  constructor(scene, request, refresh) {
    this.scene = scene;
    this.ui = gameUI(scene);
    this.request = request;
    this.refresh = refresh;
    this.index = 0;
    this.wait = 0;
    this.count = 0;
  }
  script() {
    while (!this.wait && this.index < this.scene.步骤.length) {
      const cmd = this.scene.步骤[this.index++];
      if (cmd.动作 === "推进" && cmd.时长 > 0) {
        this.wait = cmd.时长;
        break;
      }
      const event = this.request(cmd);
      if (event?.指令) this.refresh([event]);
    }
  }
  tick() {
    const events = this.request({ 动作: "推进", 时长: 1 });
    if (this.wait) this.wait--;
    if (events?.length) this.refresh(events);
    this.script();
  }
  collect(view, p, cells, revision) {
    if (!this.ui.允许采集 || this.count >= this.ui.目标数量) return;
    const face = view.pick(p);
    if (!face || face.Body) return;
    const event = this.request({
      动作: "射线挖掘",
      范围: cells,
      版本: revision,
      ...view.ray(p),
      数量: 1,
      容器: "玩家背包",
    });
    if (!this.ui.目标材料 || this.ui.目标材料 === event.指令.材料) this.count++;
    this.refresh([event]);
  }
}
async function launchGame(scene) {
  validateLook(scene);
  if (scene.街区) {
    verifyCoast(scene);
    const canvas = document.getElementById("stage");
    canvas.tabIndex = 0;
    const bay = new BayRenderer(hardwareContext(canvas), scene);
    bay.draw();
    bindBay(bay);
    document.title = scene.名称;
    const hud = document.getElementById("hud");
    const ui = gameUI(scene);
    mountHUD(
      hud,
      ui,
      () => {
        bay.high = !bay.high;
        bay.renderShadow();
        bay.draw();
      },
      () => {
        bay.camera(bay.cfg.初始机位);
        bay.draw();
      },
    )(0, 0, false);
    hud.querySelector("#toggle").textContent = "切换画质 · G";
    hud.querySelector("#restart").textContent = "初始机位";
    hud.hidden = true;
    return;
  }
  const canvas = document.getElementById("stage"),
    view = new Viewport(canvas);
  view.grid = false;
  const engine = await initMatter(),
    notice = document.getElementById("notice");
  document.title = scene.界面?.标题 || scene.名称;
  let session, runner, cells, tick, revision, paused, update, drag;
  function request(cmd) {
    const r = session.request(cmd);
    tick = r.时刻;
    revision = r.版本;
    if (r.错误) throw Error(r.错误);
    return r.结果;
  }
  function refresh(events = []) {
    const map = new Map(cells.map((c) => [c.join(), c]));
    for (const e of events) {
      if (e.失败) notice.textContent = e.失败;
      for (const c of e.更新格 ?? []) map.set(`${c.X},${c.Z}`, [c.X, c.Z]);
    }
    cells = [...map.values()];
    view.mesh(
      cells.length ? request({ 动作: "网格", 范围: cells }) : {},
      scene,
    );
    view.draw();
  }
  function show() {
    update(runner.count, tick, paused);
  }
  function pause() {
    paused = !paused;
    show();
  }
  function restart() {
    notice.textContent = "";
    session?.close();
    session = engine.create(physicalScene(scene));
    cells = footprint(scene);
    tick = 0;
    paused = false;
    runner = new GameRun(scene, request, refresh);
    update = mountHUD(
      document.getElementById("hud"),
      runner.ui,
      pause,
      restart,
    );
    refresh();
    view.fit(null, true);
    view.draw();
    runner.script();
    show();
  }
  function safe(fn) {
    try {
      fn();
      show();
    } catch (e) {
      paused = true;
      notice.textContent = e.message;
      show();
    }
  }
  restart();
  setInterval(() => {
    if (!paused) safe(() => runner.tick());
  }, 500);
  canvas.onpointerdown = (e) => {
    if (drag) return;
    canvas.setPointerCapture(e.pointerId);
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      a: view.a,
      pitch: view.pitch,
      pan: view.pan.slice(),
      panMode: e.shiftKey || e.button === 1,
    };
  };
  canvas.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    if (drag.panMode) view.pan = [drag.pan[0] + dx, drag.pan[1] + dy];
    else {
      view.a = drag.a - dx * 0.009;
      view.pitch = Math.max(0.18, Math.min(1.45, drag.pitch + dy * 0.007));
    }
    view.draw();
  };
  canvas.onpointercancel = () => (drag = null);
  canvas.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    const click = !drag.moved && !drag.panMode && e.button === 0;
    drag = null;
    if (!paused && click)
      safe(() => runner.collect(view, [e.clientX, e.clientY], cells, revision));
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    view.zoom = Math.min(
      6,
      Math.max(0.22, view.zoom * Math.exp(-e.deltaY * 0.0013)),
    );
    view.draw();
  };
  window.onresize = () => {
    view.fit();
    view.draw();
  };
  window.onkeydown = (e) => {
    if (e.target.tagName === "BUTTON" || e.repeat) return;
    if (e.key === " ") pause();
    if (e.key === "Home") {
      view.fit(null, true);
      view.draw();
    }
  };
}
export { GameRun, mountHUD, gameUI, launchGame };
