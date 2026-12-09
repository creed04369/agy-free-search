import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

export const BASE_CSS = `
  *, *::before, *::after { box-sizing: border-box; }
  :root {
    --fs-bg: var(--color-background-primary, var(--background, #f8fafc));
    --fs-surface: var(--color-background-secondary, rgba(255,255,255,0.72));
    --fs-fg: var(--color-text-primary, var(--foreground, #0f172a));
    --fs-muted: var(--color-text-secondary, #64748b);
    --fs-border: var(--color-border-primary, rgba(148,163,184,0.26));
    --fs-accent: #3b82f6;
    --fs-accent-2: #8b5cf6;
  }
  :root[data-theme="dark"], body.dark {
    --fs-bg: var(--color-background-primary, var(--background, #0b1120));
    --fs-surface: var(--color-background-secondary, rgba(30,41,59,0.68));
    --fs-fg: var(--color-text-primary, var(--foreground, #f1f5f9));
    --fs-muted: var(--color-text-secondary, #94a3b8);
    --fs-border: var(--color-border-primary, rgba(148,163,184,0.22));
  }
  html, body {
    margin: 0;
    padding: 0;
    background: var(--fs-bg);
    color: var(--fs-fg);
    font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif);
    font-size: 13px;
    line-height: 1.45;
    -webkit-font-smoothing: antialiased;
  }
  button, input, select, textarea { font: inherit; color: inherit; }
  .wrap { max-width: 980px; margin: 0 auto; padding: 12px 14px; }
  .header {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    flex-wrap: wrap; margin-bottom: 12px;
  }
  .titleRow { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .title { font-size: 15px; font-weight: 700; letter-spacing: -0.01em; margin: 0; }
  .sub { font-size: 11.5px; color: var(--fs-muted); }
  .pill {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 600;
    background: var(--fs-surface);
    border: 1px solid var(--fs-border);
  }
  .badge {
    display: inline-flex; align-items: center; padding: 1px 6px; border-radius: 6px;
    font-size: 10px; font-weight: 700; letter-spacing: 0.02em; text-transform: uppercase;
    white-space: nowrap;
  }
  .b-free { background: rgba(34, 197, 94, 0.15); color: #16a34a; }
  .b-opt { background: rgba(59, 130, 246, 0.15); color: #3b82f6; }
  .b-key { background: rgba(245, 158, 11, 0.16); color: #d97706; }
  .b-serp { background: rgba(148, 163, 184, 0.18); color: #64748b; }
  .b-setup { background: rgba(168, 85, 247, 0.15); color: #a855f7; }
  .b-cool { background: rgba(239, 68, 68, 0.16); color: #ef4444; }
  .b-ok { background: rgba(34, 197, 94, 0.15); color: #16a34a; }
  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 5px;
    height: 30px; padding: 0 11px; border-radius: 8px; cursor: pointer;
    border: 1px solid var(--fs-border);
    background: var(--fs-surface);
    font-size: 12px; font-weight: 500; transition: all 140ms ease;
  }
  .btn:hover:not(:disabled) { border-color: var(--fs-accent); transform: translateY(-0.5px); }
  .btn:disabled { opacity: 0.45; cursor: default; transform: none; }
  .btn-primary {
    background: linear-gradient(135deg, #2563eb, #4f46e5);
    color: #fff; border-color: transparent;
    box-shadow: 0 2px 10px rgba(37, 99, 235, 0.25);
  }
  .btn-primary:hover:not(:disabled) { filter: brightness(1.08); border-color: transparent; }
  .btn-sm { height: 24px; padding: 0 7px; font-size: 11px; border-radius: 6px; }
  .btn-icon {
    width: 24px; height: 24px; padding: 0; border-radius: 6px;
    display: inline-flex; align-items: center; justify-content: center;
    border: 1px solid transparent; background: transparent; cursor: pointer;
    color: var(--fs-muted); font-size: 12px; transition: all 120ms;
  }
  .btn-icon:hover { background: rgba(148,163,184,0.16); color: var(--fs-fg); }
  .dragHandle {
    cursor: grab; color: var(--fs-muted); font-size: 13px; user-select: none;
    padding: 0 3px; opacity: 0.65; transition: opacity 120ms;
  }
  .dragHandle:hover { opacity: 1; color: var(--fs-accent); }
  .dragging { opacity: 0.42; transform: scale(0.985); }
  .dragOver { box-shadow: 0 -2px 0 0 var(--fs-accent); border-color: var(--fs-accent) !important; }
  .input, .select, .textarea {
    width: 100%; border-radius: 9px; padding: 6px 10px; font-size: 12.5px;
    border: 1px solid var(--fs-border);
    background: var(--fs-surface);
    outline: none; transition: border-color 140ms, box-shadow 140ms;
  }
  .input:focus, .select:focus, .textarea:focus {
    border-color: var(--fs-accent);
    box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.16);
  }
  .textarea { min-height: 68px; resize: vertical; font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12px; }
  .card {
    border-radius: 12px;
    border: 1px solid var(--fs-border);
    background: var(--fs-surface);
    backdrop-filter: blur(12px);
    padding: 12px;
  }
  .toast {
    position: fixed; right: 14px; bottom: 14px; z-index: 99;
    padding: 8px 14px; border-radius: 10px; font-size: 12px; font-weight: 600;
    background: linear-gradient(135deg, #0f172a, #1e293b); color: #f8fafc;
    border: 1px solid rgba(255,255,255,0.12);
    box-shadow: 0 10px 28px rgba(0,0,0,0.28);
    opacity: 0; transform: translateY(8px); pointer-events: none;
    transition: all 180ms cubic-bezier(.4,0,.2,1);
  }
  .toast.show { opacity: 1; transform: translateY(0); }
  .toast.err { background: linear-gradient(135deg, #b91c1c, #dc2626); }
`;

