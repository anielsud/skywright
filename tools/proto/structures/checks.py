#!/usr/bin/env python3
"""Stage 6 checks, with numbers, on the exported sheets (tile_tin.py's tin_<ix>_<iz>.json) of a state:

    python -I checks.py S6DIR PREPDIR GCDIR OUT.json  after=TINDIR [before=TINDIR8b]

  C1 deck top vs the scan's deck points (class 17 cell medians, NOAA where it kept the deck, stage 1's seen-deck readings):
     |deck - point| median, p95, per structure and source. Before: today's decks (the network's deck runs, within their
     half width + 1 m: what the game draws and drives), with the share of the points they cover.
  C2 step at every deck end: after, every tie edge of the deck sheets (its midpoint, 2 cm inside on the deck vs 2 cm
     outside on the ground sheet) and every tie vertex; before, every one of today's deck ends on a ground road (its height
     vs the ground sheet there). |step| p50, p95, max; over 0.10 m listed.
  C3 no ground triangle above the rail bed under a deck: ground-sheet triangles (drawn ones) with their middle in a built
     footprint and within 1.5 m of a rail run: their highest corner vs the rail bed (the checked ground on the run there).
  C4 every retaining_wall piece (the city's, <= 6 m, with a step >= 1 m across it) in the set has a face: a wall face
     (after: kind wall) whose top edge is within 2.5 m of the piece's middle (before: any face >= 0.5 m high).
  C5 road centre lines on decks vs the deck surface: stage 1's measured deck readings (the roads' own heights), today's
     network deck runs (the game's road lines; traffic follows them), stage 4's deck stations inside a footprint.
  C6 outline roughness: each footprint's segments under 2 m with a turn over 30 degrees, and its zigzags (stairs).
  C7 deck and ground the same material where they meet (the class each side of every tie edge), and the deck's kerb step
     against the ground's.
"""
import sys, json, math, base64
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from matplotlib.tri import Triangulation

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'tools/proto/structures')); sys.path.insert(0, str(REPO / 'tools/proto/stage8')); sys.path.insert(0, str(REPO / 'tools/proto/city'))
import export6  # noqa: E402
import tile_tin as T8  # noqa: E402
import city  # noqa: E402

KINDS = T8.KINDS; K = T8.K
arr = lambda s, t: np.frombuffer(base64.b64decode(s), t)


