#!/bin/zsh
# Stage 6 (structures) on a measured set (default area B: 6 chunks), then stage 8's export with them. See README.md.
#   tools/proto/structures/run.sh                 structures, the export's sheets (not written to the game), checks
#   tools/proto/structures/run.sh --pack          ... and the surface files and index entries written (assets/real/nyc/layout)
#   tools/proto/structures/run.sh --pack --bake   ... and the keyed bakes that read them (lanes, setbacks, ground map),
#                                                 one after another under /tmp/sky-bake.lock
#   env: S6_PY (a python with numpy, scipy, shapely, triangle, matplotlib), S8_SET (the set's box), BEFORE_TIN (a tin dir
#   of the state before, for the checks. before numbers), BEFORE_S6 (its structures dir: C6 before), BAKE_WORKERS (the bakes' workers, default 2)
set -e
REPO=$(cd "$(dirname "$0")/../../.." && pwd); cd "$REPO"
P=${S6_PY:-python3}; OUT=${S6_OUT:-$HOME/.cache/skywright-real/nyc/planimetric/city/structures}; CITY=$HOME/.cache/skywright-real/nyc/planimetric/city
export S8_SET=${S8_SET:--6000,-3500,-5000,-2000}
CH=(${(s: :)$(python3 -c "import os; x0,z0,x1,z1=map(float,os.environ['S8_SET'].split(',')); print(' '.join(f'{i},{j}' for i in range(int(x0//500),int(x1//500)) for j in range(int(z0//500),int(z1//500))))")})
mkdir -p $OUT/prep $OUT/gc $OUT/tin; ln -sfn $CITY/ground/checked $OUT/gc/checked; ln -sfn $CITY/dem $OUT/gc/dem
for c in $CH; do [ -f $OUT/prep/prep_${c/,/_}.json ] || NEED=1; done
[ -n "$NEED" ] && node --import ./tools/test/node/setup.mjs tools/proto/stage8/prep.mjs $OUT/prep $CH
$P -I tools/proto/structures/structures.py $OUT $OUT/prep $OUT/gc > $OUT/structures.log
S6_DIR=$OUT S8_BUDGET=${S8_BUDGET:-200000} $P -I tools/proto/stage8/tile_tin.py $OUT/prep $OUT/tin $OUT/gc $CH > $OUT/tin.log
$P -I tools/proto/structures/checks.py $OUT $OUT/prep $OUT/gc $OUT/checks.json after=$OUT/tin ${BEFORE_TIN:+before=$BEFORE_TIN} ${BEFORE_S6:+before_s6=$BEFORE_S6} probe=$OUT/probe_pts.json > /dev/null
echo "stage 6: $OUT/structures.json, checks $OUT/checks.json"
L=/tmp/sky-bake.lock
if [[ " $* " == *" --pack "* ]]; then  # (under the lock: stage 7's addpaint.mjs rewrites the same files under it)
  until (set -o noclobber; echo "sw-lidarproto stage 6 pack/bakes $$ $(date)" > $L) 2>/dev/null; do sleep 15; done; HAVE=1; trap 'rm -f $L' EXIT
  node --import ./tools/test/node/setup.mjs tools/proto/stage8/pack.mjs $OUT/tin $CH > $OUT/pack.log; echo "packed: $OUT/pack.log"
fi
if [[ " $* " == *" --bake "* ]]; then
  [ -n "$HAVE" ] || { until (set -o noclobber; echo "sw-lidarproto stage 6 keyed bakes $$ $(date)" > $L) 2>/dev/null; do sleep 15; done; HAVE=1; trap 'rm -f $L' EXIT; }
  export BAKE_WORKERS=${BAKE_WORKERS:-2}
  for step in lanes setbacks groundmap; do node --import ./tools/test/node/setup.mjs tools/bake/$step.mjs nyc > $OUT/bake_$step.log 2>&1; echo "$step: $(tail -1 $OUT/bake_$step.log | cut -c1-200)"; done
fi
[ -n "$HAVE" ] && rm -f $L; trap - EXIT  # (only the lock this run took)
if [[ " $* " == *" --pack "* ]]; then
  S6_PROBE=$OUT/probe_pts.json S6_OUT=$OUT/checks_game.json node --import ./tools/test/node/setup.mjs tools/test/node/probe.mjs once nyc tools/proto/structures/checks.mjs > /dev/null
  echo "in game: $OUT/checks_game.json"
fi
