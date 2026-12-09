#!/usr/bin/env node
import path from "node:path";
import { createConfigStore, resolveDataDir } from "../src/config_store.js";
import { importDshPatchFile } from "../src/dsh_importer.js";

let dshPatch = "";
let dataDir = "";
for (const arg of process.argv.slice(2)) {
  if (arg.startsWith("--dsh-patch=")) dshPatch = arg.slice("--dsh-patch=".length);
  else if (arg.startsWith("--data-dir=")) dataDir = arg.slice("--data-dir=".length);
}
if (!dshPatch) {
  console.error("Usage: node scripts/import-dsh.mjs --dsh-patch=<path> [--data-dir=<path>]");
  process.exit(1);
}

const resolvedDataDir = path.resolve(dataDir || resolveDataDir());
const store = createConfigStore({ dataDir: resolvedDataDir });
const patch = importDshPatchFile(dshPatch);
const saved = store.update(patch);

console.log(`Saved imported config to ${store.configPath}`);
console.log(`- provider: ${saved.provider || "auto"}`);
console.log(`- allowedEngines: ${saved.allowedEngines.length}`);
console.log(`- keys configured: ${Object.keys(saved.keys || {}).length}`);
