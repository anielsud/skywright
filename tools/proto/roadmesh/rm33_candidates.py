#!/usr/bin/env python3
"""Correction candidates (#638): where the road model guessed or hit a limit, one pin per place, for the owner to decide.

    rm33_candidates.py A     (after rm33_model.py A; RM_OUT as rm33)

Reads rm33's own candidates (decided without evidence, unmeasured with no measured end or very long, held at the clearance bound
or the grade cap, OSM and the scan disagreeing), adds signal 4 - the road model solved again with every fallback decision left at
grade (RM33_ALT): wherever a road's height moves > 1 m for >= 10 m, the rule decided it, not the data - then merges candidates
within 40 m into one place. Places inside a corrections.json entry's box for that area are dropped (decided). Writes
rm33_<A>_candidates.json: [{x, z, h, lines, kinds, what, m}] most metres first."""
import json, os, pickle, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
HERE = Path(__file__).parent; A = sys.argv[1]; D = Path(os.environ.get('RM_OUT', HERE / 'out'))
C = json.loads((D / f'rm33_{A}_candidates.json').read_text()) if (D / f'rm33_{A}_candidates.json').exists() else []
C = [c for c in C if c.get('kind') != 'answer depends on the rule' and 'kinds' not in c]   # (rm33's raw list: rerunning this keeps one copy)
base = pickle.loads((D / f'rm33_{A}_model.pkl').read_bytes())['lines']
with tempfile.TemporaryDirectory() as T:
    for f in (f'rm29_{A}_lines.pkl', f'rm29_{A}_lines.src', f'rm29_{A}_meta.pkl', f'rm9_{A}_outlines.pkl', f'rm9_{A}.npz'):
        if (D / f).exists(): os.symlink((D / f).resolve(), Path(T) / f)
    subprocess.run([sys.executable, str(HERE / 'rm33_model.py'), A], env=os.environ | {'RM_OUT': T, 'RM33_ALT': '1', 'MPLBACKEND': 'Agg'}, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    alt = pickle.loads((Path(T) / f'rm33_{A}_model.pkl').read_bytes())['lines']
for m, a_ in zip(base, alt):
    d = np.abs(np.nan_to_num(m['h']) - np.nan_to_num(a_['h'])) > 1.0
    for r in np.split(np.arange(len(d)), np.flatnonzero(np.diff(d.astype(int))) + 1):
        if not d[r[0]] or len(r) < 10: continue
        k = r[int(np.argmax(np.abs(m['h'][r] - a_['h'][r])))]
        C.append({'wids': sorted({int(w_) for w_ in np.asarray(m.get('wid', []))[r]}) if 'wid' in m else [], 'kind': 'answer depends on the rule', 'x': round(float(m['Q'][k][0]), 1), 'z': round(float(m['Q'][k][1]), 1), 'h': round(float(m['h'][k]), 1), 'lines': [m['name'][:40]],
                  'what': f'{len(r)} m at {m["h"][k]:.1f} m, {a_["h"][k]:.1f} m if the fallback decisions are left at grade', 'chose': 'the fallback', 'm': int(len(r))})
CORR = [c for c in json.loads((HERE / 'corrections.json').read_text()) if c.get('area') == A] if (HERE / 'corrections.json').exists() else []
def decided(c):   # (a correction settles a signal only if it names every way the signal is about and decides that kind of signal)
    for b in CORR:
        ways = set(b.get('under_deck', [])) | set(b.get('one_surface', [])) | set(b.get('accept_ways', [])) | set(b.get('over_deck', []))
        if c['kind'] in b.get('decides', []) and c.get('wids') and set(c['wids']) <= ways and b['box'][0] <= c['x'] <= b['box'][2] and b['box'][1] <= c['z'] <= b['box'][3]: return True
    return False
C = [c for c in C if not decided(c)]
P = []   # (one place: candidates within 40 m)
for c in sorted(C, key=lambda c: -c['m']):
    for p in P:
        if np.hypot(p['x'] - c['x'], p['z'] - c['z']) < 40:
            p['lines'] = sorted(set(p['lines']) | set(c['lines'])); p['m'] = max(p['m'], c['m']); p['wids'] = sorted(set(p['wids']) | set(c.get('wids', [])))
            if c['kind'] not in p['kinds']: p['kinds'].append(c['kind']); p['what'].append(c['what'])
            break
    else: P.append({'x': c['x'], 'z': c['z'], 'h': c['h'], 'lines': list(c['lines']), 'kinds': [c['kind']], 'what': [c['what']], 'm': c['m'], 'wids': list(c.get('wids', []))})
P.sort(key=lambda p: (-len(p['kinds']), -p['m']))
(D / f'rm33_{A}_candidates.json').write_text(json.dumps(P, indent=0))
print(A, f'{len(P)} places to check ({len(C)} signals)', [(round(p['x']), round(p['z']), p['kinds']) for p in P[:6]])
