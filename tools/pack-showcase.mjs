import { readFile, writeFile } from "node:fs/promises";
const f = (n) => new URL("../" + n, import.meta.url);
const src = await Promise.all(
  ["raster", "showcase"].map(async (n) =>
    (await readFile(f(`studio/${n}.mjs`), "utf8"))
      .replace(/^\uFEFF/, "")
      .replace(/^import .*$/gm, "")
      .replace(/^export \{[^}]*\};/gm, ""),
  ),
);
await writeFile(
  f("AKM.html"),
  `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Matter / AKM</title><style>
*{box-sizing:border-box}body{margin:0;overflow:hidden;background:#10151a;color:#e6e8e8;font:14px system-ui}canvas{display:block;width:100vw;height:100vh;touch-action:none;cursor:grab}canvas:active{cursor:grabbing}header,footer,nav,aside{position:fixed;left:4vw;right:4vw;display:flex;align-items:center;gap:12px}header{top:4vh;letter-spacing:2px;font:600 13px monospace;letter-spacing:2px}header b{color:#f2bc78}header span,footer span{margin-left:auto}aside{pointer-events:none;top:11vh;display:block}h1{margin:0;font:600 clamp(36px,5vw,76px) Arial;letter-spacing:-2px}small,footer{color:#aab3ba}nav{bottom:9vh;justify-content:center;gap:5px;flex-wrap:wrap}button{font:inherit;color:#cad1d7;background:#191f24cc;border:1px solid #384047;border-radius:5px;padding:9px 17px;cursor:pointer;letter-spacing:0}button:hover,.on{background:#edbc84;color:#191c20;border-color:#edbc84}footer{bottom:3vh;font-size:12px}footer span{font-family:monospace}i{width:20px;height:20px;background:#ecb375;clip-path:polygon(0 20%,50% 0,100% 20%,100% 78%,50% 100%,0 78%)}@media(max-width:750px){button{font-size:12px;padding:6px}header span,footer span{display:none}header{font-size:10px}aside{top:14vh}footer{font-size:10px}nav{bottom:11vh}}
</style><canvas id="view"></canvas><header><i></i>MATTER　 /　<b>STUDY 01</b><span></span><button id="lamp">切换布光</button><button id="spin">自动旋转</button></header><aside><h1>AKM</h1><small>固定木托　 /　 外观研究</small></aside><nav>${["全貌", "正侧视", "机匣", "护木", "枪托", "弹匣"].map((t, i) => `<button data-i="${i}">${t}</button>`).join("")}</nav><footer>拖动旋转　·　滚轮缩放　·　右键平移　·　双击复位<span id="count"></span><b id="mag"></b></footer><script type="module">${src.join("\n")}</script></html>`,
);
