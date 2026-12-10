#!/bin/sh
# Run the mesher and its checks for the given areas (default A B C D): out/rm9_<A>.*, out/rm11_<A>.json, out/rm15_<A>.*
# PY: the python with numpy/shapely/triangle/scipy/matplotlib/contourpy and roadmesh_rs installed.
# Build roadmesh_rs (Rust core) into that python's venv once, and after any change to roadmesh_rs/src:
#   (rustup stable; pip install maturin)   cd roadmesh_rs && VIRTUAL_ENV=<venv> PATH=<venv>/bin:$PATH maturin develop --release
# ref/ holds the untouched Python original (rm9_points.py as of 2026-12-09) for parity: REF=1 ./run.sh, then python parity.py.
# RM_THREADS (default 8): levels meshed at once.
# REF=1 runs the reference copy in ref/ instead (outputs to ref/).
cd "$(dirname "$0")"
PY=${PY:-python3}
if [ -n "$REF" ]; then DIR=ref; export RM_OUT="$PWD/ref"; else DIR=.; export RM_OUT="$PWD/out"; fi
mkdir -p "$RM_OUT"
for a in ${@:-A B C D}; do
  (cd "$DIR" && $PY rm9_points.py $a > "$RM_OUT/rm9$a.log" 2>&1) || { echo "rm9 $a failed, see $RM_OUT/rm9$a.log"; exit 1; }
  (cd "$RM_OUT" && $PY "$OLDPWD/$DIR/rm11_kerbcheck.py" x $a > "$RM_OUT/rm11_$a.json" 2>&1)
  (cd "$DIR" && $PY rm15_fill.py $a > "$RM_OUT/rm15_$a.log" 2>&1)
  grep -h "^done\|^ \"seconds\"" "$RM_OUT/rm9$a.log" | tail -1 | sed "s/^/$a rm9 /"
done
