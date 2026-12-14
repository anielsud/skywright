"""Stage 4, step 4 (per tile, 3 processes): junction areas, arms, stop lines and continuations; lane lines inside the roadbed.

Junction nodes (3+ arms) are clustered: nodes sharing a city intersection piece, and nodes reached along an arm before that
arm leaves the junction. Polygon: the city's pieces (minus medians) where there are any; else the roadbed piece around the
nodes, inside the hull of the arms' mouth lines (+ 8 m), cut at every mouth line. Writes junctions.json, joins.json,
lanecheck.npz (per lane-line vertex: distance outside the roadbed, 0 inside; NaN where not tested).
"""
import sys, time, math, os, collections
from pathlib import Path
from multiprocessing import Pool
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pcommon import OUT, TILE, STATE, SRC, PARK_W, BIKE_W, tile_of, tile_box, polys, load_json, dump_json, savez

STOP_SETBACK = 1.0
G = {}


def init():
    d = np.load(OUT / 'stations.npz')
    for k in ('x', 'z', 'tx', 'tz', 's', 'road', 'cL', 'cR', 'state', 'src', 'lane_w', 'sh_l', 'sh_r', 'stretch', 'level', 'inter', 'park_w', 'buffer',
              'n_fwd', 'n_bwd', 'park_r', 'park_l', 'margin_r', 'split', 'mdL', 'mdR'):
        G[k] = d[k]
    G['roads'] = load_json(OUT / 'roads.json')
    G['stretches'] = [st for r in G['roads'] for st in r['stretches']]
    L = np.load(OUT / 'lines.npz')
    G['lines'] = {k: L[k] for k in L.files}
    G['xo'] = np.argsort(G['x'], kind='stable'); G['xs'] = G['x'][G['xo']]
    n = G['lines']['i1'] - G['lines']['i0']; li = np.repeat(np.arange(len(n)), n)
    G['vrow'] = G['lines']['i0'][li] + (np.arange(len(li)) - G['lines']['off_start'][li])
    ti, tj = tile_of(G['x'][G['vrow']], G['z'][G['vrow']]); G['vtile'] = ti * 100000 + tj


def find(par, a):
    while par[a] != a:
        par[a] = par[par[a]]; a = par[a]
    return a


def station_at(road, s):
    r = G['roads'][road]; i0, i1 = r['i0'], r['i1']
    k = int(np.clip(np.searchsorted(G['s'][i0:i1], s), 0, i1 - i0 - 1)) + i0
    if k > i0 and abs(G['s'][k - 1] - s) < abs(G['s'][k] - s): k -= 1
    return k


def point_at(road, s):
    r = G['roads'][road]; i0, i1 = r['i0'], r['i1']; ss = G['s'][i0:i1]
    x = np.interp(s, ss, G['x'][i0:i1]); z = np.interp(s, ss, G['z'][i0:i1])
    k = station_at(road, s)
    return x, z, float(G['tx'][k]), float(G['tz'][k]), k


def lane_split(k):
    """offsets (from the OSM line) of the right kerb, the centre line and the left kerb at station k (usable lanes only),
    and the station's placed lanes (forward, backward)"""
    st = G['stretches'][G['stretch'][k]]
    R0 = G['cR'][k] + G['sh_r'][k]; L0 = G['cL'][k] - G['sh_l'][k]
    nf, nb = int(G['n_fwd'][k]), int(G['n_bwd'][k])
    if G['split'][k]: return float(R0), float((G['mdL'][k] + G['mdR'][k]) / 2), float(L0), st, nf, nb
    P = G['park_w'][k] if np.isfinite(G['park_w'][k]) else PARK_W
    c = R0 + G['park_r'][k] * P + G['margin_r'][k] + (BIKE_W[st['bike_r']] if st['bike_r'] else 0) + nf * G['lane_w'][k]
    return float(R0), float(c), float(L0), st, nf, nb


