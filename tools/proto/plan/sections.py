"""Stage 4, step 2 (per 2 km tile, 3 processes): cross-sections of every station against the city's polygons.

Per station: the roadbed-minus-median crossings along the left normal (the 4 nearest each side), whether the station is on
the roadbed, on a median, inside a city intersection piece (and which), the shoulder width at each own edge, the other
roads' lines that cross the section at under 30 degrees (up to 3), the nearest parallel CSCL segment and DOT bike route.
Writes OUT/sections.npz (aligned to stations_base rows) and OUT/sections_props.json (CSCL / bike properties by fid).
"""
import sys, time, os
from pathlib import Path
from multiprocessing import Pool
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pcommon import (OUT, TILE, H, OFF_TOL, PAR_COS, tile_of, tile_box, polys, lines, boundary_segments, polyline_segments,
                     section_hits, sorted_hits, pick, dump_json, savez)

NP = 4          # crossings kept each side
NPART = 3
BIKE_LANE = {'Conventional': 'conventional', 'Conventional Buffered': 'buffered', 'Curbside': 'conventional',
             'Curbside Buffered': 'buffered', 'Protected': 'protected'}
ST = None


def init():
    global ST
    d = np.load(OUT / 'stations_base.npz')
    ST = {k: d[k] for k in ('x', 'z', 'tx', 'tz', 'road', 'level')}


def crossings(px, pz, nx, nz, g):
    """sorted crossings of each section with g's boundary: (Ts, st, en, k0) where k0 = first crossing with t > 0"""
    segs = boundary_segments(g)
    I, J, T, U = section_hits(px, pz, nx, nz, segs)
    n = len(px)
    o, st, en = sorted_hits(n, I, T)
    Ts = T[o]; Is = I[o]
    key = Is * 1000.0 + (Ts + H)
    k0 = np.searchsorted(key, np.arange(n) * 1000.0 + H, 'right')
    return Ts, st, en, k0


