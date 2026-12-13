#!/usr/bin/env python3
"""Fetch the 2021 NYC LiDAR (EagleView for NYS, flown 12-21 May 2021) for an area's ROAD BAND, in the same form as fetch2017.py.

    <venv with laspy, pyproj, pyshp>/python tools/proto/surface/fetch2021.py [A B]

Source: NYS GIS Clearinghouse, ftp://ftp.gis.ny.gov/elevation/LIDAR/NYC_2021/ - 1,740 uncompressed LAS 1.4 tiles (format 6,
2,500 ft squares, ~450 MB each, 700 GB in all), EPSG:6539 NY Long Island ftUS, NAVD88 (GEOID18) ftUS - the 2017 frame. Nominal
12 pts/m2 (delivered ~25-30 with all returns), 9.25 cm RMSEz. Classes: 1 unclassified, 2 ground, 3-5 vegetation, 6 buildings,
7 low noise, 8 key point, 9 water, 18 high noise. NO class 17 (bridge deck): decks are in 1 (or 6/2) - see stats.
Whole tiles are downloaded once (no spatial order inside a LAS) into ~/.cache/skywright-real/nyc/planimetric/2021/tiles/;
the band points are written to .../2021/<area>_pts.npz with fetch2017's columns (x, z game m; y m; cls, ret, nret).
"""
import json, os, sys, time, subprocess
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent)); import common as C
import fetch2017 as F

FTP = 'ftp://ftp.gis.ny.gov/elevation/LIDAR/NYC_2021/'
RAW = C.CACHE / '2021'
FT = F.FT

def index():
    import shapefile
    d = RAW / 'index'; d.mkdir(parents=True, exist_ok=True)
    for ext in ('shp', 'shx', 'dbf'):
        p = d / f'NYC2021_LAS_Index.{ext}'
        if not p.exists(): subprocess.run(['curl', '-sf', '--retry', '4', '-o', str(p), FTP + p.name], check=True)
    r = shapefile.Reader(str(d / 'NYC2021_LAS_Index'))
    names = [f[0] for f in r.fields[1:]]
    return [(dict(zip(names, rec)), shp.bbox) for rec, shp in zip(r.records(), r.shapes())], names

def tile(name):
    p = RAW / 'tiles' / name
    if not p.exists():
        p.parent.mkdir(parents=True, exist_ok=True); t = p.with_suffix(f'.{os.getpid()}.tmp')
        subprocess.run(['curl', '-sf', '--retry', '6', '--retry-delay', '5', '-o', str(t), FTP + name], check=True); t.replace(p)
    return p

def run(a):
    import laspy
    t0 = time.time(); g, pave, band = F.band_mask(a); g2s, s2g, *_ = F.tf()
    x0, z0, x1, z1 = C.box(a); pad = 30.0
    cx = np.array([x0 - pad, x1 + pad, x1 + pad, x0 - pad]); cz = np.array([z0 - pad, z0 - pad, z1 + pad, z1 + pad])
    SX, SY = g2s.transform(*C.game2ll(cx, cz)); bb = (SX.min(), SY.min(), SX.max(), SY.max())
    recs, names = index(); key = next(n for n in names if 'las' in n.lower() or 'name' in n.lower() or 'file' in n.lower())
    want = [r[key] for r, b in recs if b[0] < bb[2] and b[2] > bb[0] and b[1] < bb[3] and b[3] > bb[1]]
    want = [w if str(w).lower().endswith('.las') else f'{w}.las' for w in want]
    st = {'area': a, 'tiles': want, 'band_m2': int(band.sum())}; parts = []
    for name in want:
        with laspy.open(tile(name)) as f:
            for ch in f.chunk_iterator(5_000_000):
                X, Y = np.asarray(ch.x), np.asarray(ch.y); m = (X >= bb[0]) & (X <= bb[2]) & (Y >= bb[1]) & (Y <= bb[3])
                if not m.any(): continue
                lon, lat = s2g.transform(X[m], Y[m]); gx, gz = C.ll2game(lon, lat)
                parts.append((gx, gz, np.asarray(ch.z)[m] * FT, np.asarray(ch.classification)[m], np.asarray(ch.return_number)[m], np.asarray(ch.number_of_returns)[m]))
    gx = np.concatenate([p[0] for p in parts]); gz = np.concatenate([p[1] for p in parts])
    i, j = g.ij(gx, gz); i = i.astype(int); j = j.astype(int); ok = (i >= 0) & (i < g.nx) & (j >= 0) & (j < g.nz); ok[ok] &= band[j[ok], i[ok]]
    cols = {'x': gx[ok].astype(np.float32), 'z': gz[ok].astype(np.float32), 'y': np.concatenate([p[2] for p in parts])[ok].astype(np.float32),
            'cls': np.concatenate([p[3] for p in parts])[ok].astype(np.uint8), 'ret': np.concatenate([p[4] for p in parts])[ok].astype(np.uint8), 'nret': np.concatenate([p[5] for p in parts])[ok].astype(np.uint8)}
    st['points_kept_in_band'] = int(ok.sum()); st['classes'] = {int(c): int(n) for c, n in zip(*np.unique(cols['cls'], return_counts=True))}; st['seconds'] = round(time.time() - t0, 1)
    RAW.mkdir(parents=True, exist_ok=True); np.savez_compressed(RAW / f'{a}_pts.npz', **cols)
    (RAW / f'{a}_fetch.json').write_text(json.dumps(st, indent=1)); print(json.dumps(st))

if __name__ == '__main__':
    for a in (sys.argv[1:] or list(C.AREAS)): run(a)
