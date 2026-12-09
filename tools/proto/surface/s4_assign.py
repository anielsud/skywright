#!/usr/bin/env python3
"""Step 4 (#638): divide the measured pavement among the OSM ways, lay out lanes inside the real edges, and flag what the
2017 LiDAR can't speak for.

    ~/Development/skywright/.cache/lidar-venv/bin/python tools/proto/surface/s4_assign.py [A B]

4a WAYS. Driveable OSM ways, sampled every 1 m. Each way's LEVEL: upper if OSM says bridge / layer > 0 OR its matched CSCL
   (LION) segment's node levels are above M; lower if tunnel / layer < 0 or CSCL below M; else ground. LANES: OSM lanes, else
   CSCL number_travel_lanes, else 1 (oneway) / 2. PARKING: CSCL number_park_lanes (a 2.4 m strip each, at the kerbs).
4b ASSIGN. Every roadbed cell (1 m) goes to the nearest way sample whose level fits the cell (deck cells: upper ways;
   ground cells: ground / lower ways), never across a non-roadbed cell gap wider than the median gap the outlines draw
   (nearest within the cell's own connected roadbed piece). Medians, painted gores and sidewalks are never assigned: the
   outlines' gores stay unpaved.
4c ADDED LANES. A *_link way whose stations sit inside the same roadbed piece as a parallel (< 20 deg) carriageway within
   10 m, with no median between, is an ADDED LANE there: its cells join the carriageway's and the carriageway's lane count
   grows by the link's lanes at those stations.
4d LANES. At every 2 m station of a way: the pavement edges across it (its own cells, contiguous from the centre line), the
   parking strips, then the travel lanes evenly; lane lines (white) between, the centre line (yellow) between the
   directions of a two-way way. Lines are joined station to station. CHECK: every lane-line vertex lies on roadbed
   (violations counted), and the lane widths (implausible: < 2.6 or > 5.0 m).
4e STACKED (step 3's overcount fixed): deck cells over a ground street only where a ground/lower-level way's line runs
   under a deck it CROSSES (> 35 deg to the deck's own direction there), for a run <= 80 m, with measured ground > 3 m below
   the deck at both ends of the run. Deck edges, service roads alongside and a deck over its own centre line don't count.
4f STALE (outlines newer than the 2017 LiDAR). A way stretch the outlines/OSM/LION put on a structure (upper level) where
   the 2017 data has no deck along it over >= 25 m; or pavement under which the 2017 surface isn't road-like (rough: the
   cell's 5x5 plane residual > 0.25 m). Signals reported with it: the NBI build year (> 2017) of a bridge within 40 m, and the
   planimetric status ('New'/'Updated' in 2022). RULE: trust the outline for the footprint; take heights for a stale
   stretch from the way's measured ends, interpolated along it (a ramp profile), not from the 2017 surface.
Writes out/s4_<area>.npz/.json/.png (+ _zoom).
"""
import csv, json, math, sys
from pathlib import Path
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree
sys.path.insert(0, str(Path(__file__).parent)); import common as C
from s1_align import load_polys
from s3b_levels import osm_level

DRIVE = {'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link',
         'tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street', 'service', 'road'}
LINK = lambda hw: hw.endswith('_link')
CARRIAGE = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary'}

def cscl_segs(a):
    out = []
    for f in C.fetch_layer('cscl', a)['features']:
        p = f['properties']
        def num(v):
            try: return int(float(v))
            except (TypeError, ValueError): return None
        for kind, rs in C.rings(f['geometry']):
            out.append({'pts': rs[0], 'lv': [c for c in (num(p.get('from_level_code')), num(p.get('to_level_code'))) if c is not None],
                        'lanes': num(p.get('number_travel_lanes')), 'park': num(p.get('number_park_lanes')), 'rw': p.get('rw_type'), 'name': p.get('full_street_name')})
    return out

def sample(P, step=1.0):
    out, tang = [], []
    for k in range(len(P) - 1):
        a, b = P[k], P[k + 1]; L = np.hypot(*(b - a))
        if L < 1e-6: continue
        t = (b - a) / L
        for u in np.arange(0, L, step): out.append(a + t * u); tang.append(t)
    out.append(P[-1]); tang.append(tang[-1] if tang else np.array([1.0, 0]))
    return np.array(out), np.array(tang)

import os
SPLIT = os.environ.get('SPLIT', 'lanes')

