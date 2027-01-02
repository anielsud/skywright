#!/bin/sh
# after.sh [base|waters]: what a new bake of the Jungfrau's roads needs besides (all.sh before it, rest.sh between):
#   base     the map's heights and rivers as they were before their beds were cut ($R/w/base: hi.bin.gz and the two beds the stored squares have), since each cut starts from the one before; and the squares the game has made itself till
#            now where a road comes, written down (new_squares.mjs: $R/w/want.bin), into $R/w/was, list.bin and tell.bin
#   waters   in this order: the rivers' beds, the Aare at the lakes' level, the shores, the small streams' heights, what hangs at the tunnels' mouths, the index. About 2 minutes
set -e; R=$HOME/.cache/skywright-real/lauterbrunnen/roads; PY=$HOME/.cache/skywright-real/venv/bin/python; cd "$(dirname "$0")/../../.."; A=assets/real/lauterbrunnen; Q=$A/squares; N="node --max-old-space-size=8000 --import ./tools/test/node/setup.mjs"; X=$R/w/after; mkdir -p $X; t(){ echo "$(date +%T) $*"; }
index(){ node tools/bake/squares_index.mjs $Q --country lauterbrunnen --as $A/squares.json --photo $A/photo.json | tail -1; }
said(){ "$@" > $X/log 2>&1 || { cat $X/log >&2; exit 1; }; tail -1 $X/log; }   # (what a step says last; all of it, and the end, when it fails: a pipe would hide that, #1069)
tell(){ said sh tools/bake/squares.sh $Q --country --tell $1/tell.bin --of $1/list.bin; }
redo(){ rm -rf $1/s; mkdir -p $1/s; said sh tools/bake/squares.sh $Q --country --redo $1/redo.bin --of $1/$2 --to $1/s; cp $1/s/n/*.gz $Q/n/; cp $1/s/f/*.gz $Q/f/; }
if [ "$1" = base ]; then
  git checkout HEAD -- $Q/g $Q/d
  cp $R/w/base/hi.bin.gz $A/; $PY -c "
import json; f='$A/osm.json'; j=json.load(open(f)); j['beds']=json.load(open('$R/w/base/beds.json')); j['streams']=json.load(open('$R/w/base/streams.json')); j.pop('brooks',None); json.dump(j,open(f,'w'),separators=(',',':'))"
  cp $R/w/base/squares.json $A/squares.json; $N tools/realworld/new_squares.mjs lauterbrunnen $R/w/want.bin $X/more; rm -rf $X/new; mkdir -p $X/new; said sh tools/bake/squares.sh $X/new --country --new --redo $X/more.tell --of $X/more.list --to $X/new
  rm -rf $X/in; $N tools/bake/ground_in.mjs lauterbrunnen $X/in; $PY -c "
import json,os; g=json.load(open('$X/more.json'))['g']; still={f'{a}_{g[i]}' for i in range(0,len(g),3) for a in range(g[i+1],g[i+2]+1)}
for f in os.listdir('$X/in'): f in still and os.remove('$X/in/'+f)"; clang++ -std=c++20 -O3 -ffp-contract=off -Wno-unused-function tools/bake/ground.cpp -o $X/ground; $X/ground edges $X/in $X/new   # (the crags' shading along the borders of those that were rugged)
  for l in n f; do cp $X/new/$l/*.gz $R/w/was/$l/; cp $R/w/was/$l/*.gz $Q/$l/; done; cat $R/w/base/list.bin $X/more.list > $R/w/list.bin; cat $R/w/base/tell.bin $X/more.tell > $R/w/tell.bin; cp $X/more.json $A/squares.json; $PY -c "
import json,os; g=json.load(open('$A/squares.json'))['g']; has={f'{a}_{g[i]}.bin' for i in range(0,len(g),3) for a in range(g[i+1],g[i+2]+1)}
for d in 'gd':
  for f in os.listdir('$Q/'+d): f in has or (os.remove(f'$Q/{d}/{f}'), print('stored now, no crags of its own', d, f))"; index; exit 0
fi
W=$X/rivers; mkdir -p $W; t rivers; said $PY tools/realworld/rivers.py lauterbrunnen $W list $Q Kander Simme Emme Engstlige Chirel; tell $W; said $PY tools/realworld/rivers.py lauterbrunnen $W cut $Q; redo $W list2.bin
W=$X/lake; mkdir -p $W; t Aare; said $PY tools/realworld/rivers.py lauterbrunnen $W lakelist $Q; tell $W; said $PY tools/realworld/rivers.py lauterbrunnen $W lakecut $Q; redo $W list2.bin
W=$X/shores; mkdir -p $W; t shores; said $PY tools/realworld/shores.py lauterbrunnen $W list $Q; $N tools/realworld/shore_sides.mjs lauterbrunnen $W/sides.json; tell $W; said $PY tools/realworld/shores.py lauterbrunnen $W cut $Q; redo $W list2.bin; index
W=$X/brooks; rm -rf $W; mkdir -p $W; t streams; for k in 0 1 2; do $N tools/realworld/brooks.mjs lauterbrunnen $W $k 3 & done; wait; node tools/realworld/brooks.mjs lauterbrunnen $W join 3
t mouths; git checkout HEAD -- $Q/parts.gz $Q/p/names.txt; rm -rf $R/w/mo; mkdir -p $R/w/mo; (cd $R; DRAW_KEEP_OFF=1 b/draw in w/mo/out --threads 4 --parts w/mo --mouths > w/mo.log 2>&1); $PY tools/realworld/jungfrau_roads/mouths.py $R/w/mo $Q | grep -v "^then"; index; t done
