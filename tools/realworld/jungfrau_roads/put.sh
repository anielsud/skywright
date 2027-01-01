#!/bin/sh
# put.sh [a_c ...]: gap, cut, and into the game's folder (of the squares as they were: $R/w/was, made once)
R=$HOME/.cache/skywright-real/lauterbrunnen/roads; PY=$HOME/.cache/skywright-real/venv/bin/python; cd $HOME/Development/sw-loop; Q=assets/real/lauterbrunnen/squares
[ -d $R/w/was ] || { mkdir -p $R/w/was; git archive HEAD $Q | tar -x -C $R/w/was --strip-components 4; }
$PY tools/realworld/newroads.py $R/w gap "$@" > $R/gap.log 2>&1 && while [ -f $R/w/lanes.wait ]; do sleep 1; done && $PY tools/realworld/newroads.py $R/w cut "$@" > $R/cut.log 2>&1 && sh tools/bake/squares.sh $R/w/was --country --redo $R/w/redo.bin --marks $R/w/marks.bin --of $R/w/list2.bin --to $R/w/s > $R/redo.log 2>&1; echo "exit $?"; tail -3 $R/gap.log $R/cut.log $R/redo.log | cut -c1-600
