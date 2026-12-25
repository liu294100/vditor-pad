#!/usr/bin/env bash
# 构建 macOS .app / .dmg / .zip（未签名）。用法：scripts/macos/build.sh "arm64 x64"
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
ARCHS="${1:-arm64 x64}"
cd "$ROOT"

if [[ ! -d node_modules/electron/dist ]]; then
  npm ci --no-audit --no-fund
fi
npm run check

export CSC_IDENTITY_AUTO_DISCOVERY=false
flags=()
for a in $ARCHS; do flags+=("--$a"); done
npx electron-builder --mac "${flags[@]}" --publish never
echo "Build completed in: $ROOT/dist"
