#!/bin/bash
# The compiled geometry kernels: each kern/<name>.cpp -> vendor/kern/<name>.js (the module's bytes in a script, so it starts at
# once, with no fetch, on the page, in a worker and in Node; a subsystem a module, so a thread loads only what it runs and
# ports side by side never touch the same built file). What they share: kern/common.h; a module's other headers are
# named in its .cpp, one #include a line (its hash covers them). Needs the emsdk's clang
# (gfx/build/01_emsdk.sh). About a second each.   kern/build.sh [name ...]
set -euo pipefail
cd "$(dirname "$0")/.."; source gfx/build/env.sh
B="$EMSDK/upstream/bin"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; [ $# -gt 0 ] || set -- $(cd kern && ls *.cpp | sed 's/\.cpp$//')
for N in "$@"; do
  "$B/clang++" --target=wasm32 -O3 -msimd128 -mbulk-memory -nostdlib -fno-exceptions -fno-rtti -ffp-contract=off -Wall -Wl,--no-entry -Wl,--strip-all -Wl,-z,stack-size=65536 -Wl,--initial-memory=1048576 "kern/$N.cpp" -o "$T/k.wasm"
  { echo "/* built by kern/build.sh from kern/$N.cpp: don't edit */"; echo "export const SRC = '$(cat kern/common.h $(sed -n 's/^#include "\(.*\)"$/kern\/\1/p' "kern/$N.cpp" | grep -v '/common.h$' || true) "kern/$N.cpp" | shasum -a 256 | cut -c1-16)'; /* (its source's hash: tools/test/kern.js) */"; echo "export const WASM = '$(base64 < "$T/k.wasm" | tr -d '\n')';"; } > "vendor/kern/$N.js"
  echo "vendor/kern/$N.js: $(($(wc -c < "$T/k.wasm"))) bytes of wasm"
done
