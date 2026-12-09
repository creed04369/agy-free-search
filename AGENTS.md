# agy-free-search — Project Guide

Antigravity-native plugin + MCP App + Sidecar inspired by `DDDMUC/dsh-free-search` and `creed04369/dsh-go-engine-picker`. Zero runtime `node_modules` dependencies (Node.js `>= 22` only).

## Architecture
- `bin/mcp.js` + `src/mcp_server.js`: stdio MCP server (`tools/*`, `resources/*` for `ui://`, `visibility: ["app"]` tools).
- `sidecars/picker/main.mjs` + `sidecars/picker/sidecar.json`: native `aux_pane` Sidecar (`agy-free-search/picker`), pinnable to top toolbar via Claude Studio.
- `src/config_store.js`: persisted `config.json` with `mtimeMs` cross-process hot-reload (`~/.gemini/antigravity/plugin_data/agy-free-search/config.json`); `publicConfig()` masks all API keys.
- `src/engine_catalog.js` & `src/search_runtime.js`: 44 search engines, Geo auto-default, `zhPool`/`enPool`, intent routing, `multi` merge, per-key cooldowns, SSRF-safe `web_fetch`, `research`, `node:sqlite` cache.
- `src/dsh_importer.js`: imports DSH `cordis.patch.yml` / `.credentials.yaml`.
- `ui/common.js`, `ui/picker.js`, `ui/settings.js`: dual-mode UI (MCP App + Sidecar `/preload.js`), drag-and-drop sorting (`engineOrder`, `fallbackOrder`, `zhPool`, `enPool`).
- `lib/`: pure Node search/fetch engine modules (keep DSH-free).

## Dev & Deploy Workflow
1. Edit code (`src/`, `ui/`, `sidecars/`, `lib/`).
2. Rebuild single-file HTML bundles if `ui/` changed: `npm run build:ui` -> `dist/{picker,sidecar-picker,settings}.html`.
3. Run unit & stdio tests: `npm test` (8 tests in `tests/run-tests.mjs`).
4. Deploy to Antigravity: `.\scripts\install-plugin.ps1` (overwrites in-place safely while Sidecar runs).
5. Refresh MCP server (`RefreshMcpServers` for `agy-free-search_agy-free-search`). If `sidecars/` or `plugin.json` metadata changed, toggle `agy-free-search` off/on in Customizations.
