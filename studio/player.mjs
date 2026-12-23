import { physicalScene, validateLook } from "./look.mjs";
import { footprint } from "./catalog.mjs";
import { initMatter } from "../web/matter.mjs";
import { verifyCoast } from "./coast.mjs";
import { BayRenderer, bindBay } from "./bay.mjs";
import { hardwareContext } from "./raster.mjs";
import { Viewport } from "./viewport.mjs";
import { startCampaign } from "./game.mjs";
import { projectFormat, checkProject } from "./project.mjs";
const hudCSS = `
#hud[data-bonds][data-motion] strong:before{content:'MATTER    /    DYNAMICS'}
#hud[data-motion] #motion{display:grid;grid-template-columns:1fr 1fr;gap:6px 16px;color:#dcebf3;font-size:13px;padding:0 0 12px;font-variant-numeric:tabular-nums}
#hud[data-motion] #motion div{display:flex;justify-content:space-between;gap:6px}
#hud[data-motion] #motion em{color:var(--ink);font:600 14px Consolas,monospace}
#hud[data-motion][data-small] #motion{font-size:12px;padding-bottom:6px;gap:3px 12px}

#hud[data-bonds]{width:min(280px,74%);border-radius:15px;box-sizing:content-box;letter-spacing:.01em}
#hud[data-bonds] strong:before{content:'MATTER    /    STRUCTURE';display:block;color:var(--ink);font:600 10px/1.9 Consolas,monospace;letter-spacing:.16em}
#hud[data-bonds] aside:has(span[hidden]+time[hidden]){display:none}
#hud[data-bonds] #result{font-size:13px;margin:10px 0;padding-top:10px;border-top:1px solid #ffffff1d}
#hud .bond-controls{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin:12px 0 10px;color:inherit;font-size:13px}
#hud .bond-controls label,#hud .bond-controls input,#hud .bond-controls output{grid-column:1 / -1;display:block}
#hud .bond-controls input{accent-color:var(--ink);width:100%;padding:0;margin:0;cursor:pointer;height:16px}
#hud .bond-controls b{float:right;color:var(--ink);font-variant-numeric:tabular-nums}
#hud .bond-controls output{font-size:12px;color:#c6d8e1;min-height:1.5em;white-space:normal}
#hud .bond-controls button{justify-content:center;margin:0;padding:.57em;font-size:13px;white-space:nowrap}
#hud .bond-controls button[aria-pressed=true]{color:#0c2326;background:var(--ink);font-weight:600}
#hud #pulse{width:100%;grid-column:1 / -1;color:var(--ink);background:#7de6d40e;border:1px solid #7de6d444}
#hud #pulse:disabled{opacity:.5}
#hud[data-bonds] #restart,#hud[data-bonds] #toggle{color:inherit;background:none;border:1px solid #ffffff26;padding:5px 12px}
#hud[data-bonds][data-small]{font-size:12px!important;width:210px;padding:9px 12px}
#hud[data-small] strong:before,#hud[data-small]>p:first-of-type{display:none}
#hud[data-small] .bond-controls{margin:4px 0;gap:4px}
#hud[data-small] #result{font-size:12px;margin:6px 0;padding-top:6px}
#hud{position:absolute;z-index:3;width:max-content;max-width:min(360px,80%);padding:1em 1.15em;border:1px solid #ffffff23;border-radius:14px;box-shadow:0 6px 24px #080e1a40;line-height:1.48;overflow-wrap:anywhere;backdrop-filter:blur(12px);user-select:none;font-family:'Segoe UI','Microsoft YaHei',sans-serif}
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
  if (scene.分块动力学) {
    ui.dynamic = true;
    ui.允许采集 = false;
    ui.点击载荷 ??= 240;
    ui.提示 ??= "点击格线施力，或切换到推动后点击板块边角。";
  }
  if (ui.点击载荷) {
    ui.允许采集 = false;
    ui.提示 ??= "点击相邻格的边界施力，切换修复可重连。";
  }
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
  el.toggleAttribute("data-bonds", !!ui.点击载荷);
  el.toggleAttribute("data-motion", !!ui.dynamic);
  if (ui.dynamic)
    child("#result").insertAdjacentHTML(
      "afterend",
      `<div id="motion">${["运动中", "休眠", "碰撞", "落地"].map((label) => `<div>${label}<em>0</em></div>`).join("")}</div>`,
    );
  if (ui.点击载荷) {
    child("#result").insertAdjacentHTML(
      "beforebegin",
      `<div class="bond-controls"><button id="stress" aria-pressed="true">施力</button><button id="mend" aria-pressed="false">修复</button><label for="force">载荷 <b></b></label><input type="range" id="force" min="1"><output id="contact" aria-live="polite">移到拼板上查看接面强度</output><button id="pulse">在中心施力</button></div>`,
    );
    if (ui.dynamic) child("#mend").textContent = "推动";
    const slider = child("#force");
    slider.max = Math.min(1000000, Math.max(480, ui.点击载荷 * 2));
    slider.value = ui.点击载荷;
    slider.oninput = () => {
      ui.点击载荷 = Number(slider.value);
      child("b").textContent = slider.value;
    };
    slider.oninput();
    for (const id of ["stress", "mend"])
      child("#" + id).onclick = () => {
        const alternate = id === "mend";
        ui.repair = alternate && !ui.dynamic;
        ui.push = alternate && ui.dynamic;
        slider.disabled = ui.repair;
        child("label").firstChild.textContent = ui.push ? "推力 " : "载荷 ";
        child("#pulse").textContent = ui.push
          ? "让两块相撞"
          : ui.repair
            ? "修复中心接面"
            : "在中心施力";
        child("#stress").setAttribute("aria-pressed", String(!alternate));
        child("#mend").setAttribute("aria-pressed", String(alternate));
        ui.report?.(
          ui.push
            ? "点击板块边角，沿画面向右上方推动"
            : "移到拼板上查看接面强度",
        );
      };
    ui.report = (text) => (child("#contact").textContent = text);
    child("#pulse").onclick = () => ui.centerPulse?.();
  }
  const score = child("span"),
    bar = child("progress"),
    time = child("time");
  bar.max = ui.目标数量;
  score.hidden = bar.hidden = !ui.显示进度 || !ui.允许采集;
  time.hidden = !ui.显示计时;
  const stats = el.querySelectorAll("#motion em");
  return (count, tick, paused, structure = "") => {
    if (ui.motion) {
      const m = ui.motion,
        sleeping = m.分块.length - m.awake;
      [m.分块.length - sleeping, sleeping, m.碰撞次数, m.落地次数].forEach(
        (n, i) => {
          if (stats[i].textContent !== String(n)) stats[i].textContent = n;
        },
      );
    }
    if (ui.点击载荷) child("#pulse").disabled = paused;
    score.textContent = `${ui.目标材料 || "粒子"}  ${count} / ${ui.目标数量}`;
    bar.value = count;
    time.textContent = (tick / (ui.dynamic ? 60 : 2)).toFixed(1) + " s";
    child("#toggle").textContent = paused ? "继续" : ui.暂停文字;
    child("#result").textContent =
      count >= ui.目标数量 ? ui.完成文案 : structure;
  };
}
// Both the Studio play button and the exported player advance exactly these steps.
const physicsEvents = [{ 指令: { 动作: "物理步" } }];
class GameRun {
  constructor(scene, request, refresh, readFrame) {
    this.readFrame = readFrame;
    this.scene = scene;
    this.ui = gameUI(scene);
    this.request = request;
    this.refresh = refresh;
    this.index = 0;
    this.wait = 0;
    this.count = 0;
    const usesBond = (c) => ["施力", "修复"].includes(c?.动作);
    this.bonds =
      !!this.ui.点击载荷 ||
      scene.步骤.some(usesBond) ||
      scene.规则.some((r) => usesBond(r.执行));
    this.trackStructure =
      this.bonds || scene.步骤.some((c) => c.动作 === "撕裂");
    this.ui.centerPulse = () => {
      if (this.ui.push) return this.collide();
      const all = footprint(scene);
      if (!all.length) return;
      const [x, z] = all
        .reduce(([u, v], [a, b]) => [u + a, v + b], [0, 0])
        .map((v) => v / all.length);
      const at = all.reduce((best, c) =>
        Math.hypot(c[0] - x, c[1] - z) < Math.hypot(best[0] - x, best[1] - z)
          ? c
          : best,
      );
      const list = this.request({ 动作: "连接", 位置: at }) ?? [];
      const center = list.sort((a, b) => a.强度 - b.强度)[0];
      if (center?.已断开 && !this.ui.repair) {
        this.ui.report?.(
          this.ui.dynamic
            ? "中心已断开，请切换到推动或另选格线"
            : "中心已断开，请修复或另选格线",
        );
        return;
      }
      this.press(center);
    };
    this.updateStructure();
  }
  // Keep the mesh in material coordinates. The common player path only
  // fetches poses during free motion, including the final step into sleep.
  syncMotion(view, events, frame) {
    if (!this.ui.dynamic) return false;
    this.view = view;
    const state = (this.ui.motion = frame ?? this.readFrame(false));
    view.setMotion(state);
    this.wake?.();
    return (
      events.length > 0 &&
      events.every((e) => !e.失败 && ["物理步", "推动"].includes(e.指令?.动作))
    );
  }
  // In dynamic scenes the animation clock runs only while there is work.
  // Pause/backlog never advances the simulation by more than four ticks at once.
  clock(step, paused, pending) {
    if (!this.ui.dynamic) {
      const timer = setInterval(() => {
        if (!paused()) step();
      }, 500);
      return () => clearInterval(timer);
    }
    let frame = 0,
      last = 0,
      carry = 0,
      stopped = false;
    const active = () =>
      !stopped &&
      !paused() &&
      (pending() ||
        this.wait ||
        this.index < this.scene.步骤.length ||
        this.ui.motion?.awake);
    const loop = (now) => {
      if (!active()) {
        frame = 0;
        return;
      }
      carry += Math.min(4, Math.max(0, (now - last) * 0.06));
      last = now;
      while (carry >= 1 && active()) {
        carry--;
        step();
      }
      frame = active() ? requestAnimationFrame(loop) : 0;
    };
    this.wake = () => {
      if (!frame && active()) {
        last = performance.now();
        carry = 0;
        frame = requestAnimationFrame(loop);
      }
    };
    this.wake();
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
    };
  }
  pushAt(cell, impulse) {
    return this.request({
      动作: "推动",
      位置: [cell.X, cell.Z],
      冲量: impulse,
    });
  }
  collide() {
    const parts = [...this.ui.motion.分块].sort((a, b) => b.质量 - a.质量);
    const [a, b] = parts;
    if (!b) {
      this.ui.report?.("先在中心施力，分开后再碰撞");
      return;
    }
    const dx = b.重心[0] - a.重心[0],
      dz = b.重心[2] - a.重心[2],
      d = Math.hypot(dx, dz) || 1;
    const events = [a, b].map((part, i) => {
      const dist = ({ X, Z }) =>
        Math.hypot(X + 0.5 - part.原重心[0], Z + 0.5 - part.原重心[2]);
      let cell;
      for (const { f } of this.view.rows)
        if (
          f.Part === part.首编号 &&
          f.Side === "top" &&
          (!cell || dist(f.Cell) < dist(cell))
        )
          cell = f.Cell;
      const speed = (i ? -1 : 1) * 7.2;
      return this.pushAt(cell, [
        ((speed * dx) / d - part.速度[0]) * part.质量,
        (1.6 - part.速度[1]) * part.质量,
        ((speed * dz) / d - part.速度[2]) * part.质量,
      ]);
    });
    this.ui.report?.(`相向推动 · 质量 ${a.质量} 与 ${b.质量}`);
    this.refresh(events);
  }
  updateStructure() {
    if (!this.trackStructure) return;
    const groups = this.request({ 动作: "结构" });
    if (this.bonds) {
      this.structure = groups
        .slice(0, 3)
        .map(
          (v) =>
            `${v.实例} ${v.分块.length} 块 · 受损 ${v.受损接面} · 断开 ${v.断开接面} 处`,
        )
        .join("　");
      return;
    }
    this.structure = groups
      .slice(0, 3)
      .map(
        (v) =>
          `${v.实例} ${v.分块.length} 块 · 脱离 ${v.原始粒子数 - v.连接粒子数} 颗`,
      )
      .join("　");
  }
  script() {
    while (!this.wait && this.index < this.scene.步骤.length) {
      const cmd = this.scene.步骤[this.index++];
      if (cmd.动作 === "推进" && cmd.时长 > 0) {
        this.wait = cmd.时长;
        break;
      }
      const event = this.request(cmd);
      if (event?.指令) {
        if (cmd.动作 !== "推动") this.updateStructure();
        this.refresh([event]);
      }
    }
  }
  tick() {
    const frame = this.ui.dynamic ? this.readFrame(true) : null;
    if (frame) {
      if (frame.moved) this.refresh(physicsEvents, frame);
    } else {
      const events = this.request({ 动作: "推进", 时长: 1 });
      if (events?.length) {
        if (events.some((e) => e.指令?.动作 !== "物理步"))
          this.updateStructure();
        this.refresh(events);
      }
    }
    if (this.wait) this.wait--;
    this.script();
  }
  target(view, p) {
    let f = view.pick(p);
    if (!f) {
      const delta = Math.max(1, view.scale * 0.06);
      for (const [u, v] of [
        [delta, 0],
        [-delta, 0],
        [0, delta],
        [0, -delta],
      ]) {
        f = view.pick([p[0] + u, p[1] + v]);
        if (f) break;
      }
    }
    if (!f || f.Body) return;
    const { X, Z } = f.Cell;
    if (this.last?.face !== f)
      this.last = {
        face: f,
        edges: this.request({ 动作: "连接", 位置: [X, Z] }) ?? [],
      };
    if (f.Cut) {
      const axis = f.Side.endsWith("x") ? "X" : "Z",
        dir = f.Side.startsWith("+") ? 1 : -1;
      return this.last.edges.find(
        ({ A, B }) => A[axis] + B[axis] === 2 * f.Cell[axis] + dir,
      );
    }
    const [x, z] = view.localPoint(p, f);
    const dist = ({ A, B }) =>
      Math.hypot(x - (A.X + B.X + 1) / 2, z - (A.Z + B.Z + 1) / 2);
    return this.last.edges.reduce(
      (best, b) => (!best || dist(b) < dist(best) ? b : best),
      null,
    );
  }
  report(b) {
    this.ui.report?.(
      b
        ? `${b.已断开 ? "已断开" : b.损伤 ? "受损" : "完好"}　损伤 ${b.损伤} / ${b.强度}　${b.A.X === b.B.X ? "横向" : "纵向"}`
        : "请选同一实例内相邻的两格",
    );
  }
  hover(view, p) {
    if (!this.ui.点击载荷) return;
    if (this.ui.push) {
      const f = view.pick(p);
      if (!f) return view.clearAim();
      if (view.aim?.length === 1 && view.aim[0] === f.Cell) return;
      const part = view.poses.get(f.Part);
      this.ui.report?.(
        `分块 #${f.Part}　质量 ${part.质量}　${part.休眠 ? "休眠" : "运动中"}`,
      );
      view.aim = [f.Cell];
      view.draw();
      return;
    }
    const b = this.target(view, p);
    if (!b) {
      view.clearAim();
      return;
    }
    if (view.aim?.[0] === b.A && view.aim[1] === b.B) return;
    view.aim = [b.A, b.B];
    this.report(b);
    view.draw();
  }
  press(b, revision) {
    if (!b || (!this.ui.repair && b.已断开) || (this.ui.repair && !b.损伤)) {
      this.report(b);
      return;
    }
    const cmd = {
      动作: this.ui.repair ? "修复" : "施力",
      位置: [b.A.X, b.A.Z],
      邻格: [b.B.X, b.B.Z],
      版本: revision,
    };
    if (!this.ui.repair) cmd.载荷 = this.ui.点击载荷;
    let event;
    try {
      event = this.request(cmd);
    } catch (err) {
      this.ui.report?.(err.message);
      return;
    }
    this.report(event.连接);
    this.updateStructure();
    this.refresh([event]);
  }
  collect(view, p, cells, revision) {
    if (this.ui.点击载荷) {
      if (this.ui.push) {
        const f = view.pick(p);
        if (!f) return;
        const j = this.ui.点击载荷 * 5;
        const event = this.pushAt(f.Cell, [
          j * (view.ca - 0.4 * view.sa),
          j * 0.33,
          j * (-view.sa - 0.4 * view.ca),
        ]);
        this.ui.report?.(`推动 #${f.Part}　原格 ${f.Cell.X}, ${f.Cell.Z}`);
        view.aim = null;
        this.refresh([event]);
        return;
      }
      this.press(this.target(view, p), revision);
      return;
    }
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
    this.updateStructure();
    this.refresh([event]);
  }
}
async function launchGame(scene) {
  if (scene.格式 === projectFormat) {
    checkProject(scene);
    document.title = scene.名称;
    const view = new Viewport(document.getElementById("stage")),
      engine = await initMatter();
    startCampaign(engine, view, scene, scene.入口, {
      onError: (e) =>
        (document.getElementById("notice").textContent = e.message),
    });
    return;
  }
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
  let session,
    runner,
    cells,
    tick,
    revision,
    paused,
    update,
    drag,
    pending,
    stopClock;
  function request(cmd) {
    const r = session.request(cmd);
    pending = r.待执行;
    tick = r.时刻;
    revision = r.版本;
    if (r.错误) throw Error(r.错误);
    return r.结果;
  }
  function readFrame(step) {
    const frame = session.motionFrame(step);
    if (frame) {
      tick = frame.时刻;
      revision = frame.版本;
      pending = frame.待执行;
    }
    return frame;
  }
  function refresh(events = [], frame) {
    if (events.length && runner.syncMotion(view, events, frame)) {
      view.draw();
      show();
      return;
    }
    const map = new Map(cells.map((c) => [c.join(), c]));
    for (const e of events) {
      if (e.失败) notice.textContent = e.失败;
      for (const c of e.更新格 ?? []) map.set(`${c.X},${c.Z}`, [c.X, c.Z]);
    }
    cells = [...map.values()];
    if (!view.patchBonds(events, request))
      view.mesh(
        cells.length
          ? request({
              动作: scene.分块动力学 ? "局部网格" : "网格",
              范围: cells,
            })
          : {},
        scene,
      );
    if (scene.分块动力学) {
      if (events.length) view.setMotion(runner.ui.motion);
      else runner.syncMotion(view, events);
    }
    view.draw();
    if (runner?.ui.点击载荷 && update) show();
  }
  function show() {
    update(runner.count, tick, paused, runner.structure);
  }
  function pause() {
    paused = !paused;
    runner.wake?.();
    show();
  }
  function restart() {
    notice.textContent = "";
    stopClock?.();
    session?.close();
    session = engine.create(physicalScene(scene));
    cells = footprint(scene);
    tick = 0;
    paused = false;
    runner = new GameRun(scene, request, refresh, readFrame);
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
    stopClock = runner.clock(
      () => safe(() => runner.tick()),
      () => paused,
      () => pending,
    );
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
  canvas.onpointerdown = (e) => {
    if (drag) return;
    view.clearAim();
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
    if (!drag && !paused) runner.hover(view, [e.clientX, e.clientY]);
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
  canvas.onpointerleave = () => view.clearAim();
  canvas.onpointercancel = () => (drag = null);
  canvas.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    const click = !drag.moved && !drag.panMode && e.button === 0;
    drag = null;
    if (!paused && click)
      safe(() => runner.collect(view, [e.clientX, e.clientY], cells, revision));
  };
  canvas.onwheel = (e) => {
    view.clearAim();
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
