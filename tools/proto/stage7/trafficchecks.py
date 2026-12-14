#!/usr/bin/env python3
"""Stage 7 prototype checks (area B): the game's traffic against stage 4's placed lanes and stage 7's paint.

  python -I trafficchecks.py OUTDIR PAINTDIR -12,-5 ...   (OUTDIR/sim_before.json, sim_after.json from trafficsim.mjs;
                                                          PAINTDIR/marks.json from paint.py) -> OUTDIR/trafficchecks.json
  1 car path (lanes, outside junction areas) to the painted travel lane's centre heading its way (stage 4's paths.npz):
    p50 / p90 / p99; all, and 60 m or more inside the set's edge (the edge eases onto today's path)
  2 share of that path length inside a travel lane heading its way, inside the other way's, in parking, margin or bike
    (the carriageway outside every travel lane), and outside the carriageway
  3 path height to the surface under it (the layout's, a measured deck's): p50 / p95 / max, lanes and junction paths
  4 where the first car of a queue stands at a junction: its nose to the painted stop bar's near edge, along its heading
  5 sideways: gaps between a path's end and the next one's start; sideways movement per metre along paths (p99, max),
    all and within 60 m of the set's edge
  6 painted travel lanes no car path follows (within 0.5 m for half its length), and why
"""
import sys, json, math, collections
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import Polygon, LineString, box as sbox
from shapely.ops import unary_union
from scipy.spatial import cKDTree
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from paint import load, world_lines, PLAN, load_json, city  # noqa: E402


def pct(v, q): return [round(float(x), 2) for x in np.percentile(v, q)] if len(v) else None


