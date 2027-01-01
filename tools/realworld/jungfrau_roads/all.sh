#!/bin/sh
# all.sh [draw|bake]: from the network to the ground's pieces (about 2 min); each step's words in its .log
export DRAW_KEEP_OFF=1; set -e; R=$HOME/.cache/skywright-real/lauterbrunnen/roads; cd $R; PY=$HOME/.cache/skywright-real/venv/bin/python; P=repo/tools/proto/plan; export PYTHONPATH=$R
t(){ echo "$(date +%T) $*"; }
if [ "$1" != draw ] && [ "$1" != bake ]; then t net; rm -f w/cross.json; $PY jnet.py > net.log 2>&1; $PY cross.py > cross.log; $PY jnet.py > net.log 2>&1; $PY ways.py; t streets; HOME=$R/home ROOM_LOG=$R/room.log b/streets $R/d1 4 > streets.log 2>&1; t export; HOME=$R/home DESIGN_OUT=$R/d1 DESIGN_B=$R/b_out DESIGN_RAIL=$R/rail DESIGN_ELS=$R/rail $PY $P/draw/export.py $R/in > export.log 2>&1; $PY -c "
import struct; open('in/areas.bin','wb').write(struct.pack('<q',0)); open('in/lots.bin','wb').write(struct.pack('<2i',0,0))"; b/draw in --walks > walks.log 2>&1; $PY -c "
import struct; open('in/lots.bin','wb').write(struct.pack('<2i',0,0))"; fi
if [ "$1" != bake ]; then t draw; $PY pick.py > pick.log; b/draw in all --threads 6 $(cat sel.txt) > draw.log 2>&1; tail -1 draw.log | cut -c1-200; fi
t ground; $PY link.py; BAKE_THREADS=6 BAKE_TELL=$R/w/new.bin gb/bake_ground $R/sel - 15 2 > ground.log 2>&1; grep -E 'total|told|off by' ground.log; t done
