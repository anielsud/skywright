#!/bin/sh
# tools/bake/layout_squares.sh PLACE [--round] [FOLDER] : PLACE's old baked roads (assets/real/PLACE/layout) as squares of ground, in assets/real/PLACE/squares or FOLDER, and their index beside it.
# layout_cut.mjs cuts the layout the game itself makes, layout_squares.cpp thins it, squares.cpp packs it as the game reads it, layout_ways.sh makes the old lanes what drives and walks there. A minute or so. Only the squares with something built on them: the game makes the others (kern/bare.h).
set -e
P=${1:?a place}; if [ "$2" = --round ]; then ROUND=1; shift; fi; H=$(cd "$(dirname "$0")" && pwd); T=${2:-$H/../../assets/real/$P/${ROUND:+round}}; case "$T" in */) T="${T}squares";; esac; M=${SKY_CACHE:-$HOME/.cache/skywright}/filament-1.82.0/src/third_party/meshoptimizer/src; B=$(mktemp -d); trap 'rm -r "$B"' EXIT
for f in allocator indexgenerator vertexcodec indexcodec simplifier; do clang++ -std=c++17 -O3 -c "$M/$f.cpp" -o "$B/$f.o"; done; clang++ -std=c++20 -O3 -ffp-contract=off -Wall -Wno-unused-function -I"$M" "$H/layout_squares.cpp" "$B"/*.o -lz -o "$B/thin"
# the land round a city that has squares of its own (round.mjs): --round, in assets/real/PLACE/round, beside the city's, whose files all stay as they are; the city's index is given a `round`. After the city's squares are baked again this has to be run again.
if [ -n "$ROUND" ]; then
  C="$H/../../assets/real/$P/squares"; D=${CUT:-$B/cut}; [ -n "$CUT" ] && [ -f "$D/made.json" ] || (cd "$H/../.." && node --max-old-space-size=8000 --import ./tools/test/node/setup.mjs tools/bake/layout_cut.mjs "$P" "$D" --round $ONLY); "$B/thin" "$D" "$B/out"
  rm -rf "$T"; mkdir -p "$T"; sh "$H/squares.sh" "$B/out" --country --jobs 3 --to "$T"; sh "$H/squares.sh" "$C" --own "$D" --jobs 3 --to "$T"
  if [ -d "$D/rails" ]; then clang++ -std=c++17 -O2 "$H/parts.cpp" -lz -o "$B/parts"; "$B/parts" library "$B/rails.gz" "$H/parts.txt" "$D/rails"; "$B/parts" join "$T/parts.gz" "$C/parts.gz" "$B/rails.gz"; node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).names.join("\n"))' "$C.json" > "$B/names"; "$B/parts" squares "$T" "$D/rails" --names "$B/names"; fi
  if [ -d "$D/p" ]; then mkdir -p "$T/p"; cp "$D"/p/*.gz "$T/p/"; fi
  [ -f "$T/parts.gz" ] || { cp "$C/parts.gz" "$T/parts.gz"; mkdir -p "$T/p"; node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).names.join("\n"))' "$C.json" > "$T/p/names.txt"; }
  sh "$H/layout_ways.sh" "$P" "$T" --round "$D/cells.json"; node "$H/squares_index.mjs" "${INDEX:-$C.json}" --round "$T" --made "$D/made.json" $ALL; [ -n "$2$ONLY$INDEX" ] || [ ! -f "$H/../../assets/real/$P/roadside.bin.gz" ] || sh "$H/layout_roadside.sh" "$P"; exit 0
fi
(cd "$H/../.." && node --import ./tools/test/node/setup.mjs tools/bake/layout_cut.mjs "$P" "$B/cut"); "$B/thin" "$B/cut" "$B/out"
rm -rf "$T"; mkdir -p "$T"; sh "$H/squares.sh" "$B/out" --country --jobs 3 --to "$T"
# the railways as placed parts (layout_rails.mjs)
if [ -d "$B/cut/rails" ]; then clang++ -std=c++17 -O2 "$H/parts.cpp" -lz -o "$B/parts"; "$B/parts" library "$T/parts.gz" "$H/parts.txt" "$B/cut/rails"; "$B/parts" squares "$T" "$B/cut/rails"; fi
# the bare ground that is finer than the game's own heights, as its points (ground.cpp)
mkdir -p "$T/g" "$T/d"; clang++ -std=c++20 -O3 -ffp-contract=off -Wall -Wno-unused-function "$H/ground.cpp" -o "$B/ground"; J=6; W=; for k in 0 1 2 3 4 5; do "$B/ground" "$B/cut/ground" "$T" $k $J & W="$W $!"; done; for k in $W; do wait $k; done; "$B/ground" edges "$B/cut/lean" "$T"
sh "$H/layout_ways.sh" "$P" "$T" --no-index
node "$H/squares_index.mjs" "$T" --country --made "$B/cut/made.json"
[ -n "$2" ] || [ ! -f "$H/../../assets/real/$P/roadside.bin.gz" ] || sh "$H/layout_roadside.sh" "$P" # (what else the old roads leave, where the game has let go of them)
