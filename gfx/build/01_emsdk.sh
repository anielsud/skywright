#!/bin/bash
# Install the Emscripten SDK version Filament 1.82.0 is built with, into $SKY_CACHE/emsdk.
set -euo pipefail
source "$(dirname "$0")/env.sh"
if [ -x "$EMSDK/upstream/emscripten/emcc" ]; then
  echo "emsdk present: $EMSDK"; exit 0
fi
mkdir -p "$SKY_CACHE"
TMP=$(mktemp -d)
curl -fsSL "https://github.com/emscripten-core/emsdk/archive/refs/tags/$EMSDK_VERSION.zip" -o "$TMP/emsdk.zip"
unzip -q "$TMP/emsdk.zip" -d "$TMP"
rm -rf "$EMSDK"; mv "$TMP/emsdk-$EMSDK_VERSION" "$EMSDK"; rm -rf "$TMP"
"$EMSDK/emsdk" install "$EMSDK_VERSION"
"$EMSDK/emsdk" activate "$EMSDK_VERSION"
"$EMSDK/upstream/emscripten/emcc" --version | head -1
