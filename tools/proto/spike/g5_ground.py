#!/usr/bin/env python3
"""Spike, stage 5 (ground surface), area B: open ground straight from the sources, no road model.

  g5_ground.py B   -> OUT/spike_B_g5.npz, OUT/spike_B_g5.json

Kinds from the city's 2022 planimetric polygons (median > roadbed > sidewalk where they overlap); heights from the 2017
bare-earth DEM (1 m, B_band.npz), smoothed within each kind (Gaussian, sigma 1 m, normalised inside the kind so a kerb
isn't smeared). The DEM only exists in the road band; a kind cell with no DEM takes its kind's nearest (stage 8, Field).
Bridges: excluded (today's game keeps its deck and the ground under it): the city's transport structures plus OSM
bridge=yes ways buffered 9 m. The hole is limited to the per-place switch's box (roads.json surface.areas).
"""
import sys, json
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'surface'))
import common as C
import shapely
from shapely.geometry import Polygon, LineString, box as sbox
from shapely.ops import unary_union
from scipy import ndimage

BRIDGE_PAD = 9.0  # m either side of an OSM bridge way (crude: CVE roadbed ~13 m + sidewalks)
KERB = 0.12       # m: the least step from roadbed up to a sidewalk or median (a rule: the 1 m DEM has no kerb)

def polys(a, layer):
    out = []
    for f in C.fetch_layer(layer, a)['features']:
        for _, rs in C.rings(f['geometry']):
            try:
                p = Polygon(rs[0], rs[1:]).buffer(0)
                if not p.is_empty: out.append(p)
            except Exception: pass
    return out

def raster(g, x0, z0, nx, nz):
    """cells (1 m) whose centre is in g"""
    JJ, II = np.mgrid[0:nz, 0:nx]
    return shapely.contains_xy(g, x0 + II + 0.5, z0 + JJ + 0.5) if not g.is_empty else np.zeros((nz, nx), bool)

def smooth_in(H, sel, sigma=1.0):
    A = np.where(sel & np.isfinite(H), H, np.nan); w = np.isfinite(A).astype(float); v = np.where(w > 0, A, 0.0)
    s = ndimage.gaussian_filter(v, sigma); ws = ndimage.gaussian_filter(w, sigma)
    return np.where(w > 0, s / np.maximum(ws, 1e-9), np.nan).astype(np.float32)

