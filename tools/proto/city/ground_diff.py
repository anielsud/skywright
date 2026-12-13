#!/usr/bin/env python3
"""Checked ground, part 2: where NOAA 2017 and today's game ground disagree by more than 2 m, citywide on land, and why.

Input: ground/grids.npz (ground_grids.py: G game, N NOAA, T raw 3DEP on the game's 4.56 m fine grid), the city layers
(city.py), OSM ways (~/.cache/skywright-real/nyc/osm/ways.json), NYC building footprints (~/.cache/skywright-real/nyc/nycbf,
indexed once into ground/bldg.npz), the census groups (network/view/groups.json), the scan points (city.points tiles).

Clustering: cells (fine-grid nodes) on land in scope, inside the hi square >= 200 m from its edge (the game's ground blends
to the coarse base over its last 200 m), with N and G both defined and |N - G| > 2 m; joined 8-connected regardless of sign
(the area B test's rule: it reproduces its 41 clusters of >= 10 cells). Components of >= 10 cells (>= 208 m2) are the
"clusters"; components of 3..9 cells are classified by the same rules as "small"; 1..2 cells are counted only.

Evidence per component (cells C; rim R = 2..4 cells (9..18 m) outside C, minus other > 2 m cells):
  d = N - G (mean, signed extreme, share positive); N - T and G - T (is it the DEMs or the game's filter?)
  u_N, u_G, u_T = median over C minus median over R of each source (a bump or a pit in that source's own surface)
  shares of C: on a mapped deck (planimetric transportation structure, railroad structure polygon, OSM bridge way buffered
  6 m road / 4 m rail), near one (<= 40 m), by a retaining wall (<= 6 m), by a surface railway (<= 8 m), in a building
  footprint, on roadbed, at water (G or N < 0.5 m, or <= 20 m from the land scope's edge); a tunnel portal (OSM tunnel way end)
  <= 40 m; census groups whose outline meets C; scan points in C (ground class 2 and deck class 17 heights vs N and G).
Output: ground/clusters.json (records), ground/labels.npz (component id per > 2 m cell), ground/diff_report.json
Run: <venv python> -I ground_diff.py [index|evidence|classify]   (index: the building footprints; evidence then classify)

GROUND_GRID=out (scope = all five boroughs, 2026-12-13): the same clustering, evidence and rules on ground/out/grids.npz (land
outside the hi core, ground_grids.py out) where G is RAW 3DEP; outputs in ground/out/. Rule 2 (the game's filter) cannot fire
there (G = T), so every cluster outside is a NOAA-vs-3DEP disagreement; narrow features the game's 3 x 3 median + gaussian would
have hidden inside hi (a 3DEP bump of a few cells) are seen outside.
"""
import collections, functools, json, math, sys, time
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / 'surface'))
import city  # noqa: E402

import os
GROUND = city.ROOT / 'ground'
OUTSIDE = os.environ.get('GROUND_GRID') == 'out'   # the grid outside the hi square's core (ground_grids.py out): NOAA vs RAW 3DEP
OUTD = GROUND / 'out' if OUTSIDE else GROUND
OSM = Path.home() / '.cache/skywright-real/nyc/osm/ways.json'
NYCBF = Path.home() / '.cache/skywright-real/nyc/nycbf'
NYC = ['Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island']
HOLE_MAX = 10000.0  # m2: a larger 3DEP pit next to a deck is a real feature (Hudson Yards: the open yard before the platform)
THR = 2.0; MIN_CLUSTER = 10; MIN_SMALL = 3; EDGE = 200.0
NODATA = -32768


def load_grids():
    d = np.load(OUTD / 'grids.npz'); sp = float(d['sp']); n = int(d['n'])
    G, N, T = [np.where(d[k] == NODATA, np.nan, d[k].astype(np.float32) / 100) for k in 'GNT']
    if 'nx' in d.files: core = np.ones(G.shape, bool)   # (outside grid: 'land' is already the land outside the hi core)
    else:
        ii = np.arange(n) * sp; e1 = np.minimum(ii, (n - 1) * sp - ii)
        core = (e1[None, :] >= EDGE) & (e1[:, None] >= EDGE)
    return dict(G=G, N=N, T=T, land=d['land'] > 0, core=core, x0=float(d['x0']), z0=float(d['z0']), sp=sp, n=n)


# ---------------- building footprints (NYC Open Data building footprints, cached pages) ----------------
def index_buildings():
    from common import ll2game
    xy, off, bb, cy, hr, fc, oid = [], [0], [], [], [], [], []
    for p in sorted(NYCBF.glob('page_*.json'), key=lambda p: int(p.stem.split('_')[1])):
        for r in json.load(open(p)):
            g = r.get('the_geom') or {}
            polys = g.get('coordinates') if g.get('type') == 'MultiPolygon' else [g.get('coordinates')] if g.get('type') == 'Polygon' else []
            for poly in polys or []:
                if not poly or len(poly[0]) < 4: continue
                a = np.asarray(poly[0], float)[:, :2]; x, z = ll2game(a[:, 0], a[:, 1])
                xy.append(np.c_[x, z].astype(np.float32)); off.append(off[-1] + len(a)); bb.append((x.min(), z.min(), x.max(), z.max()))
                cy.append(int(r.get('construction_year') or 0) if str(r.get('construction_year') or '0').isdigit() else 0)
                try: hr.append(float(r.get('height_roof') or 'nan') * 0.3048)
                except ValueError: hr.append(np.nan)
                fc.append(int(r.get('feature_code') or 0) if str(r.get('feature_code') or '0').isdigit() else 0); oid.append(int(r.get('objectid') or 0))
    np.savez_compressed(GROUND / 'bldg.npz', xy=np.concatenate(xy), off=np.array(off, np.int64), bbox=np.array(bb, np.float32), cyear=np.array(cy, np.int16),
                        hroof=np.array(hr, np.float32), fcode=np.array(fc, np.int16), objectid=np.array(oid, np.int64))
    print('buildings', len(bb))


