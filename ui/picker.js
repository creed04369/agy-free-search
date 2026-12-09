import { BASE_CSS, badgeMeta, bindDragSort, createUiBridge, esc, resolveLang, showToast } from "./common.js";

const EXTRA_CSS = `
  @keyframes pulseGlow {
    0%, 100% { opacity: 1; box-shadow: 0 0 0 0 rgba(34, 197, 94, 0.55); }
    50% { opacity: 0.78; box-shadow: 0 0 0 5px rgba(34, 197, 94, 0); }
  }
  .hero {
    position: relative; overflow: hidden; border-radius: 14px; padding: 13px 14px; margin-bottom: 12px;
    border: 1px solid rgba(59, 130, 246, 0.28);
    background: linear-gradient(135deg, rgba(37, 99, 235, 0.13), rgba(139, 92, 246, 0.10) 60%, rgba(16, 185, 129, 0.08));
    backdrop-filter: blur(16px);
  }
  .heroTop { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .heroBrand { display: flex; align-items: center; gap: 9px; min-width: 0; }
  .liveDot {
    width: 9px; height: 9px; border-radius: 50%; background: #22c55e; flex-shrink: 0;
    animation: pulseGlow 2.2s infinite;
  }
  .heroTitle { font-size: 14px; font-weight: 800; letter-spacing: -0.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .heroMeta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 7px; font-size: 11px; color: var(--fs-muted); }
  .statPill {
    display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; border-radius: 999px;
    background: rgba(148, 163, 184, 0.14); border: 1px solid var(--fs-border); font-weight: 600;
  }
  .modes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-bottom: 11px; }
  .modeCard {
    position: relative; text-align: left; padding: 10px 11px; border-radius: 12px; cursor: pointer;
    border: 1px solid var(--fs-border);
    background: var(--fs-surface);
    transition: all 150ms cubic-bezier(.4,0,.2,1);
    display: flex; flex-direction: column; gap: 3px;
  }
  .modeCard:hover { border-color: #3b82f6; transform: translateY(-1px); }
  .modeCard.active {
    border-color: #3b82f6;
    background: linear-gradient(135deg, rgba(37, 99, 235, 0.16), rgba(99, 102, 241, 0.10));
    box-shadow: 0 4px 16px rgba(37, 99, 235, 0.18), inset 0 0 0 1px rgba(59, 130, 246, 0.3);
  }
  .modeTop { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-weight: 700; font-size: 12.5px; }
  .modeDesc { font-size: 11px; color: var(--fs-muted); line-height: 1.35; }
  .toolbar { display: flex; gap: 6px; align-items: center; margin-bottom: 8px; }
  .chips { display: flex; gap: 5px; flex-wrap: wrap; margin-bottom: 10px; align-items: center; }
  .chip {
    padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 500; cursor: pointer;
    border: 1px solid var(--fs-border); background: transparent; transition: all 120ms;
  }
  .chip:hover { border-color: var(--fs-accent); }
  .chip.active {
    background: linear-gradient(135deg, #2563eb, #4f46e5);
    border-color: transparent; color: #fff; font-weight: 600;
  }
  .list { display: flex; flex-direction: column; gap: 6px; }
  .row {
    display: flex; align-items: center; justify-content: space-between; gap: 7px;
    padding: 8px 10px; border-radius: 11px; cursor: pointer;
    border: 1px solid var(--fs-border);
    background: var(--fs-surface);
    transition: all 140ms cubic-bezier(.4,0,.2,1);
  }
  .row:hover { border-color: rgba(59, 130, 246, 0.6); transform: translateX(1px); }
  .row.active {
    border-color: #3b82f6;
    background: linear-gradient(90deg, rgba(37, 99, 235, 0.14), rgba(59, 130, 246, 0.04));
    box-shadow: 0 2px 12px rgba(37, 99, 235, 0.14);
  }
  .rowLeft { display: flex; align-items: center; gap: 7px; min-width: 0; flex: 1; }
  .dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; background: #94a3b8; }
  .dot.ready { background: #22c55e; }
  .dot.cool { background: #ef4444; }
  .dot.warn { background: #f59e0b; }
  .rowName { font-weight: 600; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .rowId { font-family: ui-monospace, Menlo, monospace; font-size: 10.5px; color: var(--fs-muted); }
  .rowRight { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
  .check {
    display: inline-flex; align-items: center; justify-content: center;
    padding: 1px 6px; border-radius: 6px; font-size: 11px; font-weight: 700;
    background: #2563eb; color: #fff;
  }
  .testRes { font-size: 10.5px; margin-top: 2px; }
  .testOk { color: #16a34a; font-weight: 600; }
  .testErr { color: #ef4444; font-weight: 600; }
  .empty { text-align: center; padding: 24px 12px; color: var(--fs-muted); }
`;

