#!/usr/bin/env python3
"""Stage 7 prototype (area B): the markings and lane paths from stage 4's plan (tools/proto/plan: lines.npz, paths.npz,
junctions.json, joins.json, stations.npz), draped on the stage 8b whole-chunk sheets (tools/proto/stage8/tile_tin.py).

  python -I paint.py OUTDIR -12,-5 -12,-6 -11,-5 -11,-6
    -> OUTDIR/paint_<ix>_<iz>.json  per chunk: { x, z (float32 m, world, base64), idx (uint32), col (uint8: 0 white,
                                    1 yellow) a corner }; addpaint.mjs gives them heights and puts them in the surface file
       OUTDIR/lanes7.json            per placed travel lane: road, row, direction, lane from the kerb, [[x, z], ...]
                                    (addpaint.mjs: heights, and the link to the traffic graph's lane)
       OUTDIR/marks.json             every marking as a polyline or polygon (for checks.py and the viewer)
       OUTDIR/paint_stats.json

What is painted (stage 4's lines are the lane boundaries, stage 4 README):
  lane     dashed white 0.12 m, 3 m on 9 m off, phase continuous along the chained line
  centre   double yellow, two 0.10 m lines 0.24 m apart (centres +-0.12)
  median   single yellow 0.10 m (a carriageway's edge along a median)
  edge     solid white 0.10 m (stage 4 places it 0.2 m in from the kerb, or at the lane group's edge past a margin)
  parking  not painted (NYC streets mostly paint none; kept in marks.json)
  bike     solid white 0.15 m
  stop bar solid white 0.45 m along the arm, across stage 4's stop line (kerb to centre on the incoming half)
  crosswalk continental: bars 0.6 m wide, 0.6 m apart across the street, 3.0 m long, from 0.3 to 3.3 m inside the junction
           area at the arm's exit, kerb to kerb (the roadbed's interval under the line, inset 0.3 m)
Lines: each stage 4 line split where it has no offsets; lines of one kind whose ends meet (within 3.2 m, in line and
within 0.35 m across: a piece boundary, a way boundary, a plain join) chained into one; extended along their last
direction to the junction area polygon (at most 2.6 m) where the next station is in a junction; then cut out of every
junction area polygon (no paint inside one but stop bars and crosswalks) and to the measured set.
Heights (addpaint.mjs): the chunk's surface as the game builds it (Layout.heightAt on the applied surface file) + LIFT.
Solid lines get a corner every 5 m at most (the sheet's roadbed is smooth: tile_tin.py TOL 0.10 m), a dash and a crosswalk
bar their two ends.
"""
import sys, json, math, base64, collections, time
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import LineString, Polygon, MultiLineString, Point, box as sbox
from shapely.ops import unary_union, linemerge
from scipy.spatial import cKDTree
REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'tools/proto/plan'))
from pcommon import OUT as PLAN, STATE, load_json  # noqa: E402
sys.path.insert(0, str(REPO / 'tools/proto/city'))
import city  # noqa: E402

W = {'lane': 0.12, 'centre': 0.10, 'median': 0.10, 'edge': 0.10, 'bike': 0.15}
UNPAINTED = {'parking'}   # (NYC streets mostly paint no parking line: the line is kept in marks.json, not painted)
YELLOW = {'centre', 'median'}
DASH, GAP = 3.0, 9.0
STOP_W, XW_LEN, XW_IN, XW_BAR, XW_GAP, XW_INSET = 0.45, 3.0, 0.3, 0.6, 0.6, 0.3
CHAIN_D, CHAIN_X, CHAIN_COS, EXT_MAX = 3.2, 0.35, 0.95, 2.6
NO_XW = {'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'}
b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()


def load(chunks):
    xs = [ix * 500 for ix, _ in chunks]; zs = [iz * 500 for _, iz in chunks]
    SET = (min(xs), min(zs), max(xs) + 500, max(zs) + 500)
    Z = np.load(PLAN / 'stations.npz')
    D = {k: Z[k] for k in ('x', 'z', 'tx', 'tz', 'road', 'state', 'level', 'stretch', 's', 'way')}
    pad = 120
    near = (D['x'] > SET[0] - pad) & (D['x'] < SET[2] + pad) & (D['z'] > SET[1] - pad) & (D['z'] < SET[3] + pad)
    return SET, D, near