const SIDECAR_TOOL_MAP = {
  app_get_state: "/api/state",
  app_set_provider: "/api/set-provider",
  app_save_config: "/api/save-config",
  app_reset_config: "/api/reset-config",
  app_clear_cooldowns: "/api/clear-cooldowns",
  app_test_engines: "/api/test-engines",
  app_doctor: "/api/doctor",
};

function detectDarkFromCssVar() {
  try {
    const bg = getComputedStyle(document.documentElement).getPropertyValue("--background").trim();
    if (!bg) return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? false;
    const hex = bg.match(/^#([0-9a-f]{6})$/i);
    if (hex) {
      const n = parseInt(hex[1], 16);
      const r = (n >> 16) & 255;
      const g = (n >> 8) & 255;
      const b = n & 255;
      return (0.299 * r + 0.587 * g + 0.114 * b) < 128;
    }
  } catch {}
  return false;
}

export function createUiBridge(name, onState, onHostChange) {
  const isSidecar = typeof window !== "undefined" && Boolean(window.sidecar);
  let latestState = null;

  if (isSidecar) {
    const syncSidecarTheme = () => {
      const dark = detectDarkFromCssVar();
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      onHostChange?.({ theme: dark ? "dark" : "light", locale: navigator.language });
    };
    window.addEventListener("message", (event) => {
      if (event.data?.type === "theme-change") setTimeout(syncSidecarTheme, 0);
    });

    async function sidecarCall(toolName, args = {}) {
      const route = SIDECAR_TOOL_MAP[toolName];
      if (!route) throw new Error(`Unsupported sidecar tool: ${toolName}`);
      const res = await window.sidecar.fetch(route, {
        method: "POST",
        body: JSON.stringify(args ?? {}),
      });
      const json = await res.json();
      if (!res.ok || json?.error) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      if (json.catalog) latestState = json;
      else if (json.state) latestState = json.state;
      return { structuredContent: json, content: [{ type: "text", text: json?.text || "ok" }] };
    }

    return {
      isSidecar: true,
      async init() {
        syncSidecarTheme();
        const res = await sidecarCall("app_get_state", {});
        latestState = res.structuredContent;
        onState(latestState);
      },
      callAppTool: sidecarCall,
      getState: () => latestState,
      getHostContext: () => ({ theme: document.documentElement.dataset.theme || "light", locale: navigator.language }),
      getHostCapabilities: () => ({ serverTools: true }),
      setTabTitle: (t) => window.sidecar?.ui?.setTabTitle?.(t),
    };
  }

  const app = new App({ name, version: "1.0.0" }, {});

  const applyTheme = (ctx) => {
    if (!ctx) return;
    if (ctx.theme) {
      applyDocumentTheme(ctx.theme);
      document.documentElement.dataset.theme = ctx.theme;
    }
    if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
    onHostChange?.(ctx);
  };

  app.ontoolinput = () => {};
  app.ontoolresult = (result) => {
    if (result?.structuredContent && typeof result.structuredContent === "object") {
      latestState = result.structuredContent;
      onState(latestState);
    }
  };
  app.onhostcontextchanged = (ctx) => applyTheme(ctx);

  async function init() {
    await app.connect();
    const ctx = app.getHostContext();
    applyTheme(ctx);
    if (!latestState) {
      try {
        const res = await app.callServerTool({ name: "app_get_state", arguments: {} });
        if (res?.structuredContent) {
          latestState = res.structuredContent;
          onState(latestState);
        }
      } catch (e) {
        console.error("Failed to fetch initial state", e);
      }
    }
  }

  async function callAppTool(toolName, args = {}) {
    const res = await app.callServerTool({ name: toolName, arguments: args });
    if (res?.isError) {
      const msg = res?.content?.[0]?.text || "Tool call failed";
      throw new Error(msg);
    }
    if (res?.structuredContent) {
      if (res.structuredContent.catalog) {
        latestState = res.structuredContent;
      } else if (res.structuredContent.state) {
        latestState = res.structuredContent.state;
      }
    }
    return res;
  }

  return {
    isSidecar: false,
    app,
    init,
    callAppTool,
    getState: () => latestState,
    getHostContext: () => app.getHostContext(),
    getHostCapabilities: () => app.getHostCapabilities(),
    setTabTitle: () => {},
  };
}

/**
 * Attach smooth HTML5 drag-and-drop sorting to elements matching `[data-drag-idx]`.
 */
export function bindDragSort(container, listKey, onReorder) {
  if (!container) return;
  let dragFrom = -1;
  const items = container.querySelectorAll(`[data-drag-list="${listKey}"]`);
  items.forEach((el) => {
    el.addEventListener("dragstart", (e) => {
      dragFrom = Number(el.getAttribute("data-drag-idx"));
      el.classList.add("dragging");
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", String(dragFrom));
      }
    });
    el.addEventListener("dragend", () => {
      el.classList.remove("dragging");
      items.forEach((n) => n.classList.remove("dragOver"));
      dragFrom = -1;
    });
    el.addEventListener("dragover", (e) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      const overIdx = Number(el.getAttribute("data-drag-idx"));
      if (overIdx !== dragFrom) el.classList.add("dragOver");
    });
    el.addEventListener("dragleave", () => {
      el.classList.remove("dragOver");
    });
    el.addEventListener("drop", (e) => {
      e.preventDefault();
      el.classList.remove("dragOver");
      const toIdx = Number(el.getAttribute("data-drag-idx"));
      if (dragFrom >= 0 && toIdx >= 0 && dragFrom !== toIdx) {
        onReorder(dragFrom, toIdx);
      }
    });
  });
}

