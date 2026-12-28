#!/bin/bash
# Fetch stock Filament v1.82.0 and build it for WebAssembly (single-threaded, WebGL 2), unpatched.
#   1. host tools (matc, resgen, glslminifier, cmgen) natively: the wasm build runs them to bake Filament's own
#      internal materials; matc from this step is also what we compile our materials with.
#   2. libfilament and its dependencies with Emscripten (static libraries only; no filament.js bindings,
#      no gltfio, viewer, camutils, image decoders, samples or tests).
# About 2.5 minutes from clean on an M1 Pro at 6 jobs; incremental afterwards. Output stays under $FIL_ROOT.
# `02_filament.sh host`: only the source and the host tools, which is all 04_android.sh needs (no emsdk).
# FIL_BUILD_TYPE=Debug builds a second wasm tree (out/wasm-debug) with Filament's assertions and leak report.
set -euo pipefail
source "$(dirname "$0")/env.sh"

if [ ! -d "$FIL_SRC/.git" ]; then
  git clone --depth 1 --branch "$FILAMENT_TAG" https://github.com/google/filament.git "$FIL_SRC"
fi
test "$(git -C "$FIL_SRC" describe --tags)" = "$FILAMENT_TAG"

# Filament resolves IMPORT_EXECUTABLES_DIR relative to its own source dir: ../out/tools = $FIL_ROOT/out/tools
TOOLS_REL=../out/tools
COMMON=(-G Ninja -DIMPORT_EXECUTABLES_DIR=$TOOLS_REL
        -DFILAMENT_SKIP_SAMPLES=ON -DFILAMENT_BUILD_TESTING=OFF -DFILAMENT_ENABLE_MATDBG=OFF)

# 1. host tools
mkdir -p "$FIL_HOST"
if [ ! -f "$FIL_HOST/build.ninja" ]; then
  cmake -S "$FIL_SRC" -B "$FIL_HOST" "${COMMON[@]}" -DCMAKE_BUILD_TYPE=Release -DFILAMENT_SKIP_SDL2=ON
fi
$NICE cmake --build "$FIL_HOST" -j "$JOBS" --target matc resgen glslminifier cmgen
[ "${1:-}" != host ] || exit 0

# 2. Filament for WebAssembly
source "$EMSDK/emsdk_env.sh" > /dev/null
# Exceptions off (stock option; Filament's own build.sh -E): smaller, and a failed Filament precondition
# aborts the module instead of throwing an exception nobody can catch (emscripten's default build
# cannot catch). The core validates every input before calling Filament, so callers get error codes.
mkdir -p "$FIL_WASM"
cmake -S "$FIL_SRC" -B "$FIL_WASM" "${COMMON[@]}" -DCMAKE_BUILD_TYPE=$FIL_BUILD_TYPE -DWASM=1 -DFILAMENT_ENABLE_EXCEPTIONS=OFF \
  -DCMAKE_TOOLCHAIN_FILE="$EMSDK/upstream/emscripten/cmake/Modules/Platform/Emscripten.cmake" > /dev/null
$NICE cmake --build "$FIL_WASM" -j "$JOBS" --target filament
find "$FIL_WASM" -name '*.a' | sort
