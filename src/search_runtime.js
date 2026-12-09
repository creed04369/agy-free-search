import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import {
  ALL_ENGINES,
  EXPLICIT_ONLY_ENGINES,
  TIME_ENGINES,
  MODES,
  FALLBACK_CATALOG,
  PICKER_ENGINE_ORDER,
  buildCatalogList,
  engineLabel,
} from "./engine_catalog.js";
import {
  DEFAULT_EN_POOL,
  DEFAULT_ZH_POOL,
  FAILURE_CLASSES,
} from "./config_store.js";
import {
  configureCacheDir,
  closeCache,
  put as cachePagePut,
  search as cachePageSearch,
} from "../lib/cache.js";
import {
  createCooldownStore,
  cooldownDelayFor,
  keyCooldownId,
  SHORT_COOLDOWN_MS,
  DEFAULT_QUOTA_COOLDOWN_MS,
} from "../lib/cooldown.js";
import { createEngineRuntime, ENGINE_CONCURRENCY_LIMIT, SERP_CONCURRENCY_LIMIT } from "../lib/engine_runtime.js";
import { classifyIntent, preferForIntent } from "../lib/intent.js";
import { dedupeNearDuplicates } from "../lib/dedupe.js";
import { setActiveBlockedDomains, getActiveBlockedDomains, isDomainBlocked, applyBlockedFilterToResult } from "../lib/domain_filter.js";
import { selectEngines, planTopUp, resolveMinSources, describeTarget, credentialRequirement, partitionByCredentials, rankMergedResults, domainOf, REQUIRED_CREDENTIALS } from "../lib/multi_policy.js";
import { stripLoneSurrogates, sanitizeSources, sanitizeSearchResult, sanitizeError } from "../lib/safe_text.js";
import { rememberSecret, redactSecrets, environmentSecrets } from "../lib/redact.js";
import { normalizeUrlForDedupe } from "../lib/url_norm.js";
import { assessUncertainty } from "../lib/search_quality.js";
import { assessEvidenceQuality } from "../lib/quality.js";
import { buildDoctorReport, formatDuration } from "../lib/doctor.js";
import { createFetchProvider } from "../lib/fetch_provider.js";
import { setActiveSearchProxy, setSearchProxyResolver } from "../lib/proxy_fetch.js";
import { setConfiguredFetchProxy } from "../lib/proxy.js";
import { ENGINES as DOMAIN_ENGINES } from "../lib/domain_engines.js";
import { PLATFORMS, searchPlatform, searchBingVideos, searchDdgVideos } from "../lib/platform_engines.js";
import { fetchWeather, formatWeather } from "../lib/weather.js";
import { searchAgy, agyAvailable } from "../lib/agy.js";
import { SERP_FAMILY, searchSerpEngine } from "../lib/serp_engines.js";
import {
  parseTimeRange,
  cleanSnippet,
  snippetCap,
  splitApiKeys,
  isFirecrawlKeylessBlocked,
  acceptLanguageFor,
  setActiveAcceptLanguage,
  searchLanguage,
  configLanguage,
  outputLanguage,
  setActiveOutputLanguage,
} from "../lib/engines/shared.js";
import { searchDdgHtml } from "../lib/engines/ddg.js";
import { searchDdgLite } from "../lib/engines/ddg-lite.js";
import { searchBing } from "../lib/engines/bing.js";
import { searchSearxng } from "../lib/engines/searxng.js";
import { searchDegoog } from "../lib/engines/degoog.js";
import { searchAnysearch } from "../lib/engines/anysearch.js";
import { searchExa, searchExaMCP } from "../lib/engines/exa.js";
import { searchTavily } from "../lib/engines/tavily.js";
import { searchFirecrawl } from "../lib/engines/firecrawl.js";
import { searchParallel, searchParallelMCP } from "../lib/engines/parallel.js";
import { searchBrave } from "../lib/engines/brave.js";
import { searchZhipu } from "../lib/engines/zhipu.js";
import { searchKeenable } from "../lib/engines/keenable.js";
import { searchPerplexity } from "../lib/engines/perplexity.js";
import { searchDeepSeekOfficial } from "../lib/engines/deepseek-official.js";
import { searchDeepSeekTools } from "../lib/engines/deepseek-tools.js";
import { searchSerpbase } from "../lib/engines/serpbase.js";
import { searchSerper } from "../lib/engines/serper.js";
import { searchSerply } from "../lib/engines/serply.js";
import { searchOutcrawl } from "../lib/engines/outcrawl.js";
import { searchGoogle } from "../lib/engines/google.js";
import { searchMetaso } from "../lib/engines/metaso.js";
import { searchYandex } from "../lib/engines/yandex.js";
import { searchYuanbao } from "../lib/engines/yuanbao.js";
import { searchSpecStream } from "../lib/engines/specstream.js";
import { searchTapline } from "../lib/engines/tapline.js";
import { searchYoucom } from "../lib/engines/you.js";
import { searchTinyfish } from "../lib/engines/tinyfish.js";
import { searchJina } from "../lib/engines/jina.js";
import { searchBaidu } from "../lib/engines/baidu.js";
import { searchKimi } from "../lib/engines/kimi.js";
import { searchAliyun } from "../lib/engines/aliyun.js";
import { searchDoubao } from "../lib/engines/doubao.js";
import { searchZhihuGlobal } from "../lib/engines/zhihu_global.js";
import { searchZhihuSite } from "../lib/engines/zhihu_site.js";
import { searchOpenai } from "../lib/engines/openai.js";
import { searchGemini } from "../lib/engines/gemini.js";
import { searchClaude } from "../lib/engines/claude.js";

const SEARCH_BUDGET_MS = 30_000;
const CACHE_MAX_ENTRIES = 50;
const GEO_SOURCES = [
  { url: "https://www.cloudflare.com/cdn-cgi/trace", pick: (text) => /(?:^|\n)loc=([A-Z]{2})/.exec(text)?.[1] },
  { url: "https://api.ip.sb/geoip", pick: (text) => JSON.parse(text).country_code },
  { url: "https://ipinfo.io/json", pick: (text) => JSON.parse(text).country },
];

const FAILURE_CLASS_LABELS = {
  quota: "is out of quota",
  auth: "is misconfigured (API key rejected)",
  "bot-wall": "is rate-limited (anti-bot)",
  transient: "failed (transient)",
  "invalid-response": "returned an invalid response",
  cooldown: "is cooling down",
  unknown: "unavailable or failed",
};

class EngineSkip extends Error {
  constructor(message, preferredMessage = message) {
    super(message);
    this.preferredMessage = preferredMessage;
  }
}

