"""No tree on a railway (#1024): the trees that stood on New York's tracks, platforms and the AirTrain's way, or so near that they grew through them, taken out of the three files the game's trees come from.

     ~/.cache/skywright-real/venv/bin/python tools/bake/railclear.py        (after airtrain.py and stations.py; and again after tools/realworld/streettrees.py, yardtrees.py or the map of woods: the same run twice changes nothing)

trees.bin.gz (the street-tree count) and yards.bin.gz (yards and lawns): the trees themselves. cover.png (where woods grow, 6.8 m a pixel): its pixels there become lawn, 1. Tracks under the ground clear nothing."""
import gzip, struct
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
import railset, railways
NYC = Path(__file__).resolve().parents[2] / 'assets/real/nyc'; CELL = 275; X0, Z0, SIDE = -17000, -8500, 28000      # (the cover map's corner and side, m)
ROOM = dict(track=4., air=6.2, st=3.6)      # how near its middle a trunk may not stand


def about():
    """points along everything to be kept clear, and how wide"""
    P, names = railways.placed(str(NYC / 'squares'), lambda k: 'air' if k in ('air_track', 'air_yard') else 'track' if k == 'track' or k.startswith('panel') and not k.startswith('panel_') else 'st' if k in ('st_edge', 'st_slab', 'st_steps', 'st_house') else None); out = []
    for k, r in ROOM.items():
        T = P[k]; long = np.array([5. if names[int(n)][-1] not in '4' and k != 'track' else 19.8 if names[int(n)][-1] == '4' else 4.95 for n in T[:, 6]]) * T[:, 4]
        for u in np.linspace(-.5, .5, 9): m = (long > 6) | (np.isclose(abs(u), .5) | (u == 0)); d = (u * long)[m]; out.append(np.column_stack([T[m, 0] + np.sin(T[m, 3]) * d, T[m, 1], T[m, 2] + np.cos(T[m, 3]) * d, np.full(m.sum(), r)]))
    q = np.concatenate(out); g = railset.heights(NYC / 'squares', q[:, [0, 2]]); return q[~(q[:, 1] < g - 1.2)]


def trees(path, T, R):
    z = gzip.decompress(path.read_bytes()); n, = struct.unpack_from('<I', z, 4); ci, cj = np.frombuffer(z, '<i2', 2 * n, 8).reshape(2, n); s = np.frombuffer(z, '<u4', n + 1, 8 + 4 * n); m = int(s[-1]); o = 12 + 8 * n
    fx, fz = np.frombuffer(z, '<u2', 2 * m, o).reshape(2, m); d = np.frombuffer(z, 'u1', m, o + 4 * m); assert o + 5 * m == len(z); of = np.repeat(np.arange(n), np.diff(s.astype(int))); p = np.column_stack([ci[of] * CELL + fx / 100, cj[of] * CELL + fz / 100])
    gone = np.zeros(m, bool)
    for r in np.unique(R): gone |= cKDTree(T[R == r]).query(p, distance_upper_bound=r)[0] < r
    k = ~gone; c = np.bincount(of[k], minlength=n); on = c > 0; print(path.name, gone.sum(), 'of', m, 'trees taken out')
    if gone.any(): path.write_bytes(gzip.compress(b'STR1' + struct.pack('<I', on.sum()) + ci[on].tobytes() + cj[on].tobytes() + np.r_[0, np.cumsum(c[on])].astype('<u4').tobytes() + fx[k].tobytes() + fz[k].tobytes() + d[k].tobytes(), 9, mtime=0))


def main():
    q = about(); T, R = q[:, [0, 2]], q[:, 3]; print(len(q), 'places to keep clear'); [trees(NYC / f, T, R) for f in ('trees.bin.gz', 'yards.bin.gz')]
    A = np.array(Image.open(NYC / 'cover.png')); n = len(A); s = SIDE / n; hit = np.zeros(A.shape, bool)
    for a in (-1, -.5, 0, .5, 1):      # (every pixel any of it touches)
        for b in (-1, -.5, 0, .5, 1): i, j = ((T[:, 0] + a * R - X0) / s).astype(int), ((T[:, 1] + b * R - Z0) / s).astype(int); o = (i >= 0) & (j >= 0) & (i < n) & (j < n); hit[j[o], i[o]] = True
    hit &= A > 1; print('cover.png', hit.sum(), 'pixels of woods made lawn')
    if hit.any(): A[hit] = 1; Image.fromarray(A).save(NYC / 'cover.png', optimize=True)


if __name__ == '__main__': main()
