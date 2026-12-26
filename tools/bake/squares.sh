#!/bin/sh
# tools/bake/squares.sh FOLDER [--low-sea] [--to FOLDER] [--jobs 4] : the squares' ground (FOLDER/n, FOLDER/f) made into the files the game reads (squares.cpp beside this; SQUARES.md). About 10 s for the city.
# The encoder is the render core's own copy of meshoptimizer (gfx/build/02_filament.sh).
set -e
H=$(cd "$(dirname "$0")" && pwd); M=${SKY_CACHE:-$HOME/.cache/skywright}/filament-1.82.0/src/third_party/meshoptimizer/src; B=$(mktemp -d); trap 'rm -r "$B"' EXIT
for f in allocator indexgenerator vertexcodec indexcodec vcacheoptimizer; do clang++ -std=c++17 -O3 -c "$M/$f.cpp" -o "$B/$f.o" & done; clang++ -std=c++20 -O3 -ffp-contract=off -Wall -Wno-unused-function -I"$M" -c "$H/squares.cpp" -o "$B/squares.o"; wait
clang++ "$B"/*.o -lz -o "$B/squares"; "$B/squares" "$@"
