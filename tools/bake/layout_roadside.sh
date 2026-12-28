#!/bin/sh
# tools/bake/layout_roadside.sh PLACE [FOLDER] : what else PLACE's old roads leave it: assets/real/PLACE/roadside.bin.gz (kern/roadside.h) and, on its squares (assets/real/PLACE/squares or FOLDER), their street lamps:
# FOLDER/p, FOLDER/parts.gz, and the index beside it made again. roadside.mjs reads both off the place made the old way, parts.cpp packs the lamps. Half a minute. The squares and the old files must be there.
# A city's (assets/real/PLACE/round is there): the lamps of the land round it, among what stands there already, and the city's index, its `round` made again; the city's own squares have theirs.
set -e
P=${1:?a place}; H=$(cd "$(dirname "$0")" && pwd); T=${2:-$H/../../assets/real/$P/squares}; T=${T%/}; B=$(mktemp -d); trap 'rm -r "$B"' EXIT
if [ -z "$2" ] && [ -d "$H/../../assets/real/$P/round" ]; then
  T="$H/../../assets/real/$P/round"; clang++ -std=c++17 -O2 "$H/parts.cpp" -lz -o "$B/parts"; (cd "$H/../.." && node --max-old-space-size=8000 --import ./tools/test/node/setup.mjs tools/bake/roadside.mjs "$P" "$B/lamps")
  grep -qx road_lamp "$T/p/names.txt" || { "$B/parts" library "$B/lamps.gz" "$H/parts.txt" "$B/lamps"; "$B/parts" join "$B/all.gz" "$T/parts.gz" "$B/lamps.gz"; cp "$B/all.gz" "$T/parts.gz"; }
  "$B/parts" add "$T" "$B/lamps"; node "$H/squares_index.mjs" "$H/../../assets/real/$P/squares.json" --round "$T"; exit 0
fi
index() { cp "$T.json" "$B/was.json"; node "$H/squares_index.mjs" "$T" --country --as "$B/was.json"; }
if [ -f "$T/p/names.txt" ] && grep -qxv road_lamp "$T/p/names.txt"; then # (its railways' track is a set of parts too: the lamps come beside it)
  clang++ -std=c++17 -O2 "$H/parts.cpp" -lz -o "$B/parts"; (cd "$H/../.." && node --import ./tools/test/node/setup.mjs tools/bake/roadside.mjs "$P" "$B/lamps")
  grep -qx road_lamp "$T/p/names.txt" || { "$B/parts" library "$B/lamps.gz" "$H/parts.txt" "$B/lamps"; "$B/parts" join "$B/all.gz" "$T/parts.gz" "$B/lamps.gz"; cp "$B/all.gz" "$T/parts.gz"; }
  "$B/parts" add "$T" "$B/lamps"; index; exit 0
fi
rm -rf "$T/p" "$T/parts.gz"; index # (without the lamps of a bake before: the old roads leave out those the squares have)
clang++ -std=c++17 -O2 "$H/parts.cpp" -lz -o "$B/parts"; (cd "$H/../.." && node --import ./tools/test/node/setup.mjs tools/bake/roadside.mjs "$P" "$B/lamps")
mkdir -p "$T/p"; "$B/parts" library "$T/parts.gz" "$H/parts.txt" "$B/lamps"; "$B/parts" squares "$T" "$B/lamps"
index