@functools.lru_cache(1)
def _bldg():
    d = np.load(GROUND / 'bldg.npz'); return {k: d[k] for k in d.files}


def buildings(bbox):
    """footprints whose bbox meets bbox: [(shapely Polygon, {cyear, hroof m, fcode, objectid})]"""
    from shapely.geometry import Polygon
    B = _bldg(); b = B['bbox']
    sel = np.flatnonzero((b[:, 0] <= bbox[2]) & (b[:, 2] >= bbox[0]) & (b[:, 1] <= bbox[3]) & (b[:, 3] >= bbox[1]))
    out = []
    for k in sel:
        P = Polygon(B['xy'][B['off'][k]:B['off'][k + 1]]).buffer(0)
        out.append((P, dict(cyear=int(B['cyear'][k]), hroof=None if not np.isfinite(B['hroof'][k]) else round(float(B['hroof'][k]), 1), fcode=int(B['fcode'][k]), objectid=int(B['objectid'][k]))))
    return out


# ---------------- OSM lines ----------------
@functools.lru_cache(1)
def osm_lines():
    """{'road_bridge', 'rail_bridge', 'rail', 'tunnel_end'}: shapely STRtree-able lists, game frame"""
    import shapely
    from shapely.geometry import LineString, Point
    from common import ll2game
    import osm_ext
    els = osm_ext.elements('ways') + osm_ext.elements('sub')   # (the cache + the new area, osm_ext.py)
    out = collections.defaultdict(list); seen = set()
    for e in els:
        if e.get('id') in seen: continue
        seen.add(e.get('id')); tg = e.get('tags', {}); g = e.get('geometry') or []
        if len(g) < 2: continue
        x, z = ll2game([q['lon'] for q in g], [q['lat'] for q in g]); L = LineString(np.c_[x, z])
        br = tg.get('bridge') not in (None, 'no'); tu = tg.get('tunnel') not in (None, 'no') or tg.get('covered') not in (None, 'no')
        rail = 'railway' in tg and tg.get('railway') not in ('abandoned', 'razed', 'proposed', 'platform')
        if br: out['rail_bridge' if rail and 'highway' not in tg else 'road_bridge'].append(L)
        if rail and not br and not tu: out['rail'].append(L)
        if tu: out['tunnel_end'] += [Point(x[0], z[0]), Point(x[-1], z[-1])]
    return {k: (v, shapely.STRtree(v)) for k, v in out.items()}


def osm_near(kind, bbox):
    import shapely
    v, tr = osm_lines()[kind]; return [v[i] for i in tr.query(shapely.box(*bbox))]


@functools.lru_cache(1)
def groups():
    from shapely.geometry import Polygon
    import shapely
    gs = [g for g in json.load(open(city.ROOT / 'network' / 'view' / 'groups.json')) if g.get('in_scope')]
    polys = []
    for g in gs:
        rs = [Polygon(np.asarray(r, float).reshape(-1, 2)).buffer(0) for r in g['outline'] if len(r) >= 6]
        polys.append(shapely.union_all(rs) if rs else Polygon())
    return gs, polys, shapely.STRtree(polys)


@functools.lru_cache(maxsize=64)
def _ptile(i, j):
    p = city.ROOT / 'pts' / f't_{i}_{j}.npz'
    if not p.exists(): return None
    d = np.load(p)
    return dict(x=(i * city.PT + d['x'].astype(np.float32) / 100), z=(j * city.PT + d['z'].astype(np.float32) / 100), y=d['y'].astype(np.float32) / 100, cls=d['cls'])


def points(bbox):
    parts = [t for t in (_ptile(i, j) for i, j in city._tiles(bbox, city.PT)) if t is not None]
    if not parts: return None
    P = {k: np.concatenate([t[k] for t in parts]) for k in ('x', 'z', 'y', 'cls')}
    m = (P['x'] >= bbox[0]) & (P['x'] < bbox[2]) & (P['z'] >= bbox[1]) & (P['z'] < bbox[3])
    return {k: v[m] for k, v in P.items()}


def _union(geoms):
    import shapely
    gs = [g if g.is_valid else shapely.make_valid(g) for g in geoms if g is not None and not g.is_empty]
    if not gs: return None
    try: return shapely.union_all(np.array(gs, object))
    except shapely.errors.GEOSException: return shapely.union_all(np.array([g.buffer(0) for g in gs], object))


def _share(geom, X, Z, C):
    import shapely
    if geom is None or geom.is_empty: return 0.0, np.zeros(C.sum(), bool)
    shapely.prepare(geom); m = shapely.contains_xy(geom, X[C], Z[C]); return float(m.mean()), m


def _med(a):
    a = a[np.isfinite(a)]; return float(np.median(a)) if len(a) else None


def r2(v, k=2):
    return None if v is None or (isinstance(v, float) and not math.isfinite(v)) else round(float(v), k)


