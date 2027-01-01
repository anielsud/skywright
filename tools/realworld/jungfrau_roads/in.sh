#!/bin/sh
# in.sh: what was cut, and the lanes, into the game; its index
R=$HOME/.cache/skywright-real/lauterbrunnen/roads; cd $HOME/Development/sw-loop; Q=assets/real/lauterbrunnen/squares; cp $R/w/s/n/*.gz $Q/n/; cp $R/w/s/f/*.gz $Q/f/; cp $R/w/t/*.gz $Q/t/
for f in $R/w/p/*.gz; do cp $f $Q/p/; done
node tools/bake/squares_index.mjs $Q --country lauterbrunnen --as $Q.json --photo assets/real/lauterbrunnen/photo.json | tail -4
