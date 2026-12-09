#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_DIR="${HOME}/.gemini/config/plugins/agy-free-search"

if [[ ! -f "${REPO_ROOT}/dist/picker.html" || ! -f "${REPO_ROOT}/dist/settings.html" || ! -f "${REPO_ROOT}/dist/sidecar-picker.html" ]]; then
  echo "Building MCP App UI bundles..."
  (cd "${REPO_ROOT}" && npm run build:ui)
fi

echo "Installing agy-free-search plugin to ${TARGET_DIR} ..."
mkdir -p "${TARGET_DIR}"

for item in plugin.json mcp_config.json package.json LICENSE README.md assets rules skills sidecars bin src lib dist; do
  if [[ -e "${REPO_ROOT}/${item}" ]]; then
    rm -rf "${TARGET_DIR}/${item}"
    cp -R "${REPO_ROOT}/${item}" "${TARGET_DIR}/${item}"
  fi
done

echo "Installed! Antigravity will auto-discover agy-free-search."
