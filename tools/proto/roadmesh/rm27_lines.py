"""Centre-line continuity check: each OSM road (not footways) draped on the merged surface (rm25), walked metre by metre.
Flags: GAP (no surface under the line for >= 2 m), JUMP (the line can't stay on one surface: > 0.6 m + 12%/m between
neighbouring samples), STEP (a height step inside one surface: > 0.15 m beyond the local grade over 1 m), KINK (grade
change > 6% across 2 m). Out: out/rm27_<A>.json (issues with positions) + a summary."""
import json, os, sys
from pathlib import Path
import numpy as np, shapely
sys.path.insert(0, str(Path.home() / 'Development/sw-lidarproto/tools/proto/surface')); import common as CM
D = Path(os.environ.get('RM_OUT', Path(__file__).parent / 'out')); A = sys.argv[1]
z = np.load(D / f'rm25_{A}.npz'); V, T, src = z['V'], z['T'], z['src']
TP = V[T][:, :, :2]; TREE = shapely.STRtree(shapely.polygons(np.concatenate([TP, TP[:, :1]], 1)))
def surf(Q):
    ip, it = TREE.query(shapely.points(Q), predicate='intersects'); a, b, c = TP[it, 0], TP[it, 1], TP[it, 2]; v0, v1, v2 = b - a, c - a, Q[ip] - a
    den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]; den = np.where(np.abs(den) < 1e-12, 1e-12, den)
    l1 = (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / den; l2 = (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / den; H3 = V[T[it], 2]
    return ip, it, H3[:, 0] * (1 - l1 - l2) + H3[:, 1] * l1 + H3[:, 2] * l2
SKIP = {'footway', 'path', 'steps', 'cycleway', 'pedestrian', 'corridor', 'track', 'bridleway', 'elevator', 'platform', 'proposed', 'construction'}
x0, z0, x1, z1 = V[:, 0].min() + 5, V[:, 1].min() + 5, V[:, 0].max() - 5, V[:, 1].max() - 5
ISS = []; HOLES = []; total_m = 0
G = {}
for w in CM.osm_ways(A):
    tg = w['tags']
    if 'highway' not in tg or tg['highway'] in SKIP or len(w['x']) < 2: continue
    G.setdefault((tg.get('name') or tg.get('ref') or f"#{w['id']}", tg['highway']), []).append(w)
for key, ws in G.items():
    tg = dict(ws[0]['tags'])
    if any(w['tags'].get('tunnel') not in (None, 'no') for w in ws): tg['tunnel'] = 'yes'
    if all(w['tags'].get('bridge') not in (None, 'no') for w in ws): tg['bridge'] = 'yes'
    Lm = shapely.line_merge(shapely.MultiLineString([np.c_[w['x'], w['z']] for w in ws])).intersection(shapely.box(x0, z0, x1, z1)); w = ws[0]
    for L in getattr(Lm, 'geoms', [Lm]):
        if L.geom_type != 'LineString' or L.length < 3: continue
        n = int(L.length) + 1; ss = np.linspace(0, L.length, n); Q = shapely.get_coordinates(shapely.line_interpolate_point(L, ss)); total_m += L.length
        ip, it, hh = surf(Q); cands = [np.unique(np.round(hh[ip == i], 3)) for i in range(n)]; fills = {i: set() for i in range(n)}
        for p_, t_, h_ in zip(ip, it, hh): fills[p_].add((round(h_, 3), int(src[t_])))
        try: lay = int(tg.get('layer', '0'))
        except ValueError: lay = 0
        up = tg.get('bridge') not in (None, 'no') or lay > 0; down = tg.get('tunnel') not in (None, 'no') or lay < 0
        idx = [i for i in range(n) if len(cands[i])]
        name = (tg.get('name') or tg.get('ref') or f"#{w['id']}")[:30]
        def add(kind, i, size, extra=''):
            ISS.append({'kind': kind, 'road': name, 'class': tg['highway'], 'x': round(float(Q[i, 0]), 1), 'z': round(float(Q[i, 1]), 1), 'size': round(float(size), 2), 'note': extra})
        # gaps
        have = np.array([len(c) > 0 for c in cands]); k = 0
        while k < n:
            if not have[k]:
                e = k
                while e < n and not have[e]: e += 1
                if e - k >= 2 and k > 0 and e < n: add('GAP', (k + e) // 2, e - k, 'm without surface')
                k = e
            else: k += 1
        if len(idx) < 2: continue
        # longest-path DP over (sample, surface) that may skip samples: staying on its own level across a hole costs 0.3/m,
        # changing level (a JUMP) costs 20; bridge/tunnel tags prefer the higher/lower surface slightly
        F_s, F_h, F_r = [], [], []
        for i in idx:
            c = cands[i]; rk = np.argsort(np.argsort(c)) * 0.5; base = -rk if up else (rk if down else np.zeros(len(c)))
            for q, hq in enumerate(c): F_s.append(i); F_h.append(hq); F_r.append(base[q])
        F_s = np.array(F_s, float); F_h = np.array(F_h); F_r = np.array(F_r); nf = len(F_s); best = np.zeros(nf); bk = -np.ones(nf, int); s_first = F_s[0]
        lo_ = 0
        for f in range(nf):
            start = 0.3 * (F_s[f] - s_first) + F_r[f] * 3
            while F_s[lo_] < F_s[f] - 120: lo_ += 1
            hi_ = np.searchsorted(F_s, F_s[f], 'left')
            if hi_ > lo_:
                ds = F_s[f] - F_s[lo_:hi_]; dh = np.abs(F_h[f] - F_h[lo_:hi_]); ok = dh <= 0.6 + 0.12 * ds
                c_ = best[lo_:hi_] + dh + 0.3 * np.maximum(0, ds - 1) + F_r[f] * 0.02 + np.where(ok, 0, np.where(ds <= 3, 20, np.inf))
                j_ = int(np.argmin(c_))
                if c_[j_] < start: best[f] = c_[j_]; bk[f] = lo_ + j_; continue
            best[f] = start
        fin = best + 0.3 * (F_s[-1] - F_s); f = int(np.argmin(fin)); path = []
        while f >= 0: path.append(f); f = bk[f]
        path = path[::-1]; sel = {int(F_s[f]): F_h[f] for f in path}; idx = sorted(sel)
        for f0, f1 in zip(path[:-1], path[1:]):
            ds = F_s[f1] - F_s[f0]
            if ds >= 2:   # skipped samples that DID have a surface near the line's level: a step/bump the path stepped around
                i0, i1 = int(F_s[f0]), int(F_s[f1])
                for i in range(i0 + 1, i1):
                    hi = F_h[f0] + (F_h[f1] - F_h[f0]) * (i - i0) / (i1 - i0)
                    if len(cands[i]) and np.min(np.abs(cands[i] - hi)) < 1.5: add('STEP', i, float(cands[i][np.argmin(np.abs(cands[i] - hi))] - hi), 'skipped by the line (surface off-level)'); break
            if ds >= 3 and abs(F_h[f1] - F_h[f0]) <= 0.6 + 0.12 * ds:
                i0, i1 = int(F_s[f0]), int(F_s[f1]); hs = np.interp(np.arange(i0, i1 + 1), [i0, i1], [F_h[f0], F_h[f1]])
                HOLES.append({'road': name, 'class': tg['highway'], 'length_m': int(i1 - i0), 'pts': [[round(float(Q[i, 0]), 2), round(float(Q[i, 1]), 2), round(float(hs[i - i0]), 3)] for i in range(i0, i1 + 1)]})
        h = np.array([sel[i] for i in idx]); s_ = np.array(idx, float)
        isfill = np.array([any(f for hh_, f in fills[i] if abs(hh_ - sel[i]) < 1e-3) for i in idx])
        for a in range(len(idx) - 1):
            ds = s_[a + 1] - s_[a]
            dh = h[a + 1] - h[a]
            if ds > 3 and abs(dh) <= 0.6 + 0.12 * ds: continue
            if abs(dh) > 0.6 + 0.12 * ds: add('JUMP', idx[a], dh, 'line has to change surface'); continue
            if ds > 1.5: continue
            # step: beyond the local grade (grade from the 4 m either side)
            lo, hi = max(0, a - 4), min(len(idx) - 1, a + 5)
            gl = np.polyfit(s_[lo:a + 1], h[lo:a + 1], 1)[0] if a - lo >= 2 else 0; gr = np.polyfit(s_[a + 1:hi + 1], h[a + 1:hi + 1], 1)[0] if hi - a >= 3 else gl
            exp = 0.5 * (gl + gr) * ds
            if abs(dh - exp) > 0.15: add('STEP', idx[a], dh - exp, 'at fill seam' if isfill[a] != isfill[a + 1] else ('inside fill' if isfill[a] else 'inside measured'))
        # kinks: grade change across 2 m windows
        for a in range(2, len(idx) - 2):
            if s_[a + 2] - s_[a - 2] > 4.5: continue
            g1 = (h[a] - h[a - 2]) / (s_[a] - s_[a - 2]); g2 = (h[a + 2] - h[a]) / (s_[a + 2] - s_[a])
            if abs(g2 - g1) > 0.06 and not any(abs(x['x'] - Q[idx[a], 0]) < 3 and abs(x['z'] - Q[idx[a], 1]) < 3 for x in ISS[-5:]):
                add('KINK', idx[a], g2 - g1, 'at fill seam' if len(set(isfill[a - 2:a + 3])) > 1 else ('inside fill' if isfill[a] else 'inside measured'))
# merge issues of the same kind within 4 m (the other carriageway, neighbouring samples)
keep = []
for x in ISS:
    if not any(k_['kind'] == x['kind'] and abs(k_['x'] - x['x']) < 4 and abs(k_['z'] - x['z']) < 4 for k_ in keep): keep.append(x)
from collections import Counter
summ = {'road_km': round(total_m / 1000, 2), 'own_level_holes': len(HOLES), 'own_level_hole_m': int(sum(h_['length_m'] for h_ in HOLES)), 'issues': len(keep), 'by_kind': dict(Counter(x['kind'] for x in keep)),
        'by_kind_where': dict(Counter(f"{x['kind']} {x['note']}" for x in keep if x['kind'] in ('STEP', 'KINK'))), 'per_km': round(len(keep) / max(total_m / 1000, 1e-6), 1)}
(D / f'rm27_{A}.json').write_text(json.dumps({'summary': summ, 'issues': keep, 'holes': HOLES}, indent=1)); print(A, json.dumps(summ))
# holes become seeds for the merge (rm25), accumulated across iterations
sp = D / f'rm27_{A}_seeds.json'; old = json.loads(sp.read_text()) if sp.exists() else []
def key_(h_): return (round(h_['pts'][0][0]), round(h_['pts'][0][1]), round(h_['pts'][-1][0]), round(h_['pts'][-1][1]))
have = {key_(h_) for h_ in old}; new = [h_ for h_ in HOLES if key_(h_) not in have]
sp.write_text(json.dumps(old + new)); print(f'  seeds: {len(old)} before, {len(new)} new')
