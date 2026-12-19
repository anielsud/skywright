#!/bin/bash
# Compile the test page's own materials (gfx/test/materials/*.mat -> .filamat, committed) with the matc built
# by 02_filament.sh. Flags as Filament's web samples use them (web/examples/CMakeLists.txt): -a opengl -p mobile.
# (The game's owned materials live in gfx/materials/ and have their own bake; this is only the test page.)
set -euo pipefail
source "$(dirname "$0")/env.sh"
MATC=$FIL_HOST/tools/matc/matc
for m in "$GFX_DIR"/test/materials/*.mat; do
  "$MATC" -a opengl -p mobile -o "${m%.mat}.filamat" "$m"
  printf '%-40s %7d bytes\n' "$(basename "${m%.mat}.filamat")" "$(wc -c < "${m%.mat}.filamat")"
done
