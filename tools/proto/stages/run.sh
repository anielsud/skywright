#!/bin/zsh
# Stage browser dumps (SCHEMA.md): ./run.sh B [C ...] -> out/<A>/manifest.json, roads.json and the layer files.
# Runs the live path rm29 (measured levels) -> rm33 -> net/build.py with STAGE_DUMP set, in out/_build/<A> on a copy of the
# inputs they read from ../roadmesh/out (rm9, rm15/18/22, the merged mesh), so ../roadmesh/out and ../net/out are never written.
V=${RM_PY:-/private/tmp/claude-501/-Users-anielsud-Development/fd59be90-5ef8-4b51-b179-c86bf66cdc76/scratchpad/s8/venv/bin/python}
cd ${0:A:h}; RMD=${0:A:h:h}/roadmesh; NET=${0:A:h:h}/net
for a in "$@"; do
  t0=$SECONDS; B=$PWD/out/_build/$a; O=$PWD/out/$a; mkdir -p $B; rm -rf $O; mkdir -p $O
  for f in rm9_$a.npz rm9_${a}_outlines.pkl rm15_$a.npz rm18_$a.npz rm22_$a.npz rm32_$a.npz; do cp $RMD/out/$f $B/$f || { echo "$a: missing input $f"; continue 2; }; done
  STAGE_DUMP=$O $V dump_raw.py $a $B > $B/dump_raw.log 2>&1 || { echo "$a dump_raw FAIL"; tail -3 $B/dump_raw.log; continue; }
  (cd $RMD && RM_OUT=$B RM29_META_ONLY=1 $V rm29_coverage.py $a > /dev/null) || { echo "$a rm29 meta FAIL"; continue; }
  (cd $RMD && RM_OUT=$B RM29_LEVELS=measured STAGE_DUMP=$O $V rm29_coverage.py $a > $B/rm29.log 2>&1) || { echo "$a rm29 FAIL"; tail -3 $B/rm29.log; continue; }
  (cd $RMD && RM_OUT=$B STAGE_DUMP=$O $V rm33_model.py $a > $B/rm33.log 2>&1) || { echo "$a rm33 FAIL"; tail -3 $B/rm33.log; continue; }
  mkdir -p $B/net; (cd $NET && NET_RM=$B NET_OUT=$B/net STAGE_DUMP=$O $V build.py $a > $B/build.log 2>&1) || { echo "$a build FAIL"; tail -3 $B/build.log; continue; }
  $V dump.py assemble $O $a || { echo "$a assemble FAIL"; continue; }
  echo "$a stages dumped in $((SECONDS - t0)) s: $O/manifest.json ($(du -sh $O | cut -f1))"
done
