"""Stage 4, step 5: the checks (README.md), the failures sorted into patterns, and the hand-over values.

Reads stations.npz, roads.json, lines.npz, lanecheck.npz, junctions.json, arms.json, snapshot queue/handover.json.
Writes checks.json, checks.txt, failures.json, handover.json.
"""
import sys, time, collections, json
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pcommon import OUT, SNAP, STATE, SRC, SHARE, LANE_MIN, LANE_MAX, F_SPIKE, F_TWO_CW, F_ON_MEDIAN, load_json, dump_json

SRCN = {v: k for k, v in SRC.items()}; SRCN[-1] = 'none'
STATEN = {v: k for k, v in STATE.items()}


def runs(mask, road):
    """(start, end) index pairs of consecutive True on the same road"""
    br = np.r_[True, (road[1:] != road[:-1])]
    st = np.nonzero(mask & (np.r_[True, ~mask[:-1]] | br))[0]
    en = []
    for a in st:
        b = a
        while b + 1 < len(mask) and mask[b + 1] and road[b + 1] == road[a]: b += 1
        en.append(b)
    return list(zip(st, en))


def pct(v, q): return [round(float(x), 2) for x in np.percentile(v, q)] if len(v) else None


def main():
    t0 = time.time()
    d = dict(np.load(OUT / 'stations.npz'))
    roads = load_json(OUT / 'roads.json')
    N = len(d['x']); road = d['road']
    stretches = [st for r in roads for st in r['stretches']]
    cls = np.array([r['cls'] for r in roads])[road]
    # station length weights
    s = d['s'].astype(float)
    sp = np.where(np.r_[road[1:] == road[:-1], False], np.r_[s[1:], 0] - s, 0)
    sm = np.where(np.r_[False, road[1:] == road[:-1]], s - np.r_[0, s[:-1]], 0)
    w = (sp + sm) / 2
    nyc = d['boro'] < 5
    ground = nyc & (d['level'] == 0)
    under = nyc & (d['level'] == 1)
    st_, src = d['state'], d['src']
    junc = st_ == STATE['junction']
    meas = np.isin(src, [SRC['roadbed'], SRC['roadbed_shared']]) & ~junc & np.isin(st_, [STATE['measured'], STATE['off_line']])
    km = lambda m: round(float(w[m].sum()) / 1000, 1)
    C = {}
    fails = []

    def fail(check, pattern, i, extra=None, length=None):
        f = dict(check=check, pattern=pattern, x=round(float(d['x'][i]), 1), z=round(float(d['z'][i]), 1),
                 road=roads[road[i]]['key'], way=int(d['way'][i]), s_way=round(float(d['s_way'][i]), 1))
        if length is not None: f['len_m'] = round(float(length), 1)
        if extra: f.update(extra)
        fails.append(f)

    # 1. measured both sides
    gl = km(ground); gj = km(ground & junc)
    C['1_measured_both_sides'] = dict(
        ground_km=gl, junction_km=gj, outside_junctions_km=round(gl - gj, 1),
        measured_km=km(ground & meas), share_of_ground_outside_junctions=round(km(ground & meas) / max(gl - gj, 1e-9), 4),
        by_source_km={SRCN[k]: km(ground & ~junc & (src == k)) for k in sorted(SRCN)},
        by_state_km={STATEN[k]: km(ground & (st_ == k)) for k in sorted(STATEN)},
        shared_kinds_km={k: km(ground & meas & (d['share'] == v)) for k, v in SHARE.items()},
        two_carriageways_one_way_km=km(ground & meas & ((d['flags'] & F_TWO_CW) > 0)),
        under_structure=dict(km=km(under), measured_km=km(under & meas)))
    # 2. centre offset
    c = (d['eL'].astype(float) + d['eR'].astype(float)) / 2
    m1 = ground & meas & (src == SRC['roadbed']) & ((d['flags'] & F_TWO_CW) == 0)
    m2 = ground & meas & (src == SRC['roadbed_shared'])
    C['2_centre_offset_m'] = dict(unshared_abs_p50_p95_p99=pct(np.abs(c[m1]), [50, 95, 99]),
                                  shared_abs_p50_p95=pct(np.abs(c[m2]), [50, 95]), all_measured_abs_p50_p95=pct(np.abs(c[ground & meas]), [50, 95]),
                                  unshared_signed_p50=pct(c[m1], [50]), stations=int(m1.sum()), over_3m_km=km(m1 & (np.abs(c) > 3)))
    # 3. width continuity
    wd = d['eL'].astype(float) - d['eR'].astype(float)
    nxt = np.r_[road[1:] == road[:-1], False]
    a = np.nonzero(nxt & ground & meas & np.r_[(ground & meas)[1:], False])[0]; b = a + 1
    dw = wd[b] - wd[a]; big = np.abs(dw) > 1.0
    arms = load_json(OUT / 'arms.json')['nodes']
    rn = load_json(OUT / 'road_nodes.json')
    jn_s = collections.defaultdict(list)   # road -> [(s of junction node, has piece)]
    for n in arms:
        for arm in n['arms']: jn_s[arm['road']].append((arm['s_node'], bool(n['pieces'])))
    pat3 = collections.Counter()
    dL = d['eL'][b].astype(float) - d['eL'][a]; dR = d['eR'][b].astype(float) - d['eR'][a]
    for k in np.nonzero(big)[0]:
        i, j = a[k], b[k]
        near = [(abs(s[i] - q), p) for q, p in jn_s.get(int(road[i]), [])]
        near = min(near) if near else (1e9, False)
        if near[0] < 30: p = 'next to a junction with a city piece' if near[1] else 'next to a junction drawn from edges'
        elif src[i] != src[j] or d['share'][i] != d['share'][j]: p = 'shared roadbed begins or ends'
        elif ((d['flags'][i] ^ d['flags'][j]) & (F_TWO_CW | F_ON_MEDIAN)): p = 'median begins or ends under the line'
        elif st_[i] != st_[j]: p = 'line leaves the roadbed'
        elif abs(dL[k]) > 1 and abs(dR[k]) < 0.3 or abs(dR[k]) > 1 and abs(dL[k]) < 0.3:
            p = 'one side steps (bay, kerb extension, slip lane)'
        else: p = 'both sides step'
        pat3[p] += 1
        fail('3 width step', p, i, dict(step_m=round(float(dw[k]), 2)))
    C['3_width_steps_over_1m'] = dict(pairs_tested=int(len(a)), steps=int(big.sum()), per_100km=round(big.sum() / max(km(ground & meas), 1e-9) * 100, 1),
                                      patterns=dict(pat3.most_common()))
    # 4. lanes outside the band
    lw = np.round(d['lane_w'].astype(float), 2)     # (cm: lanes squeezed or stretched to the band's ends sit on them, not a float's width outside)
    tested = ground & meas & np.isfinite(lw)
    out = tested & ((lw < LANE_MIN) | (lw > LANE_MAX))
    pat4 = collections.Counter(); pat4km = collections.Counter()
    sid = d['stretch']
    why = d['why']; nfs, nbs = d['n_fwd'].astype(int), d['n_bwd'].astype(int)
    for side, mm in (('narrow', tested & (lw < LANE_MIN)), ('wide', tested & (lw > LANE_MAX))):
        for i, j in runs(mm, sid):
            stt = stretches[sid[i]]
            nl = int(nfs[i] + nbs[i]); wb = int(np.bitwise_or.reduce(why[i:j + 1]))
            if side == 'wide':
                if (d['flags'][i:j + 1] & F_TWO_CW).any(): p = 'wide: one way spans a median'
                else: p = f"wide: {stt['lanes_src']} count, {nl} lane{'s' if nl > 1 else ''}"
            else:
                if j - i < 6: p = 'narrow: short taper (< 15 m)'
                elif wb & 128: p = 'narrow: short pinch (< 30 m), lanes kept'
                elif wb & 512: p = 'narrow: one lane per direction, no parking, roadbed still narrower'
                else: p = f"narrow: {stt['lanes_src']} count, other"
            L = float(w[i:j + 1].sum()); pat4[p] += 1; pat4km[p] += L / 1000
            fail('4 lane width', p, (i + j) // 2, dict(lane_w=round(float(np.nanmedian(lw[i:j + 1])), 2)), L)
    lsrc_km = collections.Counter(); psrc_km = collections.Counter(); bsrc_km = collections.Counter(); ow_km = collections.Counter()
    adj = collections.Counter()
    for stt in stretches:
        L = float(w[stt['i0']:stt['i1']][ground[stt['i0']:stt['i1']]].sum()) / 1000
        if L <= 0: continue
        lsrc_km[stt['lanes_src']] += L; psrc_km[stt['park_src']] += L; bsrc_km[stt['bike_src']] += L; ow_km[stt['oneway_src']] += L
        for x in stt['adjust']: adj[x] += 1
    le = np.round(d['lane_even'].astype(float), 2); bf = d['buffer'].astype(float)
    te = tested & np.isfinite(le)
    for i, j in runs(tested & (bf > 2.5), sid):
        stt = stretches[sid[i]]; L = float(w[i:j + 1].sum())
        p = f"margin > 2.5 m: {stt['lanes_src']} {stt['n_fwd_tag'] + stt['n_bwd_tag']} lane(s), placed {int(nfs[i] + nbs[i])}"
        pat4[p] += 1; pat4km[p] += L / 1000
        fail('4 lane width', p, (i + j) // 2, dict(buffer=round(float(np.median(bf[i:j + 1])), 2)), L)
    C['4_lane_width'] = dict(band=[LANE_MIN, LANE_MAX], stations_tested=int(tested.sum()), stations_outside=int(out.sum()),
                             before_allocation=dict(even_split_outside=int((te & ((le < LANE_MIN) | (le > LANE_MAX))).sum()),
                                                    narrow=int((te & (le < LANE_MIN)).sum()), wide=int((te & (le > LANE_MAX)).sum()),
                                                    p5_p50_p95=pct(le[te], [5, 50, 95])),
                             buffer_km={'> 0.3 m': km(tested & (bf > 0.3)), '> 1 m': km(tested & (bf > 1)), '> 2.5 m': km(tested & (bf > 2.5))},
                             parking_width_p5_p50_p95=pct(d['park_w'][tested & np.isfinite(d['park_w'])].astype(float), [5, 50, 95]),
                             share_outside=round(out.sum() / max(tested.sum(), 1), 4), km_outside=km(out),
                             narrow_km=km(tested & (lw < LANE_MIN)), wide_km=km(tested & (lw > LANE_MAX)),
                             lane_width_p5_p50_p95=pct(lw[tested], [5, 50, 95]),
                             runs_by_pattern=dict(pat4.most_common()), km_by_pattern={k: round(v, 1) for k, v in pat4km.most_common()},
                             lanes_source_km={k: round(v, 1) for k, v in lsrc_km.most_common()},
                             lanes_source_stretches=dict(collections.Counter(st['lanes_src'] for st in stretches)),
                             oneway_source_km={k: round(v, 1) for k, v in ow_km.most_common()},
                             parking_source_km={k: round(v, 1) for k, v in psrc_km.most_common()},
                             bike_source_km={k: round(v, 1) for k, v in bsrc_km.most_common()},
                             rule_adjustments=dict(adj.most_common()))
    # 4b. the lane policy (owner, 2026-12-13): placed against tagged, by reason
    from pcommon import WHY
    gm = ground & meas & np.isfinite(lw)
    tag_n = d['n_fwd_tag'].astype(int) + d['n_bwd_tag'].astype(int); pl_n = nfs + nbs
    C['4b_lane_policy'] = dict(
        km_tested=km(gm), km_changed=km(gm & ((why & 0x7f) > 0)),
        km_by_reason={WHY[q]: km(gm & ((why & q) > 0)) for q in sorted(WHY)},
        travel_lanes_km=dict(fewer=km(gm & (pl_n < tag_n)), same=km(gm & (pl_n == tag_n)), more=km(gm & (pl_n > tag_n))),
        margin_km={'> 0.3 m': km(gm & (bf > 0.3)), '> 1 m': km(gm & (bf > 1)), '> 2.5 m': km(gm & (bf > 2.5)), '>= 3.3 m (a lane wide)': km(gm & (bf >= 3.3))},
        stretches=len(stretches), stretches_changed=sum(1 for st in stretches if any(p['why'] for p in st.get('pieces', []))),
        pieces=sum(len(st.get('pieces', [])) for st in stretches))
    # 5. junctions
    J = load_json(OUT / 'junctions.json')
    jf = collections.Counter(); af = collections.Counter()
    for jj in J:
        for f in jj['flags']:
            jf[f] += 1
        for arm in jj['arms']:
            if arm.get('flag'): af[arm['flag']] += 1
        x, z = jj['nodes'][0]['x'], jj['nodes'][0]['z']
        bad = [f for f in jj['flags'] if f != 'arm without stop line']
        for f in bad: fails.append(dict(check='5 junction', pattern=f, x=x, z=z, junction=jj['id']))
        for arm in jj['arms']:
            if arm.get('flag'):
                fails.append(dict(check='5 junction arm', pattern=arm['flag'], x=x, z=z, junction=jj['id'], road=arm['key']))
    narms = sum(len(j['arms']) for j in J)
    # agreement of the edge rule with the city's pieces, on arms of piece junctions
    agree = [abs(a['mouth_d'] - a['piece_exit_d']) for n in arms if n['pieces'] for a in n['arms']
             if a['mouth_d'] is not None and a['piece_exit_d'] is not None]
    C['5_junctions'] = dict(junctions=len(J), nodes=len(arms), by_source=dict(collections.Counter(j['source'] for j in J)),
                            multi_node=sum(len(j['nodes']) > 1 for j in J), flags=dict(jf.most_common()),
                            failed_polygon=sum(1 for j in J if any(f in ('polygon empty', 'node off the roadbed', 'piece not in tile') for f in j['flags'])),
                            arms=narms, arm_flags=dict(af.most_common()),
                            arms_with_stop_line=sum(1 for j in J for a in j['arms'] if 'stop' in a),
                            continuation_pairs=sum(len(j['continues']) for j in J),
                            edge_rule_vs_city_piece_m_p50_p90=pct(np.array(agree), [50, 90]), edge_rule_vs_piece_n=len(agree),
                            plain_joins=len(load_json(OUT / 'joins.json')))
    # 6. no roadbed
    nr = ground & (st_ == STATE['no_roadbed'])
    by = collections.defaultdict(dict)
    bn = d['boro_names']
    for b_ in range(5):
        for c_ in sorted(set(cls[nr])):
            v = km(nr & (d['boro'] == b_) & (cls == c_))
            if v > 0: by[str(bn[b_])][c_] = v
    pat6 = collections.Counter(); pat6km = collections.Counter()
    rd = d['rb_dist'].astype(float)
    for i, j in runs(nr, road):
        dist = np.nanmedian(rd[i:j + 1]) if np.isfinite(rd[i:j + 1]).any() else 999
        cs = cls[i]
        if dist < 0.5: p = 'on the roadbed, an edge more than 40 m away (plaza, lot, wide area)'
        elif dist <= 10: p = 'roadbed 3-10 m from the line'
        elif cs in ('residential', 'unclassified', 'living_street') and (d['cscl_fid'][i:j + 1] < 0).all(): p = 'no outline, no CSCL: private, park or housing road'
        elif cs.endswith('_link') or cs in ('motorway', 'trunk'): p = 'no outline: highway or ramp at grade'
        elif (src[i:j + 1] == SRC['cscl_width']).any(): p = 'no outline, CSCL street'
        else: p = 'no outline, other'
        if j - i < 4 and dist > 10: p = 'short gap (< 10 m), no outline'
        L = float(w[i:j + 1].sum()); pat6[p] += 1; pat6km[p] += L / 1000
        fail('6 no roadbed', p, (i + j) // 2, dict(cls=cs, rb_dist=round(float(dist), 1)), L)
    C['6_no_roadbed'] = dict(km=km(nr), share_of_ground=round(km(nr) / max(gl, 1e-9), 4), by_borough_class_km=by,
                             runs_by_pattern=dict(pat6.most_common()), km_by_pattern={k: round(v, 1) for k, v in pat6km.most_common()},
                             fallback_source_km={'cscl_width': km(nr & (src == SRC['cscl_width'])), 'class_rule': km(nr & (src == SRC['class_rule'])),
                                                 'interpolated': km(nr & (src == SRC['interpolated']))})
    # 7. lane lines outside the roadbed
    L = np.load(OUT / 'lines.npz'); lc = np.load(OUT / 'lanecheck.npz')['outside']
    n = L['i1'] - L['i0']; li = np.repeat(np.arange(len(n)), n); vrow = L['i0'][li] + (np.arange(len(li)) - L['off_start'][li])
    t = np.isfinite(lc) & ground[vrow]
    bad = t & (lc > 0.1)
    kind = L['kind'][li]
    pat7 = collections.Counter()
    for v in np.nonzero(bad)[0]:
        i = vrow[v]
        if (d['flags'][i] & F_TWO_CW): p = 'one way spans a median'
        elif d['share'][i]: p = 'shared roadbed'
        elif lw[i] < LANE_MIN: p = 'narrow street (strips wider than the roadbed)'
        else:
            nb = [q for q in (i - 1, i + 1) if 0 <= q < N and road[q] == road[i]]
            p = 'next to a junction or width step' if any(st_[q] == STATE['junction'] or abs(wd[q] - wd[i]) > 0.5 for q in nb) else 'curve or other'
        pat7[p] += 1
    for v in np.nonzero(bad)[0][::10]:
        i = vrow[v]; fail('7 lane line off roadbed', 'lane line outside roadbed', i, dict(kind=str(kind[v]), out_m=round(float(lc[v]), 2)))
    C['7_lane_lines_outside_roadbed'] = dict(vertices_tested=int(t.sum()), over_0_1m=int(bad.sum()), over_0_5m=int((t & (lc > 0.5)).sum()),
                                             share=round(bad.sum() / max(t.sum(), 1), 6), by_kind=dict(collections.Counter(kind[bad].tolist())),
                                             patterns=dict(pat7.most_common()))
    # hand-over values
    H = load_json(SNAP / 'queue/handover.json')
    wayrows = collections.defaultdict(list)
    absw = np.abs(d['way'])
    order = np.argsort(absw); sw = absw[order]
    hv = []
    for h in H:
        lo, hi = np.searchsorted(sw, h['way']), np.searchsorted(sw, h['way'], 'right')
        rows = order[lo:hi]
        rec = dict(id=h['id'], edge=h['edge'], way=h['way'], name=h['name'], x=h['x'], z=h['z'])
        if not len(rows): rec['flag'] = 'way not in stage 4 (outside the five boroughs)'; hv.append(rec); continue
        k = rows[np.argmin(np.hypot(d['x'][rows] - h['x'], d['z'][rows] - h['z']))]
        stt = stretches[d['stretch'][k]]
        rec.update(road=roads[road[k]]['key'], s_way=round(float(d['s_way'][k]), 1), dist_m=round(float(np.hypot(d['x'][k] - h['x'], d['z'][k] - h['z'])), 1),
                   level=['ground', 'under', 'deck', 'tunnel'][d['level'][k]], state=STATEN[int(st_[k])], width_src=SRCN[int(src[k])],
                   width_m=None if not np.isfinite(wd[k]) else round(float(wd[k]), 2),
                   centre_offset_m=None if not np.isfinite(c[k]) else round(float(c[k]), 2),
                   lanes_fwd=stt['n_fwd'], lanes_bwd=stt['n_bwd'], oneway=stt['oneway'], lanes_src=stt['lanes_src'],
                   park_r=stt['park_r'], park_l=stt['park_l'], park_src=stt['park_src'], bike_r=stt['bike_r'], bike_l=stt['bike_l'],
                   lane_w=None if not np.isfinite(lw[k]) else round(float(lw[k]), 2), stage2_width_m=h.get('width_m'), stage2_width_src=h.get('width_src'))
        if st_[k] == STATE['junction']:
            # the nearest non-junction station on the same road
            r = roads[road[k]]; rr = np.arange(r['i0'], r['i1']); okk = rr[st_[rr] != STATE['junction']]
            if len(okk):
                q = okk[np.argmin(np.abs(okk - k))]; rec['width_m'] = round(float(wd[q]), 2) if np.isfinite(wd[q]) else None
                rec['note'] = f'crossing inside a junction; width from {abs(float(s[q] - s[k])):.0f} m away'
        hv.append(rec)
    dump_json(hv, OUT / 'handover.json', indent=1)
    hs = collections.Counter((h.get('width_src') or h.get('flag')) for h in hv)
    C['handover'] = dict(crossings=len(hv), by_width_source=dict(hs.most_common()),
                         by_level=dict(collections.Counter(h.get('level') for h in hv)))
    C['wall_s'] = round(time.time() - t0, 1)
    dump_json(C, OUT / 'checks.json', indent=1)
    dump_json(fails, OUT / 'failures.json')
    txt = json.dumps(C, indent=1)
    (OUT / 'checks.txt').write_text(txt)
    print(txt[:6000])
    print(f'checks: {len(fails)} failures, {time.time() - t0:.0f}s')


if __name__ == '__main__':
    main()
