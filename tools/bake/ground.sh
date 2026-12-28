#!/bin/sh
# tools/bake/ground.sh PLACE [FOLDER] : a place's bare ground that is finer than the game's own heights, as its points (ground.cpp, kern/points.h): g/ and d/ of assets/real/PLACE/squares, or of FOLDER.
# Which squares: the index's (`g`). What they are made of: ground_in.mjs. A square with a road on it has its fine ground, and the normals at its borders, from its own bake (SQUARES.md, the tag old-roads).
set -e
P=${1:?a place}; H=$(cd "$(dirname "$0")" && pwd); R=$(cd "$H/../.." && pwd); T=${2:-$R/assets/real/$P/squares}; B=$(mktemp -d); trap 'rm -r "$B"' EXIT; mkdir -p "$T/g" "$T/d"; T=$(cd "$T" && pwd)
clang++ -std=c++20 -O3 -ffp-contract=off -Wall -Wno-unused-function "$H/ground.cpp" -o "$B/ground"; (cd "$R" && node --max-old-space-size=8000 --import ./tools/test/node/setup.mjs tools/bake/ground_in.mjs "$P" "$B/in")
J=6; W=; for k in 0 1 2 3 4 5; do "$B/ground" "$B/in" "$T" $k $J & W="$W $!"; done; for k in $W; do wait $k; done