def world_lines(D, near, npz, keep_kind=None):
    """(kind or (dir, k), road, rows, (n, 2) points) per run of finite offsets of each stored line touching the area"""
    Z = np.load(PLAN / npz); L = {k: Z[k] for k in Z.files}; out = []
    cs = np.r_[0, np.cumsum(near)]                                  # (a line touches the area: a near station in i0..i1)
    for q in np.nonzero(cs[L['i1']] - cs[L['i0']] > 0)[0]:
        a, b = int(L['i0'][q]), int(L['i1'][q])
        of = L['off'][L['off_start'][q]:L['off_start'][q] + (b - a)].astype(float)
        rows = np.arange(a, b); x = D['x'][rows] + D['tz'][rows] * of; z = D['z'][rows] - D['tx'][rows] * of
        ok = np.isfinite(of)
        if not ok.any(): continue
        tag = str(L['kind'][q]) if 'kind' in L else (int(L['dir'][q]), int(L['k'][q]))
        cut = np.nonzero(np.diff(np.r_[0, ok.astype(int), 0]))[0]
        for s, e in zip(cut[::2], cut[1::2]):
            if e - s >= 2: out.append(dict(kind=tag, road=int(L['road'][q]), rows=rows[s:e], pts=np.c_[x[s:e], z[s:e]]))
    return out


def chain(lines):
    """join lines of one kind whose ends meet in line (piece and way boundaries, plain joins)"""
    ends = []
    for i, l in enumerate(lines):
        P = l['pts']
        for e, (p, q) in ((0, (P[0], P[1])), (1, (P[-1], P[-2]))):
            d = p - q; d = d / max(np.hypot(*d), 1e-9); ends.append((i, e, p, d))       # d: pointing out of the line
    E = np.array([p for _, _, p, _ in ends]); tree = cKDTree(E); pairs = []
    for a, b in tree.query_pairs(CHAIN_D):
        (ia, ea, pa, da), (ib, eb, pb, db) = ends[a], ends[b]
        if ia == ib or lines[ia]['kind'] != lines[ib]['kind']: continue
        if da @ db > -CHAIN_COS: continue                                   # the two ends must face each other
        v = pb - pa; along = v @ da; across = abs(v[0] * da[1] - v[1] * da[0])
        if along < -0.5 or across > CHAIN_X: continue
        pairs.append((across + 0.1 * abs(along), a, b))
    pairs.sort(); used = set(); link = {}
    for _, a, b in pairs:
        if a in used or b in used: continue
        used |= {a, b}; link[a] = b; link[b] = a
    seen = set(); out = []; joined = 0
    for i, l in enumerate(lines):
        if i in seen: continue
        # walk to one end of the chain
        cur, e = i, 0
        visited = {i}
        while (cur * 2 + e) in link:
            o = link[cur * 2 + e]; nxt = o // 2
            if nxt in visited: break
            visited.add(nxt); cur, e = nxt, 1 - (o % 2)
        # cur's end e is a free end: walk from it
        start, se = cur, e
        P = [lines[start]['pts'] if se == 0 else lines[start]['pts'][::-1]]; rows = [(start, se)]; seen.add(start)
        cur, ce = start, 1 - se
        while (cur * 2 + ce) in link:
            o = link[cur * 2 + ce]; nxt, ne = o // 2, o % 2
            if nxt in seen: break
            seen.add(nxt); joined += 1
            P.append(lines[nxt]['pts'] if ne == 0 else lines[nxt]['pts'][::-1]); rows.append((nxt, ne)); cur, ce = nxt, 1 - ne
        out.append(dict(kind=l['kind'], parts=rows, pts=np.vstack(P)))
    return out, joined