const styleEl = document.createElement("style");
styleEl.textContent = BASE_CSS + EXTRA_CSS;
document.head.appendChild(styleEl);

document.body.innerHTML = `<div class="wrap" id="app"><div class="empty">Loading Search Engine Picker...</div></div><div class="toast" id="toast"></div>`;
const root = document.getElementById("app");
const toastEl = document.getElementById("toast");

let filterMode = "all"; // all | free | keyed
let searchQuery = "";
let testingId = null;
let testResults = {};
let busy = false;
let sortMode = false;

const bridge = createUiBridge(
  "Search Engine Picker",
  (state) => {
    if (state?.initialFilter && ["all", "free", "keyed"].includes(state.initialFilter)) {
      filterMode = state.initialFilter;
    }
    syncTabTitle(state);
    render();
  },
  () => render()
);

function syncTabTitle(state) {
  if (!state) return;
  const active = state.config?.provider || "auto";
  const short =
    active === "auto" ? "⚡ Auto" :
    active === "multi" ? "🔥 Multi" :
    `🔍 ${active}`;
  bridge.setTabTitle?.(short);
}

async function pickProvider(id) {
  if (busy) return;
  busy = true;
  try {
    await bridge.callAppTool("app_set_provider", { provider: id });
    const st = bridge.getState();
    syncTabTitle(st);
    const zh = resolveLang(st, bridge.getHostContext()) === "zh";
    showToast(toastEl, zh ? `已切换到 ${id || "auto"}` : `Switched to ${id || "auto"}`);
    render();
  } catch (err) {
    showToast(toastEl, err.message, true);
  } finally {
    busy = false;
  }
}

async function testOne(id, ev) {
  ev.stopPropagation();
  if (testingId) return;
  testingId = id;
  render();
  try {
    const res = await bridge.callAppTool("app_test_engines", { engines: [id], query: "test" });
    const item = res?.structuredContent?.results?.[0];
    if (item) testResults[id] = item;
  } catch (err) {
    testResults[id] = { ok: false, error: err.message };
  } finally {
    testingId = null;
    render();
  }
}

async function probeCurrent() {
  const st = bridge.getState();
  if (!st || testingId) return;
  const active = st.effectiveProvider;
  const target = active === "auto" ? st.autoDefaultProvider : active === "multi" ? (st.config?.zhPool?.[0] || "bing") : active;
  testingId = target;
  render();
  try {
    const res = await bridge.callAppTool("app_test_engines", { engines: [target], query: "test" });
    const item = res?.structuredContent?.results?.[0];
    if (item) testResults[target] = item;
    const zh = resolveLang(st, bridge.getHostContext()) === "zh";
    showToast(toastEl, item?.ok ? `${target}: ${item.latencyMs}ms · ${item.sources} src` : `${target}: ${item?.error || "failed"}`, !item?.ok);
  } catch (err) {
    showToast(toastEl, err.message, true);
  } finally {
    testingId = null;
    render();
  }
}

async function pinToTop(id, ev) {
  ev.stopPropagation();
  const st = bridge.getState();
  if (!st) return;
  const order = [...(st.config?.engineOrder || st.catalog.map((c) => c.id))];
  const next = [id, ...order.filter((x) => x !== id)];
  try {
    await bridge.callAppTool("app_save_config", { patch: { engineOrder: next } });
    const zh = resolveLang(st, bridge.getHostContext()) === "zh";
    showToast(toastEl, zh ? `已置顶 ${id}` : `Pinned ${id} to top`);
    render();
  } catch (err) {
    showToast(toastEl, err.message, true);
  }
}

