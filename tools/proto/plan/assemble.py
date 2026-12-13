"""Stage 4, step 3: per road and station, the carriageway edges with their source; junction mouths; lanes and lane lines.

Reads stations_base.npz, sections.npz, sections_props.json, roads_base.json, ways.json, the snapshot's junctions.json.
Writes stations.npz, roads.json, lines.npz, arms.json (junction nodes and their arms, for junctions.py).
Rules: README.md.
"""
import sys, time, collections, math
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pcommon import (OUT, SNAP, STEP, STATE, SRC, SHARE, NO_PARK, PARK_W, BIKE_W, NOMINAL_LANE, LANE_MIN, LANE_MAX,
                     BIKE_LANE, F_SPIKE, F_SHARED_LINE_OUT, F_ON_MEDIAN, F_TWO_CW, load_json, dump_json, savez)

PARK_ON = {'lane', 'parallel', 'yes', 'street_side', 'diagonal', 'perpendicular', 'half_on_kerb', 'on_kerb', 'marked', 'on_street'}
PARK_OFF = {'no', 'no_parking', 'no_stopping', 'separate', 'fire_lane', 'none'}
STREET = {'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street'}
MOUTH_TOL, PAR_STEP, REF_D0, REF_D1, MOUTH_MAX, FLARE_MAX = 2.0, 0.2, 15.0, 60.0, 40.0, 15.0
MERGE_DEG, MERGE_MOUTH = 20.0, 20.0


def num(v):
    try:
        x = float(str(v).split(';')[0]); return x if x >= 0 else None
    except (TypeError, ValueError):
        return None


def mode(vals):
    vals = [v for v in vals if v is not None and v >= 0]
    return collections.Counter(vals).most_common(1)[0][0] if vals else None


def shift(a, k, fill=np.nan):
    o = np.full_like(a, fill)
    if k > 0: o[k:] = a[:-k]
    elif k < 0: o[:k] = a[-k:]
    else: o[:] = a
    return o


