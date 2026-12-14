#!/bin/zsh
# Stage 7 prototype on area B: stage 4's lane placement into the markings of the whole-chunk surface files.
#   tools/proto/stage7/run.sh OUTDIR            (after tools/proto/plan/run.sh, and with area B's surface files in place:
#                                                tools/proto/stage8; the surface files are rewritten under /tmp/sky-bake.lock)
#  1 today.mjs   today's shader markings in the chunks, as polylines (the checks' "before"; read before addpaint)
#  2 paint.py    markings and lane paths from the plan (lines.npz, paths.npz, junctions.json)
#  3 addpaint.mjs heights from the chunk's surface, the markings into each surface file (`p`), lanes linked to traffic
#  4 checks.py   marking length in the roadbed, edge lines to the kerb, paint in junction areas, crosswalk spans, lane widths
set -e
H=${0:A:h}; R=${H:h:h:h}; V=~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python; O=${1:?OUTDIR}; mkdir -p $O
CH=(${=S7_CHUNKS:--12,-5 -12,-6 -12,-7 -11,-5 -11,-6 -11,-7})
cd $R
[[ -f $O/today_marks.json ]] || node --import ./tools/test/node/setup.mjs $H/today.mjs $O/today_marks.json $CH
$V -I $H/paint.py $O $CH
until (set -o noclobber; echo "stage7 addpaint $$ $(date)" > /tmp/sky-bake.lock) 2>/dev/null; do echo "waiting for /tmp/sky-bake.lock: $(cat /tmp/sky-bake.lock 2>/dev/null)"; sleep 30; done
{ node --import ./tools/test/node/setup.mjs $H/addpaint.mjs $O $CH > $O/addpaint.log 2>&1; } always { rm -f /tmp/sky-bake.lock }
tail -12 $O/addpaint.log
$V -I $H/checks.py $O ${BEFORE_STATIONS:-} > $O/checks7.log 2>&1; tail -5 $O/checks7.log