# ---------------- evidence ----------------
def evidence(only=None):
    import shapely
    from scipy import ndimage
    t0 = time.time(); Gd = load_grids(); G, N, T, sp, n = Gd['G'], Gd['N'], Gd['T'], Gd['sp'], Gd['n']
    ok = Gd['land'] & Gd['core'] & np.isfinite(N) & np.isfinite(G)
    D = np.where(ok, N - G, 0).astype(np.float32); M = np.abs(D) > THR
    lab, nl = ndimage.label(M, np.ones((3, 3))); sizes = np.bincount(lab.ravel(), minlength=nl + 1)
    objs = ndimage.find_objects(lab)
    jj, ii = np.nonzero(M); np.savez_compressed(OUTD / 'labels.npz', j=jj.astype(np.int16), i=ii.astype(np.int16), lab=lab[jj, ii].astype(np.int32), d=D[jj, ii])
    print(f'{nl} components, {M.sum()} cells; {(sizes[1:] >= MIN_CLUSTER).sum()} >= {MIN_CLUSTER}, {(sizes[1:] >= MIN_SMALL).sum()} >= {MIN_SMALL} {time.time() - t0:.0f}s', flush=True)
    land = city.scope(False); lb = land.boundary
    zones = None
    try:
        from shapely.geometry import shape
        zones = shape(json.loads((city.ROOT / 'pts' / 'zones.json').read_text())); shapely.prepare(zones)
    except Exception: pass
    gs, gpolys, gtree = groups()
    boro_shapes = [(p.get('boroname'), g) for g, p in city.shapes('borough')]
    for _, g in boro_shapes: shapely.prepare(g)
    recs = []; ids = [k for k in range(1, nl + 1) if sizes[k] >= MIN_SMALL]
    if only:  # (a test: the components whose bbox centre lies in only = (x0, z0, x1, z1))
        def cen(k):
            sj, si = objs[k - 1]; return Gd['x0'] + (si.start + si.stop) / 2 * sp, Gd['z0'] + (sj.start + sj.stop) / 2 * sp
        ids = [k for k in ids if only[0] <= cen(k)[0] <= only[2] and only[1] <= cen(k)[1] <= only[3]]
    MG = 12
    for q, k in enumerate(ids):
        sj, si = objs[k - 1]
        j0, j1 = max(sj.start - MG, 0), min(sj.stop + MG, G.shape[0]); i0, i1 = max(si.start - MG, 0), min(si.stop + MG, G.shape[1])
        L = lab[j0:j1, i0:i1]; C = L == k
        xs = Gd['x0'] + np.arange(i0, i1) * sp; zs = Gd['z0'] + np.arange(j0, j1) * sp; X, Z = np.meshgrid(xs, zs)
        okw = ok[j0:j1, i0:i1]; Mw = M[j0:j1, i0:i1]
        R = ndimage.binary_dilation(C, np.ones((3, 3)), iterations=4) & ~ndimage.binary_dilation(C, np.ones((3, 3)), iterations=1) & okw & ~Mw
        Nw, Gw, Tw, Dw = N[j0:j1, i0:i1], G[j0:j1, i0:i1], T[j0:j1, i0:i1], D[j0:j1, i0:i1]
        dc = Dw[C]; xc, zc = X[C], Z[C]
        bb = (float(xc.min()) - sp / 2, float(zc.min()) - sp / 2, float(xc.max()) + sp / 2, float(zc.max()) + sp / 2)
        qb = (bb[0] - 45, bb[1] - 45, bb[2] + 45, bb[3] + 45)
        ev = dict(id=int(k), cells=int(C.sum()), area_m2=round(float(C.sum()) * sp * sp), x=round(float(xc.mean()), 1), z=round(float(zc.mean()), 1),
                  bbox=[round(v, 1) for v in bb], d_mean=r2(dc.mean()), d_ext=r2(dc[np.argmax(np.abs(dc))]), pos=r2((dc > 0).mean()),
                  N_mean=r2(np.nanmean(Nw[C])), G_mean=r2(np.nanmean(Gw[C])), T_mean=r2(np.nanmean(Tw[C])) if np.isfinite(Tw[C]).any() else None,
                  NT_mean=r2(np.nanmean((Nw - Tw)[C])) if np.isfinite(Tw[C]).any() else None,
                  NT_ok=r2(np.mean(np.abs((Nw - Tw)[C]) <= 1.0)) if np.isfinite(Tw[C]).any() else None,
                  GT_mean=r2(np.nanmean((Gw - Tw)[C])) if np.isfinite(Tw[C]).any() else None, rim=int(R.sum()))
        for s, A in (('N', Nw), ('G', Gw), ('T', Tw)):
            a, b = _med(A[C]), _med(A[R]) if R.any() else None
            ev['u_' + s] = r2(a - b) if a is not None and b is not None else None
        ev['N_relief'] = r2(np.nanpercentile(Nw[C], 95) - np.nanpercentile(Nw[C], 5))
        # plug: NOAA's patch stands > 2.5 m above rim ground on opposite sides (a deck or fill across a trench that continues
        # both ways), vs low ground on one side only (an approach beside a cut). Resultant of the unit vectors from C's centroid
        # to the low rim cells: ~0 when they lie on opposite sides, ~1 when on one side.
        lowR = R & (Nw < np.nanmedian(Nw[C]) - 2.5); ev['low_rim'] = r2(lowR.sum() / max(R.sum(), 1))
        if lowR.sum() >= 4:
            vx, vz = X[lowR] - xc.mean(), Z[lowR] - zc.mean(); ln = np.hypot(vx, vz) + 1e-6
            ev['low_rim_resultant'] = r2(np.hypot((vx / ln).mean(), (vz / ln).mean()))
        else: ev['low_rim_resultant'] = None
        # mapped things
        ts = [g.buffer(1.0) for g, _ in city.shapes('transport_struct', qb) if g.geom_type in ('Polygon', 'MultiPolygon')]
        rs = [g.buffer(1.0) if g.geom_type in ('Polygon', 'MultiPolygon') else g.buffer(4.0) for g, _ in city.shapes('railroad_struct', qb)]
        rb = osm_near('road_bridge', qb) if 'road_bridge' in osm_lines() else []; rr = osm_near('rail_bridge', qb) if 'rail_bridge' in osm_lines() else []
        deck = _union(ts + rs + [l.buffer(6.0) for l in rb] + [l.buffer(4.0) for l in rr])
        ev['deck'], _ = _share(deck, X, Z, C)
        ev['deck_poly'], _ = _share(_union(ts + rs), X, Z, C)
        ev['near_deck'], _ = _share(deck.buffer(40) if deck is not None else None, X, Z, C)
        ev['deck_dist'] = r2(deck.distance(shapely.MultiPoint(np.c_[xc, zc]))) if deck is not None else None
        walls = [g for g, _ in city.shapes('retaining_wall', qb)]
        ev['wall'], _ = _share(_union([w.buffer(6.0) for w in walls]), X, Z, C)
        rails = osm_near('rail', qb) if 'rail' in osm_lines() else []
        ev['rail'], _ = _share(_union([l.buffer(8.0) for l in rails]), X, Z, C)
        te = osm_near('tunnel_end', qb) if 'tunnel_end' in osm_lines() else []
        ev['portal'] = bool(any(p.distance(shapely.box(*bb)) <= 40 for p in te))
        bl = buildings(qb); bu = _union([g for g, _ in bl])
        ev['bldg'], inb = _share(bu, X, Z, C)
        ev['road'], _ = _share(_union([g for g, _ in city.shapes('roadbed', qb)]), X, Z, C)
        ev['sidewalk'], _ = _share(_union([g for g, _ in city.shapes('sidewalk', qb)]), X, Z, C)
        wedge = lb.intersection(shapely.box(*qb))
        wm = (Gw[C] < 0.5) | (Nw[C] < 0.5)
        if not wedge.is_empty: wm |= shapely.contains_xy(wedge.buffer(20.0), xc, zc)
        ev['water'] = float(wm.mean())
        # the buildings it meets: per building the share of its footprint that is raised (> 2 m) and its share of C
        bdet = []
        if bl and inb.any():
            from shapely.geometry import MultiPoint
            for g, p in bl:
                shapely.prepare(g); mc = shapely.contains_xy(g, xc, zc)
                if mc.sum() < 2: continue
                inside = shapely.contains_xy(g, X, Z) & okw
                fs = float((Mw & inside & (L == k)).sum() / max(inside.sum(), 1))
                rim_b = ndimage.binary_dilation(inside, np.ones((3, 3)), iterations=3) & ~ndimage.binary_dilation(inside, np.ones((3, 3)), iterations=1) & okw
                upl = _med(Nw[inside]) - _med(Nw[rim_b]) if rim_b.any() and inside.any() else None
                bdet.append(dict(p, share_of_cluster=r2(mc.mean()), raised_share=r2(fs), area_m2=round(g.area), uplift_N=r2(upl)))
            bdet.sort(key=lambda b: -b['share_of_cluster'])
        ev['buildings'] = bdet[:6]
        for kk in ('deck', 'deck_poly', 'near_deck', 'wall', 'rail', 'bldg', 'road', 'sidewalk', 'water'): ev[kk] = r2(ev[kk])
        # census groups
        cpoly = shapely.MultiPoint(np.c_[xc, zc]).buffer(sp * 0.75)
        ev['groups'] = [gs[i]['id'] for i in gtree.query(cpoly, predicate='intersects')][:8]
        # borough
        ev['boro'] = next((nm for nm, g in boro_shapes if g.contains(shapely.Point(ev['x'], ev['z']))), None)
        if ev['boro'] is None:
            dd = [(g.distance(shapely.Point(ev['x'], ev['z'])), nm) for nm, g in boro_shapes]; ev['boro'] = min(dd)[1]
        # scan points (only inside the structure zones)
        ev['in_zone'] = r2(shapely.contains_xy(zones, xc, zc).mean()) if zones is not None else None
        P = points(bb) if (ev['in_zone'] or 0) > 0 else None
        if P is not None and len(P['x']):
            ci = np.floor((P['x'] - Gd['x0']) / sp + 0.5).astype(int) - i0; cj = np.floor((P['z'] - Gd['z0']) / sp + 0.5).astype(int) - j0
            inw = (ci >= 0) & (ci < C.shape[1]) & (cj >= 0) & (cj < C.shape[0]); ci, cj = ci[inw], cj[inw]; y, cl = P['y'][inw], P['cls'][inw]
            inC = C[cj, ci]
            for c, nm in ((2, 'g'), (17, 'deck'), (1, 'u')):
                m = inC & (cl == c)
                ev[f'pts_{nm}'] = int(m.sum())
                if m.sum() >= 5:
                    ev[f'pts_{nm}_y'] = r2(np.median(y[m])); ev[f'pts_{nm}_minus_N'] = r2(np.median(y[m] - Nw[cj[m], ci[m]])); ev[f'pts_{nm}_minus_G'] = r2(np.median(y[m] - Gw[cj[m], ci[m]]))
            # ground-class points near the game's height (a lower surface the scan saw under / beside)
            m = inC & (cl == 2)
            if m.sum() >= 5: ev['pts_g_at_G'] = r2(np.mean(np.abs(y[m] - Gw[cj[m], ci[m]]) <= 1.0)); ev['pts_g_at_N'] = r2(np.mean(np.abs(y[m] - Nw[cj[m], ci[m]]) <= 1.0))
        recs.append(ev)
        if (q + 1) % 500 == 0: print(f'  {q + 1}/{len(ids)} {time.time() - t0:.0f}s', flush=True)
    json.dump(dict(note=__doc__.split('\n\n')[1], thr_m=THR, min_cluster_cells=MIN_CLUSTER, min_small_cells=MIN_SMALL, sp_m=sp,
                   components=int(nl), cells=int(M.sum()), tiny=dict(n=int(((sizes[1:] > 0) & (sizes[1:] < MIN_SMALL)).sum()), cells=int(sizes[1:][sizes[1:] < MIN_SMALL].sum())),
                   land_core_km2=round(float(ok.sum()) * sp * sp / 1e6, 2), recs=recs), open(OUTD / ('evidence.json' if not only else 'evidence_test.json'), 'w'))
    print(f'evidence {len(recs)} {time.time() - t0:.0f}s')


