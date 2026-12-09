import { BASE_CSS, badgeMeta, bindDragSort, createUiBridge, esc, resolveLang, showToast } from "./common.js";

const EXTRA_CSS = `
  .tabs { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 12px; border-bottom: 1px solid var(--color-border-primary, rgba(148,163,184,0.22)); padding-bottom: 8px; }
  .tab {
    padding: 6px 12px; border-radius: 8px; cursor: pointer; font-size: 12.5px; font-weight: 600;
    border: 1px solid transparent; background: transparent;
  }
  .tab:hover { background: var(--color-background-secondary, rgba(148,163,184,0.12)); }
  .tab.active { background: #2563eb; color: #fff; }
  .section { display: flex; flex-direction: column; gap: 14px; padding-bottom: 64px; }
  .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
  .field { display: flex; flex-direction: column; gap: 5px; }
  .field label { font-size: 12px; font-weight: 600; }
  .hint { font-size: 11px; color: var(--color-text-secondary, #64748b); }
  .checkRow { display: flex; align-items: center; gap: 8px; font-size: 12.5px; cursor: pointer; }
  .engineGrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 6px; }
  .engineTile {
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
    padding: 7px 9px; border-radius: 9px; cursor: pointer;
    border: 1px solid var(--color-border-primary, rgba(148,163,184,0.22));
    background: var(--color-background-secondary, rgba(148,163,184,0.04));
  }
  .engineTile.on { border-color: rgba(37, 99, 235, 0.5); background: rgba(37, 99, 235, 0.06); }
  .fbList { display: flex; flex-direction: column; gap: 6px; }
  .fbRow {
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
    padding: 7px 10px; border-radius: 9px;
    border: 1px solid var(--color-border-primary, rgba(148,163,184,0.22));
    background: var(--color-background-secondary, rgba(148,163,184,0.04));
  }
  .fbName { min-width: 170px; display: flex; align-items: center; gap: 6px; flex: 1; }
  .fbKey { display: flex; align-items: center; gap: 5px; min-width: 220px; flex: 1.2; }
  .poolBox { display: flex; flex-direction: column; gap: 6px; }
  .poolRow {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    padding: 6px 9px; border-radius: 8px;
    border: 1px solid var(--color-border-primary, rgba(148,163,184,0.22));
  }
  .footer {
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 20;
    padding: 10px 16px; display: flex; align-items: center; justify-content: space-between; gap: 10px;
    background: var(--color-background-primary, #f8fafc);
    border-top: 1px solid var(--color-border-primary, rgba(148,163,184,0.28));
  }
  .pre {
    margin: 0; padding: 10px; border-radius: 8px; overflow: auto; max-height: 300px;
    font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 11.5px; line-height: 1.45;
    background: var(--color-background-secondary, rgba(148,163,184,0.1));
    border: 1px solid var(--color-border-primary, rgba(148,163,184,0.22));
    white-space: pre-wrap;
  }
  .dirtyTag { color: #d97706; font-weight: 700; font-size: 12px; }
`;

const styleEl = document.createElement("style");
styleEl.textContent = BASE_CSS + EXTRA_CSS;
document.head.appendChild(styleEl);

document.body.innerHTML = `<div class="wrap" id="app"><div class="sub">Loading Free Search Settings...</div></div><div class="toast" id="toast"></div>`;
const root = document.getElementById("app");
const toastEl = document.getElementById("toast");

let activeTab = "engines"; // engines | fallback | pools | behavior | diagnostics
let draft = null;
let keyEdits = {}; // envName -> string | null (only touched keys)
let dirty = false;
let diagDoctor = "";
let testRun = null;
let testing = false;

const bridge = createUiBridge(
  "Free Search Settings",
  (state) => {
    if (state?.initialSection && ["engines", "fallback", "pools", "behavior", "diagnostics"].includes(state.initialSection)) {
      activeTab = state.initialSection;
    }
    if (!dirty || !draft) {
      draft = structuredClone(state.config);
      keyEdits = {};
    }
    render();
  },
  () => render()
);

function markDirty() {
  dirty = true;
  render();
}

async function saveDraft() {
  if (!draft) return;
  const patch = structuredClone(draft);
  delete patch.keyStatus;
  if (Object.keys(keyEdits).length > 0) patch.keys = { ...keyEdits };
  try {
    await bridge.callAppTool("app_save_config", { patch });
    dirty = false;
    keyEdits = {};
    draft = structuredClone(bridge.getState().config);
    const zh = resolveLang(bridge.getState(), bridge.getHostContext()) === "zh";
    showToast(toastEl, zh ? "配置已保存" : "Settings saved");
    render();
  } catch (err) {
    showToast(toastEl, err.message, true);
  }
}

