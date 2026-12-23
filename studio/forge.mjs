import {evaluate,sceneGeometry,arcPoints} from "./forge-project.mjs";
import { hardwareContext, linkProgram } from "./raster.mjs";
import { starter, build, stl } from "./solid.mjs";
const $ = (id) => document.getElementById(id),
  canvas = document.querySelector("canvas"),
  svg = document.querySelector("#stage > svg"),
  axes = $("axes"),
  stage = $("stage");
let g;
try {
  g = hardwareContext(canvas);
} catch (e) {
  $("msg").textContent = e.message;
  throw e;
}
const prog = linkProgram(
  g,
  `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;uniform mat3 rot;uniform vec2 scale;uniform float depth;uniform vec2 pan;out vec3 normal;
void main(){vec3 q=rot*p;gl_Position=vec4(q.xy*scale+pan,-q.z/depth,1.);normal=rot*n;}`,
  `#version 300 es
precision highp float;uniform float selected;in vec3 normal;out vec4 color;
void main(){vec3 n=normalize(normal),l=normalize(vec3(-.4,.65,.65));float k=.47+.53*max(0.,dot(n,l));color=vec4(mix(vec3(.63,.68,.74),vec3(.31,.62,.84),selected)*k+.13*pow(max(0.,dot(n,normalize(l+vec3(0,0,1)))),18.),1);}`,
);
g.useProgram(prog);
g.enable(g.DEPTH_TEST);
g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
for (let i = 0; i < 2; i++) {
  g.enableVertexAttribArray(i);
  g.vertexAttribPointer(i, 3, g.FLOAT, false, 24, i * 12);
}
let draft=[],doc={version:2,parts:[],active:0},meshes=[],scene,pan=[0,0],vertex=0,drag=null;
let m = starter,
  solid,
  sel = "base",
  mode = "3d",
  past = [],
  future = [],
  yaw = -0.53,
  pitch = 0.73,
  zoom = 1,
  start,
  ratio,
  diam = 5;
