import fs from "node:fs";
import path from "node:path";
import os from "node:os";

export const DSH_KEY_MAP = {
  anysearchApiKey: "ANYSEARCH_API_KEY",
  exaApiKey: "EXA_API_KEY",
  tavilyApiKey: "TAVILY_API_KEY",
  keenableApiKey: "KEENABLE_API_KEY",
  firecrawlApiKey: "FIRECRAWL_API_KEY",
  parallelApiKey: "PARALLEL_API_KEY",
  braveApiKey: "BRAVE_API_KEY",
  zhipuApiKey: "ZHIPU_API_KEY",
  perplexityApiKey: "PERPLEXITY_API_KEY",
  serpbaseApiKey: "SERPBASE_API_KEY",
  serperApiKey: "SERPER_API_KEY",
  serplyApiKey: "SERPLY_API_KEY",
  outcrawlApiKey: "OUTCRAWL_API_KEY",
  googleCseApiKey: "GOOGLE_CSE_API_KEY",
  metasoApiKey: "METASO_API_KEY",
  yandexApiKey: "YANDEX_API_KEY",
  yuanbaoApiKey: "TENCENTCLOUD_WSA_APIKEY",
  specstreamApiKey: "SPECSTREAM_API_KEY",
  taplineApiKey: "TAPLINE_API_KEY",
  deepseekApiKey: "DEEPSEEK_API_KEY",
  deepseekToolsApiKey: "DEEPSEEK_TOOLS_API_KEY",
  deepseekFetchApiKey: "DEEPSEEK_FETCH_API_KEY",
  youcomApiKey: "YOUCOM_API_KEY",
  baiduApiKey: "BAIDU_API_KEY",
  kimiApiKey: "MOONSHOT_API_KEY",
  aliyunApiKey: "DASHSCOPE_API_KEY",
  doubaoApiKey: "DOUBAO_SEARCH_API_KEY",
  tinyfishApiKey: "TINYFISH_API_KEY",
  jinaApiKey: "JINA_API_KEY",
  zhihuApiKey: "ZHIHU_API_KEY",
  openaiApiKey: "OPENAI_API_KEY",
  geminiApiKey: "GEMINI_API_KEY",
  claudeApiKey: "ANTHROPIC_API_KEY",
  searxngBearerToken: "SEARXNG_BEARER_TOKEN",
  degoogApiKey: "DEGOOG_API_KEY",
};