def cluster_tile(args):
    import shapely
    from shapely.geometry import Polygon, Point, LineString, MultiPoint
    from shapely.ops import unary_union
    (i, j), clusters = args
    t0 = time.time()
    bb = tile_box(i, j, 200)
    RB = polys('roadbed', bb); MED = polys('median', bb)
    med_u = unary_union([p for p, _, _ in MED]) if MED else Polygon()
    pieces = {f: p for p, pr, f in RB if pr.get('sub_code') == '350010'}
    rb_u = unary_union([p for p, _, _ in RB]) if RB else Polygon()
    cw = rb_u.difference(med_u) if not med_u.is_empty else rb_u
    parts = list(shapely.get_parts(cw)) if not cw.is_empty else []
    tree = shapely.STRtree(parts) if parts else None
    out = []; inside_rows = []
    for cl in clusters:
        nodes = cl['nodes']
        flags = []
        pids = sorted({p for n in nodes for p in n['pieces']})
        member = {n['node'] for n in nodes}
        poly = Polygon()
        if pids:
            pp = [pieces[p] for p in pids if p in pieces]
            poly = unary_union(pp).difference(med_u) if pp else Polygon()
            if not pp: flags.append('piece not in tile')
            # the kerb flare between a piece's edge and the arm's mouth joins the junction
            fl = []
            for n in nodes:
                for a in n['arms']:
                    if not a.get('flare_d') or a['refL'] is None or a['refR'] is None: continue
                    r = G['roads'][a['road']]; i0, i1 = r['i0'], r['i1']; ss = G['s'][i0:i1]
                    s0 = a['s_node'] + a['dir'] * max(a['piece_exit_d'] - 2.0, 0); s1 = a['s_node'] + a['dir'] * a['flare_d']
                    sq = np.linspace(min(s0, s1), max(s0, s1), 8)
                    ln = LineString(np.stack([np.interp(sq, ss, G['x'][i0:i1]), np.interp(sq, ss, G['z'][i0:i1])], 1))
                    if ln.length > 0.5: fl.append(ln.buffer(max(a['refL'], -a['refR']) + 4, cap_style='flat'))
            if fl and tree is not None and not poly.is_empty:
                near = tree.query(poly, predicate='intersects')
                comp = unary_union([parts[k] for k in near]) if len(near) else Polygon()
                poly = unary_union([poly, comp.intersection(unary_union(fl))])
        fb_nodes = [n for n in nodes if not n['pieces']]
        if fb_nodes:
            pts, cuts = [], []
            for n in fb_nodes:
                pts.append((n['x'], n['z']))
                for a in n['arms']:
                    if a['mouth_d'] is None: continue
                    x, z, tx, tz, k = point_at(a['road'], a['s_node'] + a['dir'] * a['mouth_d'])
                    nx, nz = tz, -tx
                    L, R = G['cL'][k], G['cR'][k]
                    if not (np.isfinite(L) and np.isfinite(R)): continue
                    pts += [(x + nx * L, z + nz * L), (x + nx * R, z + nz * R)]
                    dx, dz = tx * a['dir'], tz * a['dir']; hw = max(L, -R) + 8
                    cuts.append(Polygon([(x + nx * hw, z + nz * hw), (x - nx * hw, z - nz * hw),
                                         (x - nx * hw + dx * 80, z - nz * hw + dz * 80), (x + nx * hw + dx * 80, z + nz * hw + dz * 80)]))
            hull = MultiPoint(pts).convex_hull.buffer(8)
            near = []
            if tree is not None:
                q = tree.query(shapely.points(np.array([(n['x'], n['z']) for n in fb_nodes])), predicate='dwithin', distance=2.0)
                near = sorted(set(q[1].tolist()))
            if not near: flags.append('node off the roadbed')
            else:
                g = unary_union([parts[k] for k in near]).intersection(hull)
                if cuts: g = g.difference(unary_union(cuts))
                # keep the pieces that touch a node
                gp = [p for p in shapely.get_parts(g) if any(p.distance(Point(n['x'], n['z'])) < 2.5 for n in fb_nodes)]
                g = unary_union(gp) if gp else Polygon()
                poly = unary_union([poly, g]) if not poly.is_empty else g
        gp = [p for p in shapely.get_parts(poly) if p.geom_type in ('Polygon', 'MultiPolygon')] if not poly.is_empty else []
        poly = shapely.make_valid(unary_union(gp)) if gp else Polygon()
        if poly.geom_type not in ('Polygon', 'MultiPolygon'):
            poly = unary_union([p for p in shapely.get_parts(poly) if p.geom_type == 'Polygon']) if not poly.is_empty else Polygon()
        if poly.is_empty: flags.append('polygon empty')
        # ---- arms leaving the cluster
        arms = []
        for n in nodes:
            for a in n['arms']:
                r = G['roads'][a['road']]
                internal = False
                for nn, ns in zip(cl['road_nodes'][str(a['road'])]['nodes'], cl['road_nodes'][str(a['road'])]['node_s']):
                    d = (ns - a['s_node']) * a['dir']
                    lim = (a['piece_exit_d'] if n['pieces'] else a['mouth_d']) or 15.0
                    if nn in member and nn != n['node'] and 0 < d <= lim + 2.5: internal = True
                if internal: continue
                # exit: the first station along the arm outside the polygon (refined on the boundary)
                i0, i1 = r['i0'], r['i1']; ss = G['s'][i0:i1]
                d = (ss - a['s_node']) * a['dir']
                sel = np.nonzero(d >= 0)[0]; sel = sel[np.argsort(d[sel])] + i0
                exit_d = None
                if not poly.is_empty and len(sel):
                    ins = shapely.contains_xy(poly, G['x'][sel], G['z'][sel])
                    k = np.argmax(~ins) if (~ins).any() else None
                    if k is not None and k > 0:
                        seg = LineString([(G['x'][sel[k - 1]], G['z'][sel[k - 1]]), (G['x'][sel[k]], G['z'][sel[k]])])
                        hit = seg.intersection(poly.boundary)
                        dd = (G['s'][sel[k]] - a['s_node']) * a['dir']
                        if hit is not None and not hit.is_empty:
                            hp = shapely.get_coordinates(hit)[0]
                            dd = (G['s'][sel[k - 1]] - a['s_node']) * a['dir'] + math.hypot(hp[0] - G['x'][sel[k - 1]], hp[1] - G['z'][sel[k - 1]])
                        exit_d = float(dd)
                    elif k == 0: exit_d = 0.0
                if exit_d is None and not n['pieces']: exit_d = a['mouth_d']
                arm = dict(node=n['node'], road=a['road'], key=r['key'], name=r['name'], ref=r['ref'], cls=r['cls'], dir=a['dir'],
                           s_node=a['s_node'], exit_d=None if exit_d is None else round(exit_d, 2),
                           mouth_d=a['mouth_d'], piece_exit_d=a['piece_exit_d'])
                if exit_d is None or a['s_node'] + a['dir'] * exit_d < 0 or a['s_node'] + a['dir'] * exit_d > r['length']:
                    arm['flag'] = 'no exit (arm ends inside the junction)' if exit_d is not None else 'mouth not found'
                    arms.append(arm); continue
                s_stop = a['s_node'] + a['dir'] * (exit_d + STOP_SETBACK)
                s_stop = min(max(s_stop, 0), r['length'])
                x, z, tx, tz, k = point_at(a['road'], s_stop)
                # the stop line goes on the first station at or beyond the stop point that has edges (at most 4 stations out)
                for q in range(5):
                    kk = k + q * a['dir']
                    if not (r['i0'] <= kk < r['i1']): break
                    if (G['s'][kk] - s_stop) * a['dir'] >= -0.01 and G['state'][kk] != STATE['junction'] and np.isfinite(G['cL'][kk]):
                        k = kk; s_stop = float(G['s'][kk]); x, z = float(G['x'][kk]), float(G['z'][kk]); tx, tz = float(G['tx'][kk]), float(G['tz'][kk]); break
                nx, nz = tz, -tx
                arm['heading'] = [round(tx * a['dir'], 3), round(tz * a['dir'], 3)]
                if G['state'][k] == STATE['junction'] or not np.isfinite(G['cL'][k]):
                    arm['flag'] = 'stop station has no edges'; arms.append(arm); continue
                R0, c, L0, st, s_nf, s_nb = lane_split(k)
                arm['way'] = st['way']
                n_in = s_nb if a['dir'] > 0 else s_nf
                n_out = s_nf if a['dir'] > 0 else s_nb
                arm['lanes_in'], arm['lanes_out'] = n_in, n_out
                arm['width'] = round(float(G['cL'][k] - G['cR'][k]), 2)
                if n_in:
                    if s_nf + s_nb == 1 or not (s_nf and s_nb): o0, o1 = R0, L0
                    elif a['dir'] > 0: o0, o1 = c, L0
                    else: o0, o1 = R0, c
                    arm['stop'] = [[round(x + nx * o0, 2), round(z + nz * o0, 2)], [round(x + nx * o1, 2), round(z + nz * o1, 2)]]
                    arm['s_stop'] = round(s_stop, 2)
                arms.append(arm)
        # ---- continuations: same name/ref (<= 60 deg), else straightest (<= 35 deg); one-way flow respected
        cands = []
        for p in range(len(arms)):
            for q in range(p + 1, len(arms)):
                A, Bq = arms[p], arms[q]
                if 'heading' not in A or 'heading' not in Bq or A['road'] == Bq['road'] and A['dir'] == Bq['dir']: continue
                dev = math.degrees(math.acos(max(-1, min(1, -(A['heading'][0] * Bq['heading'][0] + A['heading'][1] * Bq['heading'][1])))))
                flow = (A.get('lanes_in', 0) and Bq.get('lanes_out', 0)) or (A.get('lanes_out', 0) and Bq.get('lanes_in', 0))
                if not flow: continue
                same = (A['name'] and A['name'].lower() == Bq['name'].lower()) or bool(set(filter(None, A['ref'].split(';'))) & set(filter(None, Bq['ref'].split(';'))))
                if A['road'] == Bq['road']: same = True
                tier, lim = (0, 60) if same else (1, 35)
                if dev <= lim: cands.append((tier, dev, p, q))
        cands.sort()
        used, cont = set(), []
        for tier, dev, p, q in cands:
            if p in used or q in used: continue
            used |= {p, q}; cont.append([p, q, 'same name/ref' if tier == 0 else 'straightest', round(dev, 1)])
        if any(a.get('flag') for a in arms): flags.append('arm without stop line')
        if any(n.get('min_angle') is not None and n['min_angle'] < 20 and not n['pieces'] for n in nodes):
            flags.append('shallow-angle merge or diverge (gore)')
        poly_c = [] if poly.is_empty else [[np.round(np.asarray(rg.coords), 2).tolist() for rg in [pg.exterior, *pg.interiors]]
                                           for pg in shapely.get_parts(poly) if pg.geom_type == 'Polygon']
        if not poly.is_empty:
            b0 = poly.bounds
            xs0, xs1 = np.searchsorted(G['xs'], b0[0] - 1), np.searchsorted(G['xs'], b0[2] + 1)
            cr = G['xo'][xs0:xs1]
            cr = cr[(G['z'][cr] > b0[1] - 1) & (G['z'][cr] < b0[3] + 1) & (G['level'][cr] <= 1)]
            if len(cr):
                inside_rows.append(cr[shapely.contains_xy(poly, G['x'][cr], G['z'][cr])])
        out.append(dict(id=cl['id'], nodes=[dict(node_ll=n['ll'], x=n['x'], z=n['z']) for n in nodes],
                        source=('city intersection piece' if pids and not fb_nodes else 'edge geometry' if not pids else 'mixed'),
                        pieces=pids, area=round(poly.area, 1), polygon=poly_c, arms=arms, continues=cont, flags=flags))
    # ---- lane-line vertices whose station is in this tile: distance outside roadbed minus median
    L = G['lines']; vr = G['vrow']
    vi = np.nonzero(G['vtile'] == (i, j)[0] * 100000 + (i, j)[1])[0]
    rows = vr[vi]; off = L['off'][vi]
    ok = np.isfinite(off) & np.isin(G['src'][rows], [SRC['roadbed'], SRC['roadbed_shared']]) & (G['level'][rows] <= 1)
    d = np.full(len(vi), np.nan, np.float32)
    if ok.any() and not cw.is_empty:
        x = G['x'][rows[ok]] + G['tz'][rows[ok]] * off[ok]; z = G['z'][rows[ok]] - G['tx'][rows[ok]] * off[ok]
        ins = shapely.contains_xy(cw, x, z); dd = np.zeros(len(x))
        if (~ins).any(): dd[~ins] = shapely.distance(cw, shapely.points(x[~ins], z[~ins]))
        d[ok] = dd
    res_idx, res_d = [vi], [d]
    print(f'tile {i},{j}: {len(clusters)} junctions, {time.time() - t0:.1f}s', flush=True)
    return out, (np.concatenate(res_idx) if res_idx else np.zeros(0, int)), (np.concatenate(res_d) if res_d else np.zeros(0, np.float32)), \
        (np.concatenate(inside_rows) if inside_rows else np.zeros(0, int))