function drawAxes(flat) {
  const c = Math.cos(yaw), s = Math.sin(yaw), a = Math.sin(pitch), b = Math.cos(pitch);
  const directions = flat ? [[1,0,0],[0,1,0],[0,0,1]] : [[c,s*a,-s*b],[-s,c*a,-c*b],[0,b,a]];
  axes.innerHTML = directions.map(([x,y,z],i)=>({x,y,z,i})).sort((p,q)=>p.z-q.z).map(({x,y,i})=>{
    const color=['#c33d42','#167a47','#205ec2'][i], label='XYZ'[i];
    if(Math.hypot(x,y)<.01)return `<circle cx="50" cy="48" r="5" fill="white" stroke="${color}" stroke-width="2"/><text x="58" y="60" fill="${color}">${label}</text>`;
    return `<line x1="50" y1="48" x2="${50+29*x}" y2="${48-29*y}" stroke="${color}" stroke-width="2.5"/><circle cx="${50+29*x}" cy="${48-29*y}" r="3" fill="${color}"/><text x="${50+40*x}" y="${48-39*y}" fill="${color}">${label}</text>`;
  }).join('');
}
function draw() {
  let W = stage.clientWidth,
    H = stage.clientHeight;
  if (!W || !H) return;
  let flat = mode !== "3d";
  drawAxes(flat);
  svg.toggleAttribute("hidden", !flat);
  canvas.hidden = flat;
  if (flat) {
    ratio = Math.min((W - 115) / (m?.w || 120), (H - 175) / (m?.h || 80));
    svg.setAttribute("viewBox", `${-W / 2} ${-H / 2} ${W} ${H}`);
    let x = (m?.w * ratio) / 2,
      y = (m?.h * ratio) / 2;
    svg.innerHTML =
      `<path stroke="#91a9bb" stroke-dasharray="6 5" d="M${-W / 2} 0H${W / 2}M0 ${-H / 2}V${H / 2}"/>` +
      (m
        ? `<path fill="#9cd2ff99" stroke="#1264ba" stroke-width="2" fill-rule="evenodd" d="${solid.rings.map((r) => "M" + r.map(([u, v]) => `${u * ratio},${-v * ratio}`).join("L") + "Z").join("")}"/><path stroke="#497ba5" fill="none" d="M${-x} ${y + 12}v16m0 -8H${x}m0 -8v16 M${x + 12} ${-y}h16m-8 0V${y}m-8 0h16"/><g text-anchor="middle" fill="#125296"><text y="${y + 39}">${m.w} mm</text><text transform="translate(${x + 38} 0) rotate(-90)">${m.h} mm</text></g>`
        : "") +
      '<path id="ghost" stroke="#158271" fill="#13a49722"/>';
    if(mode==='sketch'&&m?.shape==='poly')svg.insertAdjacentHTML('beforeend',solid.rings[0].map(([x,y],i)=>`<circle data-point="${i}" cx="${x*ratio}" cy="${-y*ratio}" r="${vertex===i?6:4}" fill="${vertex===i?'#ec7216':'#146aca'}"/>`).join(''));
    return;
  }
  canvas.width = W * devicePixelRatio;
  canvas.height = H * devicePixelRatio;
  g.viewport(0, 0, canvas.width, canvas.height);
  g.clearColor(0.921, 0.944, 0.967, 1);
  g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
  let c = Math.cos(yaw),
    s = Math.sin(yaw),
    a = Math.sin(pitch),
    b = Math.cos(pitch),
    D = scene.size,
    k = (1.6 * zoom * Math.min(W, H)) / D,
    U = (n) => g.getUniformLocation(prog, n);
  g.uniformMatrix3fv(U("rot"), false, [
    c,
    s * a,
    -s * b,
    -s,
    c * a,
    -c * b,
    0,
    b,
    a,
  ]);
  g.uniform2f(U("scale"), k / W, k / H);
  g.uniform1f(U("depth"), D);
  g.uniform2f(U('pan'),2*pan[0]/W,-2*pan[1]/H);scene.ranges.forEach(([first,count],i)=>{g.uniform1f(U('selected'),+(i===doc.active));g.drawArrays(g.TRIANGLES,first,count)});
}
function rebuild() {
  if (m) {
    let data = [];
    scene=sceneGeometry(doc,meshes);for (let f of scene.faces)
      for (let i = 3; i < 12; i += 3)
        data.push(f[i]-scene.center[0], f[i + 1]-scene.center[1], f[i + 2] - scene.center[2], ...f.slice(0, 3));
    g.bufferData(g.ARRAY_BUFFER, new Float32Array(data), g.STATIC_DRAW);
  }
  render();
}
function commit(next,key='base',view='3d',record=true){try{const result=evaluate(next,meshes);if(record){past.push(doc);if(past.length>80)past.shift();future=[]}doc=result.doc;meshes=result.meshes;m=doc.parts[doc.active];solid=meshes[doc.active];sel=key;draft=[];mode=m?view:'rect';start=null;drag=null;vertex=Math.min(vertex,Math.max(0,(m?.profile?.length||1)-1));$('msg').textContent='';rebuild();return true}catch(e){$('msg').textContent=e.message;return false}}
function apply(next,key=sel,v=mode,record=true){if(!next)return commit({version:2,parts:[],active:0},'base','rect',record);let parts=doc.parts.slice();parts[doc.active]=next;return commit({...doc,parts},key,v,record)}
function addBody(part){const dx=doc.parts.length?Math.max(...doc.parts.map(p=>p.dx+p.w/2))+part.w/2+8:0;return commit({version:2,active:doc.parts.length,parts:[...doc.parts,{...part,dx}]})}
function change(fn, key, view) {
  let next = structuredClone(m);
  fn(next);
  return apply(next, key, view);
}
function render() {
  draw();
  $("tree").replaceChildren();
  $("props").innerHTML = "<h3>属性　/　mm</h3>";
  const btn = (id, text, fn) => {
    let b = document.createElement("button");
    b.textContent = text;
    b.onclick = fn;
    $(id).append(b);
    return b;
  };
  function item(k, text) {
    btn("tree", text, () => {
      sel = k;
      render();
    }).classList.toggle("on", sel === k);
  }
  $("undo").disabled = !past.length;
  $("redo").disabled = !future.length;
  for (let id of [
    "save",
    "exportSTL",
    "pull",
    "hole",
    "sketch",
    "iso",
    "front",
    "topView",
  ])
    $(id).disabled = !m;
  $("array").disabled = m?.shape !== "rect";
  $("array").classList.toggle("on", !!m?.pattern);
  $("status").textContent = m ? "●  已重建 · 闭合实体" : "○  空白工程";
  $("stats").textContent = m
    ? `${(solid.surface / 100).toFixed(2)} cm² · ${solid.faces.length} 三角面　 ·　 ${(solid.volume / 1000).toFixed(3)} cm³　 ·　 ${solid.cuts.length} 个通孔`
    : "";
  $("info").textContent = m ? `${m.w} × ${m.h} × ${m.t} mm` : "XY 平面";
  $("hint").textContent = {
    opening:"点击绘制内部开口 · 回车闭合 · Esc 取消",
    poly: "逐点点击 · 回车或点首点闭合 · 退格撤点 · Esc 取消",
    rect: "拖出矩形，松开后自动居中",
    disk: "从圆心向外拖动，松开后自动居中",
    hole: "点击放置通孔 · 可连续添加 · Esc 退出",
    sketch: "点选或拖动多边形顶点 · 右侧编辑尺寸",
    "3d": "拖动旋转 · Shift 拖动平移 · 滚轮缩放　·　双击复位",
  }[mode];
  $("opening").disabled=!m;
  if (!m) {
    $("props").append("选择矩形、圆形或多边形，在画布拖出轮廓。");
    return;
  }
doc.parts.forEach((p,i)=>btn('tree',`◈  实体 ${i+1} · ${p.w} × ${p.h}`,()=>{vertex=0;commit({...doc,active:i},'base','3d',false)}).classList.toggle('on',i===doc.active));
 btn('tree','＋ 复制当前实体',()=>addBody(structuredClone(m)));btn('tree','− 删除当前实体',()=>commit({...doc,parts:doc.parts.filter((_,i)=>i!==doc.active),active:0}));$('tree').append(document.createElement('hr'));
 item(
    "base",
    m.shape === "sink"
      ? "散热器截面"
      : m.shape === "poly"
        ? "多边形截面"
        : m.shape === "rect"
          ? "▭　草图 01 · 矩形"
          : "◯　草图 01 · 圆",
  );
  item("t", "⬡　拉伸 01");
  if (m.pattern) item("pattern", m.patternOff?"○ 阵列已停用":"⠿　四孔阵列");
  m.holes.forEach((q, i) => item(i, `${q.off?"○ 已停用":"⊙"}　通孔 ${i + 1}　Ø${q.d}`));
  (m.openings??[]).forEach((_,i)=>btn("tree",`◇ 开口 ${i+1} · 删除`,()=>change(o=>o.openings.splice(i,1),"base")));
  function field(name, key, obj = m) {
    let label = document.createElement("label"),
      input = document.createElement("input");
    label.textContent = name;
    input.type = "number";
    input.step = "0.1";
    input.value = obj[key] ?? 1;
    input.onchange = () => {
      let val = input.valueAsNumber;
      if (
        !change((o) => {
          (obj === m ? o : o.holes[sel])[key] = val;
          if (key === "w" && o.shape === "disk") o.h = val;
        })
      )
        input.value = obj[key] ?? 1;
    };
    label.append(input);
    $("props").append(label);
  }
  if (sel === "base") {
    field(m.shape === "disk" ? "直径" : "宽度", "w");
    if (["poly", "sink"].includes(m.shape)) field("高度", "h");
    if (m.shape === "sink") {
      field("鳍片数", "fins");
      field("片厚", "fin");
      field("底板厚度", "base");
    }
    if (m.shape === "rect") {
      field("高度", "h");
      field("圆角 R", "r");
    }
    field("拉伸厚度", "t");
  } else if (sel === "t") field("拉伸厚度", "t");
  if (sel === "base" || sel === "t") {
    if (!solid.cuts.length&&!m.openings?.length) field("顶面比例", "topScale");
  } else if (sel === "pattern") {
    field("孔径 Ø", "d");
    field("中心到边", "inset");
    btn('props',m.patternOff?'启用阵列':'停用阵列',()=>change(o=>o.patternOff=!o.patternOff));
    btn("props", "移除阵列", () => change((o) => (o.pattern = false), "base"));
  } else {
    let q = m.holes[sel];
    field("孔径 Ø", "d", q);
    field("中心 X", "x", q);
    field("中心 Y", "y", q);
    btn('props',q.off?'启用通孔':'停用通孔',()=>change(o=>o.holes[sel].off=!q.off));
    btn("props", "删除通孔", () =>
      change((o) => o.holes.splice(sel, 1), "base"),
    );
  }
  if(sel==='base'&&m.shape==='poly')vertexTools(btn);
 if(sel==='base'){for(const [name,k] of [['位置 X','dx'],['位置 Y','dy'],['位置 Z','dz'],['密度 g/cm³','density']])field(name,k)}
 const xyz=a=>a.map(v=>+v.toFixed(3)).join(' / ');
 $('props').insertAdjacentHTML('beforeend',`<hr><small>当前实体 · ${(solid.volume*m.density/1000).toFixed(3)} g<br>质心 XYZ · ${xyz(solid.center.map((x,i)=>x+[m.dx,m.dy,m.dz][i]))}<br>包围尺寸 · ${xyz(solid.hi.map((x,i)=>x-solid.lo[i]))}<br>工程总质量 · ${meshes.reduce((v,s,i)=>v+s.volume*doc.parts[i].density/1000,0).toFixed(3)} g</small>`);
  $("props").insertAdjacentHTML(
    "beforeend",
    "<hr><small>原点位于轮廓中心，X 向右，Y 向上。<br>四孔阵列随板边移动，独立孔保留中心坐标。尺寸按回车生效。</small>",
  );
}
function view(v) {
  draft = [];
  mode = v;
  start = null;
  $("msg").textContent = "";
  render();
}
for (let id of ["rect", "disk", "sketch", "hole"])
  $(id).onclick = () => view(id);