function discardDraft() {
  const st = bridge.getState();
  if (!st) return;
  draft = structuredClone(st.config);
  keyEdits = {};
  dirty = false;
  render();
}

async function resetDefaults() {
  try {
    await bridge.callAppTool("app_reset_config", {});
    dirty = false;
    keyEdits = {};
    draft = structuredClone(bridge.getState().config);
    const zh = resolveLang(bridge.getState(), bridge.getHostContext()) === "zh";
    showToast(toastEl, zh ? "已恢复默认配置" : "Reset to defaults");
    render();
  } catch (err) {
    showToast(toastEl, err.message, true);
  }
}

async function runDoctor() {
  try {
    const res = await bridge.callAppTool("app_doctor", {});
    diagDoctor = res?.structuredContent?.text || res?.content?.[0]?.text || "";
    render();
  } catch (err) {
    showToast(toastEl, err.message, true);
  }
}

async function runTests(engines) {
  if (testing) return;
  testing = true;
  render();
  try {
    const res = await bridge.callAppTool("app_test_engines", { engines, query: "test" });
    testRun = res?.structuredContent || null;
  } catch (err) {
    showToast(toastEl, err.message, true);
  } finally {
    testing = false;
    render();
  }
}

async function clearCooldowns() {
  try {
    await bridge.callAppTool("app_clear_cooldowns", {});
    const zh = resolveLang(bridge.getState(), bridge.getHostContext()) === "zh";
    showToast(toastEl, zh ? "已清除冷却状态" : "Cooldowns cleared");
    await runDoctor();
  } catch (err) {
    showToast(toastEl, err.message, true);
  }
}

function moveItem(arr, index, dir) {
  const target = index + dir;
  if (target < 0 || target >= arr.length) return;
  [arr[index], arr[target]] = [arr[target], arr[index]];
}