# ---------------- classification ----------------
CLASSES = {  # key: (label, what the checked ground does)
    'hole': ('3DEP hole at a deck — NOAA right', 'noaa'),
    'noaa_deck': ('NOAA kept a deck/structure as ground — mask and fill', 'filled-under-structure'),
    'noaa_bldg': ('NOAA kept a building/podium as ground — mask and fill', 'filled-building'),
    'construction': ('real terrain change 2013→2017 (construction)', 'noaa'),
    'cut': ('cut/trench one source smooths over', 'noaa (game filter or NOAA sees it) / fallback-3dep (only 3DEP sees an open rail cut)'),
    'water': ('water/shore', 'noaa'),
    '3dep_kept': ('3DEP kept a deck/building as ground, or has a pit at one — NOAA right', 'noaa'),
    'noaa_pit': ('NOAA pit inside a building footprint — mask and fill', 'filled-building'),
    'unknown': ('unknown — needs a look', 'noaa, flagged for review'),
}
RULES = """Rules, in order (first match wins). d = N - G; sign + when >= 60% of cells have d > 0, - when <= 40%, else mixed.
u_X = median of source X over the cluster minus over its rim (2..4 cells out): a bump (> 0) or pit (< 0) in X's own surface.
 1 water/shore            >= 50% of cells at water (G or N < 0.5 m, or <= 20 m from the land scope's edge); or NOAA dead flat
                          (p95 - p5 <= 0.15 m) over >= 5,000 m2: a hydro-flattened inland water surface
 2 cut (game filter)      raw 3DEP agrees with NOAA (|N - T| <= 1 m on >= 60% of cells, or |mean(N - T)| <= 0.35 |mean d|):
                          the game's 3 x 3 median + gaussian smooths a wall, cut, kerb or pit both DEMs see -> NOAA
 3 NOAA kept a deck       sign +, at a deck (on a mapped deck >= 35%, or <= 40 m of one on >= 50%, or a tunnel portal <= 40 m) and
                          (a) a plug: NOAA's patch stands > 2.5 m above rim ground on opposite sides (low rim >= 10% of the rim,
                              resultant of the directions to it <= 0.3), with a surface railway, a portal or a mapped deck there,
                              and 3DEP sees the trench through it (u_T <= -1.5; an embankment edge has u_T > 0), or
                          (b) on a mapped deck >= 35%, u_N >= 1.5 and u_T < 1.0 (NOAA has the deck's bump, 3DEP does not)
 4 3DEP hole at a deck    sign +, at a deck (as 3), |u_N| < 1.5 (NOAA continuous with its surroundings), min(u_T, u_G) <= -1.5,
                          area <= 10,000 m2 (larger: unknown - at Hudson Yards the 'hole' is the open yard before the platform)
 5 3DEP kept a deck       sign -, on a mapped deck >= 35%, u_T >= 1.5 and u_T - u_N >= 2
 6 construction           buildings cover >= 30% and those built 2013 or later together cover >= 30% of the cluster (footprint
                          construction_year; > 2017 = built after the NOAA scan: NOAA shows the 2017 site)
 7 NOAA kept a building   sign +, u_N >= 1.5, u_T < 1.5, and buildings cover >= 80% of the cluster, or >= 60% with a roof match
                          (one footprint covering >= 20%: its NOAA uplift, or the cluster's u_N, within max(1.5 m, 30%) of its height_roof);
                          with a roof match u_T may exceed 1.5 when u_N - u_T >= 2.5
 3b NOAA kept a deck      sign +, u_N >= 1.5, u_T < 1.0, >= 50 deck-class (17) scan points in the cluster at NOAA's height (+-1.5 m)
 5 (also)                 3DEP kept a deck also when <= 40 m of a deck on >= 50% and u_N > -0.5; or sign -, u_T >= 1.5 and >= 200
                          deck-class scan points standing >= 3 m above NOAA (an elevated deck 3DEP kept as ground)
 8 3DEP kept a building   sign -, buildings cover >= 50%, u_T >= 1.5 and u_T - u_N >= 2; or 3DEP pit at a building:
                          sign +, buildings >= 50%, |u_N| < 1.5, u_T <= -1.5
 8b NOAA pit in building  sign -, buildings cover >= 60%, u_N <= -1.5, |u_T| < 1.5 -> mask the footprints, fill from the rim
 9 cut (one DEM)          by a retaining wall or a surface railway (>= 30%) or a portal, and one DEM has the pit (u <= -1.5) where
                          the other is flat (u > -0.5): NOAA sees it -> NOAA; only 3DEP sees it and an OSM surface railway runs
                          there (>= 30%) and no deck -> fallback-3dep; otherwise unknown
10 unknown                everything else
Overrides after inspection of the contact sheets: ground/overrides.json {id: [class, reason]} (applied last)."""


