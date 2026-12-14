#!/usr/bin/env python3
"""Stage 7 prototype checks (area B): markings against the city's measured roadbed and stage 4's junction areas.

  python -I checks.py PAINTDIR [BEFORE_STATIONS.npz]  (reads PAINTDIR/marks.json from paint.py, PAINTDIR/today_marks.json
                                                      from today.mjs) -> PAINTDIR/checks7.json

  1 share of marking length inside the measured roadbed (city roadbed minus medians, 5 cm tolerance), by kind
  2 edge lines to the kerb (the carriageway's outline), sampled every 1 m: p50, p95 (today: no edge lines are painted; its
    lanes end at the rule carriageway edge +-hw, measured the same way)
  3 marking length inside a junction area polygon (5 cm in from its outline), stop bars and crosswalks excepted
  4 crosswalk span against the carriageway's width under it (kerb to kerb)
  5 lane widths in 2.6-4.6 m, stations of ground roads in the set outside junctions (stage 4)
"""
import sys, json, collections
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import LineString, Polygon, box as sbox, Point
from shapely.ops import unary_union
REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'tools/proto/plan'))
from pcommon import OUT as PLAN, STATE, SRC, LANE_MIN, LANE_MAX, load_json  # noqa: E402
sys.path.insert(0, str(REPO / 'tools/proto/city'))
import city  # noqa: E402


def pct(v, q): return [round(float(x), 2) for x in np.percentile(v, q)] if len(v) else None