def main():
    od, pd = Path(sys.argv[1]), Path(sys.argv[2]); chunks = [tuple(map(int, a.split(','))) for a in sys.argv[3:]]
    SET, D, near = load(chunks); setbox = sbox(*SET); bb = (SET[0] - 60, SET[1] - 60, SET[2] + 60, SET[3] + 60)
    lane_w = np.load(PLAN / 'stations.npz')['lane_w']; lvl = D['level']
    RB = unary_union([g.buffer(0) for g, _ in city.shapes('roadbed', bb) if g.geom_type.endswith('Polygon')])
    MD = unary_union([g.buffer(0) for g, _ in city.shapes('median', bb) if g.geom_type.endswith('Polygon')])
    CW = RB.difference(MD); shapely.prepare(CW)
    J = [j for j in load_json(PLAN / 'junctions.json') if j['polygon'] and any(SET[0] - 60 < n['x'] < SET[2] + 60 and SET[1] - 60 < n['z'] < SET[3] + 60 for n in j['nodes'])]
    JU = unary_union([Polygon(rg[0], rg[1:]).buffer(0) for j in J for rg in j['polygon'] if len(rg[0]) >= 3]); shapely.prepare(JU)
    # ---- the painted travel lanes: centres (0.5 m apart, with their heading) and strips (quads, lane width)
    C, CH, CI, quads, qh = [], [], [], [], []; painted = []
    for li, l in enumerate(world_lines(D, near, 'paths.npz')):
        dr, _ = l['kind']; rows = l['rows']; P = l['pts']; W = lane_w[rows]; H = np.c_[D['tx'][rows], D['tz'][rows]] * dr
        if not shapely.contains_xy(setbox, P[:, 0], P[:, 1]).any(): continue
        painted.append(dict(P=P, H=H, deck=bool((lvl[rows] >= 2).any())))
        for a in range(len(P) - 1):
            p, q = P[a], P[a + 1]; L = math.hypot(*(q - p))
            if L < 1e-6: continue
            n = max(1, int(L / 0.5)); h = (q - p) / L * dr                     # (its driving direction: dir -1 against the stations)
            for t in range(n): C.append(p + (q - p) * t / n); CH.append(h); CI.append(li)
            w = float(W[a]) if np.isfinite(W[a]) else 3.3; nr = np.array([-h[1], h[0]]) * w / 2
            quads.append(Polygon([p - nr, q - nr, q + nr, p + nr])); qh.append(h)
    C = np.array(C); CH = np.array(CH); ctree = cKDTree(C); QT = shapely.STRtree(quads); qh = np.array(qh)
    TRAVEL = unary_union(quads)
    stopbars = [np.array(m['pts']) for m in load_json(pd / 'marks.json')['marks'] if m['kind'] == 'stop']
    srow = np.nonzero(near)[0]; stree = cKDTree(np.c_[D['x'][srow], D['z'][srow]])
    R = {}
    inner = sbox(SET[0] + 60, SET[1] + 60, SET[2] - 60, SET[3] - 60)
    for label in ('before', 'after'):
        f = od / f'sim_{label}.json'
        if not f.exists(): continue
        S = load_json(f); A = np.array([[np.nan if v is None else v for v in s] for s in S['samples']], float)
        x, y, z, hx, hz, sf, kind, pid, meas = A.T; xz = np.c_[x, z]; hd = np.c_[hx, hz]
        inJ = shapely.contains_xy(JU, x, z); lane = kind == 0
        r = {}
        # 1
        sel = np.nonzero(lane & ~inJ)[0]; dist = np.full(len(x), np.nan)
        for i in sel:
            best = np.inf
            for c in ctree.query_ball_point(xz[i], 6.0):
                if CH[c] @ hd[i] < 0.7: continue
                best = min(best, math.hypot(*(C[c] - xz[i])))
            dist[i] = best
        dd = dist[sel]; ok = np.isfinite(dd); inn = shapely.contains_xy(inner, x[sel], z[sel])
        r['1_to_painted_centre_m'] = dict(samples=int(len(dd)), no_painted_lane_within_6m=int((~ok).sum()), p50_p90_p99=pct(dd[ok], [50, 90, 99]),
                                          inner_60m_p50_p90_p99=pct(dd[ok & inn], [50, 90, 99]), within_0_3m_share=round(float((dd[ok] <= 0.3).mean()), 4) if ok.any() else None)
        # 2
        P = shapely.points(x[sel], z[sel]); hits = QT.query(P, predicate='within'); same = np.zeros(len(sel), bool); other = np.zeros(len(sel), bool)
        for a, b in zip(*hits):
            if qh[b] @ hd[sel[a]] >= 0.7: same[a] = True
            elif qh[b] @ hd[sel[a]] <= -0.7: other[a] = True
        incw = shapely.contains_xy(CW, x[sel], z[sel]); intr = same | other
        _, si = stree.query(xz[sel]); deck = (D['level'][srow[si]] >= 2) & ~intr                    # (stage 4 lays no lanes on decks)
        incw &= ~deck
        r['2_share_of_lane_length'] = dict(travel_lane_its_way=round(float(same.mean()), 4), only_the_other_ways_lane=round(float((other & ~same).mean()), 4),
                                           parking_margin_or_bike=round(float((incw & ~intr).mean()), 4), on_a_deck_with_no_placed_lanes=round(float(deck.mean()), 4), outside_carriageway=round(float((~incw & ~intr & ~deck).mean()), 4),
                                           inner_60m_travel_lane_its_way=round(float(same[inn].mean()), 4) if inn.any() else None,
                                           inner_60m_parking_margin_or_bike=round(float((incw & ~intr)[inn].mean()), 4) if inn.any() else None)
        # 3
        okh = np.isfinite(sf); dy = np.abs(y - sf)
        r['3_height_to_surface_m'] = dict(lanes=dict(samples=int((lane & okh).sum()), p50_p95_max=pct(dy[lane & okh], [50, 95, 100])),
                                          junction_paths=dict(samples=int((~lane & okh).sum()), p50_p95_max=pct(dy[~lane & okh], [50, 95, 100])),
                                          no_surface=int((~okh).sum()))
        # 4
        gaps = {0: [], 1: []}; nob = {0: 0, 1: 0}
        for sx, sz, shx, shz, m, toLine, hasStop in S['stops']:
            n_ = np.array([sx, sz]); h = np.array([shx, shz]); best = None
            for B in stopbars:
                a, b = B[0], B[-1]; u = b - a; den = h[0] * -u[1] - h[1] * -u[0]
                if abs(den) < 0.3: continue
                v = a - n_; t = (v[0] * -u[1] - v[1] * -u[0]) / den; k = (h[0] * v[1] - h[1] * v[0]) / den
                if -0.2 <= k <= 1.2 and -4 <= t <= 15 and (best is None or abs(t) < abs(best)): best = t
            if best is None: nob[int(m)] += 1; continue
            gaps[int(m)].append(best - 0.225)
        r['4_first_car_nose_to_stop_bar_m'] = {('measured' if m else 'today'): dict(n=len(g), no_bar_ahead=nob[m], p5_p50_p95=pct(np.array(g), [5, 50, 95]),
                                               share_0_to_1_5m=round(float(((np.array(g) >= 0) & (np.array(g) <= 1.5)).mean()), 4) if g else None, over_the_bar=int((np.array(g) < 0).sum()) if g else 0)
                                               for m, g in gaps.items() if g or nob[m]}
        # 5
        L = np.array(S['links']); r['5_link_gap_m'] = dict(n=int(len(L)), over_0_3m=int((L > 0.3).sum()), p99_max=pct(L, [99, 100]))
        side = []; edge = []; isl = []; worst = []
        for k_ in np.unique(pid):
            ii = np.nonzero(pid == k_)[0]
            if len(ii) < 3: continue
            H = hd[ii]; c = np.abs(H[:-1, 0] * H[1:, 1] - H[:-1, 1] * H[1:, 0]); side.append(c)
            edge.append(~shapely.contains_xy(inner, x[ii[1:]], z[ii[1:]])); isl.append(lane[ii[1:]])
            j = int(np.argmax(c)); worst.append((float(c[j]), round(float(x[ii[j + 1]]), 1), round(float(z[ii[j + 1]]), 1), int(kind[ii[0]])))
        side = np.concatenate(side); edge = np.concatenate(edge); isl = np.concatenate(isl); worst.sort(reverse=True)
        r['5_sideways_per_metre_m'] = dict(lanes_p99_max=pct(side[isl], [99, 100]), lanes_near_edge_p99_max=pct(side[isl & edge], [99, 100]), junction_paths_p99_max=pct(side[~isl], [99, 100]),
                                           lanes_over_0_2=int((side[isl] > 0.2).sum()), worst=worst[:8])
        hi = np.argsort(-np.where(okh, dy, -1))[:6]; r['3_height_to_surface_m']['worst'] = [[round(float(x[i]), 1), round(float(z[i]), 1), round(float(dy[i]), 2), int(kind[i])] for i in hi]
        # 6
        tree = cKDTree(xz[lane]); hl = hd[lane]; why = collections.Counter(); un = 0
        for pl in painted:
            P = pl['P']; Hh = pl['H']; ins = shapely.contains_xy(setbox, P[:, 0], P[:, 1])
            if ins.sum() < 2: continue
            P, Hh = P[ins], Hh[ins]; folw = 0
            for q, h in zip(P, Hh):
                for c in tree.query_ball_point(q, 0.5):
                    if hl[c] @ h > 0.7: folw += 1; break
            if folw >= len(P) / 2: continue
            un += 1; Lm = LineString(P).length
            why['shorter than 10 m' if Lm < 10 else 'on a deck (stage 4 lays no lanes there)' if pl['deck'] else 'mostly in or by a junction area' if LineString(P).buffer(3).intersection(JU).area > 0.5 * LineString(P).buffer(3).area else 'other'] += 1
        r['6_painted_lanes_no_car_follows'] = dict(painted=len(painted), unfollowed=un, why=dict(why))
        r['stats'] = S['stats']; R[label] = r
    json.dump(R, open(od / 'trafficchecks.json', 'w'), indent=1); print(json.dumps(R, indent=1))


if __name__ == '__main__':
    main()
