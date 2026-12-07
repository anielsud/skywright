import json, sys, statistics as st, collections
import numpy as np
P = sys.argv[1]; j = json.load(open(P + '/sample_t.json')); S = j['samples']; counts = j['counts']
def ok(v): return v is not None and v == v
# datum bias: flat at-grade samples
bias = [s['truth']['C'] - s['C']['h'] for s in S if s.get('truth') and ok(s['truth'].get('C')) and ok(s['C']['h']) and s['st'] in ('flat',)]
B = float(np.median(bias)); print('datum bias truth-game (flat, median):', round(B, 2), 'n', len(bias), 'IQR', np.percentile(bias, [25, 75]).round(2))
rows = []
for s in S:
    r = {'st': s['st'], 'cls': s['cls']}
    e = s['e']; hl, hr, hc = s['Lf']['h'], s['Rt']['h'], s['C']['h']
    r['onLayout'] = ok(hc)
    if ok(hl) and ok(hr) and s['Lf']['k'] == 2 and s['Rt']['k'] == 2: r['cs'] = abs(hl - hr) / (2 * e)
    t = s.get('truth') or {}
    if ok(t.get('Lf')) and ok(t.get('Rt')): r['cst'] = abs(t['Lf'] - t['Rt']) / (2 * e)
    if ok(t.get('C')) and ok(hc): r['dz'] = hc - (t['C'] - B)
    for side, ed in (('paveL', 'Lf'), ('paveR', 'Rt')):
        if s.get(side) and ok(s[side]['h']) and ok(s[ed]['h']): r.setdefault('kerb', []).append(s[side]['h'] - s[ed]['h'])
        if s.get(side) and ok(t.get(side)) and ok(t.get(ed)): r.setdefault('kerbt', []).append(t[side] - t[ed])
    if ok(s.get('car')) and ok(s.get('carPhys')): r['traffic'] = s['car'] - s['carPhys']
    elif ok(s.get('car')) and s['st'] == 'tunnel': r['traffic'] = s['car'] - s['roadY']
    if s['st'] == 'tunnel' and ok(s.get('car')): r['traffic'] = s['car'] - s['roadY']
    rows.append(r)
def summ(vals, thr):
    v = [abs(x) for x in vals if ok(x)]
    if not v: return '-'
    return f"n{len(v):3d} med {np.median(v):5.2f} p90 {np.percentile(v,90):5.2f} >{thr}: {100*sum(x>thr for x in v)/len(v):4.0f}%"
strata = ['flat', 'sloped', 'waterfront', 'junction', 'ramp', 'portal', 'elevated', 'tunnel']
print('\nstratum population (stations, 10 m) :', {k: v for k, v in sorted(counts.items())})
for metric, thr, title in [('cs', 0.04, 'cross-slope of the game surface (rise/run)'), ('cst', 0.04, 'cross-slope of the real roadbed (3DEP 1 m)'), ('dz', 1.0, 'centre height error vs 3DEP (m, de-biased)'), ('traffic', 0.5, 'car height minus the deck physics drives on (m)')]:
    print('\n##', title)
    for stt in strata:
        for cls in ['highway', 'main', 'street']:
            v = [r.get(metric) for r in rows if r['st'] == stt and r['cls'] == cls]
            if any(ok(x) for x in v): print(f"  {stt:10s} {cls:8s} {summ(v, thr)}")
print('\n## kerb step pavement - carriageway edge (game) and truth')
k = [x for r in rows for x in r.get('kerb', [])]; kt = [x for r in rows for x in r.get('kerbt', [])]
print('  game', np.percentile(k, [10, 50, 90]).round(2), 'n', len(k), ' |step-0.15|>0.3:', round(100*np.mean([abs(x-0.15)>0.3 for x in k]),1), '%')
print('  real', np.percentile(kt, [10, 50, 90]).round(2), 'n', len(kt))
# the cross-slope excess: game minus real, per stratum (weighted to the whole network)
print('\n## steep game cross-slope (>4%) where the real roadbed is level (<2%): share of stations, population-weighted')
tot = 0; bad = 0
for stt in strata:
    for cls in ['highway', 'main', 'street']:
        rr = [r for r in rows if r['st'] == stt and r['cls'] == cls and 'cs' in r and 'cst' in r]
        if not rr: continue
        f = sum(1 for r in rr if r['cs'] > 0.04 and r['cst'] < 0.02) / len(rr); pop = counts.get(cls + '|' + stt, 0)
        tot += pop; bad += f * pop
        if f: print(f"  {stt:10s} {cls:8s} {100*f:5.1f}% of {len(rr)}")
print('  network-weighted share of at-grade stations:', round(100 * bad / tot, 2), '%')
json.dump({'bias': B, 'rows': rows}, open(P + '/rows.json', 'w'))
