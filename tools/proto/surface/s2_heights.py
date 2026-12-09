#!/usr/bin/env python3
"""Stage 2 of the measured-surface prototype: the paved surface's heights from the LiDAR, over the planimetric polygons.

    ~/Development/skywright/.cache/lidar-venv/bin/python tools/proto/surface/s2_heights.py [A B]

1 m cells over the roadbed, sidewalk and median polygons. A cell's height: the median of its ground (ASPRS 2) and bridge
deck (17) points (vehicles, people, poles, trees are other classes: they don't count). Cells with no point of their own
take the median of their 3x3 neighbours' (the survey's ~1 point/m2 leaves half the 1 m cells empty: sampling gaps, not
holes). Cells still empty are HOLES (under decks, under parked trucks, building overhangs). Writes out/s2_<area>.npz
(for stage 3), out/s2_<area>.png (height map, holes magenta), out/s2_<area>_xs.png (cross-sections), out/s2_<area>.json.
Noise: the spread of the points within 1 m cells on flat roadbed (robust: 1.4826 MAD), and the cells' residual from a
5x5 m plane.
"""
import json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent)); import common as C
from s1_align import load_polys

RES = 1.0
SECTIONS = {  # name: (x0, z0, x1, z1) in game m: lines to cut
    'A': [('A1 ramp leaves the bridge', -3133, -4003), ('A2 ramp beside the expressway', -3110, -4025), ('A3 merge end', -3080, -4053)],
    'B': [('B1 across the open Harlem cut', -5728, -2330), ('B2 along E 156th St over the cut', None, None)],
}

def masks(a, g):
    """per cell: 0 none, 1 roadbed, 2 sidewalk, 3 median (median over roadbed: the planimetric cuts the roadbed at most medians)"""
    from PIL import Image
    M = np.zeros((g.nz, g.nx), np.uint8)
    for v, layer in ((1, 'roadbed'), (2, 'sidewalk'), (3, 'median')):
        im = C.raster_polys(g, [rs for rs, _ in load_polys(a, layer)], 1)
        M[np.asarray(im) > 0] = v
    return M

