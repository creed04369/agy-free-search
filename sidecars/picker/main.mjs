import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SidecarApp, Response } from "sidecar_sdk";
import { createConfigStore, resolveDataDir } from "../../src/config_store.js";
import { createSearchRuntime } from "../../src/search_runtime.js";
import { ALL_ENGINES } from "../../src/engine_catalog.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "../..");
const HTML_PATH = path.join(ROOT_DIR, "dist", "sidecar-picker.html");

function readPickerHtml() {
  try {
    return fs.readFileSync(HTML_PATH, "utf8");
  } catch {
    return `<!doctype html><html><body><script src="/preload.js"></script><p>Run npm run build:ui first.</p></body></html>`;
  }
}

function startHostWatchdog(onShutdown) {
  const lsAddr = String(process.env.ANTIGRAVITY_LS_ADDRESS ?? "").trim();
  if (!lsAddr) return () => {};
  let failures = 0;
  const timer = setInterval(() => {
    const req = http.get(`http://${lsAddr}/healthz`, { timeout: 2000 }, (res) => {
      res.resume();
      if (res.statusCode && res.statusCode < 500) failures = 0;
      else if (++failures >= 3) onShutdown();
    });
    req.on("error", () => {
      if (++failures >= 3) onShutdown();
    });
    req.on("timeout", () => {
      req.destroy();
      if (++failures >= 3) onShutdown();
    });
  }, 5000);
  timer.unref?.();
  return () => clearInterval(timer);
}

async function main() {
  const dataDir = resolveDataDir(process.argv, process.env);
  const configStore = createConfigStore({ dataDir });
  const runtime = createSearchRuntime({ configStore });

  const app = new SidecarApp();

  app.page("/", () =>
    new Response(readPickerHtml(), {
      status: 200,
      contentType: "text/html; charset=utf-8",
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
    })
  );

  app.api("/api/state", async () => runtime.getUiState(), "POST");

  app.api(
    "/api/set-provider",
    async (data) => {
      const id = String(data?.provider ?? "").trim().toLowerCase();
      if (id !== "" && id !== "auto" && id !== "multi" && !ALL_ENGINES.includes(id)) {
        throw new Error(`unknown engine "${id}"`);
      }
      configStore.update({ provider: id });
      return runtime.getUiState();
    },
    "POST"
  );

  app.api(
    "/api/save-config",
    async (data) => {
      const patch = data?.patch && typeof data.patch === "object" ? data.patch : {};
      configStore.update(patch);
      return runtime.getUiState();
    },
    "POST"
  );

  app.api(
    "/api/reset-config",
    async () => {
      configStore.reset();
      return runtime.getUiState();
    },
    "POST"
  );

  app.api(
    "/api/clear-cooldowns",
    async (data) => {
      runtime.clearCooldowns(data?.engine || null);
      return runtime.getUiState();
    },
    "POST"
  );

  app.api(
    "/api/test-engines",
    async (data) => {
      const res = await runtime.testEngines(data ?? {});
      const state = await runtime.getUiState();
      return { ...res, state };
    },
    "POST"
  );

  app.api(
    "/api/doctor",
    async () => {
      const doc = await runtime.doctor({});
      const state = await runtime.getUiState();
      return { ...doc, state };
    },
    "POST"
  );

  let closing = false;
  let stopWatchdog = () => {};
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    stopWatchdog();
    try {
      runtime.close?.();
      await app.close();
    } catch {}
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
  stopWatchdog = startHostWatchdog(() => void shutdown());

  await app.run();
}

main().catch((err) => {
  console.error("[agy-free-search sidecar] failed:", err?.message || err);
  process.exit(1);
});
