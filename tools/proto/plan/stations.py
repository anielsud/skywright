"""Stage 4, step 1: stations every 2.5 m along every road that has a way in the five boroughs.

Reads the snapshot (levels.pkl: ways with tags and level stretches, roads as (way index, forward) chains; roads.json; nodes.npz).
Writes OUT/stations_base.npz, OUT/roads_base.json (per road: key, ways, name, cls, oneway, station rows, node positions),
OUT/ways.json (per way: tags needed later, length, borough).
"""
import pickle, sys, time
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pcommon import SNAP, OUT, STEP, LEVELS, load_json, dump_json, savez

BOROS = ['Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island', 'outside']
KEEP_TAGS = ('highway', 'name', 'ref', 'oneway', 'lanes', 'lanes:forward', 'lanes:backward', 'lanes:both_ways', 'junction',
             'width', 'bridge', 'tunnel', 'layer', 'service', 'access', 'shoulder', 'divider')
KEEP_PREFIX = ('parking', 'cycleway', 'lanes:bus')


def main():
    t0 = time.time()
    L = pickle.load(open(SNAP / 'network/levels.pkl', 'rb'))
    W, R = L['ways'], L['roads']
    recs = load_json(SNAP / 'network/roads.json')
    assert len(recs) == len(R)
    nodes = dict(np.load(SNAP / 'network/nodes.npz'))
    cols = {k: [] for k in ('road', 's', 'x', 'z', 'tx', 'tz', 'way', 's_way', 'level', 'hidden', 'boro')}
    roads, ways_out, n0 = [], {}, 0
    for r, seq in enumerate(R):
        boros = [W[i].get('boro') or 'outside' for i, _ in seq]
        if all(b == 'outside' for b in boros): continue
        # the road polyline, with per-vertex way index and distance along the way (in the way's stored direction)
        X, Z, WI, SW = [], [], [], []
        for k, (i, fwd) in enumerate(seq):
            w = W[i]; x, z = w['x'], w['z']
            sw = np.r_[0, np.cumsum(np.hypot(np.diff(x), np.diff(z)))]
            if not fwd: x, z, sw = x[::-1], z[::-1], sw[::-1]
            if k: x, z, sw = x[1:], z[1:], sw[1:]
            X.append(x); Z.append(z); WI.append(np.full(len(x), k)); SW.append(sw)
        X, Z, WI, SW = map(np.concatenate, (X, Z, WI, SW))
        S = np.r_[0, np.cumsum(np.hypot(np.diff(X), np.diff(Z)))]
        Lr = S[-1]
        if Lr <= 0: continue
        s = np.arange(0, Lr, STEP)
        if Lr - s[-1] > 0.25: s = np.r_[s, Lr]
        else: s[-1] = Lr if len(s) > 1 else s[-1]
        x = np.interp(s, S, X); z = np.interp(s, S, Z)
        a, b = np.clip(s - STEP, 0, Lr), np.clip(s + STEP, 0, Lr)
        tx = np.interp(b, S, X) - np.interp(a, S, X); tz = np.interp(b, S, Z) - np.interp(a, S, Z)
        n = np.maximum(np.hypot(tx, tz), 1e-9); tx, tz = tx / n, tz / n
        # which way each station is on: the segment containing s (a station on a shared vertex goes to the later way)
        seg = np.clip(np.searchsorted(S, s, 'right') - 1, 0, len(S) - 2)
        k = WI[seg + 1]
        # distance along that way: interpolate SW between the segment ends of the same way
        f = np.where(S[seg + 1] > S[seg], (s - S[seg]) / np.maximum(S[seg + 1] - S[seg], 1e-9), 0)
        sw0 = np.where(WI[seg] == k, SW[seg], np.where(np.array([seq[q][1] for q in k]), 0.0, np.array([W[seq[q][0]]['len'] for q in k])))
        s_way = sw0 + (SW[seg + 1] - sw0) * f
        lev = np.zeros(len(s), np.int8); hid = np.zeros(len(s), np.int8); bo = np.zeros(len(s), np.int8)
        wid = np.zeros(len(s), np.int64)
        for q in np.unique(k):
            m = k == q; i, fwd = seq[q]; w = W[i]
            wid[m] = w['id'] * (1 if fwd else -1)
            bo[m] = BOROS.index(w.get('boro') or 'outside')
            for s0, s1, lv, vis, _ in w['levels']:
                mm = m & (s_way >= s0 - 1e-6) & (s_way <= s1 + 1e-6)
                lev[mm] = LEVELS[lv]; hid[mm] = vis == 'hidden'
            if w['id'] not in ways_out:
                tg = {t: v for t, v in w['tags'].items() if t in KEEP_TAGS or t.startswith(KEEP_PREFIX)}
                ways_out[w['id']] = dict(tags=tg, len=round(float(w['len']), 2), boro=w.get('boro') or 'outside',
                                         oneway=bool(w['oneway']), reversed=bool(w.get('reversed')), cls=w['cls'])
        rec = recs[r]
        # node positions along the road
        ns = np.array(rec['nodes']); nxy = np.stack([nodes['x'][ns], nodes['z'][ns]], 1)
        # vertices of the road polyline are exactly the nodes in order
        node_s = S if len(S) == len(ns) else np.interp(np.arange(len(ns)), np.linspace(0, len(ns) - 1, len(S)), S)
        roads.append(dict(row=len(roads), net_id=r, key=str(rec['ways'][0]), ways=rec['ways'], name=rec['name'], ref=rec['ref'],
                          cls=rec['cls'], oneway=rec['oneway'], ring=rec['ring'], length=round(float(Lr), 2),
                          boro=max(set(boros), key=boros.count), i0=n0, i1=n0 + len(s),
                          nodes=[int(v) for v in ns], node_s=[round(float(v), 2) for v in node_s],
                          node_ll=[[round(float(nodes['lat'][v]), 7), round(float(nodes['lon'][v]), 7)] for v in ns]))
        for key, v in (('road', np.full(len(s), len(roads) - 1, np.int32)), ('s', s), ('x', x), ('z', z), ('tx', tx), ('tz', tz),
                       ('way', wid), ('s_way', s_way), ('level', lev), ('hidden', hid), ('boro', bo)):
            cols[key].append(v)
        n0 += len(s)
    out = {k: np.concatenate(v) for k, v in cols.items()}
    for k in ('s', 'x', 'z', 's_way'): out[k] = out[k].astype(np.float64 if k in 'xz' else np.float32)
    for k in ('tx', 'tz'): out[k] = out[k].astype(np.float32)
    OUT.mkdir(parents=True, exist_ok=True)
    savez(OUT / 'stations_base.npz', **out, boro_names=np.array(BOROS))
    dump_json(roads, OUT / 'roads_base.json')
    dump_json({str(k): v for k, v in ways_out.items()}, OUT / 'ways.json')
    print(f'stations: {len(roads)} roads, {n0} stations, {len(ways_out)} ways, {time.time() - t0:.0f}s')


if __name__ == '__main__':
    main()