def main():
    pd = Path(sys.argv[1]); after = load_json(pd / 'marks.json'); today = load_json(pd / 'today_marks.json')
    SET = after['set']; setbox = sbox(*SET); bb = (SET[0] - 60, SET[1] - 60, SET[2] + 60, SET[3] + 60)
    RB = unary_union([g.buffer(0) for g, _ in city.shapes('roadbed', bb) if g.geom_type.endswith('Polygon')])
    MD = unary_union([g.buffer(0) for g, _ in city.shapes('median', bb) if g.geom_type.endswith('Polygon')])
    CW = RB.difference(MD); CWt = CW.buffer(0.05); kerb = CW.boundary; shapely.prepare(CWt)
    J = [j for j in load_json(PLAN / 'junctions.json') if j['polygon'] and any(SET[0] - 60 < n['x'] < SET[2] + 60 and SET[1] - 60 < n['z'] < SET[3] + 60 for n in j['nodes'])]
    JU = unary_union([Polygon(rg[0], rg[1:]).buffer(0) for j in J for rg in j['polygon'] if len(rg[0]) >= 3]); JUi = JU.buffer(-0.05)
    R = {}

    def lines_of(ms, kinds=None):
        out = collections.defaultdict(list)
        for m in ms:
            if 'pts' not in m or len(m['pts']) < 2 or (kinds and m['kind'] not in kinds): continue
            g = LineString(m['pts']).intersection(setbox)
            if not g.is_empty: out[m['kind']].append(g)
        return out
    A = lines_of(after['marks']); T = lines_of(today['lines'])
    for name, L in (('after', A), ('today', T)):
        r = {}
        for k, gs in L.items():
            tot = sum(g.length for g in gs); ins = sum(g.intersection(CWt).length for g in gs); inj = sum(g.intersection(JUi).length for g in gs)
            r[k] = dict(m=round(tot, 1), inside_roadbed_share=round(ins / max(tot, 1e-9), 4), inside_junction_m=round(inj, 1))
        R[f'1_3_{name}_by_kind'] = r
        paint_kinds = [k for k in r if k not in ('rule edge', 'stop')]
        tot = sum(r[k]['m'] for k in paint_kinds)
        R[f'1_{name}_inside_roadbed_share'] = round(sum(r[k]['m'] * r[k]['inside_roadbed_share'] for k in paint_kinds) / max(tot, 1e-9), 4)
        R[f'3_{name}_inside_junction_m'] = round(sum(r[k]['inside_junction_m'] for k in paint_kinds), 1)
        R[f'{name}_painted_m'] = round(tot, 1)
    # 2: edge lines to the kerb
    def kerb_d(gs):
        d, out_ = [], 0
        for g in gs:
            for p in shapely.get_parts(g):
                if p.length < 1: continue
                ss = np.arange(0, p.length, 1.0); P = shapely.line_interpolate_point(p, ss)
                d.append(shapely.distance(kerb, P)); out_ += int((~shapely.contains_xy(CWt, *shapely.get_coordinates(P).T)).sum())
        d = np.concatenate(d) if d else np.zeros(0)
        return dict(samples=int(len(d)), p50_p95=pct(d, [50, 95]), within_0_5m=round(float((d <= 0.5).mean()), 4) if len(d) else None, outside_roadbed=out_)
    R['2_after_edge_lines_to_kerb_m'] = kerb_d(A.get('edge', []))
    R['2_after_median_lines_to_median_kerb_m'] = kerb_d(A.get('median', []))
    R['2_today_rule_edge_to_kerb_m'] = dict(kerb_d(T.get('rule edge', [])), note='no edge line is painted today; its lanes end here')
    # 4: crosswalks
    def span_at(x, z, nx, nz):
        g = LineString([(x - nx * 30, z - nz * 30), (x + nx * 30, z + nz * 30)]).intersection(CW.union(JU))
        for p in shapely.get_parts(g):
            if p.geom_type == 'LineString' and p.distance(Point(x, z)) < 0.5: return p.length
        return None
    cov_a = []
    for m in after['marks']:
        if m['kind'] != 'crosswalk': continue
        b0, b1 = np.array(m['bars'][0]), np.array(m['bars'][-1]); c0, c1 = b0.mean(0), b1.mean(0); mid = (c0 + c1) / 2
        v = c1 - c0; l = np.hypot(*v)
        if l < 1e-6: continue
        w = span_at(mid[0], mid[1], v[0] / l, v[1] / l)
        if w: cov_a.append((l + 0.6) / w)
    cov_t = []
    for zb in today['zebras']:
        if not setbox.contains(Point(zb['x'], zb['z'])): continue
        w = span_at(zb['x'], zb['z'], zb['nx'], zb['nz'])
        if w: cov_t.append(2 * zb['half'] / w)
    R['4_crosswalk_span_over_kerb_to_kerb'] = dict(after=dict(n=len(cov_a), p5_p50_p95=pct(np.array(cov_a), [5, 50, 95])),
                                                  today=dict(n=len(cov_t), p5_p50_p95=pct(np.array(cov_t), [5, 50, 95])))
    R['stop_bars'] = dict(after=sum(1 for m in after['marks'] if m['kind'] == 'stop'), today=0)
    # 5: lane widths, stations in the set
    for name, f in (('after', PLAN / 'stations.npz'), ('before', sys.argv[2] if len(sys.argv) > 2 else None)):
        if not f: continue
        z = np.load(f); x, zz = z['x'], z['z']
        m = (x >= SET[0]) & (x < SET[2]) & (zz >= SET[1]) & (zz < SET[3]) & (z['level'] == 0) & (z['state'] != STATE['junction']) & np.isin(z['src'], [SRC['roadbed'], SRC['roadbed_shared']])
        lw = np.round(z['lane_w'][m].astype(float), 2); lw = lw[np.isfinite(lw)]
        R[f'5_{name}_lane_width'] = dict(stations=int(len(lw)), in_band_share=round(float(((lw >= LANE_MIN) & (lw <= LANE_MAX)).mean()), 4),
                                         narrow=int((lw < LANE_MIN).sum()), wide=int((lw > LANE_MAX).sum()), p5_p50_p95=pct(lw, [5, 50, 95]))
    json.dump(R, open(pd / 'checks7.json', 'w'), indent=1); print(json.dumps(R, indent=1))


if __name__ == '__main__':
    main()