export function classifyFailure(error) {
  const message = error instanceof Error ? error.message : String(error);
  const m = message.toLowerCase();
  const rateLimited = /\b429\b|rate limit|too many requests|overloaded|slow down/.test(m);
  if (/no_more_credits|quota\/billing|quota exceeded|out of quota|free quota exhausted|daily free quota|quota[^.\n]{0,64}exceed|insufficient (credits|balance|quota)|\bbudget\b|\b402\b|payment required/.test(m)) {
    return { class: "quota", message };
  }
  if (/api key is invalid|invalid api key|key is invalid|invalid.*key.*\(http (401|403)\)|unauthorized|\b401\b|\b403\b|not configured|requires [a-z0-9_]+_api_key/.test(m)) {
    return { class: "auth", message };
  }
  if (/anti-bot|captcha|unusual traffic|robot check|rate-limited right now|bot wall|bot-wall/.test(m)) {
    return { class: "bot-wall", message };
  }
  if (rateLimited || /http 5\d\d|timeout|timed out|aborted|abort|fetch failed|econn|network|socket/.test(m)) {
    return { class: "transient", message, rateLimited };
  }
  if (/invalid json|unexpected|parse|empty response|returned 0 results|schema|missing .*field|malformed/.test(m)) {
    return { class: "invalid-response", message };
  }
  return { class: "unknown", message };
}

const isCjkQuery = (query) => /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(String(query ?? ""));

