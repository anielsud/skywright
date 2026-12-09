#!/usr/bin/env python3
"""Step 5 (#638): fill the surfaces the LiDAR can't see, with the NBI clearances as fixed points.

    ~/Development/skywright/.cache/lidar-venv/bin/python tools/proto/surface/s5_fill.py [A B]

5a UNDER DECKS. Each patch of step 4's 'deck over a ground street' cells (the lower street's footprint under the deck) gets a
   smooth (harmonic) surface from its measured edges: the paved, non-deck cells touching it, at their measured heights.
   EDGE-ONLY first; then, where an NBI bridge over a HIGHWAY (item 54A = H) is matched to this crossing, the cells at the
   crossing are pinned to TOP - DEPTH - NBI 54B and the patch is solved again (FINAL).
5b STALE stretches (step 4: outline newer than the 2017 LiDAR): heights from the stretch's measured ends, plus, where an NBI
   bridge built after 2017 is carried by the stretch over something we measure, a fixed point LOWER + NBI 54B + DEPTH there;
   piecewise linear along the way.
5c EVERY NBI BRIDGE in the area: matched to the crossing of its carried road (OSM name / ref / *_link for 'RAMP') and its
   feature below (54A H: an OSM road by name / ref; R: the OSM rail lines), nearest the NBI point (<= 150 m). There:
   TOP = the measured deck (step 2), LOWER = the edge-only fill (H, under a patch) or the bare-earth DEM (interpolated under
   the deck; rail beds), OURS = TOP - LOWER - DEPTH. Reported against 54B, with the implied structure depth TOP - LOWER - 54B.
DEPTH: 2.0 m by default (owner, #638); each bridge with an NBI 54B its own (deck top - surface below - 54B, clamped 1-3 m).
Writes out/s5_<area>.npz/.json and s5_<area>_xs.png (Bronx River Ave under the viaduct, the expressway under the Sheridan
ramp, the stale Sheridan link's profile).
"""
import csv, json, math, re, sys
from pathlib import Path
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree
sys.path.insert(0, str(Path(__file__).parent)); import common as C
from s4_assign import sample, DRIVE

DEPTH = 2.0  # (#638 answer 1: the default; a bridge with an NBI clearance gets its own, deck top - surface below - 54B, clamped to 1-3 m)
DMIN, DMAX = 1.0, 3.0

def harmonic(H0, fixed, solve, it=3000):
    """Jacobi: cells in `solve` relax to their 4-neighbours' mean; `fixed` cells hold H0"""
    H = np.where(fixed, H0, np.nan); known = fixed.copy()
    # seed the unknowns with the mean of the fixed values
    H[solve & ~fixed] = np.nanmean(H0[fixed]) if fixed.any() else 0
    act = solve & ~fixed
    for _ in range(it):
        P = np.pad(H, 1, constant_values=np.nan); st = np.stack([P[:-2, 1:-1], P[2:, 1:-1], P[1:-1, :-2], P[1:-1, 2:]])
        with np.errstate(all='ignore'): m = np.nanmean(st, 0)
        H = np.where(act & np.isfinite(m), m, H)
    return H

def norm(s):
    s = s.upper().replace("'", '').strip()
    for a, b in ((' AVE', ' AVENUE'), (' AV', ' AVENUE'), (' ST', ' STREET'), ('EAST ', 'E '), ('VLGE', 'VILLAGE'), ('RTE ', ''), ('I278', 'I 278')):
        s = s.replace(a, b)
    return re.sub(r'(\d+)(ST|ND|RD|TH)\b', r'\1', s)

def matches(desc, w):
    t = w['tags']; nm = norm(t.get('name', '')); ref = t.get('ref', '').upper(); d = norm(desc)
    if 'I 278' in d or 'BRUCKNER EXPRESS' in d: return '278' in ref or 'BRUCKNER EXPRESSWAY' in nm
    if d.startswith('RAMP'): return t.get('highway', '').endswith('_link')
    words = [x for x in d.replace('/', ' ').split() if len(x) > 2 and x not in ('AVENUE', 'STREET', 'PATH', 'PED', 'SHARED', 'USE')]
    return bool(words) and all(x in nm.replace('EAST ', 'E ') for x in words[:2])