def main(a):
    rj = json.loads((C.REPO / 'assets/real/nyc/roads.json').read_text())['surface']
    sw_box = next(x for x in rj['areas'] if x['id'] == a)['box']
    d = np.load(C.CACHE / f'2017/{a}_band.npz'); dem = d['dem'].astype(float); x0, z0 = float(d['x0']), float(d['z0']); nz, nx = dem.shape
    clip = sbox(*sw_box)
    RB0, SW0, MD0 = (unary_union(polys(a, L)) for L in ('roadbed', 'sidewalk', 'median'))
    ts = polys(a, 'transport_struct')
    osm = [w for w in C.osm_ways(a) if 'highway' in w['tags']]
    br_osm = [LineString(list(zip(w['x'], w['z']))).buffer(BRIDGE_PAD, cap_style=2) for w in osm if w['tags'].get('bridge') == 'yes']
    bridge = unary_union(ts + br_osm)
    st = {'overlap_rb_sw_m2': round(RB0.intersection(SW0).area, 1), 'overlap_rb_md_m2': round(RB0.intersection(MD0).area, 1), 'overlap_sw_md_m2': round(SW0.intersection(MD0).area, 1),
          'transport_struct': len(ts), 'osm_bridge_ways': len(br_osm),
          'ts_vs_osm_bridge_overlap_m2': round(unary_union(ts).intersection(unary_union(br_osm)).area, 1) if ts and br_osm else 0}
    # one coverage: median first (the city's medians lie inside its roadbed polygons: 592 m2 of B's 1,257 m2 of median overlap
    # roadbed, none of it inside the switch box), then roadbed, then sidewalk
    MD = MD0.intersection(clip).difference(bridge); RB = RB0.intersection(clip).difference(MD0).difference(bridge); SW = SW0.intersection(clip).difference(RB0).difference(MD0).difference(bridge)
    U = unary_union([RB, MD, SW])
    gaps = U.buffer(0.6, join_style=2).buffer(-0.6, join_style=2).difference(U)  # slivers between polygons narrower than 1.2 m
    st['slivers_m2'] = round(gaps.area, 1); st['slivers_n'] = len(getattr(gaps, 'geoms', [gaps]))
    M = np.zeros((nz, nx), np.uint8); M[raster(SW, x0, z0, nx, nz)] = 2; M[raster(MD, x0, z0, nx, nz)] = 3; M[raster(RB, x0, z0, nx, nz)] = 1
    BR = raster(bridge.buffer(1.0), x0, z0, nx, nz)
    F = {k: smooth_in(dem, M == v) for k, v in (('rb', 1), ('sw', 2), ('md', 3))}
    for k, v in (('rb', 1), ('sw', 2), ('md', 3)):
        sel = M == v; st[f'{k}_cells'] = int(sel.sum()); st[f'{k}_no_dem'] = int((sel & ~np.isfinite(dem)).sum())
        e = np.abs(F[k] - dem)[sel & np.isfinite(dem)]; st[f'{k}_smooth_vs_dem_p50_p99_m'] = [round(float(np.percentile(e, 50)), 3), round(float(np.percentile(e, 99)), 3)] if len(e) else None
    # kerb steps the DEM shows: roadbed cell next to a sidewalk cell
    sh = (M[:, :-1] == 1) & (M[:, 1:] == 2); dz = (F['sw'][:, 1:] - F['rb'][:, :-1])[sh]; dz = dz[np.isfinite(dz)]
    st['kerb_step_rb_to_sw_m_p10_p50_p90'] = [round(float(np.percentile(dz, q)), 3) for q in (10, 50, 90)] if len(dz) else None
    # the 1 m DEM blurs a 15 cm kerb to ~5 cm: a rule, not data. Each sidewalk/median cell at least KERB over its nearest
    # roadbed cell (a whole sidewalk lifted, not a ramp: they're 3-6 m wide and their back edge meets today's ground anyway)
    rbv = np.isfinite(F['rb'])
    if rbv.any():
        dist, (jj, ii) = ndimage.distance_transform_edt(~rbv, return_indices=True); rbn = F['rb'][jj, ii]
        for k in ('sw', 'md'):  # (only where it's about level with the roadbed, within 8 m: not a stair or a walk across the cut)
            dd = F[k] - rbn; lift = np.where(np.isfinite(F[k]) & (dd > -0.2) & (dist < 8), np.maximum(0.0, KERB - dd), 0.0); st[f'{k}_kerb_lift_m_p50_max'] = [round(float(np.median(lift[np.isfinite(F[k])])), 3) if np.isfinite(F[k]).any() else 0, round(float(lift.max()), 3)]
            F[k] = (F[k] + lift).astype(np.float32)
    out = C.OUT / f'spike_{a}_g5'
    np.savez_compressed(str(out) + '.npz', M=M, bridge=BR, dem=dem.astype(np.float32), rb=F['rb'], sw=F['sw'], md=F['md'], x0=x0, z0=z0)
    Path(str(out) + '_polys.json').write_text(json.dumps({'roadbed': shapely.to_wkt(RB, rounding_precision=2), 'sidewalk': shapely.to_wkt(SW, rounding_precision=2), 'median': shapely.to_wkt(MD, rounding_precision=2), 'bridge': shapely.to_wkt(bridge, rounding_precision=2), 'box': sw_box}))
    Path(str(out) + '.json').write_text(json.dumps(st, indent=1)); print(json.dumps(st, indent=1))

if __name__ == '__main__': main(sys.argv[1] if len(sys.argv) > 1 else 'B')
