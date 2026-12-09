"""Step 7 (#638): the compact product the layout bake reads for the measured surface (roads.json "surface").

Per area, one JSON file in OUT/bake/surface_<a>.json:
  x0, z0, res, nx, nz   the 1 m grid (index [j = z - z0, i = x - x0])
  h                     base64 int16 cm: the ground roads' measured top surface (step 5's `lower` where a deck stands
                        over a ground street, else step 5's `height`), on roadbed cells only; -32768 elsewhere
  f                     base64 uint8 per cell: 1 roadbed, 2 on a 2017 deck (s2b deck), 4 a lower street under a deck
  tarmac, pave          the 2022 planimetric outlines in the game frame, integer cm: [[outer, hole, ...], ...]
                        (tarmac: Roadbed; pave: Sidewalk and Median)
The bake (tools/bake/surface.mjs) never reads the raw downloads or the network.
"""
import base64, json, sys
import numpy as np
from common import OUT, CACHE, rings

def ring_cm(r):
    a = np.round(np.asarray(r) * 100).astype(np.int64)
    keep = [0] + [k for k in range(1, len(a)) if (a[k] != a[k - 1]).any()]
    a = a[keep]
    if len(a) > 1 and (a[0] == a[-1]).all(): a = a[:-1]
    return a.tolist()

def polys(a, layers):
    out = []
    for layer in layers:
        g = json.loads((CACHE / 'raw' / f'{a}_{layer}.geojson').read_text())
        for f in g['features']:
            if not f.get('geometry'): continue
            for kind, rs in rings(f['geometry']):
                if kind != 'poly': continue
                rr = [ring_cm(r) for r in rs]
                rr = [r for r in rr if len(r) >= 3]
                if rr: out.append(rr)
    return out

def main(areas):
    (OUT / 'bake').mkdir(exist_ok=True)
    for a in areas:
        s2 = np.load(OUT / f's2b_{a}.npz'); s5 = np.load(OUT / f's5_{a}.npz')
        M, deck = s2['M'], s2['deck']; H, LO = s5['height'], s5['lower']
        top = np.where(np.isfinite(LO), LO, H)
        ok = (M == 1) & np.isfinite(top)
        h = np.where(ok, np.round(top * 100), -32768).astype('<i2')
        f = ((M == 1) * 1 | (deck & (M == 1)) * 2 | (np.isfinite(LO) & (M == 1)) * 4).astype(np.uint8)
        nz, nx = M.shape
        d = {'area': a, 'x0': float(s2['x0']), 'z0': float(s2['z0']), 'res': float(s2['res']), 'nx': nx, 'nz': nz,
             'h': base64.b64encode(h.tobytes()).decode(), 'f': base64.b64encode(f.tobytes()).decode(),
             'tarmac': polys(a, ['roadbed']), 'pave': polys(a, ['sidewalk', 'median']),
             'sources': {'outlines': 'NYC Planimetric 2022', 'heights': 'NYC 2017 LiDAR (steps 2b, 5)'}}
        p = OUT / 'bake' / f'surface_{a}.json'; p.write_text(json.dumps(d, separators=(',', ':')))
        print(a, p, f'{p.stat().st_size / 1e6:.2f} MB', 'roadbed cells', int(ok.sum()), 'polys', len(d['tarmac']), len(d['pave']))

if __name__ == '__main__':
    main(sys.argv[1:] or ['A', 'B'])
