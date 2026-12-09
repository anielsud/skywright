#!/usr/bin/env python3
"""Step 3 (#638): split the pavement by level, and check which road is on top: LION (CSCL) node levels vs OSM vs measured.

    ~/Development/skywright/.cache/lidar-venv/bin/python tools/proto/surface/s3b_levels.py [A B]

LEVELS (per 1 m paved cell, from step 2): 0 ground (the DEM), 1 deck (step 2's deck mask: on a structure). A pavement
polygon holding both is SPLIT at the mask (count reported). STACKED: deck cells under which a ground-level street runs
(a CSCL segment at level M crossing under a deck): two levels there; the lower one is unseen (step 5 fills it).
Which road is on top, at every 2D crossing of two CSCL street segments (not sharing a node):
  LION: the CSCL from/to node level codes (13 = M = grade; > 13 above, < 13 below), the segment's mean;
  OSM:  the nearest OSM highway way at the crossing, per road: bridge=yes / layer > 0 above, tunnel / layer < 0 below;
  MEAS: along each road's direction through the crossing (10-60 m each way), the one whose paved cells are more often deck
        (by > 0.25) is on top; none if neither line meets a deck (e.g. ramps built after the 2017 survey).
CSCL is the street centreline LION is built from (NYC Open Data inkn-q76z, same level codes; LION itself ships as a file
geodatabase only). NBI 2025 (FHWA, NY) records within the area: item 54 (minimum vertical underclearance) reported.
Writes out/s3b_<area>.png/.json.
"""
import csv, json, sys, math
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent)); import common as C
from s1_align import load_polys

def lvl_name(c):
    if c is None: return '?'
    return 'M' if c == 13 else chr(64 + int(c)) if 1 <= c <= 26 else str(c)

def seg_inter(p1, p2, q1, q2):
    d1 = p2 - p1; d2 = q2 - q1; den = d1[0] * d2[1] - d1[1] * d2[0]
    if abs(den) < 1e-9: return None
    w = q1 - p1; t = (w[0] * d2[1] - w[1] * d2[0]) / den; s = (w[0] * d1[1] - w[1] * d1[0]) / den
    return (p1 + d1 * t) if (0 < t < 1 and 0 < s < 1) else None

def osm_level(tags):
    try: L = float(tags.get('layer', 0))
    except ValueError: L = 0
    if tags.get('bridge') and tags.get('bridge') != 'no' and L <= 0: L = max(L, 1)
    if tags.get('tunnel') and tags.get('tunnel') != 'no' and L >= 0: L = min(L, -1)
    return L

def link(x, z, h=0, d=90, e=40, lab=''):
    return f'http://localhost:8364/?viewer&loc=nyc&tier=high&at={x:.0f},{z:.0f}&heading={h}&dist={d}&elev={e}'

