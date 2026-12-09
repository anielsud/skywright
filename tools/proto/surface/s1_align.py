#!/usr/bin/env python3
"""Stage 1 of the measured-surface prototype: fetch, align, and check the planimetric polygons against the LiDAR's kerbs.

    ~/Development/skywright/.cache/lidar-venv/bin/python tools/proto/surface/s1_align.py [A B]

Per area: the 2022 NYC planimetric roadbed / sidewalk / median polygons (NYC Open Data, EPSG:4326 -> game frame), the OSM
centre lines (cached ways.json), and a LiDAR kerb map (USGS 3DEP NY_NewYorkCity EPT, ground class): 1 m cells of the
ground's median height, marked where the height steps 0.1-0.25 m to a neighbour 1 m away. Writes out/s1_<area>.png.

The check: the roadbed's edges where a sidewalk or median lies just outside it (a kerb is expected there), sampled every
2 m. At each sample, the ground points within 1.5 m along the edge and 3 m across it are fitted with a sloped plane plus a
step at offset s (the outside higher by 0.06-0.35 m). s is the kerb's distance from the polygon edge (+ = outward).
Reported: median and p90 |s|, the mean signed s (a polygon systematically too wide/narrow), and the best-fit (dx, dz)
shift of all samples (a datum or projection error shows here). Target: median <= 0.5 m.
"""
import json, sys, time
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent)); import common as C

RES = 1.0
FEAT = {'roadbed': (70, 70, 78), 'sidewalk': (205, 200, 185), 'median': (110, 160, 90)}

def load_polys(a, layer):
    out = []
    for f in C.fetch_layer(layer, a)['features']:
        for kind, rs in C.rings(f['geometry']): out.append((rs, f['properties']))
    return out

