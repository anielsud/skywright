#!/bin/bash
# The stored pictures (gfx/photo, tools/bake/photos.py), from the Basis Universal 2.1 source that comes with Filament (read only there):
#   06_photo.sh           vendor/gfx/photo.wasm: what the page's worker opens them with. About 20 s
#   06_photo.sh encoder   .cache/photo/photo_encode: this computer's encoder, for the bake. About 25 s the first time; kept after that
set -euo pipefail
source "$(dirname "$0")/env.sh"
B="$FIL_SRC/third_party/basisu"; O="$REPO/.cache/photo"; mkdir -p "$O"
if [ "${1:-}" = encoder ]; then
  EFFORT=${EFFORT:-3}; F="-std=c++17 -O3 -w -DNDEBUG -DBASISU_SUPPORT_SSE=0 -DBASISU_SUPPORT_OPENCL=0 -DBASISD_SUPPORT_KTX2_ZSTD=1 -DPHOTO_EFFORT=$EFFORT -DLAYERS_EFFORT=${LAYERS_EFFORT:-3} -I$B -I$B/encoder -I$B/transcoder"
  S=$(ls "$B"/encoder/*.cpp "$B"/encoder/3rdparty/*.cpp "$B"/transcoder/*.cpp | grep -v wasm)
  export B O F; echo "$S" | $NICE xargs -P "$JOBS" -n 1 sh -c 'o="$O/$(basename "$0" .cpp).o"; [ "$o" -nt "$0" ] || c++ $F -c "$0" -o "$o"'
  [ "$O/zstd.o" -nt "$B/zstd/zstd.c" ] || cc -O3 -w -c "$B/zstd/zstd.c" -o "$O/zstd.o"
  if [ "$GFX_DIR/photo/encode.cpp" -nt "$O/photo_encode" ] || [ "$0" -nt "$O/photo_encode" ]; then c++ $F "$GFX_DIR/photo/encode.cpp" $(echo "$S" | sed "s|.*/|$O/|; s|cpp\$|o|") "$O/zstd.o" -lpthread -o "$O/photo_encode"; fi
  if [ "$GFX_DIR/photo/encode_layers.cpp" -nt "$O/layers_encode" ] || [ "$0" -nt "$O/layers_encode" ]; then c++ $F "$GFX_DIR/photo/encode_layers.cpp" $(echo "$S" | sed "s|.*/|$O/|; s|cpp\$|o|") "$O/zstd.o" -lpthread -o "$O/layers_encode"; fi
  exit 0
fi
source "$EMSDK/emsdk_env.sh" > /dev/null 2>&1
# (what no picture here becomes is left out; UASTC_HDR stays: the picture codec uses some of its code)
OFF=""; for k in DXT1 DXT5A PVRTC1 PVRTC2 ATC FXT1 ETC2_EAC_A8 ETC2_EAC_RG11; do OFF="$OFF -DBASISD_SUPPORT_$k=0"; done
em++ -std=c++20 -O3 -msimd128 -w -DNDEBUG -fno-exceptions -fno-rtti $OFF -DBASISD_SUPPORT_KTX2_ZSTD=1 -I"$B" -c "$GFX_DIR/photo/photo.cpp" -o "$O/photo.wo" & P1=$!
em++ -std=c++17 -O3 -msimd128 -w -DNDEBUG -fno-exceptions -fno-rtti $OFF -DBASISD_SUPPORT_KTX2_ZSTD=1 -I"$B" -c "$B/transcoder/basisu_transcoder.cpp" -o "$O/transcoder.wo" & P2=$!
emcc -O3 -w -c "$B/zstd/zstddeclib.c" -o "$O/zstddec.wo"; wait $P1 $P2
em++ -O3 "$O/photo.wo" "$O/transcoder.wo" "$O/zstddec.wo" -sSTANDALONE_WASM=1 --no-entry -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=16MB -sFILESYSTEM=0 \
  -sEXPORTED_FUNCTIONS=_photo_room,_photo_free,_photo_open,_photo_width,_photo_height,_photo_levels,_photo_layers,_photo_block_width,_photo_block_height,_photo_bytes,_photo_make -o "$O/photo.wasm"
cp "$O/photo.wasm" "$REPO/vendor/gfx/photo.wasm"
printf 'photo.wasm %d raw %d gzip -9\n' "$(wc -c < "$O/photo.wasm")" "$(gzip -9c "$O/photo.wasm" | wc -c)"