function stripComment(line) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle && line[i - 1] !== "\\") inDouble = !inDouble;
    else if (ch === "#" && !inSingle && !inDouble && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseYamlScalar(raw) {
  const text = String(raw ?? "").trim();
  if (text === "" || text === "null" || text === "~") return null;
  if (text === "true") return true;
  if (text === "false") return false;
  if (text === "[]") return [];
  if (text === "{}") return {};
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    const inner = text.slice(1, -1);
    return text.startsWith('"') ? inner.replace(/\\"/g, '"').replace(/\\n/g, "\n").replace(/\\\\/g, "\\") : inner.replace(/''/g, "'");
  }
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  if (text.startsWith("[") && text.endsWith("]")) {
    return text
      .slice(1, -1)
      .split(",")
      .map((s) => parseYamlScalar(s))
      .filter((v) => v !== null && v !== "");
  }
  return text;
}

function parseBlockScalar(lines, startIdx, baseIndent) {
  const out = [];
  let idx = startIdx;
  while (idx < lines.length) {
    const line = lines[idx];
    if (line.trim() === "") {
      out.push("");
      idx += 1;
      continue;
    }
    const indent = line.match(/^(\s*)/)[1].length;
    if (indent <= baseIndent) break;
    out.push(line.slice(Math.min(indent, baseIndent + 2)));
    idx += 1;
  }
  return { value: out.join("\n").trim(), nextIndex: idx - 1 };
}

/**
 * Extract the `web-search-free` / `dsh-free-search` config object from a DSH cordis.patch.yml string.
 */
export function parseDshPatchYaml(yamlText) {
  const lines = String(yamlText ?? "").split(/\r?\n/);
  const entries = [];
  let current = null;
  let inConfig = false;
  let configIndent = -1;
  let currentKey = null;
  let currentKeyIndent = -1;

  for (let i = 0; i < lines.length; i += 1) {
    const cleaned = stripComment(lines[i]);
    if (!cleaned.trim()) continue;

    const topItem = cleaned.match(/^\s*-\s+([A-Za-z0-9_.-]+):\s*(.*)$/);
    if (topItem && cleaned.search(/\S/) <= 2) {
      current = { id: "", name: "", config: {} };
      entries.push(current);
      inConfig = false;
      currentKey = null;
      const k = topItem[1];
      const v = parseYamlScalar(topItem[2]);
      if (k === "id") current.id = String(v ?? "");
      if (k === "name") current.name = String(v ?? "");
      continue;
    }

    if (!current) continue;
    const indent = cleaned.match(/^(\s*)/)[1].length;

    if (!inConfig) {
      const prop = cleaned.match(/^\s+([A-Za-z0-9_.-]+):\s*(.*)$/);
      if (prop) {
        const [, k, rawVal] = prop;
        if (k === "id") current.id = String(parseYamlScalar(rawVal) ?? "");
        else if (k === "name") current.name = String(parseYamlScalar(rawVal) ?? "");
        else if (k === "config") {
          inConfig = true;
          configIndent = indent;
          currentKey = null;
        }
      }
      continue;
    }

    if (indent <= configIndent) {
      inConfig = false;
      i -= 1;
      continue;
    }

    const listItem = cleaned.match(/^\s+-\s+(.*)$/);
    if (listItem && currentKey !== null) {
      if (!Array.isArray(current.config[currentKey])) current.config[currentKey] = [];
      const parsed = parseYamlScalar(listItem[1]);
      if (parsed !== null && parsed !== "") current.config[currentKey].push(parsed);
      continue;
    }

    const kv = cleaned.match(/^\s+([A-Za-z0-9_.-]+):\s*(.*)$/);
    if (kv) {
      const [, k, rawVal] = kv;
      const trimmedVal = rawVal.trim();
      if (trimmedVal === "|" || trimmedVal === ">") {
        const blk = parseBlockScalar(lines, i + 1, indent);
        current.config[k] = blk.value;
        i = blk.nextIndex;
        currentKey = null;
      } else if (trimmedVal === "") {
        current.config[k] = [];
        currentKey = k;
        currentKeyIndent = indent;
      } else {
        current.config[k] = parseYamlScalar(trimmedVal);
        currentKey = k;
        currentKeyIndent = indent;
      }
    }
  }

  const target =
    entries.find((e) => e.id === "web-search-free" || e.name === "dsh-free-search") ??
    entries[0];
  return target?.config ?? {};
}

export function loadCredentialsYaml(credPath) {
  try {
    const text = fs.readFileSync(credPath, "utf8");
    const out = {};
    for (const rawLine of text.split(/\r?\n/)) {
      const line = stripComment(rawLine).trim();
      if (!line) continue;
      const m = line.match(/^([A-Z0-9_]+):\s*(.*)$/);
      if (!m) continue;
      const val = parseYamlScalar(m[2]);
      if (typeof val === "string" && val.trim()) out[m[1]] = val.trim();
    }
    return out;
  } catch {
    return {};
  }
}

export function convertDshConfig(dshConfig = {}, extraCreds = {}) {
  const keys = { ...extraCreds };
  const patch = {};

  for (const [dshKey, envName] of Object.entries(DSH_KEY_MAP)) {
    const raw = dshConfig[dshKey];
    if (typeof raw === "string" && raw.trim() && !raw.trim().startsWith("$secret:")) {
      keys[envName] = raw.trim();
    }
  }

  const directCopy = [
    "provider",
    "allowedEngines",
    "fallbackOrder",
    "chainEnabled",
    "fallbackOn",
    "zhPool",
    "enPool",
    "poolPolicy",
    "keylessFirst",
    "multiMaxEngines",
    "multiMinSources",
    "multiMaxResults",
    "cache",
    "cacheTtl",
    "safeSearch",
    "lang",
    "uiLang",
    "bingMarket",
    "blockedDomains",
    "allowFakeIpCidrs",
    "browserFetch",
    "browserPath",
    "fetchPrefer",
    "searchProxy",
    "fetchProxy",
    "fetchUsesSearchProxy",
    "searxngInstances",
    "degoogInstances",
    "googleCseId",
    "metasoScope",
    "yandexFolderId",
    "yandexSearchType",
    "yuanbaoMode",
    "yuanbaoSite",
    "zhipuSearchEngine",
    "perplexityBaseUrl",
    "perplexityModel",
    "tavilyBaseUrl",
    "deepseekToolsBaseUrl",
    "deepseekFetchBaseUrl",
    "snippetMaxChars",
    "snippetBudgetChars",
    "deepseekToolsMinScore",
    "openaiModel",
    "openaiBaseUrl",
    "geminiModel",
    "geminiBaseUrl",
    "claudeModel",
    "claudeBaseUrl",
  ];

  for (const field of directCopy) {
    if (dshConfig[field] !== undefined) patch[field] = dshConfig[field];
  }

  // Handle legacy disabledEngines if allowedEngines wasn't explicitly populated
  if ((!Array.isArray(patch.allowedEngines) || patch.allowedEngines.length === 0) && Array.isArray(dshConfig.disabledEngines)) {
    patch.disabledEngines = dshConfig.disabledEngines;
  }

  patch.keys = keys;
  return patch;
}

export function importDshPatchFile(patchPath, { credPath = path.join(os.homedir(), ".dsh", ".credentials.yaml") } = {}) {
  const yamlText = fs.readFileSync(patchPath, "utf8");
  const dshCfg = parseDshPatchYaml(yamlText);
  const creds = credPath ? loadCredentialsYaml(credPath) : {};
  return convertDshConfig(dshCfg, creds);
}
