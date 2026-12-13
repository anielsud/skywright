"""Stage 0 check for the new game map area (scope_city.py): are the DEM and the city vectors there, by measurement.

  DEM: NOAA no-data 1.25 m cells on city land, city-wide and in the new area; components (8-connected, >= 1 cell), where they
       are (borough, the three named shores), and the road samples with no DEM (km, on land / over water), split by area
       and by state; what the checked ground does with them (ground_checked src).
  Vectors: features and length / area per layer inside the new area vs the whole city (a layer that stops at the old area's
       edge would show as a near-zero share there).
Output: queue/new_area_coverage.json. Run: <venv python> -I coverage_new.py
"""
import json, sys, time, collections
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import Polygon

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / 'surface'))
import city  # noqa: E402
from common import game2ll  # noqa: E402

OUT = city.ROOT / 'queue'
LAYERS = ['roadbed', 'sidewalk', 'median', 'curb', 'pavement_edge', 'transport_struct', 'railroad_struct', 'retaining_wall', 'cscl', 'bike']


def main():
    from scipy import ndimage
    import ground_checked as GC
    t0 = time.time()
    sc = json.load(open(OUT / 'scope.json'))
    new = shapely.union_all([Polygon(np.asarray(r).reshape(-1, 2)).buffer(0) for r in sc['new_area'] if len(r) >= 6]); shapely.prepare(new)
    land = city.scope(False); shapely.prepare(land)
    boros = [(p['boroname'], g) for g, p in city.shapes('borough')]
    rep = dict(note=__doc__.split('\n\n')[0])
    # ---- DEM no-data on land
    comps = []; tot = dict(city=0, new=0)
    for f in sorted((city.ROOT / 'dem').glob('t_*.npz')):
        i, j = map(int, f.stem.split('_')[1:]); hh = np.load(f)['h']
        nd = hh == -32768
        if not nd.any(): continue
        rr, cc = np.nonzero(nd); px = i * 2000 + (cc + 0.5) * 1.25; pz = j * 2000 + (rr + 0.5) * 1.25
        inl = shapely.contains_xy(land, px, pz)
        if not inl.any(): continue
        M = np.zeros(hh.shape, bool); M[rr[inl], cc[inl]] = True
        lab, n = ndimage.label(M, np.ones((3, 3)))
        sz = np.bincount(lab.ravel())[1:]; cen = ndimage.center_of_mass(M, lab, range(1, n + 1))
        for k in range(n):
            cz, cx = cen[k]; x, z = i * 2000 + (cx + 0.5) * 1.25, j * 2000 + (cz + 0.5) * 1.25
            a = float(sz[k]) * 1.5625; isn = bool(shapely.contains_xy(new, x, z))
            tot['city'] += a; tot['new'] += a * isn
            comps.append(dict(x=round(x), z=round(z), m2=round(a), new=isn))
    big = sorted([c for c in comps if c['m2'] >= 2000], key=lambda c: -c['m2'])
    for c in big:
        lon, lat = game2ll(c['x'], c['z']); c['lat'], c['lon'] = round(float(lat), 5), round(float(lon), 5)
        c['boro'] = next((nm for nm, g in boros if g.distance(shapely.Point(c['x'], c['z'])) < 200), None)
    rep['dem_nodata_land'] = dict(km2_city=round(tot['city'] / 1e6, 3), km2_new_area=round(tot['new'] / 1e6, 3), components=len(comps),
                                  components_ge_2000m2=len(big), largest=big[:30], note='1.25 m cells of the NOAA DEM with no value inside the land scope')
    # ---- road samples without DEM
    O = np.load(city.ROOT / 'observed' / 'observed.npz'); area = np.load(OUT / 'sample_area.npy'); wl = O['wlen']; dem = O['dem']
    S = np.load(city.ROOT / 'network' / 'samples.npz'); x, z = S['x'].astype(float), S['z'].astype(float)
    nd = ~np.isfinite(dem) & (area > 0); onl = np.zeros(len(x), bool); ii = np.flatnonzero(nd); onl[ii] = shapely.contains_xy(land, x[ii], z[ii])
    gc_h, gc_s = GC.checked_at(x[ii], z[ii]) if len(ii) else (np.zeros(0), np.zeros(0))
    filled = np.zeros(len(x), bool); filled[ii] = np.isfinite(gc_h)
    vv = O['verdict']
    rep['road_samples_without_dem'] = {nm: dict(km_on_land=round(float(wl[nd & onl & (area == a)].sum()) / 1000, 3), km_over_water=round(float(wl[nd & ~onl & (area == a)].sum()) / 1000, 3),
                                                km_on_land_measured_by_scan=round(float(wl[nd & onl & (area == a) & ((vv == 1) | (vv == 2))].sum()) / 1000, 3),
                                                km_on_land_filled_by_checked_ground=round(float(wl[nd & onl & (area == a) & filled].sum()) / 1000, 3))
                                       for a, nm in ((1, 'baked'), (2, 'new'))}
    # ---- vectors
    vec = {}
    for L in LAYERS:
        allf = [(g if g.is_valid else g.buffer(0), p) for g, p in city.shapes(L)]; n_all = n_new = 0; m_all = m_new = 0.0
        for g, _ in allf:
            mag = g.area if g.geom_type in ('Polygon', 'MultiPolygon') else g.length
            n_all += 1; m_all += mag
            if new.intersects(g):
                n_new += 1; m_new += (g.intersection(new).area if g.geom_type in ('Polygon', 'MultiPolygon') else g.intersection(new).length)
        vec[L] = dict(features=n_all, features_new_area=n_new, measure_city=round(m_all), measure_new_area=round(m_new), share_new=round(m_new / max(m_all, 1), 4),
                      unit='m2' if allf and allf[0][0].geom_type in ('Polygon', 'MultiPolygon') else 'm')
        print(L, vec[L], f'{time.time() - t0:.0f}s', flush=True)
    rep['vectors'] = vec
    rep['new_area_share_of_city_land'] = round(land.intersection(new).area / land.area, 4)
    rep['seconds'] = round(time.time() - t0)
    json.dump(rep, open(OUT / 'new_area_coverage.json', 'w'), indent=1)
    print(json.dumps({k: v for k, v in rep.items() if k != 'vectors'}, indent=1)[:4000])


if __name__ == '__main__':
    main()
