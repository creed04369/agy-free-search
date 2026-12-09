# agy-free-search (Antigravity Free Search & Engine Picker)

参考并融合 [DDDMUC/dsh-free-search](https://github.com/DDDMUC/dsh-free-search) 与 [creed04369/dsh-go-engine-picker](https://github.com/creed04369/dsh-go-engine-picker) 打造的 **Google Antigravity 原生插件 + MCP App** 版本。

零运行时依赖（仅需 Node.js >= 22），无需 API Key 即可开箱进行多引擎免费搜索，同时保留了完整的智能路由、失败感知回退、多引擎并发合并、垂直源/平台搜索、网页抓取、`research` 证据包，以及原生交互式的 **搜索引擎快切面板（Engine Picker）** 与 **完整设置中心（Settings）**。

---

## 核心特性

### 1. 借鉴 `dsh-go-engine-picker`：一键搜索引擎切换面板（`engine_picker`）
- 可从对话右侧边栏 **`+` 菜单** 直接打开，或在对话中调用 `engine_picker` 内联渲染。
- 顶部固定 **`智能路由 (Auto)`** 与 **`混合搜索 (Multi)`** 两种模式卡片。
- 下方仅显示「全局启用白名单」中已勾选的引擎（及当前选中的引擎），附带 `FREE` / `免Key可用` / `API KEY` / `冷却中` 状态徽章。
- 点选任意行立即持久化切换当前搜索引擎，下次 `web_search` 即刻生效；每行自带一键 `Test / 测` 实时探测按钮。

### 2. 借鉴 `dsh-free-search`：完整多引擎搜索与设置中心（`search_settings`）
- 可从 Antigravity **左侧边栏** 全屏打开，或从 **右侧边栏 `+` 菜单** 打开。
- **44 个搜索引擎支持**：
  - **免 Key 开箱即用**：Bing、DuckDuckGo (HTML/Lite)、AnySearch、SearXNG、Exa (MCP)、Tavily (Keyless)、Keenable (MCP)、Firecrawl (Keyless)、Parallel (MCP)、You.com (每日 100 次)、Antigravity CLI (`agy`)，以及可选开启的 5 个中文 HTML SERP 引擎（`baidu-html` / `so360` / `sogou` / `wechat` / `toutiao`）。
  - **可选 / 付费 Key 引擎**：Brave、智谱 (`zhipu`)、百度千帆 (`baidu`)、豆包搜索 (`doubao`)、阿里百炼 (`aliyun`)、Kimi、知乎全网/站内 (`zhihu_global`/`zhihu_site`)、Google CSE、Serper、SerpBase、Serply、Outcrawl、Perplexity、DeepSeek Tools/Official、TinyFish、Jina、秘塔 (`metaso`)、Yandex、腾讯元宝 (`yuanbao`)、SpecStream、Tapline、OpenAI / Gemini / Claude 内置搜索。
- **智能路由 & 失败感知回退**：
  - 根据地区自动选择默认引擎（中国大陆默认 `bing`，其它地区默认 `parallel`）。
  - `auto` 模式按中英文语言池（`zhPool` / `enPool`）、查询领域意图（金融/学术/代码/新闻/购物）与时间过滤能力自动选路。
  - 失败分类处理（`quota` / `auth` / `bot-wall` / `transient` / `invalid-response` / `unknown`），支持多 Key 轮换（逗号/换行分隔）、按 Key 持久化冷却、瞬态错误自动重试一次。
- **全套 MCP 工具**：
  - `web_search` / `advanced_search`（支持 `day` / `week` / `month` / `year` / `3d` / `YYYY-MM-DD` 时间过滤）
  - `multi_search`（并发查询语言池 + eTLD+1 域名多样性交错排序 + MinHash 近重复去重）
  - `domain_search`（41 个免 Key 垂直源：PyPI、npm、crates、arXiv、PubMed、Semantic Scholar、NVD、OSV、SEC EDGAR、Yahoo Finance 等）
  - `platform_search`（14 个平台直搜：GitHub、V2EX、B站、Reddit、HN、Stack Overflow、Wikipedia、npm、YouTube、Vimeo、掘金、豆瓣、Qiita、X）
  - `video_search`、`weather`、`research`（多引擎搜索 + 分层抓取 + 证据质量闸门）、`web_fetch`（SSRF 防护 + Clash Fake-IP 网段放行 + 无头浏览器/Exa/Firecrawl 回退）、`cache_search`（基于 `node:sqlite` 的 7 天本地全文缓存）、`free_search_test`、`doctor`。
- **隐私安全**：API Key 存储在本地 `${PLUGIN_DATA}/config.json`，通过 `visibility: ["app"]` 专属工具由前端 UI 直接读写，**绝不把明文 Key 暴露给大模型上下文**。

---

## 安装到 Antigravity

### 前置要求
- Node.js `>= 22`（`bin/mcp.js` 运行时零第三方依赖）

### 一键安装为全局插件
在仓库根目录运行：

**Windows (PowerShell)：**
```powershell
.\scripts\install-plugin.ps1
```

**macOS / Linux：**
```bash
bash ./scripts/install-plugin.sh
```

脚本会将插件安装到 `~/.gemini/config/plugins/agy-free-search/`，Antigravity 会自动发现并加载插件（无需重启；若更新 MCP 代码，可在 **MCP Servers** 设置中刷新 `agy-free-search`）。

### 开发与测试
```bash
npm install
npm run build:ui   # 重新打包 ui/picker.js 和 ui/settings.js 到 dist/*.html
npm test           # 运行自动化测试
```
