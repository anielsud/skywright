#!/usr/bin/env python3
"""Checked ground, contact sheets: per cluster, hillshades of NOAA, today's game ground and the checked ground side by side,
the same colour ramp in all three (the window's height range), with the mapped outlines on top:
  buildings white, planimetric transportation structures cyan, railroad structures orange, retaining walls magenta,
  OSM bridge ways blue, surface railways dashed brown (drawn as dots), the cluster's > 2 m cells outlined yellow.
Panels: 1 NOAA (city.dem, 1.25 m), 2 game (ground/grids.npz G, bilinear), 3 checked (ground_checked.checked; raw 3DEP if
not built yet, labelled so).

    <venv python> -I ground_sheet.py panels NAME id,id,...    -> ground/sheets/NAME.npz (RGB panels + captions)
    python3 ground_sheet_draw.py ground/sheets/NAME.npz        -> ground/sheets/NAME.png (Pillow: not in the venv)
    <venv python> -I ground_sheet.py pick                     -> the review selection: 30 largest unknown + 5 random per class
"""
import json, math, sys, random
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / 'surface'))
import city  # noqa: E402

OUTD = city.ROOT / 'ground'; SD = OUTD / 'sheets'
PX = 220
RAMP = np.array([[0x2b, 0x3a, 0x67], [0x2c, 0x7f, 0xb8], [0x41, 0xb6, 0x8f], [0xc7, 0xd3, 0x6b], [0xe8, 0xa6, 0x4a], [0xb5, 0x5a, 0x3c], [0xf2, 0xee, 0xe6]], float)


def ramp(t):
    t = np.clip(t, 0, 1) * (len(RAMP) - 1); i = np.minimum(np.floor(t).astype(int), len(RAMP) - 2); f = (t - i)[..., None]
    return RAMP[i] * (1 - f) + RAMP[i + 1] * f


def shade(h, res, lo, hi):
    hz = np.where(np.isfinite(h), h, lo)
    gy, gx = np.gradient(hz, res); az, alt = math.radians(315), math.radians(40)
    sl = np.arctan(np.hypot(gx, gy) * 1.5); asp = np.arctan2(-gx, gy)
    s = np.sin(alt) * np.cos(sl) + np.cos(alt) * np.sin(sl) * np.cos(az - asp)
    rgb = ramp((hz - lo) / max(hi - lo, 1e-3)) * (0.35 + 0.65 * np.clip(s, 0, 1))[..., None]
    rgb[~np.isfinite(h)] = (40, 40, 40)
    return rgb


def sample_grid(A, x0, z0, sp, X, Z):
    c = (X - x0) / sp; r = (Z - z0) / sp; c0 = np.clip(np.floor(c).astype(int), 0, A.shape[1] - 2); r0 = np.clip(np.floor(r).astype(int), 0, A.shape[0] - 2)
    fc, fr = c - c0, r - r0
    return A[r0, c0] * (1 - fc) * (1 - fr) + A[r0, c0 + 1] * fc * (1 - fr) + A[r0 + 1, c0] * (1 - fc) * fr + A[r0 + 1, c0 + 1] * fc * fr


