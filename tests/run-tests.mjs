import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { createConfigStore, maskSecret } from "../src/config_store.js";
import { createSearchRuntime, classifyFailure } from "../src/search_runtime.js";
import { createMcpHandler, PICKER_UI_URI, SETTINGS_UI_URI } from "../src/mcp_server.js";
import { buildCatalogList } from "../src/engine_catalog.js";
import { parseDshPatchYaml, convertDshConfig } from "../src/dsh_importer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

await test("plugin.json and mcp_config.json are valid", async () => {
  const plugin = JSON.parse(fs.readFileSync(path.join(ROOT, "plugin.json"), "utf8"));
  assert.equal(plugin.name, "agy-free-search");
  assert.ok(fs.existsSync(path.join(ROOT, plugin.logo)));

  const mcp = JSON.parse(fs.readFileSync(path.join(ROOT, "mcp_config.json"), "utf8"));
  assert.ok(mcp.mcpServers["agy-free-search"]);
  assert.equal(mcp.mcpServers["agy-free-search"].command, "node");
});

await test("dist UI bundles and sidecar.json exist and are valid", async () => {
  for (const name of ["picker.html", "settings.html", "sidecar-picker.html"]) {
    const p = path.join(ROOT, "dist", name);
    assert.ok(fs.existsSync(p), `missing ${p}`);
    const html = fs.readFileSync(p, "utf8");
    assert.ok(html.includes("<!doctype html>"));
    assert.ok(html.length > 10000);
    if (name === "sidecar-picker.html") {
      assert.ok(html.includes('<script src="/preload.js"></script>'));
    }
  }
  const sidecar = JSON.parse(fs.readFileSync(path.join(ROOT, "sidecars", "picker", "sidecar.json"), "utf8"));
  assert.equal(sidecar.has_web_ui, true);
  assert.equal(sidecar.ui_config.views[0].entrypoint, "SIDECAR_UI_ENTRYPOINT_AUX_PANE");
});

await test("engine catalog contains 44 engines and masks secrets", async () => {
  const list = buildCatalogList();
  assert.equal(list.length, 44);
  assert.equal(maskSecret("sk-abcdef123456"), "sk-***3456");
  assert.equal(maskSecret("sk-1111, sk-2222"), "***1111 (+1)");
});

