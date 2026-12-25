#!/usr/bin/env bash
# 构建 Linux AppImage / deb 并复制到 release/。用法：scripts/linux/build.sh [version]
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
VERSION="${1:-$(node -p "require('$ROOT/package.json').version")}"
cd "$ROOT"

if [[ ! -d node_modules/electron/dist ]]; then
  npm ci --no-audit --no-fund
fi
npm run check
npx electron-builder --linux --x64 --publish never

mkdir -p release
cp dist/VditorPad-Linux-*-v"$VERSION".AppImage release/ 2>/dev/null || true
cp dist/*.deb release/ 2>/dev/null || true
ls -l release
