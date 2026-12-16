// Extract only the immutable runtime prefix. Never serialize Studio's live DOM.
async function exportGame(scene) {
  let source = document;
  if (!source.getElementById("bundle")) {
    const r = await fetch("../Matter%20Studio.html");
    if (!r.ok) throw Error("请先运行 node tools/pack-studio.mjs");
    source = new DOMParser().parseFromString(await r.text(), "text/html");
  }
  const runtime = source.getElementById("go-runtime").textContent;
  const [player, editor] = source
    .getElementById("bundle")
    .textContent.split("/* STUDIO_ONLY */");
  if (
    !player ||
    !editor ||
    !player.includes("function launchGame(") ||
    player.includes("/api/chat")
  )
    throw Error("缺少独立游戏运行时");
  const serialized = JSON.stringify(scene).replace(/</g, "\\u003c");
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Matter Game</title><style>body{margin:0;overflow:hidden;background:#202b36;color:#eef6ff}canvas{display:block;width:100vw;height:100dvh;touch-action:none}#notice{position:fixed;left:50%;bottom:12%;transform:translateX(-50%);padding:1em;background:#1b2333;border-radius:9px;font:15px sans-serif;z-index:9}#notice:empty{display:none}</style></head><body><canvas id="stage"></canvas><div id="hud" hidden></div><div id="notice" role="alert"></div><script id="world" type="application/json">${serialized}</script><script>${runtime}</script><script type="module">${player}
 launchGame(JSON.parse(document.getElementById('world').textContent)).catch(e=>document.getElementById('notice').textContent=e.message);
 </script></body></html>`;
  const url = URL.createObjectURL(
    new Blob([html], { type: "text/html;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = scene.名称.replace(/[\\/:*?"<>|]/g, "_") + ".html";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
export { exportGame };