class Sheet:
    """one packed sheet (g or d) of a chunk in world coords: vertices, triangles, kinds; at(x, z) -> height (NaN off it)"""
    def __init__(self, part, ix, iz, rim=None):
        self.X = ix * 500 + arr(part['x'], '<u2') / 100; self.Z = iz * 500 + arr(part['z'], '<u2') / 100; self.Y = arr(part['y'], '<i2') / 100
        if rim is not None: self.Y = self.Y.copy(); self.Y[arr(rim['i'], '<u4')] = arr(rim['y'], '<f4')
        self.T = arr(part['idx'], '<u4').reshape(-1, 3).astype(int); self.kind = arr(part['kind'], 'u1')
        self.faces = arr(part['faces'], '<u4').reshape(-1, 6).astype(int) if 'faces' in part else None
        self.edges = arr(part['edges'], '<u4').reshape(-1, 3).astype(int) if 'edges' in part else None
        # (a 2 m bucket grid of the triangles: the sheet has split vertices at kerbs, no single triangulation)
        self.B = {}; tx, tz = self.X[self.T], self.Z[self.T]
        for t, (a0, a1, b0, b1) in enumerate(zip(np.floor(tx.min(1) / 2).astype(int), np.floor(tx.max(1) / 2).astype(int), np.floor(tz.min(1) / 2).astype(int), np.floor(tz.max(1) / 2).astype(int))):
            for i in range(a0, a1 + 1):
                for j in range(b0, b1 + 1): self.B.setdefault((i, j), []).append(t)
    def find(self, x, z, mask=None):
        q = np.full(len(x), -1)
        for k in range(len(x)):
            for t in self.B.get((int(math.floor(x[k] / 2)), int(math.floor(z[k] / 2))), ()):
                if mask is not None and not mask[t]: continue
                a, b, c = self.T[t]; ax, az, bx, bz, cx, cz = self.X[a], self.Z[a], self.X[b], self.Z[b], self.X[c], self.Z[c]
                d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
                if abs(d) < 1e-12: continue
                l1 = ((bz - cz) * (x[k] - cx) + (cx - bx) * (z[k] - cz)) / d; l2 = ((cz - az) * (x[k] - cx) + (ax - cx) * (z[k] - cz)) / d
                if l1 >= -1e-9 and l2 >= -1e-9 and 1 - l1 - l2 >= -1e-9: q[k] = t; break
        return q
    def at(self, x, z, mask=None):
        x = np.atleast_1d(np.asarray(x, float)); z = np.atleast_1d(np.asarray(z, float)); q = self.find(x, z, mask); out = np.full(len(x), np.nan); ok = q >= 0
        t = self.T[q[ok]]; A = np.stack([self.X[t], self.Z[t]], -1); xq, zq = x[ok], z[ok]
        d = (A[:, 1, 1] - A[:, 2, 1]) * (A[:, 0, 0] - A[:, 2, 0]) + (A[:, 2, 0] - A[:, 1, 0]) * (A[:, 0, 1] - A[:, 2, 1]); d = np.where(d == 0, 1e-12, d)
        l1 = ((A[:, 1, 1] - A[:, 2, 1]) * (xq - A[:, 2, 0]) + (A[:, 2, 0] - A[:, 1, 0]) * (zq - A[:, 2, 1])) / d; l2 = ((A[:, 2, 1] - A[:, 0, 1]) * (xq - A[:, 2, 0]) + (A[:, 0, 0] - A[:, 2, 0]) * (zq - A[:, 2, 1])) / d
        out[ok] = l1 * self.Y[t[:, 0]] + l2 * self.Y[t[:, 1]] + (1 - l1 - l2) * self.Y[t[:, 2]]; return out


class State:
    def __init__(self, tindir, chunks):
        self.g, self.d = {}, {}
        for c in chunks:
            f = Path(tindir) / f"tin_{c.replace(',', '_')}.json"
            if not f.exists(): continue
            J = json.load(open(f)); ix, iz = J['ix'], J['iz']; self.g[c] = Sheet(J['g'], ix, iz, J.get('rim'))
            if 'd' in J: self.d[c] = Sheet(J['d'], ix, iz)
    def _per(self, D, x, z, mask_fn=None):
        x = np.atleast_1d(np.asarray(x, float)); z = np.atleast_1d(np.asarray(z, float)); out = np.full(len(x), np.nan)
        key = np.array([f'{int(math.floor(a / 500))},{int(math.floor(b / 500))}' for a, b in zip(x, z)])
        for k in np.unique(key):
            if k not in D: continue
            m = key == k; S = D[k]; out[m] = S.at(x[m], z[m], mask_fn(S) if mask_fn else None)
        return out
    def ground(self, x, z, drawn=True): return self._per(self.g, x, z, (lambda S: S.kind != K['lower']) if drawn else None)
    def deck(self, x, z): return self._per(self.d, x, z)


def stats(v):
    v = np.abs(np.asarray(v, float)); v = v[np.isfinite(v)]
    return dict(n=int(len(v)), p50=round(float(np.median(v)), 3), p95=round(float(np.percentile(v, 95)), 3), max=round(float(v.max()), 3)) if len(v) else dict(n=0)


