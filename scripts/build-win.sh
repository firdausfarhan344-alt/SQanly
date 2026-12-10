#!/usr/bin/env bash
# Builds a portable Windows x64 build of STAnly: dist/STAnly-v<version>-win-x64.zip
# (unzip and run STAnly.exe – no install needed). Needs curl, unzip, zip.
set -euo pipefail
ELECTRON_VERSION="${ELECTRON_VERSION:-33.2.1}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIST="$ROOT/dist"
CACHE="$DIST/.cache"
VERSION="$(node -p "require('$ROOT/package.json').version")"
NAME="STAnly-v${VERSION}-win-x64"  # versioned, so a new copy never mixes with an old folder
OUT="$DIST/$NAME"
ZIP="electron-v${ELECTRON_VERSION}-win32-x64.zip"

mkdir -p "$CACHE"
if [ ! -f "$CACHE/$ZIP" ]; then
  curl -fL --retry 3 -o "$CACHE/$ZIP" "https://github.com/electron/electron/releases/download/v${ELECTRON_VERSION}/${ZIP}"
fi
rm -rf "$OUT" && mkdir -p "$OUT"
unzip -q "$CACHE/$ZIP" -d "$OUT"
mv "$OUT/electron.exe" "$OUT/STAnly.exe"
# put the STAnly logo and name into the exe (needs `npm install` for the resedit package)
if node -e "require.resolve('resedit')" 2>/dev/null; then
  node "$ROOT/scripts/set-exe-icon.js" "$OUT/STAnly.exe" "$ROOT/assets/icon.ico" "$(node -p "require('$ROOT/package.json').version")"
else
  echo "WARNING: resedit not installed (run npm install) - STAnly.exe keeps the default icon" >&2
fi
rm -f "$OUT/resources/default_app.asar"

APP="$OUT/resources/app"
mkdir -p "$APP"
cp -r "$ROOT/index.html" "$ROOT/css" "$ROOT/js" "$ROOT/electron" "$ROOT/assets" "$APP/"
cp "$ROOT/assets/icon.ico" "$OUT/STAnly.ico"
cat > "$APP/package.json" <<JSON
{ "name": "stanly", "productName": "STAnly", "version": "$(node -p "require('$ROOT/package.json').version")", "main": "electron/main.js" }
JSON

cat > "$OUT/README.txt" <<TXT
STAnly – Structural Analysis & RC Design (portable Windows build)

1. Unzip this whole folder anywhere (e.g. Desktop).
2. Double-click STAnly.exe.
   If Windows SmartScreen says "Windows protected your PC", click
   "More info" -> "Run anyway" (the app is not code-signed).
3. Optional: double-click "Create desktop shortcut.cmd" for a desktop
   icon with the STAnly logo.
Your project autosaves; use File -> Save as file to keep a copy.

UPDATING FROM AN OLDER VERSION
- Delete the old STAnly folder first (your project is kept: it autosaves).
- Run "Create desktop shortcut.cmd" again from THIS folder. An old desktop
  shortcut still opens the old STAnly.exe.
- The title bar shows the version (STAnly v${VERSION}). Help -> Diagnostics
  shows it too, and has buttons to test saving and DXF export.
TXT

# Desktop shortcut with the STAnly logo (uses built-in Windows PowerShell); CRLF line endings
sed 's/$/\r/' "$ROOT/scripts/create-shortcut.cmd" > "$OUT/Create desktop shortcut.cmd"

if [ -n "${SKIP_ZIP:-}" ]; then echo "built $OUT (zip skipped)"; exit 0; fi
(cd "$DIST" && rm -f "$NAME.zip" && zip -qr -9 "$NAME.zip" "$NAME")
ls -lh "$DIST/$NAME.zip"