def main():
    t0 = time.time()
    B = dict(np.load(OUT / 'stations_base.npz'))
    S = dict(np.load(OUT / 'sections.npz'))
    props = load_json(OUT / 'sections_props.json')
    roads = load_json(OUT / 'roads_base.json')
    ways = load_json(OUT / 'ways.json')
    N = len(B['x'])
    road, lev = B['road'], B['level']
    wayid = B['way']
    cscl = {int(k): v for k, v in props['cscl'].items()}
    bike = {int(k): v for k, v in props['bike'].items()}
    same_prev = np.r_[False, road[1:] == road[:-1]]
    same_next = np.r_[road[:-1] == road[1:], False]
    flags = np.zeros(N, np.int32)

    # ---------- provisional travel lanes per station (for shared-roadbed weights): tags, CSCL, class default
    road_cls = np.array([r['cls'] for r in roads])
    wl = {}
    for k, w in ways.items():
        n = num(w['tags'].get('lanes'))
        wl[int(k)] = n
    lanes_prov = np.array([wl.get(abs(int(w))) or 0 for w in wayid], np.float32)
    lanes_prov = np.where(lanes_prov > 0, lanes_prov, np.where(np.char.endswith(road_cls[road].astype(str), '_link'), 1, 2)).astype(np.float32)

    # ---------- A: raw own interval
    eL = S['eL0'].astype(float); eR = S['eR0'].astype(float)
    mdL = np.full(N, np.nan); mdR = np.full(N, np.nan)      # median edges when one way spans a median
    oneway_road = np.array([r['oneway'] for r in roads])[road]
    pos = [S[f'pos{q}'].astype(float) for q in range(4)]; neg = [S[f'neg{q}'].astype(float) for q in range(4)]
    inside = S['inside']
    onmed = S['on_median']
    flags[onmed] |= F_ON_MEDIAN
    # a two-way way drawn on a median: both intervals, the median between
    m = onmed & ~oneway_road & np.isfinite(pos[1]) & np.isfinite(neg[1]) & (pos[0] - neg[0] < 25) & (pos[1] - neg[1] < 70)
    eL[m], eR[m], mdL[m], mdR[m] = pos[1][m], neg[1][m], pos[0][m], neg[0][m]; flags[m] |= F_TWO_CW
    # a two-way way on one side of a median whose other carriageway carries no other road: the street is both
    pt = np.stack([S[f'pt{q}'] for q in range(3)], 1).astype(float)
    for side in ('L', 'R'):
        if side == 'L':
            a0, a1 = pos[0], pos[1]; b1 = pos[2]
            gap, nxt = a1 - a0, b1 - a1
            far = b1; ok = inside & S['medL'] & ~oneway_road & (gap < 12) & (nxt >= 5) & (nxt < 25)
            occupied = np.any((pt > a1[:, None]) & (pt < b1[:, None]), 1)
            ok &= ~occupied
            mdL[ok], mdR[ok] = a1[ok], a0[ok]; eL[ok] = far[ok]
        else:
            a0, a1 = neg[0], neg[1]; b1 = neg[2]
            gap, nxt = a0 - a1, a1 - b1
            ok = inside & S['medR'] & ~oneway_road & (gap < 12) & (nxt >= 5) & (nxt < 25) & ~(flags & F_TWO_CW).astype(bool)
            occupied = np.any((pt < a1[:, None]) & (pt > b1[:, None]), 1)
            ok &= ~occupied
            mdL[ok], mdR[ok] = a0[ok], a1[ok]; eR[ok] = b1[ok]
        flags[ok] |= F_TWO_CW
    measured = np.isfinite(eL) & np.isfinite(eR)
    state = np.full(N, STATE['no_roadbed'], np.int8)
    state[measured] = STATE['measured']
    state[measured & ~inside & ~onmed] = STATE['off_line']
    src = np.full(N, -1, np.int8); src[measured] = SRC['roadbed']
    inter = S['inter']
    state[inter >= 0] = STATE['junction']
    struct = lev >= 2
    state[struct] = STATE['structure']
    rawL, rawR = eL.copy(), eR.copy()                      # what the cross-section measured (kept, also on structures)

    # ---------- B: shared roadbed, split in line order by lane count
    share = np.zeros(N, np.int8)
    pr = np.stack([S[f'pr{q}'] for q in range(3)], 1); ps = np.stack([S[f'ps{q}'] for q in range(3)], 1)
    pc = np.stack([S[f'pc{q}'] for q in range(3)], 1)
    psafe = np.where(ps >= 0, ps, 0)
    valid = (pr >= 0) & np.isfinite(pt) & (pt > eR[:, None] + 0.3) & (pt < eL[:, None] - 0.3)
    valid &= (inter[psafe] < 0) & (lev[psafe] <= 1) & (B['boro'][psafe] < 5)
    valid &= ((state == STATE['measured']) | (state == STATE['off_line']))[:, None]
    has = valid.any(1)
    T = np.concatenate([np.zeros((N, 1)), np.where(valid, pt, np.nan)], 1)
    Wt = np.concatenate([lanes_prov[:, None], np.where(valid, lanes_prov[psafe], 0)], 1)
    o = np.argsort(np.where(np.isfinite(T), T, 1e9), 1)
    Ts = np.take_along_axis(T, o, 1); Ws = np.take_along_axis(Wt, o, 1)
    own = np.argmax(o == 0, 1)
    cum = np.cumsum(Ws, 1); tot = cum[:, -1]
    c1 = np.take_along_axis(cum, own[:, None], 1)[:, 0]; c0 = c1 - lanes_prov
    Wd = eL - eR
    nR = eR + Wd * c0 / np.maximum(tot, 1e-9); nL = eR + Wd * c1 / np.maximum(tot, 1e-9)
    eR = np.where(has, nR, eR); eL = np.where(has, nL, eL)
    src[has] = SRC['roadbed_shared']
    flags[has & ((eR > 0.3) | (eL < -0.3))] |= F_SHARED_LINE_OUT
    # kind: from the nearest partner
    q0 = np.argmax(valid, 1)
    pcos = np.take_along_axis(pc, q0[:, None], 1)[:, 0]; prr = np.take_along_axis(pr, q0[:, None], 1)[:, 0]
    own_link = np.char.endswith(road_cls[road].astype(str), '_link')
    par_link = np.char.endswith(road_cls[np.where(prr >= 0, prr, 0)].astype(str), '_link')
    kind = np.where(pcos < 0, SHARE['opposite'], np.where(own_link | par_link, SHARE['added_lane'], SHARE['parallel']))
    share[has] = kind[has]

    # ---------- C: despike (a single station > 1 m off both neighbours, which agree within 0.5 m)
    okm = (state == STATE['measured']) | (state == STATE['off_line'])
    for e in (eL, eR):
        v = np.where(okm, e, np.nan)
        p = np.where(same_prev, shift(v, 1), np.nan); n_ = np.where(same_next, shift(v, -1), np.nan)
        sp = np.isfinite(v) & np.isfinite(p) & np.isfinite(n_) & (np.abs(p - n_) < 0.5) & (np.abs(v - (p + n_) / 2) > 1.0)
        e[sp] = (p[sp] + n_[sp]) / 2; flags[sp] |= F_SPIKE

    # ---------- D: junction mouths at nodes the city drew no intersection piece for (and at piece nodes, for agreement)
    J = load_json(SNAP / 'network/junctions.json')
    node_roads = collections.defaultdict(list)
    for r in roads:
        L = r['length']
        for nd, s in zip(r['nodes'], r['node_s']):
            node_roads[nd].append((r['row'], s, L))
    width = eL - eR
    arms_out = []
    jstate = np.zeros(N, bool)                  # stations inside an edge-geometry junction
    jnodes = []
    for j in J:
        nd = j['node']
        rs = node_roads.get(nd)
        if not rs: continue
        arms = []
        for row, s, L in rs:
            if s > 0.5: arms.append((row, s, -1))
            if s < L - 0.5: arms.append((row, s, 1))
        if len(arms) < 3: continue
        rec = dict(node=nd, x=j['x'], z=j['z'], ll=None, arms=[], pieces=[])
        for row, s, dirn in arms:
            r = roads[row]; i0, i1 = r['i0'], r['i1']
            ss = B['s'][i0:i1]; d = (ss - s) * dirn
            near = np.nonzero(np.abs(ss - s) <= STEP)[0] + i0
            rec['pieces'] += [int(v) for v in inter[near] if v >= 0]
            sel = np.nonzero((d > 0) & (d <= REF_D1 + 5))[0]
            sel = sel[np.argsort(d[sel])]
            rows = sel + i0; dd = d[sel]
            # other junction nodes on this arm within the search
            other = [ (ns - s) * dirn for ns, nn in zip(r['node_s'], r['nodes']) if nn != nd and 0 < (ns - s) * dirn <= MOUTH_MAX + 10]
            ok = ((state[rows] == STATE['measured']) | (state[rows] == STATE['off_line'])) & (src[rows] <= SRC['roadbed_shared'])
            ref = ok & (dd >= REF_D0) & (dd <= REF_D1)
            refL = np.median(eL[rows][ref]) if ref.sum() >= 3 else np.nan
            refR = np.median(eR[rows][ref]) if ref.sum() >= 3 else np.nan
            # parallel: both edges change < PAR_STEP per station, and are within MOUTH_TOL of the arm's own edges out there
            eLr, eRr = eL[rows], eR[rows]
            sl = np.r_[np.maximum(np.abs(np.diff(eLr)), np.abs(np.diff(eRr))), np.inf]
            sl = np.where(np.r_[np.diff(dd) < STEP * 1.5, False], sl, np.inf)
            good = ok & (sl < PAR_STEP) & (np.abs(eLr - refL) < MOUTH_TOL) & (np.abs(eRr - refR) < MOUTH_TOL)
            mouth = None
            for k in range(len(rows) - 2):
                if dd[k] > MOUTH_MAX: break
                if good[k] and good[k + 1] and good[k + 2]: mouth = float(dd[k]); break
            # first station outside a city piece
            out_piece = None
            for k in range(len(rows)):
                if inter[rows[k]] < 0: out_piece = float(dd[k]); break
                if dd[k] > MOUTH_MAX: break
            rec['arms'].append(dict(road=row, key=r['key'], s_node=round(s, 2), dir=dirn, mouth_d=mouth, piece_exit_d=out_piece,
                                    refL=None if not np.isfinite(refL) else round(float(refL), 2),
                                    refR=None if not np.isfinite(refR) else round(float(refR), 2),
                                    next_nodes=[round(float(v), 1) for v in other]))
        rec['pieces'] = sorted(set(rec['pieces']))
        # arm headings 10 m out; a shallow-angle merge or diverge (two arms < MERGE_DEG apart) has no settled mouth far out
        hd = []
        for a in rec['arms']:
            r = roads[a['road']]; i0, i1 = r['i0'], r['i1']; ss = B['s'][i0:i1]
            s1 = min(max(a['s_node'] + a['dir'] * 10.0, 0), r['length'])
            v = np.array([np.interp(s1, ss, B['x'][i0:i1]) - rec['x'], np.interp(s1, ss, B['z'][i0:i1]) - rec['z']])
            hd.append(v / max(np.hypot(*v), 1e-9))
        ang = [math.degrees(math.acos(float(np.clip(hd[p] @ hd[q], -1, 1)))) for p in range(len(hd)) for q in range(p + 1, len(hd))]
        rec['min_angle'] = round(min(ang), 1) if ang else None
        if not rec['pieces'] and rec['min_angle'] is not None and rec['min_angle'] < MERGE_DEG:
            for a in rec['arms']:
                if a['mouth_d'] is not None and a['mouth_d'] > MERGE_MOUTH: a['mouth_d'] = None
        jnodes.append(rec)
    # mark junction stations from the node to each arm's mouth: at nodes with no piece; at piece nodes, the kerb flare
    # left between the piece's edge and the mouth (at most FLARE_MAX beyond the piece)
    for rec in jnodes:
        for a in rec['arms']:
            if a['mouth_d'] is None: continue
            if rec['pieces']:
                pe = a['piece_exit_d']
                if pe is None or not (pe + 0.5 < a['mouth_d'] <= pe + FLARE_MAX): continue
                a['flare_d'] = a['mouth_d']
            r = roads[a['road']]; i0, i1 = r['i0'], r['i1']
            d = (B['s'][i0:i1] - a['s_node']) * a['dir']
            m = (d >= -0.01) & (d < a['mouth_d'] - 0.01)
            jstate[i0:i1][m] = True
    state[jstate & (state != STATE['structure'])] = STATE['junction']

    # ---------- E: fallback widths (gap interpolation, CSCL street width, class rule)
    jn = state == STATE['junction']
    eL[jn] = np.nan; eR[jn] = np.nan
    fb = (state == STATE['no_roadbed']) | (state == STATE['structure'])
    # interpolate short gaps (<= 4 stations) between measured stations on the same road
    good = (state == STATE['measured']) | (state == STATE['off_line'])
    for r in roads:
        i0, i1 = r['i0'], r['i1']
        g = good[i0:i1]; f = fb[i0:i1] & (state[i0:i1] == STATE['no_roadbed'])
        if not f.any() or g.sum() < 2: continue
        idx = np.nonzero(g)[0]
        k = 0; n = i1 - i0
        while k < n:
            if not f[k]: k += 1; continue
            e = k
            while e + 1 < n and f[e + 1]: e += 1
            if k > 0 and e + 1 < n and g[k - 1] and g[e + 1] and e - k + 1 <= 4:
                a, b = i0 + k - 1, i0 + e + 1
                for q in range(i0 + k, i0 + e + 1):
                    w = (q - a) / (b - a)
                    eL[q] = eL[a] + (eL[b] - eL[a]) * w; eR[q] = eR[a] + (eR[b] - eR[a]) * w
                src[i0 + k:i0 + e + 1] = SRC['interpolated']
            k = e + 1
    need = fb & ~(np.isfinite(eL) & np.isfinite(eR))
    cw = np.array([num(cscl.get(int(f), {}).get('streetwidth')) if f >= 0 and need[i] else None
                   for i, f in enumerate(S['cscl_fid'])], dtype=float)
    use = need & np.isfinite(cw) & (cw >= 8)
    eL[use] = cw[use] * 0.3048 / 2; eR[use] = -cw[use] * 0.3048 / 2; src[use] = SRC['cscl_width']
    need &= ~use

    # ---------- F: lanes per (road, way) stretch
    out_roads, lines_kind, lines_i0, lines_i1, lines_off, lines_road = [], [], [], [], [], []
    lanew = np.full(N, np.nan, np.float32)
    # class-rule widths need the lane count first: computed inside the stretch loop
    cL = np.full(N, np.nan); cR = np.full(N, np.nan)
    shL = S['shL'].astype(float); shR = S['shR'].astype(float)
    shL[~good] = 0; shR[~good] = 0
    stretch_id = np.full(N, -1, np.int32)
    lane_src_count = collections.Counter()
    nst = 0
    for r in roads:
        i0, i1 = r['i0'], r['i1']
        wv = wayid[i0:i1]
        bnd = np.r_[0, np.nonzero(wv[1:] != wv[:-1])[0] + 1, i1 - i0]
        r['stretches'] = []
        for a, b in zip(bnd[:-1], bnd[1:]):
            a += i0; b += i0
            sw = int(wv[a - i0]); w = ways[str(abs(sw))]; tg = w['tags']; fwd_trav = sw > 0
            cls = w['cls']
            rows = np.arange(a, b)
            # CSCL / bike for this stretch: the most common match
            cf = mode([int(v) for v in S['cscl_fid'][rows]])
            cp = cscl.get(cf, {}) if cf is not None else {}
            cdir = mode([int(v) for v in S['cscl_dir'][rows][S['cscl_fid'][rows] == cf]]) if cf is not None else None
            bf = mode([int(v) for v in S['bike_fid'][rows]])
            bp = bike.get(bf, {}) if bf is not None else {}
            bdir = mode([int(v) for v in S['bike_dir'][rows][S['bike_fid'][rows] == bf]]) if bf is not None else None
            # ---- one-way and direction (relative to the road's walking direction)
            ow_tag = tg.get('oneway')
            if w['oneway']:
                oneway, ow_src = True, 'osm' if ow_tag else 'osm (class default)'
                traffic = 1 if fwd_trav else -1   # stored way direction is the traffic direction
            elif ow_tag in ('no', 'false', '0') or cls.startswith('motorway') and False:
                oneway, ow_src, traffic = False, 'osm', 0
            elif ow_tag is None and cp.get('trafdir') in ('FT', 'TF') and cdir:
                oneway, ow_src = True, 'cscl'
                traffic = int(cdir) * (1 if cp['trafdir'] == 'FT' else -1)
            else:
                oneway, ow_src, traffic = False, 'osm' if ow_tag else 'default', 0
            # ---- travel lanes per direction (fwd = road walking direction)
            lf, lb = num(tg.get('lanes:forward')), num(tg.get('lanes:backward'))
            lt = num(tg.get('lanes'))
            if not fwd_trav: lf, lb = lb, lf
            n_f = n_b = None
            if oneway and lt:
                n_f, n_b = (lt, 0) if traffic > 0 else (0, lt); l_src = 'osm'
            elif not oneway and (lf or lb):
                n_f, n_b = lf or max(1, (lt or 2) - (lb or 0)), lb or max(1, (lt or 2) - (lf or 0)); l_src = 'osm'
            elif not oneway and lt:
                n_b = math.floor(lt / 2); n_f = lt - n_b; l_src = 'osm'
            elif num(cp.get('number_travel_lanes')):
                c = num(cp['number_travel_lanes']); l_src = 'cscl'
                if oneway: n_f, n_b = (c, 0) if traffic > 0 else (0, c)
                else: n_b = math.floor(c / 2); n_f = c - n_b
            else:
                l_src = 'rule'
            # ---- parking per side (right = road walking direction's right)
            def ptag(side):
                for k in (f'parking:{side}', f'parking:lane:{side}', 'parking:both', 'parking:lane:both'):
                    v = tg.get(k)
                    if v in PARK_ON: return 1
                    if v in PARK_OFF: return 0
                return None
            pr_, pl_ = ptag('right'), ptag('left')
            if not fwd_trav: pr_, pl_ = pl_, pr_
            if pr_ is not None or pl_ is not None:
                park = [pr_ or 0, pl_ or 0]; p_src = 'osm'
            elif num(cp.get('number_park_lanes')) is not None:
                c = int(num(cp['number_park_lanes'])); p_src = 'cscl' if c != 1 else 'cscl (side by rule)'
                park = [1, 1] if c >= 2 else ([1, 0] if c == 1 else [0, 0])
            else:
                park = None; p_src = 'rule'
            # ---- bike lanes per side
            def btype(v, side):
                if v in ('track',): return 'protected'
                if v in ('lane', 'opposite_lane'):
                    return 'buffered' if tg.get(f'cycleway:{side}:buffer') not in (None, 'no') else 'conventional'
                return None
            br = btype(tg.get('cycleway:right') or tg.get('cycleway:both'), 'right')
            bl = btype(tg.get('cycleway:left') or tg.get('cycleway:both'), 'left')
            if tg.get('cycleway') in ('lane', 'track') and not br and not bl:
                br = btype(tg['cycleway'], 'both')
                if not oneway: bl = br
            if not fwd_trav: br, bl = bl, br
            if br or bl: bikes = [br, bl]; b_src = 'osm'
            elif bp and bdir:
                ft = BIKE_LANE.get(bp.get('ft_facilit')); tf = BIKE_LANE.get(bp.get('tf_facilit'))
                # FT runs along the route's digitised direction; bdir = +1 when that is the road's direction
                along, against = (ft, tf) if bdir > 0 else (tf, ft)
                if oneway:
                    t_ = along or against
                    side = bp.get('bikedir')
                    sd = 1 if side == 'L' else 0
                    if side in ('L', 'R') and bdir < 0: sd = 1 - sd
                    bikes = [None, None]
                    if t_: bikes[sd] = t_
                else:
                    bikes = [along, against]
                b_src = 'dot' if any(bikes) else 'none'
            else:
                bikes = [None, None]; b_src = 'none'
            # ---- stretch width (median over its non-junction stations) and the width rule
            wv_ = eL[rows] - eR[rows]; ok = np.isfinite(wv_) & (state[rows] != STATE['junction'])
            shm = [float(np.median(shR[rows][ok])) if ok.any() else 0.0, float(np.median(shL[rows][ok])) if ok.any() else 0.0]
            Wm = float(np.median(wv_[ok])) if ok.any() else None
            fixed_b = sum(BIKE_W[x] for x in bikes if x)
            adj = []
            minf = 0 if (oneway and traffic < 0) else 1
            minb = 0 if oneway else 1
            if l_src == 'rule':
                if Wm is None:
                    tot = 2 if not oneway else 1
                    if cls.endswith('_link') or cls == 'living_street': tot = 1 if oneway else 2
                else:
                    pk = sum(park) if park else (2 if cls in STREET and Wm >= 2 * PARK_W + (2 if not oneway else 1) * 3.0 + fixed_b else 0)
                    tot = max(round((Wm - sum(shm) - pk * PARK_W - fixed_b) / NOMINAL_LANE), (1 if oneway else 2))
                if oneway: n_f, n_b = (tot, 0) if traffic > 0 else (0, tot)
                else: n_b = math.floor(tot / 2); n_f = tot - n_b
            n_f, n_b = int(n_f), int(n_b)
            if not oneway and n_f + n_b == 1: adj.append('two-way, one shared lane')
            if park is None:
                if cls in STREET and Wm is not None and Wm - sum(shm) - fixed_b - 2 * PARK_W >= (n_f + n_b) * 3.0: park = [1, 1]
                elif cls in STREET and Wm is not None and Wm - sum(shm) - fixed_b - PARK_W >= (n_f + n_b) * 3.0: park = [1, 0]
                else: park = [0, 0]
            # no-roadbed stretches: the class-rule width
            nl = n_f + n_b
            ruleW = nl * NOMINAL_LANE + sum(park) * PARK_W + fixed_b
            nd_ = need[rows]
            if nd_.any():
                eL[rows[nd_]] = ruleW / 2; eR[rows[nd_]] = -ruleW / 2; src[rows[nd_]] = SRC['class_rule']
                if Wm is None: Wm = ruleW
            if Wm is not None:
                def lw(): return (Wm - sum(shm) - sum(park) * PARK_W - fixed_b) / max(nl, 1)
                if lw() > LANE_MAX and p_src == 'rule' and cls in STREET:
                    for sd in (0, 1):
                        if lw() > LANE_MAX and not park[sd]: park[sd] = 1; adj.append('rule parking added')
                if lw() > LANE_MAX and l_src == 'rule':
                    k = math.ceil((Wm - sum(shm) - sum(park) * PARK_W - fixed_b) / LANE_MAX)
                    if oneway:
                        if traffic > 0: n_f = k
                        else: n_b = k
                    else: n_b = k // 2; n_f = k - n_b
                    nl = n_f + n_b; adj.append('rule lanes added')
                if lw() < LANE_MIN:
                    for sd in (1, 0):
                        if lw() < LANE_MIN and park[sd] and p_src == 'rule': park[sd] = 0; adj.append('rule parking dropped')
                    for sd in (1, 0):
                        if lw() < LANE_MIN and park[sd]: park[sd] = 0; adj.append(f'{p_src} parking dropped to fit')
                    if lw() < LANE_MIN and l_src == 'rule':
                        while lw() < LANE_MIN and (n_f > minf or n_b > minb):
                            if n_f >= n_b and n_f > minf: n_f -= 1
                            elif n_b > minb: n_b -= 1
                            else: break
                            nl = n_f + n_b
                        adj.append('rule lanes dropped')
            lane_src_count[l_src] += 1
            st = dict(way=sw, i0=int(a), i1=int(b), oneway=oneway, oneway_src=ow_src, n_fwd=n_f, n_bwd=n_b, lanes_src=l_src,
                      park_r=park[0], park_l=park[1], park_src=p_src, bike_r=bikes[0], bike_l=bikes[1], bike_src=b_src,
                      shoulder_r=round(shm[0], 2), shoulder_l=round(shm[1], 2), width_med=None if Wm is None else round(Wm, 2),
                      cscl=cp.get('physicalid'), adjust=adj)
            r['stretches'].append(st)
            stretch_id[a:b] = nst; nst += 1
        out_roads.append(r)

    # ---------- G: smooth edges for lanes (5 stations, within runs of non-junction stations of one road)
    run_ok = np.isfinite(eL) & (state != STATE['junction'])
    acc = np.zeros(N); accR = np.zeros(N); cnt = np.zeros(N)
    for k in range(-2, 3):
        vL = shift(np.where(run_ok, eL, np.nan), k); vR = shift(np.where(run_ok, eR, np.nan), k)
        rr = shift(road.astype(float), k, -1)
        # contiguity: every station between must be ok and on the same road
        okk = (rr == road) & np.isfinite(vL)
        for q in range(1, abs(k)):
            okk &= shift(run_ok.astype(float), int(math.copysign(q, k)), 0) > 0
        acc += np.where(okk, vL, 0); accR += np.where(okk, vR, 0); cnt += okk
    cL = np.where(run_ok, acc / np.maximum(cnt, 1), np.nan); cR = np.where(run_ok, accR / np.maximum(cnt, 1), np.nan)
    cL = np.minimum(cL, eL); cR = np.maximum(cR, eR)     # smoothing only ever narrows: lines never leave the measured edges
    cshL = np.where(run_ok, shL, 0); cshR = np.where(run_ok, shR, 0)

    # ---------- H: lane layout and lines per stretch, per station. Strips from the right kerb: parking, buffer, bike,
    # forward lanes | backward lanes, bike, buffer, parking. Parking strips stretch to 3.0 m or shrink to 2.0 m to keep
    # lanes inside 2.6-4.6 m; with a lane count from data, width still left over goes to a buffer (recorded, checked).
    # Where one two-way way spans a median, each direction is laid inside its own carriageway (no centre line).
    two = (flags & F_TWO_CW).astype(bool) & np.isfinite(mdL) & np.isfinite(mdR)
    lane_even = np.full(N, np.nan, np.float32); buf = np.zeros(N, np.float32); parkw = np.full(N, np.nan, np.float32)
    for r in out_roads:
        for st in r['stretches']:
            a, b = st['i0'], st['i1']; rows = np.arange(a, b)
            R0 = cR[rows] + cshR[rows]; L0 = cL[rows] - cshL[rows]
            nf, nb = st['n_fwd'], st['n_bwd']; n = max(nf + nb, 1)
            npk = st['park_r'] + st['park_l']
            bR = BIKE_W[st['bike_r']] if st['bike_r'] else 0.0; bL = BIKE_W[st['bike_l']] if st['bike_l'] else 0.0
            sp = two[rows] & (nf > 0) & (nb > 0)
            travel = L0 - R0 - bR - bL - npk * PARK_W
            lane_even[rows] = travel / n
            P = np.full(len(rows), PARK_W); Bf = np.zeros(len(rows))
            if npk:
                ex = (travel - n * LANE_MAX) / npk; P = P + np.clip(ex, 0, 0.6)
                sh = (travel - n * LANE_MIN) / npk; P = P + np.clip(sh, -0.4, 0)
            travel = L0 - R0 - bR - bL - npk * P
            if st['lanes_src'] != 'rule': Bf = np.maximum(travel - n * LANE_MAX, 0)
            travel = travel - Bf
            lw = travel / n
            BR, BL = (Bf / 2, Bf / 2) if (nf and nb) else ((Bf, np.zeros_like(Bf)) if nf else (np.zeros_like(Bf), Bf))
            # split layout (two carriageways): each side on its own, parking at nominal width, no buffer
            fR = st['park_r'] * PARK_W + bR; fL = st['park_l'] * PARK_W + bL
            lwR = (mdR[rows] - R0 - fR) / max(nf, 1); lwL = (L0 - mdL[rows] - fL) / max(nb, 1)
            P = np.where(sp, PARK_W, P); BR = np.where(sp, 0, BR); BL = np.where(sp, 0, BL)
            lwR = np.where(sp, lwR, lw); lwL = np.where(sp, lwL, lw)
            lanew[rows] = np.where(sp, np.minimum(lwR, lwL), lw); buf[rows] = BR + BL; parkw[rows] = P if npk else np.nan
            strips = []      # (kind, width per station, group R/L)
            if st['park_r']: strips.append(('parking', P, 'R'))
            if (BR > 0).any(): strips.append(('buffer', BR, 'R'))
            if st['bike_r']: strips.append(('bike', np.full(len(rows), bR), 'R'))
            strips += [('lane', lwR, 'R')] * nf + [('lane', lwL, 'L')] * nb
            if not nf and not nb: strips.append(('lane', lw, 'R'))
            if st['bike_l']: strips.append(('bike', np.full(len(rows), bL), 'L'))
            if (BL > 0).any(): strips.append(('buffer', BL, 'L'))
            if st['park_l']: strips.append(('parking', P, 'L'))
            off = R0.copy(); bounds, kinds = [], []
            for q, (kd, wq, g) in enumerate(strips):
                off = off + wq
                if q == len(strips) - 1: break
                nk, nw, ng = strips[q + 1]
                if g == 'R' and ng == 'L' and nf and nb:      # the boundary between the directions
                    k2 = 'centre'; o = np.where(sp, np.nan, off); off = np.where(sp, mdL[rows], off)
                else:
                    k2 = 'parking' if 'parking' in (kd, nk) else 'buffer' if 'buffer' in (kd, nk) else 'bike' if 'bike' in (kd, nk) else 'lane'
                    o = off.copy()
                    if kd == 'buffer': o = np.where(wq < 0.3, np.nan, o)      # a buffer under 0.3 m: no second line
                    if nk == 'buffer' and kd != 'parking': o = np.where(nw < 0.3, np.nan, o)
                bounds.append(np.array(o, float)); kinds.append(k2)
            if cshR[rows].max() > 0.3: bounds.append(R0.copy()); kinds.append('edge')
            if cshL[rows].max() > 0.3: bounds.append(L0.copy()); kinds.append('edge')
            on_struct = lev[rows] >= 2                  # decks and tunnels: stage 6 lays their lanes
            for kd, of in zip(kinds, bounds):
                of = np.where(on_struct, np.nan, of)
                lines_kind.append(kd); lines_i0.append(a); lines_i1.append(b); lines_off.append(of.astype(np.float32)); lines_road.append(r['row'])
            st['lines'] = len(kinds)
            okb = np.isfinite(Bf)
            st['buffer_max'] = round(float(np.nanmax(BR + BL)), 2) if okb.any() and len(rows) else 0.0

    # ---------- write
    dump_json([{k: v for k, v in r.items() if k not in ('nodes', 'node_s', 'node_ll')} for r in out_roads], OUT / 'roads.json')
    dump_json(dict(nodes=jnodes), OUT / 'arms.json')
    dump_json({str(r['row']): dict(nodes=r['nodes'], node_s=r['node_s'], node_ll=r['node_ll']) for r in roads}, OUT / 'road_nodes.json')
    savez(OUT / 'stations.npz', **{k: B[k] for k in ('road', 's', 'x', 'z', 'tx', 'tz', 'way', 's_way', 'level', 'hidden', 'boro')},
          state=state, src=src, eL=eL.astype(np.float32), eR=eR.astype(np.float32), rawL=rawL.astype(np.float32),
          rawR=rawR.astype(np.float32), mdL=mdL.astype(np.float32), mdR=mdR.astype(np.float32),
          sh_l=shL.astype(np.float32), sh_r=shR.astype(np.float32), share=share, flags=flags,
          cL=cL.astype(np.float32), cR=cR.astype(np.float32), lane_w=lanew, lane_even=lane_even, buffer=buf, park_w=parkw, stretch=stretch_id,
          inter=inter, rb_dist=S['rb_dist'], cscl_fid=S['cscl_fid'], cscl_d=S['cscl_d'], boro_names=B['boro_names'])
    lo = np.concatenate(lines_off) if lines_off else np.zeros(0, np.float32)
    ln = np.array([len(v) for v in lines_off]); lstart = np.r_[0, np.cumsum(ln)[:-1]]
    savez(OUT / 'lines.npz', kind=np.array(lines_kind), i0=np.array(lines_i0), i1=np.array(lines_i1), road=np.array(lines_road),
          off_start=lstart, off=lo)
    print(f'assemble: {N} stations, {nst} stretches, {len(lines_kind)} lines, {len(jnodes)} junction nodes, '
          f'lanes src {dict(lane_src_count)}, {time.time() - t0:.0f}s')


if __name__ == '__main__':
    main()
