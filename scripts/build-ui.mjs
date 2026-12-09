import esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");

fs.mkdirSync(DIST, { recursive: true });

async function buildSingleFile(entryName, title, { outName = entryName, headExtra = "" } = {}) {
  const result = await esbuild.build({
    entryPoints: [path.join(ROOT, "ui", `${entryName}.js`)],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: ["es2022"],
    minify: true,
  });
  const js = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${title}</title>
${headExtra}</head>
<body>
<script>${js}</script>
</body>
</html>
`;
  const outPath = path.join(DIST, `${outName}.html`);
  fs.writeFileSync(outPath, html, "utf8");
  console.log(`Built ${outPath} (${Buffer.byteLength(html, "utf8")} bytes)`);
}

await buildSingleFile("picker", "Search Engine Picker");
await buildSingleFile("picker", "Free Search · 换引擎", {
  outName: "sidecar-picker",
  headExtra: `<script src="/preload.js"></script>\n`,
});
await buildSingleFile("settings", "Free Search Settings");