def roof_match(ev):
    """a footprint covering >= 20% of the cluster whose roof height (height_roof) the NOAA uplift matches: the footprint's own
    uplift or the cluster's (u_N), within max(1.5 m, 30%)"""
    for b in ev.get('buildings') or []:
        if (b['share_of_cluster'] or 0) < 0.2 or not b.get('hroof'): continue
        tol = max(1.5, 0.3 * b['hroof'])
        for u in (b.get('uplift_N'), ev.get('u_N')):
            if u is not None and abs(u - b['hroof']) <= tol: return dict(b, uplift_N=u)
    return None


def classify(ev):
    """-> (class key, subtype, reasons [str], right answer)"""
    g = lambda k, dflt=0.0: dflt if ev.get(k) is None else ev[k]
    pos = g('pos'); sgn = 1 if pos >= 0.6 else -1 if pos <= 0.4 else 0
    uN, uT, uG = ev.get('u_N'), ev.get('u_T'), ev.get('u_G')
    dm = g('d_mean'); why = [f"d {dm:+.1f} m mean, {ev['d_ext']:+.1f} extreme, {100 * pos:.0f}% positive"]
    def U(v): return 'n/a' if v is None else f'{v:+.1f}'
    why.append(f'u_N {U(uN)}, u_T {U(uT)}, u_G {U(uG)} m')
    # 1 water
    if g('water') >= 0.5: return 'water', '', why + [f"{100 * g('water'):.0f}% of cells at water / the shore"], 'noaa'
    if ev['area_m2'] >= 5000 and ev.get('N_relief') is not None and ev['N_relief'] <= 0.15:
        return 'water', 'flat water', why + [f"NOAA dead flat over {ev['area_m2']} m2 (relief {ev['N_relief']:.2f} m): a hydro-flattened water surface (reservoir, pond)"], 'noaa'
    # 2 game filter
    if ev.get('NT_mean') is not None and (g('NT_ok') >= 0.6 or abs(g('NT_mean')) <= 0.35 * abs(dm)):
        return 'cut', 'game filter', why + [f"raw 3DEP agrees with NOAA: |N-T| <= 1 m on {100 * g('NT_ok'):.0f}% of cells, mean N-T {g('NT_mean'):+.1f} m: the game's median + gaussian"], 'noaa'
    dk = g('deck') >= 0.35; at_deck = dk or g('near_deck') >= 0.5 or bool(ev.get('portal'))
    plug = g('low_rim') >= 0.1 and ev.get('low_rim_resultant') is not None and ev['low_rim_resultant'] <= 0.3
    dwhy = f"deck {100 * g('deck'):.0f}% (polygon {100 * g('deck_poly'):.0f}%), near a deck {100 * g('near_deck'):.0f}%, portal {bool(ev.get('portal'))}, rail {100 * g('rail'):.0f}%, wall {100 * g('wall'):.0f}%"
    pts = ''
    if ev.get('pts_g') or ev.get('pts_deck'):
        pts = f"scan: {ev.get('pts_g', 0)} ground pts ({U(ev.get('pts_g_minus_N'))} vs N, {U(ev.get('pts_g_minus_G'))} vs G), {ev.get('pts_deck', 0)} deck pts ({U(ev.get('pts_deck_minus_N'))} vs N)"
    if sgn > 0 and at_deck:
        if plug and (g('rail') >= 0.05 or ev.get('portal') or dk) and uT is not None and uT <= -1.5:
            return 'noaa_deck', 'plug', why + [dwhy, f"plug: low ground on opposite sides (low rim {100 * g('low_rim'):.0f}%, resultant {ev['low_rim_resultant']:.2f})"] + ([pts] if pts else []), 'mask + fill from the low rim'
        if dk and (uN or 0) >= 1.5 and (uT is None or uT < 1.0):
            return 'noaa_deck', 'on deck', why + [dwhy, 'NOAA has the deck bump, 3DEP not'] + ([pts] if pts else []), 'mask + fill from the low rim'
        if uN is not None and abs(uN) < 1.5 and min(v for v in (uT, uG, 0) if v is not None) <= -1.5 and ev['area_m2'] <= HOLE_MAX:
            return 'hole', '', why + [dwhy, 'NOAA continuous with its rim, 3DEP / game have a pit'] + ([pts] if pts else []), 'noaa'
    if sgn > 0 and (uN or 0) >= 1.5 and (ev.get('pts_deck') or 0) >= 50 and ev.get('pts_deck_minus_N') is not None and abs(ev['pts_deck_minus_N']) <= 1.5 and (uT is None or uT < 1.0):
        return 'noaa_deck', 'deck points', why + [dwhy, f"the scan's deck-class points sit at NOAA's height ({ev['pts_deck_minus_N']:+.1f} m): NOAA's ground is a deck"] + ([pts] if pts else []), 'mask + fill from the low rim'
    if sgn < 0 and (uT or 0) >= 1.5 and (ev.get('pts_deck') or 0) >= 200 and (ev.get('pts_deck_minus_N') or 0) >= 3.0:
        return '3dep_kept', 'deck points', why + [dwhy, f"the scan's deck-class points stand {ev['pts_deck_minus_N']:+.1f} m above NOAA: NOAA is the ground under an elevated deck, 3DEP kept the deck"] + ([pts] if pts else []), 'noaa'
    if sgn < 0 and (dk or (g('near_deck') >= 0.5 and (uN or 0) > -0.5)) and (uT or 0) >= 1.5 and (uT or 0) - (uN or 0) >= 2:
        return '3dep_kept', 'deck', why + [dwhy, '3DEP has the deck bump, NOAA the ground under'] + ([pts] if pts else []), 'noaa'
    bl = ev.get('buildings') or []; bw = f"buildings {100 * g('bldg'):.0f}%"
    if bl: bw += '; ' + ', '.join(f"#{b['objectid']} built {b['cyear'] or '?'} h {b['hroof']} m covers {100 * (b['share_of_cluster'] or 0):.0f}%, uplift {U(b['uplift_N'])}" for b in bl[:3])
    new = [b for b in bl if (b['share_of_cluster'] or 0) >= 0.05 and b['cyear'] >= 2013]
    if g('bldg') >= 0.3 and sum(b['share_of_cluster'] or 0 for b in new) >= 0.3:
        y = max(b['cyear'] for b in new)
        return 'construction', 'after scan' if y > 2017 else 'between scans', why + [bw, f'built {y}' + (' (after the 2017 scan: NOAA shows the site)' if y > 2017 else '')], 'noaa'
    rm = roof_match(ev)
    if sgn > 0 and (uN or 0) >= 1.5 and (uT is None or uT < 1.5 or (rm and (uN or 0) - uT >= 2.5)) and (g('bldg') >= 0.8 or (g('bldg') >= 0.6 and rm)):
        return 'noaa_bldg', 'roof match' if rm else 'footprint', why + [bw] + ([f"roof match: #{rm['objectid']} uplift {rm['uplift_N']:+.1f} vs height_roof {rm['hroof']} m"] if rm else ['no roof-height match: footprint overlap only']), 'mask + fill from the rim'
    if sgn < 0 and g('bldg') >= 0.5 and (uT or 0) >= 1.5 and (uT or 0) - (uN or 0) >= 2:
        return '3dep_kept', 'building', why + [bw, '3DEP has the bump, NOAA continuous'], 'noaa'
    if sgn > 0 and g('bldg') >= 0.5 and uN is not None and abs(uN) < 1.5 and (uT or 0) <= -1.5:
        return '3dep_kept', 'building pit', why + [bw, '3DEP has a pit at the footprint, NOAA continuous'], 'noaa'
    if sgn < 0 and g('bldg') >= 0.6 and (uN or 0) <= -1.5 and (uT is None or abs(uT) < 1.5):
        return 'noaa_pit', '', why + [bw, 'NOAA has a pit aligned with the footprint, 3DEP flat'], 'mask + fill from the rim'
    if (g('wall') >= 0.3 or g('rail') >= 0.3 or ev.get('portal')) and uN is not None and uT is not None:
        if uN <= -1.5 and uT > -0.5: return 'cut', 'NOAA sees it', why + [dwhy, 'NOAA has the cut, 3DEP smooths over it'], 'noaa'
        if uT <= -1.5 and uN > -0.5 and g('rail') >= 0.3 and g('deck') < 0.1 and not ev.get('portal'):
            return 'cut', '3DEP sees it', why + [dwhy, '3DEP has the cut, NOAA smooths over it; open surface railway mapped'], 'fallback-3dep'
    extra = [w for w in (dwhy if at_deck or g('wall') or g('rail') else '', bw if bl else '', pts) if w]
    return 'unknown', '', why + extra, 'noaa (review)'


