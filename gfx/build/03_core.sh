#!/bin/bash
# Build the render core (gfx/core) against the Filament wasm libraries from 02_filament.sh and copy the
# artifacts to vendor/gfx/ (skygfx.wasm + skygfx.js, an ES module factory). Seconds, incremental by hand:
# it recompiles the core's few files every time.
#   OPT=-O3 (default) | -Oz.  FIL_BUILD_TYPE=Debug: -O0 -g against out/wasm-debug, output left in out/core-debug.
#   SG_DEFS=-DSG_TEST_LEAK: test-only, skips destroying material instances at teardown (leak-report negative test).
#   LINK_FLAGS='-sASSERTIONS=2 -sSAFE_HEAP=1': extra Emscripten link settings (with FIL_BUILD_TYPE=Debug: an
#     out-of-bounds access caught where it happens, with a stack). Debug builds default to exactly that.
set -euo pipefail
source "$(dirname "$0")/env.sh"
source "$EMSDK/emsdk_env.sh" > /dev/null 2>&1
OPT=${OPT:--O3}
COPY=1; NDEF=-DNDEBUG   # (must match how the Filament libraries were built: some headers differ under NDEBUG)
ASSERT=-sASSERTIONS=0
if [ "$FIL_BUILD_TYPE" = Debug ]; then OPT="-O0 -g"; COPY=0; NDEF=; ASSERT=; LINK_FLAGS=${LINK_FLAGS:--sASSERTIONS=2 -sSAFE_HEAP=1}; fi   # (debug: stays in $CORE_OUT, vendor/ untouched)
mkdir -p "$CORE_OUT"

INC=(-I"$FIL_SRC/filament/include" -I"$FIL_SRC/filament/backend/include" -I"$FIL_SRC/libs/utils/include"
     -I"$FIL_SRC/libs/math/include" -I"$FIL_SRC/libs/filabridge/include")
CXXFLAGS=(-std=c++20 $OPT -fno-exceptions -fno-rtti -fno-unwind-tables -fno-asynchronous-unwind-tables
          -ffunction-sections -fdata-sections -Wall -Wno-unused-function $NDEF ${SG_DEFS:-})
LIBS=("$FIL_WASM/filament/libfilament.a" "$FIL_WASM/filament/backend/libbackend.a"
      "$FIL_WASM/libs/filabridge/libfilabridge.a" "$FIL_WASM/libs/filaflat/libfilaflat.a"
      "$FIL_WASM/libs/utils/libutils.a" "$FIL_WASM/libs/math/libmath.a" "$FIL_WASM/third_party/zstd/tnt/libzstd.a")
EXPORTS='["_sg_version","_sg_create","_sg_destroy","_sg_submit","_sg_tape","_sg_frame","_sg_frame_ready","_sg_stats","_sg_events","_sg_last_error","_sg_occ_info","_sg_rank_info","_sg_split_info","_sg_cull_info","_sg_warm_info","_sg_warm_marks","_sg_city_lod","_sg_city_lod_out","_sg_web_create","_sg_web_destroy","_sg_web_texture_gl","_malloc","_free"]'

for f in core core_web; do
  em++ "${CXXFLAGS[@]}" "${INC[@]}" -c "$GFX_DIR/core/$f.cpp" -o "$CORE_OUT/$f.o"
done
# Link settings follow filament.js's (web/filament-js/CMakeLists.txt): WebGL 2 only, growable memory; minus
# embind and the filesystem; plus an ES-module factory so src/gfx/gfx.js can import it. Minus FULL_ES3 too (#642,
# draw-side CPU): it emulates client-side vertex and index arrays, which Filament's GL backend never uses (every draw
# is from buffer objects; on Emscripten it maps no buffers, HAS_MAPBUFFERS 0), at a price on every call: each
# glBindVertexArray asked WebGL for the element buffer binding (getParameter) and each draw checked for client arrays.
# That glue was ~12% of sg_frame's CPU in the NYC flight (tools/test/drawcost.py --profile).
em++ $OPT -fno-rtti -fno-exceptions "$CORE_OUT/core.o" "$CORE_OUT/core_web.o" "${LIBS[@]}" \
  -sUSE_WEBGL2=1 -sMIN_WEBGL_VERSION=2 -sMAX_WEBGL_VERSION=2 \
  -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=64MB \
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=createSkyGfx -sENVIRONMENT=web \
  -sFILESYSTEM=0 -sEXIT_RUNTIME=0 $ASSERT ${LINK_FLAGS:-} \
  -sEXPORTED_FUNCTIONS="$EXPORTS" -sEXPORTED_RUNTIME_METHODS='["HEAPU8","UTF8ToString","stringToUTF8","lengthBytesUTF8"]' \
  -o "$CORE_OUT/skygfx.js"

if [ "$COPY" = 0 ]; then ls -l "$CORE_OUT"/skygfx.*; exit 0; fi
mkdir -p "$REPO/vendor/gfx"
cp "$CORE_OUT/skygfx.js" "$CORE_OUT/skygfx.wasm" "$REPO/vendor/gfx/"
for f in skygfx.wasm skygfx.js; do
  printf '%-12s %9d raw %9d gzip -9\n' "$f" "$(wc -c < "$REPO/vendor/gfx/$f")" "$(gzip -9c "$REPO/vendor/gfx/$f" | wc -c)"
done
