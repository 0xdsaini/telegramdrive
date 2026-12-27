#!/usr/bin/env bash
# Downloads the Vosk English model used for auto-generated captions and
# repackages it as the .tar.gz format vosk-browser expects.
#
# Output: public/vosk/vosk-model-small-en-us-0.15.tar.gz (gitignored)
# The archive must contain exactly one top-level folder (it is stripped on extract).
set -euo pipefail

MODEL_NAME="vosk-model-small-en-us-0.15"
URL="https://alphacephei.com/vosk/models/${MODEL_NAME}.zip"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="${ROOT}/public/vosk"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

mkdir -p "$OUT_DIR"
echo "Downloading ${URL} ..."
curl -fL --retry 3 -o "${TMP_DIR}/model.zip" "$URL"
unzip -q "${TMP_DIR}/model.zip" -d "$TMP_DIR"
tar -czf "${OUT_DIR}/${MODEL_NAME}.tar.gz" -C "$TMP_DIR" "$MODEL_NAME"
echo "Wrote ${OUT_DIR}/${MODEL_NAME}.tar.gz"