function reorderArray(arr, from, to) {
  if (!Array.isArray(arr) || from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return;
  const [item] = arr.splice(from, 1);
  arr.splice(to, 0, item);
}

function orderedCatalogForDraft(state) {
  const catalog = state.catalog || [];
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const out = [];
  for (const id of draft.engineOrder || []) {
    const item = byId.get(id);
    if (item) {
      out.push(item);
      byId.delete(id);
    }
  }
  for (const item of byId.values()) out.push(item);
  return out;
}

function renderEnginesTab(state, zh) {
  const allowed = new Set(draft.allowedEngines || []);
  const catalog = orderedCatalogForDraft(state);

  return `
    <div class="section">
      <div class="card grid2">
        <div class="field">
          <label>${zh ? "当前首选引擎 / 模式" : "Active Search Provider"}</label>
          <select class="select" id="providerSel">
            <option value="" ${draft.provider === "" ? "selected" : ""}>${zh ? `跟随地区默认 (${state.autoDefaultProvider})` : `Region Default (${state.autoDefaultProvider})`}</option>
            <option value="auto" ${draft.provider === "auto" ? "selected" : ""}>${zh ? "智能路由 (Auto)" : "Auto Smart Routing"}</option>
            <option value="multi" ${draft.provider === "multi" ? "selected" : ""}>${zh ? "混合搜索 (Multi)" : "Multi-Engine Merge"}</option>
            ${catalog.map((c) => `<option value="${esc(c.id)}" ${draft.provider === c.id ? "selected" : ""}>${esc(c.label)} (${esc(c.id)})</option>`).join("")}
          </select>
          <span class="hint">${zh ? "等同于 Engine Picker 里的当前选择" : "Synced with the Engine Picker"}</span>
        </div>

        <div class="field">
          <label>${zh ? "按次计费引擎入池策略 (poolPolicy)" : "Billed Engine Pool Policy"}</label>
          <select class="select" id="poolPolicySel">
            <option value="off" ${draft.poolPolicy === "off" ? "selected" : ""}>${zh ? "off — 仅显式选中时调用 (推荐)" : "off — Explicit only (recommended)"}</option>
            <option value="auto" ${draft.poolPolicy === "auto" ? "selected" : ""}>${zh ? "auto — 允许 Auto 路由使用" : "auto — Allow in Auto routing"}</option>
            <option value="multi" ${draft.poolPolicy === "multi" ? "selected" : ""}>${zh ? "multi — Auto 与 Multi 均允许" : "multi — Allow in Auto & Multi"}</option>
          </select>
          <label class="checkRow" style="margin-top:6px">
            <input type="checkbox" id="keylessFirstChk" ${draft.keylessFirst ? "checked" : ""} />
            <span>${zh ? "优先免 Key 档 (keylessFirst)，限流后再用已配 Key" : "Prefer keyless tier before using configured API key"}</span>
          </label>
        </div>
      </div>

      <div class="card">
        <div class="header" style="margin-bottom:8px">
          <div>
            <strong>${zh ? "全局启用白名单 & 显示排序" : "Enabled Engines & Custom Display Order"} (${allowed.size}/${catalog.length})</strong>
            <div class="hint">${zh ? "勾选启用；按住 ⋮⋮ 可自由拖拽调整 Picker 展示顺序，点 ⤒ 可置顶" : "Drag ⋮⋮ to reorder Engine Picker display order, or click ⤒ to pin to top"}</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button class="btn btn-sm" id="btnResetDisplayOrder">${zh ? "默认排序" : "Default Order"}</button>
            <button class="btn btn-sm" id="btnFreeOnly">${zh ? "仅保留默认免Key" : "Reset Free Set"}</button>
            <button class="btn btn-sm" id="btnEnableAll">${zh ? "全选" : "Select All"}</button>
          </div>
        </div>
        <div class="engineGrid" id="engineGrid">
          ${catalog
            .map((item, idx) => {
              const on = allowed.has(item.id);
              const b = badgeMeta(item, zh);
              return `
                <div class="engineTile ${on ? "on" : ""}" draggable="true" data-drag-list="engineOrder" data-drag-idx="${idx}">
                  <span style="display:flex;align-items:center;gap:5px;min-width:0">
                    <span class="dragHandle" title="${zh ? "拖动排序" : "Drag to reorder"}">⋮⋮</span>
                    <input type="checkbox" data-allow="${esc(item.id)}" ${on ? "checked" : ""} />
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500">${esc(item.label)}</span>
                  </span>
                  <span style="display:flex;align-items:center;gap:4px;flex-shrink:0">
                    <span class="badge ${b.cls}">${esc(b.text)}</span>
                    <button class="btn-icon" data-eng-pin="${esc(item.id)}" title="${zh ? "置顶" : "Pin to top"}">⤒</button>
                  </span>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    </div>
  `;
}

function renderFallbackTab(state, zh) {
  const byId = Object.fromEntries((state.catalog || []).map((c) => [c.id, c]));
  const chainSet = new Set(draft.chainEnabled || []);
  const keyStatus = state.config?.keyStatus || {};
  const order = draft.fallbackOrder || [];

  return `
    <div class="section">
      <div class="card">
        <div class="header" style="margin-bottom:8px">
          <div>
            <strong>${zh ? "全局回退优先级与 API Key" : "Fallback Priority & API Keys"}</strong>
            <div class="hint">${zh ? "按住 ⋮⋮ 可拖拽排序，或使用 ⤒ 置顶 / ↑↓ 微调；支持逗号/换行填多把 Key" : "Drag ⋮⋮ to reorder priority; comma/newline separates multiple keys"}</div>
          </div>
          <button class="btn btn-sm" id="btnResetOrder">${zh ? "恢复默认顺序" : "Reset Order"}</button>
        </div>
        <div class="fbList" id="fbList">
          ${order
            .map((id, idx) => {
              const item = byId[id];
              if (!item) return "";
              const inChain = chainSet.has(id);
              const envName = item.keys?.[0] || "";
              const ks = envName ? keyStatus[envName] : null;
              const edited = envName && Object.hasOwn(keyEdits, envName) ? keyEdits[envName] : undefined;
              const b = badgeMeta(item, zh);
              return `
                <div class="fbRow" draggable="true" data-drag-list="fallbackOrder" data-drag-idx="${idx}">
                  <span class="dragHandle" title="${zh ? "拖动排序" : "Drag to reorder"}">⋮⋮</span>
                  <div style="display:flex;gap:3px">
                    <button class="btn btn-sm" data-fb-top="${idx}" ${idx === 0 ? "disabled" : ""} title="${zh ? "置顶" : "Top"}">⤒</button>
                    <button class="btn btn-sm" data-fb-up="${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
                    <button class="btn btn-sm" data-fb-dn="${idx}" ${idx === order.length - 1 ? "disabled" : ""}>↓</button>
                  </div>
                  <label class="checkRow" title="${zh ? "加入自动回退链" : "Include in auto fallback chain"}">
                    <input type="checkbox" data-chain="${esc(id)}" ${inChain ? "checked" : ""} />
                  </label>
                  <div class="fbName">
                    <span style="font-weight:600">${esc(item.label)}</span>
                    <span class="badge ${b.cls}">${esc(b.text)}</span>
                  </div>
                  ${
                    envName
                      ? `<div class="fbKey">
                          <input class="input" style="height:28px" type="password" data-key="${esc(envName)}"
                            placeholder="${ks?.configured ? `${zh ? "已配置" : "Configured"}: ${esc(ks.preview)}` : esc(envName)}"
                            value="${edited !== undefined && edited !== null ? esc(edited) : ""}" />
                          ${ks?.configured ? `<button class="btn btn-sm" data-clear-key="${esc(envName)}">${zh ? "清除" : "Clear"}</button>` : ""}
                        </div>`
                      : `<span class="hint">${zh ? "无需密钥" : "No key needed"}</span>`
                  }
                </div>
              `;
            })
            .join("")}
        </div>
      </div>

      <div class="card grid2">
        <div class="field">
          <label>Google CSE ID (cx)</label>
          <input class="input" data-str="googleCseId" value="${esc(draft.googleCseId)}" placeholder="cx..." />
        </div>
        <div class="field">
          <label>Yandex Folder ID</label>
          <input class="input" data-str="yandexFolderId" value="${esc(draft.yandexFolderId)}" placeholder="b1g..." />
        </div>
        <div class="field">
          <label>SearXNG ${zh ? "实例列表 (逗号/换行分隔)" : "Instances (comma/newline)"}</label>
          <textarea class="textarea" data-arr="searxngInstances">${esc((draft.searxngInstances || []).join("\n"))}</textarea>
        </div>
        <div class="field">
          <label>Degoog ${zh ? "自建实例列表" : "Instances"}</label>
          <textarea class="textarea" data-arr="degoogInstances">${esc((draft.degoogInstances || []).join("\n"))}</textarea>
        </div>
        <div class="field">
          <label>Tavily Base URL</label>
          <input class="input" data-str="tavilyBaseUrl" value="${esc(draft.tavilyBaseUrl)}" placeholder="https://api.tavily.com/search" />
        </div>
        <div class="field">
          <label>DeepSeek Tools Base URL</label>
          <input class="input" data-str="deepseekToolsBaseUrl" value="${esc(draft.deepseekToolsBaseUrl)}" placeholder="https://api.deepseek.com" />
        </div>
        <div class="field">
          <label>Perplexity Base URL / Model</label>
          <div style="display:flex;gap:6px">
            <input class="input" data-str="perplexityBaseUrl" value="${esc(draft.perplexityBaseUrl)}" placeholder="Base URL" />
            <input class="input" data-str="perplexityModel" value="${esc(draft.perplexityModel)}" placeholder="sonar" />
          </div>
        </div>
        <div class="field">
          <label>OpenAI / Gemini / Claude Model</label>
          <div style="display:flex;gap:6px">
            <input class="input" data-str="openaiModel" value="${esc(draft.openaiModel)}" placeholder="openai" />
            <input class="input" data-str="geminiModel" value="${esc(draft.geminiModel)}" placeholder="gemini" />
            <input class="input" data-str="claudeModel" value="${esc(draft.claudeModel)}" placeholder="claude" />
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderPoolBox(poolKey, title, state, zh) {
  const list = draft[poolKey] || [];
  const byId = Object.fromEntries((state.catalog || []).map((c) => [c.id, c]));
  const availableToAdd = (state.catalog || []).filter((c) => !list.includes(c.id));

  return `
    <div class="card poolBox" id="box_${poolKey}">
      <strong>${esc(title)} (${list.length})</strong>
      ${list
        .map(
          (id, idx) => `
          <div class="poolRow" draggable="true" data-drag-list="${poolKey}" data-drag-idx="${idx}">
            <span style="display:flex;align-items:center;gap:6px">
              <span class="dragHandle">⋮⋮</span>
              <span>${esc(byId[id]?.label || id)} <span class="hint">(${esc(id)})</span></span>
            </span>
            <div style="display:flex;gap:4px">
              <button class="btn btn-sm" data-pool-up="${poolKey}:${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
              <button class="btn btn-sm" data-pool-dn="${poolKey}:${idx}" ${idx === list.length - 1 ? "disabled" : ""}>↓</button>
              <button class="btn btn-sm" data-pool-del="${poolKey}:${idx}" ${list.length <= 2 ? "disabled" : ""}>−</button>
            </div>
          </div>`
        )
        .join("")}
      <div style="display:flex;gap:6px;margin-top:4px">
        <select class="select" id="add_${poolKey}">
          <option value="">${zh ? "添加引擎到池..." : "Add engine to pool..."}</option>
          ${availableToAdd.map((c) => `<option value="${esc(c.id)}">${esc(c.label)} (${esc(c.id)})</option>`).join("")}
        </select>
        <button class="btn" data-pool-add="${poolKey}">${zh ? "添加" : "Add"}</button>
      </div>
    </div>
  `;
}

function renderPoolsTab(state, zh) {
  const fbOn = new Set(draft.fallbackOn || []);
  return `
    <div class="section">
      <div class="grid2">
        ${renderPoolBox("zhPool", zh ? "中文查询池 (zhPool)" : "Chinese Query Pool (zhPool)", state, zh)}
        ${renderPoolBox("enPool", zh ? "英文查询池 (enPool)" : "English Query Pool (enPool)", state, zh)}
      </div>

      <div class="card grid2">
        <div class="field">
          <label>${zh ? "Multi 并发强度预设" : "Multi Search Preset"}</label>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button class="btn btn-sm" data-preset="1:1">Fast (1/1)</button>
            <button class="btn btn-sm" data-preset="3:1">Balanced (3/1)</button>
            <button class="btn btn-sm" data-preset="6:2">Deep (6/2)</button>
            <button class="btn btn-sm" data-preset="0:1">${zh ? "全池并发" : "All Pool"}</button>
          </div>
          <div style="display:flex;gap:8px;margin-top:6px">
            <div style="flex:1">
              <span class="hint">${zh ? "并发上限 (0=不限)" : "Max engines (0=all)"}</span>
              <input class="input" type="number" min="0" max="20" data-num="multiMaxEngines" value="${draft.multiMaxEngines}" />
            </div>
            <div style="flex:1">
              <span class="hint">${zh ? "目标成功源数" : "Min sources"}</span>
              <input class="input" type="number" min="1" max="10" data-num="multiMinSources" value="${draft.multiMinSources}" />
            </div>
            <div style="flex:1">
              <span class="hint">${zh ? "合并条数上限" : "Max merged"}</span>
              <input class="input" type="number" min="1" max="100" data-num="multiMaxResults" value="${draft.multiMaxResults}" />
            </div>
          </div>
        </div>

        <div class="field">
          <label>${zh ? "结果缓存 & 失败回退条件 (fallbackOn)" : "Result Cache & Fallback Classes"}</label>
          <div style="display:flex;align-items:center;gap:12px">
            <label class="checkRow">
              <input type="checkbox" data-bool="cache" ${draft.cache ? "checked" : ""} />
              <span>${zh ? "启用缓存" : "Enable cache"}</span>
            </label>
            <div style="display:flex;align-items:center;gap:6px">
              <span class="hint">${zh ? "时长(分)" : "TTL (min)"}</span>
              <input class="input" style="width:72px" type="number" min="0" max="5" step="1" data-num="cacheTtl" value="${draft.cacheTtl}" />
            </div>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px">
            ${(state.failureClasses || [])
              .map(
                (cls) => `
                <label class="checkRow">
                  <input type="checkbox" data-fbon="${esc(cls)}" ${fbOn.has(cls) ? "checked" : ""} />
                  <span>${esc(cls)}</span>
                </label>`
              )
              .join("")}
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderBehaviorTab(state, zh) {
  return `
    <div class="section">
      <div class="card grid2">
        <div class="field">
          <label>${zh ? "界面语言 (UI Language)" : "Interface Language"}</label>
          <select class="select" data-str="uiLang">
            <option value="auto" ${draft.uiLang === "auto" ? "selected" : ""}>${zh ? "跟随宿主 / Auto" : "Follow Host / Auto"}</option>
            <option value="zh" ${draft.uiLang === "zh" ? "selected" : ""}>中文</option>
            <option value="en" ${draft.uiLang === "en" ? "selected" : ""}>English</option>
          </select>
        </div>
        <div class="field">
          <label>${zh ? "搜索语言 / Bing 市场" : "Search Language / Bing Market"}</label>
          <div style="display:flex;gap:6px">
            <select class="select" data-str="lang">
              <option value="zh" ${draft.lang === "zh" ? "selected" : ""}>zh</option>
              <option value="en" ${draft.lang === "en" ? "selected" : ""}>en</option>
              <option value="ja" ${draft.lang === "ja" ? "selected" : ""}>ja</option>
            </select>
            <input class="input" data-str="bingMarket" value="${esc(draft.bingMarket)}" placeholder="zh-CN" />
          </div>
        </div>
        <div class="field">
          <label>${zh ? "安全搜索 (SafeSearch)" : "SafeSearch"}</label>
          <select class="select" data-str="safeSearch">
            <option value="off" ${draft.safeSearch === "off" ? "selected" : ""}>off</option>
            <option value="moderate" ${draft.safeSearch === "moderate" ? "selected" : ""}>moderate</option>
            <option value="strict" ${draft.safeSearch === "strict" ? "selected" : ""}>strict</option>
          </select>
        </div>
        <div class="field">
          <label>${zh ? "web_fetch 增强选项" : "web_fetch Options"}</label>
          <div style="display:flex;align-items:center;gap:12px">
            <label class="checkRow">
              <input type="checkbox" data-bool="browserFetch" ${draft.browserFetch ? "checked" : ""} />
              <span>${zh ? "无头浏览器渲染" : "Headless browser render"}</span>
            </label>
            <select class="select" style="width:auto" data-str="fetchPrefer">
              <option value="exa" ${draft.fetchPrefer === "exa" ? "selected" : ""}>Exa → Firecrawl</option>
              <option value="firecrawl" ${draft.fetchPrefer === "firecrawl" ? "selected" : ""}>Firecrawl → Exa</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label>${zh ? "域名黑名单 (blockedDomains)" : "Blocked Domains"}</label>
          <textarea class="textarea" data-arr="blockedDomains" placeholder="example.com">${esc((draft.blockedDomains || []).join("\n"))}</textarea>
        </div>
        <div class="field">
          <label>${zh ? "Fake-IP 放行网段 (如 Clash 198.18.0.0/15)" : "Allowed Fake-IP CIDRs"}</label>
          <textarea class="textarea" data-arr="allowFakeIpCidrs" placeholder="198.18.0.0/15">${esc((draft.allowFakeIpCidrs || []).join("\n"))}</textarea>
        </div>
        <div class="field">
          <label>${zh ? "搜索代理 (http/https/socks5)" : "Search Proxy"}</label>
          <input class="input" data-str="searchProxy" value="${esc(draft.searchProxy)}" placeholder="http://127.0.0.1:7890" />
        </div>
        <div class="field">
          <label>${zh ? "抓取代理 (http/https)" : "Fetch Proxy"}</label>
          <input class="input" data-str="fetchProxy" value="${esc(draft.fetchProxy)}" placeholder="http://127.0.0.1:7890" />
          <label class="checkRow">
            <input type="checkbox" data-bool="fetchUsesSearchProxy" ${draft.fetchUsesSearchProxy ? "checked" : ""} />
            <span>${zh ? "抓取继承搜索代理" : "Fetch inherits search proxy"}</span>
          </label>
        </div>
      </div>
    </div>
  `;
}

function renderDiagTab(state, zh) {
  const cooldowns = state.cooldowns || [];
  return `
    <div class="section">
      <div class="card">
        <div class="header" style="margin-bottom:8px">
          <div>
            <strong>${zh ? "连通性测试与诊断" : "Live Engine Probe & Diagnostics"}</strong>
            <div class="hint">${zh ? "数据目录" : "Data dir"}: <code>${esc(state.dataDir)}</code></div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button class="btn btn-primary" id="btnTestEnabled" ${testing ? "disabled" : ""}>${testing ? (zh ? "测试中..." : "Testing...") : (zh ? "测试已启用引擎" : "Test Enabled Engines")}</button>
            <button class="btn" id="btnDoctor">${zh ? "刷新诊断" : "Refresh Doctor"}</button>
            <button class="btn" id="btnClearCool">${zh ? "清除冷却" : "Clear Cooldowns"}</button>
          </div>
        </div>
        ${
          cooldowns.length > 0
            ? `<div style="margin-bottom:10px">
                <strong>${zh ? "当前冷却中的引擎/密钥" : "Active Cooldowns"}:</strong>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
                  ${cooldowns.map((c) => `<span class="badge b-cool">${esc(c.id)} · ${esc(c.remainingLabel)} (${esc(c.cls)})</span>`).join("")}
                </div>
              </div>`
            : `<div class="hint" style="margin-bottom:8px">${zh ? "当前没有处于冷却中的引擎。" : "No active cooldowns."}</div>`
        }
        ${
          testRun
            ? `<div style="margin-bottom:10px">
                <strong>${zh ? "实测结果" : "Test Results"}:</strong>
                <div class="fbList" style="margin-top:6px">
                  ${(testRun.results || [])
                    .map(
                      (r) => `<div class="poolRow">
                        <span><strong>${esc(r.engine)}</strong> ${r.ok ? `<span class="badge b-ok">OK · ${r.sources} · ${r.latencyMs}ms</span>` : `<span class="badge b-cool">${esc(r.failureClass)}</span>`}</span>
                        <span class="hint" style="max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.ok ? r.sample : r.error)}</span>
                      </div>`
                    )
                    .join("")}
                </div>
              </div>`
            : ""
        }
        ${diagDoctor ? `<pre class="pre">${esc(diagDoctor)}</pre>` : `<div class="hint">${zh ? "点击「刷新诊断」查看完整本地配置与调用统计。" : "Click Refresh Doctor to view full diagnostics."}</div>`}
      </div>
    </div>
  `;
}

function render() {
  const state = bridge.getState();
  if (!state || !draft) return;
  const zh = resolveLang({ config: draft }, bridge.getHostContext()) === "zh";

  const tabs = [
    ["engines", zh ? "引擎与白名单" : "Engines"],
    ["fallback", zh ? "回退与密钥" : "Fallback & Keys"],
    ["pools", zh ? "语言池与性能" : "Pools & Multi"],
    ["behavior", zh ? "行为与抓取" : "Behavior & Fetch"],
    ["diagnostics", zh ? "诊断与测试" : "Diagnostics"],
  ];

  let bodyHtml = "";
  if (activeTab === "engines") bodyHtml = renderEnginesTab(state, zh);
  else if (activeTab === "fallback") bodyHtml = renderFallbackTab(state, zh);
  else if (activeTab === "pools") bodyHtml = renderPoolsTab(state, zh);
  else if (activeTab === "behavior") bodyHtml = renderBehaviorTab(state, zh);
  else bodyHtml = renderDiagTab(state, zh);

  root.innerHTML = `
    <div class="header">
      <div class="titleRow">
        <h2 class="title">Free Search ${zh ? "设置中心" : "Settings"}</h2>
        <span class="pill">v${esc(state.version)}</span>
        ${dirty ? `<span class="dirtyTag">● ${zh ? "未保存" : "Unsaved"}</span>` : ""}
      </div>
      <div class="sub">${zh ? "生效引擎" : "Effective"}: <strong>${esc(state.effectiveProvider)}</strong></div>
    </div>
    <div class="tabs">
      ${tabs.map(([id, label]) => `<button class="tab ${activeTab === id ? "active" : ""}" data-tab="${id}">${esc(label)}</button>`).join("")}
    </div>
    ${bodyHtml}
    <div class="footer">
      <div style="display:flex;gap:8px">
        <button class="btn" id="btnResetDefaults">${zh ? "恢复全部默认" : "Reset Defaults"}</button>
      </div>
      <div style="display:flex;gap:8px">
        <button class="btn" id="btnDiscard" ${!dirty ? "disabled" : ""}>${zh ? "撤销" : "Discard"}</button>
        <button class="btn btn-primary" id="btnSave" ${!dirty ? "disabled" : ""}>${zh ? "保存设置" : "Save Settings"}</button>
      </div>
    </div>
  `;

  bindEvents(state);
}

function bindEvents(state) {
  root.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTab = btn.getAttribute("data-tab");
      if (activeTab === "diagnostics" && !diagDoctor) void runDoctor();
      render();
    });
  });

  document.getElementById("btnSave")?.addEventListener("click", saveDraft);
  document.getElementById("btnDiscard")?.addEventListener("click", discardDraft);
  document.getElementById("btnResetDefaults")?.addEventListener("click", resetDefaults);

  document.getElementById("providerSel")?.addEventListener("change", (e) => {
    draft.provider = e.target.value;
    markDirty();
  });
  document.getElementById("poolPolicySel")?.addEventListener("change", (e) => {
    draft.poolPolicy = e.target.value;
    markDirty();
  });
  document.getElementById("keylessFirstChk")?.addEventListener("change", (e) => {
    draft.keylessFirst = e.target.checked;
    markDirty();
  });
  document.getElementById("btnFreeOnly")?.addEventListener("click", () => {
    draft.allowedEngines = ["ddg", "ddg-lite", "bing", "anysearch", "searxng", "exa", "tavily", "keenable", "firecrawl", "parallel", "you", "baidu-html", "so360", "sogou", "wechat", "toutiao"];
    markDirty();
  });
  document.getElementById("btnEnableAll")?.addEventListener("click", () => {
    draft.allowedEngines = (state.catalog || []).map((c) => c.id);
    markDirty();
  });

  root.querySelectorAll("[data-allow]").forEach((chk) => {
    chk.addEventListener("change", () => {
      const id = chk.getAttribute("data-allow");
      const set = new Set(draft.allowedEngines || []);
      if (chk.checked) set.add(id);
      else if (set.size > 1) set.delete(id);
      draft.allowedEngines = [...set];
      markDirty();
    });
  });

  root.querySelectorAll("[data-chain]").forEach((chk) => {
    chk.addEventListener("change", () => {
      const id = chk.getAttribute("data-chain");
      const set = new Set(draft.chainEnabled || []);
      if (chk.checked) set.add(id);
      else set.delete(id);
      draft.chainEnabled = [...set];
      markDirty();
    });
  });

  document.getElementById("btnResetDisplayOrder")?.addEventListener("click", () => {
    draft.engineOrder = [...(state.defaultEngineOrder || state.catalog.map((c) => c.id))];
    markDirty();
  });

  root.querySelectorAll("[data-eng-pin]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-eng-pin");
      const currentOrder = orderedCatalogForDraft(state).map((c) => c.id);
      draft.engineOrder = [id, ...currentOrder.filter((x) => x !== id)];
      markDirty();
    });
  });

  bindDragSort(document.getElementById("engineGrid"), "engineOrder", (from, to) => {
    const order = orderedCatalogForDraft(state).map((c) => c.id);
    reorderArray(order, from, to);
    draft.engineOrder = order;
    markDirty();
  });

  root.querySelectorAll("[data-fb-top]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.getAttribute("data-fb-top"));
      reorderArray(draft.fallbackOrder, idx, 0);
      markDirty();
    });
  });
  root.querySelectorAll("[data-fb-up]").forEach((btn) => {
    btn.addEventListener("click", () => {
      moveItem(draft.fallbackOrder, Number(btn.getAttribute("data-fb-up")), -1);
      markDirty();
    });
  });
  root.querySelectorAll("[data-fb-dn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      moveItem(draft.fallbackOrder, Number(btn.getAttribute("data-fb-dn")), 1);
      markDirty();
    });
  });
  bindDragSort(document.getElementById("fbList"), "fallbackOrder", (from, to) => {
    reorderArray(draft.fallbackOrder, from, to);
    markDirty();
  });
  bindDragSort(document.getElementById("box_zhPool"), "zhPool", (from, to) => {
    reorderArray(draft.zhPool, from, to);
    markDirty();
  });
  bindDragSort(document.getElementById("box_enPool"), "enPool", (from, to) => {
    reorderArray(draft.enPool, from, to);
    markDirty();
  });
  document.getElementById("btnResetOrder")?.addEventListener("click", () => {
    draft.fallbackOrder = [...(state.defaultFallbackOrder || state.catalog.map((c) => c.id))];
    markDirty();
  });

  root.querySelectorAll("[data-key]").forEach((inp) => {
    inp.addEventListener("input", () => {
      keyEdits[inp.getAttribute("data-key")] = inp.value;
      dirty = true;
      const saveBtn = document.getElementById("btnSave");
      const discBtn = document.getElementById("btnDiscard");
      if (saveBtn) saveBtn.disabled = false;
      if (discBtn) discBtn.disabled = false;
    });
  });
  root.querySelectorAll("[data-clear-key]").forEach((btn) => {
    btn.addEventListener("click", () => {
      keyEdits[btn.getAttribute("data-clear-key")] = null;
      markDirty();
    });
  });

  root.querySelectorAll("[data-pool-up]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [key, idx] = btn.getAttribute("data-pool-up").split(":");
      moveItem(draft[key], Number(idx), -1);
      markDirty();
    });
  });
  root.querySelectorAll("[data-pool-dn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [key, idx] = btn.getAttribute("data-pool-dn").split(":");
      moveItem(draft[key], Number(idx), 1);
      markDirty();
    });
  });
  root.querySelectorAll("[data-pool-del]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [key, idx] = btn.getAttribute("data-pool-del").split(":");
      if (draft[key].length > 2) {
        draft[key].splice(Number(idx), 1);
        markDirty();
      }
    });
  });
  root.querySelectorAll("[data-pool-add]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-pool-add");
      const sel = document.getElementById(`add_${key}`);
      if (sel?.value && !draft[key].includes(sel.value)) {
        draft[key].push(sel.value);
        markDirty();
      }
    });
  });

  root.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [maxE, minS] = btn.getAttribute("data-preset").split(":").map(Number);
      draft.multiMaxEngines = maxE;
      draft.multiMinSources = minS;
      markDirty();
    });
  });

  root.querySelectorAll("[data-fbon]").forEach((chk) => {
    chk.addEventListener("change", () => {
      const cls = chk.getAttribute("data-fbon");
      const set = new Set(draft.fallbackOn || []);
      if (chk.checked) set.add(cls);
      else set.delete(cls);
      draft.fallbackOn = [...set];
      markDirty();
    });
  });

  root.querySelectorAll("[data-str]").forEach((el) => {
    el.addEventListener("change", () => {
      draft[el.getAttribute("data-str")] = el.value;
      markDirty();
    });
  });
  root.querySelectorAll("[data-num]").forEach((el) => {
    el.addEventListener("change", () => {
      draft[el.getAttribute("data-num")] = Number(el.value);
      markDirty();
    });
  });
  root.querySelectorAll("[data-bool]").forEach((el) => {
    el.addEventListener("change", () => {
      draft[el.getAttribute("data-bool")] = el.checked;
      markDirty();
    });
  });
  root.querySelectorAll("[data-arr]").forEach((el) => {
    el.addEventListener("change", () => {
      draft[el.getAttribute("data-arr")] = el.value
        .split(/[\s,]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      markDirty();
    });
  });

  document.getElementById("btnTestEnabled")?.addEventListener("click", () => runTests(draft.allowedEngines || ["bing", "ddg"]));
  document.getElementById("btnDoctor")?.addEventListener("click", runDoctor);
  document.getElementById("btnClearCool")?.addEventListener("click", clearCooldowns);
}

bridge.init().catch((err) => {
  root.innerHTML = `<div class="sub">Init failed: ${esc(err.message)}</div>`;
});