def ground_grid(a, pts, res=RES, classes=(2,)):
    g = C.Grid(a, res); sel = np.isin(pts['cls'], classes)
    i, j = g.ij(pts['x'][sel], pts['z'][sel]); i = i.astype(int); j = j.astype(int); y = pts['y'][sel]
    ok = (i >= 0) & (i < g.nx) & (j >= 0) & (j < g.nz); i, j, y = i[ok], j[ok], y[ok]
    k = j * g.nx + i; o = np.lexsort((y, k)); k, y = k[o], y[o]
    uk, st, cnt = np.unique(k, return_index=True, return_counts=True)
    H = np.full(g.nx * g.nz, np.nan, np.float32); H[uk] = y[st + cnt // 2]  # median per cell
    N = np.zeros(g.nx * g.nz, np.int32); N[uk] = cnt
    return g, H.reshape(g.nz, g.nx), N.reshape(g.nz, g.nx)

MODE = 'low'

def fill_nn(H, it=3):
    """empty cells filled from their filled neighbours' mean, it rounds"""
    H = H.copy()
    for _ in range(it):
        m = np.isnan(H)
        if not m.any(): break
        P = np.pad(H, 1, constant_values=np.nan); st = np.stack([P[1 + a:P.shape[0] - 1 + a, 1 + b:P.shape[1] - 1 + b] for a in (-1, 0, 1) for b in (-1, 0, 1)])
        with np.errstate(all='ignore'): mn = np.nanmean(st, 0)
        H[m] = mn[m]
    return H

def cell_median(g, x, z, y):
    i, j = g.ij(x, z); i = i.astype(int); j = j.astype(int); ok = (i >= 0) & (i < g.nx) & (j >= 0) & (j < g.nz)
    k = (j * g.nx + i)[ok]; y = y[ok]; o = np.lexsort((y, k)); k, y = k[o], y[o]
    uk, st, cnt = np.unique(k, return_index=True, return_counts=True)
    H = np.full(g.nx * g.nz, np.nan, np.float32); H[uk] = y[st + cnt // 2]; return H.reshape(g.nz, g.nx)

def kerb_cells(a, x, z, y, g):
    """1 m cells on a kerb: on a 0.5 m grid of the low points' mean height, the step between two 1 m wide bands either side
    of a cell edge (each 2 m along it) is 0.07-0.30 m, the steepest along that axis within 1 m (one line, not a smear),
    and both bands are flat-ish. x and z axes (a diagonal kerb shows at 0.7x its height on each)"""
    h = 0.5; G = C.Grid(a, h); i, j = G.ij(x, z); i = i.astype(int); j = j.astype(int)
    ok = (i >= 0) & (i < G.nx) & (j >= 0) & (j < G.nz)
    Sm = np.zeros((G.nz, G.nx)); Nn = np.zeros((G.nz, G.nx)); Q = np.zeros((G.nz, G.nx))
    yr = y - np.median(y)
    np.add.at(Sm, (j[ok], i[ok]), yr[ok]); np.add.at(Nn, (j[ok], i[ok]), 1); np.add.at(Q, (j[ok], i[ok]), yr[ok] ** 2)
    M = np.zeros((G.nz, G.nx), bool)
    def box(A, ax, lo, hi, along):
        # sum of A over offsets lo..hi along ax and -along..+along across
        out = np.zeros_like(A)
        for d in range(lo, hi + 1):
            for e in range(-along, along + 1):
                sh = [0, 0]; sh[ax] = d; sh[1 - ax] = e
                out += np.roll(A, (-sh[0], -sh[1]), (0, 1))
        return out
    for ax in (0, 1):
        sa, na, qa = box(Sm, ax, 1, 2, 4), box(Nn, ax, 1, 2, 4), box(Q, ax, 1, 2, 4)   # the band after the edge (cells +1, +2: 1 m; 4.5 m along)
        sb, nb, qb = box(Sm, ax, -1, 0, 4), box(Nn, ax, -1, 0, 4), box(Q, ax, -1, 0, 4)  # the band before (cells -1, 0)
        with np.errstate(all='ignore'):
            ma, mb = sa / na, sb / nb; D = ma - mb
            va, vb = np.maximum(qa / na - ma ** 2, 0.03 ** 2), np.maximum(qb / nb - mb ** 2, 0.03 ** 2)
            se = np.sqrt(va / na + vb / nb)
        good = (na >= 3) & (nb >= 3) & (np.abs(D) > 3 * se) & (np.sqrt(va) < 0.08) & (np.sqrt(vb) < 0.08)
        A = np.abs(np.where(good, D, 0))
        mx = np.maximum(np.roll(A, 1, ax), np.roll(A, -1, ax))
        M |= good & (A >= 0.07) & (A <= 0.30) & (A >= mx)
    # back to 1 m cells
    M = M[:g.nz * 2, :g.nx * 2].reshape(g.nz, 2, g.nx, 2).any((1, 3))
    return M

def kerb_map(H):
    """cells where the ground steps 0.1-0.25 m to a 1 m neighbour (either axis)"""
    K = np.zeros(H.shape, bool)
    for d in ((0, 1), (1, 0)):
        a = H[:H.shape[0] - d[0], :H.shape[1] - d[1]]; b = H[d[0]:, d[1]:]
        with np.errstate(invalid='ignore'): s = np.abs(a - b); m = (s >= 0.1) & (s <= 0.25)
        K[:H.shape[0] - d[0], :H.shape[1] - d[1]] |= m; K[d[0]:, d[1]:] |= m
    return K

def edge_samples(road, others, step=2.0):
    """roadbed boundary samples (point, outward normal) with a sidewalk/median polygon within 1.5 m outside"""
    from matplotlib.path import Path as MP
    opaths = [MP(r[0]) for r, _ in others]
    rpaths = [(MP(rs[0]), [MP(h) for h in rs[1:]]) for rs, _ in road]
    def in_road(p):
        return any(o.contains_point(p) and not any(h.contains_point(p) for h in hs) for o, hs in rpaths)
    out = []
    for rs, _ in road:
        for r in rs:
            for k in range(len(r) - 1):
                a, b = r[k], r[k + 1]; L = np.hypot(*(b - a))
                if L < 0.5: continue
                t = (b - a) / L; n = np.array([t[1], -t[0]])
                for u in np.arange(step / 2, L, step):
                    p = a + t * u
                    if in_road(p + n * 0.6): n2 = -n
                    else: n2 = n
                    if in_road(p + n2 * 0.6) or not in_road(p - n2 * 0.6): continue  # not a clean edge (polygon seam / sliver)
                    q = p + n2 * 1.2
                    if any(o.contains_point(q) for o in opaths): out.append((p, n2))
    return out

def fit_step(px, pz, py, p, n, along=1.5, across=3.0):
    t = np.array([-n[1], n[0]]); dx, dz = px - p[0], pz - p[1]
    u = dx * n[0] + dz * n[1]; v = dx * t[0] + dz * t[1]
    m = (np.abs(v) <= along) & (np.abs(u) <= across)
    if m.sum() < 10: return None
    u, y = u[m], py[m]
    y = y - np.median(y)
    best, fits = None, []
    for s in np.arange(-2.4, 2.41, 0.05):
        A = np.stack([np.ones_like(u), u, (u > s).astype(float)], 1)
        if (u > s).sum() < 3 or (u <= s).sum() < 3: continue
        c, *_ = np.linalg.lstsq(A, y, rcond=None); r = np.sum((A @ c - y) ** 2)
        if 0.06 <= c[2] <= 0.35: fits.append((r, s, c[2]))
    if not fits: return None
    r0b = min(f[0] for f in fits); tie = [f for f in fits if f[0] <= r0b + 1e-9]  # (every s between the same two points fits alike: their middle)
    best = (r0b, float(np.mean([f[1] for f in tie])), float(np.mean([f[2] for f in tie])))
    # the step must beat a plain plane clearly (a real kerb, not noise)
    A = np.stack([np.ones_like(u), u], 1); c, *_ = np.linalg.lstsq(A, y, rcond=None); r0 = np.sum((A @ c - y) ** 2)
    if best[0] > 0.6 * r0: return None
    return best[1], best[2]

def run(a):
    t0 = time.time(); C.OUT.mkdir(parents=True, exist_ok=True)
    L = {k: load_polys(a, k) for k in ('roadbed', 'sidewalk', 'median')}
    ways = C.osm_ways(a); pts = C.lidar(a)
    g, H, N = ground_grid(a, pts)
    # ---- the alignment check
    es = edge_samples(L['roadbed'], L['sidewalk'] + L['median'])
    x0, z0, x1, z1 = C.box(a)
    es = [(p, n) for p, n in es if x0 + 5 < p[0] < x1 - 5 and z0 + 5 < p[1] < z1 - 5]
    gsel = pts['cls'] == 2
    gpx, gpz, gpy = pts['x'][gsel].astype(float), pts['z'][gsel].astype(float), pts['y'][gsel].astype(float)
    if MODE == 'low':  # + unclassified points within 0.3 m of the 1 m ground grid (the classifier drops kerb-top points: see the docstring)
        u1 = pts['cls'] == 1; Hf = fill_nn(H)
        i, j = g.ij(pts['x'][u1], pts['z'][u1]); i = np.clip(i.astype(int), 0, g.nx - 1); j = np.clip(j.astype(int), 0, g.nz - 1)
        ok = np.abs(pts['y'][u1] - Hf[j, i]) < 0.3
        gpx = np.concatenate([gpx, pts['x'][u1][ok]]); gpz = np.concatenate([gpz, pts['z'][u1][ok]]); gpy = np.concatenate([gpy, pts['y'][u1][ok]])
    # bin the ground points for fast lookup
    bi = ((gpx - x0) // 8).astype(int); bj = ((gpz - z0) // 8).astype(int); nb = int((x1 - x0) // 8) + 1
    key = bj * nb + bi; o = np.argsort(key); key = key[o]; gpx, gpz, gpy = gpx[o], gpz[o], gpy[o]
    def near(p):
        ci, cj = int((p[0] - x0) // 8), int((p[1] - z0) // 8); idx = []
        for dj in (-1, 0, 1):
            k0 = (cj + dj) * nb + ci - 1; lo, hi = np.searchsorted(key, [k0, k0 + 3]); idx.append(np.arange(lo, hi))
        idx = np.concatenate(idx); return gpx[idx], gpz[idx], gpy[idx]
    res = []
    for p, n in es:
        f = fit_step(*near(p), p, n)
        if f: res.append((p[0], p[1], n[0], n[1], f[0], f[1]))
    R = np.array(res)
    stats = {'area': a, 'mode': MODE, 'edge_samples': len(es), 'fitted': len(R)}
    if len(R):
        s = R[:, 4]; A = R[:, 2:4]
        shift, *_ = np.linalg.lstsq(A, s, rcond=None)  # s ~ n . (dx, dz) (+ width bias folded in)
        A2 = np.concatenate([A, np.ones((len(R), 1))], 1); sh2, *_ = np.linalg.lstsq(A2, s, rcond=None)
        stats.update(median_abs=float(np.median(np.abs(s))), p90_abs=float(np.percentile(np.abs(s), 90)), mean_signed=float(s.mean()),
                     median_signed=float(np.median(s)), shift_dx_dz=[float(sh2[0]), float(sh2[1])], width_bias=float(sh2[2]),
                     within_0_5=float(np.mean(np.abs(s) <= 0.5)), step_height_median=float(np.median(R[:, 5])))
    # ---- the pictures: the whole area at 2 px/m and a 160 m crop at 6 px/m round the centre. Under: a hillshade of the
    # low-surface grid (the points the check uses, 1 m cells); polygon outlines; OSM centre lines; red: kerb cells
    Hl = cell_median(g, gpx, gpz, gpy); K = kerb_cells(a, pts['x'][gsel], pts['z'][gsel], pts['y'][gsel], g)  # (ground class only: less clutter)
    stats_k = float(K.sum() / np.isfinite(Hl).sum())
    from PIL import Image, ImageDraw
    def picture(S, cx, cz, half, fname):
        bx0, bz0 = cx - half, cz - half; W = Hh = int(2 * half * S)
        i0, j0 = int((bx0 - g.x0) / g.res), int((bz0 - g.z0) / g.res); n = int(2 * half / g.res)
        sub = Hl[max(0, j0):j0 + n, max(0, i0):i0 + n]; ks = K[max(0, j0):j0 + n, max(0, i0):i0 + n]
        f = fill_nn(sub, 2); hs = np.nan_to_num(f - np.nanmedian(f)); gz_, gx_ = np.gradient(hs)
        shade = np.clip(150 + 500 * (gx_ - gz_), 0, 255).astype(np.uint8); shade[np.isnan(f)] = 40
        img = Image.fromarray(shade).convert('RGBA').resize((W, Hh), Image.NEAREST)
        kk = Image.fromarray((ks * 200).astype(np.uint8)).resize((W, Hh), Image.NEAREST)
        img.paste(Image.new('RGBA', (W, Hh), (255, 30, 30, 255)), (0, 0), kk)
        dr = ImageDraw.Draw(img); P = lambda r: [((x - bx0) * S, (z - bz0) * S) for x, z in r]
        for name in ('sidewalk', 'median', 'roadbed'):
            col = {'roadbed': (0, 230, 255), 'sidewalk': (255, 255, 255), 'median': (60, 255, 60)}[name]
            for rs, _ in L[name]:
                for r in rs: dr.line(P(r), fill=col, width=max(1, S // 3))
        for w in ways:
            hw = w['tags'].get('highway'); col = (40, 90, 255) if hw in ('motorway', 'motorway_link', 'trunk', 'trunk_link') else (255, 200, 0) if hw else (220, 0, 220)
            dr.line(P(zip(w['x'], w['z'])), fill=col, width=max(1, S // 2))
        for x, z, nx, nz, s_, h in (R if len(R) else []):
            if not (bx0 < x < bx0 + 2 * half and bz0 < z < bz0 + 2 * half): continue
            c = (0, 255, 0) if abs(s_) <= 0.5 else (255, 160, 0) if abs(s_) <= 1.0 else (255, 0, 255)
            X, Z = (x - bx0) * S, (z - bz0) * S; dr.line([(X, Z), (X + nx * s_ * S, Z + nz * s_ * S)], fill=c, width=max(1, S // 2))
            dr.ellipse([X + nx * s_ * S - 2, Z + nz * s_ * S - 2, X + nx * s_ * S + 2, Z + nz * s_ * S + 2], fill=c)
        for v in np.arange(np.ceil(bx0 / 50) * 50, bx0 + 2 * half, 50): dr.line([((v - bx0) * S, 0), ((v - bx0) * S, Hh)], fill=(255, 255, 255, 70))
        for v in np.arange(np.ceil(bz0 / 50) * 50, bz0 + 2 * half, 50): dr.line([(0, (v - bz0) * S), (W, (v - bz0) * S)], fill=(255, 255, 255, 70))
        dr.rectangle([0, 0, W, 30], fill=(0, 0, 0, 200))
        dr.text((6, 3), f"area {a} ({cx:.0f},{cz:.0f}) +-{half:.0f} m, game frame (x right, z down), grid 50 m. Outlines: cyan roadbed, white sidewalk, green median. "
                        f"OSM: blue motorway/trunk, yellow other roads, magenta rail.", fill=(255, 255, 255))
        dr.text((6, 16), "Red: LiDAR kerb cells (ground class; 0.07-0.30 m step between flat 1x4.5 m bands, >3 s.e., local max). Ticks: roadbed edge -> fitted LiDAR kerb (green <=0.5 m, orange <=1 m, magenta >1 m). Dark: no low points (buildings, decks).", fill=(255, 255, 255))
        img.convert('RGB').save(C.OUT / fname)
    cx, cz, half = C.AREAS[a]
    picture(2, cx, cz, half, f's1_{a}.png'); picture(6, cx, cz, 80, f's1_{a}_zoom.png')
    stats.update(kerb_cell_frac=stats_k, ground_cells_filled=float(np.isfinite(H).mean()), ground_pts_per_m2=float(gsel.sum() / ((x1 - x0) * (z1 - z0))),
                 all_pts_per_m2=float(len(pts['x']) / ((x1 - x0) * (z1 - z0))), seconds=round(time.time() - t0, 1))
    # the stacked profile: every edge sample's points by signed distance from the polygon edge (+ = outward), heights
    # relative to the road side's median; the kerb's mean position shows where the curve passes half its rise
    bins = np.arange(-3, 3.01, 0.25); prof = {'ground': [[] for _ in bins[:-1]], 'low': [[] for _ in bins[:-1]]}
    Xa, Za, Ya, Ka = pts['x'].astype(float), pts['z'].astype(float), pts['y'].astype(float), pts['cls']
    o = np.argsort(Xa); Xa, Za, Ya, Ka = Xa[o], Za[o], Ya[o], Ka[o]
    for p, n in es[::2]:
        lo, hi = np.searchsorted(Xa, [p[0] - 4, p[0] + 4]); x_, z_, y_, c_ = Xa[lo:hi], Za[lo:hi], Ya[lo:hi], Ka[lo:hi]
        m = np.abs(z_ - p[1]) < 4; dx, dz = x_[m] - p[0], z_[m] - p[1]; u = dx * n[0] + dz * n[1]; v = -dx * n[1] + dz * n[0]
        k = (np.abs(v) < 1.5) & (np.abs(u) < 3); u, y_, c_ = u[k], y_[m][k], c_[m][k]; gg = c_ == 2
        if (gg & (u < 0)).sum() < 3: continue
        ref = np.median(y_[gg & (u < 0)]); b = np.digitize(u, bins) - 1; low = np.isin(c_, (1, 2)) & (np.abs(y_ - ref) < 0.3)
        for q in range(len(bins) - 1): prof['ground'][q] += list(y_[gg & (b == q)] - ref); prof['low'][q] += list(y_[low & (b == q)] - ref)
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(7, 4)); mid = (bins[:-1] + bins[1:]) / 2
    for k_, lab in (('ground', 'ground class only'), ('low', 'ground + unclassified within 0.3 m')):
        med = np.array([np.median(v) if v else np.nan for v in prof[k_]]); ax.plot(mid, med, 'o-', label=lab)
        a0, a1 = np.nanmin(med[mid < 0]), np.nanmax(med[mid > 0]); half = (a0 + a1) / 2; q = np.where((med[:-1] < half) & (med[1:] >= half))[0]
        if len(q): q = q[0]; xh = mid[q] + (half - med[q]) / (med[q + 1] - med[q]) * 0.25; stats[f'stacked_half_rise_{k_}'] = round(float(xh), 3)
    ax.axvline(0, color='k', lw=0.8); ax.set_xlabel('distance from the planimetric roadbed edge (m, + = outward, into the sidewalk/median)')
    ax.set_ylabel('median height vs road side (m)'); ax.set_title(f'Area {a}: LiDAR points stacked across {len(es) // 2} roadbed edge samples'); ax.grid(alpha=.3); ax.legend()
    fig.tight_layout(); fig.savefig(C.OUT / f's1_{a}_profile.png', dpi=110); plt.close(fig)
    np.save(C.OUT / f's1_{a}_fits.npy', R if len(R) else np.zeros((0, 6)))
    (C.OUT / f's1_{a}{"" if MODE == "low" else "_ground"}.json').write_text(json.dumps(stats, indent=1)); print(json.dumps(stats))

if __name__ == '__main__':
    args = sys.argv[1:]
    if '--ground-only' in args: args.remove('--ground-only'); MODE = 'ground'
    for a in (args or ['A', 'B']): run(a)
