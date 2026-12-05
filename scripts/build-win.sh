#!/usr/bin/env bash
# Builds a portable Windows x64 build of SQanly: dist/SQanly-win-x64.zip
# (unzip and run SQanly.exe – no install needed). Needs curl, unzip, zip.
set -euo pipefail
ELECTRON_VERSION="${ELECTRON_VERSION:-33.2.1}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIST="$ROOT/dist"
CACHE="$DIST/.cache"
OUT="$DIST/SQanly-win-x64"
ZIP="electron-v${ELECTRON_VERSION}-win32-x64.zip"

mkdir -p "$CACHE"
if [ ! -f "$CACHE/$ZIP" ]; then
  curl -fL --retry 3 -o "$CACHE/$ZIP" "https://github.com/electron/electron/releases/download/v${ELECTRON_VERSION}/${ZIP}"
fi
rm -rf "$OUT" && mkdir -p "$OUT"
unzip -q "$CACHE/$ZIP" -d "$OUT"
mv "$OUT/electron.exe" "$OUT/SQanly.exe"
rm -f "$OUT/resources/default_app.asar"

APP="$OUT/resources/app"
mkdir -p "$APP"
cp -r "$ROOT/index.html" "$ROOT/css" "$ROOT/js" "$ROOT/electron" "$APP/"
cat > "$APP/package.json" <<JSON
{ "name": "sqanly", "productName": "SQanly", "version": "$(node -p "require('$ROOT/package.json').version")", "main": "electron/main.js" }
JSON

cat > "$OUT/README.txt" <<TXT
SQanly – Structural Analysis & RC Design (portable Windows build)

1. Unzip this whole folder anywhere (e.g. Desktop).
2. Double-click SQanly.exe.
   If Windows SmartScreen says "Windows protected your PC", click
   "More info" -> "Run anyway" (the app is not code-signed).
Your project autosaves; use File -> Save as file to keep a copy.
TXT

(cd "$DIST" && rm -f SQanly-win-x64.zip && zip -qr -9 SQanly-win-x64.zip SQanly-win-x64)
ls -lh "$DIST/SQanly-win-x64.zip"
