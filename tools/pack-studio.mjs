// Build the standalone distribution from local sources without a package manager.
import { readFile, writeFile } from "node:fs/promises";
const at = (path) => new URL("../" + path, import.meta.url);
const text = async (path) =>
  (await readFile(at(path), "utf8"))
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n");
const modules = [
  "web/matter.mjs",
  "studio/catalog.mjs",
  "studio/look.mjs",
  "studio/raster.mjs",
  "studio/surface.mjs",
  "studio/coupe.mjs",
  "studio/precision.mjs",
  "studio/workshop.mjs",
  "studio/interior.mjs",
  "studio/coast.mjs",
  "studio/coast-shaders.mjs",
  "studio/resources.mjs",
  "studio/bay.mjs",
  "studio/poses.mjs",
  "studio/viewport.mjs",
  "studio/project.mjs",
  "studio/actors.mjs",
  "studio/game.mjs",
  "studio/player.mjs",
  "studio/icons.mjs",
  "studio/export.mjs",
  "studio/agent.mjs",
  "studio/author.mjs",
  "studio/studio.mjs",
];
const [page, css, license, runtime, wasm, ...parts] = await Promise.all([
  text("studio/index.html"),
  text("studio/skin.css"),
  text("web/LICENSE-Go.txt"),
  text("web/wasm_exec.js"),
  readFile(at("web/matter.wasm")),
  ...modules.map(text),
]);
// Inline in dependency order so the file also works without a local server.
const inline = (js) => js.replace(/<\/script/gi, "<\\/script");
const payload = `const wasmBytes = Uint8Array.from(atob('${wasm.toString("base64")}'), ch => ch.charCodeAt(0));`;
const js = parts
  .map((source, i) => {
    let body = source
      .replace(/^import\s+(?:\{[^}]*\}\s+from\s+)?['"][^'"]+['"];?\s*$/gm, "")
      .replace(/^export\s+\{[^}]*\};?\s*$/gm, "")
      .replace("export async function initMatter", "async function initMatter");
    if (i === 0)
      body = body.replace(
        /bytes\s*\?\?\s*\(?await moduleBytes\(\)\)?/,
        "bytes ?? wasmBytes",
      );
    if (/^(?:import |export )/m.test(body))
      throw new Error("Unbundled import/export: " + modules[i]);
    if (modules[i] === "studio/icons.mjs") body = "/* STUDIO_ONLY */\n" + body;
    return body;
  })
  .join("\n");
if (!js.includes("bytes ?? wasmBytes"))
  throw new Error("Wasm loader has changed");
const scripts = `<script id="go-runtime">/* Go LICENSE\n${license}\n*/\n${inline(runtime)}</script>\n<script id="bundle" type="module">\n${payload}\n${inline(js)}\n</script>`;
await import('./pack-forge.mjs');
const forgePayload=(await readFile(at('Forge.html'))).toString('base64');
const output = page.replace('</body>',()=>`<script id="forgeSource" type="application/octet-stream">${forgePayload}</script></body>`)
  .replace(
    '<link rel="stylesheet" href="skin.css">',
    () => `<style>${css}</style>`,
  )
  .replace('<script type="module" src="studio.mjs"></script>', () => scripts);
if (!output.includes(payload) || !output.includes(css))
  throw new Error("Missing Studio template placeholder");
await writeFile(at("Matter Studio.html"), output);
