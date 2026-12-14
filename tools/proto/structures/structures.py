#!/usr/bin/env python3
"""Stage 6 (structures) of the NYC road rebuild, for one measured set of chunks (area B): per structure a record and
geometry built from measurement. See README.md here and ../PIPELINE.md (stage 6; the per-structure record).

    python -I structures.py OUTDIR PREPDIR GCDIR       (box: env S8_SET, as tools/proto/stage8/tile_tin.py; default area B)

Inputs (read only): the city layers (city.py: transport_struct, railroad_struct, retaining_wall, roadbed, sidewalk,
median), the checked ground and the NOAA DEM (GCDIR/checked, GCDIR/dem: ground_checked.py's and city.dem's 1.25 m tiles),
the 2017 scan's points (city.points), stage 1 (observed/observed.npz + network/samples.npz), stage 4 (plan/stations.npz,
plan/roads.json, plan/junctions.json) and today's game runs per chunk (tools/proto/stage8/prep.mjs: decks, tubes, rails).

Per structure (a deck: what a road or junction rides over a void):
  footprint   the union of (a) the city's transportation-structure polygons (feat_code 2300 road, 2320 rail), (b) the
              checked ground's "kept deck" cells (src 2, filled under a structure, where NOAA stood >= KEPT m over the fill:
              NOAA kept the deck as ground; the junction over the rail cut at Melrose Ave is only this), (c) cells with
              class 17 (bridge deck) points that stand >= RISE m over the checked ground, joined to (a) or (b) or on their
              own; closed by 1 m, simplified 0.25 m. Smaller than AREA_MIN m2: no deck.
  top         one smooth surface per structure on a 1 m grid: least squares over the footprint (+1.5 m), data = per-cell
              medians of the top layer of class 17 points, stage 1's seen-deck readings (h), and NOAA where it kept the deck
              (b); a thin-plate smoothness term (LAM); ties (below) as near-hard rows; Huber reweighting (3 passes)
  ties        the footprint's outline sampled every 1 m: where the checked ground just outside (0.8 m) is within TIE_TOL of
              the deck just inside, the deck end meets the ground there (an abutment): a tie, the deck = that ground. The
              rest is an edge (the deck over a drop): edge face and parapet. Tie runs shorter than 2 m are edges.
  built       only if the top stands >= BUILT_MIN over the checked ground somewhere (p90 of the rise over the footprint):
              otherwise the checked ground itself carries it (no separate deck; recorded)
  rides/under stage 4 stations (level 2 = deck) and junction polygons over the footprint, today's game runs (decks, tubes,
              rails) over or under it; the clearance over each road or rail under it is a bound, reported, never applied
Walls (per set, not per structure): the retaining_wall layer (feat 4000 retaining wall, 2460) split in <= 6 m pieces, and
the DEM's steps (a > STEP m change within 4 m, within 30 m of a rail run or 15 m of a deck; the mid-height contour), each
piece a wall where the ground differs >= WALL_MIN across it (+-3 m): its low side, top and bottom. The low side's band
(BAND m) is a height class of its own in stage 8's ground (tile_tin.py), so the wall is a vertical face between the upper
and the lower ground, not a slope.

Outputs (OUTDIR): structures.json (records), structures.npz (deck grids, wall pieces, bands), view_<id>.png.
"""
import os, sys, json, math, time
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import Polygon, LineString, MultiPolygon, Point, box as sbox
from shapely.ops import unary_union
from scipy import ndimage, sparse
from scipy.sparse.linalg import spsolve

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'tools/proto/city')); sys.path.insert(0, str(REPO / 'tools/proto/stage8'))
import city  # noqa: E402
import tile_tin as T8  # noqa: E402  (its SET, grid_sources, smooth_in, Field: the same 1 m cells as stage 8)

KEPT, KEPT_SLOPE, RISE, AREA_MIN, BUILT_MIN = 1.5, 0.25, 0.5, 60.0, 1.0
TIE_TOL, LAM, HUBER, TIE_W = 0.75, 4.0, 0.15, 400.0
STEP, WALL_MIN, BAND, PIECE = 3.0, 1.0, 5.0, 6.0
SMOOTH_TOL, SMOOTH_CUT, CITY_SNAP, TIE_D = 2.0, 0.6, 2.0, (1.2, 2.0, 3.0)  # (outlines; the ground a tie is judged on, m out: past the DEM's blur of the cut's edge)
CITY = city.ROOT


def polys(g): return [p for p in getattr(g, 'geoms', [g]) if isinstance(p, Polygon) and not p.is_empty]


def mask_polys(M, x0, z0, res=1.0):
    """a boolean cell mask (rows z) -> its cells' union as shapely polygons (row runs as boxes)"""
    boxes = []
    for j in np.nonzero(M.any(1))[0]:
        r = M[j].astype(np.int8); d = np.diff(np.r_[0, r, 0]); a = np.nonzero(d == 1)[0]; b = np.nonzero(d == -1)[0]
        for i0, i1 in zip(a, b): boxes.append(sbox(x0 + i0 * res, z0 + j * res, x0 + i1 * res, z0 + (j + 1) * res))
    return unary_union(boxes).buffer(0) if boxes else Polygon()


def grid_of(G):
    return G['x0'], G['z0'], G['X'].shape[1], G['X'].shape[0]


