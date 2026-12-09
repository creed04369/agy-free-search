import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  ALL_ENGINES,
  ALL_KEY_ENV_NAMES,
  DEFAULT_CHAIN_ENABLED,
  FALLBACK_CATALOG,
  PICKER_ENGINE_ORDER,
} from "./engine_catalog.js";
import { splitApiKeys } from "../lib/engines/shared.js";

export const FAILURE_CLASSES = ["quota", "auth", "bot-wall", "transient", "invalid-response", "unknown"];
export const DEFAULT_ZH_POOL = ["bing", "anysearch", "exa", "tavily"];
export const DEFAULT_EN_POOL = ["bing", "exa", "tavily"];
export const DEFAULT_ALLOWED_ENGINES = [
  "ddg",
  "ddg-lite",
  "bing",
  "anysearch",
  "searxng",
  "exa",
  "tavily",
  "keenable",
  "firecrawl",
  "parallel",
  "you",
  "baidu-html",
  "so360",
  "sogou",
  "wechat",
  "toutiao",
];

export function defaultConfig() {
  return {
    version: 1,
    provider: "", // "" = auto geo default (bing / parallel)
    allowedEngines: [...DEFAULT_ALLOWED_ENGINES],
    engineOrder: [...PICKER_ENGINE_ORDER],
    fallbackOrder: [...FALLBACK_CATALOG],
    chainEnabled: [...DEFAULT_CHAIN_ENABLED],
    fallbackOn: [...FAILURE_CLASSES],
    zhPool: [...DEFAULT_ZH_POOL],
    enPool: [...DEFAULT_EN_POOL],
    poolPolicy: "off", // "off" | "auto" | "multi"
    keylessFirst: true,
    multiMaxEngines: 0, // 0 = all enabled in pool
    multiMinSources: 1,
    multiMaxResults: 20,
    cache: true,
    cacheTtl: 5, // minutes (0-5)
    safeSearch: "off", // "off" | "moderate" | "strict"
    lang: "zh",
    uiLang: "auto", // "auto" | "zh" | "en"
    bingMarket: "zh-CN",
    blockedDomains: [],
    allowFakeIpCidrs: [],
    browserFetch: true,
    browserPath: "",
    fetchPrefer: "exa", // "exa" | "firecrawl"
    searchProxy: "",
    fetchProxy: "",
    fetchUsesSearchProxy: false,
    searxngInstances: [],
    degoogInstances: [],
    googleCseId: "",
    metasoScope: "webpage",
    yandexFolderId: "",
    yandexSearchType: "auto",
    yuanbaoMode: 0,
    yuanbaoSite: "",
    zhipuSearchEngine: "search_std",
    perplexityBaseUrl: "",
    perplexityModel: "",
    tavilyBaseUrl: "",
    deepseekToolsBaseUrl: "",
    deepseekFetchBaseUrl: "",
    snippetMaxChars: 600,
    snippetBudgetChars: 0,
    deepseekToolsMinScore: 0,
    openaiModel: "",
    openaiBaseUrl: "",
    geminiModel: "",
    geminiBaseUrl: "",
    claudeModel: "",
    claudeBaseUrl: "",
    keys: {},
  };
}

export function resolveDataDir(argv = process.argv, env = process.env) {
  for (const arg of argv) {
    if (typeof arg === "string" && arg.startsWith("--data-dir=")) {
      const val = arg.slice("--data-dir=".length).trim();
      if (val && !val.includes("${")) return path.resolve(val);
    }
  }
  const envDir = String(env.AGY_FREE_SEARCH_DATA_DIR ?? env.MCP_HOME ?? "").trim();
  if (envDir && !envDir.includes("${")) return path.resolve(envDir);
  return path.join(os.homedir(), ".gemini", "antigravity", "plugin_data", "agy-free-search");
}

