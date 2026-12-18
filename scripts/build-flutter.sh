#!/usr/bin/env bash
# Build the Flutter web frontend (v2 site).
# Usage:
#   scripts/build-flutter.sh                 # base-href "/", updates flutter_app/build/web_local (served by app.py)
#   scripts/build-flutter.sh /zweo-edge/     # GitHub Pages sub-path build (output flutter_app/build/web)
#   ZEROMT_API=https://api.example scripts/build-flutter.sh /   # bake a custom API base
set -euo pipefail
BASE="${1:-/}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FLUTTER_BIN="${FLUTTER_BIN:-flutter}"
cd "$ROOT/flutter_app"
ARGS=(build web --base-href "$BASE")
if [ -n "${ZEROMT_API:-}" ]; then ARGS+=(--dart-define "ZEROMT_API=$ZEROMT_API"); fi
"$FLUTTER_BIN" "${ARGS[@]}"
if [ "$BASE" = "/" ]; then
  rm -rf build/web_local
  cp -r build/web build/web_local
  echo "Updated flutter_app/build/web_local (app.py serves it at /)"
fi
