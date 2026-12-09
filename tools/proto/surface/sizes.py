#!/usr/bin/env python3
"""#638 download filtering: bytes fetched and stored for the test areas, the compact per-chunk product, and the NYC projection.

    ~/Development/skywright/.cache/lidar-venv/bin/python tools/proto/surface/sizes.py

PRODUCT per 500 m chunk (what a bake would read; keyed with the source dates): zlib'd
  h1   int16 cm, 1 m grid, the road band only (else -32768): ROAD on pavement (step 2), the DEM elsewhere in the band
  lvl  uint8 per paved 1 m cell (0 off, 1 ground, 2 deck)
  h03  int16 cm at 0.3 m, ONLY in 1 m cells within 1 m of a kerb (roadbed edge), a deck edge or a level change: those cells' 3x3
       samples of the 1 ft DEM (deck cells: the 1 m TOP), stored as (cell index, 9 x int16)
FETCH alternatives measured from the cached raw files: every EPT node over the band (as fetched), vs nodes to depth 8
everywhere (to find the decks) + full depth only over the deck mask + 10 m.
"""
import json, sys, zlib
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent)); import common as C, fetch2017 as F
from scipy import ndimage

def product(a):
    s2 = np.load(C.OUT / f's2b_{a}.npz'); b = np.load(F.RAW / f'{a}_band.npz'); band = b['band']; road, dem, deck, M = s2['road'], s2['dem'], s2['deck'], s2['M']
    paved = M > 0
    h = np.where(paved, road, dem); h = np.where(band & np.isfinite(h), np.round(h * 100), -32768).astype(np.int16)
    lvl = np.where(paved, 1 + deck.astype(np.uint8), 0).astype(np.uint8)
    edge = (paved & ~ndimage.binary_erosion(M == 1, iterations=1) & (M == 1)) | (deck ^ ndimage.binary_erosion(deck))
    edge = ndimage.binary_dilation(edge, iterations=1) & band
    jj, ii = np.nonzero(edge); x0, z0 = float(s2['x0']), float(s2['z0'])
    f = F.dem_profile_fn(a); off = np.array([-1 / 3, 0, 1 / 3])
    X = x0 + ii[:, None, None] + 0.5 + off[None, :, None]; Z = z0 + jj[:, None, None] + 0.5 + off[None, None, :]
    X, Z = np.broadcast_arrays(X, Z); v = f(X.ravel(), Z.ravel()).reshape(len(ii), 9)
    v = np.where(deck[jj, ii][:, None], road[jj, ii][:, None], v)
    h03 = np.where(np.isfinite(v), np.round(v * 100), -32768).astype(np.int16)
    idx = (jj * band.shape[1] + ii).astype(np.uint32)
    parts = {'h1': zlib.compress(h.tobytes(), 9), 'lvl': zlib.compress(lvl.tobytes(), 9), 'h03': zlib.compress(np.diff(np.r_[0, idx]).astype(np.uint32).tobytes() + h03.tobytes(), 9)}
    out = C.OUT / 'product'; out.mkdir(exist_ok=True)
    meta = {'area': a, 'sources': {'dem': 'NOAA 9307 NYC topobathy BE DEM 2017 (flown 2017-05-03..07-26)', 'points': 'NOAA 9306 EPT 2017', 'planimetric': 'NYC 2022 (imagery 2022-03)', 'cscl': 'NYC Open Data inkn-q76z 2026-12-06'},
            'res_m': 1.0, 'shape': list(band.shape), 'edge_cells_03': int(len(ii))}
    blob = json.dumps(meta).encode()
    for k, v_ in parts.items(): blob += k.encode() + len(v_).to_bytes(4, 'little') + v_
    (out / f'{a}.bin').write_bytes(blob)
    return {'product_bytes': len(blob), **{f'{k}_bytes': len(v_) for k, v_ in parts.items()}, 'band_cells': int(band.sum()), 'edge_cells_0_3m': int(len(ii))}

