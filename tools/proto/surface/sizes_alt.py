#!/usr/bin/env python3
"""#638 fetch alternatives, measured on the test areas without new downloads (headers and cached files):
  DEM: bytes of the COG tiles over the road band at each overview level (1 ft, 2 ft, 4 ft, 8 ft) from the tile byte counts;
  EPT: bytes of the nodes (all depths) over the DECK mask + 10 m only (points needed for deck tops alone)."""
import io, json, math, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent)); import common as C, fetch2017 as F
from scipy import ndimage

def dem_levels(a):
    import tifffile
    g2s, *_ = F.tf(); b = np.load(F.RAW / f'{a}_band.npz'); band = b['band']; x0, z0 = float(b['x0']), float(b['z0'])
    jj, ii = np.nonzero(band); lon, lat = C.game2ll(x0 + ii + .5, z0 + jj + .5); X, Y = g2s.transform(lon, lat)
    out = {}
    for f, tx0, ty0, w, h in F.vrt_tiles():
        inn = (X >= tx0) & (X < tx0 + w) & (Y <= ty0) & (Y > ty0 - h)
        if not inn.any(): continue
        head, _ = F.cached(f'dem/{f}.head', lambda: F.curl(F.DEM + f, (0, 1 << 20)))
        t = tifffile.TiffFile(io.BytesIO(head + b'\0' * 16))
        for L, p in enumerate(t.pages):
            sc = 2 ** L; ntx = math.ceil(p.imagewidth / p.tilewidth)
            col = ((X[inn] - tx0) / sc // p.tilewidth).astype(int); row = ((ty0 - Y[inn]) / sc // p.tilelength).astype(int)
            ks = set((row * ntx + col).tolist()); out[f'{sc}ft'] = out.get(f'{sc}ft', 0) + int(sum(p.databytecounts[k] for k in ks))
    return out

def ept_decks(a):
    from pyproj import Transformer
    s2 = np.load(C.OUT / f's2b_{a}.npz'); deck = ndimage.binary_dilation(s2['deck'], iterations=10); x0, z0 = float(s2['x0']), float(s2['z0'])
    jj, ii = np.nonzero(deck[::5, ::5]); lon, lat = C.game2ll(x0 + ii * 5, z0 + jj * 5)
    UX, UY = Transformer.from_crs('EPSG:4326', 'EPSG:6347', always_xy=True).transform(lon, lat)
    occ = set(zip((UX // 25).astype(int).tolist(), (UY // 25).astype(int).tolist()))
    info = json.loads((F.RAW / 'ept/ept.json').read_text()); B = info['bounds']; hier = {}
    for p in (F.RAW / 'ept').glob('h-*.json'): hier.update(json.loads(p.read_text()))
    def nb(k):
        D, X, Y, Z = map(int, k.split('-')); w = (B[3] - B[0]) / 2 ** D; return B[0] + X * w, B[1] + Y * w, B[0] + (X + 1) * w, B[1] + (Y + 1) * w
    def hits(bx): return any((cx, cy) in occ for cx in range(int(bx[0] // 25) - 1, int(bx[2] // 25) + 1) for cy in range(int(bx[1] // 25) - 1, int(bx[3] // 25) + 1))
    tot, n, missing, stack = 0, 0, 0, ['0-0-0-0']
    while stack:
        k = stack.pop(); c = hier.get(k)
        if c is None or c == -1 or not hits(nb(k)): continue
        if c > 0:
            p = F.RAW / f'ept/n/{k}.laz'
            if p.exists(): tot += p.stat().st_size; n += 1
            else: missing += 1
        D, X, Y, Z = map(int, k.split('-'))
        stack += [f'{D + 1}-{2 * X + dx}-{2 * Y + dy}-{2 * Z + dz}' for dx in (0, 1) for dy in (0, 1) for dz in (0, 1)]
    return {'ept_deck_only_bytes': tot, 'nodes': n, 'nodes_not_cached': missing, 'deck_plus10_km2': float(deck.sum() / 1e6)}

if __name__ == '__main__':
    r = {a: {'dem_by_level': dem_levels(a), **ept_decks(a)} for a in 'AB'}
    print(json.dumps(r, indent=1)); (C.OUT / 'sizes_alt.json').write_text(json.dumps(r, indent=1))
