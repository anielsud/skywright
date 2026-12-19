# Shared settings for the gfx build scripts (sourced, not run).
# Everything heavy lives outside the repo under $SKY_CACHE so later agents and machines reuse it.
SKY_CACHE=${SKY_CACHE:-$HOME/.cache/skywright}
EMSDK_VERSION=5.0.4                   # what Filament 1.82.0's BUILDING.md / get-emscripten.sh pins
FILAMENT_TAG=v1.82.0
EMSDK=${EMSDK:-$SKY_CACHE/emsdk}
FIL_ROOT=$SKY_CACHE/filament-1.82.0
FIL_SRC=$FIL_ROOT/src                 # stock checkout, never modified
FIL_HOST=$FIL_ROOT/out/host           # native host tools (matc, resgen, ...) the wasm build needs
GFX_DIR=$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/.." && pwd)
REPO=$(cd "$GFX_DIR/.." && pwd)
FIL_BUILD_TYPE=${FIL_BUILD_TYPE:-Release}   # Debug: a separate tree, for Filament's own checks and leak report
GFX_DIR=$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/.." && pwd)
REPO=$(cd "$GFX_DIR/.." && pwd)
# The core's own build tree is per checkout (worktree), under the repo's ignored .cache/: parallel worktrees
# must not share it, since each one builds its own core into it. The Filament tree above is shared, read-only.
if [ "$FIL_BUILD_TYPE" = Debug ]; then
  FIL_WASM=$FIL_ROOT/out/wasm-debug; CORE_OUT=${CORE_OUT:-$REPO/.cache/gfx/core-debug}
else
  FIL_WASM=$FIL_ROOT/out/wasm         # Filament built for WebAssembly (static libs)
  CORE_OUT=${CORE_OUT:-$REPO/.cache/gfx/core}   # our core's build tree
fi
JOBS=${JOBS:-6}                       # shared machine: keep it at 6
NICE=${NICE:-nice -n 10}
export EMSDK
