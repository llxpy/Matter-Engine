import {
  kit,
  roles,
  colliderModes,
  triggers,
  effects,
  canTrigger,
  makeActor,
  newLevel,
  activeLevel,
  changeLevelName,
} from "./project.mjs";
import { actorBoxes } from "./actors.mjs";
import { unique } from "./catalog.mjs";
import { patterns } from "./look.mjs";
import { icon } from "./icons.mjs";
// Inline vector thumbnails use the actual model boxes; no image files or GPU contexts.
function thumbnail(a) {
  const points = ([x, y, z]) => [
    40 + 26 * (x - z * 0.74),
    58 + 11 * (z + x * 0.74) - 39 * y,
  ];
  const poly = (p, col, alpha) => {
    const xy = p.map((v) => points(v).join(",")).join(" ");
    return `<polygon points="${xy}" fill="${col}"/><polygon points="${xy}" fill="${alpha}"/>`;
  };
  const rows = actorBoxes(a).sort(
    (a, b) => a.y - b.y + 0.22 * (a.x + a.z - b.x - b.z),
  );
  return `<svg viewBox="0 0 80 80" aria-hidden="true"><ellipse cx="40" cy="61" rx="22" ry="7" fill="#111722" opacity=".55"/>${rows
    .map(({ x, y, z, w, h, d, color }) => {
      const l = x - w / 2,
        r = x + w / 2,
        f = z + d / 2,
        b = z - d / 2,
        t = y + h;
      return (
        poly(
          [
            [l, y, f],
            [r, y, f],
            [r, t, f],
            [l, t, f],
          ],
          color,
          "#0c162022",
        ) +
        poly(
          [
            [r, y, b],
            [r, y, f],
            [r, t, f],
            [r, t, b],
          ],
          color,
          "#0c162060",
        ) +
        poly(
          [
            [l, t, f],
            [r, t, f],
            [r, t, b],
            [l, t, b],
          ],
          color,
          "#ffffff36",
        )
      );
    })
    .join("")}</svg>`;
}
function authorPanels({
  $,
  esc,
  read,
  edit,
  choose,
  notice,
  fail,
  showTab,
  place,
}) {
  const field = (name, input) =>
    `<label class="prop"><span>${name}</span>${input}</label>`;
  const input = (k, v, t = "text", extra = "") =>
    `<input aria-label="${k}" data-prop="${k}" type="${t}" value="${esc(v)}" ${extra}>`;
  const select = (k, v, options) =>
    `<select aria-label="${k}" data-prop="${k}">${options.map(([val, label]) => `<option value="${esc(val)}" ${v === val ? "selected" : ""}>${esc(label)}</option>`).join("")}</select>`;
  const list = (k, v, options) =>
    select(
      k,
      v,
      options.map((n) => [n, n]),
    );
  const block = (symbol, name, rows) =>
    `<div class="block properties"><h3>${icon(symbol)}${name}</h3>${rows}</div>`;
  const vec = (name, vs) =>
    field(
      name,
      `<div class="vec">${vs.map((v, i) => `<label><b>${"XYZ"[i]}</b>${input(name + i, v, "number", 'step="0.1"')}</label>`).join("")}</div>`,
    );
  let category = "全部",
    filter = "",
    key = "";
  function inspector() {
    const { doc: s, book: p, pick, playing, busy, preview } = read(),
      a = pick[0] === "对象" ? s.对象[pick[1]] : null;
    if (!p) return false;
    const ui = s.界面 ?? {},
      target = $("inspect");
    let html = "";
    if (a && !preview) {
      const param = {
        玩家: "移动速度",
        危险: "伤害",
        补给: "恢复量",
        收集: "分值",
        出口: "所需分数",
      }[a.行为];
      html =
        `<div class="object-title line"><section class="mini">${thumbnail(a)}</section><div>${input("名称", a.名称)}<small>游戏对象 · ${esc(a.行为)}</small></div></div>` +
        block(
          "move",
          "变换",
          vec("位置", a.位置) +
            vec("尺寸", a.尺寸) +
            field(
              "旋转 Y",
              select(
                "旋转",
                a.旋转,
                [0, 1, 2, 3].map((j) => [j, `${j * 90}°`]),
              ),
            ) +
            "<p>Y 为相对地面高度，移动时自动贴地。</p>",
        ) +
        block(
          "cube",
          "外观",
          field(
            "造型",
            list(
              "造型",
              a.造型,
              kit.map((v) => v[0]),
            ),
          ) +
            field("纹理", list("纹理", a.纹理, patterns)) +
            field(
              "底色",
              `<div class="tint">${input("颜色", a.颜色, "color")}${input("色值", a.颜色)}</div>`,
            ),
        ) +
        block(
          "bolt",
          "碰撞与感应",
          a.行为 === "玩家"
            ? "<p>玩家使用角色碰撞体与地面支撑。</p>"
            : field(
                "碰撞模式",
                list("碰撞", a.碰撞 ?? "按行为", colliderModes),
              ) +
                field(
                  "感应距离",
                  input(
                    "感应距离",
                    a.感应距离 ?? 0,
                    "number",
                    'min="0" max="8" step="0.1"',
                  ),
                ) +
                "<p>实体阻挡移动。感应距离向四周延伸，不扩大碰撞体。设为 0 时实体不触发接触。</p>",
        ) +
        block(
          "bolt",
          "行为组件",
          field("接触行为", list("行为", a.行为, roles)) +
            (param
              ? field(
                  param,
                  input("数值", a.数值, "number", 'min="0" step="1"'),
                )
              : "") +
            (["门", "开关"].includes(a.行为)
              ? field("通道", input("通道", a.通道)) +
                "<p>踩下开关时，同通道的门都会打开。</p>"
              : "") +
            (a.行为 === "出口"
              ? field(
                  "到达后",
                  select("目标", a.目标, [
                    ["", "完成游戏"],
                    ...p.场景.map((s) => [s.名称, "前往 " + s.名称]),
                  ]),
                )
              : "") +
            (["出口", "开关", "收集", "危险", "补给"].includes(a.行为)
              ? field("提示语", input("提示", a.提示))
              : "") +
            (a.行为 === "玩家"
              ? "<p>WASD / 方向键移动，初始生命 3 点。</p>"
              : ""),
        ) +
        `<div class="block opbar"><button class="outline" data-action="prefab">${icon("box")}存为预制体</button><button title="复制 Ctrl+D" data-action="copy">${icon("copy")}</button><button title="删除 Delete" data-action="delete">${icon("trash")}</button></div>`;
    } else if (pick[0] === "地格" && !preview) {
      const c = s.地格[pick[1]];
      html = block(
        "grid",
        "地格 · " + c.位置.join(", "),
        field("表面材料", input("表面材料", c.各层.at(-1)?.材料 ?? "")) +
          field(
            "粒子数量",
            input("粒子数量", c.各层.at(-1)?.数量 ?? 1, "number", 'min="1"'),
          ) +
          '<button class="outline wide" data-action="delete">移除地格</button>',
      );
    } else if (pick[0] === "场景" || preview) {
      html =
        block(
          "folder",
          "项目",
          field("游戏名", input("项目名", p.名称)) +
            field(
              "启动关卡",
              list(
                "入口",
                p.入口,
                p.场景.map((s) => s.名称),
              ),
            ) +
            field("当前场景", input("关卡名", s.名称)),
        ) +
        block(
          "layers",
          "游戏界面",
          field("标题", input("标题", ui.标题 ?? s.名称)) +
            field("任务说明", input("任务说明", ui.提示 ?? "")) +
            field("通关文案", input("完成文案", ui.完成文案 ?? "任务完成")) +
            field(
              "位置",
              list("面板位置", ui.位置 ?? "左上", [
                "左上",
                "右上",
                "左下",
                "右下",
              ]),
            ) +
            field("主题色", input("主题色", ui.主题色 ?? "#83e4f3", "color")) +
            field(
              "显示计时",
              input(
                "显示计时",
                "",
                "checkbox",
                ui.显示计时 === false ? "" : "checked",
              ),
            ) +
            field(
              "显示分数",
              input(
                "显示进度",
                "",
                "checkbox",
                ui.显示进度 === false ? "" : "checked",
              ),
            ),
        ) +
        block(
          "bolt",
          "运行条件",
          `<p>${s.对象.some((a) => a.行为 === "玩家") ? "已有玩家出生点" : "从资源库放置一个玩家以开始试玩。"}<br>场景内有 ${s.对象.filter((a) => a.行为 === "出口").length} 个出口，${s.对象.filter((a) => a.行为 === "收集").length} 件收集物。</p>`,
        );
    } else return false;
    target.innerHTML = `<fieldset ${playing || busy ? "disabled" : ""}>${html}</fieldset>`;
    return true;
  }
  function change(k, v) {
    edit((p, s, sel) => {
      const a = s.对象[sel[1]];
      if (k === "项目名") p.名称 = v;
      else if (k === "关卡名") changeLevelName(p, s.名称, v);
      else if (k === "入口") p.入口 = v;
      else if (
        [
          "标题",
          "任务说明",
          "完成文案",
          "面板位置",
          "主题色",
          "显示计时",
          "显示进度",
        ].includes(k)
      ) {
        s.界面 ??= {};
        s.界面[{ 任务说明: "提示", 面板位置: "位置" }[k] ?? k] = v;
      } else if (["表面材料", "粒子数量"].includes(k)) {
        const l = s.地格[sel[1]].各层.at(-1);
        if (!l) throw Error("空地格请重新铺设");
        l[k === "表面材料" ? "材料" : "数量"] = v;
      } else if (/^位置[012]$|^尺寸[012]$/.test(k))
        a[k.slice(0, 2)][+k.at(-1)] = v;
      else if (k === "名称") {
        for (const row of s.事件 ?? []) {
          if (row.当 === "接触" && row.条件 === a.名称) row.条件 = v;
          if (row.执行 === "移除对象" && row.参数 === a.名称) row.参数 = v;
        }
        a.名称 = v;
      } else if (k === "行为") {
        a.行为 = v;
        a.数值 = v === "玩家" ? 4 : v === "出口" ? 0 : 1;
        a.目标 = "";
      } else a[k === "色值" ? "颜色" : k] = k === "旋转" ? Number(v) : v;
    });
  }
  $("inspect").onchange = (e) => {
    const t = e.target;
    if (t.dataset.prop)
      change(
        t.dataset.prop,
        t.type === "number"
          ? t.valueAsNumber
          : t.type === "checkbox"
            ? t.checked
            : t.value.trim(),
      );
  };
  function action(op) {
    const { book, pick, doc } = read();
    if (!book) return;
    if (op === "delete" && pick[0] === "地格") {
      edit((p, s) => {
        s.地格.splice(pick[1], 1);
        return ["场景", 0];
      });
      return;
    }
    if (pick[0] !== "对象" || !doc.对象[pick[1]]) return;
    edit((p, s) => {
      const i = pick[1],
        a = s.对象[i];
      if (op === "delete") {
        s.对象.splice(i, 1);
        return ["场景", 0];
      }
      if (op === "prefab") {
        p.预制体.push({
          ...structuredClone(a),
          名称: unique(p.预制体, a.名称),
        });
        category = "预制体";
        filter = "";
        showTab("assets");
        return;
      }
      if (op === "copy") {
        const b = structuredClone(a);
        b.名称 = unique(s.对象, b.名称);
        b.位置[0] += Math.ceil(b.尺寸[0]);
        s.对象.push(b);
        return ["对象", s.对象.length - 1];
      }
      if (op === "rotate") a.旋转 = (a.旋转 + 1) % 4;
    });
  }
  $("inspect").onclick = (e) => {
    const b = e.target.closest("[data-action]");
    if (b) action(b.dataset.action);
  };
  const assets = () => [
    ...kit.map((k) => makeActor(k[0])),
    ...read().book.预制体,
  ];
  const namesFor = (s, kind) =>
    s.对象
      .filter((a) => (kind === "接触" ? canTrigger(a) : a.行为 !== "玩家"))
      .map((a) => a.名称);
  function eventPanel(s, locked) {
    const rows = $("eventRows"),
      events = s.事件 ?? [],
      touch = namesFor(s, "接触"),
      targets = namesFor(s, "移除对象");
    $("newEvent").disabled = locked || events.length >= 64;
    const select = (key, v, options, disabled) =>
      '<select aria-label="' +
      key +
      '" data-event="' +
      key +
      '">' +
      options
        .map(
          (name) =>
            "<option " +
            (name === v ? "selected " : "") +
            (name === disabled ? "disabled " : "") +
            'value="' +
            esc(name) +
            '">' +
            esc(name) +
            "</option>",
        )
        .join("") +
      "</select>";
    const input = (key, v) =>
      '<input aria-label="' +
      key +
      '" data-event="' +
      key +
      '" type="' +
      (typeof v === "number" ? "number" : "text") +
      '" maxlength="100" value="' +
      esc(v) +
      '">';
    rows.innerHTML =
      events
        .map((r, i) => {
          const condition =
            r.当 === "接触"
              ? select("条件", r.条件, touch)
              : input("条件", r.条件);
          const arg =
            r.执行 === "移除对象"
              ? select("参数", r.参数, targets)
              : ["胜利", "失败"].includes(r.执行)
                ? '<span class="fill"></span>'
                : input("参数", r.参数);
          return (
            '<fieldset data-row="' +
            i +
            '" class="eventRow" ' +
            (locked ? "disabled" : "") +
            "><b>" +
            (i + 1) +
            "</b>当 " +
            select("当", r.当, triggers, touch.length ? "" : "接触") +
            condition +
            "<b>→</b>" +
            select("执行", r.执行, effects, targets.length ? "" : "移除对象") +
            arg +
            '<button data-do="up" title="上移" ' +
            (!i ? "disabled" : "") +
            '>↑</button><button data-do="down" title="下移" ' +
            (i + 1 === events.length ? "disabled" : "") +
            '>↓</button><button data-do="delete" title="删除事件">' +
            icon("trash") +
            "</button></fieldset>"
          );
        })
        .join("") ||
      '<div class="empty">例如：得分达到 2 → 移除隔离墙，或经过 60 秒 → 挑战失败。</div>';
  }
  $("newEvent").onclick = () => {
    edit((p, s) => {
      (s.事件 ??= []).push({
        当: "经过秒数",
        条件: 5,
        执行: "提示",
        参数: "前往出口",
      });
    });
    $("eventRows").lastElementChild?.scrollIntoView({ block: "nearest" });
  };
  $("eventRows").onchange = (e) => {
    const t = e.target,
      k = t.dataset.event;
    if (!k) return;
    const i = Number(t.closest("[data-row]").dataset.row),
      v = t.type === "number" ? t.valueAsNumber : t.value.trim();
    edit((p, s) => {
      const r = s.事件[i];
      r[k] = v;
      if (k === "当") r.条件 = v === "接触" ? namesFor(s, v)[0] : 1;
      if (k === "执行")
        r.参数 =
          v === "移除对象"
            ? namesFor(s, v)[0]
            : v === "提示"
              ? "前往出口"
              : ["胜利", "失败"].includes(v)
                ? undefined
                : 1;
    });
  };
  $("eventRows").onclick = (e) => {
    const b = e.target.closest("button[data-do]");
    if (!b) return;
    const i = Number(b.closest("[data-row]").dataset.row),
      op = b.dataset.do;
    edit((p, s) => {
      const rows = s.事件,
        r = rows.splice(i, 1)[0];
      if (op !== "delete") rows.splice(i + (op === "up" ? -1 : 1), 0, r);
    });
  };
  function panels() {
    const { book: p, doc: s, busy, playing } = read();
    if (!p) {
      key = "";
      return;
    }
    const locked = !!busy || playing;
    eventPanel(s, locked);
    $("sceneList").innerHTML = p.场景
      .map(
        (l, i) =>
          `<button data-level="${i}" class="${s === l ? "selected" : ""}" ${locked ? "disabled" : ""}>${icon(l.名称 === p.入口 ? "home" : "layers")}<span>${esc(l.名称)}</span>${l.名称 === p.入口 ? "<small>启动</small>" : ""}</button>`,
      )
      .join("");
    $("sceneControls")
      .querySelectorAll("button")
      .forEach(
        (b) =>
          (b.disabled =
            locked || (b.dataset.scene === "remove" && p.场景.length === 1)),
      );
    $("assetSearch").value = filter;
    const next = JSON.stringify([p.预制体, category, filter, locked]);
    if (next === key) return;
    key = next;
    $("assetTags").innerHTML = ["全部", "玩法", "环境", "预制体"]
      .map(
        (c) =>
          `<button data-category="${c}" class="${category === c ? "selected" : ""}">${c}</button>`,
      )
      .join("");
    $("assetGrid").innerHTML =
      assets()
        .map((a, i) => {
          const cat =
            i >= kit.length
              ? "预制体"
              : ["障碍", "装饰"].includes(a.行为)
                ? "环境"
                : "玩法";
          if (
            (category !== "全部" && cat !== category) ||
            !(a.名称 + a.行为).includes(filter)
          )
            return "";
          return `<button draggable="${!locked}" ${locked ? "disabled" : ""} data-asset="${i}" title="${esc(a.名称)} · ${a.行为}，拖入场景或点击添加">${thumbnail(a)}<span>${esc(a.名称)}</span></button>`;
        })
        .join("") ||
      '<p class="muted">' +
        (filter
          ? "没有匹配的资源"
          : "选中游戏对象，点击检查器底部的「存为预制体」。") +
        "</p>";
  }
  $("assetSearch").oninput = (e) => {
    filter = e.target.value.trim();
    panels();
  };
  $("assetTags").onclick = (e) => {
    if (e.target.dataset.category) {
      category = e.target.dataset.category;
      panels();
    }
  };
  $("assetGrid").onclick = (e) => {
    const b = e.target.closest("[data-asset]");
    if (b) place(assets()[+b.dataset.asset]);
  };
  $("assetGrid").ondragstart = (e) => {
    const b = e.target.closest("[data-asset]");
    if (b) {
      e.dataTransfer.setData("application/x-matter-asset", b.dataset.asset);
      e.dataTransfer.effectAllowed = "copy";
    }
  };
  $("stage").ondragover = (e) => {
    if (e.dataTransfer.types.includes("application/x-matter-asset")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }
  };
  $("stage").ondrop = (e) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("application/x-matter-asset");
    if (id !== "" && read().book) place(assets()[+id], e);
  };
  $("sceneList").onclick = (e) => {
    const b = e.target.closest("[data-level]");
    if (!b) return;
    const i = +b.dataset.level;
    if (read().book.场景[i] === read().doc) {
      choose("场景");
      return;
    }
    edit((p) => {
      p.当前 = p.场景[i].名称;
      return ["场景", 0];
    }, true);
  };
  $("sceneControls").onclick = (e) => {
    const op = e.target.closest("button")?.dataset.scene;
    if (!op) return;
    edit((p, s) => {
      if (op === "start") {
        p.入口 = s.名称;
        return ["场景", 0];
      }
      if (op === "remove") {
        if (p.场景.length === 1) throw Error("至少保留一个场景");
        p.场景.splice(p.场景.indexOf(s), 1);
        p.当前 = p.场景[0].名称;
        if (p.入口 === s.名称) p.入口 = p.当前;
      } else {
        const fresh = op === "copy" ? structuredClone(s) : newLevel();
        fresh.名称 = unique(p.场景, op === "copy" ? s.名称 : "关卡");
        p.场景.push(fresh);
        p.当前 = fresh.名称;
      }
      return ["场景", 0];
    }, true);
  };
  return { panels, inspector, action, change };
}
// A brush stroke is one edit, regardless of the number of pointer samples.
function terrainBrush($, view) {
  const bar = $("brushBar"),
    mat = $("brushMat"),
    size = $("brushSize"),
    erase = $("erase"),
    overlay = $("stroke");
  let heights = new Map();
  erase.onclick = () =>
    erase.setAttribute(
      "aria-pressed",
      erase.getAttribute("aria-pressed") !== "true",
    );
  const clear = () => overlay.replaceChildren();
  function refresh(scene) {
    clear();
    bar.hidden = !scene;
    view.canvas.classList.toggle("brushing", !!scene);
    if (!scene) return;
    const saved = mat.value,
      names = [
        ...new Set(
          [...scene.材质, ...scene.材料]
            .map((m) => m.名称)
            .concat(scene.地格.map((c) => c.各层.at(-1)?.材料).filter(Boolean)),
        ),
      ];
    if (!names.length) names.push("甲板");
    mat.replaceChildren(...names.map((n) => new Option(n, n)));
    if (names.includes(saved)) mat.value = saved;
    heights = new Map();
    for (const { f } of view.rows)
      if (!f.Body && f.Side === "top")
        heights.set([f.Cell.X, f.Cell.Z].join(), f.High);
  }
  function mark(p, stroke) {
    const data = stroke ?? {
      cells: new Map(),
      erase: erase.getAttribute("aria-pressed") === "true",
      material: mat.value,
      radius: +size.value,
    };
    const f = view.pick(p),
      [x, z] =
        f && !f.Body ? [f.Cell.X, f.Cell.Z] : view.point(p, 1).map(Math.floor);
    const [u, v] = data.last ?? [x, z],
      steps = Math.max(1, Math.abs(x - u), Math.abs(z - v));
    if (steps > 2048) return data;
    const path = [];
    if (!stroke) clear();
    for (let i = 1; i <= steps; i++)
      for (let dx = -data.radius; dx <= data.radius; dx++)
        for (let dz = -data.radius; dz <= data.radius; dz++) {
          const a = Math.round(u + ((x - u) * i) / steps) + dx,
            b = Math.round(v + ((z - v) * i) / steps) + dz,
            key = [a, b].join();
          if (data.cells.has(key) || data.cells.size >= 16384) continue;
          data.cells.set(key, [a, b]);
          const y = heights.get(key) ?? 1;
          path.push(
            "M" +
              [
                [a, b],
                [a + 1, b],
                [a + 1, b + 1],
                [a, b + 1],
              ]
                .map(([l, r]) => view.project([l, y, r]).join(","))
                .join("L") +
              "Z",
          );
        }
    if (path.length) {
      const el = document.createElementNS("http://www.w3.org/2000/svg", "path");
      el.setAttribute("d", path.join(""));
      el.style.cssText =
        "stroke:currentColor;fill:currentColor;fill-opacity:.35;color:" +
        (data.erase ? "#ff857b" : "#86defd");
      overlay.append(el);
    }
    data.last = [x, z];
    return data;
  }
  function apply(s, { cells, erase, material }) {
    if (erase) {
      s.地格 = s.地格.filter((c) => !cells.has(c.位置.join()));
      return;
    }
    const map = new Map(s.地格.map((c) => [c.位置.join(), c]));
    for (const [key, 位置] of cells) {
      const c = map.get(key);
      if (c?.各层.length) c.各层.at(-1).材料 = material;
      else {
        const layers = [{ 材料: material, 数量: 1 }];
        if (c) c.各层 = layers;
        else s.地格.push({ 位置, 各层: layers });
      }
    }
  }
  return { refresh, clear, mark, apply, active: () => !bar.hidden };
}
export { authorPanels, terrainBrush };
