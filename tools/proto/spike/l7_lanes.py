#!/usr/bin/env python3
"""Spike, stage 7 (lanes and markings), area B: the crudest painted street from OSM identity + the city's roadbed.

  l7_lanes.py B   -> OUT/spike_B_l7_lines.json ([kind, way id, [[x, z], ...]] as s8_tin.py's LINES), OUT/spike_B_l7.json

Per OSM car way (not a bridge): sampled every 2 m; at each sample a cross-section of the city's roadbed polygon (the
piece under the sample, medians out) gives the carriageway's left and right edge -> its measured centre and width.
Junctions: a point where 3+ way ends/through-passes meet (geometric, 0.5 m: the cached OSM has no node ids). Inside a
junction's mouth (within JR of it, or where the section is > 1.4x the way's median width) nothing is painted.
Lanes: OSM lanes, else 1 one-way / 2 two-way. Parking: whatever width is left past lanes x 3.3 m, split both sides.
Paint: two-way -> double yellow on the measured centre (between the directions' lanes); a dashed white between lanes
going the same way. No edge lines (NYC residential streets have none), no stop bars, crosswalks or arrows.
"""
import sys, json, math
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'surface'))
import common as C
import shapely
from shapely.geometry import LineString, Point
from shapely.ops import unary_union
from g5_ground import polys

CAR = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link', 'living_street'}
STEP, HALF, JR, LANE_W = 2.0, 25.0, 9.0, 3.3

def main(a):
    RB = unary_union(polys(a, 'roadbed')).difference(unary_union(polys(a, 'median'))); shapely.prepare(RB)
    ways = [w for w in C.osm_ways(a) if w['tags'].get('highway') in CAR]
    # junctions: degree at each (rounded 0.5 m) vertex: a way's end 1, a pass-through 2
    deg = {}
    key = lambda x, z: (round(x * 2), round(z * 2))
    for w in ways:
        n = len(w['x'])
        for i, (x, z) in enumerate(zip(w['x'], w['z'])): k = key(x, z); deg[k] = deg.get(k, 0) + (1 if i in (0, n - 1) else 2)
    J = [(k[0] / 2, k[1] / 2) for k, v in deg.items() if v >= 3]
    Jp = shapely.points(np.asarray(J)) if J else None
    lines = []; st = {'ways': 0, 'bridge_ways_skipped': 0, 'junctions': len(J), 'samples': 0, 'no_roadbed': 0, 'in_junction': 0, 'wide': 0, 'painted_m': {}, 'per_way': []}
    for w in ways:
        t = w['tags']
        if t.get('bridge') == 'yes': st['bridge_ways_skipped'] += 1; continue
        st['ways'] += 1
        L = LineString(list(zip(w['x'], w['z'])))
        if L.length < 4: continue
        ss = np.arange(0, L.length + 1e-6, STEP); P = np.array([L.interpolate(s).coords[0] for s in ss])
        d = np.gradient(P, axis=0); d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]; nrm = np.stack([-d[:, 1], d[:, 0]], 1)  # left
        lft = np.full(len(P), np.nan); rgt = np.full(len(P), np.nan)
        for i, (p, n) in enumerate(zip(P, nrm)):
            st['samples'] += 1
            sec = LineString([p - n * HALF, p + n * HALF]).intersection(RB)
            best = None
            for g in getattr(sec, 'geoms', [sec]):
                if g.is_empty or g.geom_type != 'LineString': continue
                dd = g.distance(Point(p))
                if best is None or dd < best[0]: best = (dd, g)
            if best is None or best[0] > 3.0: st['no_roadbed'] += 1; continue
            c = np.asarray(best[1].coords); o = (c - p) @ n
            lft[i], rgt[i] = o.max(), -o.min()
        width = lft + rgt; ok = np.isfinite(width)
        if ok.sum() < 3: continue
        wmed = float(np.nanmedian(width))
        if J:
            Pp = shapely.points(P); dj = np.array([shapely.distance(Jp, q).min() for q in Pp])
        else: dj = np.full(len(P), 1e9)
        wide = ok & (width > 1.4 * wmed)
        st['in_junction'] += int((dj < JR).sum()); st['wide'] += int(wide.sum())
        good = ok & ~wide & (dj >= JR)
        # the measured centre and width, smoothed (a running median over 5 samples)
        off = (lft - rgt) / 2
        def runmed(v):
            o = v.copy()
            for i in range(len(v)):
                s = v[max(0, i - 2): i + 3]; s = s[np.isfinite(s)]; o[i] = np.median(s) if len(s) else np.nan
            return o
        off, width = runmed(off), runmed(width)
        oneway = t.get('oneway') in ('yes', '1', '-1')
        nl = int(t['lanes']) if str(t.get('lanes', '')).isdigit() else (1 if oneway else 2)
        nf = nl if oneway else max(1, nl // 2); nb = 0 if oneway else nl - nf  # (forward lanes right of the centre line in game frame: s8's lines are just positions)
        rec = {'id': w['id'], 'name': t.get('name'), 'lanes_tag': t.get('lanes'), 'lanes': nl, 'oneway': oneway, 'width_med_m': round(wmed, 2), 'parking_m': round(max(0.0, wmed - nl * LANE_W), 2), 'painted_m': 0}
        # paint positions, as offsets from the measured carriageway centre: the lanes' band centred in the carriageway
        band = nl * LANE_W; edges = [-band / 2 + k * LANE_W for k in range(nl + 1)]
        paints = []
        if not oneway and nb > 0: paints.append(('centre', edges[nb]))
        for k in range(1, nl):
            if not oneway and k == nb: continue
            paints.append(('lane', edges[k]))
        # runs of good samples -> polylines
        runs = []; i = 0
        while i < len(P):
            if not good[i]: i += 1; continue
            j = i
            while j + 1 < len(P) and good[j + 1]: j += 1
            if j - i >= 2: runs.append((i, j))
            i = j + 1
        for kind, o in paints:
            for i, j in runs:
                pts = [[round(float(P[q, 0] + nrm[q, 0] * (off[q] + o)), 2), round(float(P[q, 1] + nrm[q, 1] * (off[q] + o)), 2)] for q in range(i, j + 1) if np.isfinite(off[q])]
                if len(pts) >= 2:
                    lines.append([kind, w['id'], pts]); m = LineString(pts).length; rec['painted_m'] += round(m, 1); st['painted_m'][kind] = round(st['painted_m'].get(kind, 0) + m, 1)
        st['per_way'].append(rec)
    out = C.OUT / f'spike_{a}_l7'
    Path(str(out) + '_lines.json').write_text(json.dumps(lines)); Path(str(out) + '.json').write_text(json.dumps(st, indent=1))
    print(json.dumps({k: v for k, v in st.items() if k != 'per_way'}, indent=1))
    for r in st['per_way']: print(r)

if __name__ == '__main__': main(sys.argv[1] if len(sys.argv) > 1 else 'B')
