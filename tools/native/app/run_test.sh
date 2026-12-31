#!/bin/bash
# The app's run (run.cpp) built for this Mac and flown, nothing drawn.   tools/native/app/run_test.sh OUT_DIR check      or: OUT_DIR TIER '{"location":"islands","start":"air"}' SECONDS
#   the C++ is compiled when OUT_DIR hasn't it or it has changed since; what isn't answered yet stops with its name (hooks.cpp)
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd); cd "$D/../../.."; O=$1; shift; source gfx/build/env.sh; mkdir -p "$O/inc/android"; echo 'struct AAssetManager;' > "$O/inc/android/asset_manager.h"; B="$FIL_SRC/third_party/basisu"
[ -f "$O/basis.o" ] || { clang++ -std=c++17 -O2 -w -DNDEBUG -DBASISD_SUPPORT_KTX2_ZSTD=1 -I"$B" -c "$B/transcoder/basisu_transcoder.cpp" -o "$O/basis.o"; clang -O2 -w -c "$B/zstd/zstddeclib.c" -o "$O/zstd.o"; }
for m in game works folk designs cabin; do [ "$O/k/$m.o" -nt kern/game.cpp ] && [ -z "$(find kern -name '*.h' -newer "$O/k/$m.o" -not -path 'kern/native/*' | head -1)" ] || { bash kern/native/build.sh "$O/k" clang++ -O1; break; }; done
node -e 'const s = require("fs").readFileSync("src/photos.js", "utf8"), m = /export const PHOTOS = (\{.*?\}\s*\});/s.exec(s); for (const [k, v] of Object.entries(Function("return " + m[1])())) console.log(`{ "${k}", ${v.hi}, ${v.far}, ${v.block} },`)' > "$O/inc/photos.new"
node --input-type=module -e 'import { CUTS } from "./src/roadCarCuts.js"; for (const [k, c] of Object.entries(CUTS)) console.log(`{ "${k}", ${c.size}, ${c.cuts.length}, { ${c.cuts.map((q) => `{ ${q} }`).join(", ")} } },`)' > "$O/inc/carCuts.new"
for f in photos carCuts; do cmp -s "$O/inc/$f.new" "$O/inc/$f.inc" || cp "$O/inc/$f.new" "$O/inc/$f.inc"; done
mkdir -p "$O/o"; P=() # (each file on its own, at once; one that hasn't changed, nor any header, isn't compiled again)
for f in "$D"/{run_test,run,figure,others,hooks,yardHost,placeHost}.cpp gfx/photo/photo.cpp; do o="$O/o/$(basename "$f" .cpp).o"
  [ "$o" -nt "$f" ] && [ -z "$(find "$D" kern gfx/core gfx/photo "$O/inc/carCuts.inc" "$O/inc/photos.inc" \( -name '*.h' -o -name '*.inc' \) -newer "$o" | head -1)" ] || { clang++ -std=c++20 -O1 -g -w -DBASISD_SUPPORT_KTX2_ZSTD=1 -Igfx -Igfx/core -I"$B" -I"$O/inc" -c "$f" -o "$o" & P+=($!); }; done
for p in ${P[@]+"${P[@]}"}; do wait "$p"; done; clang++ "$O"/o/*.o "$O"/k/*.o "$O/basis.o" "$O/zstd.o" -o "$O/run_test"
node --import ./tools/test/node/setup.mjs "$D/parts.mjs" "$O/parts.bin" > /dev/null; node --import ./tools/test/node/setup.mjs "$D/vehicles.mjs" "$O" > /dev/null; "$O/run_test" "$O/parts.bin" "$@"