async function reorderPickerVisible(visibleIds, fromIdx, toIdx) {
  const st = bridge.getState();
  if (!st) return;
  const fromId = visibleIds[fromIdx];
  const toId = visibleIds[toIdx];
  if (!fromId || !toId) return;
  const full = [...(st.config?.engineOrder || st.catalog.map((c) => c.id))];
  const fi = full.indexOf(fromId);
  const ti = full.indexOf(toId);
  if (fi < 0 || ti < 0) return;
  const [moved] = full.splice(fi, 1);
  full.splice(ti, 0, moved);
  try {
    await bridge.callAppTool("app_save_config", { patch: { engineOrder: full } });
    render();
  } catch (err) {
    showToast(toastEl, err.message, true);
  }
}

function render() {
  const state = bridge.getState();
  if (!state) return;
  const zh = resolveLang(state, bridge.getHostContext()) === "zh";
  const cfg = state.config || {};
  const active = cfg.provider || "auto";
  const allowedSet = new Set(cfg.allowedEngines || []);

  const visibleEngines = (state.catalog || []).filter((item) => {
    const isEnabled = allowedSet.has(item.id) || item.id === active;
    if (!isEnabled) return false;
    if (filterMode === "free" && !item.keyless) return false;
    if (filterMode === "keyed" && !item.configured && !item.keyRequired) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return item.id.toLowerCase().includes(q) || item.label.toLowerCase().includes(q);
    }
    return true;
  });

  const activeLabel =
    active === "auto"
      ? (zh ? `智能路由 · 默认 ${state.autoDefaultProvider}` : `Auto · ${state.autoDefaultProvider}`)
      : active === "multi"
      ? (zh ? "混合并发 · Multi" : "Multi Search")
      : (state.catalog.find((c) => c.id === active)?.label || active);

  const keyCount = Object.values(cfg.keyStatus || {}).filter((k) => k.configured).length;
  const coolCount = (state.cooldowns || []).length;

  root.innerHTML = `
    <div class="hero">
      <div class="heroTop">
        <div class="heroBrand">
          <span class="liveDot"></span>
          <div class="heroTitle">${esc(activeLabel)}</div>
        </div>
        <button class="btn btn-sm btn-primary" id="btnProbeNow" ${testingId ? "disabled" : ""}>
          ${testingId ? "..." : (zh ? "⚡ 测当前" : "⚡ Probe")}
        </button>
      </div>
      <div class="heroMeta">
        <span class="statPill">${zh ? "启用" : "On"} ${allowedSet.size}/${state.catalog.length}</span>
        <span class="statPill">🔑 ${keyCount}</span>
        ${coolCount > 0 ? `<span class="statPill" style="color:#ef4444">${zh ? "冷却" : "Cool"} ${coolCount}</span>` : ""}
        <span>${zh ? "点击任意项立即切换" : "Tap any row to switch"}</span>
      </div>
    </div>

    <div class="modes">
      ${(state.modes || [])
        .map((m) => {
          const isAct = active === m.id || (m.id === "auto" && !cfg.provider);
          const icon = m.id === "auto" ? "⚡" : "🔥";
          return `
            <button class="modeCard ${isAct ? "active" : ""}" data-pick="${esc(m.id)}">
              <div class="modeTop">
                <span>${icon} ${esc(zh ? m.labelZh : m.labelEn)}</span>
                ${isAct ? `<span class="check">✓</span>` : ""}
              </div>
              <div class="modeDesc">${esc(zh ? m.descZh : m.descEn)}</div>
            </button>
          `;
        })
        .join("")}
    </div>

    <div class="toolbar">
      <input class="input" id="searchInput" type="search" placeholder="${zh ? "搜索引擎名称或 ID..." : "Filter engines..."}" value="${esc(searchQuery)}" />
      <button class="btn btn-sm ${sortMode ? "btn-primary" : ""}" id="btnToggleSort" title="${zh ? "开启拖拽排序" : "Toggle drag-to-reorder"}">
        ${sortMode ? (zh ? "✓ 完成" : "✓ Done") : (zh ? "↕ 排序" : "↕ Sort")}
      </button>
    </div>

    <div class="chips">
      <button class="chip ${filterMode === "all" ? "active" : ""}" data-filter="all">${zh ? "全部已启用" : "All Enabled"}</button>
      <button class="chip ${filterMode === "free" ? "active" : ""}" data-filter="free">${zh ? "免 Key 可用" : "Keyless"}</button>
      <button class="chip ${filterMode === "keyed" ? "active" : ""}" data-filter="keyed">${zh ? "已配/需 Key" : "Keyed"}</button>
    </div>

    <div class="list" id="pickerList">
      ${
        visibleEngines.length === 0
          ? `<div class="empty">${zh ? "没有匹配的已启用引擎。" : "No matching enabled engines."}</div>`
          : visibleEngines
              .map((item, idx) => {
                const isAct = active === item.id;
                const b = badgeMeta(item, zh);
                const dotCls = item.cooling ? "cool" : (item.keyRequired && !item.configured) ? "warn" : "ready";
                const tr = testResults[item.id];
                const testLine = tr
                  ? tr.ok
                    ? `<div class="testRes testOk">✓ ${tr.sources} src · ${tr.latencyMs}ms</div>`
                    : `<div class="testRes testErr">✕ ${esc(tr.error)}</div>`
                  : "";
                return `
                  <div class="row ${isAct ? "active" : ""}"
                    ${sortMode ? `draggable="true" data-drag-list="picker" data-drag-idx="${idx}"` : `data-pick="${esc(item.id)}"`}>
                    <div class="rowLeft">
                      ${sortMode ? `<span class="dragHandle" title="${zh ? "拖动排序" : "Drag to reorder"}">⋮⋮</span>` : `<span class="dot ${dotCls}"></span>`}
                      <div style="min-width:0;flex:1">
                        <div style="display:flex;align-items:center;gap:6px">
                          <span class="rowName">${esc(item.label)}</span>
                          <span class="rowId">${esc(item.id)}</span>
                        </div>
                        ${testLine}
                      </div>
                    </div>
                    <div class="rowRight">
                      <span class="badge ${b.cls}">${esc(b.text)}</span>
                      ${
                        sortMode
                          ? `<button class="btn-icon" data-pin="${esc(item.id)}" title="${zh ? "置顶" : "Pin to top"}">⤒</button>`
                          : `<button class="btn btn-sm" data-test="${esc(item.id)}" ${testingId ? "disabled" : ""}>
                              ${testingId === item.id ? "..." : (zh ? "测" : "Test")}
                            </button>
                            ${isAct ? `<span class="check">✓</span>` : ""}`
                      }
                    </div>
                  </div>
                `;
              })
              .join("")
      }
    </div>
  `;

  document.getElementById("btnProbeNow")?.addEventListener("click", probeCurrent);
  document.getElementById("btnToggleSort")?.addEventListener("click", () => {
    sortMode = !sortMode;
    render();
  });

  const input = document.getElementById("searchInput");
  input?.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    render();
    const next = document.getElementById("searchInput");
    if (next) {
      next.focus();
      next.setSelectionRange(searchQuery.length, searchQuery.length);
    }
  });

  root.querySelectorAll("[data-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      filterMode = btn.getAttribute("data-filter");
      render();
    });
  });

  root.querySelectorAll("[data-pick]").forEach((el) => {
    el.addEventListener("click", () => pickProvider(el.getAttribute("data-pick")));
  });

  root.querySelectorAll("[data-test]").forEach((btn) => {
    btn.addEventListener("click", (ev) => testOne(btn.getAttribute("data-test"), ev));
  });

  root.querySelectorAll("[data-pin]").forEach((btn) => {
    btn.addEventListener("click", (ev) => pinToTop(btn.getAttribute("data-pin"), ev));
  });

  if (sortMode) {
    const visibleIds = visibleEngines.map((e) => e.id);
    bindDragSort(document.getElementById("pickerList"), "picker", (from, to) => {
      void reorderPickerVisible(visibleIds, from, to);
    });
  }
}

bridge.init().catch((err) => {
  root.innerHTML = `<div class="empty">Init failed: ${esc(err.message)}</div>`;
});
