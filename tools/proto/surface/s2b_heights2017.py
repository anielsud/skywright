#!/usr/bin/env python3
"""Step 2 on the 2017 data (#638): ground from the 1 ft bare-earth DEM, deck tops from the 2017 points, deck mask = top - DEM > 3 m.

    ~/Development/skywright/.cache/lidar-venv/bin/python tools/proto/surface/s2b_heights2017.py [A B]

TOP (our road-band DSM; no DSM product is reachable, see fetch2017.py): s2_heights.surface() on the 2017 points: per 1 m
cell the median of ground + bridge-deck points, else the lowest cluster of unclassified points where it is smooth or near
the ground (unclassified decks), vehicles and canopy rejected. DECK = paved cells with TOP - DEM > DECK_H m, opened by
1 cell (specks off). ROAD = TOP on DECK cells, else the DEM. Writes out/s2b_<area>.npz/.json, s2b_<area>_deck.png,
s2b_<area>_xs.png (2017 points, DEM, TOP, and the 2013-14 surface of s2_heights for comparison).
"""
import json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent)); import common as C, fetch2017 as F
import s2_heights as S2
DECK_H = 3.0

def run(a):
    C.lidar = lambda a_: dict(np.load(F.RAW / f'{a_}_pts.npz'))
    g, M, H, Hs, N, sp, D17, gap, hole, pts, U = S2.surface(a)
    d = np.load(F.RAW / f'{a}_band.npz'); dem = d['dem'].astype(float); band = d['band']
    from scipy import ndimage
    paved = M > 0
    raw = paved & np.isfinite(Hs) & np.isfinite(dem) & (Hs - dem > DECK_H)
    # (+ cells with the survey's bridge-deck class standing > 0.3 m over the DEM: the bare-earth DEM is INTERPOLATED under a
    # deck from its abutments, so a low bridge or a deck's ends stand only 1-3 m over it (A2: deck 10.8 m, DEM 8.6 m))
    d17 = paved & D17 & np.isfinite(Hs) & np.isfinite(dem) & (Hs - dem > 0.3)
    deck = ndimage.binary_opening(ndimage.binary_closing(raw | d17, iterations=2), iterations=1) & paved
    st_deck = {'deck_cells_by_height_rule': int(raw.sum()), 'deck_cells_by_class17_rule_only': int((d17 & ~raw).sum())}
    road = np.where(deck, Hs, dem); road[~paved] = np.nan
    old = np.load(C.OUT / f's2_{a}.npz'); res_, full, slope, rrms = S2.plane_resid(np.where(np.isfinite(dem), dem, np.nan), M)
    flat = np.zeros(M.shape, bool); flat[full] = (slope < 0.03) & (rrms < 0.1)
    rb = M == 1
    cs = rb & flat & (N >= 3) & ~np.isnan(sp) & ~deck
    st = {'area': a, 'pts_per_m2_band': round(len(pts['x']) / band.sum(), 2), 'ground_pts_per_m2_band': round(float(np.sum(pts['cls'] == 2) / band.sum()), 2),
          'deck_class_pts_per_m2_on_decks': round(float(np.sum(pts['cls'] == 17) / max(1, deck.sum())), 2),
          'paved_cells': int(paved.sum()), 'deck_cells': int(deck.sum()), 'deck_frac_of_paved': round(float(deck.sum() / paved.sum()), 3),
          'dem_holes_paved': round(float(np.mean(~np.isfinite(dem[paved]))), 4),
          'top_holes_on_deck': round(float(np.mean(~np.isfinite(Hs[deck]))), 4) if deck.any() else 0,
          'road_holes_paved': round(float(np.mean(~np.isfinite(road[paved]))), 4),
          'noise_pts_within_cell_mad_m': round(float(np.median(sp[cs])), 3), 'noise_dem_vs_5m_plane_rms_m': round(float(np.sqrt(np.nanmean(res_[rb & flat] ** 2))), 3),
          'old2014_roadbed_holes': None}
    o = json.loads((C.OUT / f's2_{a}.json').read_text())
    st.update(st_deck); st['old2014'] = {k: o[k] for k in ('paved_holes', 'noise_within_cell_mad_m', 'noise_cell_vs_5m_plane_rms_m', 'roadbed_cells_from_unclassified')}
    st.pop('old2014_roadbed_holes')
    X, Z, Y, K = pts['x'], pts['z'], pts['y'], pts['cls']
    def along(p0, p1, grid, w=3):
        p0, p1 = np.array(p0, float), np.array(p1, float); L = np.hypot(*(p1 - p0)); s = np.arange(0, L, 0.5); dd = (p1 - p0) / L; nn = np.array([-dd[1], dd[0]])
        vals = []
        for off in np.arange(-w, w + 0.01, 1.0):
            xx, zz = p0[0] + dd[0] * s + nn[0] * off, p0[1] + dd[1] * s + nn[1] * off; i, j = g.ij(xx, zz); ok = (i >= 0) & (i < g.nx) & (j >= 0) & (j < g.nz)
            vals.append(grid[j[ok].astype(int), i[ok].astype(int)])
        v = np.concatenate(vals); v = v[np.isfinite(v)]; return {'median': round(float(np.median(v)), 2), 'p10_p90': [round(float(np.percentile(v, 10)), 2), round(float(np.percentile(v, 90)), 2)], 'n_cells': int(len(v))} if len(v) else None
    demf = np.where(np.isfinite(dem), dem, np.nan)
    if a == 'B':
        st['known_harlem_cut_floor_6_6'] = along((-5704, -2408), (-5737, -2304), demf, 3); st['known_harlem_cut_floor_6_6']['src'] = 'DEM along the open cut (rail way 340895927)'
        st['known_cve_deck_13_5'] = along((-5717, -2357), (-5721, -2380), road, 3); st['known_cve_deck_13_5']['src'] = 'ROAD along CVE bridge ways 5698358/868222182'
        st['known_e156_13_5'] = along((-5750, -2368), (-5720, -2373), road, 3); st['known_e156_13_5']['src'] = 'ROAD, E 156th St last 30 m into CVE'
        st['dem_under_cve_deck'] = along((-5717, -2357), (-5721, -2380), demf, 3)
    else:
        st['known_bruckner_deck_11'] = along((-3079, -4057), (-3046, -4089), road, 4); st['known_bruckner_deck_11']['src'] = 'ROAD along the expressway bridge way 1527926089'
        st['dem_under_bruckner_deck'] = along((-3079, -4057), (-3046, -4089), demf, 4)
    # ---- pictures
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    ext = [g.x0, g.x0 + g.nx, g.z0 + g.nz, g.z0]; cx, cz, half = C.AREAS[a]
    fig, axs = plt.subplots(1, 2, figsize=(18, 9))
    dd_ = np.where(paved, Hs - dem, np.nan)
    im = axs[0].imshow(np.clip(dd_, -1, 12), extent=ext, cmap='magma', vmin=-1, vmax=12); plt.colorbar(im, ax=axs[0], shrink=.6, label='TOP - DEM (m)')
    axs[0].set_title(f'Area {a}: TOP (2017 points) minus bare-earth DEM over the pavement', fontsize=10)
    show = np.zeros(M.shape + (4,)); show[paved & ~deck] = (.55, .55, .58, 1); show[deck] = (1, .45, 0, 1); show[paved & ~np.isfinite(road)] = (1, 0, 1, 1)
    hb = np.zeros(M.shape + (4,)); hb[band & ~paved] = (.85, .85, .85, 1)
    axs[1].imshow(hb, extent=ext); axs[1].imshow(show, extent=ext)
    axs[1].set_title(f'Area {a}: DECK MASK (orange: TOP > DEM + {DECK_H:.0f} m, or deck-class points; grey: ground pavement; light: rest of the road band)', fontsize=10)
    for ax in axs:
        for w in C.osm_ways(a):
            ax.plot(w['x'], w['z'], '-', lw=.5, color='b' if w['tags'].get('highway') else 'm', alpha=.7)
        ax.set_xlim(ext[0], ext[1]); ax.set_ylim(ext[2], ext[3])
    fig.tight_layout(); fig.savefig(C.OUT / f's2b_{a}_deck.png', dpi=95); plt.close(fig)
    secs = S2.SECTIONS[a]; fig, axs = plt.subplots(len(secs), 1, figsize=(12, 3.8 * len(secs)))
    for ax, (nm, cx_, cz_) in zip(np.atleast_1d(axs), secs):
        p0, p1 = S2.section_line(a, nm, cx_, cz_, None); dv = p1 - p0; L = np.hypot(*dv); dv = dv / L; nv = np.array([-dv[1], dv[0]])
        u = (X - p0[0]) * dv[0] + (Z - p0[1]) * dv[1]; v = (X - p0[0]) * nv[0] + (Z - p0[1]) * nv[1]; m = (u >= 0) & (u <= L) & (np.abs(v) <= 0.5)
        for cl, col, lab in ((1, '#c8c8c8', '2017 unclassified'), (2, '#2a7', '2017 ground'), (17, '#e70', '2017 bridge deck')):
            q = m & (K == cl); ax.scatter(u[q], Y[q], s=3, c=col, label=lab)
        ss = np.arange(0, L, 0.25); sx, sz = p0[0] + dv[0] * ss, p0[1] + dv[1] * ss; ii, jj = g.ij(sx, sz); ii = np.clip(ii.astype(int), 0, g.nx - 1); jj = np.clip(jj.astype(int), 0, g.nz - 1)
        demhi = F.dem_profile_fn(a)(sx, sz)
        ax.plot(ss, demhi, '-', color='#063', lw=1, label='2017 DEM (1 ft)')
        ax.plot(ss, np.where(paved[jj, ii], road[jj, ii], np.nan), 'k-', lw=2, label='ROAD (2017)')
        ax.plot(ss, np.where(paved[jj, ii], old['Hs'][jj, ii], np.nan), '--', color='#c00', lw=1, label='2013-14 surface (stage 2)')
        lo = np.nanmin(demhi) - 1.5
        ax.fill_between(ss, lo, lo + 0.5, where=deck[jj, ii], color='orange', step='mid', label='deck mask')
        ax.fill_between(ss, lo + 0.5, lo + 0.9, where=M[jj, ii] == 1, color='#555', step='mid', label='roadbed')
        ax.set_title(f'{nm}: ({p0[0]:.0f},{p0[1]:.0f}) -> ({p1[0]:.0f},{p1[1]:.0f}); points within 0.5 m', fontsize=9); ax.grid(alpha=.3); ax.set_ylabel('m NAVD88')
    np.atleast_1d(axs)[0].legend(fontsize=6, ncol=4); fig.tight_layout(); fig.savefig(C.OUT / f's2b_{a}_xs.png', dpi=105); plt.close(fig)
    np.savez_compressed(C.OUT / f's2b_{a}.npz', road=road.astype(np.float32), top=Hs.astype(np.float32), dem=dem.astype(np.float32), deck=deck, M=M, x0=g.x0, z0=g.z0, res=g.res)
    (C.OUT / f's2b_{a}.json').write_text(json.dumps(st, indent=1)); print(json.dumps(st))

if __name__ == '__main__':
    for a in (sys.argv[1:] or ['A', 'B']): run(a)
