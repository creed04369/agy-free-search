---
name: free-search
description: >-
  Use when the user wants to switch search engines, open the Search Engine Picker
  or Free Search Settings UI, run multi-engine free web search without API keys,
  query vertical/platform sources, fetch pages safely, or diagnose/test search
  engines.
---

# Free Search & Engine Picker

This plugin provides an Antigravity-native implementation of multi-engine web search (`dsh-free-search`) paired with a one-click Engine Picker (`dsh-go-engine-picker`).

## Quick Actions

- **Switch search engine (one-click picker)**: Call the `engine_picker` tool (inline or in the side pane). The user can click `auto` (智能路由), `multi` (混合搜索), or any enabled engine to switch immediately.
- **Configure engines, keys, pools & diagnostics**: Call the `search_settings` tool (available in the side pane or full-page from the left sidebar).
- **Web search**: Call `web_search` (uses the user's selected active provider — `auto`, `multi`, or a specific engine — with automatic failure-aware fallback). Pass `engine` only when the user asks for a specific engine.
- **Time-filtered search**: Call `advanced_search` with `time_range` (`day`, `week`, `month`, `year`, `12h`, `3d`, `YYYY-MM-DD`, etc.).
- **Parallel cross-source search**: Call `multi_search` to query multiple engines simultaneously and merge/deduplicate results.
- **Vertical sources**: Call `domain_search` for PyPI, npm, crates, arXiv, PubMed, Semantic Scholar, OpenAlex, NVD, OSV, SEC EDGAR, Yahoo Finance, CoinGecko, Google News, etc.
- **Platform search**: Call `platform_search` for GitHub, V2EX, Bilibili, Reddit, Hacker News, Stack Overflow, Wikipedia, npm, YouTube, Vimeo, Juejin, Douban, Qiita, or X.
- **Fetch & Research**: Call `web_fetch` for readable page content (with SSRF protection) or `research` for a multi-source evidence pack.
- **Test & Diagnostics**: Call `free_search_test` to probe live engine connectivity, or `doctor` to inspect configuration, credentials, cooldowns, and call metrics.
