"""The rebuild's scope: ALL FIVE BOROUGHS (owner, 2026-12-13, later: "bake the rest too"; supersedes scope_baked.py's
"five boroughs inside today's baked area").

Scope = city.scope() (NYC Borough Boundaries with water areas, so bridges, piers and the river halves count as inside).
Today's baked area (kept as a record, not a limit) = the layout extent of the baked NYC map in git origin/main
assets/real/nyc/layout/index.json (chunks + ground + fallback lists, 500 m chunks; see scope_baked.py for the format).
The NEW GAME MAP AREA = the city outside that extent: chunks someone must later build ground, buildings, trees and layout for
(game-side work beyond the roads), reported separately with its land / water area, chunks, road length and (units.py) units.

Per road sample: sample_in_scope.npy (in the city) and sample_area.npy (0 outside the city, 1 inside today's baked area,
2 the new area).

Hand-over crossings are now at the city line only (Westchester, Nassau, New Jersey; many mid-river): every census road whose
5 m samples cross the city boundary, with its height, width and lanes at the edge and the source of each (as before).

Output: queue/scope.json (game-frame rings for the map: scope = the city, baked = today's baked area in the city, new_area,
extent, hi, osm_box, outside, handover), queue/scope_report.json + scope_report.txt, queue/handover.json,
queue/new_area.json (the new game map area's chunk list and sizes).
Run: <venv python> -I scope_city.py
"""
import json, pickle, sys, time, collections
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import box, LineString

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / 'surface'))
import city  # noqa: E402
from common import game2ll, ll2game  # noqa: E402
from scope_baked import extent_chunks, git_json, rings, CH  # noqa: E402

NET = city.ROOT / 'network'; OBS = city.ROOT / 'observed'; OUT = city.ROOT / 'queue'
NYC = ['Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island']
NEIGHBOUR = {'Bronx': 'Westchester', 'Queens': 'Nassau', 'Manhattan': 'New Jersey', 'Staten Island': 'New Jersey', 'Brooklyn': 'New Jersey'}
SRC = ['none', 'scan ground (centre)', 'scan ground (band)', 'DEM', 'scan deck (centre)', 'scan deck (band)']