def surface(a):
    g = C.Grid(a, RES); pts = C.lidar(a); M = masks(a, g)
    sel = np.isin(pts['cls'], (2, 17)); x, z, y, c = pts['x'][sel], pts['z'][sel], pts['y'][sel].astype(float), pts['cls'][sel]
    i, j = g.ij(x, z); i = i.astype(int); j = j.astype(int); ok = (i >= 0) & (i < g.nx) & (j >= 0) & (j < g.nz)
    i, j, y, c = i[ok], j[ok], y[ok], c[ok]; k = j * g.nx + i
    o = np.lexsort((y, k)); k, y, c = k[o], y[o], c[o]
    uk, st, cnt = np.unique(k, return_index=True, return_counts=True)
    H = np.full(g.nx * g.nz, np.nan); H[uk] = y[st + cnt // 2]; H = H.reshape(g.nz, g.nx)
    N = np.zeros(g.nx * g.nz, int); N[uk] = cnt; N = N.reshape(g.nz, g.nx)
    D17 = np.zeros(g.nx * g.nz, bool); np.logical_or.at(D17, k, c == 17); D17 = D17.reshape(g.nz, g.nx)
    # within-cell spread (cells with >= 3 points)
    sp = np.full(g.nx * g.nz, np.nan)
    for kk, s0, n in zip(uk[cnt >= 3], st[cnt >= 3], cnt[cnt >= 3]):
        v = y[s0:s0 + n]; sp[kk] = 1.4826 * np.median(np.abs(v - np.median(v)))
    sp = sp.reshape(g.nz, g.nx)
    # pass 2: cells with no ground/deck point but unclassified ones (the survey leaves some decks wholly unclassified: the CVE
    # bridge is): the lowest cluster of the cell's class-1 points (min .. min + 0.25 m, its median), kept only where it is
    # not standing above its 5x5 neighbourhood's median by > 0.4 m (a car, a truck's roof, a canopy) nor where the
    # neighbourhood has ground/deck cells it's > 0.4 m away from
    s1 = (pts['cls'] == 1); x1, z1, y1 = pts['x'][s1], pts['z'][s1], pts['y'][s1].astype(float)
    i1, j1 = g.ij(x1, z1); i1 = i1.astype(int); j1 = j1.astype(int); ok1 = (i1 >= 0) & (i1 < g.nx) & (j1 >= 0) & (j1 < g.nz)
    k1 = (j1 * g.nx + i1)[ok1]; y1 = y1[ok1]; o = np.lexsort((y1, k1)); k1, y1 = k1[o], y1[o]
    u1, st1, c1 = np.unique(k1, return_index=True, return_counts=True)
    L1 = np.full(g.nx * g.nz, np.nan)
    for kk, s0, n in zip(u1, st1, c1):
        v = y1[s0:s0 + n]; L1[kk] = np.median(v[v <= v[0] + 0.25])
    L1 = L1.reshape(g.nz, g.nx); L1[~np.isnan(H) | (M == 0)] = np.nan
    def med5(A):
        P = np.pad(A, 2, constant_values=np.nan); st = np.stack([P[2 + p:P.shape[0] - 2 + p, 2 + q:P.shape[1] - 2 + q] for p in range(-2, 3) for q in range(-2, 3)])
        with np.errstate(all='ignore'): return np.nanmedian(st, 0)
    both = np.where(np.isnan(H), L1, H); mb = med5(both); mg = med5(H)
    from scipy import ndimage
    # (and either near the ground/deck cells round it (<= 0.5 m over the highest within 5 m) or SMOOTH: a 5x5 m plane fits
    # it to 0.12 m rms. An unclassified deck is a smooth plane; a canopy over a road with no ground point close by is not)
    gmax = ndimage.maximum_filter(np.nan_to_num(H, nan=-1e9), size=11)
    P = np.pad(both, 2, constant_values=np.nan); offs = [(p, q) for p in range(-2, 3) for q in range(-2, 3)]
    st = np.stack([P[2 + p:P.shape[0] - 2 + p, 2 + q:P.shape[1] - 2 + q] for p, q in offs]); X = np.c_[np.ones(25), np.array(offs, float)]
    rough = np.full(H.shape, np.inf); ok = (~np.isnan(st)).sum(0) >= 12
    for jj, ii in zip(*np.nonzero(ok & ~np.isnan(L1))):
        v = st[:, jj, ii]; f = ~np.isnan(v); c, *_ = np.linalg.lstsq(X[f], v[f], rcond=None); rough[jj, ii] = np.sqrt(np.mean((X[f] @ c - v[f]) ** 2))
    keep = ~np.isnan(L1) & (L1 - mb <= 0.4) & (np.isnan(mg) | (np.abs(L1 - mg) <= 0.4)) & ((gmax < -1e8) | (L1 <= gmax + 0.5) | (rough <= 0.12))
    U = keep.copy()  # cells from unclassified points
    H = np.where(keep, L1, H)
    # sampling gaps: the 3x3 neighbours' median
    P = np.pad(H, 1, constant_values=np.nan); st9 = np.stack([P[1 + p:P.shape[0] - 1 + p, 1 + q:P.shape[1] - 1 + q] for p in (-1, 0, 1) for q in (-1, 0, 1)])
    with np.errstate(all='ignore'): nb = np.nanmedian(st9, 0)
    Hs = np.where(np.isnan(H), nb, H); gap = np.isnan(H) & ~np.isnan(Hs)
    hole = np.isnan(Hs) & (M > 0)
    return g, M, H, Hs, N, sp, D17, gap, hole, pts, U

def plane_resid(Hs, M):
    """each roadbed cell's residual from a 5x5 least-squares plane of its neighbours (flat road: the cell-to-cell noise)"""
    out = np.full(Hs.shape, np.nan); A = []
    for p in range(-2, 3):
        for q in range(-2, 3): A.append((p, q))
    A = np.array(A, float); X = np.c_[np.ones(25), A]
    pinv = np.linalg.pinv(X)
    P = np.pad(Hs, 2, constant_values=np.nan)
    st = np.stack([P[2 + p:P.shape[0] - 2 + p, 2 + q:P.shape[1] - 2 + q] for p, q in A.astype(int)])  # 25 x nz x nx
    full = ~np.isnan(st).any(0) & (M == 1)
    S = st[:, full]; coef = pinv @ S; fit = X @ coef; r = S - fit
    out[full] = r[12]
    slope = np.hypot(coef[1], coef[2]); res_rms = np.sqrt((r ** 2).mean(0))
    return out, full, slope, res_rms

def section_line(a, name, cx, cz, ways):
    if a == 'A':  # across the expressway's direction there
        d = np.array([53.0, -48.0]); d /= np.hypot(*d); n = np.array([-d[1], d[0]])
        return np.array([cx, cz]) - n * 45, np.array([cx, cz]) + n * 45
    if cx is not None:  # across the rail line
        d = np.array([-23.0, 70.0]); d /= np.hypot(*d); n = np.array([-d[1], d[0]])
        return np.array([cx, cz]) - n * 45, np.array([cx, cz]) + n * 45
    return np.array([-5880.0, -2352.0]), np.array([-5640.0, -2389.0])  # along E 156th St (way 5698201's line, on across the cut)

def run(a):
    C.OUT.mkdir(parents=True, exist_ok=True)
    g, M, H, Hs, N, sp, D17, gap, hole, pts, U = surface(a); ways = C.osm_ways(a)
    res, full, slope, rrms = plane_resid(Hs, M)
    flat = np.zeros(M.shape, bool); flat[full] = (slope < 0.03) & (rrms < 0.1)
    road = M == 1; paved = M > 0
    cs = road & flat & (N >= 3) & ~np.isnan(sp)
    stats = {'area': a, 'cells_paved': int(paved.sum()), 'cells_roadbed': int(road.sum()),
             'roadbed_cells_with_points': float(np.mean(~np.isnan(H[road]))), 'roadbed_gap_filled': float(np.mean(gap[road])),
             'roadbed_holes': float(np.mean(hole[road])), 'paved_holes': float(np.mean(hole[paved])),
             'roadbed_deck_class_cells': float(np.mean(D17[road])), 'roadbed_cells_from_unclassified': float(np.mean(U[road])),
             'noise_within_cell_mad_m': float(np.median(sp[cs])), 'noise_within_cell_p90_m': float(np.percentile(sp[cs], 90)), 'noise_cells': int(cs.sum()),
             'noise_cell_vs_5m_plane_rms_m': float(np.sqrt(np.nanmean(res[road & flat] ** 2))), 'noise_cell_vs_plane_p90_abs_m': float(np.nanpercentile(np.abs(res[road & flat]), 90))}
    # stacked: paved cells whose top is a deck (deck class, or a smooth unclassified surface) standing > 3 m over ground
    # cells within 15 m: a road may run under it (the planimetric merges crossing levels); its surface there is unseen
    from scipy import ndimage as _nd
    Hg = np.where(D17 | U, np.nan, H); gmin = -_nd.maximum_filter(np.nan_to_num(-Hg, nan=-1e9), size=31)
    stacked = paved & (D17 | U) & (Hs - gmin > 3) & (gmin < 1e8)
    stats['paved_cells_on_decks_over_lower_ground'] = float(np.mean(stacked[paved])); stats['stacked_cells'] = int(stacked.sum())
    # holes: connected components
    from scipy import ndimage
    lab, nl = ndimage.label(hole); comps = []
    for q, sl in enumerate(ndimage.find_objects(lab), 1):
        m = lab[sl] == q; n = int(m.sum())
        if n < 20: continue
        jj, ii = np.nonzero(m); x, z = g.xz(ii + sl[1].start, jj + sl[0].start); comps.append({'cells': n, 'x': round(float(x.mean())), 'z': round(float(z.mean()))})
    comps.sort(key=lambda d: -d['cells']); stats['hole_components_ge20'] = len(comps); stats['largest_holes'] = comps[:8]
    stats['hole_cells_in_components_ge20'] = int(sum(d['cells'] for d in comps))
    # known values
    X, Z, Y, K = pts['x'], pts['z'], pts['y'], pts['cls']
    def near_line(p0, p1, w, cls):
        p0, p1 = np.array(p0, float), np.array(p1, float); d = p1 - p0; L = np.hypot(*d); d /= L
        u = (X - p0[0]) * d[0] + (Z - p0[1]) * d[1]; v = -(X - p0[0]) * d[1] + (Z - p0[1]) * d[0]
        return (u >= 0) & (u <= L) & (np.abs(v) <= w) & np.isin(K, cls)
    if a == 'B':
        m = near_line((-5704, -2408), (-5737, -2304), 4, (2,)); v = Y[m]
        stats['known_harlem_cut_floor'] = {'expect': [6.2, 6.9], 'median': float(np.median(v)), 'p10_p90': [float(np.percentile(v, 10)), float(np.percentile(v, 90))], 'n': int(m.sum()), 'where': 'ground pts within 4 m of the rail way 340895927, the open cut from the portal (-5704,-2408) north 109 m'}
        m = near_line((-5666, -2524), (-5704, -2408), 4, (2,)); v = Y[m]
        stats['covered_stretch_top'] = {'median': float(np.median(v)), 'n': int(m.sum()), 'where': 'ground class over the tunnel-tagged rail way 152995373 (incl. the brief\'s cut pin -5684,-2467): the cover, not the floor'}
        m = near_line((-5717, -2357), (-5721, -2380), 3, (1, 2, 17)); v = Y[m]; v = v[v < np.percentile(v, 50) + 0.5]  # (all unclassified here: the median low cluster, cars/lamps off)
        stats['known_cve_bridge_deck'] = {'expect': [13.2, 13.6], 'median': float(np.median(v)), 'p10_p90': [float(np.percentile(v, 10)), float(np.percentile(v, 90))], 'n': int(m.sum()), 'deck_class_frac': float(np.mean(K[m] == 17)), 'where': 'all points within 3 m of CVE bridge ways 5698358/868222182 below their median + 0.5 m (no ground/deck class there)'}
        m = near_line((-5750, -2368), (-5720, -2373), 3, (1, 2, 17)); v = Y[m]; v = v[v < np.percentile(v, 50) + 0.5]
        stats['known_e156_near_cut'] = {'expect': [13.3, 13.8], 'median': float(np.median(v)), 'p10_p90': [float(np.percentile(v, 10)), float(np.percentile(v, 90))], 'n': int(m.sum()), 'deck_class_frac': float(np.mean(K[m] == 17)), 'where': 'all points within 3 m of E 156th St way 5698201 below their median + 0.5 m, its last 30 m to CVE (no ground class there) (it falls 14.5 -> 13.3 m over the 80 m before)'}
    # ---- the height map
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    from matplotlib.colors import LightSource
    fig, ax = plt.subplots(figsize=(11, 10))
    ext = [g.x0, g.x0 + g.nx * g.res, g.z0 + g.nz * g.res, g.z0]
    show = np.where(paved, Hs, np.nan); lo, hi = np.nanpercentile(show, 1), np.nanpercentile(show, 99)
    bg = np.where(np.isnan(H), np.nan, H)
    ax.imshow(bg, extent=ext, cmap='gray', alpha=0.25, vmin=lo, vmax=hi + 10)
    im = ax.imshow(show, extent=ext, cmap='turbo', vmin=lo, vmax=hi)
    hc = np.zeros(M.shape + (4,)); hc[hole] = (1, 0, 1, 1); ax.imshow(hc, extent=ext)
    for w in ways:
        hw = w['tags'].get('highway'); ax.plot(w['x'], w['z'], '-', lw=0.6, color='k' if hw else 'w', alpha=0.7)
    for nm, cx, cz in SECTIONS[a]:
        p0, p1 = section_line(a, nm, cx, cz, ways); ax.plot([p0[0], p1[0]], [p0[1], p1[1]], 'w-', lw=2); ax.text(p1[0], p1[1], nm.split()[0], color='w', fontsize=11, weight='bold')
    ax.set_xlim(ext[0], ext[1]); ax.set_ylim(ext[2], ext[3]); plt.colorbar(im, ax=ax, shrink=0.7, label='height (m, NAVD88)')
    ax.set_title(f'Area {a}: LiDAR surface over roadbed/sidewalk/median (1 m). Magenta: holes ({stats["paved_holes"] * 100:.1f}% of paved cells). Black: OSM roads, white: rail.\n'
                 'Game frame: x right, z down. Grey: other ground.', fontsize=9)
    fig.tight_layout(); fig.savefig(C.OUT / f's2_{a}.png', dpi=110)
    cx, cz, _ = C.AREAS[a]; ax.set_xlim(cx - 110, cx + 110); ax.set_ylim(cz + 110, cz - 110)  # (a 220 m crop round the centre)
    pv = show[int(cz - 110 - g.z0):int(cz + 110 - g.z0), int(cx - 110 - g.x0):int(cx + 110 - g.x0)]; im.set_clim(np.nanpercentile(pv, 1), np.nanpercentile(pv, 99))
    fig.savefig(C.OUT / f's2_{a}_zoom.png', dpi=110); plt.close(fig)
    # ---- the cross-sections
    secs = SECTIONS[a]; fig, axs = plt.subplots(len(secs), 1, figsize=(12, 3.6 * len(secs)))
    for ax, (nm, cx, cz) in zip(np.atleast_1d(axs), secs):
        p0, p1 = section_line(a, nm, cx, cz, ways); d = p1 - p0; L = np.hypot(*d); d = d / L; n = np.array([-d[1], d[0]])
        u = (X - p0[0]) * d[0] + (Z - p0[1]) * d[1]; v = (X - p0[0]) * n[0] + (Z - p0[1]) * n[1]; m = (u >= 0) & (u <= L) & (np.abs(v) <= 0.75)
        for cl, col, lab in ((1, '#bbbbbb', 'unclassified (cars, walls, ...)'), (2, '#2a7', 'ground'), (17, '#e70', 'bridge deck'), (18, '#c3c', 'high noise'), (9, '#39f', 'water'), (7, '#f00', 'low noise')):
            q = m & (K == cl)
            if q.any(): ax.scatter(u[q], Y[q], s=4, c=col, label=lab)
        ss = np.arange(0, L, 0.5); sx, sz = p0[0] + d[0] * ss, p0[1] + d[1] * ss; ii, jj = g.ij(sx, sz); ii = np.clip(ii.astype(int), 0, g.nx - 1); jj = np.clip(jj.astype(int), 0, g.nz - 1)
        hv = Hs[jj, ii]; mk = M[jj, ii]; hv_paved = np.where(mk > 0, hv, np.nan); ax.plot(ss, hv_paved, 'k-', lw=1.5, label='surface (paved cells)')
        hol = hole[jj, ii]
        ylo = np.nanmin(np.r_[Y[m & np.isin(K, (2, 17))], [np.nan]]) - 1.5 if m.any() else 0
        for kind, col in ((1, '#555'), (2, '#d9c9a0'), (3, '#6b4')):
            q = mk == kind; ax.fill_between(ss, ylo, ylo + 0.6, where=q, color=col, step='mid', label={1: 'roadbed', 2: 'sidewalk', 3: 'median'}[kind])
        ax.fill_between(ss, ylo + 0.6, ylo + 1.0, where=hol, color='m', step='mid', label='hole')
        for w in ways:  # OSM crossings
            wx, wz = np.array(w['x']), np.array(w['z'])
            for k in range(len(wx) - 1):
                a0 = np.array([wx[k], wz[k]]); a1 = np.array([wx[k + 1], wz[k + 1]]); e = a1 - a0; den = d[0] * e[1] - d[1] * e[0]
                if abs(den) < 1e-9: continue
                w0 = a0 - p0; t = (w0[0] * e[1] - w0[1] * e[0]) / den; s_ = (w0[0] * d[1] - w0[1] * d[0]) / den
                if 0 <= t <= L and 0 <= s_ <= 1:
                    tg = w['tags']; ax.axvline(t, color='b' if tg.get('highway') else 'm', lw=0.8, ls='--')
                    ax.text(t, ax.get_ylim()[1] if False else ylo + 1.2, f"{tg.get('name', tg.get('highway') or tg.get('railway'))[:22]} {tg.get('highway') or tg.get('railway')}{' br' if tg.get('bridge') else ''}{' L' + tg['lanes'] if tg.get('lanes') else ''} #{w['id']}",
                            rotation=90, fontsize=6, va='bottom', color='b' if tg.get('highway') else 'm')
        ax.set_title(f'{nm}: ({p0[0]:.0f},{p0[1]:.0f}) -> ({p1[0]:.0f},{p1[1]:.0f}); points within 0.75 m of the line', fontsize=9)
        ax.set_xlabel('m along the section'); ax.set_ylabel('m NAVD88'); ax.grid(alpha=0.3)
    np.atleast_1d(axs)[0].legend(fontsize=6, ncol=4, loc='upper right')
    fig.tight_layout(); fig.savefig(C.OUT / f's2_{a}_xs.png', dpi=110); plt.close(fig)
    np.savez_compressed(C.OUT / f's2_{a}.npz', stacked=stacked, U=U, H=H.astype(np.float32), Hs=Hs.astype(np.float32), M=M, gap=gap, hole=hole, D17=D17, x0=g.x0, z0=g.z0, res=g.res)
    (C.OUT / f's2_{a}.json').write_text(json.dumps(stats, indent=1)); print(json.dumps(stats, indent=1))

if __name__ == '__main__':
    for a in (sys.argv[1:] or ['A', 'B']): run(a)
