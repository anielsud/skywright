#!/bin/zsh
# Road network (#638): build an area, then the viewer and the checks, into out/<A>/ (after run_model.sh for the area: the
# road model rm33 and the line meta rm29 in ../roadmesh/out). Usage: ./run.sh A [B ...]
V=${RM_PY:-/private/tmp/claude-501/-Users-anielsud-Development/fd59be90-5ef8-4b51-b179-c86bf66cdc76/scratchpad/s8/venv/bin/python}
cd ${0:A:h}; RMD=../roadmesh
for a in "$@"; do
  t0=$SECONDS; O=out/$a; mkdir -p $O
  for f in $RMD/out/*_$a* $RMD/out/base_$a; do b=${f:t}; case $b in rm29_${a}*|rm32_${a}*|rm35_${a}*|rm26_${a}*|rm27_${a}*|rm40_${a}*) ;; *) [ -e $O/$b ] || ln -s $PWD/$f $O/$b;; esac; done
  cp $RMD/out/rm29_${a}_meta.pkl $O/rm29_${a}_meta.pkl
  NET_OUT=$O $V build.py $a > $O/build.log 2>&1 || { echo "$a build FAIL"; tail -3 $O/build.log; continue; }
  [ -e $O/check_$a.json ] && cp $O/check_$a.json $O/check_$a.prev.json
  $V check.py $a $O/rm32_$a.npz --out $O/check_$a.json > $O/check.log
  $V -c "import json,sys; L=json.load(open(sys.argv[1]))['where']['lumps']; json.dump({'lumps': [{'x': q[0], 'z': q[1], 'verts': q[2], 'worst_cm': q[3], 'h': q[4]} for q in L]}, open(sys.argv[2], 'w'))" $O/check_$a.json $O/rm35_$a.json   # (the viewer's LUMP pins are the gate's lumps)
  (cd $RMD && RM_OUT=../net/$O RM29_MODEL=1 RM29_CENTRES=../net/$O/rm40_${a}_edges.pkl $V rm29_coverage.py $a > /dev/null; RM_OUT=../net/$O $V rm27_lines.py $a > /dev/null; RM_OUT=../net/$O $V rm26_view.py $a > /dev/null)
  echo "$a done in $((SECONDS - t0)) s: viewer $O/rm26_$a.html"; cat $O/check.log | head -1
done
$V gate.py "$@"
