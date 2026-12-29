#!/bin/bash
# The compiled geometry kernels: each kern/<name>.cpp -> vendor/kern/<name>.js (the module's bytes in a script, so it starts at
# once, with no fetch, on the page, in a worker and in Node; a subsystem a module, so a thread loads only what it runs and
# ports side by side never touch the same built file; a source marked "// in: build.cpp" is part of that one, not a module). What they share: kern/common.h, kern/shapes.h. SRC: the hash of the
# source and every header it includes, each once, before what includes it. Needs the emsdk's clang
# (gfx/build/01_emsdk.sh). A big module's own level: a line "// optimise: -Os";
# "// calls: kept": without wasm-opt's own optimising, which inlines what is marked noinline too (a module's hot loops). 
#   kern/build.sh [name ...]          for release: optimised. The game alone is over a minute.
#   kern/build.sh --fast [name ...]   while working: not optimised, seconds. It runs the same but slower, and says FAST in the file: the suite kern refuses it, so it can't be merged.
#   --changed (after --fast, if that): only the modules whose source has changed since they were built, and without --fast those built fast. tools/loop.sh does both for you.
set -euo pipefail
[ "${1:-}" = --fast ] || [ "${1:-}" = --changed ] || [ -n "${CI:-}" ] || echo "release build, over a minute for the game: once per batch. While working: tools/loop.sh (CLAUDE.md)" >&2
cd "$(dirname "$0")/.."; source gfx/build/env.sh
FAST=; if [ "${1:-}" = --fast ]; then FAST=${KERN_FAST:--O0}; shift; fi
B="$EMSDK/upstream/bin"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; ONLY=; if [ "${1:-}" = --changed ]; then ONLY=1; shift; fi; [ $# -gt 0 ] || set -- $(cd kern && grep -L '^// in: ' *.cpp | sed 's/\.cpp$//')
srcs() { for h in $(sed -n 's/^#include "\(.*\)".*/\1/p' "kern/$1"); do case " $SEEN " in *" $h "*) ;; *) srcs "$h";; esac; done; SEEN="$SEEN $1"; }
one() {
  local N="$1" SEEN O W
  SEEN=""; O=$(sed -n 's/^\/\/ optimise: \(-O[a-z0-9]*\)$/\1/p' "kern/$N.cpp"); W=$(sed -n 's/^\/\/ calls: kept.*/--no-wasm-opt/p' "kern/$N.cpp"); srcs "$N.cpp"
  [ -z "$FAST" ] || { O=$FAST; W=--no-wasm-opt; }
  local F="-std=c++20 -Ikern ${O:--O3} -msimd128 -mbulk-memory -nostdlib -fno-exceptions -fno-rtti -ffp-contract=off -Wall -Wno-unused-function"
  if grep -q '^#define LENT_MEMORY' "kern/$N.cpp"; then # (a guest in the renderer's memory, kern/common.h: put wherever there's room, src/lentK.js)
    "$B/clang++" --target=wasm32 $F -fPIC -fvisibility=hidden -c "kern/$N.cpp" -o "$T/$N.o"
    "$B/wasm-ld" --experimental-pic -shared --no-entry --strip-debug --allow-undefined "$T/$N.o" -o "$T/$N.0.wasm"
    "$B/wasm-opt" $([ -n "$W" ] || echo -O3) --strip-producers --strip-target-features --enable-simd --enable-bulk-memory --enable-mutable-globals --enable-sign-ext --enable-nontrapping-float-to-int "$T/$N.0.wasm" -o "$T/$N.wasm"
  else
    "$B/clang++" --target=wasm32 $F $W -Wl,--no-entry -Wl,--strip-all -Wl,-z,stack-size=65536 -Wl,--initial-memory=1048576 "kern/$N.cpp" -o "$T/$N.wasm"
  fi
  { echo "/* built by kern/build.sh from kern/$N.cpp: don't edit */"; [ -z "$FAST" ] || echo "export const FAST = '$FAST'; /* (not for release: kern/build.sh $N) */"; echo "export const SRC = '$(cd kern && cat $SEEN | shasum -a 256 | cut -c1-16)'; /* (its source's hash: tools/test/kern.js) */"; echo "export const WASM = '$(base64 < "$T/$N.wasm" | tr -d '\n')';"; } > "vendor/kern/$N.js"
  echo "vendor/kern/$N.js: $(($(wc -c < "$T/$N.wasm"))) bytes of wasm"
}
if [ -n "$ONLY" ]; then # those whose source is not what the built file was made of, and, for release, those built fast
  L=(); for N in "$@"; do SEEN=""; srcs "$N.cpp"; H=$(head -c 600 "vendor/kern/$N.js" 2>/dev/null || true); case "$H" in *"SRC = '$(cd kern && cat $SEEN | shasum -a 256 | cut -c1-16)'"*) [ -z "$FAST" ] && case "$H" in *"const FAST"*) L+=("$N");; esac || true;; *) L+=("$N");; esac; done
  [ ${#L[@]} -gt 0 ] || { echo "nothing to build"; exit 0; }; set -- "${L[@]}"
fi
P=(); for N in "$@"; do one "$N" & P+=($!); done; BAD=0; for p in "${P[@]}"; do wait "$p" || BAD=1; done; exit $BAD # (all waited for, so that one that fails doesn't clear the folder under the rest)
