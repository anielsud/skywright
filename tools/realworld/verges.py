#!/usr/bin/env python3
"""A country road's kerbed pavement made the plain verge it is (#891): where fewer than HOUSES houses stand within REACH m, a stored square's slabs and kerb stones become the sandy edge the other country roads
have. Heights, and what is solid, stay; the kerbs' pale lines go with their stones (squares.cpp --redo keeps only those that still lie along some).

  W: any folder; SQ: the place's squares
  python3 tools/realworld/verges.py lauterbrunnen W list SQ                               W/list.bin: the squares with roads
  sh tools/bake/squares.sh SQ --country --tell W/tell.bin --of W/list.bin
  python3 tools/realworld/verges.py lauterbrunnen W cut SQ                                W/redo.bin, and W/list.bin again, of those that change
  sh tools/bake/squares.sh SQ --country --redo W/redo.bin --of W/list.bin --to W/s        (then as laneclear.py says)"""
import json, os, struct, sys
import numpy as np
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from laneclear import KINDS, SIDE, told
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); HOUSES, REACH = 10, 70.; WALK, KERB, SAND = (KINDS.index(k) for k in ('WALK', 'KERB', 'SAND'))
def listed(W, SQ): N, T = (({tuple(map(int, f[:-3].split('_'))) for f in os.listdir(f'{SQ}/{d}') if f.endswith('.gz')}) for d in 'nt'); np.array(sorted(N & T), '<i4').tofile(f'{W}/list.bin')
def cut(id_, W):
    B = json.load(open(f'{ROOT}/assets/real/{id_}/osm.json'))['buildings']; near = cKDTree([np.reshape(b[6], (-1, 2)).mean(0) for b in B if len(b[6]) >= 6]); f = open(f'{W}/redo.bin', 'wb'); on = []; n = m = 0
    for (a, c), T in told(W).items():
        any_ = False
        for D in T:
            k = np.flatnonzero((D[:, 1] == WALK) | (D[:, 1] == KERB)); m += len(k)
            if not len(k): continue
            P = D[k, 2:].reshape(-1, 3, 3)[:, :, [0, 2]].mean(1) / 100. + [a * SIDE, c * SIDE]; bare = np.array([len(q) for q in near.query_ball_point(P, REACH)]) < HOUSES; D[k[bare], 1] = SAND; n += int(bare.sum()); any_ |= bool(bare.any())
        if any_:
            on.append((a, c))
            for D in T: f.write(struct.pack('<i', len(D))); f.write(D.astype('<i4').tobytes())
    f.close(); np.array(on, '<i4').tofile(f'{W}/list.bin'); print(n, 'of', m, 'pieces of pavement and kerb made verge, in', len(on), 'squares')
if __name__ == '__main__': listed(sys.argv[2], sys.argv[4]) if sys.argv[3] == 'list' else cut(sys.argv[1], sys.argv[2])
