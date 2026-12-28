#!/bin/bash
# The buildings round New York that no bake has fitted, put into the file of the fitted ones as the game builds them today (fits_old.mjs): tools/bake/fits_old.sh SQUARES [--look]
set -euo pipefail
cd "$(dirname "$0")/../.."; S=$1; source gfx/build/env.sh; T=$(mktemp -d); trap 'rm -r "$T"' EXIT
"$EMSDK/upstream/bin/clang++" --target=wasm32 -std=c++20 -Ikern -O2 -msimd128 -mbulk-memory -nostdlib -fno-exceptions -fno-rtti -ffp-contract=off -Wl,--no-entry -Wl,--strip-all -Wl,-z,stack-size=65536 -Wl,--initial-memory=1048576 -w tools/bake/fits_old.cpp -o "$T/old.wasm"
node --import ./tools/test/node/setup.mjs tools/bake/fits_old.mjs "$T/old.wasm" "$S" "${@:2}"
