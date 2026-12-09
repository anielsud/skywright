#!/usr/bin/env python3
"""Step 1 on the 2017 data (#638): the planimetric roadbed edges against the kerbs in the 2017 1 ft bare-earth DEM.

    ~/Development/skywright/.cache/lidar-venv/bin/python tools/proto/surface/s1b_align2017.py [A B]

As s1_align.py, but the profile across each roadbed edge sample (where a sidewalk/median lies outside) is the DEM itself,
sampled every 0.1 m over +-3 m, at 3 offsets along the edge (-1, 0, +1 m): a sloped plane plus a step fitted (0.06-0.35 m,
outside higher). Picture: a 0.5 m hillshade of the DEM over the road band, polygon outlines, OSM lines, red kerb cells
(0.5 m cells where the DEM steps 0.08-0.30 m over 1 m between flat bands), and the fit ticks. Writes out/s1b_<area>*.png/json.
"""
import json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent)); import common as C
from s1_align import load_polys, edge_samples, fit_step
import fetch2017 as F

def run(a):
    L = {k: load_polys(a, k) for k in ('roadbed', 'sidewalk', 'median')}; ways = C.osm_ways(a)
    dem = F.dem_profile_fn(a); x0, z0, x1, z1 = C.box(a)
    es = [(p, n) for p, n in edge_samples(L['roadbed'], L['sidewalk'] + L['median']) if x0 + 5 < p[0] < x1 - 5 and z0 + 5 < p[1] < z1 - 5]
    u = np.arange(-3, 3.001, 0.1); v = np.array([-1.0, 0.0, 1.0])
    P = np.array([p for p, n in es]); N = np.array([n for p, n in es]); T = np.stack([-N[:, 1], N[:, 0]], 1)
    X = P[:, None, None, 0] + N[:, None, None, 0] * u[None, None, :] + T[:, None, None, 0] * v[None, :, None]
    Z = P[:, None, None, 1] + N[:, None, None, 1] * u[None, None, :] + T[:, None, None, 1] * v[None, :, None]
    Hh = dem(X.ravel(), Z.ravel()).reshape(X.shape)
    res = []
    for k, (p, n) in enumerate(es):
        h = Hh[k].ravel(); ok = np.isfinite(h)
        if ok.sum() < 30: continue
        f = fit_step(X[k].ravel()[ok], Z[k].ravel()[ok], h[ok], p, n, along=1.5, across=3.0)
        if f: res.append((p[0], p[1], n[0], n[1], f[0], f[1]))
    R = np.array(res); s = R[:, 4]
    A2 = np.concatenate([R[:, 2:4], np.ones((len(R), 1))], 1); sh, *_ = np.linalg.lstsq(A2, s, rcond=None)
    st = {'area': a, 'source': '2017 NYC 1 ft bare-earth DEM (NOAA 9307)', 'edge_samples': len(es), 'fitted': len(R),
          'median_abs': round(float(np.median(np.abs(s))), 3), 'p90_abs': round(float(np.percentile(np.abs(s), 90)), 3), 'median_signed': round(float(np.median(s)), 3),
          'shift_dx_dz': [round(float(sh[0]), 3), round(float(sh[1]), 3)], 'width_bias': round(float(sh[2]), 3), 'within_0_5': round(float(np.mean(np.abs(s) <= 0.5)), 3),
          'step_height_median': round(float(np.median(R[:, 5])), 3)}
    # stacked profile
    rel = Hh - np.nanmedian(np.where(u[None, None, :] < -0.5, Hh, np.nan), axis=2, keepdims=True); prof = np.nanmedian(rel.reshape(len(es), -1, len(u)), axis=(0, 1))
    # picture
    from PIL import Image, ImageDraw
    from scipy import ndimage
    d = np.load(F.RAW / f'{a}_band.npz'); band = d['band']
    def picture(S, cx, cz, half, fname, res=0.5):
        bx0, bz0 = cx - half, cz - half; n = int(2 * half / res)
        gi = np.arange(n) * res + res / 2; GX, GZ = np.meshgrid(bx0 + gi, bz0 + gi)
        bi = np.clip(((GX - x0) // 1).astype(int), 0, band.shape[1] - 1); bj = np.clip(((GZ - z0) // 1).astype(int), 0, band.shape[0] - 1); inb = band[bj, bi]
        H = np.full(GX.shape, np.nan); H[inb] = dem(GX[inb], GZ[inb])
        gz_, gx_ = np.gradient(np.nan_to_num(H - np.nanmedian(H)) / res)
        shade = np.clip(150 + 350 * (gx_ - gz_), 0, 255).astype(np.uint8); shade[np.isnan(H)] = 30
        # kerb cells: 1 m flat bands either side, 0.08-0.30 m apart, local max
        K = np.zeros(H.shape, bool); w = int(1 / res)
        for ax in (0, 1):
            def sh_(A, k): return np.roll(A, -k, ax)
            a1 = np.nanmean(np.stack([sh_(H, k) for k in range(1, w + 1)]), 0); b1 = np.nanmean(np.stack([sh_(H, -k) for k in range(0, w)]), 0)
            Dd = np.abs(a1 - b1); mx = np.maximum(np.roll(Dd, 1, ax), np.roll(Dd, -1, ax))
            K |= (Dd >= 0.08) & (Dd <= 0.30) & (Dd >= mx)
        img = Image.fromarray(shade).convert('RGBA').resize((n * S // 2 if res == 0.5 else n * S, n * S // 2 if res == 0.5 else n * S), Image.NEAREST)
        Wd = img.size[0]; sc = Wd / (2 * half)
        kk = Image.fromarray((K * 220).astype(np.uint8)).resize(img.size, Image.NEAREST); img.paste(Image.new('RGBA', img.size, (255, 30, 30, 255)), (0, 0), kk)
        dr = ImageDraw.Draw(img); Pp = lambda r: [((xx - bx0) * sc, (zz - bz0) * sc) for xx, zz in r]
        for name, col in (('sidewalk', (255, 255, 255)), ('median', (60, 255, 60)), ('roadbed', (0, 230, 255))):
            for rs, _ in L[name]:
                for r in rs: dr.line(Pp(r), fill=col, width=max(1, int(sc // 3)))
        for wy in ways:
            hw = wy['tags'].get('highway'); col = (40, 90, 255) if hw in ('motorway', 'motorway_link', 'trunk', 'trunk_link') else (255, 200, 0) if hw else (220, 0, 220)
            dr.line(Pp(zip(wy['x'], wy['z'])), fill=col, width=max(1, int(sc // 2)))
        for xx, zz, nx, nz, s_, h in R:
            if not (bx0 < xx < bx0 + 2 * half and bz0 < zz < bz0 + 2 * half): continue
            c = (0, 255, 0) if abs(s_) <= 0.5 else (255, 160, 0) if abs(s_) <= 1.0 else (255, 0, 255)
            X_, Z_ = (xx - bx0) * sc, (zz - bz0) * sc; dr.line([(X_, Z_), (X_ + nx * s_ * sc, Z_ + nz * s_ * sc)], fill=c, width=2); dr.ellipse([X_ + nx * s_ * sc - 2, Z_ + nz * s_ * sc - 2, X_ + nx * s_ * sc + 2, Z_ + nz * s_ * sc + 2], fill=c)
        dr.rectangle([0, 0, Wd, 30], fill=(0, 0, 0, 200))
        dr.text((6, 3), f"2017 DEM, area {a} ({cx:.0f},{cz:.0f}) +-{half:.0f} m, game frame (x right, z down). Outlines: cyan roadbed, white sidewalk, green median. OSM: blue motorway, yellow roads, magenta rail.", fill=(255, 255, 255))
        dr.text((6, 16), "Red: DEM kerb cells (0.5 m). Ticks: roadbed edge -> fitted DEM kerb (green <=0.5 m, orange <=1 m, magenta >1 m). Dark: outside the road band.", fill=(255, 255, 255))
        img.convert('RGB').save(C.OUT / fname)
    cx, cz, half = C.AREAS[a]
    picture(2, cx, cz, half, f's1b_{a}.png'); picture(6, cx, cz, 80, f's1b_{a}_zoom.png')
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(7, 4)); ax.plot(u, prof, '.-'); ax.axvline(0, color='k', lw=.8); ax.grid(alpha=.3)
    ax.set_xlabel('distance from the planimetric roadbed edge (m, + = outward)'); ax.set_ylabel('median DEM height vs road side (m)')
    ax.set_title(f'Area {a}: 2017 DEM stacked across {len(es)} roadbed edge samples'); fig.tight_layout(); fig.savefig(C.OUT / f's1b_{a}_profile.png', dpi=110); plt.close(fig)
    q = np.where((prof[:-1] < prof.max() / 2) & (prof[1:] >= prof.max() / 2) & (u[:-1] > -1))[0]
    if len(q): st['stacked_half_rise'] = round(float(u[q[0]]), 2)
    (C.OUT / f's1b_{a}.json').write_text(json.dumps(st, indent=1)); print(json.dumps(st))

if __name__ == '__main__':
    for a in (sys.argv[1:] or ['A', 'B']): run(a)