function normalizeStringArray(value, filterFn = null) {
  if (!Array.isArray(value)) return [];
  const out = [];
  const seen = new Set();
  for (const item of value) {
    const s = String(item ?? "").trim();
    if (!s || seen.has(s)) continue;
    if (filterFn && !filterFn(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

const isEngine = (id) => ALL_ENGINES.includes(id);

export function normalizeConfig(raw = {}) {
  const base = defaultConfig();
  const src = raw && typeof raw === "object" ? raw : {};

  const providerRaw = String(src.provider ?? "").trim().toLowerCase();
  const provider =
    providerRaw === "" || providerRaw === "auto" || providerRaw === "multi" || isEngine(providerRaw)
      ? providerRaw
      : base.provider;

  const allowed = normalizeStringArray(src.allowedEngines, isEngine);
  const allowedEngines = allowed.length > 0 ? allowed : [...base.allowedEngines];

  const engOrderRaw = normalizeStringArray(src.engineOrder, isEngine);
  const engOrderSet = new Set(engOrderRaw);
  const engineOrder =
    engOrderRaw.length > 0
      ? [...engOrderRaw, ...PICKER_ENGINE_ORDER.filter((id) => !engOrderSet.has(id)), ...ALL_ENGINES.filter((id) => !engOrderSet.has(id) && !PICKER_ENGINE_ORDER.includes(id))]
      : [...base.engineOrder];

  const orderRaw = normalizeStringArray(src.fallbackOrder, isEngine);
  const orderSet = new Set(orderRaw);
  const fallbackOrder =
    orderRaw.length > 0
      ? [...orderRaw, ...FALLBACK_CATALOG.filter((id) => !orderSet.has(id))]
      : [...FALLBACK_CATALOG];

  const chainRaw = normalizeStringArray(src.chainEnabled, isEngine);
  const chainEnabled = Array.isArray(src.chainEnabled)
    ? chainRaw
    : [...DEFAULT_CHAIN_ENABLED];

  const fallbackOn = Array.isArray(src.fallbackOn)
    ? normalizeStringArray(src.fallbackOn, (c) => FAILURE_CLASSES.includes(c))
    : [...FAILURE_CLASSES];

  const zhRaw = normalizeStringArray(src.zhPool, isEngine);
  const zhPool = zhRaw.length > 0 ? zhRaw : [...DEFAULT_ZH_POOL];

  const enRaw = normalizeStringArray(src.enPool, isEngine);
  const enPool = enRaw.length > 0 ? enRaw : [...DEFAULT_EN_POOL];

  const poolPolicy = ["off", "auto", "multi"].includes(String(src.poolPolicy ?? "").toLowerCase())
    ? String(src.poolPolicy).toLowerCase()
    : "off";

  const safeSearch = ["off", "moderate", "strict"].includes(String(src.safeSearch ?? "").toLowerCase())
    ? String(src.safeSearch).toLowerCase()
    : "off";

  const uiLang = ["auto", "zh", "en"].includes(String(src.uiLang ?? "").toLowerCase())
    ? String(src.uiLang).toLowerCase()
    : "auto";

  const lang = ["zh", "en", "ja"].includes(String(src.lang ?? "").toLowerCase())
    ? String(src.lang).toLowerCase()
    : "zh";

  const keys = {};
  if (src.keys && typeof src.keys === "object") {
    for (const envName of ALL_KEY_ENV_NAMES) {
      if (typeof src.keys[envName] === "string" && src.keys[envName].trim() !== "") {
        keys[envName] = src.keys[envName].trim();
      }
    }
  }

  return {
    ...base,
    provider,
    allowedEngines,
    engineOrder,
    fallbackOrder,
    chainEnabled,
    fallbackOn,
    zhPool,
    enPool,
    poolPolicy,
    keylessFirst: src.keylessFirst !== false,
    multiMaxEngines: clampInt(src.multiMaxEngines, 0, 20, 0),
    multiMinSources: clampInt(src.multiMinSources, 1, 10, 1),
    multiMaxResults: clampInt(src.multiMaxResults, 1, 100, 20),
    cache: src.cache !== false,
    cacheTtl: clampNum(src.cacheTtl, 0, 5, 5),
    safeSearch,
    lang,
    uiLang,
    bingMarket: String(src.bingMarket ?? base.bingMarket).trim(),
    blockedDomains: normalizeStringArray(src.blockedDomains).map((d) => d.toLowerCase()),
    allowFakeIpCidrs: normalizeStringArray(src.allowFakeIpCidrs),
    browserFetch: src.browserFetch !== false,
    browserPath: String(src.browserPath ?? "").trim(),
    fetchPrefer: src.fetchPrefer === "firecrawl" ? "firecrawl" : "exa",
    searchProxy: String(src.searchProxy ?? "").trim(),
    fetchProxy: String(src.fetchProxy ?? "").trim(),
    fetchUsesSearchProxy: src.fetchUsesSearchProxy === true,
    searxngInstances: normalizeStringArray(src.searxngInstances),
    degoogInstances: normalizeStringArray(src.degoogInstances),
    googleCseId: String(src.googleCseId ?? "").trim(),
    metasoScope: ["webpage", "document", "scholar"].includes(String(src.metasoScope ?? ""))
      ? String(src.metasoScope)
      : "webpage",
    yandexFolderId: String(src.yandexFolderId ?? "").trim(),
    yandexSearchType: String(src.yandexSearchType ?? "auto").trim() || "auto",
    yuanbaoMode: clampInt(src.yuanbaoMode, 0, 2, 0),
    yuanbaoSite: String(src.yuanbaoSite ?? "").trim(),
    zhipuSearchEngine: String(src.zhipuSearchEngine ?? "search_std").trim() || "search_std",
    perplexityBaseUrl: String(src.perplexityBaseUrl ?? "").trim(),
    perplexityModel: String(src.perplexityModel ?? "").trim(),
    tavilyBaseUrl: String(src.tavilyBaseUrl ?? "").trim(),
    deepseekToolsBaseUrl: String(src.deepseekToolsBaseUrl ?? "").trim(),
    deepseekFetchBaseUrl: String(src.deepseekFetchBaseUrl ?? "").trim(),
    snippetMaxChars: clampInt(src.snippetMaxChars, 0, 5000, 600),
    snippetBudgetChars: clampInt(src.snippetBudgetChars, 0, 50000, 0),
    deepseekToolsMinScore: clampNum(src.deepseekToolsMinScore, 0, 100, 0),
    openaiModel: String(src.openaiModel ?? "").trim(),
    openaiBaseUrl: String(src.openaiBaseUrl ?? "").trim(),
    geminiModel: String(src.geminiModel ?? "").trim(),
    geminiBaseUrl: String(src.geminiBaseUrl ?? "").trim(),
    claudeModel: String(src.claudeModel ?? "").trim(),
    claudeBaseUrl: String(src.claudeBaseUrl ?? "").trim(),
    keys,
  };
}

function clampInt(value, min, max, fallback) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

function clampNum(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

export function maskSecret(secret) {
  const keys = splitApiKeys(secret);
  if (keys.length === 0) return "";
  const first = keys[0];
  const tail = first.length > 4 ? first.slice(-4) : "****";
  const head = first.length > 8 ? first.slice(0, 3) : "";
  const masked = `${head}***${tail}`;
  return keys.length > 1 ? `${masked} (+${keys.length - 1})` : masked;
}

export function createConfigStore({ dataDir = resolveDataDir(), env = process.env } = {}) {
  const configPath = path.join(dataDir, "config.json");
  let cached = null;
  let cachedMtimeMs = -1;

  const load = () => {
    try {
      const st = fs.statSync(configPath);
      if (cached !== null && st.mtimeMs === cachedMtimeMs) return cached;
      const raw = fs.readFileSync(configPath, "utf8");
      cached = normalizeConfig(JSON.parse(raw));
      cachedMtimeMs = st.mtimeMs;
    } catch {
      if (cached === null || cachedMtimeMs !== -1) {
        cached = defaultConfig();
        cachedMtimeMs = -1;
      }
    }
    return cached;
  };

  const persist = (cfg) => {
    fs.mkdirSync(dataDir, { recursive: true });
    const temp = `${configPath}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(cfg, null, 2), "utf8");
    fs.renameSync(temp, configPath);
    cached = cfg;
    try {
      cachedMtimeMs = fs.statSync(configPath).mtimeMs;
    } catch {
      cachedMtimeMs = Date.now();
    }
    return cfg;
  };

  const get = () => load();

  const update = (patch = {}) => {
    const prev = load();
    const nextRaw = { ...prev, ...patch };
    if (patch.keys && typeof patch.keys === "object") {
      const mergedKeys = { ...prev.keys };
      for (const envName of ALL_KEY_ENV_NAMES) {
        if (!Object.hasOwn(patch.keys, envName)) continue;
        const val = patch.keys[envName];
        if (val === null || val === "") {
          delete mergedKeys[envName];
        } else if (typeof val === "string") {
          mergedKeys[envName] = val.trim();
        }
      }
      nextRaw.keys = mergedKeys;
    }
    const normalized = normalizeConfig(nextRaw);
    return persist(normalized);
  };

  const reset = () => persist(defaultConfig());

  const rawKeyString = (envName) => {
    const cfg = load();
    const fromCfg = String(cfg.keys?.[envName] ?? "").trim();
    if (fromCfg) return fromCfg;
    return String(env[envName] ?? "").trim();
  };

  const keyStatus = () => {
    const cfg = load();
    const status = {};
    for (const envName of ALL_KEY_ENV_NAMES) {
      const fromCfg = String(cfg.keys?.[envName] ?? "").trim();
      const fromEnv = String(env[envName] ?? "").trim();
      if (fromCfg) {
        status[envName] = {
          configured: true,
          source: "config",
          count: splitApiKeys(fromCfg).length,
          preview: maskSecret(fromCfg),
        };
      } else if (fromEnv) {
        status[envName] = {
          configured: true,
          source: "env",
          count: splitApiKeys(fromEnv).length,
          preview: maskSecret(fromEnv),
        };
      } else {
        status[envName] = { configured: false, source: "none", count: 0, preview: "" };
      }
    }
    return status;
  };

  const publicConfig = () => {
    const cfg = load();
    const { keys: _omitted, ...safe } = cfg;
    return {
      ...safe,
      keyStatus: keyStatus(),
    };
  };

  return {
    dataDir,
    configPath,
    get,
    update,
    reset,
    rawKeyString,
    keyStatus,
    publicConfig,
  };
}
