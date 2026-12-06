#!/usr/bin/env python3
"""Bake New York's street trees: assets/real/nyc/trees.bin.gz, read by src/streetTrees.js (Flora's fixed trees).

Usage:  python3 tools/realworld/streettrees.py [--cache ~/.cache/skywright-real]
Needs:  numpy (built locally and committed, never on deploy). Deterministic: the same census gives the same bytes.

Source: NYC Open Data, 2015 Street Tree Census (dataset uvpi-gqnh, ~684k trees, every borough; public domain), fetched
once in pages of 100k into <cache>/nyc/streettrees.csv. Only living trees (status Alive). OpenStreetMap and the aerial
photo miss them: the city's cover map (cover.png) is paved everywhere but the parks, and at 6.8 m a pixel the photo's
street trees are grey-green smudges no colour test tells from the street (#513's canopy finds the parks, not these).

Format: 'STR1', uint32 cell count C; int16 ci[C], int16 cj[C] (Flora's 275 m cells: floor(x / 275)), uint32 start[C + 1]
(into the tree arrays); uint16 x[N], uint16 z[N] (cm from the cell's corner), uint8 dbh[N] (trunk diameter, inches).
Cells sorted by (cj, ci), trees in a cell scrambled (by a hash of their x, z: the first third is a random third).
"""
import argparse, csv, gzip, io, json, math, os, struct, sys, time, urllib.request
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
CELL = 275  # src/floraGen.js CELL
URL = 'https://data.cityofnewyork.us/resource/uvpi-gqnh.csv?$select=latitude,longitude,tree_dbh,status&$order=:id&$limit=100000&$offset={}'


def fetch(path):
    rows = []
    for off in range(0, 2_000_000, 100_000):
        for attempt in range(5):
            try:
                txt = urllib.request.urlopen(URL.format(off), timeout=180).read().decode()
                if txt.startswith('latitude') or txt.startswith('"latitude"'): break
            except Exception as e: print('  retry', off, e, flush=True)
            time.sleep(3 + attempt * 5)
        else: sys.exit(f'census page {off}: no answer')
        page = list(csv.reader(io.StringIO(txt)))[1:]
        print(f'  census rows {off}..{off + len(page)}', flush=True)
        rows += page
        if len(page) < 100_000: break
    with open(path, 'w', newline='') as f: w = csv.writer(f); w.writerow(['latitude', 'longitude', 'tree_dbh', 'status']); w.writerows(rows)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--cache', default=os.path.expanduser('~/.cache/skywright-real')); a = ap.parse_args()
    src = os.path.join(a.cache, 'nyc', 'streettrees.csv'); os.makedirs(os.path.dirname(src), exist_ok=True)
    if not os.path.exists(src): fetch(src)
    m = json.load(open(os.path.join(ROOT, 'assets', 'real', 'nyc', 'meta.json')))
    lat, lon, dbh = [], [], []
    with open(src) as f:
        for r in csv.DictReader(f):
            if r['status'] != 'Alive' or not r['latitude']: continue
            lat.append(float(r['latitude'])); lon.append(float(r['longitude'])); dbh.append(int(float(r['tree_dbh'] or 0)))
    lat, lon, dbh = np.array(lat), np.array(lon), np.clip(np.array(dbh), 0, 255).astype(np.uint8)
    # realworld.js toLocal
    th, d, R = math.radians(m.get('north', 0)), math.pi / 180, 6371008.8
    E = (lon - m['lon0']) * d * R * math.cos(m['lat0'] * d); N = (lat - m['lat0']) * d * R
    x = E * math.cos(th) - N * math.sin(th); z = -(E * math.sin(th) + N * math.cos(th))
    ci = np.floor(x / CELL).astype(np.int64); cj = np.floor(z / CELL).astype(np.int64)
    fx = np.clip(np.round((x - ci * CELL) * 100), 0, CELL * 100).astype(np.uint16); fz = np.clip(np.round((z - cj * CELL) * 100), 0, CELL * 100).astype(np.uint16)
    # (in a cell in a scrambled order: the game draws the first third of a cell's trees far away, flora.js STREET_FAR)
    h = ((fx.astype(np.uint64) * 73856093) ^ (fz.astype(np.uint64) * 19349663)) & 0xffffffff
    o = np.lexsort((fz, fx, h, ci, cj)); ci, cj, fx, fz, dbh = ci[o], cj[o], fx[o], fz[o], dbh[o]
    key = cj * 100000 + ci; u, first = np.unique(key, return_index=True)
    C = len(u); start = np.append(first, len(key)).astype('<u4')
    raw = b'STR1' + struct.pack('<I', C) + ci[first].astype('<i2').tobytes() + cj[first].astype('<i2').tobytes() + start.tobytes() + fx.astype('<u2').tobytes() + fz.astype('<u2').tobytes() + dbh.tobytes()
    out = os.path.join(ROOT, 'assets', 'real', 'nyc', 'trees.bin.gz')
    with open(out, 'wb') as fo:
        with gzip.GzipFile(fileobj=fo, mode='wb', compresslevel=9, mtime=0, filename='') as g: g.write(raw)
    print(f'  {len(key)} living street trees in {C} cells; {out}: {len(raw)} bytes raw, {os.path.getsize(out)} gzip', flush=True)


if __name__ == '__main__': main()