def run(a):
    s2 = np.load(C.OUT / f's2b_{a}.npz'); M, deck, road, dem = s2['M'], s2['deck'], s2['road'].astype(float), s2['dem'].astype(float)
    x0, z0 = float(s2['x0']), float(s2['z0']); g = C.Grid(a, 1.0); nz, nx = M.shape
    rb = M == 1; paved = M > 0
    # ---- 4a ways
    segs = cscl_segs(a); cpts, cidx, ctan = [], [], []
    for k, s in enumerate(segs):
        P, T = sample(s['pts'], 2.0); cpts.append(P); ctan.append(T); cidx += [k] * len(P)
    ctree = cKDTree(np.concatenate(cpts)); ctanA = np.concatenate(ctan); cidx = np.array(cidx)
    ways = []
    for w in C.osm_ways(a):
        hw = w['tags'].get('highway')
        if hw not in DRIVE or w['tags'].get('area') == 'yes': continue
        P = np.stack([w['x'], w['z']], 1); S, T = sample(P, 1.0)
        # matched CSCL per sample (within 8 m, parallel)
        d, i = ctree.query(S, k=4, distance_upper_bound=8)
        match = []
        for r in range(len(S)):
            m = None
            for dd, ii in zip(d[r], i[r]):
                if np.isfinite(dd) and abs(ctanA[ii] @ T[r]) > 0.85: m = cidx[ii]; break
            match.append(m)
        ms = [segs[m] for m in match if m is not None]
        lv = [c for s in ms for c in s['lv']]
        ol = osm_level(w['tags'])
        clv = np.median(lv) if lv else 13
        level = 1 if (ol > 0 or clv > 13) else -1 if (ol < 0 or clv < 13) else 0
        def tagint(k):
            try: return int(float(w['tags'].get(k)))
            except (TypeError, ValueError): return None
        cl = [s['lanes'] for s in ms if s['lanes']]; cp = [s['park'] for s in ms if s['park'] is not None]
        oneway = w['tags'].get('oneway') in ('yes', '1', 'true') or hw in ('motorway', 'motorway_link') or w['tags'].get('junction') == 'roundabout'
        lanes, src = tagint('lanes'), 'osm'
        if lanes is None and cl: lanes, src = int(np.median(cl)), 'cscl'
        if lanes is None: lanes, src = (1 if oneway else 2), 'default'
        park = int(np.median(cp)) if cp and hw not in ('motorway', 'motorway_link', 'trunk', 'trunk_link') and not LINK(hw) else 0
        fw, bw = tagint('lanes:forward'), tagint('lanes:backward')
        ways.append({'id': w['id'], 'hw': hw, 'name': w['tags'].get('name', ''), 'S': S, 'T': T, 'level': level, 'lanes': lanes, 'lanes_src': src, 'park': park,
                     'oneway': oneway, 'fw': fw, 'bw': bw, 'bridge': w['tags'].get('bridge'), 'layer': ol, 'cscl_level': float(clv)})
    # ---- 4b assign: nearest compatible way sample, within the cell's own roadbed piece
    # (the roadbed's pieces, split by medians, gores and gaps: a thin barrier rasterised as a diagonal of cells leaks under
    # 4-connectivity, so the pieces are labelled on the roadbed less a one-cell band round everything that isn't roadbed, then
    # that band given back to its nearest piece)
    core = rb & ~ndimage.binary_dilation(~rb, structure=np.ones((3, 3), bool))
    lab0, npieces = ndimage.label(core)
    _, (nj_, ni_) = ndimage.distance_transform_edt(lab0 == 0, return_indices=True)
    lab = np.where(rb, lab0[nj_, ni_], 0)
    WP = np.concatenate([w['S'] for w in ways]); WI = np.concatenate([[k] * len(w['S']) for k, w in enumerate(ways)]); WL0 = np.array([ways[k]['level'] for k in WI])
    # (per sample: a way declared upper (OSM / LION) is upper only where the measured deck lies under its line (within 2 m);
    # elsewhere it is on an embankment or at grade and competes with the ground ways. A declared ground way stays ground
    # where it runs under a deck: it passes beneath)
    dk2 = ndimage.binary_dilation(deck, iterations=2)
    _i, _j = g.ij(WP[:, 0], WP[:, 1]); _i = np.clip(_i.astype(int), 0, nx - 1); _j = np.clip(_j.astype(int), 0, nz - 1)
    WL = np.where((WL0 == 1) & ~dk2[_j, _i], 0, WL0)
    WT = np.concatenate([w['T'] for w in ways])
    wi_, wj_ = g.ij(WP[:, 0], WP[:, 1]); wi_ = np.clip(wi_.astype(int), 0, nx - 1); wj_ = np.clip(wj_.astype(int), 0, nz - 1)
    wpiece = lab[wj_, wi_]  # (the roadbed piece under each way sample; 0: off the roadbed)
    tree = cKDTree(WP)
    # (#638 answer 3: the pavement split between neighbouring ways weighs each by its lanes: a cell goes to the way whose
    # expected EDGE is nearest (distance to its centre line minus half its lanes' width), not its centre line: OSM's lines
    # sit off the carriageway's middle, and a 3-lane boulevard beside a 1-lane ramp got the ramp's share. SPLIT=nearest: the old rule)
    WHW = np.array([ways[k]['lanes'] * (3.6 if ways[k]['hw'] in ('motorway', 'motorway_link', 'trunk', 'trunk_link') else 3.3) / 2 for k in WI])
    jj, ii = np.nonzero(rb); cx, cz = g.xz(ii, jj); cdeck = deck[jj, ii]; cpiece = lab[jj, ii]
    d, idx = tree.query(np.stack([cx, cz], 1), k=48, distance_upper_bound=45)
    owner = np.full(len(jj), -1); osamp = np.full(len(jj), -1); flag = np.zeros(len(jj), np.uint8)
    for r in range(len(jj)):
        best = None
        for pass_ in (0, 1, 2):
            cand = []
            for dd, k in zip(d[r], idx[r]):
                if not np.isfinite(dd): break
                lvok = (WL[k] == 1) if cdeck[r] else (WL[k] != 1)
                piok = wpiece[k] == cpiece[r] or wpiece[k] == 0
                if (pass_ == 0 and lvok and piok) or (pass_ == 1 and lvok) or pass_ == 2: cand.append((dd - (WHW[k] if SPLIT == 'lanes' else 0), k))
            if cand: best = min(cand)[1]; flag[r] = pass_; break
        if best is not None: owner[r] = WI[best]; osamp[r] = best
    own = np.full(M.shape, -1, int); own[jj, ii] = owner
    st = {'area': a, 'ways': len(ways), 'roadbed_cells': int(rb.sum()), 'assigned_same_piece_and_level': int((flag == 0).sum()),
          'assigned_level_only': int((flag == 1).sum()), 'assigned_nearest_any': int((flag == 2).sum()), 'unassigned': int((owner < 0).sum()),
          'lanes_src': {s: sum(w['lanes_src'] == s for w in ways) for s in ('osm', 'cscl', 'default')}}
    # ---- 4c added lanes: link stations beside a parallel carriageway inside one roadbed piece (no median between)
    added = {}  # (carriage way k) -> {station sample index in that way: extra lanes}
    merged_cells = 0; link_merge = {}
    for k, w in enumerate(ways):
        if not LINK(w['hw']): continue
        hits = []
        for si in range(0, len(w['S']), 2):
            p, t = w['S'][si], w['T'][si]; n = np.array([-t[1], t[0]]); found = None
            for sg in (-1, 1):
                for u in np.arange(1, 10.5, 0.5):
                    q = p + n * u * sg; i, j = int(q[0] - x0), int(q[1] - z0)
                    # (a median / gore / edge between: not an added lane. All four cells round the point must be roadbed: a
                    # thin barrier rasterised as a diagonal of cells leaves gaps a one-cell test walks through)
                    if not all(0 <= int(q[0] + ddx - x0) < nx and 0 <= int(q[1] + ddz - z0) < nz and rb[int(q[1] + ddz - z0), int(q[0] + ddx - x0)] for ddx in (-0.35, 0.35) for ddz in (-0.35, 0.35)): break
                    o = own[j, i]
                    if o >= 0 and o != k and ways[o]['hw'] in CARRIAGE | {'motorway', 'trunk'} and ways[o]['level'] == w['level']:
                        s_ = int(np.argmin(np.hypot(*(ways[o]['S'] - q).T)))
                        if abs(ways[o]['T'][s_] @ t) > math.cos(math.radians(20)): found = (o, s_); break
                if found: break
            if found: hits.append((si, found))
        if len(hits) >= 3:
            link_merge[k] = hits
            for si, (o, s_) in hits:
                for ds in range(-1, 2):
                    added.setdefault(o, {})[s_ + ds] = max(added.get(o, {}).get(s_ + ds, 0), w['lanes'])
    # relabel the merged link cells to the carriageway at the stations where it runs beside it
    for k, hits in link_merge.items():
        sis = {si for si, _ in hits}; tgt = {si: o for si, (o, _) in hits}
        m = owner == k
        for r in np.nonzero(m)[0]:
            si = osamp[r] - np.searchsorted(np.cumsum([len(w['S']) for w in ways]), k, side='right') * 0
            loc = osamp[r] - sum(len(w['S']) for w in ways[:k])
            near = min(sis, key=lambda s: abs(s - loc)) if sis else None
            if near is not None and abs(near - loc) <= 3: owner[r] = tgt[near]; merged_cells += 1
    own[jj, ii] = owner
    st['links_merged_as_added_lanes'] = [{'link': ways[k]['id'], 'into': sorted({ways[o]['id'] for _, (o, _) in h}), 'stations': len(h)} for k, h in link_merge.items()]
    st['cells_moved_to_carriageway'] = merged_cells
    # ---- 4d lanes (none drawn inside the outlines' INTERSECTION polygons; SHOULDER polygons are the way's but outside its lanes)
    inter = np.zeros(M.shape, bool); shoulder = np.zeros(M.shape, bool)
    for rs, p_ in load_polys(a, 'roadbed'):
        if p_.get('sub_code') == '350010': inter |= np.asarray(C.raster_polys(g, [rs], 1)) > 0
        if p_.get('sub_code') == '350020': shoulder |= np.asarray(C.raster_polys(g, [rs], 1)) > 0
    nparkinf = 0; wdbg = []
    lines = []  # (kind, way id, [(x, z), ...])
    widths, nviol, nvert, impl = [], 0, 0, 0
    offs_of = {}
    # (#638 width rule, owner-approved: the measured width wins; the OSM/CSCL lane count is kept and the extra width is filled
    # in order: 1 parking on local streets (CSCL count, else one per side when a travel lane would exceed 9 m), 2 bike lanes
    # (NYC DOT bike routes, current, on-street lane types), 3 shoulders on highways, 4 wider lanes up to 4.3 m, 5 a painted buffer)
    BIKEW = {'Curbside': 1.8, 'Conventional': 1.8, 'Curbside Buffered': 2.4, 'Conventional Buffered': 2.4, 'Protected': 2.4, 'Buffered': 2.4}
    bsegs = []
    for f in C.fetch_layer('bike', a)['features']:
        pr = f['properties']
        if pr.get('status') != 'Current' or pr.get('onoffst') == 'OFF': continue
        for kind_, rs in C.rings(f['geometry']):
            P_, T_ = sample(rs[0], 2.0)
            for q, t in zip(P_, T_): bsegs.append((q, t, pr.get('ft_facilit'), pr.get('tf_facilit')))
    btree = cKDTree(np.array([b[0] for b in bsegs])) if bsegs else None
    LOCAL = {'residential', 'tertiary', 'secondary', 'primary', 'unclassified', 'living_street', 'tertiary_link', 'secondary_link', 'primary_link'}
    HWY = {'motorway', 'motorway_link', 'trunk', 'trunk_link'}
    dropped = [0]; narrow_pre = [0]; narrow_by = {}
    fill_m = {}  # kind -> metres of width summed over stations
    def bikes_at(p, t):
        """the bike lanes along a station: [(side 'hi'|'lo', width, curbside?)]"""
        if btree is None: return []
        out_ = []
        for i_ in btree.query_ball_point(p, 8.0):
            q, tb, ft, tf = bsegs[i_]
            if abs(tb @ t) < 0.85: continue
            same = tb @ t > 0  # (ft: the right side going from->to)
            for fac, side in ((ft, 'hi' if same else 'lo'), (tf, 'lo' if same else 'hi')):
                if fac in BIKEW and side not in [o[0] for o in out_]: out_.append((side, BIKEW[fac], fac.startswith('Curbside')))
            if out_: break
        return out_
    def layout(k, w, run_):
        """lay one run of consecutive good stations out: edges smoothed (running median over 7 stations = 14 m)"""
        lo = ndimage.median_filter(np.array([r[3] for r in run_]), size=7, mode='nearest'); hi = ndimage.median_filter(np.array([r[4] for r in run_]), size=7, mode='nearest')
        nonlocal_park = [0]; cur = {}; out = []
        hwy = w['hw'] in HWY; local = w['hw'] in LOCAL and not hwy
        base = 3.6 if hwy else 3.3
        for (si, p, n, _, _), l_, h_ in zip(run_, lo, hi):
            W = h_ - l_; nl = w['lanes'] + added.get(k, {}).get(si, 0); avail = W
            outer = {'lo': [], 'hi': []}  # (kind, width), kerb first
            # 1 parking
            ip_, jp_ = int(p[0] - x0), int(p[1] - z0); ondeck = 0 <= ip_ < nx and 0 <= jp_ < nz and deck[jp_, ip_]
            pk = w['park'] if local and not ondeck else 0  # (no parking on a bridge deck)
            if local and not ondeck and not pk and W / nl > 9.0: pk = 2; nonlocal_park[0] += 1
            for side in (['hi', 'lo'] if pk >= 2 else ['hi'] if pk == 1 else []):
                if avail - 2.4 >= nl * 2.8: outer[side].append(('park', 2.4)); avail -= 2.4
            # 2 bike lanes
            if not hwy:
                for side, bw, curb in bikes_at(p, np.array([n[1], -n[0]])):  # (the way direction)
                    if avail - bw >= nl * 2.8:
                        (outer[side].insert(0, ('bike', bw)) if curb else outer[side].append(('bike', bw))); avail -= bw
            # 3 shoulders
            if hwy:
                rs_ = min(3.0, max(0.0, avail - nl * base)); avail -= rs_
                ls_ = min(1.2, max(0.0, avail - nl * base)); avail -= ls_
                if rs_ > 0.3: outer['hi'].append(('shoulder', rs_))
                else: avail += rs_
                if ls_ > 0.3: outer['lo'].append(('shoulder', ls_))
                else: avail += ls_
            # 4 lanes up to 4.3 m, 5 the rest a buffer
            nl0 = nl; narrow_pre[0] += avail / nl < 2.6
            if avail / nl < 2.6: narrow_by.setdefault((w['id'], w['name'], w['hw'], w['lanes'], nl), []).append(round(W, 1))
            if avail / nl < 2.6 and nl > 1: nl = max(1, int(avail // 2.6)); dropped[0] += nl0 - nl  # (#638 answer 3: still under 2.6 m after the split fix: a lane dropped)
            lw = min(4.3, avail / nl); buf = avail - lw * nl
            if buf < 0.3: lw = avail / nl; buf = 0.0
            widths.append(lw); wdbg.append((w['id'], w['name'], w['hw'], nl, w['lanes_src'], pk, w['oneway'], round(W, 1), round(lw, 1)))
            for side in ('lo', 'hi'):
                for kd, ww in outer[side]: fill_m[kd] = fill_m.get(kd, 0) + ww * 2
            fill_m['lane widening'] = fill_m.get('lane widening', 0) + max(0, lw - base) * nl * 2
            if buf: fill_m['buffer'] = fill_m.get('buffer', 0) + buf * 2
            # positions, lo -> hi
            segs_ = []; o = l_
            for kd, ww in outer['lo']: segs_.append((kd, 'lo', o, o + ww)); o += ww
            lanes0 = o
            if w['oneway']:
                if buf: segs_.append(('buffer', 'c', o, o + buf)); o += buf; lanes0 = o
                offs = [('lane', q_, lanes0 + lw * q_) for q_ in range(1, nl)]; o = lanes0 + lw * nl
            else:
                nf = (w['fw'] or (nl + 1) // 2) if nl > 1 else 1; nb = nl - nf if nl > 1 else 0
                if nl == 1: nb = 0
                offs = [('lane', q_, lanes0 + lw * q_) for q_ in range(1, nb)]
                c0 = lanes0 + lw * nb
                if buf: segs_.append(('buffer', 'c', c0, c0 + buf)); offs += [('centre', 0, c0), ('centre', 1, c0 + buf)]
                else: offs.append(('centre', 0, c0))
                c1 = c0 + buf; offs += [('lane', 10 + q_, c1 + lw * q_) for q_ in range(1, nl - nb)]; o = c1 + lw * (nl - nb)
            for kd, ww in reversed(outer['hi']): segs_.append((kd, 'hi', o, o + ww)); o += ww
            for kd, sd, o1, o2 in segs_: offs += [(f'edge:{kd}', f'{sd}{o1:.0f}'[:3] + kd, o1 if sd == 'hi' else o2)] if kd != 'shoulder' or True else []
            keys = set()
            for kind, q_, o_ in offs:
                key = (kind, q_, nl); keys.add(key); pt = p + n * o_
                cur.setdefault(key, (kind if not kind.startswith('edge:') else 'edge', w['id'], []))[2].append((float(pt[0]), float(pt[1])))
            for kd, sd, o1, o2 in segs_:
                key = ('strip:' + kd, sd + str(len([x for x in segs_ if x[1] == sd and x[2] < o1])), nl); keys.add(key)
                a1, a2 = p + n * o1, p + n * o2
                cur.setdefault(key, ('strip:' + kd, w['id'], []))[2].append((float(a1[0]), float(a1[1]), float(a2[0]), float(a2[1])))
            for key in list(cur):
                if key not in keys: out.append(cur.pop(key))
        return out + list(cur.values()), nonlocal_park[0]
    wtrees = {}
    def wdir(o, q):
        if o not in wtrees: wtrees[o] = cKDTree(ways[o]['S'])
        return ways[o]['T'][wtrees[o].query(q)[1]]
    nl_at = lambda k_, si_: ways[k_]['lanes'] + added.get(k_, {}).get(si_, 0)
    nshare = [0]
    def share(k, p, n, start, nlk):
        """the station's [lo, hi] (along n) as k's lanes' share of the contiguous roadbed span it lies in, shared with the
        parallel ways (|cos| > 0.9, same level) whose cells lie in that span, in the order their cells lie; None: no other"""
        t = np.array([n[1], -n[0]]); seq = []
        for sg in (-1, 1):
            u = start
            while abs(u - start) < 45:
                q = p + n * u; i, j = int(q[0] - x0), int(q[1] - z0)
                if not all(0 <= int(q[0] + ddx - x0) < nx and 0 <= int(q[1] + ddz - z0) < nz and rb[int(q[1] + ddz - z0), int(q[0] + ddx - x0)] and not shoulder[int(q[1] + ddz - z0), int(q[0] + ddx - x0)] for ddx in (-0.35, 0.35) for ddz in (-0.35, 0.35)): break
                o = own[j, i]
                if o != k:
                    if o < 0 or abs(wdir(o, q) @ t) < 0.9 or ways[o]['level'] != ways[k]['level']: break
                seq.append((u, o)); u += sg * 0.5
        if not seq: return None
        us = np.array([q_[0] for q_ in seq]); os_ = np.array([q_[1] for q_ in seq]); others = set(os_.tolist()) - {k}
        if not others: return None
        lo_, hi_ = us.min() - 0.25, us.max() + 0.25; order = sorted(set(os_.tolist()), key=lambda o: us[os_ == o].mean())
        L = {o: (nlk if o == k else ways[o]['lanes']) for o in order}; tot = sum(L.values()); c = lo_
        for o in order:
            wdt = (hi_ - lo_) * L[o] / tot
            if o == k: return [c + 0.25, c + wdt - 0.25]
            c += wdt
        return None
    for k, w in enumerate(ways):
        S, T = w['S'], w['T']; run_ = []
        def flush():
            nonlocal nparkinf
            if len(run_) >= 2: ls, npk = layout(k, w, run_); lines.extend(ls); nparkinf += npk
            run_.clear()
        for si in range(0, len(S), 2):
            p, t = S[si], T[si]; n = np.array([-t[1], t[0]])
            ip, jp = int(p[0] - x0), int(p[1] - z0)
            if 0 <= ip < nx and 0 <= jp < nz and inter[jp, ip]: flush(); continue
            start = None  # (start on the way's own cells: the nearest along the normal within 8 m)
            for u in sorted(np.arange(-8, 8.5, 0.5), key=abs):
                q = p + n * u; i, j = int(q[0] - x0), int(q[1] - z0)
                if 0 <= i < nx and 0 <= j < nz and own[j, i] == k and not shoulder[j, i]: start = u; break
            if start is None: flush(); continue
            ext = []
            for sg in (-1, 1):
                u = start
                while abs(u - start) < 40:
                    q = p + n * (u + sg * 0.5)
                    # (all four cells round the point must be the way's: a thin median rasterised as a diagonal of cells
                    # leaves gaps a single-cell test walks through)
                    okq = True
                    for ddx in (-0.35, 0.35):
                        for ddz in (-0.35, 0.35):
                            i, j = int(q[0] + ddx - x0), int(q[1] + ddz - z0)
                            if not (0 <= i < nx and 0 <= j < nz) or own[j, i] != k or shoulder[j, i]: okq = False
                    if not okq: break
                    u += sg * 0.5
                ext.append(u)
            if SPLIT == 'lanes':  # (#638 answer 3: share the whole roadbed span across parallel ways by their lanes)
                sh = share(k, p, n, start, nl_at(k, si))
                if sh is not None: ext = sh; nshare[0] += 1
            if ext[1] - ext[0] + 0.5 < 2.4: flush(); continue  # (a sliver: what's left of a link merged into its carriageway, a taper)
            run_.append((si, p, n, ext[0] - 0.25, ext[1] + 0.25))
        flush()
    lines = [l for l in lines if len(l[2]) >= 2]
    for kind, wid, pts in lines:
        if kind.startswith('strip:'): continue
        for (xa, za), (xb, zb) in zip(pts[:-1], pts[1:]):
            for t_ in np.linspace(0, 1, max(2, int(math.hypot(xb - xa, zb - za) / 0.5) + 1)):
                xq, zq = xa + (xb - xa) * t_, za + (zb - za) * t_; i, j = int(xq - x0), int(zq - z0); nvert += 1
                if not (0 <= i < nx and 0 <= j < nz) or not rb[j, i]: nviol += 1
    import collections as _co
    bad = _co.Counter((d_[0], d_[1], d_[2], d_[3], d_[4], d_[5], d_[6]) for d_ in wdbg if d_[8] < 2.6 or d_[8] > 5.0)
    st['implausible_by_way'] = [list(k_) + [v_, float(np.median([d_[7] for d_ in wdbg if d_[0] == k_[0]]))] for k_, v_ in bad.most_common(10)]
    st['stations_shared_across_parallel_ways'] = nshare[0]; st['narrow_by_way'] = sorted([[*k_, len(v_), float(np.median(v_))] for k_, v_ in narrow_by.items()], key=lambda r: -r[5])[:15]; st['lanes_dropped_station_lanes'] = dropped[0]; st['stations_narrow_before_drop'] = narrow_pre[0]; st['split_rule'] = SPLIT
    st['extra_width_filled_m2_by_kind'] = {k_: round(v_) for k_, v_ in sorted(fill_m.items(), key=lambda kv: -kv[1])}
    W_ = np.array(widths); impl = int(np.sum((W_ < 2.6) | (W_ > 5.0))); st['stations_lane_narrower_2_6'] = int(np.sum(W_ < 2.6)); st['stations_lane_wider_5_0'] = int(np.sum(W_ > 5.0)); st['stations_parking_inferred'] = int(nparkinf)
    st.update({'lane_lines': len(lines), 'lane_line_samples': nvert, 'lane_line_samples_off_roadbed': nviol, 'lane_width_median': round(float(np.median(W_)), 2),
               'lane_width_p10_p90': [round(float(np.percentile(W_, 10)), 2), round(float(np.percentile(W_, 90)), 2)], 'stations_implausible_width': int(impl), 'stations': len(W_)})
    # ---- gores: painted medians / gore polygons kept unpaved
    gore = np.zeros(M.shape, bool)
    for rs, p in load_polys(a, 'median'):
        if p.get('sub_code') == '360010': gore |= np.asarray(C.raster_polys(g, [rs], 1)) > 0
    st['painted_gore_cells_kept_unpaved'] = int((gore & ~rb).sum()); st['painted_gore_cells_inside_roadbed'] = int((gore & rb).sum())
    # ---- 4e stacked
    stacked = np.zeros(M.shape, bool); runs = []
    djj, dii = np.nonzero(deck)
    for k, w in enumerate(ways):
        if w['level'] == 1: continue
        S, T = w['S'], w['T']
        ind = []
        for p in S:
            i, j = int(p[0] - x0), int(p[1] - z0); ind.append(0 <= i < nx and 0 <= j < nz and deck[j, i])
        ind = np.array(ind); r0 = None
        for s_ in range(len(ind) + 1):
            on = s_ < len(ind) and ind[s_]
            if on and r0 is None: r0 = s_
            if not on and r0 is not None:
                r1 = s_ - 1; L = r1 - r0 + 1; mid = S[(r0 + r1) // 2]
                sel = (np.abs(dii + x0 - mid[0]) < 20) & (np.abs(djj + z0 - mid[1]) < 20)
                ok = False; ang = None
                if L <= 80 and sel.sum() > 30:
                    P_ = np.stack([dii[sel], djj[sel]], 1).astype(float); P_ -= P_.mean(0); ev, evec = np.linalg.eigh(P_.T @ P_); ddir = evec[:, 1]
                    ang = math.degrees(math.acos(min(1, abs(ddir @ T[(r0 + r1) // 2]))))
                    def hgt(s__):
                        if s__ < 0 or s__ >= len(S): return None
                        q = S[s__]; i, j = int(q[0] - x0), int(q[1] - z0)
                        return road[j, i] if (0 <= i < nx and 0 <= j < nz and paved[j, i] and not deck[j, i] and np.isfinite(road[j, i])) else (dem[j, i] if (0 <= i < nx and 0 <= j < nz) else None)
                    hd = np.nanmedian(road[[int(q[1] - z0) for q in S[r0:r1 + 1]], [int(q[0] - x0) for q in S[r0:r1 + 1]]])
                    ends = [h for h in (hgt(r0 - 3), hgt(r1 + 3)) if h is not None and np.isfinite(h)]
                    ok = ang > 35 and len(ends) >= 1 and all(hd - h > 3 for h in ends)
                if ok:
                    hw_ = 4.0 if w['oneway'] and w['lanes'] <= 1 else 3.0 * w['lanes'] / 2 + 1.5
                    for q in S[r0:r1 + 1]:
                        i0, j0 = int(q[0] - x0), int(q[1] - z0); rr = int(math.ceil(hw_))
                        for dj in range(-rr, rr + 1):
                            for di in range(-rr, rr + 1):
                                i, j = i0 + di, j0 + dj
                                if 0 <= i < nx and 0 <= j < nz and deck[j, i] and math.hypot(di, dj) <= hw_: stacked[j, i] = True
                    runs.append({'way': w['id'], 'name': w['name'], 'len_m': L, 'angle_to_deck': round(ang, 0), 'x': round(float(mid[0])), 'z': round(float(mid[1]))})
                r0 = None
    st['stacked_cells'] = int(stacked.sum()); st['stacked_runs'] = runs
    # ---- 4f stale (outlines/OSM/LION newer than the LiDAR)
    nbi = []
    with open(C.CACHE / 'nbi/NY2025.txt', newline='', encoding='latin-1') as fh:
        for r in csv.DictReader(fh, quotechar="'"):
            try:
                la, lo = r['LAT_016'].strip(), r['LONG_017'].strip(); lat = int(la[:2]) + int(la[2:4]) / 60 + int(la[4:]) / 100 / 3600; lon = -(int(lo[:3]) + int(lo[3:5]) / 60 + int(lo[5:]) / 100 / 3600)
                yb = int(r['YEAR_BUILT_027'])
            except (ValueError, KeyError): continue
            xx, zz = C.ll2game(lon, lat); nbi.append((float(xx), float(zz), yb, r['FACILITY_CARRIED_007'].strip(" '")))
    rough = np.zeros(M.shape)
    P = np.pad(dem, 2, constant_values=np.nan); offs_ = [(p, q) for p in range(-2, 3) for q in range(-2, 3)]
    stk = np.stack([P[2 + p:P.shape[0] - 2 + p, 2 + q:P.shape[1] - 2 + q] for p, q in offs_]); X_ = np.c_[np.ones(25), np.array(offs_, float)]
    full = ~np.isnan(stk).any(0) & rb; Sv = stk[:, full]; cf_ = np.linalg.pinv(X_) @ Sv; rough[full] = np.sqrt(((X_ @ cf_ - Sv) ** 2).mean(0))
    stale = np.zeros(M.shape, bool); stale_list = []; mism_log = []
    height_fix = np.full(M.shape, np.nan)
    for k, w in enumerate(ways):
        if w['level'] != 1: continue
        S = w['S']; dk = []
        for p in S:
            i, j = int(p[0] - x0), int(p[1] - z0); ok = 0 <= i < nx and 0 <= j < nz
            # the way's own pavement within 3 m: any deck?
            dk.append(ok and deck[max(0, j - 3):j + 4, max(0, i - 3):i + 4].any())
        dk = np.array(dk); r0 = None
        for s_ in range(len(dk) + 1):
            off = s_ < len(dk) and not dk[s_]
            if off and r0 is None: r0 = s_
            if not off and r0 is not None:
                r1 = s_ - 1
                inarea = [k_ for k_ in range(r0, r1 + 1) if 5 <= S[k_][0] - x0 < nx - 5 and 5 <= S[k_][1] - z0 < nz - 5]
                prof = []
                for k_ in range(max(0, r0 - 6), min(len(S), r1 + 7)):
                    i, j = int(S[k_][0] - x0), int(S[k_][1] - z0)
                    prof.append(road[j, i] if (0 <= i < nx and 0 <= j < nz and rb[j, i]) else np.nan)
                prof = np.array(prof); jump = np.nanmax(np.abs(np.diff(prof))) if np.isfinite(prof).sum() > 2 else 0
                # (an embankment is ground the DEM measures: smooth. A structure the LiDAR predates meets the measured deck
                # with a vertical jump of metres, or has no measured ground under its line at all)
                onrb = np.mean([rb[int(S[k_][1] - z0), int(S[k_][0] - x0)] for k_ in inarea]) if inarea else 0
                mid_ = S[(r0 + r1) // 2]; new_bridge = any(yb > 2017 and math.hypot(xx - mid_[0], zz - mid_[1]) < 40 + (r1 - r0) / 2 for xx, zz, yb, _ in nbi)
                cls_ = None
                if len(inarea) >= 25:
                    if onrb < 0.5: cls_ = 'no roadbed outline (an elevated road over non-street land: the outlines file it as a Transportation Structure)'
                    elif jump > 2.0 or new_bridge:
                        # (#638 answer 2: and the 2017 surface must be > 0.5 m off the way's expected height: the line between
                        # its measured joins (the nearest paved cells of other ways within 12 m of each end) and any NBI pin)
                        def joinh(q):
                            i, j = int(S[q][0] - x0), int(S[q][1] - z0); best = None
                            for dj in range(-12, 13):
                                for di in range(-12, 13):
                                    ii_, jj_ = i + di, j + dj
                                    if 0 <= ii_ < nx and 0 <= jj_ < nz and rb[jj_, ii_] and own[jj_, ii_] not in (k, -1) and np.isfinite(road[jj_, ii_]):
                                        dd_ = math.hypot(di, dj)
                                        if best is None or dd_ < best[0]: best = (dd_, float(road[jj_, ii_]))
                            return best[1] if best else None
                        ea, eb = joinh(r0), joinh(r1)
                        m17 = []
                        if ea is not None and eb is not None:
                            for k_ in inarea:
                                i, j = int(S[k_][0] - x0), int(S[k_][1] - z0)
                                if rb[j, i] and np.isfinite(road[j, i]): m17.append(abs(road[j, i] - (ea + (eb - ea) * (k_ - r0) / max(1, r1 - r0))))
                        mism = float(np.median(m17)) if m17 else None
                        mism_log.append({'way': w['id'], 'x': round(float(S[(r0 + r1) // 2][0])), 'z': round(float(S[(r0 + r1) // 2][1])), 'median_abs_2017_vs_expected_m': None if mism is None else round(mism, 2)})
                        if mism is not None and mism > 0.5: cls_ = 'outline newer than the 2017 LiDAR'
                if cls_:
                    mid = S[(r0 + r1) // 2]; yrs = [(yb, fac) for xx, zz, yb, fac in nbi if math.hypot(xx - mid[0], zz - mid[1]) < 40 + (r1 - r0) / 2]
                    # heights: the measured ends (where it meets measured pavement), linear along the way
                    def endh(s__):
                        for q in range(s__, -1 if s__ < r0 + 1 else len(S), -1 if s__ < r0 + 1 else 1):
                            i, j = int(S[q][0] - x0), int(S[q][1] - z0)
                            if 0 <= i < nx and 0 <= j < nz and rb[j, i] and np.isfinite(road[j, i]) and (deck[j, i] or q in (0, len(S) - 1)): return road[j, i], q
                        return None, None
                    ha, qa = endh(r0); hb, qb = endh(r1)
                    cells = (own == k)
                    cj, ci = np.nonzero(cells)
                    if len(cj) and not cls_.startswith('no roadbed'):
                        cxy = np.stack([ci + x0 + 0.5, cj + z0 + 0.5], 1); sidx = cKDTree(S).query(cxy)[1]
                        inrun = (sidx >= r0) & (sidx <= r1)
                        stale[cj[inrun], ci[inrun]] = True
                        if ha is not None and hb is not None and qb != qa:
                            tt = np.clip((sidx[inrun] - qa) / (qb - qa), 0, 1); height_fix[cj[inrun], ci[inrun]] = ha + (hb - ha) * tt
                    stale_list.append({'class': cls_.split(' (')[0], 'on_roadbed_frac': round(float(onrb), 2), 'jump_m': round(float(jump), 2), 'way': w['id'], 'name': w['name'], 'hw': w['hw'], 'len_m': r1 - r0 + 1, 'x': round(float(mid[0])), 'z': round(float(mid[1])),
                                       'nbi_built': yrs, 'ends_m': [None if ha is None else round(float(ha), 2), None if hb is None else round(float(hb), 2)],
                                       'rough_frac_2017': round(float(np.mean(rough[stale & (own == k)] > 0.25)) if (stale & (own == k)).any() else 0, 2)})
            if not off: r0 = None
    st['stale_candidates_height_check'] = mism_log; st['stale_ways'] = stale_list; st['stale_cells'] = int(stale.sum()); st['rough_roadbed_cells_2017'] = int(((rough > 0.25) & rb & ~deck).sum())
    final = np.where(np.isfinite(height_fix), height_fix, road)
    # ---- pictures
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    keys = [(w['name'] or str(w['id'])) + '|' + w['hw'].replace('_link', '') for w in ways]; uk = sorted(set(keys))
    rng = np.random.default_rng(7); kc = {k_: rng.uniform(0.25, 0.95, 3) for k_ in uk}; cols = np.array([kc[k_] for k_ in keys])
    img = np.ones(M.shape + (3,)) * 0.12
    img[M == 2] = (0.55, 0.52, 0.45); img[M == 3] = (0.30, 0.45, 0.25); img[gore & ~rb] = (0.75, 0.2, 0.2)
    m = own >= 0; img[m] = cols[own[m]]
    img[stacked] = img[stacked] * 0.4 + np.array([0.9, 0.0, 0.9]) * 0.6
    img[stale] = img[stale] * 0.4 + np.array([1, 1, 0]) * 0.6
    ext = [g.x0, g.x0 + nx, g.z0 + nz, g.z0]
    for zoom in (False, True):
        fig, ax = plt.subplots(figsize=(13, 12)); ax.imshow(img, extent=ext, interpolation='nearest')
        from matplotlib.patches import Polygon as _Pg
        SC = {'strip:park': ('#5577aa', None), 'strip:bike': ('#22bb44', None), 'strip:buffer': ('#ffffff', '////'), 'strip:shoulder': ('#555555', None)}
        for kind, wid, pts in lines:
            if kind.startswith('strip:'):
                P_ = np.array(pts); poly = np.r_[P_[:, :2], P_[::-1, 2:]]
                fc, hatch = SC[kind]; ax.add_patch(_Pg(poly, closed=True, facecolor=fc if not hatch else 'none', edgecolor=fc if hatch else 'none', hatch=hatch, lw=0, alpha=0.85))
        for kind, wid, pts in lines:
            if kind.startswith('strip:'): continue
            P_ = np.array(pts); ax.plot(P_[:, 0], P_[:, 1], '-', color={'lane': 'w', 'centre': 'yellow', 'edge': '#eeeeee'}[kind], lw=0.9 if zoom else 0.5,
                                       dashes=(4, 3) if kind == 'lane' else (8, 0))
        for w in ways: ax.plot(w['S'][:, 0], w['S'][:, 1], ':', color='k', lw=0.6)
        cx, cz, half = C.AREAS[a]; h = 110 if zoom else half
        ax.set_xlim(cx - h, cx + h); ax.set_ylim(cz + h, cz - h)
        ax.set_title(f'Area {a}, step 4: roadbed coloured by road (OSM name + class; unnamed: per way) (added lanes merged into their carriageway); white dashed lane lines, yellow centre lines, white edge lines; '
                     f'STRIPS: blue parking, green bike lane, white-hatched buffer, dark grey shoulder; black dotted: OSM centre lines.\nRed: painted gores kept unpaved. Magenta tint: deck over a ground street (fixed rule). '
                     f'Yellow tint: STALE (outline newer than the 2017 LiDAR). Lane-line samples off the roadbed: {nviol} of {nvert}.', fontsize=8)
        fig.tight_layout(); fig.savefig(C.OUT / f's4_{a}{"_zoom" if zoom else ""}.png', dpi=110); plt.close(fig)
    np.savez_compressed(C.OUT / f's4_{a}.npz', cols=cols, own=own, stacked=stacked, stale=stale, height=final.astype(np.float32), gore=gore,
                        wayid=np.array([w['id'] for w in ways]), x0=x0, z0=z0)
    (C.OUT / f's4_{a}_lines.json').write_text(json.dumps([[kind, wid, pts] for kind, wid, pts in lines]))
    (C.OUT / f's4_{a}.json').write_text(json.dumps(st, indent=1, default=str))
    print(json.dumps({k: v for k, v in st.items() if k not in ('stacked_runs', 'stale_ways', 'links_merged_as_added_lanes')}, default=str))
    print('merged:', st['links_merged_as_added_lanes']); print('stacked:', runs); print('stale:', stale_list)

if __name__ == '__main__':
    for a in (sys.argv[1:] or ['A', 'B']): run(a)
