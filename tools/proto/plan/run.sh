#!/bin/zsh
# Stage 4 (plan shape), citywide. SNAPSHOT=1 first copies today's stage 2 network / observed / queue files into plan/snapshot/
# (the build reads only the snapshot). PLAN_PROCS (default 3) sets the process count of the two tile passes.
set -e
H=${0:A:h}; V=~/.cache/skywright-real/nyc/planimetric/city/.venv/bin/python
C=~/.cache/skywright-real/nyc/planimetric/city; S=$C/plan/snapshot; mkdir -p $C/plan/logs
if [[ "$SNAPSHOT" == 1 || ! -f $S/network/roads.json ]]; then
  mkdir -p $S/network $S/observed $S/queue
  cp -p $C/network/{roads.json,junctions.json,nodes.npz,levels.pkl,samples.npz,network_report.json,levels_report.json} $S/network/
  cp -p $C/observed/observed.npz $S/observed/
  cp -p $C/queue/handover.json $S/queue/ 2>/dev/null || true
  date '+%Y-%m-%d %H:%M:%S %Z' > $S/SNAPSHOT_TIME
fi
t0=$(date +%s)
for s in stations sections assemble junctions checks; do
  echo "== $s"; $V -I $H/$s.py > $C/plan/logs/$s.log 2>&1 || { tail -20 $C/plan/logs/$s.log; exit 1; }
  tail -1 $C/plan/logs/$s.log
done
echo "wall $(( $(date +%s) - t0 )) s" | tee $C/plan/logs/wall.txt