def runs_of(prep, chunks):
    R = {}
    for c in chunks:
        f = Path(prep) / f"prep_{c.replace(',', '_')}.json"
        if not f.exists(): continue
        P = json.load(open(f))
        for d in P['decks']: R[json.dumps(d['pts'][:2] + d['pts'][-1:])] = dict(d, what=d['off'])
        for d in P['rails']: R[json.dumps(d['pts'][:2] + d['pts'][-1:])] = dict(d, what='rail', off='')
    return list(R.values())


def run_height(runs, x, z, pad=1.0, what=('deck',)):
    """today's deck surface: the network deck run's height at the nearest point of its centre line, within hw + pad"""
    out = np.full(len(x), np.nan)
    for r in runs:
        if r['what'] not in what or len(r['pts']) < 2: continue
        P = np.asarray(r['pts'], float); h = np.asarray(r['h'], float); ln = LineString(P); s = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
        for i in range(len(x)):
            p = Point(x[i], z[i]); d = ln.distance(p)
            if d <= r['hw'] + pad and (np.isnan(out[i]) or True): out[i] = np.interp(ln.project(p), s, h)
    return out


def main():
    S6D, PREP, GC, OUT = sys.argv[1:5]; kv = dict(a.split('=', 1) for a in sys.argv[5:])
    s6 = export6.Stage6(S6D); rec = s6.rec; chunks = rec['chunks']; runs = runs_of(PREP, chunks)
    T8.SET = tuple(rec['set']); G = T8.grid_sources(GC); Fc = T8.Field(G['Hc'].astype(float), G['x0'], G['z0'])
    states = {k: State(kv[k], chunks) for k in ('before', 'after') if k in kv}
    res = dict(set=rec['set'], chunks=chunks, structures=[s['id'] for s in s6.S], C1={}, C2={}, C3={}, C4={}, C5={})
    # C1
    for s in s6.S:
        D = s['data']; x, z, v, src = D[:, 0], D[:, 1], D[:, 2], D[:, 3].astype(int); e = {}
        e['fit_grid'] = stats(s['top'].at(x, z) - v)
        for nm, st in states.items():
            h = st.deck(x, z) if nm == 'after' else run_height(runs, x, z)
            e[nm] = dict(all=stats(h - v), covered_share=round(float(np.isfinite(h).mean()), 3), by_source={n_: stats((h - v)[src == k]) for k, n_ in enumerate(('class17', 'kept-noaa', 'seen-deck')) if (src == k).any()})
        res['C1'][s['id']] = e
    # C2
    if 'after' in states:
        A = states['after']; steps, lst, vsteps = [], [], []
        for c, D in A.d.items():
            for a, b, f in D.edges:
                if f: continue
                xa, za, xb, zb = D.X[a], D.Z[a], D.X[b], D.Z[b]
                if (abs(xa - xb) < 1e-3 and abs(xa % 500) < 1e-3) or (abs(za - zb) < 1e-3 and abs(za % 500) < 1e-3): continue  # (a chunk line)
                mx, mz = (xa + xb) / 2, (za + zb) / 2; l = math.hypot(xb - xa, zb - za) or 1; nx_, nz_ = (zb - za) / l, -(xb - xa) / l
                din = D.at([mx + nx_ * 0.02], [mz + nz_ * 0.02])[0]
                if not np.isfinite(din): nx_, nz_ = -nx_, -nz_; din = D.at([mx + nx_ * 0.02], [mz + nz_ * 0.02])[0]
                gout = A.ground([mx - nx_ * 0.02], [mz - nz_ * 0.02])[0]
                if np.isfinite(din) and np.isfinite(gout):
                    steps.append(din - gout)
                    if abs(din - gout) > 0.10: lst.append([round(mx, 1), round(mz, 1), round(din - gout, 3)])
        res['C2']['after'] = dict(tie_edges=stats(steps), over_10cm=lst[:40], n_over_10cm=len(lst))
    if 'before' in states:
        B = states['before']; steps, lst = [], []
        for r in runs:
            if r['what'] != 'deck': continue
            for e in r['ends']:
                if not e['ground']: continue
                if not (rec['set'][0] <= e['x'] < rec['set'][2] and rec['set'][1] <= e['z'] < rec['set'][3]): continue
                gh = B.ground([e['x'] + e['dx'] * 0.3], [e['z'] + e['dz'] * 0.3])[0]
                if not np.isfinite(gh): continue
                steps.append(e['y'] - gh); lst.append([round(e['x'], 1), round(e['z'], 1), round(e['y'] - gh, 3)])
        res['C2']['before'] = dict(deck_ends=stats(steps), ends=lst)
    # C3
    rails = [r for r in runs if r['what'] == 'rail' and len(r['pts']) >= 2]
    rl = unary_union([LineString(r['pts']) for r in rails]) if rails else LineString(); shapely.prepare(rl)
    for nm, st in states.items():
        n = bad = 0; worst = []; mx = -1e9
        for c, S in st.g.items():
            cx, cz = S.X[S.T].mean(1), S.Z[S.T].mean(1); m = shapely.contains_xy(s6.under, cx, cz) & (S.kind != K['lower'])
            if not m.any(): continue
            m &= shapely.dwithin(shapely.points(np.stack([cx, cz], 1)), rl, 1.5)  # (the rail bed: within 1.5 m of a track's line)
            for t in np.nonzero(m)[0]:
                p = rl.interpolate(rl.project(Point(cx[t], cz[t]))); bed = float(Fc.at([p.x], [p.y])[0]); top = float(S.Y[S.T[t]].max()); n += 1; mx = max(mx, top - bed)
                if top > bed + 0.3: bad += 1; worst.append([round(cx[t], 1), round(cz[t], 1), round(top - bed, 2)])
        worst.sort(key=lambda w: -w[2]); res['C3'][nm] = dict(triangles=n, above_bed_by_30cm=bad, max_above=round(mx, 2) if n else None, worst=worst[:15])
    # C4
    W = np.load(Path(S6D) / 'structures.npz')['walls']; setb = shapely.box(*rec['set'])
    city_w = [w for w in W if w[7] == 0 and setb.contains(Point((w[0] + w[2]) / 2, (w[1] + w[3]) / 2))]
    for nm, st in states.items():
        segs = []
        for c, S in st.g.items():
            if S.faces is None or not len(S.faces): continue
            F = S.faces; hgt = np.maximum(np.abs(S.Y[F[:, 0]] - S.Y[F[:, 3]]), np.abs(S.Y[F[:, 1]] - S.Y[F[:, 2]]))
            m = (F[:, 4] == K['wall']) if nm == 'after' else (hgt >= 0.5)
            for f in F[m]: segs.append(LineString([(S.X[f[0]], S.Z[f[0]]), (S.X[f[1]], S.Z[f[1]])]))
        SU = unary_union(segs) if segs else LineString(); shapely.prepare(SU)
        have = with_step = 0; miss = []; nostep = 0
        for w in city_w:
            if w[4] == 0: nostep += 1; continue
            with_step += 1; p = Point((w[0] + w[2]) / 2, (w[1] + w[3]) / 2)
            if not SU.is_empty and SU.distance(p) <= 2.5: have += 1
            else: miss.append([round(p.x, 1), round(p.y, 1), round(float(w[5] - w[6]), 2)])
        res['C4'][nm] = dict(city_pieces=len(city_w), no_step=nostep, with_step=with_step, with_face=have, missing=len(miss), missing_at=miss[:30], faces_counted=len(segs))
    # C5
    O = np.load(city.ROOT / 'observed/observed.npz'); Sm = np.load(city.ROOT / 'network/samples.npz'); bb = rec['set']
    m = (Sm['x'] > bb[0]) & (Sm['x'] < bb[2]) & (Sm['z'] > bb[1]) & (Sm['z'] < bb[3]); x, z, v, h = Sm['x'][m], Sm['z'][m], O['verdict'][m], O['h'][m]
    inn = shapely.contains_xy(s6.under, x, z) & np.isfinite(h)
    St = np.load(city.ROOT / 'plan/stations.npz'); ms = (St['x'] > bb[0]) & (St['x'] < bb[2]) & (St['z'] > bb[1]) & (St['z'] < bb[3]) & (St['level'] == 2)
    for nm, st in states.items():
        dk = st.deck(x[inn], z[inn]) if nm == 'after' else run_height(runs, x[inn], z[inn])
        dr = []
        for r in runs:
            if r['what'] != 'deck': continue
            P = np.asarray(r['pts'], float); hh = np.asarray(r['h'], float)
            on = st.deck(P[:, 0], P[:, 1]) if nm == 'after' else hh
            dr += list(hh - on)
        res['C5'][nm] = dict(stage1_readings_on_decks=dict(stats(dk - h[inn]), covered=round(float(np.isfinite(dk).mean()), 3) if inn.any() else None),
                             today_network_deck_runs_vs_deck=stats(dr),
                             stage4_deck_stations_inside_built_footprints=round(float(shapely.contains_xy(s6.under.buffer(1.0), St['x'][ms], St['z'][ms]).mean()), 3) if ms.any() else None)
    # C6 outline roughness (structures.py roughness): per structure, the footprint's short sharp turns and zigzags (a raster's
    # stairs); before: an earlier state's structures.npz (before_s6=DIR)
    import structures as S6m
    res['C6'] = {'after': {s['id']: S6m.roughness(s['fp']) for s in s6.S}}
    if 'before_s6' in kv:
        NB = np.load(Path(kv['before_s6']) / 'structures.npz'); res['C6']['before'] = {str(i): S6m.roughness(shapely.from_wkb(NB[f'{i}.fp'].tobytes())) for i in NB['ids']}
    for k in list(res['C6']): res['C6'][k]['all'] = {q: sum(v[q] for v in res['C6'][k].values()) for q in ('short_turns', 'zigzags')}
    # C7 deck and ground the same material where they meet: at every tie edge, the deck triangle's class (roadbed, or walk:
    # sidewalk and median) against the ground triangle's across it; and the deck's walk standing on its roadbed by the
    # ground's kerb (the kerb faces' height, as the ground's kerb faces)
    if 'after' in states:
        A = states['after']; same = diff = 0; bad = []; dk = []; gk = []
        WALKS = {K['sidewalk'], K['median']}
        for c, D in A.d.items():
            for a, b, f in D.edges:
                if f: continue
                xa, za, xb, zb = D.X[a], D.Z[a], D.X[b], D.Z[b]
                if (abs(xa - xb) < 1e-3 and abs(xa % 500) < 1e-3) or (abs(za - zb) < 1e-3 and abs(za % 500) < 1e-3): continue
                mx, mz = (xa + xb) / 2, (za + zb) / 2; l = math.hypot(xb - xa, zb - za) or 1; nx_, nz_ = (zb - za) / l, -(xb - xa) / l
                qi = D.find(np.array([mx + nx_ * 0.05]), np.array([mz + nz_ * 0.05]))[0]
                if qi < 0: nx_, nz_ = -nx_, -nz_; qi = D.find(np.array([mx + nx_ * 0.05]), np.array([mz + nz_ * 0.05]))[0]
                G_ = A.g.get(c); qo = G_.find(np.array([mx - nx_ * 0.05]), np.array([mz - nz_ * 0.05]), G_.kind != K['lower'])[0] if G_ else -1
                if qi < 0 or qo < 0: continue
                kd_ = 'walk' if D.kind[qi] in (1, 2) else 'roadbed'; kg_ = 'walk' if G_.kind[qo] in WALKS else 'roadbed' if G_.kind[qo] == K['roadbed'] else KINDS[G_.kind[qo]]
                if kd_ == kg_: same += 1
                else: diff += 1; bad.append([round(mx, 1), round(mz, 1), kd_, kg_])
            if D.faces is not None and len(D.faces):
                F = D.faces; dk += list(np.maximum(D.Y[F[:, 0]] - D.Y[F[:, 3]], D.Y[F[:, 1]] - D.Y[F[:, 2]]))
        for c, G_ in A.g.items():
            if G_.faces is None: continue
            F = G_.faces[np.isin(G_.faces[:, 4], [K['sidewalk'], K['median']])]
            if len(F): gk += list(np.maximum(G_.Y[F[:, 0]] - G_.Y[F[:, 3]], G_.Y[F[:, 1]] - G_.Y[F[:, 2]]))
        q = lambda v: [round(float(np.percentile(v, p_)), 3) for p_ in (10, 50, 90)] if len(v) else None
        res['C7'] = dict(tie_edges_same_class=same, tie_edges_other_class=diff, other_at=bad[:20], deck_kerb_faces=len(dk), deck_kerb_step_p10_p50_p90=q(dk), ground_kerb_step_p10_p50_p90=q(gk))
    if 'probe' in kv:  # (the points the in-game probe, checks.mjs, reads the game at: both states the same)
        rng = np.random.default_rng(6); pr = dict(structures={}, set=rec['set'])
        for s in s6.S:
            D = s['data']; k = rng.choice(len(D), min(len(D), 2500), replace=False) if len(D) else []
            fp = s['fp']; xs, zs = np.meshgrid(np.arange(fp.bounds[0], fp.bounds[2], 2.0), np.arange(fp.bounds[1], fp.bounds[3], 2.0)); m = shapely.contains_xy(fp.buffer(-1.0), xs, zs)
            pr['structures'][s['id']] = dict(pts=np.round(D[k, :3], 3).tolist(), src=D[k, 3].astype(int).tolist(), ties=np.round(s['tie_n'], 3).tolist(), inside=np.round(np.stack([xs[m], zs[m]], 1), 2).tolist(), top=np.round(s['top'].at(xs[m], zs[m]), 3).tolist())
        rp = []
        for r in rails:
            ln = LineString(r['pts']).intersection(s6.under)
            for seg in getattr(ln, 'geoms', [ln]):
                if seg.is_empty or seg.geom_type != 'LineString': continue
                for t in np.arange(0, seg.length, 1.0): p = seg.interpolate(t); rp.append([round(p.x, 2), round(p.y, 2), round(float(Fc.at([p.x], [p.y])[0]), 3)])
        pr['rail_bed_under_decks'] = rp
        if 'after' in states:  # (the exported decks' tie edges: their middles and outward normals)
            te = []
            for c, D in states['after'].d.items():
                for a, b, f in D.edges:
                    if f: continue
                    xa, za, xb, zb = D.X[a], D.Z[a], D.X[b], D.Z[b]
                    if (abs(xa - xb) < 1e-3 and abs(xa % 500) < 1e-3) or (abs(za - zb) < 1e-3 and abs(za % 500) < 1e-3): continue
                    mx, mz = (xa + xb) / 2, (za + zb) / 2; l = math.hypot(xb - xa, zb - za) or 1; nx_, nz_ = (zb - za) / l, -(xb - xa) / l
                    if np.isfinite(D.at([mx + nx_ * 0.05], [mz + nz_ * 0.05])[0]): nx_, nz_ = -nx_, -nz_
                    te.append([round(mx, 3), round(mz, 3), round(nx_, 4), round(nz_, 4)])
            pr['tie_edges'] = te
        pr['deck_ends_today'] = [[e['x'], e['z'], e['dx'], e['dz'], e['y']] for r in runs if r['what'] == 'deck' for e in r['ends'] if e['ground']]
        json.dump(pr, open(kv['probe'], 'w'))
    json.dump(res, open(OUT, 'w'), indent=1); print(json.dumps(res, indent=1)[:6000])


if __name__ == '__main__':
    main()
