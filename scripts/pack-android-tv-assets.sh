#!/usr/bin/env bash
# Copy CRA build output into the Android TV WebView assets folder.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BUILD="$ROOT/build"
DEST="$ROOT/android-tv/app/src/main/assets"

if [[ ! -f "$BUILD/index.html" ]]; then
  echo "Missing $BUILD/index.html — run: PUBLIC_URL= npm run build" >&2
  exit 1
fi

rm -rf "$DEST"
mkdir -p "$DEST"
cp -a "$BUILD/." "$DEST/"
echo "Packed web build → android-tv/app/src/main/assets ($(du -sh "$DEST" | cut -f1))"