#!/bin/sh
# city_in.sh WORK TRAFFIC OUT [SIGNS] : what plan/city.sh of the road pipeline baked, put together as the game reads it (tools/bake/SQUARES.md): OUT/n f t p, parts.gz, buildings.gz, farcity.bin.gz, index.json.
# WORK: city.sh's work folder; TRAFFIC: its folder of traffic; OUT: a new folder. SIGNS: the road signs' folder (plan/signs; WORK/signs if not said, and where that is not there, none: the game then keeps its own). LAND (in the environment): a file that names the squares round the city, if they are others than now. Nothing in the game is changed: point assets/real/nyc/squares at OUT and copy OUT/index.json to assets/real/nyc/squares.json.
set -e
G=$(cd "$(dirname "$0")/../.." && pwd); W=$1; T=$2; S=$3; R=${4:-$W/signs}; O=$(cd "$T/.." && pwd); X=$(mktemp -d); trap 'rm -r "$X"' EXIT; N="node --import ./tools/test/node/setup.mjs"
[ ! -e "$S" ] || { echo "$S is there already"; exit 2; }; if [ -e "$R/parts.bin.gz" ]; then set -- "$R"; elif [ $# -gt 3 ]; then echo "no signs in $R"; exit 2; else set --; echo "no signs"; fi; mkdir -p "$S/n" "$S/f" "$S/t" "$S/p"; cd "$G"
t(){ echo "== $(date +%T) $*"; }
near(){ for f in "$W"/near/*.gz; do cp -c "$f" "$S/n/"; done; }; far(){ for f in "$W"/far/*.gz; do cp -c "$f" "$S/f/"; done; }
# (made into the game's format, each file read back and compared; none where there is no ground)
ways(){ clang++ -std=c++20 -O2 -ffp-contract=off -Ikern tools/bake/ways.cpp -lz -o "$X/ways"; "$X/ways" "$T" "$S/t" "$W/near"; }
parts(){ set -- "$O/design_els_r3" "$O/design_rail_d" "$O/design_rail_open" "$O/design_rail_tall" "$O/design_rail_o" "$O/design_rail_oopen" "$W/props" "$@"; clang++ -std=c++17 -O2 tools/bake/parts.cpp -lz -o "$X/parts"; "$X/parts" squares "$S" "$@" --bridges assets/real/nyc/bridges.bin.gz; "$X/parts" library "$S/parts.gz" tools/bake/parts.txt "$@"; }
near & a=$!; far & b=$!; ways & c=$!; parts "$@" & d=$!; for p in $a $b $c $d; do wait $p; done; t files
sh tools/bake/squares.sh "$S"; t squares # (n and f made into the game's format in place, every square opened again and compared)
node tools/bake/fits.mjs "$W/buildings/setbacks.bin.gz" "$S"; node tools/bake/fits_keep.mjs "$S" assets/real/nyc/squares; node tools/bake/looks.mjs "$S"; t buildings
IX="node tools/bake/squares_index.mjs $S --out $S/index.json --water --land ${LAND:-assets/real/nyc/squares.json}"; OFF='sign_*'
$IX --off "$OFF"; t index; $N tools/bake/farcity.mjs nyc "$S"; t farcity; $IX --off "$OFF"; t done; du -sh "$S"/*
