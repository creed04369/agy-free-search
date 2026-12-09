#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createConfigStore, resolveDataDir } from "../src/config_store.js";
import { createSearchRuntime } from "../src/search_runtime.js";
import { importDshPatchFile } from "../src/dsh_importer.js";
import { redactSecrets, environmentSecrets } from "../lib/redact.js";

function parseArgs(argv) {
  const out = { dshPatch: "", dataDir: "", query: "Node.js 24 LTS release", save: false, engines: [], skipTools: false };
  for (const arg of argv) {
    if (arg.startsWith("--dsh-patch=")) out.dshPatch = arg.slice("--dsh-patch=".length);
    else if (arg.startsWith("--data-dir=")) out.dataDir = arg.slice("--data-dir=".length);
    else if (arg.startsWith("--query=")) out.query = arg.slice("--query=".length);
    else if (arg.startsWith("--engines=")) out.engines = arg.slice("--engines=".length).split(",").map((s) => s.trim()).filter(Boolean);
    else if (arg === "--save") out.save = true;
    else if (arg === "--skip-tools") out.skipTools = true;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const useTemp = !args.save && !args.dataDir;
const dataDir = useTemp
  ? fs.mkdtempSync(path.join(os.tmpdir(), "agyfs-live-"))
  : path.resolve(args.dataDir || resolveDataDir());

let runtime = null;
try {
  const configStore = createConfigStore({ dataDir });
  let importedPatch = null;
  if (args.dshPatch) {
    importedPatch = importDshPatchFile(args.dshPatch);
    configStore.update(importedPatch);
    console.log(`Imported DSH patch (${Object.keys(importedPatch.keys || {}).length} keys, ${importedPatch.allowedEngines?.length ?? 0} allowed engines, provider="${importedPatch.provider || "auto"}")`);
  }

  runtime = createSearchRuntime({ configStore });
  const state = await runtime.getUiState();
  const extraSecrets = Object.values(importedPatch?.keys || {});
  const scrub = (txt) => redactSecrets(String(txt ?? ""), [...environmentSecrets(), ...extraSecrets]);

  const targetEngines = args.engines.length > 0 ? args.engines : state.config.allowedEngines;
  console.log(`\nProbing ${targetEngines.length} engines with query "${args.query}"...\n`);

  const probe = await runtime.testEngines({ engines: targetEngines, query: args.query });
  let okCount = 0;
  for (const r of probe.results) {
    if (r.ok) {
      okCount += 1;
      console.log(`PASS  ${r.engine.padEnd(18)} ${String(r.sources).padStart(2)} src · ${String(r.latencyMs).padStart(5)}ms · ${scrub(r.sample).slice(0, 60)}`);
    } else {
      console.log(`FAIL  ${r.engine.padEnd(18)} [${r.failureClass}] ${scrub(r.error).slice(0, 100)}`);
    }
  }
  console.log(`\nEngine probe summary: ${okCount}/${probe.results.length} succeeded.`);

  if (!args.skipTools) {
    console.log("\nProbing secondary tools...");
    const checks = [
      ["web_search(auto)", () => runtime.search({ query: args.query, engine: "auto", max_results: 3 })],
      ["multi_search", () => runtime.multiSearch({ query: args.query, max_results: 4 })],
      ["domain_search(pypi)", () => runtime.domainSearch({ engine: "pypi", query: "requests" })],
      ["platform_search(wikipedia)", () => runtime.platformSearch({ platform: "wikipedia", query: "Node.js", max_results: 2, lang: "en" })],
      ["weather(Beijing)", () => runtime.weather({ location: "Beijing", days: 1, lang: "en" })],
      ["web_fetch(example.com)", () => runtime.fetchWeb({ url: "https://example.com", max_chars: 1000 })],
    ];
    for (const [label, fn] of checks) {
      const t0 = Date.now();
      try {
        const res = await fn();
        const dt = Date.now() - t0;
        const info = typeof res === "string"
          ? `${res.length} chars`
          : res.sources
            ? `${res.sources.length} sources${res.engine ? ` via ${res.engine}` : ""}`
            : `${String(res.content ?? "").length} chars (HTTP ${res.statusCode})`;
        console.log(`PASS  ${label.padEnd(28)} ${String(dt).padStart(5)}ms · ${info}`);
      } catch (err) {
        console.log(`FAIL  ${label.padEnd(28)} ${scrub(err?.message ?? err).slice(0, 120)}`);
      }
    }
  }
} finally {
  runtime?.close?.();
  if (useTemp) {
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
}