function camera(y, p) {
  yaw = y;
  pitch = p;
  zoom = 1;pan=[0,0];
  view("3d");
}
$("iso").onclick = canvas.ondblclick = () => camera(-0.53, 0.73);
$("topView").onclick = () => camera(0, Math.PI / 2);
$("front").onclick = () => camera(0, 0);
$("pull").onclick = () => {
  sel = "t";
  $("iso").click();
  $("props").querySelector("input").select();
};
$("array").onclick = () =>
  m.pattern
    ? ((sel = "pattern"), render())
    : change((o) => {
        o.pattern = true;o.patternOff=false;
        o.inset = +(Math.min(o.w, o.h) * 0.16).toFixed(1);
        o.d = Math.min(5, o.inset);
      }, "pattern");
$("fresh").onclick = () => apply(null, "base", "rect");
$("example").onclick = () => apply(starter, "base", "3d");
function historyMove(from, to) {
  if (from.length) {
    to.push(doc);
    let next = from.pop();
    commit(next,"base","3d",false);
  }
}
$("undo").onclick = () => historyMove(past, future);
$("redo").onclick = () => historyMove(future, past);
window.onkeydown = (e) => {
  if (["poly","opening"].includes(mode) && e.target.tagName !== "INPUT") {
    if (e.key === "Enter") {
      e.preventDefault();
      return closeDraft();
    }
    if (e.key === "Backspace") {
      draft.pop();
      preview();
      return;
    }
  }
  if (e.key === "Escape") view(m ? "3d" : "rect");
  if (e.ctrlKey && ["z", "y"].includes(e.key)) {
    e.preventDefault();
    $(e.key === "z" ? "undo" : "redo").click();
  }
};
canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
canvas.onpointermove = (e) => {
  if(e.buttons===4||e.buttons===1&&e.shiftKey){pan[0]+=e.movementX;pan[1]+=e.movementY;draw()}else if (e.buttons === 1) {
    yaw += e.movementX * 0.01;
    pitch += e.movementY * 0.01;
    draw();
  }
};
canvas.onwheel = (e) => {
  e.preventDefault();
  zoom = Math.min(12, Math.max(0.2, zoom * Math.exp(-e.deltaY * 0.001)));
  draw();
};
const xy = (e) => [
    e.clientX - stage.getBoundingClientRect().left - stage.clientWidth / 2,
    e.clientY - stage.getBoundingClientRect().top - stage.clientHeight / 2,
  ],
  mm = (v) => +(v / ratio).toFixed(2);