def classify_all():
    E = json.load(open(OUTD / 'evidence.json')); recs = E['recs']
    out = []
    ov = json.load(open(OUTD / 'overrides.json')) if (OUTD / 'overrides.json').exists() else {}
    for ev in recs:
        k, sub, why, right = classify(ev)
        if str(ev['id']) in ov:
            k2, reason = ov[str(ev['id'])]; why = why + [f'inspection: {CLASSES[k][0]} -> {CLASSES[k2][0]}: {reason}']; k, sub = k2, 'inspection'
            right = {'unknown': 'noaa (review)'}.get(k, right)
        out.append(dict(ev, cls=k, sub=sub, label=CLASSES[k][0], why=why, right=right, tier='cluster' if ev['cells'] >= MIN_CLUSTER else 'small'))
    json.dump(dict({k: v for k, v in E.items() if k != 'recs'}, rules=RULES, classes={k: v[0] for k, v in CLASSES.items()}, recs=out), open(OUTD / 'clusters.json', 'w'))
    report(out, E)


def report(recs, E):
    ar = lambda rs: round(sum(r['area_m2'] for r in rs) / 1e4, 2)  # ha
    where = ('NOAA 2017 vs RAW 3DEP (no game fine ground there): land outside the hi square core (hi - 200 m), all five boroughs' if OUTSIDE else
             "NOAA 2017 vs today's game ground (3DEP, 3 x 3 median + gaussian): land in scope inside the hi square (>= 200 m from its edge)")
    rep = dict(note='>2 m clusters, ' + where + '; area in ha', thr_m=THR, compared_with='raw 3DEP' if OUTSIDE else 'game ground (smoothed 3DEP)',
               land_core_km2=E['land_core_km2'], components=E['components'], tiny=E['tiny'], tiers={})
    L = [f"{where}, |d| > {THR:g} m ({E['land_core_km2']} km2)", '']
    for tier in ('cluster', 'small'):
        rs = [r for r in recs if r['tier'] == tier]; T = {}
        L.append(f"{tier}s ({'>= 10 cells, >= 208 m2' if tier == 'cluster' else '3..9 cells'}): {len(rs)}, {ar(rs)} ha")
        L.append(f"  {'class':58} {'n':>6} {'ha':>7}   " + '  '.join(f'{b[:9]:>15}' for b in NYC))
        for k in CLASSES:
            q = [r for r in rs if r['cls'] == k]
            T[k] = dict(n=len(q), ha=ar(q), by_boro={b: dict(n=len([r for r in q if r['boro'] == b]), ha=ar([r for r in q if r['boro'] == b])) for b in NYC},
                        subtypes=dict(collections.Counter(r['sub'] for r in q)))
            L.append(f"  {CLASSES[k][0]:58} {len(q):>6} {ar(q):>7}   " + '  '.join(f"{T[k]['by_boro'][b]['n']:>6} {T[k]['by_boro'][b]['ha']:>7}" for b in NYC))
        rep['tiers'][tier] = T; L.append('')
    tiny = E['tiny']; L.append(f"1..2-cell specks: {tiny['n']} ({tiny['cells']} cells), not classified")
    json.dump(rep, open(OUTD / 'diff_report.json', 'w'), indent=1); (OUTD / 'diff_report.txt').write_text('\n'.join(L) + '\n' + RULES + '\n'); print('\n'.join(L))


