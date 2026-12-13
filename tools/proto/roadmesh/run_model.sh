#!/bin/zsh
# Road-model pipeline (after a first pass of run_all.sh for the area: own levels): road model (rm33) -> mesh again with the
# decks inside their own road outlines (rm9) -> smoothing + walls, no fills (rm25) -> every road's outline filled where it has
# no surface at its level (rm31) -> sidewalks/medians continuous (rm34) -> finish (rm32) -> checks (rm29/rm27) -> viewer (rm26).
V=${RM_PY:-/private/tmp/claude-501/-Users-anielsud-Development/fd59be90-5ef8-4b51-b179-c86bf66cdc76/scratchpad/s8/venv/bin/python}
cd ${0:A:h}
for a in "$@"; do
  t0=$SECONDS
  RM29_META_ONLY=1 $V rm29_coverage.py $a > /dev/null
  RM29_LEVELS=measured $V rm29_coverage.py $a > /dev/null   # (each line's own level from the scan's surfaces only - never a built mesh: rm33 refuses anything else)
  $V rm33_model.py $a > out/rm33_$a.log 2>&1 || { echo "$a rm33 FAIL"; tail -3 out/rm33_$a.log; continue; }
  $V rm33_candidates.py $a   # (places the scan can't settle: viewer pins, corrections.json decides them)
  RM9_MODEL=1 $V rm9_points.py $a > out/rm9_$a.log 2>&1 || { echo "$a rm9 FAIL"; tail -3 out/rm9_$a.log; continue; }
  RM25_NOFILL=1 $V rm25_merge.py $a > out/rm25_$a.log 2>&1 || { echo "$a rm25 FAIL"; tail -3 out/rm25_$a.log; continue; }
  rm -f out/rm31_$a.npz out/rm32_$a.npz out/rm34_$a.npz out/rm29_${a}_seeds.json
  RM31_PULL=3.0 RM31_SPANS=out/rm33_${a}_spans.json $V rm31_spans.py $a > out/rm31_$a.log 2>&1 || { echo "$a rm31 FAIL"; tail -3 out/rm31_$a.log; continue; }
  $V rm34_areafill.py $a > out/rm34_$a.log 2>&1 || { echo "$a rm34 FAIL"; tail -3 out/rm34_$a.log; }
  RM29_MODEL=1 RM29_MERGED_ONLY=1 $V rm29_coverage.py $a > /dev/null
  $V rm32_finish.py $a > out/rm32_$a.log 2>&1 || { echo "$a rm32 FAIL"; tail -3 out/rm32_$a.log; }
  RM29_MODEL=1 $V rm29_coverage.py $a > /dev/null; $V rm35_lumps.py $a > /dev/null; $V rm27_lines.py $a > /dev/null; $V rm26_view.py $a > /dev/null
  echo "$a model done in $((SECONDS - t0)) s"; $V -c "import json;j=json.load(open('out/rm29_$a.json'));print('   lumps:', json.load(open('out/rm35_$a.json'))['patches'], '  own-level coverage:', {k: j[k]['summary'] for k in ('measured', 'merged') if k in j}, '| unresolved:', len(j.get('unresolved', [])))"
  tail -1 out/rm31_$a.log | cut -c1-400
done