# ---------------- clean outlines ----------------
def smooth_line(c, closed, tol=SMOOTH_TOL, cut=SMOOTH_CUT, iters=2, keep=None):
    """a raster-born line's stairs out: Douglas-Peucker at tol (a 1.25 m pixel's stair is <= 0.9 m off its diagonal: at 2 m
    the DEM's few-pixel notches along a cut's edge go too), then its corners cut (Chaikin, each cut at most cut m from the
    corner, so a real corner stays a corner with a short bevel and a long edge stays straight), iters times. keep: a
    geometry (the city's polygons' outlines) whose vertices on it are kept as they are (a curved city edge is not chorded)"""
    P = np.asarray(c, float)
    if closed and len(P) > 1 and np.allclose(P[0], P[-1]): P = P[:-1]
    if len(P) < (3 if closed else 2): return np.asarray(c, float)
    on = shapely.dwithin(shapely.points(P), keep, 0.05) if keep is not None and not keep.is_empty else np.zeros(len(P), bool)
    if not on.any():
        ln = (shapely.LinearRing(P) if closed else LineString(P)).simplify(tol, preserve_topology=False)
        Q = np.asarray(ln.coords, float); Q = Q[:-1] if closed else Q
        P = Q if len(Q) >= (3 if closed else 2) else P
    else:  # (runs between kept vertices simplified on their own, their ends fixed)
        if closed: k0 = int(np.argmax(on)); P = np.roll(P, -k0, 0); on = np.roll(on, -k0); P = np.vstack([P, P[:1]]); on = np.r_[on, True]
        else: on[0] = on[-1] = True
        ks = np.nonzero(on)[0]; out = [P[0]]
        for i, j in zip(ks[:-1], ks[1:]):
            seg = LineString(P[i:j + 1]).simplify(tol, preserve_topology=False) if j - i > 1 else LineString(P[i:j + 1])
            out += list(np.asarray(seg.coords, float)[1:])
        P = np.asarray(out); P = P[:-1] if closed else P
    for _ in range(iters):
        n = len(P); out = [] if closed else [P[0]]
        rng = range(n) if closed else range(1, n - 1)
        for i in rng:
            a, b, d = P[i - 1], P[i], P[(i + 1) % n]
            la, lb = np.hypot(*(b - a)), np.hypot(*(d - b))
            if la < 1e-9 or lb < 1e-9: out.append(b); continue
            ca, cb = min(0.25 * la, cut), min(0.25 * lb, cut)
            out += [b + (a - b) * ca / la, b + (d - b) * cb / lb]
        if not closed: out.append(P[-1])
        P = np.asarray(out)
    return np.vstack([P, P[:1]]) if closed else P


def smooth_poly(g, keep=None):
    out = []
    for p in polys(g):
        q = Polygon(smooth_line(p.exterior.coords, True, keep=keep), [smooth_line(r.coords, True, keep=keep) for r in p.interiors if Polygon(r).area > 4]).buffer(0)
        out += [r for r in polys(q) if r.area > 1]
    return unary_union(out) if out else Polygon()


def roughness(g, short=2.0, turn=30.0, zturn=20.0):
    """an outline's jaggedness: short_turns, its segments shorter than short m with a turn of more than turn degrees at
    either end (a cut real corner counts: a bevel of a corner sharper than about 120 degrees); zigzags, on the ring walked in
    1 m chords (a stair rounded into many tiny arcs counts as the stair it is), the joints turning more than zturn degrees
    with a joint within short m turning more than zturn the other way (a stair; a corner turns one way only)"""
    n = z = 0; L0 = 0.0; segs = 0
    for p in polys(g):
        for ring in [p.exterior] + list(p.interiors):
            P = np.asarray(ring.coords, float)[:-1]
            if len(P) >= 3:
                d = np.roll(P, -1, 0) - P; Ls = np.hypot(d[:, 0], d[:, 1]); a = np.arctan2(d[:, 1], d[:, 0]); tv = np.degrees(np.abs((a - np.roll(a, 1) + np.pi) % (2 * np.pi) - np.pi))
                n += int(((Ls < short) & ((tv > turn) | (np.roll(tv, -1) > turn))).sum()); segs += len(P)
            L = ring.length; m = int(L // 1.0)
            if m < 4: continue
            Q = np.asarray([ring.interpolate(k * L / m).coords[0] for k in range(m)]); d = np.roll(Q, -1, 0) - Q; a = np.arctan2(d[:, 1], d[:, 0])
            tv = np.degrees((a - np.roll(a, 1) + np.pi) % (2 * np.pi) - np.pi); sh = np.abs(tv) > zturn; k2 = int(round(short / (L / m)))
            for i in np.nonzero(sh)[0]: z += any(sh[(i + j) % m] and np.sign(tv[(i + j) % m]) != np.sign(tv[i]) for j in range(-k2, k2 + 1) if j)
            L0 += L
    return dict(short_turns=n, zigzags=z, segments=segs, length_m=round(L0, 1))


def cell_medians(px, pz, py, x0, z0, nx, nz):
    """per 1 m cell: the median of its top layer's points (points within 0.5 m of the cell's highest 25%), and the count"""
    i = np.floor(px - x0).astype(int); j = np.floor(pz - z0).astype(int); ok = (i >= 0) & (j >= 0) & (i < nx) & (j < nz)
    i, j, py = i[ok], j[ok], py[ok]; k = j * nx + i; o = np.lexsort((py, k)); k, py = k[o], py[o]
    out = np.full(nz * nx, np.nan); cnt = np.zeros(nz * nx, int)
    if not len(k): return out.reshape(nz, nx), cnt.reshape(nz, nx)
    st = np.r_[0, np.nonzero(np.diff(k))[0] + 1, len(k)]
    for a, b in zip(st[:-1], st[1:]):
        v = py[a:b]; top = v[int(len(v) * 0.75):].min() if len(v) >= 4 else v.max(); v = v[v >= top - 0.5]
        out[k[a]] = float(np.median(v)); cnt[k[a]] = b - a
    return out.reshape(nz, nx), cnt.reshape(nz, nx)


# ---------------- the deck surface ----------------
def fit_surface(U, data, ties, lam=LAM):
    """U: bool (nz, nx) unknown cells of a local grid; data: (fi, fj, v, w) float cell coords (centre = index); ties the same
    (near-hard). Thin-plate least squares, Huber on the data. -> heights (nz, nx), NaN outside U; residuals of the data"""
    nz, nx = U.shape; idx = -np.ones(U.shape, int); idx[U] = np.arange(U.sum()); n = int(U.sum())
    rows, cols, vals, rhs, wts = [], [], [], [], []; r = 0
    def bil(fi, fj):
        i = np.floor(fi).astype(int); j = np.floor(fj).astype(int); fu, fv = fi - i, fj - j
        return [(j, i, (1 - fu) * (1 - fv)), (j, i + 1, fu * (1 - fv)), (j + 1, i, (1 - fu) * fv), (j + 1, i + 1, fu * fv)]
    def add_pts(fi, fj, v, w):
        nonlocal r
        fi = np.clip(fi, 0, nx - 1.001); fj = np.clip(fj, 0, nz - 1.001); parts = bil(fi, fj)
        ok = np.ones(len(fi), bool)
        for j, i, c in parts: ok &= (idx[j, i] >= 0) | (c < 1e-9)
        k0 = r; m = int(ok.sum()); rr = np.arange(m) + r
        for j, i, c in parts:
            jj, ii, cc = j[ok], i[ok], c[ok]; q = idx[jj, ii]; g = q >= 0
            rows.append(rr[g]); cols.append(q[g]); vals.append(cc[g])
        rhs.append(v[ok]); wts.append(w[ok]); r += m
        return k0, m, ok
    d0, dn, dok = add_pts(*data) if len(data[0]) else (0, 0, np.zeros(0, bool))
    t0, tn, tok = add_pts(*ties) if len(ties[0]) else (r, 0, np.zeros(0, bool))
    # smoothness: second differences along x, z and the cross term, where all cells are unknown
    def stencil(offs, coef):
        nonlocal r
        ok = U.copy()
        J, I = np.nonzero(U)
        good = np.ones(len(J), bool)
        for (dj, di) in offs:
            jj, ii = J + dj, I + di; inb = (jj >= 0) & (ii >= 0) & (jj < nz) & (ii < nx); good &= inb
            good[inb] &= U[jj[inb], ii[inb]]
        J, I = J[good], I[good]; m = len(J); rr = np.arange(m) + r
        for (dj, di), c in zip(offs, coef):
            rows.append(rr); cols.append(idx[J + dj, I + di]); vals.append(np.full(m, c))
        rhs.append(np.zeros(m)); wts.append(np.full(m, lam)); r += m
    stencil([(0, -1), (0, 0), (0, 1)], [1, -2, 1]); stencil([(-1, 0), (0, 0), (1, 0)], [1, -2, 1])
    stencil([(0, 0), (0, 1), (1, 0), (1, 1)], [math.sqrt(2)] * 1 + [-math.sqrt(2)] * 2 + [math.sqrt(2)])
    A = sparse.csr_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(r, n))
    b = np.concatenate(rhs); w0 = np.concatenate(wts); w0[t0:t0 + tn] = TIE_W
    ridge = 1e-6; mean = float(np.nanmedian(data[2])) if len(data[2]) else 0.0
    w = w0.copy(); u = None
    for it in range(4):
        Wd = sparse.diags(w); M = (A.T @ Wd @ A + ridge * sparse.eye(n)).tocsc(); u = spsolve(M, A.T @ (w * b) + ridge * mean)
        res = A @ u - b
        if it == 3 or not dn: break
        e = np.abs(res[d0:d0 + dn]); hw = np.where(e <= HUBER, 1.0, HUBER / np.maximum(e, 1e-9)); w[d0:d0 + dn] = w0[d0:d0 + dn] * hw
    out = np.full(U.shape, np.nan); out[U] = u
    rd = np.full(len(data[0]), np.nan); rd[dok] = (A @ u - b)[d0:d0 + dn]
    return out, rd


