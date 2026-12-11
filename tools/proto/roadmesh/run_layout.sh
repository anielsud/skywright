#!/bin/zsh
# Constructed road layout (rm40) for an area, checked along its own centre lines, into out_layout/ (after run_model.sh for the area:
# rm40 reads out/rm33_<A>_model.pkl, out/rm29_<A>_meta.pkl and out/base_<A>/ city outlines). The checks' outputs are real files in
# out_layout/, never links into out/ (rm29 writes its lines and seeds files: a link would overwrite the road-model build's).
V=${RM_PY:-/private/tmp/claude-501/-Users-anielsud-Development/fd59be90-5ef8-4b51-b179-c86bf66cdc76/scratchpad/s8/venv/bin/python}
cd ${0:A:h}; mkdir -p out_layout
for a in "$@"; do
  t0=$SECONDS
  for f in out/*_$a* out/base_$a; do b=${f:t}; case $b in rm29_${a}*|rm32_${a}*|rm35_${a}*|rm26_${a}*|rm27_${a}*|rm40_${a}*) ;; *) [ -e out_layout/$b ] || ln -s ../out/$b out_layout/$b;; esac; done
  cp out/rm29_${a}_meta.pkl out_layout/rm29_${a}_meta.pkl
  RM_OUT=out_layout $V rm40_layout.py $a > out_layout/rm40_$a.log 2>&1 || { echo "$a rm40 FAIL"; tail -3 out_layout/rm40_$a.log; continue; }
  RM_OUT=out_layout RM29_MODEL=1 RM29_CENTRES=out_layout/rm40_${a}_edges.pkl $V rm29_coverage.py $a > /dev/null
  RM_OUT=out_layout $V rm35_lumps.py $a > /dev/null; RM_OUT=out_layout $V rm27_lines.py $a > /dev/null; RM_OUT=out_layout $V rm26_view.py $a > /dev/null
  echo "$a layout done in $((SECONDS - t0)) s"; $V -c "import json;j=json.load(open('out_layout/rm29_$a.json'));l=json.load(open('out_layout/rm35_$a.json'));print('   own-level', j['merged']['summary']['OK'], '| flags>1m', len([b for b in j['merged']['breaks'] if b['m']>1]), '| node breaks', len(j['node_breaks']), '| lumps', l['patches'])"
done
