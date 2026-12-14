"""Stage 1 (observed), part 4: checks against what is known in the four test areas (tools/proto/surface/common.py AREAS),
and a random draw of groups for inspection.

Known values (earlier per-area work, owner pins): Harlem cut floor 6.6 m and Concourse Village East deck 13.5 m and E 156th St
13.5 m (area B); Bruckner deck ~11.7 m over Bronx River Avenue ~5.6 m (area A); the GWB approach (area C) has four stacked
levels of which the scan sees only the top: it must come out `decide`, with the lower level and US 9 hidden; area B's single
bridge must be `settled`.
Output: observed/check.json, observed/check.txt; `--draw N SEED` prints N groups drawn at random across dispositions with their
per-road sample strips (verdict letters . G D H, heights), for inspection.
Run: <venv python> -I observed_check.py [--draw 15 1]
"""
import json, os, pickle, sys, collections, random
from pathlib import Path
import numpy as np
import shapely

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / 'surface'))
import city  # noqa: E402
from common import AREAS, box  # noqa: E402

NET = city.ROOT / 'network'; OUT = city.ROOT / os.environ.get('OBS_DIR', 'observed')
GWB_LOWER = [46590816, 46618199, 46618200, 232473896]; US9 = [46617679, 1302911150, 8119587]


def main():
    O = np.load(OUT / 'observed.npz'); S = np.load(NET / 'samples.npz'); P = pickle.load(open(NET / 'levels.pkl', 'rb')); W = P['ways']
    G = json.load(open(OUT / 'observed_groups.json')); X = json.load(open(OUT / 'observed_crossings.json'))
    rep = json.load(open(NET / 'census_report.json'))
    v, h, wi = O['verdict'], O['h'], O['wi']; x, z = S['x'], S['z']
    wid = np.array([w['id'] for w in W])[wi]; name = np.array([w['name'] or '' for w in W], object)[wi]
    VN = ['no-data', 'seen-ground', 'seen-deck', 'hidden']
    out = {}; L = ['Stage 1 checks against known values (four test areas)', '']
    def inbox(a): x0, z0, x1, z1 = box(a); return (x >= x0) & (x < x1) & (z >= z0) & (z < z1)
    def share(m): c = collections.Counter(v[m].tolist()); n = max(sum(c.values()), 1); return {VN[k]: round(c[k] / n, 3) for k in sorted(c)}
    # B
    mB = inbox('B')
    cve = mB & (wid == 5698358) & (v == 2); e156 = mB & (name == 'East 156th Street') & (v == 2)
    g1578 = G['1578']
    out['B'] = dict(cve_deck_m=round(float(np.median(h[cve])), 2) if cve.any() else None, cve_known=13.5,
                    e156_deck_m=round(float(np.median(h[e156])), 2) if e156.any() else None, e156_known=13.5,
                    cut_floor_under_cve_m=g1578.get('deck', {}).get('under_median'), cut_floor_known=6.6,
                    group_1578=dict(disposition=g1578['disposition'], why=g1578['why'], m=g1578['m']))
    # A: Bruckner over Bronx River Ave
    xb = []
    ids = {w['id']: (w['name'] or '') for w in W}
    x0, z0, x1, z1 = box('A')
    for c in X:
        if not (x0 <= c['x'] < x1 and z0 <= c['z'] < z1): continue
        na, nb = ids.get(c['a'], ''), ids.get(c['b'], '')
        if ('Bruckner' in na and 'Bronx River' in nb) or ('Bruckner' in nb and 'Bronx River' in na):
            xb.append(dict(a=na, b=nb, h_a=c['h_a'], how_a=c['how_a'], h_b=c['h_b'], how_b=c['how_b'], gap=c.get('gap_m'), scan=c['scan']))
    out['A'] = dict(bruckner_x_bronx_river=xb, known='deck ~11.7 m over Bronx River Ave ~5.6 m',
                    groups={str(g['id']): dict(kind=G[str(g['id'])]['kind'], disposition=G[str(g['id'])]['disposition'], why=G[str(g['id'])]['why']) for g in rep['areas']['A']})
    # C: GWB
    mC = inbox('C')
    lw = mC & np.isin(wid, GWB_LOWER); us = mC & np.isin(wid, US9)
    out['C'] = dict(group_1501=dict(disposition=G['1501']['disposition'], why=G['1501']['why'], hidden_m=G['1501']['hidden_m'], m=G['1501']['m']),
                    lower_level_verdicts=share(lw), us9_verdicts=share(us),
                    lower_seen_deck_h=[round(float(q), 2) for q in np.unique(np.round(h[lw & (v == 2)], 1))][:10],
                    groups={str(g['id']): dict(kind=G[str(g['id'])]['kind'], disposition=G[str(g['id'])]['disposition'], why=G[str(g['id'])]['why']) for g in rep['areas']['C']})
    out['D'] = dict(groups={str(g['id']): dict(kind=G[str(g['id'])]['kind'], disposition=G[str(g['id'])]['disposition'], why=G[str(g['id'])]['why']) for g in rep['areas']['D']})
    for a in 'ABCD':
        m = inbox(a); out[a]['area_samples'] = int(m.sum())
        out[a]['by_tag_class'] = {['ground', 'deck', 'under', 'tunnel'][c]: share(m & (S['cls'] == c)) for c in range(4) if (m & (S['cls'] == c)).any()}
    json.dump(out, open(OUT / 'check.json', 'w'), indent=1)
    L.append(json.dumps(out, indent=1)); (OUT / 'check.txt').write_text('\n'.join(L) + '\n'); print('\n'.join(L))
    if '--draw' in sys.argv:
        n = int(sys.argv[sys.argv.index('--draw') + 1]); seed = int(sys.argv[sys.argv.index('--draw') + 2]); rnd = random.Random(seed)
        by = collections.defaultdict(list)
        for g in G.values():
            if g['in_scope']: by[g['disposition']].append(g)
        pick = []
        per = {'settled': 4, 'ease': 4, 'decide': 5, 'no-data': 2} if n == 15 else {d: n // 4 for d in by}
        for d, k in per.items(): pick += rnd.sample(by[d], min(k, len(by[d])))
        sg = np.load(OUT / 'sample_group.npy')
        for g in pick:
            print(f"\n=== #{g['id']} {g['kind']} -> {g['disposition']}: {g['name']} ({g['borough']})  why: {g['why']}")
            print(f"    census {g['census']}  measured hidden {g['hidden_m']} nodata {g['nodata_m']}  deck {g.get('deck')}")
            ii = np.flatnonzero(sg == g['id'])
            for r in sorted(set(O['road'][ii].tolist()))[:8]:
                jj = ii[O['road'][ii] == r]; jj = np.arange(jj.min(), jj.max() + 1)
                print(f"    road {r} {name[jj[0]][:30]:30s} tag {''.join('gduT'[c] for c in S['cls'][jj])}")
                print(f"    {'':40s} ver {''.join('.GDH'[q] for q in v[jj])}")
                print(f"    {'':40s} h   {' '.join(f'{q:.1f}' if np.isfinite(q) else '-' for q in h[jj][::max(1, len(jj) // 12)])}")
                print(f"    {'':40s} dem {' '.join(f'{q:.1f}' if np.isfinite(q) else '-' for q in O['dem'][jj][::max(1, len(jj) // 12)])}")


if __name__ == '__main__':
    main()