export function createSearchRuntime({ configStore, version = "1.0.0", fetchImpl = fetch } = {}) {
  configureCacheDir(configStore.dataDir);
  const cooldowns = createCooldownStore({
    statePath: path.join(configStore.dataDir, "cooldowns.json"),
  });
  const engineRuntime = createEngineRuntime();
  const searchCache = new Map();
  const keyRings = new Map();
  const keylessRestUntil = new Map();
  const keylessTier = new AsyncLocalStorage();
  let autoDefaultProvider = "bing";
  let autoDefaultPromise = null;

  setSearchProxyResolver(() => configStore.get().searchProxy);

  const resolveAutoDefault = async (force = false) => {
    const override = String(process.env.AGY_FREE_SEARCH_DEFAULT ?? process.env.DSH_FREE_SEARCH_DEFAULT ?? "").trim().toLowerCase();
    if (override === "bing" || override === "parallel") {
      autoDefaultProvider = override;
      return override;
    }
    if (autoDefaultPromise && !force) return autoDefaultPromise;
    autoDefaultPromise = (async () => {
      for (const source of GEO_SOURCES) {
        try {
          const response = await fetchImpl(source.url, {
            signal: AbortSignal.timeout(1500),
            headers: { accept: "application/json, text/plain, */*" },
          });
          if (!response.ok) continue;
          const text = await response.text();
          let country = "";
          try {
            country = source.pick(text) ?? "";
          } catch {
            country = "";
          }
          if (typeof country === "string" && country.trim()) {
            autoDefaultProvider = country.trim().toUpperCase() === "CN" ? "bing" : "parallel";
            return autoDefaultProvider;
          }
        } catch {
          // try next geo endpoint
        }
      }
      autoDefaultProvider = "bing";
      return autoDefaultProvider;
    })();
    return autoDefaultPromise;
  };

  // Warm geo default asynchronously without blocking startup
  void resolveAutoDefault();

  const resolveKey = (envName, peek = false) => {
    if (keylessTier.getStore() === true) return "";
    const raw = configStore.rawKeyString(envName);
    if (!raw) {
      keyRings.delete(envName);
      return "";
    }
    const keys = splitApiKeys(raw);
    if (keys.length === 0) return "";
    for (const k of keys) rememberSecret(k);

    let ring = keyRings.get(envName);
    if (!ring || ring.raw !== raw) {
      ring = { raw, keys, index: 0, lastKey: "" };
      keyRings.set(envName, ring);
    }
    for (let i = 0; i < ring.keys.length; i += 1) {
      const idx = (ring.index + i) % ring.keys.length;
      const candidate = ring.keys[idx];
      if (cooldowns.isCooling(keyCooldownId(envName, candidate))) continue;
      if (!peek) {
        ring.lastKey = candidate;
        if (ring.keys.length > 1) ring.index = (idx + 1) % ring.keys.length;
      }
      return candidate;
    }
    return "";
  };

  const resolveKeyPair = (primaryEnv, fallbackEnv, peek = false) => {
    return resolveKey(primaryEnv, peek) || (fallbackEnv ? resolveKey(fallbackEnv, peek) : "");
  };

  const requireKey = (envName, label, hint = "") => {
    const key = resolveKey(envName);
    if (!key) throw new EngineSkip(`${label} requires ${envName}${hint}`, `${envName} is not configured`);
    return key;
  };

  const coolKeysForEngine = (engine, failureClass, message, rateLimited) => {
    const descs = credentialRequirement(engine);
    if (!descs) return false;
    const shouldCoolKey = failureClass === "auth" || failureClass === "quota" || Boolean(rateLimited);
    let anyUsable = false;
    for (const d of descs) {
      const ring = keyRings.get(d.env);
      if (!ring) continue;
      if (shouldCoolKey && ring.lastKey) {
        const delay = cooldownDelayFor(failureClass, message) ?? (rateLimited ? SHORT_COOLDOWN_MS : null);
        if (delay !== null) {
          cooldowns.set(keyCooldownId(d.env, ring.lastKey), delay, { reason: message, cls: failureClass });
        }
      }
      if (ring.keys.some((k) => !cooldowns.isCooling(keyCooldownId(d.env, k)))) {
        anyUsable = true;
      }
    }
    return anyUsable;
  };

  const maxKeyRingLength = () => {
    let max = 1;
    for (const ring of keyRings.values()) {
      if (ring.keys.length > max) max = ring.keys.length;
    }
    return max;
  };

  const effectiveEnabledChain = (cfg) => {
    const allowed = new Set(cfg.allowedEngines);
    const onChain = new Set(cfg.chainEnabled);
    return cfg.fallbackOrder.filter((id) => allowed.has(id) && onChain.has(id));
  };

  const routeAutoEngines = (query, timeRange, cfg) => {
    const enabled = effectiveEnabledChain(cfg);
    const enabledSet = new Set(enabled);
    const allowBilled = cfg.poolPolicy !== "off";
    const rawPool = isCjkQuery(query) ? cfg.zhPool : cfg.enPool;
    const pool = rawPool.filter(
      (id) => enabledSet.has(id) && (allowBilled || !EXPLICIT_ONLY_ENGINES.includes(id))
    );
    const orderedHead = preferForIntent(pool, classifyIntent(query));
    let ordered;
    if (timeRange) {
      const timeHead = orderedHead.filter((id) => TIME_ENGINES.includes(id));
      const timeOthers = enabled.filter((id) => TIME_ENGINES.includes(id) && !orderedHead.includes(id));
      const nonTimeHead = orderedHead.filter((id) => !TIME_ENGINES.includes(id));
      ordered = [...timeHead, ...timeOthers, ...nonTimeHead];
    } else {
      ordered = [...orderedHead];
    }
    const remaining = enabled.filter((id) => !ordered.includes(id));
    return [...ordered, ...remaining];
  };

  const engineRunners = {
    ddg: ({ query, maxResults, cfg, timeRange, signal }) =>
      searchDdgHtml(query, maxResults, { ...cfg, timeRange }, signal),
    "ddg-lite": ({ query, maxResults, cfg, timeRange, signal }) =>
      searchDdgLite(query, maxResults, { ...cfg, timeRange }, signal),
    bing: ({ query, maxResults, cfg, signal }) => searchBing(query, maxResults, cfg, signal),
    searxng: ({ query, maxResults, cfg, timeRange, signal }) =>
      searchSearxng(
        query,
        maxResults,
        { ...cfg, timeRange, searxngBearerToken: resolveKey("SEARXNG_BEARER_TOKEN") },
        signal
      ),
    degoog: ({ query, maxResults, cfg, timeRange, signal }) =>
      searchDegoog(
        query,
        maxResults,
        {
          ...cfg,
          timeRange,
          lang: searchLanguage(configLanguage(cfg)),
          degoogApiKey: resolveKey("DEGOOG_API_KEY"),
        },
        signal
      ),
    anysearch: ({ query, maxResults, signal }) =>
      searchAnysearch(query, maxResults, signal, resolveKey("ANYSEARCH_API_KEY")),
    exa: ({ query, maxResults, timeRange, signal }) => {
      const key = resolveKey("EXA_API_KEY");
      return key ? searchExa(query, maxResults, key, timeRange, signal) : searchExaMCP(query, maxResults, signal);
    },
    tavily: ({ query, maxResults, cfg, timeRange, signal }) =>
      searchTavily(query, maxResults, resolveKey("TAVILY_API_KEY"), timeRange, signal, cfg.tavilyBaseUrl),
    keenable: ({ query, maxResults, timeRange, signal }) =>
      searchKeenable(query, maxResults, resolveKey("KEENABLE_API_KEY"), timeRange, signal),
    firecrawl: ({ query, maxResults, timeRange, signal }) => {
      const key = resolveKey("FIRECRAWL_API_KEY");
      if (!key && isFirecrawlKeylessBlocked()) {
        throw new Error(
          "Firecrawl keyless tier is blocked from this network (VPN/proxy egress, remembered for 6h) — configure FIRECRAWL_API_KEY or use another engine"
        );
      }
      return searchFirecrawl(query, maxResults, key, timeRange, signal);
    },
    parallel: ({ query, maxResults, timeRange, signal }) => {
      const key = resolveKey("PARALLEL_API_KEY");
      return key
        ? searchParallel(query, maxResults, key, timeRange, signal)
        : searchParallelMCP(query, maxResults, timeRange, signal);
    },
    you: ({ query, maxResults, signal }) =>
      searchYoucom(query, maxResults, resolveKeyPair("YDC_API_KEY", "YOUCOM_API_KEY"), signal),
    brave: ({ query, maxResults, timeRange, signal }) =>
      searchBrave(query, maxResults, requireKey("BRAVE_API_KEY", "Brave"), timeRange, signal),
    zhipu: ({ query, maxResults, cfg, timeRange, signal }) =>
      searchZhipu(query, maxResults, requireKey("ZHIPU_API_KEY", "Zhipu"), timeRange, signal, cfg.zhipuSearchEngine),
    perplexity: ({ query, maxResults, cfg, signal }) => {
      const baseUrl = String(cfg.perplexityBaseUrl ?? "").trim();
      const key = baseUrl ? resolveKey("PERPLEXITY_API_KEY") : requireKey("PERPLEXITY_API_KEY", "Perplexity");
      return searchPerplexity(query, maxResults, key, { baseUrl, model: cfg.perplexityModel }, signal);
    },
    "deepseek-official": ({ query, maxResults, signal }) =>
      searchDeepSeekOfficial(query, maxResults, requireKey("DEEPSEEK_API_KEY", "DeepSeek"), signal),
    "deepseek-tools": ({ query, maxResults, cfg, rawTimeRange, signal }) => {
      const key = resolveKey("DEEPSEEK_TOOLS_API_KEY") || requireKey("DEEPSEEK_API_KEY", "DeepSeek");
      return searchDeepSeekTools(
        query,
        maxResults,
        key,
        rawTimeRange,
        signal,
        cfg.deepseekToolsBaseUrl,
        cfg.snippetMaxChars,
        cfg.snippetBudgetChars,
        cfg.deepseekToolsMinScore
      );
    },
    serpbase: ({ query, maxResults, cfg, signal }) =>
      searchSerpbase(query, maxResults, requireKey("SERPBASE_API_KEY", "SerpBase"), cfg, signal),
    serper: ({ query, maxResults, cfg, timeRange, signal }) =>
      searchSerper(query, maxResults, requireKey("SERPER_API_KEY", "Serper"), { ...cfg, timeRange }, signal),
    serply: ({ query, maxResults, cfg, signal }) =>
      searchSerply(query, maxResults, requireKey("SERPLY_API_KEY", "Serply"), cfg, signal),
    outcrawl: ({ query, maxResults, signal }) =>
      searchOutcrawl(query, maxResults, requireKey("OUTCRAWL_API_KEY", "Outcrawl"), signal),
    google: ({ query, maxResults, cfg, timeRange, signal }) => {
      const key = requireKey("GOOGLE_CSE_API_KEY", "Google");
      if (!cfg.googleCseId) {
        throw new EngineSkip("Google Custom Search requires googleCseId", "googleCseId is not configured");
      }
      return searchGoogle(
        query,
        maxResults,
        key,
        cfg.googleCseId,
        timeRange,
        { lang: searchLanguage(configLanguage(cfg)), safeSearch: cfg.safeSearch },
        signal
      );
    },
    metaso: ({ query, maxResults, cfg, timeRange, signal }) =>
      searchMetaso(query, maxResults, requireKey("METASO_API_KEY", "Metaso"), cfg.metasoScope, timeRange, signal),
    yandex: ({ query, maxResults, cfg, timeRange, signal }) => {
      const key = requireKey("YANDEX_API_KEY", "Yandex");
      if (!cfg.yandexFolderId) {
        throw new EngineSkip("Yandex requires yandexFolderId", "yandexFolderId is not configured");
      }
      return searchYandex(
        query,
        maxResults,
        key,
        cfg.yandexFolderId,
        { searchType: cfg.yandexSearchType, lang: searchLanguage(configLanguage(cfg)), safeSearch: cfg.safeSearch },
        timeRange,
        signal
      );
    },
    yuanbao: ({ query, maxResults, cfg, timeRange, signal }) =>
      searchYuanbao(
        query,
        maxResults,
        requireKey("TENCENTCLOUD_WSA_APIKEY", "Yuanbao"),
        { mode: cfg.yuanbaoMode, site: cfg.yuanbaoSite },
        timeRange,
        signal
      ),
    specstream: ({ query, maxResults, signal }) =>
      searchSpecStream(query, maxResults, requireKey("SPECSTREAM_API_KEY", "SpecStream"), signal),
    tapline: ({ query, maxResults, timeRange, signal }) =>
      searchTapline(query, maxResults, requireKey("TAPLINE_API_KEY", "Tapline"), timeRange, signal),
    tinyfish: ({ query, maxResults, timeRange, signal }) =>
      searchTinyfish(query, maxResults, requireKey("TINYFISH_API_KEY", "TinyFish"), timeRange, signal),
    jina: ({ query, maxResults, signal }) =>
      searchJina(query, maxResults, requireKey("JINA_API_KEY", "Jina"), signal),
    baidu: ({ query, maxResults, timeRange, signal }) =>
      searchBaidu(query, maxResults, requireKey("BAIDU_API_KEY", "Baidu"), timeRange, signal),
    kimi: ({ query, maxResults, timeRange, signal }) =>
      searchKimi(query, maxResults, requireKey("MOONSHOT_API_KEY", "Kimi"), timeRange, signal),
    aliyun: ({ query, maxResults, timeRange, signal }) =>
      searchAliyun(query, maxResults, requireKey("DASHSCOPE_API_KEY", "Aliyun"), timeRange, signal),
    doubao: ({ query, maxResults, timeRange, signal }) =>
      searchDoubao(query, maxResults, requireKey("DOUBAO_SEARCH_API_KEY", "Doubao"), timeRange, signal),
    zhihu_global: ({ query, maxResults, timeRange, signal }) =>
      searchZhihuGlobal(query, maxResults, requireKey("ZHIHU_API_KEY", "Zhihu"), timeRange, signal),
    zhihu_site: ({ query, maxResults, signal }) =>
      searchZhihuSite(query, maxResults, requireKey("ZHIHU_API_KEY", "Zhihu"), signal),
    openai: ({ query, maxResults, cfg, signal }) =>
      searchOpenai(query, maxResults, requireKey("OPENAI_API_KEY", "OpenAI"), cfg, signal),
    gemini: ({ query, maxResults, cfg, signal }) =>
      searchGemini(query, maxResults, requireKeyPair("GEMINI_API_KEY", "GOOGLE_API_KEY", "Gemini"), cfg, signal),
    claude: ({ query, maxResults, cfg, signal }) =>
      searchClaude(query, maxResults, requireKey("ANTHROPIC_API_KEY", "Claude"), cfg, signal),
    agy: ({ query, maxResults, signal }) => {
      if (!agyAvailable()) {
        throw new EngineSkip("Antigravity CLI (agy) is not installed", "agy CLI is not installed");
      }
      return searchAgy(query, maxResults, { signal });
    },
  };

  for (const id of SERP_FAMILY) {
    engineRunners[id] = ({ query, maxResults, timeRange, signal }) =>
      searchSerpEngine(id, query, { maxResults, timeRange, signal });
  }

  // Wrap optional-key engines with keylessFirst when enabled
  const optionalKeyProbes = {
    exa: () => resolveKey("EXA_API_KEY", true),
    tavily: () => resolveKey("TAVILY_API_KEY", true),
    keenable: () => resolveKey("KEENABLE_API_KEY", true),
    firecrawl: () => resolveKey("FIRECRAWL_API_KEY", true),
    parallel: () => resolveKey("PARALLEL_API_KEY", true),
    anysearch: () => resolveKey("ANYSEARCH_API_KEY", true),
    you: () => resolveKeyPair("YDC_API_KEY", "YOUCOM_API_KEY", true),
  };
  const KEYLESS_RETRY = new Set(["quota", "auth", "bot-wall", "transient"]);
  for (const id of Object.keys(optionalKeyProbes)) {
    const baseRunner = engineRunners[id];
    const probe = optionalKeyProbes[id];
    engineRunners[id] = async (args) => {
      if (args.cfg?.keylessFirst !== true || (keylessRestUntil.get(id) ?? 0) > Date.now() || !probe()) {
        return baseRunner(args);
      }
      try {
        return await keylessTier.run(true, () => baseRunner(args));
      } catch (error) {
        const failure = classifyFailure(error);
        const blocked = id === "firecrawl" && isFirecrawlKeylessBlocked();
        if (!blocked && !KEYLESS_RETRY.has(failure.class)) throw error;
        const rest = Math.min(cooldownDelayFor(failure.class, failure.message) ?? SHORT_COOLDOWN_MS, DEFAULT_QUOTA_COOLDOWN_MS);
        keylessRestUntil.set(id, Date.now() + rest);
        return baseRunner(args);
      }
    };
  }

  const engineConcurrency = (id) => (SERP_FAMILY.has(id) ? SERP_CONCURRENCY_LIMIT : ENGINE_CONCURRENCY_LIMIT);

  const runSingleEngine = async (engine, query, maxResults, rawTimeRange, signal) => {
    const cfg = configStore.get();
    const runner = engineRunners[engine];
    if (!runner) throw new Error(`unknown engine "${engine}"`);
    const timeRange = parseTimeRange(rawTimeRange);
    const startedAt = Date.now();
    try {
      const res = await engineRuntime.run(
        engine,
        engineConcurrency(engine),
        () => runner({ query, maxResults, cfg, timeRange, rawTimeRange, signal }),
        { signal }
      );
      engineRuntime.record(engine, { ms: Date.now() - startedAt, sources: res.sources?.length ?? 0 });
      return res;
    } catch (error) {
      if (!(error instanceof EngineSkip)) {
        engineRuntime.record(engine, { ms: Date.now() - startedAt, error: classifyFailure(error) });
      }
      throw error;
    }
  };

  const applyEnvContext = (cfg, overrides = {}) => {
    setActiveBlockedDomains(cfg.blockedDomains);
    setActiveSearchProxy(cfg.searchProxy);
    setConfiguredFetchProxy(cfg.fetchProxy || (cfg.fetchUsesSearchProxy ? cfg.searchProxy : ""));
    const effectiveCfg = overrides.safeSearch ? { ...cfg, safeSearch: overrides.safeSearch } : cfg;
    setActiveAcceptLanguage(acceptLanguageFor(effectiveCfg));
    setActiveOutputLanguage(outputLanguage(configLanguage(effectiveCfg)));
    return effectiveCfg;
  };

  const searchOnce = async (request, signal) => {
    const query = String(request?.query ?? "").trim();
    if (!query) throw new Error("query is required");
    const baseCfg = configStore.get();
    const cfg = applyEnvContext(baseCfg, { safeSearch: request?.safe_search });
    const maxResults = Math.min(Math.max(Math.floor(Number(request?.max_results ?? request?.maxResults) || 8), 1), 20);
    const rawTimeRange = request?.time_range ?? request?.timeRange;
    const timeRange = parseTimeRange(rawTimeRange);
    const timeRangeLabel = typeof rawTimeRange === "string" ? rawTimeRange : String(timeRange?.days ?? timeRange?.after ?? "");

    await resolveAutoDefault();
    const explicitEngine = String(request?.engine ?? "").trim().toLowerCase();
    const preferred =
      explicitEngine && (explicitEngine === "auto" || explicitEngine === "multi" || ALL_ENGINES.includes(explicitEngine))
        ? explicitEngine
        : cfg.provider || autoDefaultProvider;

    const cacheTtlMs = Math.min(Math.max(Number(cfg.cacheTtl) || 0, 0), 5) * 60 * 1000;
    const cacheEnabled = cfg.cache !== false && cacheTtlMs > 0;
    const cacheKey = cacheEnabled
      ? JSON.stringify([query, maxResults, timeRangeLabel, preferred, cfg.safeSearch, cfg.allowedEngines, cfg.chainEnabled, cfg.fallbackOrder, cfg.blockedDomains, cfg.zhPool, cfg.enPool, cfg.poolPolicy])
      : null;
    if (cacheKey !== null) {
      const hit = searchCache.get(cacheKey);
      if (hit && hit.expiresAt > Date.now()) {
        searchCache.delete(cacheKey);
        searchCache.set(cacheKey, hit);
        return { ...applyBlockedFilterToResult({ ...hit.value, sources: hit.value.sources?.slice() }), _cache: "hit" };
      }
      if (hit) searchCache.delete(cacheKey);
    }

    let multiFailure = null;
    if (preferred === "multi") {
      try {
        const multi = await multiSearch({
          query,
          max_results: Math.min(maxResults, cfg.multiMaxResults),
          time_range: rawTimeRange,
        });
        const cached = {
          engine: "multi",
          provider: "multi",
          sources: multi.sources,
          content: multi.note || "",
          truncated: false,
        };
        if (cacheKey !== null) {
          searchCache.set(cacheKey, { value: cached, expiresAt: Date.now() + cacheTtlMs });
          if (searchCache.size > CACHE_MAX_ENTRIES) searchCache.delete(searchCache.keys().next().value);
        }
        return { ...cached, _cache: "miss" };
      } catch (error) {
        multiFailure = error instanceof Error ? error.message : String(error);
      }
    }

    const allowedSet = new Set(cfg.allowedEngines);
    const enabledOrder = effectiveEnabledChain(cfg);
    let chain;
    let preferredSkippedReason = null;

    if (preferred === "auto") {
      chain = routeAutoEngines(query, Boolean(timeRange), cfg);
    } else {
      const isAllowed = allowedSet.has(preferred) || explicitEngine === preferred;
      if (!isAllowed) preferredSkippedReason = "disabled";
      if (timeRange) {
        const timeEngines = enabledOrder.filter((id) => TIME_ENGINES.includes(id));
        const prefFirst = isAllowed && TIME_ENGINES.includes(preferred) ? [preferred] : [];
        const otherTime = timeEngines.filter((id) => id !== preferred);
        const noTime = enabledOrder.filter((id) => !TIME_ENGINES.includes(id) && id !== preferred);
        chain = [...prefFirst, ...otherTime, ...noTime];
        if (isAllowed && !TIME_ENGINES.includes(preferred)) preferredSkippedReason = "time-filter";
      } else {
        const prefFirst = isAllowed ? [preferred] : [];
        const others = enabledOrder.filter((id) => id !== preferred && !EXPLICIT_ONLY_ENGINES.includes(id));
        chain = [...prefFirst, ...others];
      }
    }

    const degoogReady = cfg.degoogInstances.some((x) => x.trim() !== "");
    chain = [...new Set(chain)].filter((id) => (id !== "degoog" || degoogReady || id === preferred));
    if (chain.length === 0) throw new Error("all search engines are disabled");

    let preferredFailure = multiFailure;
    let preferredFailureClass = null;
    const now = Date.now();
    const cooling = chain.filter((id) => cooldowns.isCooling(id, now));
    if (cooling.length > 0) {
      chain = chain.filter((id) => !cooling.includes(id));
      if (cooling.includes(preferred)) {
        preferredFailure = cooldowns.isSession(preferred)
          ? "after a terminal quota/auth failure"
          : "after an anti-bot block";
        preferredFailureClass = "cooldown";
      }
    }
    if (chain.length === 0) throw new Error("all search engines are unavailable (disabled or cooling down)");

    const fallbackOnSet = new Set(cfg.fallbackOn.length > 0 ? cfg.fallbackOn : []);
    const deadline = Date.now() + SEARCH_BUDGET_MS;
    const retried = new Set();
    let lastError = null;
    let blockedFailure = null;

    for (let qi = 0; qi < chain.length; qi += 1) {
      const engine = chain[qi];
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error(`search timed out after ${SEARCH_BUDGET_MS / 1000}s`);
      const effSignal = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(remaining)]);

      try {
        let result = await runSingleEngine(engine, query, maxResults, rawTimeRange, effSignal);
        if (result.sources?.length > 0) {
          result = applyBlockedFilterToResult(result);
        }
        if (result.sources?.length > 0) {
          cooldowns.clear(engine);
          result.sources = result.sources.map((s) =>
            s.snippet ? { ...s, snippet: cleanSnippet(s.snippet, snippetCap(engine)) } : s
          );
          let note = "";
          if (engine !== preferred && preferred !== "auto") {
            if (preferredSkippedReason === "disabled") {
              note = `Note: ${preferred} is disabled by configuration, using ${engine}.`;
            } else if (preferredSkippedReason === "time-filter") {
              note = `Note: ${preferred} does not support time filtering (${timeRangeLabel}), using ${engine}.`;
            } else if (preferredFailure) {
              const label = FAILURE_CLASS_LABELS[preferredFailureClass] ?? FAILURE_CLASS_LABELS.unknown;
              note = `Note: ${preferred} ${label} (${preferredFailure}), using ${engine}.`;
            } else {
              note = `Note: ${preferred} unavailable or failed, using ${engine}.`;
            }
          }
          const cached = { ...result, engine, provider: engine, content: note || result.content || "" };
          if (cacheKey !== null) {
            const ttl = engine !== preferred ? Math.max(cacheTtlMs / 5, 1000) : cacheTtlMs;
            searchCache.set(cacheKey, { value: cached, expiresAt: Date.now() + ttl });
            if (searchCache.size > CACHE_MAX_ENTRIES) searchCache.delete(searchCache.keys().next().value);
          }
          return { ...cached, _cache: "miss" };
        }
        lastError = new Error(`engine "${engine}" returned 0 results`);
        if (engine === preferred) {
          preferredFailure = "returned 0 results";
          preferredFailureClass = "invalid-response";
        }
        if (!fallbackOnSet.has("invalid-response")) {
          blockedFailure = { engine, failure: { class: "invalid-response", message: "returned 0 results" } };
          break;
        }
      } catch (error) {
        if (error instanceof EngineSkip) {
          lastError = error;
          if (engine === preferred) preferredFailure = error.preferredMessage;
          continue;
        }
        lastError = error;
        const failure = classifyFailure(error);
        const msg = redactSecrets(failure.message, environmentSecrets());
        if (engine === preferred) {
          preferredFailure = msg;
          preferredFailureClass = failure.class;
        }
        const keyStillUsable = coolKeysForEngine(engine, failure.class, failure.message, failure.rateLimited);
        if (!keyStillUsable) {
          const delay = cooldownDelayFor(failure.class, failure.message) ?? (failure.rateLimited ? SHORT_COOLDOWN_MS : null);
          if (delay !== null) cooldowns.set(engine, delay, { reason: msg, cls: failure.class });
        }
        if (failure.class === "transient" && !failure.rateLimited && !retried.has(engine)) {
          retried.add(engine);
          chain.splice(qi + 1, 0, engine);
          continue;
        }
        if (!fallbackOnSet.has(failure.class)) {
          blockedFailure = { engine, failure: { ...failure, message: msg } };
          break;
        }
      }
    }

    if (blockedFailure) {
      throw new Error(
        `search stopped after "${blockedFailure.engine}" failed (${blockedFailure.failure.class}): ${blockedFailure.failure.message}`
      );
    }
    throw lastError ?? new Error("all search engines failed");
  };

  const search = async (request, signal) => {
    try {
      for (let attempt = 0; attempt < 10; attempt += 1) {
        try {
          const safe = sanitizeSearchResult(await searchOnce(request, signal));
          if (Array.isArray(safe.sources)) safe.sources = dedupeNearDuplicates(safe.sources);
          return { ...safe, truncated: safe?.truncated === true };
        } catch (error) {
          const keys = maxKeyRingLength();
          const f = classifyFailure(error);
          if (keys <= 1 || attempt >= keys - 1 || !(f.class === "auth" || f.class === "quota" || f.rateLimited)) {
            throw error;
          }
        }
      }
      throw new Error("all search engines failed");
    } catch (error) {
      throw sanitizeError(error);
    }
  };

  const isEngineConfigured = (id, cfg) => {
    if (id === "degoog") return cfg.degoogInstances.some((x) => x.trim() !== "");
    if (id === "agy") return agyAvailable();
    if (id === "perplexity" && cfg.perplexityBaseUrl.trim() !== "") return true;
    const descs = credentialRequirement(id);
    if (!descs) return true;
    return descs.some((d) => Boolean(resolveKey(d.env, true)));
  };

  const multiSearch = async (args = {}) => {
    const query = String(args.query ?? "").trim();
    if (!query) throw new Error("query is required");
    const cfg = applyEnvContext(configStore.get());
    const limit = Math.min(Math.max(Math.floor(Number(args.max_results ?? args.maxResults) || 8), 1), cfg.multiMaxResults);
    const rawTimeRange = args.time_range ?? args.timeRange;
    const parsedTime = parseTimeRange(rawTimeRange);

    const explicit = Array.isArray(args.engines) && args.engines.length > 0;
    let targetEngines;
    if (explicit) {
      targetEngines = [...new Set(args.engines.map((e) => String(e).trim().toLowerCase()).filter((e) => ALL_ENGINES.includes(e)))];
    } else {
      const allowedSet = new Set(cfg.allowedEngines);
      const allowBilled = cfg.poolPolicy === "multi";
      const pool = (isCjkQuery(query) ? cfg.zhPool : cfg.enPool).filter(
        (id) => allowedSet.has(id) && !cooldowns.isCooling(id) && (allowBilled || !EXPLICIT_ONLY_ENGINES.includes(id))
      );
      targetEngines = pool.length > 0
        ? pool
        : routeAutoEngines(query, Boolean(parsedTime), cfg).filter((id) => !cooldowns.isCooling(id));
    }
    if (targetEngines.length === 0) throw new Error("no enabled engines selected");

    const { eligible, missing } = explicit
      ? { eligible: targetEngines, missing: [] }
      : partitionByCredentials(targetEngines, (id) => isEngineConfigured(id, cfg));

    const selected = explicit ? targetEngines : selectEngines(eligible, cfg.multiMaxEngines);
    const minSources = explicit ? 1 : resolveMinSources(cfg.multiMinSources, selected.length);
    const deadlineAt = Date.now() + SEARCH_BUDGET_MS;
    const outcomes = [];
    const attempted = [];

    const runOne = async (engine) => {
      attempted.push(engine);
      try {
        const res = await runSingleEngine(engine, query, limit, rawTimeRange, AbortSignal.timeout(Math.max(1000, deadlineAt - Date.now())));
        outcomes.push({ engine, ok: true, sources: res.sources ?? [] });
      } catch (error) {
        outcomes.push({ engine, ok: false, error: redactSecrets(error?.message ?? String(error), environmentSecrets()) });
      }
    };

    await Promise.race([
      Promise.all(selected.map(runOne)),
      new Promise((resolve) => setTimeout(resolve, Math.max(0, deadlineAt - Date.now()))),
    ]);

    const settledSet = new Set(outcomes.map((o) => o.engine));
    const enginesUsed = [];
    const failed = [];
    const empty = [];
    const rawResults = [];
    for (const id of selected) {
      if (!settledSet.has(id)) failed.push(`${id}: timeout`);
    }
    for (const o of outcomes) {
      if (o.ok && o.sources.length > 0) {
        enginesUsed.push(o.engine);
        rawResults.push({ engine: o.engine, sources: o.sources });
      } else if (o.ok) {
        empty.push(o.engine);
      } else {
        failed.push(`${o.engine}: ${o.error}`);
      }
    }

    if (!explicit && enginesUsed.length < minSources) {
      const chain = routeAutoEngines(query, Boolean(parsedTime), cfg).filter((id) => !cooldowns.isCooling(id));
      for (const engine of planTopUp({ attempted, succeeded: enginesUsed.length, minSources, chain })) {
        if (enginesUsed.length >= minSources || Date.now() >= deadlineAt) break;
        attempted.push(engine);
        try {
          const res = await runSingleEngine(engine, query, limit, rawTimeRange, AbortSignal.timeout(Math.max(1000, deadlineAt - Date.now())));
          if (res.sources?.length > 0) {
            enginesUsed.push(engine);
            rawResults.push({ engine, sources: res.sources });
          } else {
            empty.push(engine);
          }
        } catch (error) {
          failed.push(`${engine}: ${redactSecrets(error?.message ?? String(error), environmentSecrets())}`);
        }
      }
    }

    if (enginesUsed.length === 0) {
      throw new Error(`multi search failed (${[...failed, ...empty.map((e) => `${e}: 0 results`), ...missing.map((e) => `${e}: no key`)].join("; ")})`);
    }

    const blocked = getActiveBlockedDomains();
    const urlMap = new Map();
    let seq = 0;
    for (const { engine, sources } of rawResults) {
      const filtered = blocked.length ? sources.filter((s) => !isDomainBlocked(s?.url, blocked)) : sources;
      for (const source of filtered) {
        if (!source?.url) continue;
        const norm = normalizeUrlForDedupe(source.url);
        const existing = urlMap.get(norm);
        if (existing) {
          existing.seenIn.add(engine);
          if (!existing.source.snippet && source.snippet) existing.source.snippet = source.snippet;
          if (!existing.source.title && source.title) existing.source.title = source.title;
          if (!existing.source.publishedAt && source.publishedAt) existing.source.publishedAt = source.publishedAt;
        } else {
          urlMap.set(norm, { source: { ...source }, seenIn: new Set([engine]), order: seq++ });
        }
      }
    }

    const entries = [...urlMap.values()];
    const ranked = rankMergedResults(
      entries.map((entry, index) => ({
        index,
        domain: domainOf(entry.source.url),
        order: entry.order,
        corroboration: entry.seenIn.size,
        publishedAt: entry.source.publishedAt,
      })),
      { appliesFreshness: Boolean(parsedTime) }
    );
    const sources = dedupeNearDuplicates(
      sanitizeSources(
        ranked.slice(0, limit).map((r) => ({
          ...entries[r.index].source,
          engines: [...entries[r.index].seenIn],
        }))
      )
    );
    const notes = [`enginesUsed: [${enginesUsed.join(", ")}]`];
    if (failed.length) notes.push(`failed: [${failed.join("; ")}]`);
    if (missing.length) notes.push(`skipped (no key): [${missing.join(", ")}]`);
    const targetNote = describeTarget({ minSources, achieved: enginesUsed.length });
    if (targetNote) notes.push(targetNote);

    return { query, engines: enginesUsed, sources, errors: failed, note: notes.join("; ") };
  };

  let fetchProviderInstance = null;
  const getFetchProvider = () => {
    if (!fetchProviderInstance) {
      fetchProviderInstance = createFetchProvider({
        resolveApiKey: async (name) => resolveKey(name),
        logger: { warn: (m) => process.stderr.write(`${m}\n`) },
        acceptLanguage: () => (configStore.get().lang === "zh" ? "zh-CN,zh;q=0.9,en;q=0.8" : "en-US,en;q=0.9"),
        browserEnabled: () => configStore.get().browserFetch !== false,
        browserPath: () => configStore.get().browserPath || "",
        allowedCidrs: () => configStore.get().allowFakeIpCidrs,
        prefer: () => configStore.get().fetchPrefer || "exa",
        deepseekFetch: () => ({
          baseUrl: configStore.get().deepseekFetchBaseUrl,
          apiKey: resolveKey("DEEPSEEK_FETCH_API_KEY") || resolveKey("DEEPSEEK_TOOLS_API_KEY") || resolveKey("DEEPSEEK_API_KEY"),
        }),
      });
    }
    return fetchProviderInstance;
  };

  const fetchWeb = async (args = {}) => {
    const url = String(args.url ?? "").trim();
    if (!url) throw new Error("url is required");
    const cfg = applyEnvContext(configStore.get());
    const maxChars = Math.min(Math.max(Number(args.max_chars) || 20000, 500), 100000);
    const res = await getFetchProvider().fetch({ url }, undefined);
    const raw = String(res?.body?.content ?? "");
    const text = stripLoneSurrogates(raw.slice(0, maxChars));
    try {
      if (raw.length > 0) cachePagePut(res?.url ?? url, res?.body?.title || "", raw);
    } catch {}
    return {
      url: res?.url ?? url,
      statusCode: res?.statusCode ?? 0,
      content: text,
      truncated: raw.length > maxChars,
    };
  };

  const researchWeb = async (args = {}) => {
    const question = String(args.question ?? "").trim();
    if (!question) throw new Error("question is required");
    const depth = Math.min(Math.max(Math.round(Number(args.depth) || 3), 1), 5);
    const searchRes = await multiSearch({ query: question, max_results: Math.min(12, 3 + depth * 2) });
    const maxDocs = Math.min(8, 1 + depth);
    const perDocChars = Math.min(8000, 900 + depth * 1200);
    const candidates = searchRes.sources.slice(0, maxDocs);
    const settled = await Promise.allSettled(
      candidates.map(async (source) => {
        const fetched = await fetchWeb({ url: source.url, max_chars: perDocChars });
        if (!fetched.content) throw new Error(`empty content (HTTP ${fetched.statusCode})`);
        return { ...fetched, title: source.title || "" };
      })
    );
    const documents = [];
    const notes = [...(searchRes.errors ?? [])];
    settled.forEach((entry, idx) => {
      if (entry.status === "fulfilled") documents.push(entry.value);
      else notes.push(`fetch failed for ${candidates[idx].url}: ${entry.reason?.message ?? String(entry.reason)}`);
    });
    const estimatedTokens = Math.ceil(documents.reduce((sum, d) => sum + d.content.length, 0) / 4);
    return {
      question,
      engines: searchRes.engines.join(", "),
      sources: searchRes.sources,
      documents,
      notes,
      estimatedTokens,
      quality: assessEvidenceQuality({ sources: searchRes.sources, documents, notes }),
    };
  };

  const testEngines = async (args = {}) => {
    const cfg = applyEnvContext(configStore.get());
    const requested = Array.isArray(args.engines) && args.engines.length > 0
      ? [...new Set(args.engines.map((id) => String(id ?? "").trim().toLowerCase()).filter(Boolean))]
      : [...cfg.allowedEngines];
    if (requested.length === 0) throw new Error("engines must be a non-empty array");
    const query = String(args.query ?? "").trim() || "test";
    const settled = await Promise.allSettled(
      requested.map(async (id) => {
        if (!ALL_ENGINES.includes(id)) throw new Error(`unknown engine "${id}"`);
        const t0 = Date.now();
        const res = await runSingleEngine(id, query, 3, undefined, AbortSignal.timeout(15000));
        return {
          engine: id,
          ok: (res.sources?.length ?? 0) > 0,
          sources: res.sources?.length ?? 0,
          latencyMs: Date.now() - t0,
          sample: res.sources?.[0]?.title || res.sources?.[0]?.url || "",
          error: (res.sources?.length ?? 0) === 0 ? "returned 0 results" : "",
          failureClass: (res.sources?.length ?? 0) === 0 ? "invalid-response" : "",
        };
      })
    );
    return {
      query,
      results: settled.map((entry, idx) => {
        const engine = requested[idx];
        if (entry.status === "fulfilled") return entry.value;
        const msg = redactSecrets(entry.reason?.message ?? String(entry.reason), environmentSecrets());
        const cls = entry.reason instanceof EngineSkip ? "not-configured" : classifyFailure(msg).class;
        return { engine, ok: false, sources: 0, latencyMs: 0, sample: "", error: msg, failureClass: cls };
      }),
    };
  };

  const doctor = async (args = {}) => {
    await resolveAutoDefault();
    const cfg = configStore.get();
    const allowedSet = new Set(cfg.allowedEngines);
    const coolingMap = new Map(cooldowns.snapshot().map((e) => [e.id, e]));
    const stats = engineRuntime.snapshot();
    const requested = Array.isArray(args.engines) && args.engines.length > 0
      ? args.engines.map((id) => String(id).trim().toLowerCase()).filter((id) => ALL_ENGINES.includes(id))
      : ALL_ENGINES;

    const engines = requested.map((id) => {
      const descs = credentialRequirement(id);
      const configured = isEngineConfigured(id, cfg);
      const cool = coolingMap.get(id);
      return {
        id,
        disabled: !allowedSet.has(id),
        credential: descs
          ? { required: true, configured, envs: descs.map((d) => d.env) }
          : { required: false, configured: true, envs: [] },
        cooling: cool ? { remainingMs: cool.remainingMs, cls: cool.cls, reason: cool.reason } : { remainingMs: 0 },
        stats: stats[id] ?? null,
      };
    });

    const text = buildDoctorReport({
      version,
      nodeVersion: process.version,
      dshHome: configStore.dataDir,
      provider: cfg.provider,
      effectiveProvider: cfg.provider || autoDefaultProvider,
      searchProvider: "agy-free-search",
      fetchProvider: "agy-free-search",
      promptLanguage: cfg.lang,
      promptChars: 0,
      promptInjected: false,
      poolsConfigured: true,
      tools: { enabled: ["web_search", "advanced_search", "multi_search", "domain_search", "platform_search", "video_search", "weather", "research", "web_fetch", "cache_search", "free_search_test", "doctor"], disabled: [] },
      toolsKnown: ["web_search", "advanced_search", "multi_search", "domain_search", "platform_search", "video_search", "weather", "research", "web_fetch", "cache_search", "free_search_test", "doctor"],
      engines,
      suppressWarnings: true,
    });

    return { text, engines, effectiveProvider: cfg.provider || autoDefaultProvider, autoDefaultProvider };
  };

  const getUiState = async () => {
    await resolveAutoDefault();
    const cfg = configStore.publicConfig();
    const coolingList = cooldowns.snapshot();
    const coolingById = Object.fromEntries(
      coolingList.map((e) => [
        e.id,
        {
          remainingLabel: e.remainingMs === null ? "session" : formatDuration(e.remainingMs),
          cls: e.cls || "",
          reason: e.reason || "",
        },
      ])
    );
    const stats = engineRuntime.snapshot();
    const rawCfg = configStore.get();
    const rawCatalog = buildCatalogList();
    const byId = new Map(rawCatalog.map((item) => [item.id, item]));
    const orderedCatalog = [];
    for (const id of rawCfg.engineOrder || []) {
      const item = byId.get(id);
      if (item) {
        orderedCatalog.push(item);
        byId.delete(id);
      }
    }
    for (const item of byId.values()) orderedCatalog.push(item);
    const catalog = orderedCatalog.map((item) => ({
      ...item,
      configured: isEngineConfigured(item.id, rawCfg),
      cooling: coolingById[item.id] ?? null,
      stats: stats[item.id] ?? null,
    }));

    return {
      version,
      dataDir: configStore.dataDir,
      autoDefaultProvider,
      effectiveProvider: cfg.provider || autoDefaultProvider,
      modes: MODES,
      catalog,
      defaultEngineOrder: PICKER_ENGINE_ORDER,
      defaultFallbackOrder: FALLBACK_CATALOG,
      failureClasses: FAILURE_CLASSES,
      config: cfg,
      cooldowns: coolingList.map((e) => ({
        id: e.id,
        remainingLabel: e.remainingMs === null ? "session" : formatDuration(e.remainingMs),
        cls: e.cls || "",
        reason: e.reason || "",
      })),
    };
  };

  const clearCooldowns = (id = null) => {
    if (id) {
      cooldowns.clear(id);
    } else {
      for (const entry of cooldowns.snapshot()) cooldowns.clear(entry.id);
    }
    keylessRestUntil.clear();
  };

  return {
    configStore,
    search,
    multiSearch,
    fetchWeb,
    researchWeb,
    testEngines,
    doctor,
    getUiState,
    clearCooldowns,
    close: () => closeCache(),
    assessUncertainty,
    domainSearch: async ({ engine, query }) => {
      const q = String(query ?? "").trim();
      const e = String(engine ?? "").trim();
      if (!q) throw new Error("query is required");
      if (!Object.hasOwn(DOMAIN_ENGINES, e)) throw new Error(`unknown domain engine "${e}"`);
      const sources = await DOMAIN_ENGINES[e].run(q);
      return { engine: e, query: q, sources: Array.isArray(sources) ? sources : [] };
    },
    platformSearch: async ({ platform, query, max_results, lang }) => {
      const q = String(query ?? "").trim();
      const p = String(platform ?? "").trim().toLowerCase();
      if (!q) throw new Error("query is required");
      if (!Object.hasOwn(PLATFORMS, p)) throw new Error(`unknown platform "${p}"`);
      const limit = Math.min(Math.max(Number(max_results) || 5, 1), 10);
      const l = String(lang ?? configStore.get().lang ?? "zh").trim().toLowerCase();
      const res = await searchPlatform(p, q, limit, undefined, l);
      return { platform: p, query: q, sources: Array.isArray(res.sources) ? res.sources : [] };
    },
    videoSearch: async ({ query, source, max_results }) => {
      const q = String(query ?? "").trim();
      if (!q) throw new Error("query is required");
      const limit = Math.min(Math.max(Number(max_results) || 5, 1), 10);
      const req = String(source ?? "").trim().toLowerCase();
      const order = req === "bing" || req === "ddg" ? [req] : ["bing", "ddg"];
      const collected = [];
      const used = [];
      const errors = [];
      for (const s of order) {
        try {
          const res = s === "bing"
            ? await searchBingVideos(q, limit, { lang: configStore.get().lang }, undefined)
            : await searchDdgVideos(q, limit, undefined);
          if ((res.sources ?? []).length > 0) used.push(s);
          collected.push(...(res.sources ?? []));
          if (collected.length >= limit) break;
        } catch (err) {
          errors.push(`${s}: ${err?.message ?? String(err)}`);
        }
      }
      const seen = new Set();
      const sources = [];
      for (const s of collected) {
        if (!s?.url || seen.has(s.url)) continue;
        seen.add(s.url);
        sources.push(s);
        if (sources.length >= limit) break;
      }
      if (sources.length === 0) throw new Error(`video search failed: ${errors.join("; ") || "no results"}`);
      return { provider: used.join("+") || "video", query: q, sources };
    },
    weather: async ({ location, days, lang }) => {
      const loc = String(location ?? "").trim();
      if (!loc) throw new Error("location is required");
      const d = Math.min(Math.max(Number(days) || 3, 1), 7);
      const l = String(lang ?? configStore.get().lang ?? "zh").trim().toLowerCase();
      const val = await fetchWeather(loc, d, l);
      return formatWeather(val, l);
    },
    cacheSearch: async ({ query, limit }) => {
      const q = String(query ?? "").trim();
      if (!q) throw new Error("query is required");
      const lim = Math.min(Math.max(Number(limit) || 8, 1), 20);
      return { query: q, hits: cachePageSearch(q, lim) };
    },
  };
}