await test("configStore persists updates and never exposes raw keys in publicConfig", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agyfs-test-cfg-"));
  try {
    const store = createConfigStore({ dataDir: tmpDir, env: {} });
    assert.equal(store.get().provider, "");
    store.update({
      provider: "exa",
      keys: { EXA_API_KEY: "exa-secret-9988, exa-secret-7766" },
    });
    const pub = store.publicConfig();
    assert.equal(pub.provider, "exa");
    assert.equal(pub.keys, undefined);
    assert.equal(pub.keyStatus.EXA_API_KEY.configured, true);
    assert.equal(pub.keyStatus.EXA_API_KEY.count, 2);
    assert.ok(!JSON.stringify(pub).includes("9988") || pub.keyStatus.EXA_API_KEY.preview.includes("9988"));
    assert.ok(!JSON.stringify(pub).includes("exa-secret-9988"));

    // Reload from disk
    const store2 = createConfigStore({ dataDir: tmpDir, env: {} });
    assert.equal(store2.get().provider, "exa");
    assert.equal(store2.rawKeyString("EXA_API_KEY"), "exa-secret-9988, exa-secret-7766");

    // Cross-instance mtime live reload & engineOrder persistence
    await new Promise((r) => setTimeout(r, 20));
    store2.update({ provider: "tavily", engineOrder: ["tavily", "bing", "exa"] });
    assert.equal(store.get().provider, "tavily");
    assert.equal(store.get().engineOrder[0], "tavily");

    // Clear key
    store2.update({ keys: { EXA_API_KEY: null } });
    assert.equal(store2.publicConfig().keyStatus.EXA_API_KEY.configured, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

await test("classifyFailure classifies quota, auth, bot-wall, transient, invalid-response", async () => {
  assert.equal(classifyFailure(new Error("HTTP 402 payment required")).class, "quota");
  assert.equal(classifyFailure(new Error("401 unauthorized")).class, "auth");
  assert.equal(classifyFailure(new Error("anti-bot captcha detected")).class, "bot-wall");
  assert.equal(classifyFailure(new Error("request timed out")).class, "transient");
  assert.equal(classifyFailure(new Error("429 rate limit")).rateLimited, true);
  assert.equal(classifyFailure(new Error("invalid JSON response")).class, "invalid-response");
});

await test("MCP handler implements resources, UI entrypoints, app-only visibility, and state switching", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agyfs-test-mcp-"));
  try {
    const configStore = createConfigStore({ dataDir: tmpDir, env: {} });
    const runtime = createSearchRuntime({ configStore });
    const handle = createMcpHandler({ runtime });

    const initRes = await handle({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18" },
    });
    assert.ok(initRes.result.capabilities.tools);
    assert.ok(initRes.result.capabilities.resources);

    const toolsRes = await handle({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const tools = toolsRes.result.tools;
    const picker = tools.find((t) => t.name === "engine_picker");
    const settings = tools.find((t) => t.name === "search_settings");
    const appSet = tools.find((t) => t.name === "app_set_provider");
    assert.equal(picker._meta.ui.resourceUri, PICKER_UI_URI);
    assert.equal(settings._meta.ui.resourceUri, SETTINGS_UI_URI);
    assert.deepEqual(appSet._meta.ui.visibility, ["app"]);
    assert.ok(settings._meta["com.google.antigravity/ui"].entrypoints.some((e) => e.type === "global"));

    const resList = await handle({ jsonrpc: "2.0", id: 3, method: "resources/list" });
    assert.equal(resList.result.resources.length, 2);

    const resRead = await handle({ jsonrpc: "2.0", id: 4, method: "resources/read", params: { uri: PICKER_UI_URI } });
    assert.equal(resRead.result.contents[0].mimeType, "text/html;profile=mcp-app");
    assert.ok(resRead.result.contents[0].text.includes("<script>"));

    const setRes = await handle({
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "app_set_provider", arguments: { provider: "tavily" } },
    });
    assert.equal(setRes.result.isError, false);
    assert.equal(setRes.result.structuredContent.config.provider, "tavily");

    const docRes = await handle({
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: { name: "doctor", arguments: {} },
    });
    assert.equal(docRes.result.isError, false);
    assert.ok(docRes.result.content[0].text.includes("preferred: tavily"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

await test("dsh_importer parses cordis.patch.yml web-search-free entry", async () => {
  const sample = `
- id: web
  config:
    searchProvider: ddg
- id: web-search-free
  name: dsh-free-search
  config:
    provider: deepseek-official
    allowedEngines:
      - bing
      - tavily
    bingMarket: zh-CN
    tavilyApiKey: tvly-demo-12345
    youcomApiKey: ydc-demo-67890
`;
  const raw = parseDshPatchYaml(sample);
  const converted = convertDshConfig(raw);
  assert.equal(converted.provider, "deepseek-official");
  assert.deepEqual(converted.allowedEngines, ["bing", "tavily"]);
  assert.equal(converted.bingMarket, "zh-CN");
  assert.equal(converted.keys.TAVILY_API_KEY, "tvly-demo-12345");
  assert.equal(converted.keys.YOUCOM_API_KEY, "ydc-demo-67890");
});

await test("stdio MCP subprocess bin/mcp.js handles end-to-end JSON-RPC", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agyfs-test-proc-"));
  try {
    const child = spawn("node", [path.join(ROOT, "bin", "mcp.js"), `--data-dir=${tmpDir}`], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    const lines = [];
    let buffer = "";
    child.stdout.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let idx;
      while ((idx = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (line) lines.push(JSON.parse(line));
      }
    });

    const send = (msg) => child.stdin.write(`${JSON.stringify(msg)}\n`);
    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "engine_picker", arguments: {} } });
    send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "app_set_provider", arguments: { provider: "multi" } } });

    const deadline = Date.now() + 5000;
    while (lines.length < 3 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 30));
    }
    child.kill();
    assert.equal(lines.length, 3);
    assert.equal(lines[0].result.serverInfo.name, "agy-free-search");
    assert.equal(lines[1].result.isError, false);
    assert.equal(lines[2].result.structuredContent.config.provider, "multi");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