def view():
    """ground/view/clusters.json for the census map page: per classified component its outline (the > 2 m cells unioned,
    simplified 1 m) and record"""
    import shapely
    t0 = time.time(); C = json.load(open(OUTD / 'clusters.json')); x0, z0, sp = None, None, None
    g = np.load(OUTD / 'grids.npz'); x0, z0, sp = float(g['x0']), float(g['z0']), float(g['sp'])
    L = np.load(OUTD / 'labels.npz'); J, I, LAB = L['j'].astype(np.int64), L['i'].astype(np.int64), L['lab']
    o = np.argsort(LAB, kind='stable'); Ls = LAB[o]; st = np.searchsorted(Ls, np.arange(Ls.max() + 2))
    from common import game2ll
    out = []
    for r in C['recs']:
        k = r['id']; sel = o[st[k]:st[k + 1]]; cx = x0 + I[sel] * sp; cz = z0 + J[sel] * sp; h = sp / 2 + 0.01
        u = shapely.union_all(shapely.box(cx - h, cz - h, cx + h, cz + h)).simplify(1.0)
        rings = [np.round(np.asarray(p.exterior.coords)[:-1], 1).ravel().tolist() for p in getattr(u, 'geoms', [u]) if p.geom_type == 'Polygon']
        lon, lat = game2ll(r['x'], r['z'])
        out.append(dict(id=k, c=r['cls'], sub=r['sub'], t=r['tier'][0], a=r['area_m2'], x=r['x'], z=r['z'], lat=round(float(lat), 6), lon=round(float(lon), 6),
                        b=r['boro'], d=r['d_mean'], dx=r['d_ext'], N=r['N_mean'], G=r['G_mean'], T=r['T_mean'], uN=r.get('u_N'), uT=r.get('u_T'), uG=r.get('u_G'),
                        why=r['why'], right=r['right'], groups=r['groups'],
                        mapped={k2: r.get(k2) for k2 in ('deck', 'deck_poly', 'near_deck', 'wall', 'rail', 'bldg', 'road', 'water', 'portal')},
                        pts={k2: r.get(k2) for k2 in ('pts_g', 'pts_g_minus_N', 'pts_g_minus_G', 'pts_deck', 'pts_deck_minus_N') if r.get(k2) is not None},
                        bl=[dict(id=b['objectid'], y=b['cyear'], h=b['hroof'], s=b['share_of_cluster'], u=b['uplift_N']) for b in (r.get('buildings') or [])[:3]],
                        o=rings))
    V = OUTD / 'view'; V.mkdir(exist_ok=True)
    json.dump(dict(classes={k: v[0] for k, v in CLASSES.items()}, thr=THR, recs=out), open(V / 'clusters.json', 'w'), separators=(',', ':'))
    print(V / 'clusters.json', len(out), f'{time.time() - t0:.0f}s')


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'evidence'
    if cmd == 'index': index_buildings()
    elif cmd == 'classify': classify_all()
    elif cmd == 'view': view()
    elif cmd == 'evidence': evidence(tuple(map(float, sys.argv[2].split(','))) if len(sys.argv) > 2 else None)
