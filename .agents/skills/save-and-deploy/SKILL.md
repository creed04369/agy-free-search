---
name: save-and-deploy
description: >-
  Project-local workflow for agy-free-search: build UI bundles, run tests,
  deploy the plugin to Antigravity, and create, push, or restore Git checkpoints
  ("存档", "推送", "发布", "更新插件", "查看存档", "回档"). Activate whenever the
  user asks to save a checkpoint, push to GitHub, ship/deploy changes, or
  list/restore Git history in this workspace.
---

# Save Checkpoint & Deploy Plugin (`agy-free-search`)

Use this workflow when the user triggers `/save-and-deploy` or uses keywords such as **存档 / 打个存档 / 提交 / 推送 / 发布 / 更新插件 / 查看存档 / 回档**.

## 1. Build & Verify (Before Saving or Deploying)

1. If `ui/` or `scripts/build-ui.mjs` changed (or `dist/` is missing), run:
   ```powershell
   npm run build:ui
   ```
2. Run the test suite and verify all tests pass before committing or deploying:
   ```powershell
   npm test
   ```
   Stop and fix failures before creating a commit or deploying.

## 2. Deploy to Antigravity (When deploying / updating plugin)

1. Run the in-place Windows installer:
   ```powershell
   .\scripts\install-plugin.ps1
   ```
2. Refresh the MCP server `agy-free-search_agy-free-search` via the local Language Server `RefreshMcpServers` endpoint.
3. If `sidecars/` or `plugin.json` metadata changed, remind the user to toggle `agy-free-search` off/on in Customizations (or restart Antigravity) if the UI doesn't update immediately.

## 3. Git Checkpoint ("存档")

1. Check whether `.git` exists; if not, initialize with `git init`.
2. Ensure `.gitignore` ignores `node_modules/`, `.tavily/`, and `*.log` (never commit secrets or API keys).
3. Stage and commit using PowerShell semicolon chaining (no `&&` in Windows PowerShell 5.1):
   ```powershell
   git status --short
   git add .
   git commit -m "<concise summary of changes>"
   ```
4. Report the short commit hash and message back to the user.
5. If the user also asked to push/sync to GitHub ("推送" / "推到仓库"), run `git push` after committing.

## 4. List or Restore Checkpoints ("查看存档" / "回档")

1. Run `git log --oneline -n 10` to show recent checkpoints.
2. Before restoring/resetting to an older checkpoint, check `git status --short` and **confirm with the user** if there are uncommitted changes so work is never lost accidentally.