def draw_line(img, pts, bb, res, col, step=0.5, dots=False):
    p = np.asarray(pts, float)
    if len(p) < 2: return
    for a, b in zip(p[:-1], p[1:]):
        L = np.hypot(*(b - a)) / res; n = max(2, int(L / step))
        t = np.linspace(0, 1, n); q = a[None] * (1 - t[:, None]) + b[None] * t[:, None]
        if dots: q = q[(np.arange(len(q)) // 6) % 2 == 0]
        ci = ((q[:, 0] - bb[0]) / res).astype(int); ri = ((q[:, 1] - bb[1]) / res).astype(int)
        ok = (ci >= 0) & (ci < img.shape[1]) & (ri >= 0) & (ri < img.shape[0]); img[ri[ok], ci[ok]] = col


def outlines(img, bb, res, cell_mask=None):
    import ground_diff as GD
    def geoms(g):
        return list(getattr(g, 'geoms', [g]))
    for g, _ in GD.buildings(bb):
        for p in geoms(g):
            if p.geom_type == 'Polygon': draw_line(img, p.exterior.coords, bb, res, (235, 235, 235))
    for nm, col in (('retaining_wall', (230, 60, 200)), ('railroad_struct', (255, 150, 30)), ('transport_struct', (40, 230, 240))):
        for g, _ in city.shapes(nm, bb):
            for p in geoms(g):
                if p.geom_type == 'Polygon': draw_line(img, p.exterior.coords, bb, res, col)
                elif p.geom_type == 'LineString': draw_line(img, p.coords, bb, res, col)
    L = GD.osm_lines()
    for k, col, dots in (('road_bridge', (60, 110, 255), False), ('rail_bridge', (60, 110, 255), True), ('rail', (150, 100, 60), True)):
        if k not in L: continue
        for l in GD.osm_near(k, bb): draw_line(img, l.coords, bb, res, col, dots=dots)
    if cell_mask is not None:
        from scipy import ndimage
        e = cell_mask & ~ndimage.binary_erosion(cell_mask); img[e] = (255, 230, 0)


def panels(name, ids):
    import ground_diff as GD, ground_grids as GG
    sys.path.insert(0, str(HERE)); import ground_checked as GC
    C = {r['id']: r for r in json.load(open(OUTD / 'clusters.json'))['recs']}
    g = np.load(OUTD / 'grids.npz'); x0, z0, sp = float(g['x0']), float(g['z0']), float(g['sp'])
    G = np.where(g['G'] == -32768, np.nan, g['G'] / 100.0).astype(np.float32)
    lab = np.load(OUTD / 'labels.npz'); LJ, LI, LL = lab['j'].astype(np.int64), lab['i'].astype(np.int64), lab['lab']
    have_checked = (GC.TD).exists() and any(GC.TD.glob('t_*.npz'))
    out, caps = [], []
    for k in ids:
        r = C[k]; b = r['bbox']; cx, cz = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2; S = max(b[2] - b[0], b[3] - b[1]) + 80; S = max(S, 120.0)
        bb = (cx - S / 2, cz - S / 2, cx + S / 2, cz + S / 2); res = S / PX
        xs = bb[0] + (np.arange(PX) + 0.5) * res; zs = bb[1] + (np.arange(PX) + 0.5) * res; X, Z = np.meshgrid(xs, zs)
        hN, gN = city.dem(bb); N = sample_grid(hN, gN['x0'] + gN['res'] / 2, gN['z0'] + gN['res'] / 2, gN['res'], X, Z)
        Gp = sample_grid(G, x0, z0, sp, X, Z)
        if have_checked:
            hC, sC, fC, gC = GC.checked(bb); Cp = sample_grid(hC, gC['x0'] + RES2(gC), gC['z0'] + RES2(gC), gC['res'], X, Z); third = 'checked'
        else:
            Cp = GG.sample3(X.ravel(), Z.ravel()).reshape(X.shape); third = 'raw 3DEP'
        vals = np.concatenate([a[np.isfinite(a)] for a in (N, Gp, Cp)]) if np.isfinite(N).any() else np.array([0.0, 1.0])
        lo, hi = np.percentile(vals, 1), np.percentile(vals, 99)
        sel = LL == k; cm = np.zeros(X.shape, bool)
        ci = ((x0 + LI[sel] * sp - bb[0]) / res); ri = ((z0 + LJ[sel] * sp - bb[1]) / res); h = sp / res / 2
        for a_, b_ in zip(ci, ri): cm[max(int(b_ - h), 0):max(int(b_ + h + 1), 0), max(int(a_ - h), 0):max(int(a_ + h + 1), 0)] = True
        row = []
        for A in (N, Gp, Cp):
            img = shade(A, res, lo, hi).astype(np.uint8); outlines(img, bb, res, cm); row.append(img)
        out.append(np.stack(row))
        caps.append(dict(id=k, cls=r['cls'], sub=r['sub'], label=r['label'], area=r['area_m2'], x=r['x'], z=r['z'], boro=r['boro'], d=r['d_mean'], dext=r['d_ext'],
                         uN=r.get('u_N'), uT=r.get('u_T'), lo=round(float(lo), 1), hi=round(float(hi), 1), S=round(S), third=third, why=r['why'][2:4]))
    SD.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(SD / f'{name}.npz', img=np.stack(out), caps=np.frombuffer(json.dumps(caps).encode(), np.uint8))
    print(SD / f'{name}.npz', len(out))


def RES2(g): return g['res'] / 2


def pick(seed=638):
    C = [r for r in json.load(open(OUTD / 'clusters.json'))['recs'] if r['tier'] == 'cluster']
    un = sorted([r for r in C if r['cls'] == 'unknown'], key=lambda r: -r['area_m2'])[:30]
    rnd = random.Random(seed); sel = {}
    for k in sorted({r['cls'] for r in C}):
        if k == 'unknown': continue
        q = [r for r in C if r['cls'] == k]; sel[k] = [r['id'] for r in rnd.sample(q, min(5, len(q)))]
    un5 = [r['id'] for r in rnd.sample([r for r in C if r['cls'] == 'unknown'], 5)]
    json.dump(dict(unknown_largest=[r['id'] for r in un], unknown_random=un5, per_class=sel), open(OUTD / 'sheet_pick.json', 'w'), indent=1)
    print(json.dumps(dict(unknown_largest=[r['id'] for r in un], per_class=sel)))


if __name__ == '__main__':
    if sys.argv[1] == 'panels': panels(sys.argv[2], [int(v) for v in sys.argv[3].split(',')])
    elif sys.argv[1] == 'pick': pick()
