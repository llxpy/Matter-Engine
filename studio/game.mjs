// Fixed-step character controller. It reads support from the Matter mesh;
// game objects and trigger state live only in the current play session.
import { actorSize, checkLevel, isSolid, canTrigger } from "./project.mjs";
import { levelSurface, levelMesh } from "./actors.mjs";
import { physicalScene } from "./look.mjs";
import { footprint } from "./catalog.mjs";
import { gameUI, mountHUD } from "./player.mjs";
class LevelRun {
  constructor(scene, surface) {
    checkLevel(scene, true);
    this.scene = scene;
    this.surface = surface;
    this.objects = scene.对象.map((a, i) => {
      const [x, y, z] = a.位置,
        [w, h, d] = actorSize(a),
        base = surface.height(x, z) + y;
      return {
        a,
        x,
        z,
        w,
        h,
        d,
        base,
        solid: isSolid(a),
        sensor: canTrigger(a),
        reach: a.感应距离 ?? 0,
        id: i + 1,
        pose: {
          首编号: i + 1,
          原重心: [x + 0.5, base, z + 0.5],
          重心: [x + 0.5, base, z + 0.5],
          cos: 1,
          sin: 0,
        },
      };
    });
    this.hero = this.objects.find((q) => q.a.行为 === "玩家");
    this.byId = new Map(this.objects.map((q) => [q.id, q.pose]));
    this.分块 = [...this.byId.values()];
    this.changes = [];
    this.sequence = 0;
    this.score = 0;
    this.health = 3;
    this.frames = 0;
    this.cooldown = 0;
    this.message = "";
    this.exit = null;
    this.channels = new Set();
    this.pending = [...(scene.事件 ?? [])];
    this.contacts = new Set();
    this.byName = new Map(this.objects.map((q) => [q.a.名称, q]));

    if (!this.canStand(this.hero.x, this.hero.z))
      throw Error(`「${scene.名称}」玩家出生点超出地面或与障碍重叠`);
  }
  overlap(q, x, z, y, reach = 0) {
    const p = this.hero;
    return (
      Math.abs(q.x - x) < (q.w + p.w) / 2 + reach - 1e-6 &&
      Math.abs(q.z - z) < (q.d + p.d) / 2 + reach - 1e-6 &&
      y < q.base + q.h &&
      y + p.h > q.base
    );
  }
  canStand(x, z) {
    const p = this.hero,
      y = this.surface.height(x, z) + p.a.位置[1];
    if (Math.abs(y - p.base) > 1) return false;
    for (
      let u = Math.floor(x - p.w / 2 + 0.50001);
      u <= Math.floor(x + p.w / 2 + 0.49999);
      u++
    )
      for (
        let v = Math.floor(z - p.d / 2 + 0.50001);
        v <= Math.floor(z + p.d / 2 + 0.49999);
        v++
      ) {
        const key = `${u},${v}`;
        if (
          !this.surface.floors.has(key) ||
          this.surface.walls.has(key) ||
          Math.abs(this.surface.floors.get(key) - this.surface.height(x, z)) > 1
        )
          return false;
      }
    return !this.objects.some(
      (q) => !q.hidden && q.solid && this.overlap(q, x, z, y),
    );
  }
  hide(q) {
    q.hidden = q.pose.hidden = true;
    q.pose.sin = q.pose.cos = 0;
    this.changes.push(q.pose);
  }
  // Events are consumed in author order, once per scene visit. A score change
  // can satisfy a later row this tick, but never recursively fires an earlier one.
  events(tell) {
    for (let i = 0; i < this.pending.length && this.health && !this.exit; ) {
      const { 当, 条件, 执行, 参数 } = this.pending[i];
      const ready =
        当 === "接触"
          ? this.contacts.has(条件)
          : 当 === "经过秒数"
            ? this.frames >= 条件 * 60
            : this.score >= 条件;
      if (!ready) {
        i++;
        continue;
      }
      this.pending.splice(i, 1);
      switch (执行) {
        case "移除对象": {
          const target = this.byName.get(参数);
          if (!target.hidden) this.hide(target);
          break;
        }
        case "提示":
          tell(参数);
          break;
        case "加分":
          this.score += 参数;
          break;
        case "恢复":
          this.health = Math.min(3, this.health + 参数);
          break;
        case "伤害":
          this.health = Math.max(0, this.health - 参数);
          break;
        case "失败":
          this.health = 0;
          break;
        case "胜利":
          this.exit = { 目标: "" };
          break;
      }
    }
  }
  step(dx = 0, dz = 0) {
    if (this.exit || !this.health) return;
    this.frames++;
    this.sequence++;
    this.changes.length = 0;
    const p = this.hero,
      k = p.a.数值 / 60 / Math.max(1, Math.hypot(dx, dz));
    if (dx || dz) {
      const steps = Math.ceil((k * Math.hypot(dx, dz)) / 0.08);
      for (let i = 0; i < steps; i++) {
        if (dx && this.canStand(p.x + (dx * k) / steps, p.z))
          p.x += (dx * k) / steps;
        if (dz && this.canStand(p.x, p.z + (dz * k) / steps))
          p.z += (dz * k) / steps;
        p.base = this.surface.height(p.x, p.z) + p.a.位置[1];
      }
      const a = p.pose.重心;
      a[0] = p.x + 0.5;
      a[1] = p.base;
      a[2] = p.z + 0.5;
      this.changes.push(p.pose);
    }
    if (this.cooldown > 0) this.cooldown--;
    if (this.frames >= this.until) this.message = "";
    const tell = (t) => {
      this.message = t;
      this.until = this.frames + 105;
    };
    let portal;
    this.contacts.clear();
    for (const q of this.objects) {
      if (q.hidden || !q.sensor || !this.overlap(q, p.x, p.z, p.base, q.reach))
        continue;
      if (this.pending.length) this.contacts.add(q.a.名称);
      const a = q.a,
        n = a.数值;
      switch (a.行为) {
        case "收集":
          this.score += n;
          this.hide(q);
          tell(a.提示 || `获得 ${n} 分`);
          break;
        case "补给":
          if (this.health < 3) {
            this.health = Math.min(3, this.health + n);
            this.hide(q);
            tell(a.提示 || "生命恢复");
          }
          break;
        case "危险":
          if (!this.cooldown) {
            this.health = Math.max(0, this.health - n);
            this.cooldown = 60;
            tell(a.提示 || `受到 ${n} 点伤害`);
          }
          break;
        case "开关":
          if (!this.channels.has(a.通道)) {
            this.channels.add(a.通道);
            for (const door of this.objects)
              if (door.a.行为 === "门" && door.a.通道 === a.通道)
                this.hide(door);
            tell(a.提示 || `通道 ${a.通道} 已开启`);
          }
          break;
        case "出口":
          portal = q;
          break;
      }
    }
    if (this.pending.length) this.events(tell);
    if (portal && !portal.hidden && this.health && !this.exit) {
      if (this.score >= portal.a.数值) this.exit = portal.a;
      else tell(portal.a.提示 || `还需要 ${portal.a.数值 - this.score} 分`);
    }
  }
}
function loadLevel(engine, s, play = false) {
  checkLevel(s, play);
  const session = engine.create(physicalScene(s));
  try {
    const cells = footprint(s),
      r = cells.length
        ? session.request({ 动作: "网格", 范围: cells })
        : { 结果: {} };
    if (r.错误) throw Error(r.错误);
    const surface = levelSurface(r.结果);
    return {
      mesh: levelMesh(s, r.结果, surface),
      run: play ? new LevelRun(s, surface) : null,
    };
  } finally {
    session.close();
  }
}
function checkBuild(engine, project, start) {
  const queue = [start],
    seen = new Set();
  while (queue.length) {
    const name = queue.shift();
    if (seen.has(name)) continue;
    seen.add(name);
    const s = project.场景.find((l) => l.名称 === name);
    if (!s) throw Error(`找不到关卡：${name}`);
    loadLevel(engine, s, true);
    const score = s.对象.reduce(
      (n, a) => n + (a.行为 === "收集" ? a.数值 : 0),
      (s.事件 ?? []).reduce((n, r) => (r.执行 === "加分" ? n + r.参数 : n), 0),
    );
    for (const a of s.对象)
      if (a.行为 === "出口") {
        if (a.数值 > score)
          throw Error(
            `「${name}」的 ${a.名称} 需要 ${a.数值} 分，场景中只有 ${score} 分`,
          );
        if (a.目标) queue.push(a.目标);
      }
  }
  return seen;
}
function campaignUI(s) {
  return {
    ...gameUI(s),
    允许采集: false,
    点击载荷: 0,
    提示: s.界面?.提示 ?? "WASD 或方向键移动",
  };
}
function mountCampaignHUD(el, ui, scene, onPause, onRestart) {
  const update = mountHUD(el, ui, onPause, onRestart),
    info = document.createElement("div");
  info.id = "lives";
  info.style.cssText = "color:var(--ink);font-weight:600;margin-top:.5em";
  el.querySelector("aside").before(info);
  const goal = Math.max(
    0,
    ...scene.对象.filter((a) => a.行为 === "出口").map((a) => a.数值),
  );
  return (
    { frames = 0, health = 3, score = 0 } = {},
    paused = false,
    text = "",
  ) => {
    update(0, frames / 30, paused, text);
    info.textContent =
      "生命 " +
      health +
      " / 3" +
      (ui.显示进度 ? "　得分 " + score + (goal ? " / " + goal : "") : "");
  };
}
function startCampaign(
  engine,
  view,
  project,
  start,
  { status = () => {}, onError = () => {} } = {},
) {
  const hud = document.getElementById("hud"),
    keys = new Set(),
    abort = new AbortController();
  let run,
    ui,
    update,
    paused = false,
    frame,
    last,
    acc = 0,
    name,
    stamp = "";
  const show = () => {
    const text = !run.health
      ? "挑战失败 · 请重新开始"
      : run.exit
        ? ui.完成文案
        : run.message;
    const value = `${run.health} ${run.score} ${text} ${paused} ${Math.floor(run.frames / 6)}`;
    if (stamp === value) return;
    stamp = value;
    update(run, paused, text);
    hud.querySelector("#toggle").disabled = !!run.exit || !run.health;
    status({ name, paused, run });
  };
  function load(target) {
    const s = project.场景.find((l) => l.名称 === target);
    if (!s) throw Error(`目标场景不存在：${target}`);
    const level = loadLevel(engine, s, true);
    run = level.run;
    name = target;
    stamp = "";
    keys.clear();
    view.mesh(level.mesh, s);
    view.grid = false;
    view.wire = false;
    view.setMotion(run);
    view.a = 0;
    view.pitch = 0.91;
    view.fit();
    view.draw();
    ui = campaignUI(s);
    update = mountCampaignHUD(
      hud,
      ui,
      s,
      () => pause(!paused),
      () => {
        load(target);
        pause(false);
        view.canvas.focus();
      },
    );
    show();
  }
  function pause(value) {
    paused = value;
    keys.clear();
    last = null;
    acc = 0;
    show();
  }
  function step() {
    const key = (a, b) => Number(keys.has(a) || keys.has(b));
    run.step(
      key("d", "arrowright") - key("a", "arrowleft"),
      key("s", "arrowdown") - key("w", "arrowup"),
    );
    if (run.exit?.目标) {
      load(run.exit.目标);
      return;
    }
    if (run.changes.length) {
      view.setMotion(run);
      view.draw();
    }
    show();
  }
  function loop(now) {
    try {
      if (!paused && run.health && !run.exit) {
        acc += Math.min(250, now - (last ?? now));
        while (acc >= 1000 / 60 && !run.exit && run.health) {
          acc -= 1000 / 60;
          step();
        }
      }
      last = now;
    } catch (e) {
      pause(true);
      onError(e);
    }
    frame = requestAnimationFrame(loop);
  }
  load(start);
  view.canvas.tabIndex = 0;
  view.canvas.focus();
  const listen = (type, handler) =>
    window.addEventListener(type, handler, { signal: abort.signal });
  listen("keydown", (e) => {
    if (
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.target.matches("input,select,textarea") ||
      document.querySelector("dialog[open]")
    )
      return;
    const k = e.key.toLowerCase();
    if (
      [
        "w",
        "a",
        "s",
        "d",
        "arrowup",
        "arrowdown",
        "arrowleft",
        "arrowright",
      ].includes(k)
    ) {
      e.preventDefault();
      keys.add(k);
    }
    if (k === "escape" && !e.repeat) pause(!paused);
  });
  listen("keyup", (e) => keys.delete(e.key.toLowerCase()));
  listen("blur", () => {
    keys.clear();
    last = null;
  });
  listen("resize", () => {
    view.fit();
    view.draw();
  });
  frame = requestAnimationFrame(loop);
  return {
    pause,
    step,
    stop() {
      abort.abort();
      cancelAnimationFrame(frame);
      hud.hidden = true;
      hud.replaceChildren();
    },
  };
}
export {
  LevelRun,
  loadLevel,
  checkBuild,
  campaignUI,
  mountCampaignHUD,
  startCampaign,
};