def main():
    t0 = time.time(); OUT.mkdir(exist_ok=True)
    idx, files, ground, fb = extent_chunks(); allc = files | ground | fb
    ext = shapely.union_all([box(ix * CH, iz * CH, (ix + 1) * CH, (iz + 1) * CH) for ix, iz in allc]).buffer(0)
    meta = git_json('assets/real/nyc/meta.json'); Hh = meta['hi']
    hi = box(Hh['x0'], Hh['z0'], Hh['x0'] + Hh['size'], Hh['z0'] + Hh['size'])
    import osm_ext
    la, lo = [], []
    for e in osm_ext.elements('ways'):
        for q in (e.get('geometry') or [])[::3]: la.append(q['lat']); lo.append(q['lon'])
    ob = dict(lat_min=min(la), lat_max=max(la), lon_min=min(lo), lon_max=max(lo), note='the OSM network (cache + new-area extension)')
    city_w = city.scope(True); city_l = city.scope(False)
    scope = city_w; baked = city_w.intersection(ext).buffer(0); new_area = city_w.difference(ext).buffer(0)
    boros = {p['boroname']: g for g, p in city.shapes('borough_water')}; boros_l = {p['boroname']: g for g, p in city.shapes('borough')}
    print(f'extent {len(allc)} chunks {time.time() - t0:.1f}s', flush=True)

    from crosscheck import DRIVE_RW
    cs = [(g, p) for g, p in city.shapes('cscl') if p.get('rw_type') in DRIVE_RW]
    S = np.load(NET / 'samples.npz'); O = np.load(OBS / 'observed.npz')
    P = pickle.load(open(NET / 'levels.pkl', 'rb')); ways = P['ways']
    sx, sz = S['x'].astype(np.float64), S['z'].astype(np.float64); wl = O['wlen']; wi = O['wi']
    assert len(wl) == len(sx), 'observed.npz is not aligned with samples.npz: re-run observed.py'
    boro_s = np.array([w['boro'] for w in ways], object)[wi]
    in_ext = shapely.contains_xy(ext, sx, sz); in_hi = shapely.contains_xy(hi, sx, sz); in_city = shapely.contains_xy(city_w, sx, sz)
    bpoly = np.full(len(sx), '', object)
    for nm, g in boros.items():
        shapely.prepare(g); ii = np.flatnonzero(in_city & (bpoly == '')); bpoly[ii[shapely.contains_xy(g, sx[ii], sz[ii])]] = nm
    insc = in_city
    area = np.where(in_city, np.where(in_ext, 1, 2), 0).astype(np.int8)
    np.save(OUT / 'sample_in_scope.npy', insc); np.save(OUT / 'sample_area.npy', area)
    per = {}
    BC = {'1': 'Manhattan', '2': 'Bronx', '3': 'Brooklyn', '4': 'Queens', '5': 'Staten Island'}
    ck = collections.defaultdict(lambda: [0.0, 0.0])
    for g, p in cs:
        nm = BC.get(str(p.get('boroughcode')))
        if nm: ck[nm][0] += g.length; ck[nm][1] += g.difference(ext).length
    for nm in NYC:
        gl = boros_l[nm]; m = bpoly == nm
        per[nm] = dict(land_km2=round(gl.area / 1e6, 1), land_baked_km2=round(gl.intersection(ext).area / 1e6, 1), land_new_km2=round(gl.difference(ext).area / 1e6, 1),
                       land_in_hi_km2=round(gl.intersection(hi).area / 1e6, 1),
                       road_km=round(float(wl[m].sum()) / 1000, 1), road_km_baked=round(float(wl[m & (area == 1)].sum()) / 1000, 1),
                       road_km_new=round(float(wl[m & (area == 2)].sum()) / 1000, 1), road_km_outside_hi=round(float(wl[m & ~in_hi].sum()) / 1000, 1),
                       cscl_km=round(ck[nm][0] / 1000, 1), cscl_km_new=round(ck[nm][1] / 1000, 1))
    print(f'per borough {time.time() - t0:.1f}s', flush=True)

    # ---- the new game map area: chunks meeting the city outside the extent
    bx = city_w.bounds; newc = []
    for ix in range(int(np.floor(bx[0] / CH)), int(np.floor(bx[2] / CH)) + 1):
        for iz in range(int(np.floor(bx[1] / CH)), int(np.floor(bx[3] / CH)) + 1):
            if (ix, iz) in allc: continue
            b = box(ix * CH, iz * CH, (ix + 1) * CH, (iz + 1) * CH)
            if not city_w.intersects(b): continue
            la_ = city_l.intersection(b).area
            ci = np.flatnonzero((sx >= ix * CH) & (sx < (ix + 1) * CH) & (sz >= iz * CH) & (sz < (iz + 1) * CH) & in_city)
            newc.append(dict(ix=ix, iz=iz, land_m2=round(la_), road_m=round(float(wl[ci].sum()), 1)))
    nl = [c for c in newc if c['land_m2'] > 0]
    na = dict(definition='the five boroughs (water included) outside the layout extent of the baked NYC map (origin/main assets/real/nyc/layout/index.json); '
                         'chunk (ix, iz) covers x in [500 ix, 500 (ix + 1)), z likewise',
              km2_with_water=round(new_area.area / 1e6, 1), land_km2=round(city_l.difference(ext).area / 1e6, 1),
              chunks_meeting_city=len(newc), chunks_with_land=len(nl), chunks_with_road=sum(1 for c in newc if c['road_m'] > 0),
              road_km=round(float(wl[area == 2].sum()) / 1000, 1), by_borough={nm: dict(land_km2=per[nm]['land_new_km2'], road_km=per[nm]['road_km_new']) for nm in NYC},
              chunk_ix=[min(c['ix'] for c in newc), max(c['ix'] for c in newc)] if newc else None, chunk_iz=[min(c['iz'] for c in newc), max(c['iz'] for c in newc)] if newc else None,
              chunks=newc)
    json.dump(na, open(OUT / 'new_area.json', 'w'), indent=0)

    # ---- hand-over crossings at the city line
    road = S['road']; same = road[1:] == road[:-1]
    flip = np.flatnonzero(same & (insc[1:] != insc[:-1]))
    hgt, src, v = O['h'], O['src'], O['verdict']; dem = O['dem']
    cg = [g for g, _ in cs if g.geom_type == 'LineString']; cp = [p for g, p in cs if g.geom_type == 'LineString']
    ctree = shapely.STRtree(cg); shapely.prepare(city_l)
    H = []
    for i in flip:
        j = i if insc[i] else i + 1; k = i + 1 if j == i else i
        w = ways[wi[j]]
        hh = float(hgt[j]) if np.isfinite(hgt[j]) else (float(dem[j]) if np.isfinite(dem[j]) else None)
        hs = SRC[src[j]] if np.isfinite(hgt[j]) else ('DEM' if np.isfinite(dem[j]) else 'none (not seen, no DEM)')
        lanes = w['lanes']; ls = 'OSM lanes tag' if w['tags'].get('lanes') else 'rule (OSM class default)'
        width = round(2 * (lanes * 3.5 / 2 + 1.5), 1); ws = 'rule (lanes x 3.5 m + 3 m)'
        q = shapely.Point(sx[j], sz[j]); dv = np.array([sx[i + 1] - sx[i], sz[i + 1] - sz[i]]); dv /= max(np.hypot(*dv), 1e-6)
        best = None
        for c in ctree.query(q, predicate='dwithin', distance=15.0):
            cc = np.asarray(cg[c].coords); t = cc[-1] - cc[0]; t /= max(np.hypot(*t), 1e-6)
            if abs(float(t @ dv)) < 0.8: continue
            dd = cg[c].distance(q)
            if best is None or dd < best[0]: best = (dd, c)
        cscl = None
        if best:
            p = cp[best[1]]
            try: sw = float(p.get('streetwidth') or 0) * 0.3048
            except ValueError: sw = 0
            try: tl = int(float(p.get('number_travel_lanes') or 0))
            except ValueError: tl = 0
            cscl = dict(physicalid=p.get('physicalid'), streetwidth_m=round(sw, 1) if sw else None, travel_lanes=tl or None, dist_m=round(best[0], 1))
            if sw: width, ws = round(sw, 1), 'CSCL streetwidth'
            if tl and not w['tags'].get('lanes'): lanes, ls = tl, 'CSCL number_travel_lanes'
        lon, lat = game2ll(sx[j], sz[j]); bi = bpoly[j]
        H.append(dict(id=len(H), edge='city line', neighbour=NEIGHBOUR.get(bi, 'outside NYC'), road=int(road[j]), way=w['id'], name=w['name'], cls=w['cls'], boro_in=bi,
                      over_water=not bool(shapely.contains_xy(city_l, sx[j], sz[j])), x=round(float(sx[j]), 1), z=round(float(sz[j]), 1), lat=round(float(lat), 6), lon=round(float(lon), 6),
                      level=['ground', 'deck', 'under', 'tunnel'][S['cls'][j]], verdict=['no-data', 'seen-ground', 'seen-deck', 'hidden'][v[j]],
                      height_m=None if hh is None else round(hh, 2), height_src=hs, width_m=width, width_src=ws, lanes=lanes, lanes_src=ls,
                      oneway=bool(w['oneway']), dir=[round(float(dv[0]), 3), round(float(dv[1]), 3)], cscl=cscl, in_hi=bool(in_hi[j]), in_baked=bool(in_ext[j])))
    json.dump(H, open(OUT / 'handover.json', 'w'), indent=0)
    hc = collections.Counter((h['neighbour'], h['boro_in']) for h in H); hs_c = collections.Counter(h['height_src'] for h in H)
    print(f'hand-over {len(H)} {time.time() - t0:.1f}s', flush=True)
    json.dump(dict(scope=rings(scope), baked=rings(baked.simplify(2)), new_area=rings(new_area.simplify(2)), extent=rings(ext), hi=rings(hi),
                   outside=[], handover=[[h['x'], h['z'], h['id'], 1] for h in H]), open(OUT / 'scope.json', 'w'), separators=(',', ':'))
    rep = dict(definition='all five boroughs (NYC Borough Boundaries, water included); today\'s baked area (origin/main layout extent) kept as a record',
               extent=dict(chunks=len(allc), file_chunks=len(files), ground_chunks=len(ground), fallback_chunks=len(fb), km2=round(ext.area / 1e6, 1)),
               hi_square=dict(Hh, km2=round(hi.area / 1e6, 1)), osm_network_box=ob,
               city_land_km2=round(city_l.area / 1e6, 1), city_km2_with_water=round(city_w.area / 1e6, 1), city_land_baked_km2=round(city_l.intersection(ext).area / 1e6, 1),
               city_land_in_hi_km2=round(city_l.intersection(hi).area / 1e6, 1), per_borough=per,
               road_km=round(float(wl[insc].sum()) / 1000, 1), road_km_baked=round(float(wl[area == 1].sum()) / 1000, 1), road_km_new=round(float(wl[area == 2].sum()) / 1000, 1),
               road_km_outside_hi=round(float(wl[insc & ~in_hi].sum()) / 1000, 1),
               new_area={k: v_ for k, v_ in na.items() if k != 'chunks'},
               handover=dict(n=len(H), by_neighbour_borough={f'{a} | {b}': n for (a, b), n in sorted(hc.items())}, over_water=sum(1 for h in H if h['over_water']),
                             height_src=dict(hs_c), with_cscl=sum(1 for h in H if h['cscl']), lanes_from_tag=sum(1 for h in H if h['lanes_src'] == 'OSM lanes tag'),
                             levels=dict(collections.Counter(h['level'] for h in H))),
               seconds=round(time.time() - t0, 1))
    json.dump(rep, open(OUT / 'scope_report.json', 'w'), indent=1)
    L = ['Scope: ' + rep['definition'], '',
         f"city land {rep['city_land_km2']} km2 ({rep['city_km2_with_water']} km2 with water); of the land, inside today's baked area {rep['city_land_baked_km2']}, inside hi {rep['city_land_in_hi_km2']}",
         f"census road km in scope {rep['road_km']} (today's baked area {rep['road_km_baked']}, new area {rep['road_km_new']}; outside hi {rep['road_km_outside_hi']})", '',
         f"NEW GAME MAP AREA (city outside today's baked area): {na['land_km2']} km2 land, {na['km2_with_water']} km2 with water; {na['chunks_meeting_city']} chunks of 500 m meet the city "
         f"({na['chunks_with_land']} with land, {na['chunks_with_road']} with road); {na['road_km']} km of road", '',
         f"{'borough':15s} {'land km2':>9s} {'baked':>7s} {'new':>7s} {'in hi':>7s} | {'road km':>8s} {'baked':>7s} {'new':>7s} {'!hi':>7s} | {'CSCL km':>8s} {'new':>7s}"]
    for nm, r in per.items():
        L.append(f"{nm:15s} {r['land_km2']:9.1f} {r['land_baked_km2']:7.1f} {r['land_new_km2']:7.1f} {r['land_in_hi_km2']:7.1f} | {r['road_km']:8.1f} {r['road_km_baked']:7.1f} {r['road_km_new']:7.1f} "
                 f"{r['road_km_outside_hi']:7.1f} | {r['cscl_km']:8.1f} {r['cscl_km_new']:7.1f}")
    L += ['', f"hand-over crossings (city line only): {len(H)} ({rep['handover']['over_water']} over water / mid-river)"] + [f'  {k}: {n}' for k, n in rep['handover']['by_neighbour_borough'].items()] + \
         [f"  level at the edge: {rep['handover']['levels']}", f"  height source: {dict(hs_c)}",
          f"  width from CSCL: {rep['handover']['with_cscl']}; lanes from an OSM tag: {rep['handover']['lanes_from_tag']}"]
    (OUT / 'scope_report.txt').write_text('\n'.join(L) + '\n'); print('\n'.join(L))


if __name__ == '__main__':
    main()
