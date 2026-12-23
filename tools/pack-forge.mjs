import { readFileSync, writeFileSync } from "node:fs";
const read = (name) =>
  readFileSync(new URL("../studio/" + name, import.meta.url), "utf8").replace(
    /^\uFEFF/,
    "",
  );
let code = "/* earcut 3.0.2\n" + read("earcut.LICENSE") + "*/\n";
for (const file of ["earcut", "raster", "solid", "forge-project", "forge"])
  code +=
    read(file + ".mjs")
      .replace(/^import [^;]+;/gm, "")
      .replace(/export\s*\{[^}]*\};?/g, "")
      .replace(/^export (default )?/gm, "") + "\n";
writeFileSync(
  new URL("../Forge.html", import.meta.url),
  read("forge.html").replace(
    /<script type=module src=.\/forge.mjs><\/script>/,
    () => `<script type=module>${code}</script>`,
  ),
);