svg.onpointerdown = (e) => {
  let [x, y] = snapped(e);
 if(mode==='sketch'&&e.target.hasAttribute('data-point')){vertex=Number(e.target.dataset.point);drag=[x,y];svg.setPointerCapture(e.pointerId);return}
  if (["poly","opening"].includes(mode)) {
    if (draft.length >= 3 && Math.hypot(x - draft[0][0], y - draft[0][1]) < 10)
      return closeDraft();
    draft.push([x, y]);
    preview();
    return;
  }
  if (mode === "hole") {
    change(
      (o) => o.holes.push({ x: mm(x), y: mm(-y), d: diam }),
      m.holes.length,
    );
    return;
  }
  if (["rect", "disk"].includes(mode)) {
    start = [x, y];
    svg.setPointerCapture(e.pointerId);
  }
};
svg.onpointermove = (e) => {
  if(drag){const [x,y]=snapped(e);const pts=solid.rings[0].map(([u,v],i)=>i===vertex?[x,y]:[u*ratio,-v*ratio]);$('ghost').setAttribute('d','M'+pts.join('L')+'Z');return}
 if (["poly","opening"].includes(mode)) return preview(snapped(e));
  if (!start) return;
  let [x, y] = snapped(e),
    [u, v] = start,
    r = Math.hypot(x - u, y - v);
  $("ghost").setAttribute(
    "d",
    mode === "rect"
      ? `M${u} ${v}H${x}V${y}H${u}Z`
      : `M${u - r} ${v}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`,
  );
};
svg.onpointerup = (e) => {
 if(drag){const [x,y]=snapped(e);const moved=Math.hypot(x-drag[0],y-drag[1])>2;drag=null;if(moved)moveVertex([mm(x),mm(-y)]);render();return}
  if (!start) return;
  let [x, y] = snapped(e),
    a = Math.abs(x - start[0]),
    b = Math.abs(y - start[1]),
    w = mode === "rect" ? mm(a) : mm(2 * Math.hypot(a, b));
  start = null;
  apply(
    {
      ...starter,
      shape: mode,
      w,
      h: mode === "rect" ? mm(b) : w,
      r: 0,
      pattern: false,
      holes: [],
    },
    "base",
    "sketch",
  );
  draw();
};
svg.onpointercancel = () => {drag=null;
  start = null;
  draw();
};
function download(data, name) {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data]));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
$("save").onclick = () =>
  download(JSON.stringify(doc, null, 2), "Matter.forge.json");
