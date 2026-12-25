#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$SCRIPT_DIR"
VERSION="${1:-}"
ARCHS="${ARCHS:-arm64 x64}"

if [[ $# -gt 1 ]]; then
  echo "Usage: $0 [version]" >&2
  exit 2
fi
if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "release.sh must run on macOS because macOS application bundles cannot be cross-built." >&2
  exit 2
fi
if [[ -z "$VERSION" ]]; then
  VERSION="$(node -p "require('$ROOT/package.json').version")"
fi
if [[ ! "$VERSION" =~ ^[0-9A-Za-z][0-9A-Za-z._-]*$ ]]; then
  echo "Invalid or missing version: $VERSION" >&2
  exit 2
fi

RELEASE_DIR="$ROOT/release"
mkdir -p "$RELEASE_DIR"

echo "Building macOS packages ($ARCHS)..."
"$ROOT/scripts/macos/build.sh" "$ARCHS"

for ARCH in $ARCHS; do
  case "$ARCH" in
    arm64) APP="$ROOT/dist/mac-arm64/VditorPad.app" ;;
    x64) APP="$ROOT/dist/mac/VditorPad.app" ;;
    *) APP="$ROOT/dist/mac-$ARCH/VditorPad.app" ;;
  esac
  if [[ ! -d "$APP" ]]; then
    echo "Expected application bundle not found: $APP" >&2
    exit 1
  fi
  PACKAGE_DIR="$RELEASE_DIR/VditorPad-macOS-${ARCH}-onefile-v${VERSION}"
  ZIP_PATH="$PACKAGE_DIR.zip"
  rm -rf -- "$PACKAGE_DIR" "$ZIP_PATH"
  mkdir -p "$PACKAGE_DIR"
  cp -R "$APP" "$PACKAGE_DIR/"
  cp "$ROOT/README.md" "$ROOT/README_zh.md" "$PACKAGE_DIR/"
  cp "$ROOT/assets/icon.png" "$PACKAGE_DIR/vditorpad.png"
  cat > "$PACKAGE_DIR/Quick-Start.txt" <<EOF
VditorPad v$VERSION

1. Drag VditorPad.app to /Applications and open it.
2. The build is not notarized. If macOS says the app is damaged, run:
     xattr -cr /Applications/VditorPad.app
3. Menu bar icon: show window, new document, open file, recent files, start at login.
4. Configuration is stored in ~/Library/Application Support/VditorPad/settings.json.
5. See README.md for English documentation or README_zh.md for Chinese documentation.
EOF
  /usr/bin/ditto -c -k --sequesterRsrc --keepParent "$PACKAGE_DIR" "$ZIP_PATH"
  echo "Created: $ZIP_PATH"

  DMG="$ROOT/dist/VditorPad-macOS-${ARCH}-v${VERSION}.dmg"
  if [[ -f "$DMG" ]]; then
    cp "$DMG" "$RELEASE_DIR/"
    echo "Created: $RELEASE_DIR/$(basename "$DMG")"
  fi
done