def strip(P, w):
    """a polyline -> quads w wide (corners left, right per vertex, mitred, limited)"""
    P = np.asarray(P, float); n = len(P)
    if n < 2: return None
    d = np.diff(P, axis=0); l = np.hypot(d[:, 0], d[:, 1]); ok = l > 1e-6
    if not ok.all():
        keep = np.r_[True, ok]; P = P[keep]; n = len(P)
        if n < 2: return None
        d = np.diff(P, axis=0); l = np.hypot(d[:, 0], d[:, 1])
    t = d / l[:, None]; nrm = np.c_[-t[:, 1], t[:, 0]]
    vn = np.vstack([nrm[:1], nrm[:-1] + nrm[1:], nrm[-1:]]); vl = np.hypot(vn[:, 0], vn[:, 1]); vn = vn / np.maximum(vl, 1e-9)[:, None]
    sc = np.ones(n)
    for i in range(1, n - 1):
        c = vn[i] @ nrm[i]; sc[i] = 1 / max(c, 0.5)
    L = P + vn * (w / 2 * sc)[:, None]; R = P - vn * (w / 2 * sc)[:, None]
    V = np.empty((2 * n, 2)); V[0::2] = L; V[1::2] = R
    I = []
    for i in range(n - 1):
        a, b, c, e = 2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 3
        I += [(a, b, c), (b, e, c)]
    return V, np.asarray(I, int)


def densify(P, step=5.0):
    out = [P[0]]
    for p, q in zip(P[:-1], P[1:]):
        l = math.hypot(*(q - p)); k = max(1, int(math.ceil(l / step)))
        for s in range(1, k + 1): out.append(p + (q - p) * s / k)
    return np.asarray(out)


def dashes(P, dash=DASH, gap=GAP, phase=0.0):
    """pieces of a polyline: dash on, gap off, from its start"""
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; per = dash + gap; out = []
    s = -phase
    while s < d[-1]:
        a, b = max(s, 0), min(s + dash, d[-1])
        if b - a > 0.3:
            xs = np.interp(np.r_[a, d[(d > a) & (d < b)], b], d, P[:, 0]); zs = np.interp(np.r_[a, d[(d > a) & (d < b)], b], d, P[:, 1])
            out.append(np.c_[xs, zs])
        s += per
    return out