def ept_alt(a):
    """bytes of the cached EPT nodes: all fetched; depth <= 8 everywhere + deeper only over the deck mask + 10 m"""
    from pyproj import Transformer
    st = json.loads((F.RAW / f'{a}_fetch.json').read_text())
    s2 = np.load(C.OUT / f's2b_{a}.npz'); deck = ndimage.binary_dilation(s2['deck'], iterations=10); x0, z0 = float(s2['x0']), float(s2['z0'])
    jj, ii = np.nonzero(deck[::5, ::5]); lon, lat = C.game2ll(x0 + ii * 5, z0 + jj * 5)
    UX, UY = Transformer.from_crs('EPSG:4326', 'EPSG:6347', always_xy=True).transform(lon, lat)
    occ = set(zip((UX // 25).astype(int).tolist(), (UY // 25).astype(int).tolist()))
    B = json.loads((F.RAW / 'ept/ept.json').read_text())['bounds']
    # the nodes this area fetched: re-walk the band selection by depth from the cache files present (names only)
    allb, alt = 0, 0
    names = json.loads((F.RAW / f'{a}_nodes.json').read_text()) if (F.RAW / f'{a}_nodes.json').exists() else None
    return None

def run():
    res = {}
    for a in 'AB':
        st = json.loads((F.RAW / f'{a}_fetch.json').read_text()); p = product(a)
        raw_vec = sum((C.CACHE / 'raw' / f'{a}_{L}.geojson').stat().st_size for L in ('roadbed', 'sidewalk', 'median', 'curb', 'cscl'))
        d = st['ept_bytes_by_depth']; shallow = sum(v for k, v in d.items() if int(k) <= 8)
        res[a] = {'band_km2': st['band_m2'] / 1e6, 'roadbed_m2': None, 'dem_fetched': st['dem_bytes_fetched'], 'ept_fetched_all_depths': st['ept_bytes_fetched'] + st['ept_hier_bytes'],
                  'ept_depth_le8': shallow, 'ept_depth_9_10': st['ept_bytes_fetched'] - shallow, 'vectors_fetched': raw_vec, **p}
        g = C.Grid(a, 1.0); res[a]['roadbed_m2'] = int(np.sum(np.load(C.OUT / f's2b_{a}.npz')['M'] == 1))
        dk = np.load(C.OUT / f's2b_{a}.npz')['deck']; res[a]['deck_frac_of_band'] = float(dk.sum() / st['band_m2'])
    # projection: by roadbed area (NYC planimetric roadbed total 1.462e9 sq ft = 135.8 km2)
    nyc_rb = 1461866508.1 * 0.09290341
    rb = sum(res[a]['roadbed_m2'] for a in 'AB'); k = nyc_rb / rb
    tot = lambda key: sum(res[a][key] for a in 'AB') * k
    deckfrac = sum(res[a]['deck_frac_of_band'] * res[a]['band_km2'] for a in 'AB') / sum(res[a]['band_km2'] for a in 'AB')
    proj = {'scale_roadbed_ratio': round(k), 'nyc_roadbed_km2': round(nyc_rb / 1e6, 1), 'nyc_band_km2_est': round(sum(res[a]['band_km2'] for a in 'AB') * k),
            'dem_fetch_GB': round(tot('dem_fetched') / 1e9, 2), 'ept_all_depths_GB': round(tot('ept_fetched_all_depths') / 1e9, 1),
            'ept_depth_le8_everywhere_GB': round(tot('ept_depth_le8') / 1e9, 1),
            'ept_full_depth_on_decks_only_GB_est': round((tot('ept_depth_le8') + tot('ept_depth_9_10') * deckfrac * 3) / 1e9, 1),
            'vectors_GB': round(tot('vectors_fetched') / 1e9, 2), 'product_GB': round(tot('product_bytes') / 1e9, 2), 'product_per_500m_chunk_KB': round(sum(res[a]['product_bytes'] for a in 'AB') / 2 / 1e3 * (250000 / 360000), 1)}
    out = {'areas': res, 'nyc_projection': proj}
    (C.OUT / 'sizes.json').write_text(json.dumps(out, indent=1)); print(json.dumps(out, indent=1))

if __name__ == '__main__': run()
