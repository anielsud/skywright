#!/bin/sh
# tools/bake/layout_ways.sh PLACE [FOLDER] : what drives and walks on PLACE's squares (assets/real/PLACE/squares or FOLDER), made of its old lanes: FOLDER/t, and the index beside it made again.
# lanes_cut.mjs writes the old lanes down, lanes_ways.cpp makes them the squares' and drives along each. Seconds. The squares must be there (layout_squares.sh, which runs this itself); --no-index: leave that to whoever calls.
set -e
P=${1:?a place}; H=$(cd "$(dirname "$0")" && pwd); T=${2:-$H/../../assets/real/$P/squares}; B=$(mktemp -d); trap 'rm -r "$B"' EXIT
clang++ -std=c++20 -O2 -ffp-contract=off -Wall -Wno-unused-function -I"$H/../../kern" "$H/lanes_ways.cpp" -lz -o "$B/ways"
# (--round CELLS: the land round a city, FOLDER; the city's own squares are assets/real/PLACE/squares)
if [ "$3" = --round ]; then (cd "$H/../.." && node --max-old-space-size=8000 --import ./tools/test/node/setup.mjs tools/bake/lanes_cut.mjs "$P" "$B/lanes" --round "$T" --own "$4"); rm -rf "$T/t"; "$B/ways" "$B/lanes" "$T" --city "$H/../../assets/real/$P/squares"; exit 0; fi
(cd "$H/../.." && node --import ./tools/test/node/setup.mjs tools/bake/lanes_cut.mjs "$P" "$B/lanes"); rm -rf "$T/t"; "$B/ways" "$B/lanes" "$T"
[ "$3" = --no-index ] || { T=${T%/}; cp "$T.json" "$B/was.json"; node "$H/squares_index.mjs" "$T" --country --as "$B/was.json"; }