def main():
    t0 = time.time()
    outdir = sys.argv[1]; chunks = [tuple(map(int, a.split(','))) for a in sys.argv[2:]]
    Path(outdir).mkdir(parents=True, exist_ok=True)
    SET, D, near = load(chunks); setbox = sbox(*SET); st = collections.Counter()
    roads = load_json(PLAN / 'roads.json')
    # junction areas touching the set
    J = [j for j in load_json(PLAN / 'junctions.json') if j['polygon'] and any(SET[0] - 60 < n['x'] < SET[2] + 60 and SET[1] - 60 < n['z'] < SET[3] + 60 for n in j['nodes'])]
    JP = []
    for j in J:
        ps = [Polygon(rg[0], rg[1:]).buffer(0) for rg in j['polygon'] if len(rg[0]) >= 3]
        j['poly'] = unary_union(ps) if ps else Polygon(); JP.append(j['poly'])
    JU = unary_union(JP) if JP else Polygon(); shapely.prepare(JU)
    bb = (SET[0] - 60, SET[1] - 60, SET[2] + 60, SET[3] + 60)
    RB = unary_union([g.buffer(0) for g, _ in city.shapes('roadbed', bb) if g.geom_type.endswith('Polygon')])
    MD = unary_union([g.buffer(0) for g, _ in city.shapes('median', bb) if g.geom_type.endswith('Polygon')])
    CW = RB.difference(MD); shapely.prepare(CW)
    # ---- lines: runs, chained, extended to junction areas, cut out of them and to the set
    runs = world_lines(D, near, 'lines.npz')
    for l in runs:
        # an end whose next station (beyond the run) is a junction station: extend along its direction to the polygon
        P = l['pts']; r0, r1 = l['rows'][0], l['rows'][-1]
        for end, (ri, nxt, p, q) in enumerate(((r0, r0 - 1, P[0], P[1]), (r1, r1 + 1, P[-1], P[-2]))):
            if not (0 <= nxt < len(D['road'])) or D['road'][nxt] != D['road'][ri] or D['state'][nxt] != STATE['junction']: continue
            d = (p - q) / max(np.hypot(*(p - q)), 1e-9); seg = LineString([p, p + d * EXT_MAX])
            hit = seg.intersection(JU.boundary) if not JU.is_empty else None
            if hit is None or hit.is_empty: continue
            c = shapely.get_coordinates(hit); k = np.argmin(np.hypot(c[:, 0] - p[0], c[:, 1] - p[1])); e_ = c[k]
            if np.hypot(*(e_ - p)) < 0.05: continue
            l['pts'] = np.vstack([e_[None], l['pts']]) if end == 0 else np.vstack([l['pts'], e_[None]]); st['ends extended to a junction area'] += 1
            if end == 0: l['rows'] = np.r_[l['rows'][:1], l['rows']]
            else: l['rows'] = np.r_[l['rows'], l['rows'][-1:]]
    chained, joined = chain(runs); st['line joins chained (piece, way and plain-join boundaries)'] = joined
    marks = []; geo = collections.defaultdict(lambda: ([], [], []))   # chunk -> (verts xz, tris, col)
    def add(V, I, col):
        cx = V[I].mean(1); ci = np.floor(cx[:, 0] / 500).astype(int); cj = np.floor(cx[:, 1] / 500).astype(int)
        for k in chunks:
            m = (ci == k[0]) & (cj == k[1])
            if not m.any(): continue
            Vs, Is, Cs = geo[k]; base = sum(len(v) for v in Vs); used = np.unique(I[m]); re = -np.ones(len(V), int); re[used] = np.arange(len(used)) + base
            Vs.append(V[used]); Is.append(re[I[m]]); Cs.append(np.full(len(used), col, np.uint8))
    for c in chained:
        kind = c['kind']; g = LineString(c['pts'])
        if not JU.is_empty: g = g.difference(JU)
        g = g.intersection(setbox)
        parts = [p for p in shapely.get_parts(linemerge(g) if g.geom_type == 'MultiLineString' else g) if p.geom_type == 'LineString' and p.length > 0.3]
        for p in parts:
            P = np.asarray(p.coords); marks.append(dict(kind=kind, pts=np.round(P, 2).tolist()))
            st[f'{kind} m'] += p.length
            if kind in UNPAINTED: continue
            pieces = dashes(P) if kind == 'lane' else [P]
            offs = [-0.12, 0.12] if kind == 'centre' else [0.0]
            for Q in pieces:
                Q = densify(Q) if kind != 'lane' else Q          # (a dash: its two ends)
                for o in offs:
                    if o:
                        d = np.gradient(Q, axis=0); d /= np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-9)[:, None]; Qo = Q + np.c_[-d[:, 1], d[:, 0]] * o
                    else: Qo = Q
                    s_ = strip(Qo, W[kind])
                    if s_: add(*s_, 1 if kind in YELLOW else 0)
    # ---- stop bars and crosswalks per arm
    rb_ok = lambda P: shapely.contains_xy(CW, P[:, 0], P[:, 1])
    for j in J:
        if 'shallow-angle merge or diverge (gore)' in j['flags']: continue
        for a in j['arms']:
            if a.get('exit_d') is None or 'heading' not in a: continue
            r = roads[a['road']]
            if a.get('stop') and r['cls'] not in ('motorway', 'motorway_link'):
                (x0, z0), (x1, z1) = a['stop']; hx, hz = a['heading']           # heading: out of the junction along the arm
                if setbox.contains(Point((x0 + x1) / 2, (z0 + z1) / 2)):
                    P = np.array([[x0, z0], [x1, z1]]) + np.array([hx, hz]) * (STOP_W / 2)   # the bar's centre half its width out
                    s_ = strip(densify(P, 4.0), STOP_W)
                    if s_: add(*s_, 0); marks.append(dict(kind='stop', pts=np.round(P, 2).tolist())); st['stop bars'] += 1
            if r['cls'] in NO_XW: continue
            # crosswalk: the arm's line from XW_IN to XW_IN + XW_LEN inside the area's exit; across it, the carriageway
            # interval under its middle line, inset; continental bars
            s_mid = a['s_node'] + a['dir'] * (a['exit_d'] - XW_IN - XW_LEN / 2)
            xs_, zs_ = road_point(D, r, s_mid)
            if xs_ is None or not setbox.contains(Point(xs_, zs_)): continue
            hx, hz = a['heading']; nx, nz = -hz, hx
            line = LineString([(xs_ - nx * 30, zs_ - nz * 30), (xs_ + nx * 30, zs_ + nz * 30)])
            seg = line.intersection(CW.union(j['poly']) if not j['poly'].is_empty else CW)
            best = None
            for g in shapely.get_parts(seg):
                if g.geom_type != 'LineString': continue
                if g.distance(Point(xs_, zs_)) < 0.5: best = g; break
            if best is None: st['crosswalks without a carriageway under them'] += 1; continue
            c = np.asarray(best.coords); t = (c - [xs_, zs_]) @ [nx, nz]; ta, tb = t.min() + XW_INSET, t.max() - XW_INSET
            # no wider than the arm's own roadbed at its exit (+1 m): the cross street's roadbed is not this crosswalk's
            w_arm = a.get('width')
            if w_arm and tb - ta > w_arm + 2: lim = (w_arm + 2) / 2; ta, tb = max(ta, -lim), min(tb, lim)
            if tb - ta < 2: continue
            nb = int((tb - ta + XW_GAP) // (XW_BAR + XW_GAP)); sp = (tb - ta - nb * XW_BAR) / max(nb - 1, 1) if nb > 1 else 0
            bars = []
            for k in range(nb):
                tc = ta + XW_BAR / 2 + k * (XW_BAR + sp); cx, cz = xs_ + nx * tc, zs_ + nz * tc
                P = np.array([[cx - hx * XW_LEN / 2, cz - hz * XW_LEN / 2], [cx + hx * XW_LEN / 2, cz + hz * XW_LEN / 2]])
                s_ = strip(P, XW_BAR)
                if s_: add(*s_, 0); bars.append(np.round(P, 2).tolist())
            if bars: marks.append(dict(kind='crosswalk', bars=bars, span=[round(float(tb - ta), 2)])); st['crosswalks'] += 1
    # ---- per chunk: heights, the file
    for k in chunks:
        Vs, Is, Cs = geo.get(k, ([], [], []))
        if not Vs: continue
        V = np.vstack(Vs); I = np.vstack(Is); C = np.concatenate(Cs)
        st['paint vertices'] += len(V); st['paint triangles'] += len(I)
        json.dump({'ix': k[0], 'iz': k[1], 'x': b64(V[:, 0].astype('<f4')), 'z': b64(V[:, 1].astype('<f4')),
                   'idx': b64(I.ravel().astype('<u4')), 'col': b64(C)}, open(f'{outdir}/paint_{k[0]}_{k[1]}.json', 'w'))
    # ---- lane paths (stage 4's paths.npz: each placed travel lane's centre), heights from the sheet
    lanes = []; D_way = D['way']
    for l in world_lines(D, near, 'paths.npz'):
        P = l['pts']; ins = shapely.contains_xy(setbox, P[:, 0], P[:, 1])
        if not ins.any(): continue
        P = P[ins]; rows = l['rows'][ins]
        if len(P) < 2: continue
        r = roads[l['road']]; dr, kk = l['kind']
        lanes.append(dict(road=r['key'], row=l['road'], name=r['name'], cls=r['cls'], dir=dr, k=kk, i0=int(rows[0]), i1=int(rows[-1]) + 1,
                          way=int(D_way[rows[0]]), pts=np.round(P, 2).tolist()))
    json.dump(lanes, open(f'{outdir}/lanes7.json', 'w'))
    json.dump(dict(marks=marks, set=SET), open(f'{outdir}/marks.json', 'w'))
    st = {k: (round(v, 1) if isinstance(v, float) else v) for k, v in st.items()}; st['lanes'] = len(lanes); st['s'] = round(time.time() - t0, 1)
    json.dump(st, open(f'{outdir}/paint_stats.json', 'w'), indent=1); print(json.dumps(st, indent=1))


def road_point(D, r, s):
    i0, i1 = r['i0'], r['i1']; ss = D['s'][i0:i1]
    if not (ss[0] - 0.01 <= s <= ss[-1] + 0.01): return None, None
    return float(np.interp(s, ss, D['x'][i0:i1])), float(np.interp(s, ss, D['z'][i0:i1]))


if __name__ == '__main__':
    main()
