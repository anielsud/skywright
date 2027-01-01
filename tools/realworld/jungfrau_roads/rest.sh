#!/bin/sh
# rest.sh: after all.sh: squares, lanes, lamps, streets, into the game; then what is left over there goes
R=$HOME/.cache/skywright-real/lauterbrunnen/roads; cd $R; P=$HOME/.cache/skywright-real/venv/bin/python; export PYTHONPATH=$R; N=$(date +%s); mv w/t w/t.$N; mv w/s w/s.$N; mkdir -p w/t w/s
touch w/lanes.wait; (sh traffic.sh > traffic.out 2>&1 && w/b/ways $R/traffic $R/w/t $R/w/was/n > ways.out 2>&1 && node lanes_out.mjs $R/w/t $R/w/lanes.bin; echo "lanes $?"; rm w/lanes.wait) & sh put.sh > put.out 2>&1; wait; grep -E "exit|cut;|highest|written" put.out | cut -c1-300; tail -1 ways.out; $P lamps.py | tail -1; $P streets_in.py | tail -2
cd $HOME/Development/sw-loop; $P - <<'P'
import os
R=os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/roads/w/'); Q='assets/real/lauterbrunnen/squares/'
for f in os.listdir(Q+'t'):
    if not os.path.exists(R+'t/'+f): print('no lanes any more',f); os.remove(Q+'t/'+f)
for f in os.listdir(R+'p'):
    if f.endswith('.none') and os.path.exists(Q+'p/'+f[:-5]+'.gz') and not os.path.exists(R+'p/'+f[:-5]+'.gz'): print('no lamps any more',f); os.remove(Q+'p/'+f[:-5]+'.gz')
P
sh $R/in.sh
