#!/usr/bin/env python3
"""Step 1 on the 2017 classified points (#638): s1_align.py's kerb fit (ground + unclassified within 0.3 m of the ground)
run on fetch2017.py's road-band points instead of the 2013-14 3DEP ones. Writes out/p2017/s1_<area>*."""
import sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent)); import common as C, fetch2017 as F
C.OUT = C.OUT / 'p2017'
C.lidar = lambda a: dict(np.load(F.RAW / f'{a}_pts.npz'))
import s1_align
if __name__ == '__main__':
    for a in (sys.argv[1:] or ['A', 'B']): s1_align.run(a)
