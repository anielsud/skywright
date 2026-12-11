#!/bin/zsh
# Whole road-model pipeline for the given areas: mesh (rm9), fills (rm15, rm18, rm22), merge + centre-line hole loop (rm25/rm27), viewer (rm26).
V=${RM_PY:-/private/tmp/claude-501/-Users-anielsud-Development/fd59be90-5ef8-4b51-b179-c86bf66cdc76/scratchpad/s8/venv/bin/python}
cd ${0:A:h}
for a in "$@"; do
  t0=$SECONDS
  $V rm9_points.py $a > out/rm9_$a.log 2>&1 || { echo "$a rm9 FAIL"; continue; }
  $V rm15_fill.py $a > out/rm15_$a.log 2>&1 || { echo "$a rm15 FAIL"; continue; }
  $V rm18_stage2.py $a > out/rm18_$a.log 2>&1 || { echo "$a rm18 FAIL"; continue; }
  $V rm22_underpass.py $a > out/rm22_$a.log 2>&1 || { echo "$a rm22 FAIL"; continue; }
  rm -f out/rm27_${a}_seeds.json out/rm29_${a}_seeds.json out/rm29_$a.json out/rm31_$a.npz out/rm31_$a.json out/rm32_$a.npz out/rm32_$a.json out/rm34_$a.npz
  $V rm25_merge.py $a > out/rm25_$a.log 2>&1 || { echo "$a rm25 FAIL"; continue; }
  for it in 1 2 3 4 5; do
    n=$(RM29_MERGED_ONLY=1 $V rm29_coverage.py $a | grep -o '[0-9]* new' | grep -o '[0-9]*')
    [[ "$n" == "0" ]] && break
    $V rm31_spans.py $a > out/rm31_$a.log 2>&1 || { echo "$a rm31 FAIL"; tail -3 out/rm31_$a.log; break; }
  done
  $V rm32_finish.py $a > out/rm32_$a.log 2>&1 || { echo "$a rm32 FAIL"; tail -3 out/rm32_$a.log; }
  $V rm29_coverage.py $a > /dev/null; $V rm27_lines.py $a > /dev/null
  $V rm26_view.py $a > /dev/null
  echo "$a done in $((SECONDS - t0)) s (merge iterations: $it)"; $V -c "import json;j=json.load(open('out/rm29_$a.json'));print('   own-level coverage:', {k: j[k]['summary'] for k in ('measured', 'merged') if k in j}, '| unresolved:', len(j.get('unresolved', [])))"
done