$("exportSTL").onclick = () => download(stl(scene), "Matter.stl");
$("openFile").onclick = () => $("file").click();
$("file").onchange = async (e) => {
  try {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 4000000) throw Error();
    let obj = JSON.parse(await f.text());
    if (!obj) throw Error();
    commit(obj);
  } catch {
    $("msg").textContent = "无法读取工程";
  } finally {
    e.target.value = "";
  }
};
function preview(end) {
  const pts = end ? [...draft, end] : draft;
  $("ghost").setAttribute("d", pts.length ? "M" + pts.join("L") : "");
}
function closeDraft() {
  if (draft.length < 3) {
    $("msg").textContent = "至少选择三个点";
    return;
  }
  if(mode==="opening")return change(o=>(o.openings??=[]).push(draft.map(([x,y])=>[mm(x),mm(-y)])),"base","sketch");
  const span = (i) => {
    const v = draft.map((p) => p[i]);
    return mm(Math.max(...v) - Math.min(...v));
  };
  apply(
    {
      ...starter,
      w: span(0),
      h: span(1),
      shape: "poly",
      profile: draft.map(([x, y]) => [x, -y]),
      pattern: false,
      holes: [],
      r: 0,
    },
    "base",
    "sketch",
  );
}
$("poly").onclick = () => {
  view("poly");
  $("poly").blur();
};
$("sink").onclick = () => {
  apply(
    {
      ...starter,
      shape: "sink",
      w: 80,
      h: 30,
      t: 50,
      base: 5,
      fins: 12,
      fin: 2,
      r: 0,
      holes: [],
      pattern: false,
    },
    "base",
    "3d",
  );
  camera(-0.5, 0.46);
};
apply(starter, "base", "3d", false);
new ResizeObserver(draw).observe(stage);