def tile(ij):
    import shapely
    from shapely.ops import unary_union
    i, j = ij
    t0 = time.time()
    ti, tj = tile_of(ST['x'], ST['z'])
    rows = np.nonzero((ti == i) & (tj == j))[0]
    n = len(rows)
    if n == 0: return None
    px, pz = ST['x'][rows], ST['z'][rows]
    tx, tz = ST['tx'][rows].astype(float), ST['tz'][rows].astype(float)
    nx, nz = tz, -tx                                  # left normal (x east, z south)
    bb = tile_box(i, j, H + 60)
    RB = polys('roadbed', bb)
    MED = polys('median', bb)
    rb_u = unary_union([p for p, _, _ in RB]) if RB else shapely.Polygon()
    med_u = unary_union([p for p, _, _ in MED]) if MED else shapely.Polygon()
    cw = rb_u.difference(med_u) if not med_u.is_empty else rb_u
    inter = [(p, f) for p, pr, f in RB if pr.get('sub_code') == '350010']
    sh = [p for p, pr, _ in RB if pr.get('sub_code') == '350020']
    sh_u = unary_union(sh) if sh else shapely.Polygon()
    shapely.prepare(cw); shapely.prepare(med_u)
    out = {'rows': rows}
    # ---- roadbed minus median
    Ts, st, en, k0 = crossings(px, pz, nx, nz, cw)
    for q in range(NP):
        out[f'pos{q}'] = pick(Ts, k0 + q, st, en).astype(np.float32)
        out[f'neg{q}'] = pick(Ts, k0 - 1 - q, st, en).astype(np.float32)
    inside = shapely.contains_xy(cw, px, pz) if not cw.is_empty else np.zeros(n, bool)
    out['inside'] = inside
    out['on_median'] = shapely.contains_xy(med_u, px, pz) if not med_u.is_empty else np.zeros(n, bool)
    # own interval (signed offsets along the left normal)
    p0, p1, n0, n1 = out['pos0'].astype(float), out['pos1'].astype(float), out['neg0'].astype(float), out['neg1'].astype(float)
    eL = np.where(inside, p0, np.nan); eR = np.where(inside, n0, np.nan)
    dl = np.where(np.isfinite(p0), p0, np.inf); dr = np.where(np.isfinite(n0), -n0, np.inf)
    left = ~inside & (dl <= dr) & (dl <= OFF_TOL)
    right = ~inside & (dr < dl) & (dr <= OFF_TOL)
    eL = np.where(left, p1, eL); eR = np.where(left, p0, eR)
    eL = np.where(right, n0, eL); eR = np.where(right, n1, eR)
    out['eL0'] = eL.astype(np.float32); out['eR0'] = eR.astype(np.float32)
    # is the first gap beyond each own edge a median?
    gL = np.where(inside, (p0 + p1) / 2, np.where(left, (out['pos1'] + out['pos2']) / 2, np.where(right, (p0 + n0) / 2, np.nan)))
    gR = np.where(inside, (n0 + n1) / 2, np.where(left, (p0 + n0) / 2, np.where(right, (out['neg1'] + out['neg2']) / 2, np.nan)))
    for nm, g in (('medL', gL), ('medR', gR)):
        ok = np.isfinite(g); m = np.zeros(n, bool)
        if ok.any() and not med_u.is_empty: m[ok] = shapely.contains_xy(med_u, px[ok] + nx[ok] * g[ok], pz[ok] + nz[ok] * g[ok])
        out[nm] = m
    # no roadbed within OFF_TOL: how far is the nearest roadbed (pattern sorting)
    nf = ~np.isfinite(eL) | ~np.isfinite(eR)
    dist = np.full(n, np.nan, np.float32)
    if nf.any() and not cw.is_empty: dist[nf] = np.minimum(shapely.distance(cw, shapely.points(px[nf], pz[nf])), 999)
    out['rb_dist'] = dist
    # ---- shoulders adjacent to the own edges
    shL = np.zeros(n, np.float32); shR = np.zeros(n, np.float32)
    if not sh_u.is_empty:
        Ts2, st2, en2, _ = crossings(px, pz, nx, nz, sh_u)
        Is2 = np.repeat(np.arange(n), en2 - st2)
        key = Is2 * 1000.0 + (Ts2 + H)
        for e, sgn, arr in ((eL, -1, shL), (eR, 1, shR)):
            ok = np.isfinite(e)
            if not ok.any(): continue
            ins = np.zeros(n, bool)
            ins[ok] = shapely.contains_xy(sh_u, px[ok] + nx[ok] * (e[ok] + sgn * 0.2), pz[ok] + nz[ok] * (e[ok] + sgn * 0.2))
            if not ins.any(): continue
            ii = np.nonzero(ins)[0]
            if sgn < 0:   # left edge: the nearest shoulder crossing below eL - 0.05
                k = np.searchsorted(key, ii * 1000.0 + e[ii] - 0.05 + H, 'left') - 1
                tt = pick(Ts2, k, st2[ii], en2[ii]); w = e[ii] - tt
            else:
                k = np.searchsorted(key, ii * 1000.0 + e[ii] + 0.05 + H, 'right')
                tt = pick(Ts2, k, st2[ii], en2[ii]); w = tt - e[ii]
            arr[ii] = np.where(np.isfinite(w), np.clip(w, 0, 6), 0)
    out['shL'], out['shR'] = shL, shR
    # ---- city intersection pieces
    fid = np.full(n, -1, np.int64)
    if inter:
        tr = shapely.STRtree([p for p, _ in inter])
        q = tr.query(shapely.points(px, pz), predicate='within')
        fid[q[0]] = np.array([inter[k][1] for k in q[1]])
    out['inter'] = fid
    # ---- other roads' lines crossing the section near-parallel (ground / under only)
    allm = (ST['x'] > bb[0]) & (ST['x'] < bb[2]) & (ST['z'] > bb[1]) & (ST['z'] < bb[3])
    rr = np.nonzero(allm)[0]
    nxt = rr[:-1][(rr[1:] == rr[:-1] + 1)]
    nxt = nxt[(ST['road'][nxt] == ST['road'][nxt + 1]) & (ST['level'][nxt] <= 1) & (ST['level'][nxt + 1] <= 1)]
    segs = np.stack([ST['x'][nxt], ST['z'][nxt], ST['x'][nxt + 1], ST['z'][nxt + 1]], 1)
    I, J, T, U = section_hits(px, pz, nx, nz, segs, half=30.0)
    sr = nxt[J]
    m = ST['road'][sr] != ST['road'][rows[I]]
    sdx, sdz = segs[J, 2] - segs[J, 0], segs[J, 3] - segs[J, 1]
    cs = (sdx * tx[I] + sdz * tz[I]) / np.maximum(np.hypot(sdx, sdz), 1e-9)
    m &= np.abs(cs) >= PAR_COS
    I, T, U, sr, cs = I[m], T[m], U[m], sr[m], cs[m]
    o = np.lexsort((np.abs(T), I)); I, T, U, sr, cs = I[o], T[o], U[o], sr[o], cs[o]
    first = np.searchsorted(I, np.arange(n), 'left'); cnt = np.searchsorted(I, np.arange(n), 'right') - first
    for q in range(NPART):
        k = first + q; ok = q < cnt; kk = np.where(ok, k, 0)
        out[f'pt{q}'] = np.where(ok, T[kk] if len(T) else np.nan, np.nan).astype(np.float32)
        out[f'pr{q}'] = np.where(ok, ST['road'][sr[kk] + (U[kk] > 0.5)] if len(T) else -1, -1).astype(np.int32)
        out[f'ps{q}'] = np.where(ok, (sr[kk] + (U[kk] > 0.5)) if len(T) else -1, -1).astype(np.int64)
        out[f'pc{q}'] = np.where(ok, np.sign(cs[kk]) if len(T) else 0, 0).astype(np.int8)
    # ---- CSCL and bike routes: nearest parallel within 10 / 12 m
    props = {'cscl': {}, 'bike': {}}
    for name, lim, keep in (('cscl', 10.0, None), ('bike', 12.0, lambda p: p.get('status') == 'Current' and p.get('onoffst') == 'ON')):
        L = lines(name, bb, keep)
        best = np.full(n, -1, np.int64); bd = np.full(n, np.nan, np.float32); bs = np.zeros(n, np.int8)
        if L:
            segs, src = polyline_segments([a for a, _, _ in L])
            I, J, T, U = section_hits(px, pz, nx, nz, segs, half=lim)
            sdx, sdz = segs[J, 2] - segs[J, 0], segs[J, 3] - segs[J, 1]
            cs = (sdx * tx[I] + sdz * tz[I]) / np.maximum(np.hypot(sdx, sdz), 1e-9)
            m = np.abs(cs) >= 0.9
            score = np.abs(T)
            if name == 'cscl':   # prefer at-grade segments (level code 13) for ground stations
                lv = np.array([(p.get('from_level_code') == '13') + (p.get('to_level_code') == '13') for _, p, _ in L])[src[J]]
                g = ST['level'][rows[I]] == 0
                score = score + np.where(g & (lv == 0), 5.0, 0) + np.where(~g & (lv == 2), 5.0, 0)
            I, J, score, cs, T = I[m], J[m], score[m], cs[m], T[m]
            o = np.lexsort((score, I)); I, J, cs, T = I[o], J[o], cs[o], T[o]
            f = np.r_[True, I[1:] != I[:-1]] if len(I) else np.zeros(0, bool)
            best[I[f]] = np.array([L[src[k]][2] for k in J[f]], np.int64); bd[I[f]] = np.abs(T[f]); bs[I[f]] = np.sign(cs[f])
            for k in np.unique(src[J[f]]): props[name][int(L[k][2])] = L[k][1]
        out[f'{name}_fid'], out[f'{name}_d'], out[f'{name}_dir'] = best, bd, bs
    print(f'tile {i},{j}: {n} stations, {len(RB)} roadbed, {time.time() - t0:.1f}s', flush=True)
    return out, props