export function resolveLang(state, hostCtx) {
  const pref = state?.config?.uiLang || "auto";
  if (pref === "zh" || pref === "en") return pref;
  const locale = String(hostCtx?.locale || navigator.language || "zh").toLowerCase();
  return locale.startsWith("zh") ? "zh" : "en";
}

export function badgeMeta(item, zh) {
  if (item.cooling) {
    return { cls: "b-cool", text: zh ? `冷却 ${item.cooling.remainingLabel}` : `Cooling ${item.cooling.remainingLabel}` };
  }
  if (item.badge === "free") return { cls: "b-free", text: "FREE" };
  if (item.badge === "optional_key") {
    return {
      cls: item.configured ? "b-ok" : "b-opt",
      text: item.configured ? (zh ? "免Key·已配Key" : "Keyless+Key") : (zh ? "免Key可用" : "Keyless"),
    };
  }
  if (item.badge === "serp") return { cls: "b-serp", text: "HTML" };
  if (item.badge === "setup") return { cls: "b-setup", text: item.configured ? "READY" : "SETUP" };
  return {
    cls: item.configured ? "b-ok" : "b-key",
    text: item.configured ? (zh ? "已配Key" : "Key OK") : "API KEY",
  };
}

export function showToast(el, text, isErr = false) {
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("err", Boolean(isErr));
  el.classList.add("show");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove("show"), 2400);
}

export function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