def main():
    t0 = time.time()
    A = load_json(OUT / 'arms.json')['nodes']
    rn = load_json(OUT / 'road_nodes.json')
    nodes = {n['node']: n for n in A}
    for n in A:
        r = rn[str(n['arms'][0]['road'])]
        k = r['nodes'].index(n['node']); n['ll'] = r['node_ll'][k]
    ids = list(nodes); par = {n: n for n in ids}
    piece_owner = {}
    for n in A:
        for p in n['pieces']:
            if p in piece_owner: par[find(par, n['node'])] = find(par, piece_owner[p])
            else: piece_owner[p] = n['node']
    for n in A:
        for a in n['arms']:
            lim = (a['piece_exit_d'] if n['pieces'] else a['mouth_d'])
            lim = 15.0 if lim is None else lim     # no settled mouth: cluster only very close nodes
            r = rn[str(a['road'])]
            for nn, ns in zip(r['nodes'], r['node_s']):
                d = (ns - a['s_node']) * a['dir']
                if nn != n['node'] and nn in nodes and 0 < d <= lim + 2.5:
                    par[find(par, n['node'])] = find(par, nn)
    groups = collections.defaultdict(list)
    for n in ids: groups[find(par, n)].append(nodes[n])
    clusters = []
    for k, (root, ns) in enumerate(sorted(groups.items())):
        roads_ = {str(a['road']) for n in ns for a in n['arms']}
        clusters.append(dict(id=k, nodes=ns, road_nodes={r: rn[r] for r in roads_}))
    bytile = collections.defaultdict(list)
    for c in clusters:
        ti, tj = tile_of(c['nodes'][0]['x'], c['nodes'][0]['z']); bytile[(int(ti), int(tj))].append(c)
    d = np.load(OUT / 'stations.npz'); ti, tj = tile_of(d['x'], d['z'])
    alltiles = set(zip(ti.tolist(), tj.tolist())) | set(bytile)
    jobs = sorted(((t, bytile.get(t, [])) for t in alltiles), key=lambda x: -len(x[1]))
    L = np.load(OUT / 'lines.npz'); outside = np.full(len(L['off']), np.nan, np.float32)
    juncs = []
    with Pool(int(os.environ.get('PLAN_PROCS', 3)), initializer=init) as pool:
        inside = []
        for out, idx, dd, ins in pool.imap_unordered(cluster_tile, jobs):
            juncs += out; outside[idx] = dd; inside.append(ins)
    # every ground station inside a junction polygon is a junction station: no edges, no lane lines there
    ins = np.unique(np.concatenate(inside)) if inside else np.zeros(0, int)
    D = dict(np.load(OUT / 'stations.npz'))
    newj = ins[D['state'][ins] != STATE['junction']]
    D['state'][newj] = STATE['junction']
    for k in ('eL', 'eR', 'cL', 'cR', 'lane_w', 'lane_even'): D[k][newj] = np.nan
    D['buffer'][newj] = 0
    savez(OUT / 'stations.npz', **D)
    Lw = dict(np.load(OUT / 'lines.npz'))
    n_ = Lw['i1'] - Lw['i0']; li_ = np.repeat(np.arange(len(n_)), n_); vrow = Lw['i0'][li_] + (np.arange(len(li_)) - Lw['off_start'][li_])
    vj = np.isin(vrow, newj)
    Lw['off'][vj] = np.nan; outside[vj] = np.nan
    savez(OUT / 'lines.npz', **Lw)
    print(f'{len(newj)} more stations inside junction polygons marked junction')
    juncs.sort(key=lambda c: c['id'])
    dump_json(juncs, OUT / 'junctions.json')
    savez(OUT / 'lanecheck.npz', outside=outside)
    # plain joins: nodes where exactly two road ends meet
    roads = load_json(OUT / 'roads.json')
    ends = collections.defaultdict(list)
    for r in roads:
        nn = rn[str(r['row'])]
        for p in (0, -1):
            ends[nn['nodes'][p]].append((r['row'], 'start' if p == 0 else 'end'))
    mids = collections.Counter()
    for r in roads:
        for nd in rn[str(r['row'])]['nodes'][1:-1]: mids[nd] += 1
    joins = []
    for nd, es in ends.items():
        if len(es) != 2 or mids[nd] or nd in nodes: continue
        (ra, pa), (rb, pb) = es
        pa_ = roads[ra]['stretches'][0 if pa == 'start' else -1]['pieces']; pb_ = roads[rb]['stretches'][0 if pb == 'start' else -1]['pieces']
        sa = pa_[0 if pa == 'start' else -1]; sb = pb_[0 if pb == 'start' else -1]
        la = (sa['n_fwd'] + sa['n_bwd']); lb = (sb['n_fwd'] + sb['n_bwd'])
        k = rn[str(ra)]['nodes'].index(nd)
        joins.append(dict(node_ll=rn[str(ra)]['node_ll'][k], a=roads[ra]['key'], a_end=pa, b=roads[rb]['key'], b_end=pb,
                          lanes=[la, lb], lines_continue=True, lane_change=la != lb))
    dump_json(joins, OUT / 'joins.json')
    print(f'junctions: {len(juncs)} clusters from {len(A)} nodes, {len(joins)} plain joins, {time.time() - t0:.0f}s')


if __name__ == '__main__':
    main()