def crossings(A, B):
    out = []
    for wa in A:
        Pa = np.stack([wa['x'], wa['z']], 1)
        for wb in B:
            Pb = np.stack([wb['x'], wb['z']], 1)
            for i in range(len(Pa) - 1):
                for j in range(len(Pb) - 1):
                    d1 = Pa[i + 1] - Pa[i]; d2 = Pb[j + 1] - Pb[j]; den = d1[0] * d2[1] - d1[1] * d2[0]
                    if abs(den) < 1e-9: continue
                    w0 = Pb[j] - Pa[i]; t = (w0[0] * d2[1] - w0[1] * d2[0]) / den; s = (w0[0] * d1[1] - w0[1] * d1[0]) / den
                    if 0 <= t <= 1 and 0 <= s <= 1: out.append((Pa[i] + d1 * t, wa, wb))
    return out

def run(a):
    s2 = np.load(C.OUT / f's2b_{a}.npz'); s4 = np.load(C.OUT / f's4_{a}.npz')
    M, deck, top, dem = s2['M'], s2['deck'], s2['road'].astype(float), s2['dem'].astype(float)
    own, stacked, stale, h4 = s4['own'], s4['stacked'], s4['stale'], s4['height'].astype(float)
    x0, z0 = float(s2['x0']), float(s2['z0']); nz, nx = M.shape; paved = M > 0
    cell = lambda x, z: (int(x - x0), int(z - z0))
    inb = lambda i, j: 0 <= i < nx and 0 <= j < nz
    osm = C.osm_ways(a); byid = {w['id']: w for w in osm}
    ways = [byid[i] for i in s4['wayid']]
    # NBI records in the area
    nbi = []
    with open(C.CACHE / 'nbi/NY2025.txt', newline='', encoding='latin-1') as fh:
        for r in csv.DictReader(fh, quotechar="'"):
            try:
                la, lo = r['LAT_016'].strip(), r['LONG_017'].strip(); lat = int(la[:2]) + int(la[2:4]) / 60 + int(la[4:]) / 100 / 3600; lon = -(int(lo[:3]) + int(lo[3:5]) / 60 + int(lo[5:]) / 100 / 3600)
            except (ValueError, KeyError): continue
            x, z = C.ll2game(lon, lat); bx0, bz0, bx1, bz1 = C.box(a)
            if bx0 - 50 < x < bx1 + 50 and bz0 - 50 < z < bz1 + 50:
                u = r['VERT_CLR_UND_054B'].strip()
                try: u = float(u)
                except ValueError: u = None
                nbi.append({'id': r['STRUCTURE_NUMBER_008'].strip(), 'carries': r['FACILITY_CARRIED_007'].strip(" '"), 'over': r['FEATURES_DESC_006A'].strip(" '"),
                            'year': int(r['YEAR_BUILT_027']), 'ref': r['VERT_CLR_UND_REF_054A'].strip(), 'nbi_m': u, 'x': float(x), 'z': float(z)})
    # 5c (part 1): match every bridge to a crossing
    rail = [w for w in osm if w['tags'].get('railway') in ('rail', 'light_rail', 'subway')]
    for b in nbi:
        car = [w for w in osm if w['tags'].get('highway') and matches(b['carries'], w)]
        low = rail if b['ref'] == 'R' else [w for w in osm if w['tags'].get('highway') and matches(b['over'], w)] if b['ref'] == 'H' else []
        cs = [(np.hypot(c[0] - b['x'], c[1] - b['z']), c, wa, wb) for c, wa, wb in crossings(car, low)] if car and low else []
        cs = [c for c in cs if c[0] <= 150]
        b['match'] = None
        if cs:
            d_, c, wa, wb = min(cs, key=lambda q: q[0]); b['match'] = {'x': round(float(c[0]), 1), 'z': round(float(c[1]), 1), 'carried_way': wa['id'], 'lower': wb['id'], 'lower_name': wb['tags'].get('name') or wb['tags'].get('railway'), 'dist_to_nbi_point_m': round(float(d_))}
    # 5a under decks
    lab, nl = ndimage.label(stacked)
    edge_fill = np.full(M.shape, np.nan); final = np.full(M.shape, np.nan); patches = []
    for q in range(1, nl + 1):
        P = lab == q
        if P.sum() < 10: continue
        # (the edge: measured paved cells round the patch below the deck that covers it (> 2 m under its top): the lower
        # street's own surface, at grade or on a lower structure of its own)
        ring = ndimage.binary_dilation(P, iterations=2) & ~P & paved & np.isfinite(top) & (top < np.nanmedian(top[P]) - 2)
        # (only the lower street's own measured cells: the way(s) passing under, i.e. the owners of the ring cells)
        if not ring.any():  # (the lower street's own surface may lie beyond a wider upper deck: look further, solve across the gap)
            near = ndimage.binary_dilation(P, iterations=10); ring = near & ~P & paved & np.isfinite(top) & (top < np.nanmedian(top[P]) - 2)
            ring &= ndimage.binary_dilation(P | (near & paved & ~ring), iterations=1)
        if not ring.any(): patches.append({'cells': int(P.sum()), 'note': 'no measured edge below the deck within 10 m'}); continue
        H0 = np.where(ring, top, np.nan); solve = (ndimage.binary_dilation(P, iterations=10) & (paved | P)) if not (ndimage.binary_dilation(P, iterations=2) & ring).any() else (P | ring)
        e = harmonic(H0, ring, solve); src_ = 'harmonic from measured edges'
        if ring.sum() < 20 and np.isfinite(dem[P]).all():  # (too few edges: the bare-earth DEM, itself a TIN across the gap from all the ground round it)
            e = dem.copy(); src_ = 'bare-earth DEM (too few measured edges)'
        edge_fill[P] = e[P]
        fixed = ring.copy(); H1 = H0.copy(); pins = []
        for b in nbi:
            m_ = b.get('match')
            if not m_ or b['ref'] != 'H' or not b['nbi_m']: continue
            i, j = cell(m_['x'], m_['z'])
            if not inb(i, j) or not P[max(0, j - 3):j + 4, max(0, i - 3):i + 4].any(): continue
            for dj in range(-1, 2):
                for di in range(-1, 2):
                    ii, jj = i + di, j + dj
                    dep = float(np.clip(top[jj, ii] - e[jj, ii] - b['nbi_m'], DMIN, DMAX)) if np.isfinite(e[jj, ii]) else DEPTH
                    lim = top[jj, ii] - dep - b['nbi_m']
                    # (NBI 54B is the MINIMUM clearance: the street may sit lower, never higher. Pinned only where the edge fill
                    # leaves less than it)
                    if inb(ii, jj) and P[jj, ii] and np.isfinite(top[jj, ii]) and e[jj, ii] > lim + 0.05: fixed[jj, ii] = True; H1[jj, ii] = lim
            pins.append(b['id'] + (' (applied)' if (fixed & P).any() else ' (not needed: the edge fill already clears it)'))
        f = harmonic(np.where(fixed & P, H1, e), fixed | (ring & False), solve) if (fixed & P).any() else e
        if (fixed & P).any(): f = harmonic(np.where(fixed, H1, np.nan), fixed, solve)
        final[P] = f[P]
        jj, ii = np.nonzero(P)
        patches.append({'fill': src_, 'cells': int(P.sum()), 'x': round(float(ii.mean() + x0)), 'z': round(float(jj.mean() + z0)), 'edge_cells': int(ring.sum()), 'nbi_pins': pins,
                        'deck_top_m': round(float(np.nanmedian(top[P])), 2), 'lower_edge_only_m': round(float(np.nanmedian(e[P])), 2), 'lower_final_m': round(float(np.nanmedian(f[P])), 2)})
    # 5c (part 2): clearances
    for b in nbi:
        m_ = b.get('match'); b['ours'] = None
        if b['ref'] == 'N' or not b['nbi_m']: b['note'] = 'NBI 54A: no highway/rail below (water, path, utility): no clearance'; continue
        if not m_: b['note'] = 'no crossing of its carried road and the feature below found within 150 m'; continue
        i, j = cell(m_['x'], m_['z'])
        if not inb(i, j): b['note'] = 'crossing outside the area grid'; continue
        win = (slice(max(0, j - 2), j + 3), slice(max(0, i - 2), i + 3))
        dk = deck[win]; tp = np.where(dk, top[win], np.nan)
        if not np.isfinite(tp).any(): b['note'] = 'no 2017 deck measured at the crossing' + (' (built after 2017)' if b['year'] > 2017 else ''); continue
        T = float(np.nanmax(tp))
        ef = edge_fill[win]; low = float(np.nanmin(ef)) if np.isfinite(ef).any() else float(np.nanmin(dem[win])); src = 'edge-only fill' if np.isfinite(ef).any() else 'bare-earth DEM (interpolated under the deck)'
        ours = T - low - DEPTH; dep = float(np.clip(T - low - b['nbi_m'], DMIN, DMAX)); own_ = T - low - dep
        b.update(ours={'deck_top_m': round(T, 2), 'lower_m': round(low, 2), 'lower_from': src, 'clearance_default_depth_m': round(ours, 2), 'diff_default_vs_nbi_m': round(ours - b['nbi_m'], 2),
                       'implied_depth_m': round(T - low - b['nbi_m'], 2), 'bridge_depth_m': round(dep, 2), 'clearance_m': round(own_, 2), 'diff_vs_nbi_m': round(own_ - b['nbi_m'], 2)})
        if np.isfinite(final[win]).any() and np.isfinite(ef).any():
            b['ours']['clearance_after_pin_m'] = round(T - float(np.nanmin(final[win])) - b['ours']['bridge_depth_m'], 2)
    # 5b stale stretches
    stale_out = []; h5 = h4.copy()
    for k in sorted(set(own[stale].tolist())):
        if k < 0: continue
        w = ways[k]; S, _ = sample(np.stack([w['x'], w['z']], 1), 1.0)
        cj, ci = np.nonzero(stale & (own == k)); sidx = cKDTree(S).query(np.stack([ci + x0 + .5, cj + z0 + .5], 1))[1]
        r0, r1 = int(sidx.min()), int(sidx.max())
        def endh(q):
            # (the measured, non-stale pavement within 12 m of the stretch's end: its median height)
            # (the NEAREST measured, non-stale paved cell beyond the stretch's end, within 12 m: where the stretch joins)
            i, j = cell(*S[q]); best = None
            for dj in range(-12, 13):
                for di in range(-12, 13):
                    ii, jj = i + di, j + dj
                    if inb(ii, jj) and paved[jj, ii] and not stale[jj, ii] and np.isfinite(top[jj, ii]):
                        d_ = math.hypot(di, dj)
                        if best is None or d_ < best[0]: best = (d_, float(top[jj, ii]))
            return (q, best[1]) if best else (None, None)
        qa, ha = endh(r0); qb, hb = endh(r1)
        pts = [(q, h) for q, h in ((qa, ha), (qb, hb)) if q is not None]
        pin = None
        for b in nbi:
            m_ = b.get('match')
            if b['year'] > 2017 and b['nbi_m'] and m_ and m_['carried_way'] == w['id']:
                s_ = int(np.argmin(np.hypot(*(S - [m_['x'], m_['z']]).T)))
                if r0 - 5 <= s_ <= r1 + 5:
                    i, j = cell(m_['x'], m_['z']); lowv = dem[j, i] if inb(i, j) else np.nan
                    if np.isfinite(lowv): pin = (s_, float(lowv) + b['nbi_m'] + DEPTH, b['id']); pts.append(pin[:2])
        pts.sort()
        if len(pts) >= 2:
            qs, hs = zip(*pts); h5[cj, ci] = np.interp(sidx, qs, hs)
        d17 = [abs(h5[j_, i_] - top[j_, i_]) for j_, i_ in zip(cj, ci) if np.isfinite(top[j_, i_])]
        stale_out.append({'max_abs_vs_2017_m': round(float(max(d17)), 2) if d17 else None, 'median_abs_vs_2017_m': round(float(np.median(d17)), 2) if d17 else None, 'way': w['id'], 'name': w['tags'].get('name', ''), 'stations': [r0, r1], 'ends_m': [ha, hb], 'nbi_pin': pin, 'profile_points': [(int(q), round(h, 2)) for q, h in pts]})
    # 5b' the post-2017 structures with NO roadbed outline (step 4: filed as Transportation Structures): no footprint to fill
    # yet, but their centre-line height profile from the measured ends plus the NBI pins, for step 7 to use with a footprint
    s4j = json.loads((C.OUT / f's4_{a}.json').read_text()); prof_out = []
    seen_ = set()
    for sw in s4j.get('stale_ways', []):
        if not sw.get('class', '').startswith('no roadbed') or sw['way'] not in byid or sw['way'] in seen_: continue
        seen_.add(sw['way'])
        w = byid[sw['way']]; S, _ = sample(np.stack([w['x'], w['z']], 1), 1.0)
        idx_in = [q for q in range(len(S)) if inb(*cell(*S[q]))]
        if len(idx_in) < 10: continue
        def nearest(q):
            i, j = cell(*S[q]); best = None
            for dj in range(-12, 13):
                for di in range(-12, 13):
                    ii, jj = i + di, j + dj
                    if inb(ii, jj) and paved[jj, ii] and np.isfinite(top[jj, ii]):
                        d_ = math.hypot(di, dj)
                        if best is None or d_ < best[0]: best = (d_, float(top[jj, ii]))
            return best[1] if best else None
        pts = [(q, h) for q, h in ((idx_in[0], nearest(idx_in[0])), (idx_in[-1], nearest(idx_in[-1]))) if h is not None]
        pins_ = []
        for b in nbi:
            m_ = b.get('match')
            if m_ and m_['carried_way'] == w['id'] and b['nbi_m']:
                q = int(np.argmin(np.hypot(*(S - [m_['x'], m_['z']]).T))); i, j = cell(m_['x'], m_['z'])
                if inb(i, j) and np.isfinite(dem[j, i]): h_ = float(dem[j, i]) + b['nbi_m'] + DEPTH; pts.append((q, h_)); pins_.append({'nbi': b['id'], 'over': b['over'], 'lower_m': round(float(dem[j, i]), 2), '54B': b['nbi_m'], 'deck_top_m': round(h_, 2)})
        pts.sort()
        prof_out.append({'way': w['id'], 'hw': w['tags'].get('highway'), 'in_area_m': len(idx_in), 'profile_points': [(int(q), round(h, 2)) for q, h in pts], 'nbi_pins': pins_})
    # final surface: step 4 heights, stale stretches re-done, plus the lower surfaces (kept separate: two levels)
    st = {'area': a, 'depth_assumed_m': DEPTH, 'patches': patches, 'stale': stale_out, 'no_outline_profiles': prof_out, 'bridges': nbi}
    np.savez_compressed(C.OUT / f's5_{a}.npz', height=h5.astype(np.float32), lower=final.astype(np.float32), lower_edge=edge_fill.astype(np.float32), x0=x0, z0=z0)
    (C.OUT / f's5_{a}.json').write_text(json.dumps(st, indent=1, default=lambda o: o.tolist() if hasattr(o, 'tolist') else str(o)))
    # cross-sections
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    secs = []
    if a == 'A':
        for nm, wid in (('Bronx River Ave under the Bruckner viaduct', 46689489), ('Bruckner Expy under the Sheridan ramp', 46662151)):
            if wid in byid: secs.append((nm, np.stack([byid[wid]['x'], byid[wid]['z']], 1), patches))
        for s_ in sorted(stale_out, key=lambda q: -(q['max_abs_vs_2017_m'] or 0))[:1]: secs.append((f"Stale link {s_['way']} (outline newer than the LiDAR)", np.stack([byid[s_['way']]['x'], byid[s_['way']]['z']], 1), None))
    if secs:
        fig, axs = plt.subplots(len(secs), 1, figsize=(12, 3.8 * len(secs)))
        for ax, (nm, P, _) in zip(np.atleast_1d(axs), secs):
            S, _ = sample(P, 0.5); u = np.r_[0, np.cumsum(np.hypot(*np.diff(S, axis=0).T))]
            ij = [cell(*p) for p in S]; ok = np.array([inb(i, j) for i, j in ij])
            def g_(A):  # (bilinear between the 1 m cells' centres: the surface the mesh draws; nearest-cell made 0.1-0.2 m stairs on a slope)
                A = np.asarray(A, float); fx = S[:, 0] - x0 - 0.5; fz = S[:, 1] - z0 - 0.5; i0 = np.floor(fx).astype(int); j0 = np.floor(fz).astype(int); tx = fx - i0; tz = fz - j0; out = np.full(len(S), np.nan)
                ok_ = (i0 >= 0) & (j0 >= 0) & (i0 + 1 < nx) & (j0 + 1 < nz); i0, j0, tx, tz = i0[ok_], j0[ok_], tx[ok_], tz[ok_]
                v = A[j0, i0] * (1 - tx) * (1 - tz) + A[j0, i0 + 1] * tx * (1 - tz) + A[j0 + 1, i0] * (1 - tx) * tz + A[j0 + 1, i0 + 1] * tx * tz
                out[np.nonzero(ok_)[0]] = v; return out
            T_, D_, E_, F_, H4_, H5_, dk_ = g_(top), g_(dem), g_(edge_fill), g_(final), g_(h4), g_(h5), g_(deck.astype(float))
            ax.plot(u, np.where(dk_ > 0, T_, np.nan), '-', color='#e70', lw=2, label='deck top (2017 points)')
            ax.plot(u, np.where(dk_ > 0, T_ - DEPTH, np.nan), ':', color='#e70', lw=1, label=f'deck underside (top - {DEPTH} m default)')
            ax.plot(u, D_, '-', color='#063', lw=1, label='2017 bare-earth DEM (interpolated under decks)')
            ax.plot(u, np.where(dk_ > 0, np.nan, T_), 'k-', lw=1.5, label='measured road (step 2)')
            ax.plot(u, E_, '--', color='b', lw=1.5, label='lower street: edge-only fill')
            ax.plot(u, F_, '-', color='m', lw=2, label='lower street: final (NBI pinned)')
            if 'Stale' in nm:
                ax.plot(u, H4_, '--', color='y', lw=1.5, label='step 4: linear between measured ends'); ax.plot(u, H5_, '-', color='g', lw=2, label='step 5: ends + NBI pin')
            for b in nbi:
                m_ = b.get('match')
                if m_ and b['nbi_m']:
                    dd = np.hypot(S[:, 0] - m_['x'], S[:, 1] - m_['z']); s0 = int(np.argmin(dd))
                    if dd[s0] < 3: ax.axvline(u[s0], color='r', lw=.8, ls='--'); ax.text(u[s0], np.nanmin(D_), f" NBI {b['id'][-7:]} 54B {b['nbi_m']} m ({b['ref']})", color='r', fontsize=7, rotation=90, va='bottom')
            ax.set_title(nm, fontsize=9); ax.grid(alpha=.3); ax.set_ylabel('m NAVD88'); ax.set_xlabel('m along the way')
        np.atleast_1d(axs)[0].legend(fontsize=6, ncol=3); fig.tight_layout(); fig.savefig(C.OUT / f's5_{a}_xs.png', dpi=105); plt.close(fig)
    print(json.dumps({'area': a, 'patches': patches}, default=str))
    for b in nbi: print(' ', b['id'][-7:], b['carries'], '/', b['over'], b['ref'], b['nbi_m'], b['year'], '->', b.get('match') and (b['match']['lower_name'], b['match']['dist_to_nbi_point_m']), b.get('ours'), b.get('note', ''))
    for s_ in stale_out: print('  stale', s_)
    for s_ in prof_out: print('  no-outline', s_)

if __name__ == '__main__':
    for a in (sys.argv[1:] or ['A', 'B']): run(a)