def main():
    t0 = time.time()
    d = np.load(OUT / 'stations_base.npz')
    ti, tj = tile_of(d['x'], d['z'])
    tiles = sorted(set(zip(ti.tolist(), tj.tolist())), key=lambda t: -int(((ti == t[0]) & (tj == t[1])).sum()))
    only = os.environ.get('PLAN_TILES')
    if only: tiles = [tuple(map(int, s.split(','))) for s in only.split(';')]
    N = len(d['x'])
    res = {}
    props = {'cscl': {}, 'bike': {}}
    with Pool(int(os.environ.get('PLAN_PROCS', 3)), initializer=init) as pool:
        for r in pool.imap_unordered(tile, tiles):
            if r is None: continue
            o, p = r
            for k in props: props[k].update({str(a): b for a, b in p[k].items()})
            rows = o.pop('rows')
            for k, v in o.items():
                if k not in res:
                    fill = -1 if v.dtype.kind in 'iu' else (False if v.dtype == bool else np.nan)
                    res[k] = np.full(N, fill, v.dtype)
                res[k][rows] = v
    savez(OUT / 'sections.npz', **res)
    dump_json(props, OUT / 'sections_props.json')
    print(f'sections: {len(tiles)} tiles, {N} stations, {time.time() - t0:.0f}s')


if __name__ == '__main__':
    main()