def run(a):
    d = np.load(C.OUT / f's2b_{a}.npz'); deck = d['deck']; M = d['M']; road = d['road']; x0, z0 = float(d['x0']), float(d['z0'])
    paved = M > 0; g = C.Grid(a, 1.0)
    # split pavement polygons
    nsplit, nroad = 0, 0; splits = []
    for rs, pr in load_polys(a, 'roadbed'):
        m = np.asarray(C.raster_polys(g, [rs], 1)) > 0
        if m.sum() < 20: continue
        nroad += 1; f = deck[m].mean()
        if 0.05 < f < 0.95: nsplit += 1; jj, ii = np.nonzero(m & deck); splits.append({'source_id': pr.get('source_id'), 'deck_frac': round(float(f), 2), 'x': round(float(x0 + ii.mean())), 'z': round(float(z0 + jj.mean()))})
    # CSCL segments
    segs = []
    for f in C.fetch_layer('cscl', a)['features']:
        p = f['properties']
        if p.get('rw_type') in ('7', '8', '14'): continue  # (7 ferry route? 8 footbridge, 14 path: not roads; per CSCL metadata)
        def code(v):
            try: return int(v)
            except (TypeError, ValueError): return None
        fl, tl = code(p.get('from_level_code')), code(p.get('to_level_code'))
        for kind, rs in C.rings(f['geometry']):
            segs.append({'pts': rs[0], 'from': fl, 'to': tl, 'name': p.get('full_street_name') or p.get('stname_label'), 'pid': p.get('physicalid'), 'rw': p.get('rw_type'), 'seg': p.get('segment_type')})
    ways = [w for w in C.osm_ways(a) if w['tags'].get('highway') and w['tags']['highway'] not in ('footway', 'path', 'steps', 'cycleway', 'pedestrian', 'service', 'track', 'corridor', 'elevator', 'platform')]
    def osm_near(pt, dirv):
        best = None
        for w in ways:
            P = np.stack([w['x'], w['z']], 1)
            for k in range(len(P) - 1):
                a_, b_ = P[k], P[k + 1]; e = b_ - a_; L2 = e @ e
                if L2 < 1e-6: continue
                t = np.clip((pt - a_) @ e / L2, 0, 1); dd = np.hypot(*(pt - a_ - e * t)); cosang = abs(e @ dirv) / math.sqrt(L2)
                if dd < 15 and cosang > 0.8 and (best is None or dd < best[0]): best = (dd, w)
        return best[1] if best else None
    x0b, z0b, x1b, z1b = C.box(a)
    def meas_ray(dirv, pt):
        # the deck fraction of the paved cells on the straight line through the crossing along the road's direction, 10-60 m
        # each way: the upper road stays on the structure along its own direction; the lower one leaves it past the deck's width
        vals = []
        for sgn in (-1, 1):
            for t in np.arange(10, 60, 1.0):
                q = pt + dirv * t * sgn; i, j = int(q[0] - x0), int(q[1] - z0)
                if 0 <= i < deck.shape[1] and 0 <= j < deck.shape[0] and paved[j, i]: vals.append(deck[j, i])
        return float(np.mean(vals)) if len(vals) >= 10 else None
    def meas_deck_frac(P, pt):
        # the measured ROAD height along the line 15-45 m either side of the crossing (its approaches: the upper road's are
        # on the structure, the lower road's at grade): the median, or None where no paved cell is measured there
        vals = []
        for k in range(len(P) - 1):
            for t in np.linspace(0, 1, max(2, int(np.hypot(*(P[k + 1] - P[k]))))):
                q = P[k] + (P[k + 1] - P[k]) * t; dq = np.hypot(*(q - pt))
                if 15 <= dq <= 45:
                    i, j = int(q[0] - x0), int(q[1] - z0)
                    if 0 <= i < deck.shape[1] and 0 <= j < deck.shape[0] and paved[j, i] and np.isfinite(road[j, i]): vals.append(road[j, i])
        return float(np.median(vals)) if len(vals) >= 3 else None
    def _old_deck_frac(P, pt):
        vals = []
        for k in range(len(P) - 1):
            for t in np.linspace(0, 1, max(2, int(np.hypot(*(P[k + 1] - P[k]))))):
                q = P[k] + (P[k + 1] - P[k]) * t
                if np.hypot(*(q - pt)) <= 12:
                    i, j = int(q[0] - x0), int(q[1] - z0)
                    if 0 <= i < deck.shape[1] and 0 <= j < deck.shape[0] and paved[j, i]: vals.append(deck[j, i])
        return float(np.mean(vals)) if vals else None
    crossings = []
    for i in range(len(segs)):
        for j in range(i + 1, len(segs)):
            A, B = segs[i], segs[j]
            if A['pid'] and A['pid'] == B['pid']: continue
            PA, PB = A['pts'], B['pts']
            ends = [PA[0], PA[-1], PB[0], PB[-1]]
            for k in range(len(PA) - 1):
                for l in range(len(PB) - 1):
                    q = seg_inter(PA[k], PA[k + 1], PB[l], PB[l + 1])
                    if q is None: continue
                    if min(np.hypot(*(q - e)) for e in ends) < 1.0: continue  # (a shared node: a junction, not a crossing)
                    if not (x0b < q[0] < x1b and z0b < q[1] < z1b): continue
                    la = np.mean([c for c in (A['from'], A['to']) if c is not None] or [13]); lb = np.mean([c for c in (B['from'], B['to']) if c is not None] or [13])
                    dA = (PA[k + 1] - PA[k]) / np.hypot(*(PA[k + 1] - PA[k])); dB = (PB[l + 1] - PB[l]) / np.hypot(*(PB[l + 1] - PB[l]))
                    wa, wb = osm_near(q, dA), osm_near(q, dB)
                    oa, ob = (osm_level(wa['tags']) if wa else None), (osm_level(wb['tags']) if wb else None)
                    ma, mb = meas_deck_frac(PA, q), meas_deck_frac(PB, q)
                    top = lambda u, v: None if u is None or v is None else ('A' if u > v else 'B' if v > u else '=')
                    lion = top(la, lb); osm = top(oa, ob)
                    meas = None if ma is None or mb is None else ('A' if ma - mb > 2 else 'B' if mb - ma > 2 else '=')
                    crossings.append({'x': round(float(q[0]), 1), 'z': round(float(q[1]), 1), 'A': A['name'], 'B': B['name'], 'lion_levels': [lvl_name(A['from']) + lvl_name(A['to']), lvl_name(B['from']) + lvl_name(B['to'])],
                                      'osm': [f"#{wa['id']} layer {oa:g}" if wa else None, f"#{wb['id']} layer {ob:g}" if wb else None], 'meas_approach_m': [ma, mb], 'top': {'lion': lion, 'osm': osm, 'meas': meas}})
    # LION's own grade separations: segments of different streets ENDING at the same spot (one node position) with different
    # node levels there (LION splits both streets at a crossing and gives each end its level)
    ends = []
    for s_ in segs:
        P = s_['pts']; ends.append((P[0], s_['from'], s_, P[1] - P[0])); ends.append((P[-1], s_['to'], s_, P[-2] - P[-1]))
    for ii_ in range(len(ends)):
        for jj_ in range(ii_ + 1, len(ends)):
            (pa, ca, A, da), (pb, cb, B, db) = ends[ii_], ends[jj_]
            if A is B or ca is None or cb is None or ca == cb or np.hypot(*(pa - pb)) > 1.0: continue
            if (A['name'] or '') == (B['name'] or '') and abs(ca - cb) <= 4: continue  # (one street's own ramp up)
            q = (pa + pb) / 2
            if not (x0b < q[0] < x1b and z0b < q[1] < z1b): continue
            dA = da / max(1e-9, np.hypot(*da)); dB = db / max(1e-9, np.hypot(*db))
            if abs(dA @ dB) > 0.95: continue  # (a street continuing: not a crossing)
            wa, wb = osm_near(q, dA), osm_near(q, dB)
            oa, ob = (osm_level(wa['tags']) if wa else None), (osm_level(wb['tags']) if wb else None)
            ma, mb = meas_ray(dA, q), meas_ray(dB, q)
            top = lambda u, v: None if u is None or v is None else ('A' if u > v else 'B' if v > u else '=')
            meas = None if ma is None or mb is None or max(ma, mb) < 0.3 else ('A' if ma - mb > 0.25 else 'B' if mb - ma > 0.25 else '=')
            crossings.append({'x': round(float(q[0]), 1), 'z': round(float(q[1]), 1), 'A': A['name'], 'B': B['name'], 'lion_levels': [lvl_name(ca), lvl_name(cb)], 'kind': 'LION node pair',
                              'osm': [f"#{wa['id']} layer {oa:g}" if wa else None, f"#{wb['id']} layer {ob:g}" if wb else None], 'meas_ray_deck_frac': [ma, mb], 'top': {'lion': top(ca, cb), 'osm': top(oa, ob), 'meas': meas}})
    # dedupe crossings within 3 m
    uniq = []
    for c in crossings:
        if not any(abs(c['x'] - u['x']) < 3 and abs(c['z'] - u['z']) < 3 for u in uniq): uniq.append(c)
    for c in uniq:
        t = c['top']; c['lion_vs_osm'] = 'n/a' if None in (t['lion'], t['osm']) else ('agree' if t['lion'] == t['osm'] else 'DISAGREE')
        c['lion_vs_meas'] = 'n/a' if None in (t['lion'], t['meas']) else ('agree' if t['lion'] == t['meas'] else 'DISAGREE')
        c['osm_vs_meas'] = 'n/a' if None in (t['osm'], t['meas']) else ('agree' if t['osm'] == t['meas'] else 'DISAGREE')
        c['link'] = link(c['x'], c['z'])
    # per-segment: CSCL elevated vs OSM bridge, along every CSCL segment (sampled), and vs measured deck
    segdis = []
    for s in segs:
        lv = [c for c in (s['from'], s['to']) if c is not None]
        if not lv: continue
        P = s['pts']; mid = P[len(P) // 2] if len(P) > 2 else (P[0] + P[-1]) / 2
        if not (x0b < mid[0] < x1b and z0b < mid[1] < z1b): continue
        dv = P[-1] - P[0]; Ln = np.hypot(*dv)
        if Ln < 5: continue
        w = osm_near(mid, dv / Ln); ol = osm_level(w['tags']) if w else None
        lion_up = min(lv) > 13; osm_up = ol is not None and ol > 0
        i, j = int(mid[0] - x0), int(mid[1] - z0); md = bool(deck[j, i]) if (0 <= i < deck.shape[1] and 0 <= j < deck.shape[0] and paved[j, i]) else None
        if w is not None and lion_up != osm_up: segdis.append({'name': s['name'], 'lion': lvl_name(s['from']) + lvl_name(s['to']), 'osm': f"#{w['id']} {w['tags'].get('highway')} layer {ol:g} bridge {w['tags'].get('bridge')}", 'measured_deck': md, 'x': round(float(mid[0])), 'z': round(float(mid[1])), 'link': link(mid[0], mid[1])})
    # stacked: deck cells over a ground-level CSCL segment (level M at both ends) crossing under
    from PIL import Image, ImageDraw
    im = Image.new('L', (g.nx, g.nz), 0); dr = ImageDraw.Draw(im)
    for s in segs:
        if s['from'] == 13 and s['to'] == 13:
            i, j = g.ij(s['pts'][:, 0], s['pts'][:, 1]); dr.line(list(zip(i.tolist(), j.tolist())), fill=1, width=10)
    under = np.asarray(im) > 0; stacked = deck & under
    # NBI
    nbi = []
    with open(C.CACHE / 'nbi/NY2025.txt', newline='', encoding='latin-1') as fh:
        for r in csv.DictReader(fh, quotechar="'"):
            try:
                la, lo = r['LAT_016'].strip(), r['LONG_017'].strip()
                lat = int(la[:2]) + int(la[2:4]) / 60 + int(la[4:]) / 100 / 3600; lon = -(int(lo[:3]) + int(lo[3:5]) / 60 + int(lo[5:]) / 100 / 3600)
            except (ValueError, KeyError): continue
            x, z = C.ll2game(lon, lat)
            if x0b - 50 < x < x1b + 50 and z0b - 50 < z < z1b + 50:
                u = r['VERT_CLR_UND_054B'].strip(); ref = r['VERT_CLR_UND_REF_054A'].strip()
                nbi.append({'id': r['STRUCTURE_NUMBER_008'].strip(), 'carries': r['FACILITY_CARRIED_007'].strip(" '"), 'over': r['FEATURES_DESC_006A'].strip(" '"), 'year': r['YEAR_BUILT_027'].strip(),
                            'item54A_ref': {'H': 'highway', 'R': 'railroad', 'N': 'neither'}.get(ref, ref), 'item54B_m': (int(u) / 100 if u.isdigit() else u), 'x': round(float(x)), 'z': round(float(z))})
    st = {'area': a, 'roadbed_polygons': nroad, 'polygons_split_by_level': nsplit, 'split_examples': splits[:6],
          'cells_ground': int((paved & ~deck).sum()), 'cells_deck': int(deck.sum()), 'cells_stacked_deck_over_ground_street': int(stacked.sum()),
          'crossings': len(uniq), 'crossings_lion_vs_osm': {k: sum(c['lion_vs_osm'] == k for c in uniq) for k in ('agree', 'DISAGREE', 'n/a')},
          'crossings_lion_vs_meas': {k: sum(c['lion_vs_meas'] == k for c in uniq) for k in ('agree', 'DISAGREE', 'n/a')},
          'crossings_osm_vs_meas': {k: sum(c['osm_vs_meas'] == k for c in uniq) for k in ('agree', 'DISAGREE', 'n/a')},
          'crossing_list': uniq, 'segments_lion_elevated_vs_osm_bridge_disagree': len(segdis), 'segment_disagreements': segdis[:12], 'nbi': nbi}
    # picture
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(12, 11)); ext = [g.x0, g.x0 + g.nx, g.z0 + g.nz, g.z0]
    img = np.zeros(M.shape + (4,)); img[paved & ~deck] = (.62, .62, .66, 1); img[deck] = (1, .5, 0, 1); img[stacked] = (.85, 0, .85, 1)
    img[(M == 2) & ~deck] = (.82, .78, .66, 1); img[(M == 3) & ~deck] = (.45, .65, .35, 1)
    ax.imshow(img, extent=ext)
    for s in segs:
        lv = [c for c in (s['from'], s['to']) if c is not None]; up = lv and min(lv) > 13; dn = lv and max(lv) < 13; mixed = lv and not up and not dn and max(lv) != min(lv)
        col = 'r' if up else 'c' if dn else 'y' if mixed else 'k'
        ax.plot(s['pts'][:, 0], s['pts'][:, 1], '-', color=col, lw=1.6 if col != 'k' else .7)
    for w in ways:
        if osm_level(w['tags']) != 0: ax.plot(w['x'], w['z'], ':', color='b', lw=1.5)
    for c in uniq:
        col = 'lime' if c['lion_vs_osm'] == 'agree' and c['lion_vs_meas'] != 'DISAGREE' else 'red'
        ax.plot(c['x'], c['z'], 'o', mfc='none', mec=col, ms=14, mew=2)
    for b in nbi: ax.plot(b['x'], b['z'], 's', color='k', ms=6); ax.text(b['x'] + 4, b['z'], f"NBI {b['item54B_m']} m", fontsize=7)
    ax.set_xlim(ext[0], ext[1]); ax.set_ylim(ext[2], ext[3])
    ax.set_title(f'Area {a} by level: grey ground pavement (beige sidewalk, green median), ORANGE deck, MAGENTA deck over a ground street (2 levels).\n'
                 f'CSCL/LION lines: red above grade, cyan below, yellow ramp between levels, black at grade (M). Blue dots: OSM bridge/layer!=0.\n'
                 f'Circles: street crossings (green LION=OSM=measured, red a disagreement). Squares: NBI bridges with item 54B. {nsplit} of {nroad} roadbed polygons split.', fontsize=9)
    fig.tight_layout(); fig.savefig(C.OUT / f's3b_{a}.png', dpi=100); plt.close(fig)
    np.savez_compressed(C.OUT / f's3b_{a}.npz', level=np.where(paved, deck.astype(np.int8), -1), stacked=stacked)
    (C.OUT / f's3b_{a}.json').write_text(json.dumps(st, indent=1, default=lambda o: o.tolist() if hasattr(o, 'tolist') else str(o)))
    print(json.dumps({k: v for k, v in st.items() if k not in ('crossing_list', 'segment_disagreements', 'split_examples')}, default=str))

if __name__ == '__main__':
    for a in (sys.argv[1:] or ['A', 'B']): run(a)