let snap=true;
$('snap').onclick=()=>{snap=!snap;$('snap').textContent=snap?'吸附 1 mm':'自由坐标'};
$('addBody').onclick=()=>{vertex=0;addBody({...starter,w:40,h:30,r:0,holes:[],pattern:false})};
function snapped(e){const q=xy(e);if(!snap||e.altKey)return q;if(mode==='poly'&&draft.length&&Math.hypot(q[0]-draft[0][0],q[1]-draft[0][1])<10)return draft[0];return q.map(x=>Math.round(x/ratio)*ratio)}
function editProfile(pts){const min=[0,1].map(i=>Math.min(...pts.map(p=>p[i]))),max=[0,1].map(i=>Math.max(...pts.map(p=>p[i]))),[x,y]=min.map((v,i)=>(v+max[i])/2);
 return change(o=>{o.profile=pts;o.w=max[0]-min[0];o.h=max[1]-min[1];o.dx+=x;o.dy+=y;for(const loop of o.openings??[])for(const p of loop){p[0]-=x;p[1]-=y}for(const q of o.holes){q.x-=x;q.y-=y}},'base','sketch')}
function moveVertex(point){const pts=solid.rings[0].slice();pts[vertex]=point;return editProfile(pts)}
function vertexTools(btn){const pts=solid.rings[0],a=pts[vertex],b=pts[(vertex+1)%pts.length];$('props').insertAdjacentHTML('beforeend',`<hr><small>顶点 ${vertex+1} / ${pts.length} · 轮廓中心坐标</small>`);
 for(const i of [0,1]){const l=document.createElement('label'),f=document.createElement('input');l.textContent=i?'顶点 Y':'顶点 X';f.type='number';f.step='.1';f.value=+a[i].toFixed(4);f.onchange=()=>{const p=a.slice();p[i]=f.valueAsNumber;if(!moveVertex(p))f.value=a[i]};l.append(f);$('props').append(l)}
 btn('props','下一顶点 →',()=>{vertex=(vertex+1)%pts.length;view('sketch')});btn('props','插入顶点',()=>{let p=pts.slice();p.splice(vertex+1,0,[(a[0]+b[0])/2+(b[1]-a[1])*.1,(a[1]+b[1])/2-(b[0]-a[0])*.1]);if(editProfile(p)){vertex++;render()}});btn('props','删除顶点',()=>editProfile(pts.filter((_,i)=>i!==vertex))).disabled=pts.length<=3;
 const l=document.createElement('label'),f=document.createElement('input');l.textContent='弧高 mm';f.type='number';f.value=2;l.append(f);$('props').append(l);btn('props','下一边转圆弧 · 折线近似',()=>{const h=f.valueAsNumber,len=Math.hypot(a[0]-b[0],a[1]-b[1]);if(!h||Math.abs(h)>len/2){$('msg').textContent='弧高非零且不超过半弦长';return}let p=pts.slice();p.splice(vertex,1,...arcPoints(a,b,2*h/len));editProfile(p)})}

$("opening").onclick=()=>{view("opening");$("opening").blur()};