# ---------------- the set ----------------
def build(OUT, PREP, GC):
    t0 = time.time(); SET = T8.SET; G = T8.grid_sources(GC); x0, z0, nx, nz = grid_of(G); X, Z = G['X'], G['Z']
    bb = (x0, z0, x0 + nx, z0 + nz); clipb = sbox(*bb)
    Hc, Hn, src = G['Hc'], G['Hn'], G['src']
    chunks = [(ix, iz) for ix in range(int(SET[0] // 500), int(SET[2] // 500)) for iz in range(int(SET[1] // 500), int(SET[3] // 500))]
    P = {}
    for ix, iz in chunks:
        f = Path(PREP) / f'prep_{ix}_{iz}.json'
        if f.exists(): P[(ix, iz)] = json.load(open(f))
    runs = {}
    for p in P.values():
        for d in p['decks']: runs[json.dumps(d['pts'][:2] + d['pts'][-1:])] = dict(d, what=d['off'])
        for d in p['rails']: runs[json.dumps(d['pts'][:2] + d['pts'][-1:])] = dict(d, what='rail', kind='rail', off='')
    runs = list(runs.values())
    # (a) the city's structure polygons
    cityp = []
    for g, pr in city.shapes('transport_struct', bb):
        if pr['feat_code'] in ('2300', '2320'):
            for q in polys(g.buffer(0)): cityp.append((q, dict(layer='transport_struct', fid=pr['source_id'], feat=pr['feat_code'])))
    # (b) kept deck cells; (c) class 17 cells
    gz_, gx_ = np.gradient(np.where(np.isfinite(Hn), Hn, 0.0)); slope = np.hypot(gx_, gz_)
    kept = (src == 2) & np.isfinite(Hn) & np.isfinite(Hc) & (Hn - Hc >= KEPT) & (slope < KEPT_SLOPE)  # (the DEM's blur down the deck's edge into the void: not deck)
    kept = ndimage.binary_opening(kept, iterations=1)
    pts = city.points(bb, classes=(17,))
    m17 = pts['cls'] == 17; px, pz, py = pts['x'][m17].astype(float), pts['z'][m17].astype(float), pts['y'][m17].astype(float)
    C17, N17 = cell_medians(px, pz, py, x0, z0, nx, nz)
    c17 = (N17 >= 2) & np.isfinite(Hc) & (C17 - Hc >= RISE)
    c17 = ndimage.binary_closing(c17, iterations=1) & np.isfinite(Hc)
    # stage 1's seen-deck readings
    S = np.load(CITY / 'network/samples.npz'); O = np.load(CITY / 'observed/observed.npz')
    ms = (S['x'] > bb[0]) & (S['x'] < bb[2]) & (S['z'] > bb[1]) & (S['z'] < bb[3])
    obs = dict(x=S['x'][ms].astype(float), z=S['z'][ms].astype(float), v=O['verdict'][ms], h=O['h'][ms].astype(float), road=S['road'][ms])
    obs_deck = obs['v'] == 2
    # candidate pieces -> structures
    Kp = [(q, dict(layer='checked-kept')) for q in polys(mask_polys(kept, x0, z0))]
    Cp = [(q, dict(layer='class17')) for q in polys(mask_polys(c17, x0, z0))]
    allp = [q for q, _ in cityp + Kp + Cp if q.area >= 5]
    U = unary_union([q.buffer(1.0) for q in allp]).buffer(-1.0) if allp else Polygon()
    setb = sbox(*SET); groups = [g for g in polys(U) if g.area >= AREA_MIN and g.intersection(setb).area >= 0.5 * g.area]  # (a structure mostly outside the set: not this set's)
    recs, grids = [], {}
    st = dict(city_polys=len(cityp), kept_pieces=len(Kp), class17_pieces=len(Cp), class17_points=int(m17.sum()))
    Hb = np.where((src == 2) & np.isfinite(Hn), Hn, Hc)  # (stage 8's open ground: NOAA where the checked ground filled a structure)
    Fc = T8.Field(Hc.astype(float), x0, z0)
    Hall = np.where(np.isfinite(Hb), Hb, Hc)
    for gi, g in enumerate(sorted(groups, key=lambda q: (q.centroid.x, q.centroid.y))):
        fp = g.buffer(1.5, join_style=1).buffer(-1.5, join_style=1).buffer(-0.75, join_style=1).buffer(0.75, join_style=1)  # (closed, opened: the 1.25 m pixels' stairs smoothed)
        fp = max(polys(fp), key=lambda q: q.area) if polys(fp) else g
        # (a clean outline: where the city drew the structure its polygon is the outline; the raster pieces (kept NOAA cells,
        # class 17 cells: 1 m / 1.25 m stairs) only add what reaches more than CITY_SNAP m past it, at least 3 m wide; the
        # whole then smoothed (smooth_poly: a city edge stays straight, a stair becomes its line))
        cy = unary_union([q for q, _ in cityp if q.intersects(g) and q.intersection(g).area > 1])
        if not cy.is_empty:
            r_ = fp.difference(cy.buffer(CITY_SNAP, join_style=2)).buffer(-1.5, join_style=2).buffer(1.5, join_style=2)
            r_ = r_.buffer(CITY_SNAP + 0.5, join_style=2).intersection(fp) if not r_.is_empty else Polygon()
            fp = unary_union([cy, r_]).buffer(1.0, join_style=2).buffer(-1.0, join_style=2)
            fp = max(polys(fp), key=lambda q: q.area)
        rough0 = roughness(fp)
        fp = smooth_poly(fp, cy.boundary if not cy.is_empty else None); fp = max(polys(fp), key=lambda q: q.area)
        fp = shapely.set_precision(fp.buffer(0), 0.01)
        srcs = sorted({json.dumps(pr) for q, pr in cityp + Kp + Cp if q.intersects(fp) and q.intersection(fp).area > 1})
        cf = sorted({str(json.loads(s_)['fid']).split('.')[0] for s_ in srcs if 'fid' in json.loads(s_)})
        sid = 's6_' + ('+'.join(c[-4:] for c in cf) if cf else f'{int(round(fp.centroid.x, -1))}_{int(round(fp.centroid.y, -1))}')  # (the city polygons' ids, else where it is)
        # local grid (global cells), unknowns = footprint + 1.5 m
        bx0, bz0, bx1, bz1 = fp.bounds; i0 = max(0, int(bx0 - x0) - 4); j0 = max(0, int(bz0 - z0) - 4); i1 = min(nx, int(bx1 - x0) + 5); j1 = min(nz, int(bz1 - z0) + 5)
        Xl, Zl = X[j0:j1, i0:i1], Z[j0:j1, i0:i1]
        Ufp = shapely.contains_xy(fp, Xl, Zl); Uk = shapely.contains_xy(fp.buffer(1.6), Xl, Zl)
        # data: class 17 cells (top layer), kept cells (NOAA), seen-deck samples
        d17 = Ufp & np.isfinite(C17[j0:j1, i0:i1]) & (N17[j0:j1, i0:i1] >= 2)
        dk = Ufp & kept[j0:j1, i0:i1] & ~d17
        jj, ii = np.nonzero(d17); jk, ik = np.nonzero(dk)
        inobs = shapely.contains_xy(fp, obs['x'], obs['z']) & obs_deck & np.isfinite(obs['h'])
        fi = np.r_[ii, ik, obs['x'][inobs] - x0 - 0.5 - i0].astype(float); fj = np.r_[jj, jk, obs['z'][inobs] - z0 - 0.5 - j0].astype(float)
        dv = np.r_[C17[j0:j1, i0:i1][jj, ii], Hn[j0:j1, i0:i1][jk, ik], obs['h'][inobs]]
        dw = np.r_[np.ones(len(jj)), np.full(len(jk), 0.7), np.full(int(inobs.sum()), 0.5)]
        dsrc = np.r_[np.zeros(len(jj), int), np.ones(len(jk), int), np.full(int(inobs.sum()), 2)]
        rec = dict(id=sid, footprint_area=round(fp.area, 1), sources=[json.loads(s) for s in srcs], data=dict(class17_cells=int(len(jj)), kept_cells=int(len(jk)), seen_deck_samples=int(inobs.sum())),
                   outline=dict(raw=rough0, smoothed=roughness(fp)))
        if len(dv) < 20:
            rec.update(built=False, why='fewer than 20 deck readings (no class 17 points, no kept deck)'); recs.append(rec); continue
        # pass 1: no ties
        top1, _ = fit_surface(Uk, (fi, fj, dv, dw), (np.zeros(0), np.zeros(0), np.zeros(0), np.zeros(0)))
        Ft1 = T8.Field(np.where(Uk, top1, np.nan), x0 + i0, z0 + j0)
        # the outline: ties and edges
        samp = []
        for ring in [fp.exterior] + list(fp.interiors):
            L = ring.length; n = max(4, int(L / 1.0))
            for k in range(n):
                p = ring.interpolate(k * L / n); q = ring.interpolate(((k + 0.5) * L / n) % L); a = ring.interpolate(((k - 0.5) * L / n) % L)
                tx, tz = q.x - a.x, q.y - a.y; l = math.hypot(tx, tz) or 1; nxv, nzv = tz / l, -tx / l
                if fp.contains(Point(p.x + nxv * 0.3, p.y + nzv * 0.3)): nxv, nzv = -nxv, -nzv
                samp.append((p.x, p.y, nxv, nzv, ring is fp.exterior))
        samp = np.asarray(samp, float)
        # (the ground TIE_D m out, not 0.8 m: the DEM's 1.25 m pixels blur the cut's edge a metre into the street beside a deck,
        # and a street that runs on across the deck's side read as a drop there: parapets across the road)
        FH = T8.Field(Hall, x0, z0); G3 = np.stack([FH.at(samp[:, 0] + samp[:, 2] * d_, samp[:, 1] + samp[:, 3] * d_) for d_ in TIE_D], 1)
        din = Ft1.at(samp[:, 0] - samp[:, 2] * 0.8, samp[:, 1] - samp[:, 3] * 0.8)
        gap = np.median(np.abs(G3 - din[:, None]), 1); gout = np.median(G3, 1)
        tie = gap <= TIE_TOL
        # runs shorter than 3 samples: a tie run is an edge; an edge run between ties, not far off, a tie (no parapet stubs)
        n = len(tie); t2 = tie.copy()
        def runs_of(v):
            k0 = int(np.argmin(v)) if not v[0] or v.all() else int(np.argmax(~v)); order = (np.arange(n) + k0) % n; tv = v[order]; d = np.diff(np.r_[0, tv.astype(int), 0])
            return order, list(zip(np.nonzero(d == 1)[0], np.nonzero(d == -1)[0]))
        if tie.any() and not tie.all():
            order, rr = runs_of(tie)
            for s0, s1 in rr:
                if s1 - s0 < 3: t2[order[s0:s1]] = False
        if t2.any() and not t2.all():
            order, rr = runs_of(~t2)
            for s0, s1 in rr:
                if s1 - s0 < 3 and gap[order[s0:s1]].max() <= 2 * TIE_TOL: t2[order[s0:s1]] = True
        tie = t2
        gtie = gout
        ties = (samp[tie, 0] - x0 - 0.5 - i0, samp[tie, 1] - z0 - 0.5 - j0, gtie[tie], np.ones(int(tie.sum())))
        top, rd = fit_surface(Uk, (fi, fj, dv, dw), ties)
        rise = top[Ufp] - Hc[j0:j1, i0:i1][Ufp]
        rec['top'] = dict(min=round(float(np.nanmin(top[Ufp])), 2), max=round(float(np.nanmax(top[Ufp])), 2),
                          resid_abs_p50=round(float(np.nanmedian(np.abs(rd))), 3), resid_abs_p95=round(float(np.nanpercentile(np.abs(rd), 95)), 3),
                          resid_by_source={nm: [round(float(np.nanmedian(np.abs(rd[dsrc == k]))), 3), round(float(np.nanpercentile(np.abs(rd[dsrc == k]), 95)), 3)] for k, nm in enumerate(('class17', 'kept-noaa', 'seen-deck')) if (dsrc == k).any()},
                          rise_over_checked_p10_p50_p90=[round(float(np.nanpercentile(rise, q)), 2) for q in (10, 50, 90)])
        built = float(np.nanpercentile(rise, 90)) >= BUILT_MIN
        rec['ties'] = dict(samples=int(tie.sum()), of=int(len(tie)), length_m=round(float(tie.sum() * 1.0), 1), gap_before_tie_p50_max=[round(float(np.median(np.abs(gout - din)[tie])), 3) if tie.any() else None, round(float(np.max(np.abs(gout - din)[tie])), 3) if tie.any() else None])
        rec['edges'] = dict(length_m=round(float((~tie).sum() * 1.0), 1), drop_p50=round(float(np.median((din - gout)[~tie])), 2) if (~tie).any() else None)
        # what rides it and what is under it
        rides, under = [], []
        St = _stations(bb)
        sin = shapely.contains_xy(fp, St['x'], St['z'])
        meets = []; Ftop = T8.Field(np.where(Uk, top, np.nan), x0 + i0, z0 + j0)
        for r in np.unique(St['road'][sin]):
            mm = sin & (St['road'] == r); lv = np.bincount(St['level'][mm], minlength=4)
            # (the road's own measured height there, stage 1: its nearest sample of the same network road within 5 m)
            net = St['net'].get(int(r), -1); om = (obs['road'] == net) & np.isfinite(obs['h']); dh = []
            for x, z in zip(St['x'][mm], St['z'][mm]):
                if not om.any(): break
                d = np.hypot(obs['x'][om] - x, obs['z'][om] - z); k = int(np.argmin(d))
                if d[k] < 5: dh.append(float(obs['h'][om][k] - Ftop.at([x], [z])[0]))
            e = dict(road=int(r), name=St['names'].get(int(r), ''), stations=int(mm.sum()), level_counts=lv.tolist(), own_h_minus_deck_p50=round(float(np.median(dh)), 2) if dh else None)
            on = sum(abs(v) < 0.75 for v in dh) + lv[2]; below = sum(v < -2.0 for v in dh)
            (rides if on >= max(1, len(dh) // 3) else under if below >= max(1, len(dh) // 2) else meets).append(e)
        rec['meets'] = meets
        J = _junctions(bb); rec['junctions'] = [j['id'] for j in J if j['poly'].intersects(fp) and j['poly'].intersection(fp).area > 5]
        g_runs = []
        for rr in runs:
            ln = LineString(rr['pts'])
            if not ln.intersects(fp): continue
            inside = ln.intersection(fp).length; hs = np.asarray(rr['h'], float)
            tt = Ft1  # (the deck surface at the run's points inside)
            pin = [(x, z, h) for (x, z), h in zip(rr['pts'], hs) if fp.contains(Point(x, z))]
            dz = [h - float(T8.Field(np.where(Uk, top, np.nan), x0 + i0, z0 + j0).at([x], [z])[0]) for x, z, h in pin]
            g_runs.append(dict(what=rr['what'], kind=rr['kind'], len_inside=round(inside, 1), today_h_minus_deck=[round(float(np.median(dz)), 2), round(float(np.max(np.abs(dz))), 2)] if dz else None))
        rec['rides'] = rides; rec['under'] = under; rec['game_runs'] = g_runs
        # clearance (a bound, reported): the deck over the checked ground under it, where rails or roads pass under
        cl = {}
        for rr in runs:
            if rr['what'] != 'rail': continue
            ln = LineString(rr['pts']).intersection(fp)
            for seg in getattr(ln, 'geoms', [ln]):
                if seg.is_empty or seg.length < 1: continue
                ps = [seg.interpolate(t) for t in np.linspace(0, seg.length, max(2, int(seg.length)))]
                xs = np.array([p.x for p in ps]); zs = np.array([p.y for p in ps])
                c = T8.Field(np.where(Uk, top, np.nan), x0 + i0, z0 + j0).at(xs, zs) - Fc.at(xs, zs)
                cl.setdefault('rail', []).append(float(np.min(c)))
        for e in under:
            mm = sin & (St['road'] == e['road']); c = T8.Field(np.where(Uk, top, np.nan), x0 + i0, z0 + j0).at(St['x'][mm], St['z'][mm]) - Fc.at(St['x'][mm], St['z'][mm])
            if len(c): cl.setdefault('road ' + e['name'], []).append(float(np.min(c)))
        rec['clearance_bound_min_m'] = {k: round(min(v), 2) for k, v in cl.items()}
        rec['chunks'] = sorted({f'{int(x // 500)},{int(z // 500)}' for x, z in np.asarray(fp.exterior.coords)} | {f'{int(fp.centroid.x // 500)},{int(fp.centroid.y // 500)}'})
        rec['built'] = bool(built)
        if not built: rec['why'] = f'the top stands < {BUILT_MIN} m over the checked ground (p90 rise {rec["top"]["rise_over_checked_p10_p50_p90"][2]} m): the checked ground carries it'
        recs.append(rec)
        grids[sid] = dict(i0=i0, j0=j0, top=np.where(Uk, top, np.nan).astype(np.float32), fp=fp, tie=samp[tie, :4], edge=samp[~tie, :4], tieh=gtie[tie],  # (x, z, outward normal; the tie's height)
                          dfi=fi, dfj=fj, dv=dv, dsrc=dsrc)
    # ---------------- walls ----------------
    bfp = [grids[r['id']]['fp'] for r in recs if r.get('built')]
    UN = shapely.contains_xy(unary_union(bfp), X, Z) if bfp else np.zeros(X.shape, bool)
    Hg = np.where((src == 2) & ~UN & np.isfinite(Hn), Hn, Hc)  # (the ground stage 8 uses: under a built deck the checked ground, elsewhere NOAA where it was filled)
    # under a built deck, the cells the scan did not see (no ground point within ~1.5 m: the deck hid them; NOAA interpolated
    # across, up to the abutments) are filled as ground_checked.py fills a deck's mask: from the low rim (the void's floor
    # beyond the deck), zero flux elsewhere, never above the checked ground. The cut stays a cut under the deck.
    import ground_checked as GCk
    p2 = city.points(bb, classes=(2,)); _, N2 = cell_medians(p2['x'].astype(float), p2['z'].astype(float), p2['y'].astype(float), x0, z0, nx, nz)
    seen = ndimage.binary_dilation(N2 > 0, iterations=1); unseen = UN & ~seen
    Hf0 = np.where(np.isfinite(Hg), Hg, np.nanmedian(Hg)); fixd = GCk.laplace_fill(Hf0, unseen, GCk.low_rim(Hf0, unseen, res=1.0))
    fixed = unseen & (fixd < Hg - 0.05); Hg = np.where(fixed, fixd, Hg)
    # beside a built deck, NOAA's blur of the deck's edge down into the void (a filled cell where NOAA stood over the fill on a
    # steep slope: not ground, not deck) is the checked ground's fill, not NOAA (stage 8 would take NOAA there)
    blur = ndimage.binary_dilation((src == 2) & ~UN & np.isfinite(Hn) & np.isfinite(Hc) & (Hn - Hc >= KEPT) & (slope >= KEPT_SLOPE), iterations=1) & (src == 2) & ~UN & np.isfinite(Hc)
    blur &= shapely.contains_xy(unary_union(bfp).buffer(8.0), X, Z) if bfp else False
    Hg = np.where(blur, Hc, Hg); fixed = fixed | blur
    st['deck_edge_blur_cells'] = int(blur.sum())
    st['under_deck'] = dict(cells=int(UN.sum()), unseen=int(unseen.sum()), lowered=int(fixed.sum()), lowered_p50_max=[round(float(np.median((Hf0 - fixd)[fixed])), 2), round(float((Hf0 - fixd)[fixed].max()), 2)] if fixed.any() else None)
    for r in recs:
        if not r.get('built'): continue
        m = shapely.contains_xy(grids[r['id']]['fp'], X, Z)
        r['under_ground'] = dict(cells=int(m.sum()), unseen=int((m & unseen).sum()), lowered=int((m & fixed).sum()), lowered_max=round(float((Hf0 - fixd)[m & fixed].max()), 2) if (m & fixed).any() else 0.0,
                                 rule='unseen cells under the deck: filled from the low rim (ground_checked.py deck rule), never above the checked ground')
    # beside a deck's tie (its end on the street), the street to TIE_D's last m out is the tie's height where the DEM's blur of
    # the cut's edge (or the deck-edge fix above) dipped it: the street runs on onto the deck with no groove
    from scipy.spatial import cKDTree
    dips = 0
    for r in recs:
        if not r.get('built'): continue
        gd = grids[r['id']]; fp_ = gd['fp']
        if not len(gd['tie']): continue
        band = shapely.contains_xy(fp_.buffer(TIE_D[-1], join_style=2).difference(fp_), X, Z)
        allp = np.vstack([gd['tie'][:, :2], gd['edge'][:, :2]]) if len(gd['edge']) else gd['tie'][:, :2]
        istie = np.r_[np.ones(len(gd['tie']), bool), np.zeros(len(gd['edge']), bool)]
        jb, ib = np.nonzero(band); dq, kq = cKDTree(allp).query(np.stack([X[jb, ib], Z[jb, ib]], 1))
        th = np.r_[gd['tieh'], np.full(len(gd['edge']), np.nan)][kq]; ok = istie[kq] & (dq < 1.5) & (Hg[jb, ib] < th - 0.05)
        Hg[jb[ok], ib[ok]] = th[ok]; fixed[jb[ok], ib[ok]] = True; dips += int(ok.sum())
    st['tie_dip_cells'] = dips
    walls, W = _walls(G, Hg, bb, runs, bfp, [grids[r['id']] for r in recs if r.get('built')])
    st['walls'] = W
    st['sec'] = round(time.time() - t0, 1)
    # outputs
    Path(OUT).mkdir(parents=True, exist_ok=True)
    built_ids = [r['id'] for r in recs if r.get('built')]
    npz = dict(x0=x0, z0=z0, set=np.asarray(SET), ids=np.asarray(built_ids))
    for sid, gd in grids.items():
        npz[f'{sid}.i0j0'] = np.asarray([gd['i0'], gd['j0']]); npz[f'{sid}.top'] = gd['top']; npz[f'{sid}.fp'] = np.frombuffer(shapely.to_wkb(gd['fp']), np.uint8)
        npz[f'{sid}.tie'] = gd['tie']; npz[f'{sid}.edge'] = gd['edge']; npz[f'{sid}.tieh'] = gd['tieh'].astype(np.float32)
        npz[f'{sid}.data'] = np.stack([gd['dfi'] + gd['i0'] + x0 + 0.5, gd['dfj'] + gd['j0'] + z0 + 0.5, gd['dv'], gd['dsrc']], 1).astype(np.float32)
    npz['ground_fix'] = np.where(fixed, Hg, np.nan).astype(np.float32)
    npz['walls'] = np.asarray([[w['x0'], w['z0'], w['x1'], w['z1'], w['side'], w['top'], w['bottom'], w['src']] for w in walls], np.float32).reshape(-1, 8)
    npz['walls_fid'] = np.asarray([w.get('fid', '') for w in walls])
    np.savez_compressed(f'{OUT}/structures.npz', **npz)
    json.dump(dict(set=list(SET), chunks=[f'{a},{b}' for a, b in chunks], stats=st, structures=recs, params=dict(KEPT=KEPT, RISE=RISE, AREA_MIN=AREA_MIN, BUILT_MIN=BUILT_MIN, TIE_TOL=TIE_TOL, LAM=LAM, STEP=STEP, WALL_MIN=WALL_MIN, BAND=BAND)),
              open(f'{OUT}/structures.json', 'w'), indent=1)
    return recs, grids, walls, G


_ST = {}
def _stations(bb):
    if 'x' not in _ST:
        d = np.load(CITY / 'plan/stations.npz'); m = (d['x'] > bb[0]) & (d['x'] < bb[2]) & (d['z'] > bb[1]) & (d['z'] < bb[3])
        R = json.load(open(CITY / 'plan/roads.json'))
        _ST.update(x=d['x'][m], z=d['z'][m], road=d['road'][m], level=d['level'][m].astype(int).clip(0, 3))
        _ST['names'] = {int(r): R[int(r)]['name'] for r in np.unique(_ST['road'])}; _ST['net'] = {int(r): int(R[int(r)].get('net_id', -1)) for r in np.unique(_ST['road'])}
    return _ST


_JN = []
def _junctions(bb):
    if not _JN:
        J = json.load(open(CITY / 'plan/junctions.json'))
        for k, j in enumerate(J):
            if not any(bb[0] - 100 < n['x'] < bb[2] + 100 and bb[1] - 100 < n['z'] < bb[3] + 100 for n in j.get('nodes', [])): continue
            pg = j.get('polygon') or []
            q = unary_union([Polygon(rs[0], rs[1:]) for rs in pg if len(rs) and len(rs[0]) >= 3]).buffer(0) if pg else Polygon()
            if q.is_empty or not q.intersects(sbox(*bb)): continue
            _JN.append(dict(id=j.get('id', k), poly=q))
    return _JN


def _walls(G, H, bb, runs, decks, dgrids=()):
    """wall pieces: [{x0, z0, x1, z1, side (+1: the low side is the left of x0->x1 (+n = (-dz, dx))), top, bottom, src (0 the
    city's retaining_wall, 1 the DEM's step, 2 a deck's tie side over a cut), fid}]"""
    x0, z0, nx, nz = grid_of(G); F = T8.Field(H, x0, z0); out = []; W = dict(city_pieces=0, city_walls=0, city_no_step=0, dem_pieces=0)
    def judge(a, b, srcc, fid=''):
        dx, dz = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dz)
        if l < 0.5: return None
        nxv, nzv = -dz / l, dx / l; ts = np.linspace(0.15, 0.85, 4)
        xs, zs = a[0] + dx * ts, a[1] + dz * ts
        hl = np.median(F.at(xs + nxv * 3.0, zs + nzv * 3.0)); hr = np.median(F.at(xs - nxv * 3.0, zs - nzv * 3.0))
        step = hl - hr
        if abs(step) < WALL_MIN: return dict(x0=a[0], z0=a[1], x1=b[0], z1=b[1], side=0, top=max(hl, hr), bottom=min(hl, hr), src=srcc, fid=fid)
        return dict(x0=a[0], z0=a[1], x1=b[0], z1=b[1], side=1 if step < 0 else -1, top=max(hl, hr), bottom=min(hl, hr), src=srcc, fid=fid)
    city_lines = []
    for g, pr in city.shapes('retaining_wall', bb):
        for ln in getattr(g, 'geoms', [g]):
            if ln.geom_type != 'LineString': continue
            city_lines.append(ln); L = ln.length; n = max(1, int(math.ceil(L / PIECE)))
            for k in range(n):
                a = ln.interpolate(k * L / n); b = ln.interpolate((k + 1) * L / n); w = judge((a.x, a.y), (b.x, b.y), 0, pr['source_id'])
                if w is None: continue
                W['city_pieces'] += 1; W['city_walls'] += w['side'] != 0; W['city_no_step'] += w['side'] == 0; out.append(w)
    # the DEM's steps near rails and decks
    zone = unary_union([LineString(r['pts']).buffer(30) for r in runs if r['what'] == 'rail' and len(r['pts']) >= 2] + [d.buffer(15) for d in decks])
    Z = shapely.contains_xy(zone, G['X'], G['Z']) if not zone.is_empty else np.zeros(G['X'].shape, bool)
    Hf = np.where(np.isfinite(H), H, np.nanmedian(H))
    U2 = ndimage.maximum_filter(Hf, size=5); L2 = ndimage.minimum_filter(Hf, size=5)
    stepz = Z & (U2 - L2 > STEP)
    U4 = ndimage.maximum_filter(Hf, size=9); L4 = ndimage.minimum_filter(Hf, size=9); R = Hf - (U4 + L4) / 2
    R = np.where(ndimage.binary_dilation(stepz, iterations=1), R, np.nan)
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    cs = plt.contour(G['X'][0], G['Z'][:, 0], R, levels=[0.0]); plt.close('all')
    near_city = unary_union([l.buffer(3.0) for l in city_lines]) if city_lines else Polygon()
    # (a deck's tie sides: the wall under them is the outline itself (below), not the DEM's contour of it)
    tie_lines = []
    for gd in dgrids:
        if not len(gd['tie']): continue
        near = unary_union(shapely.points(gd['tie'][:, :2]).tolist()).buffer(0.8); bd = gd['fp'].boundary.intersection(near)
        tie_lines += [l for l in getattr(bd, 'geoms', [bd]) if l.geom_type == 'LineString' and l.length >= 2.0]
    near_tie = unary_union([l.buffer(3.0, cap_style=2) for l in tie_lines]) if tie_lines else Polygon()
    TL = unary_union(tie_lines) if tie_lines else LineString()
    def dup_of_tie(a, b):  # (a DEM contour piece along a tie side, within 3 m of it and within 30 degrees of its direction: the same wall)
        if TL.is_empty: return False
        m = Point((a.x + b.x) / 2, (a.y + b.y) / 2)
        if TL.distance(m) > 3.0: return False
        s_ = TL.project(m); p0 = TL.interpolate(max(0, s_ - 1.0)); p1 = TL.interpolate(min(TL.length, s_ + 1.0))
        u = np.array([b.x - a.x, b.y - a.y]); v = np.array([p1.x - p0.x, p1.y - p0.y]); c = abs(u @ v) / (np.hypot(*u) * np.hypot(*v) + 1e-9)
        return c > math.cos(math.radians(30))
    W['dem_dup_of_tie'] = 0
    W['tie_walls'] = 0
    for ln in tie_lines:
        L = ln.length; n = max(1, int(math.ceil(L / PIECE)))
        for k in range(n):
            a = ln.interpolate(k * L / n); b = ln.interpolate((k + 1) * L / n); w = judge((a.x, a.y), (b.x, b.y), 2)
            if w is None or w['side'] == 0: continue
            W['tie_walls'] += 1; out.append(w)
    segs = cs.allsegs[0] if hasattr(cs, 'allsegs') else []
    for s in segs:
        if len(s) < 3: continue
        ln = LineString(smooth_line(s, bool(np.allclose(s[0], s[-1]))))  # (the contour's 1.25 m stairs out, as a deck's outline)
        if ln.length < 4: continue
        rest = ln.difference(near_city) if not near_city.is_empty else ln
        for part in getattr(rest, 'geoms', [rest]):
            if part.is_empty or part.geom_type != 'LineString' or part.length < 4: continue
            L = part.length; n = max(1, int(math.ceil(L / PIECE)))
            for k in range(n):
                a = part.interpolate(k * L / n); b = part.interpolate((k + 1) * L / n)
                if dup_of_tie(a, b): W['dem_dup_of_tie'] += 1; continue
                w = judge((a.x, a.y), (b.x, b.y), 1)
                if w is None or w['side'] == 0: continue
                W['dem_pieces'] += 1; out.append(w)
    return out, W


def view(OUT, recs, grids, walls, G):
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    x0, z0, nx, nz = grid_of(G)
    for r in recs:
        if r['id'] not in grids: continue
        gd = grids[r['id']]; fp = gd['fp']; b = fp.buffer(25).bounds
        i0, j0, i1, j1 = int(b[0] - x0), int(b[1] - z0), int(b[2] - x0), int(b[3] - z0)
        fig, ax = plt.subplots(1, 2, figsize=(18, 9 * (b[3] - b[1]) / max(1, b[2] - b[0]) + 1))
        Hc = G['Hc'][j0:j1, i0:i1]; ext = (x0 + i0, x0 + i1, z0 + j0, z0 + j1)
        vmin, vmax = np.nanpercentile(Hc, 2), max(np.nanpercentile(Hc, 98), r.get('top', {}).get('max', 0))
        ax[0].imshow(Hc, origin='lower', extent=ext, cmap='terrain', vmin=vmin, vmax=vmax); ax[0].set_title(f"{r['id']} checked ground, walls (red: city, magenta: DEM step)")
        tp = gd['top']; gi0, gj0 = gd['i0'], gd['j0']; e2 = (x0 + gi0, x0 + gi0 + tp.shape[1], z0 + gj0, z0 + gj0 + tp.shape[0])
        im = ax[1].imshow(np.where(shapely.contains_xy(fp, G['X'][gj0:gj0 + tp.shape[0], gi0:gi0 + tp.shape[1]], G['Z'][gj0:gj0 + tp.shape[0], gi0:gi0 + tp.shape[1]]), tp, np.nan), origin='lower', extent=e2, cmap='turbo')
        plt.colorbar(im, ax=ax[1], shrink=0.6); ax[1].set_title(f"deck top (built {r.get('built')}); ties green, edges red")
        for a in ax:
            for q in polys(fp): xx, yy = q.exterior.xy; a.plot(xx, yy, 'k-', lw=0.8)
            if len(gd['tie']): a.plot(gd['tie'][:, 0], gd['tie'][:, 1], 'g.', ms=3)
            if len(gd['edge']): a.plot(gd['edge'][:, 0], gd['edge'][:, 1], 'r.', ms=2)
            for w in walls:
                if w['side'] == 0: continue
                a.plot([w['x0'], w['x1']], [w['z0'], w['z1']], '-', color='red' if w['src'] == 0 else 'magenta', lw=2)
                mx, mz = (w['x0'] + w['x1']) / 2, (w['z0'] + w['z1']) / 2; dx, dz = w['x1'] - w['x0'], w['z1'] - w['z0']; l = math.hypot(dx, dz) or 1
                a.plot([mx, mx + w['side'] * -dz / l * 2], [mz, mz + w['side'] * dx / l * 2], '-', color='blue', lw=1)
            a.set_xlim(b[0], b[2]); a.set_ylim(b[1], b[3]); a.set_aspect('equal')
        plt.savefig(f"{OUT}/view_{r['id']}.png", dpi=80, bbox_inches='tight'); plt.close('all')


if __name__ == '__main__':
    OUT, PREP, GC = sys.argv[1:4]
    for f in Path(OUT).glob('view_*.png'): f.unlink()
    recs, grids, walls, G = build(OUT, PREP, GC)
    view(OUT, recs, grids, walls, G)
    for r in recs: print(json.dumps({k: r[k] for k in r if k not in ('sources',)})[:900])
