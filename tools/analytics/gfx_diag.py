#!/usr/bin/env python3
"""The renderer diagnostics' result (#642 G1: Settings > Developer > Renderer diagnostics, src/gfxDiag.js): the latest
gfx_diag event a device sent, or a result JSON a local run saved, as tables: one row per experiment, per renderer, each
read against its neighbouring baselines, the state of the device per row, and New against Classic by state.

  python3 tools/analytics/gfx_diag.py --device d-0123abcd     (the id under Settings, "device ...")
  python3 tools/analytics/gfx_diag.py --file result.json      (a local run: tools/test/gfxcompare.py --diag --out)

ms/drawn is 1000 / drawn frames per second: the GPU's time per frame when the GPU is the limit (JS well under the
interval). A row is read only against the baselines either side of it (the pose as it is: New at its default frame
policy, Classic as it is), never against a mean of the run's baselines.
States, current runs: each row says whether the scene was loaded through it (src/gfxDiag.js cityLoaded: the city's
tall building groups all in; ~45-60 s into a pass on the tablet they replace the far city's flat boxes with facades,
the frame time's step): 'loading' / 'loaded', experiments read against baselines in the same state.
States, runs before that (they took the step for the tablet slowing down): the first baseline STEP (1.3) x over the lowest before it marks
the step; rows up to the baseline before it are 'cool', between the two 'step', after it 'hot'; a pass without a step
is 'hot' when the pass before ended hot within 2 minutes (the run says so), else 'cool'. Neighbours that disagree by
more than 15%: 'drift', no reading. Runs from before the drift-proof plan (no baseline rows: dmxv6fhl2) are read with
their repeated rows as the baselines (New: 'A always', 'A always again', 'B always'; Classic: 'A', 'A again', 'B'),
as far as that allows. Credentials as tools/analytics/gfx_compare.py.
New's 'A old ground' / 'B old ground' (#642 ground adopt) draw the ground on the programs before the lean ones: the row's
ms/drawn over its baselines' is what the lean ground programs save at that pose (a positive delta: lean is faster).
"""
import argparse, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gfx_compare import latest, fmt  # noqa: E402

STEP, DRIFT = 1.3, 0.15
COLS = [('t s', 't'), ('drawn fps', 'drawn_fps'), ('ms/drawn', 'ms_per_drawn'), ('page fps', 'fps'), ('drawn p50', 'ddt_p50'), ('drawn p90', 'ddt_p90'), ('drawn max', 'ddt_max'),
        ('JS p50', 'js_p50'), ('layers', 'layers_p50'), ('core', 'core_p50'), ('idle', 'idle_p50'), ('backlog fr', 'backlog_fr_p50'), ('bl max', 'backlog_fr_max'), ('fence ms', 'gpu_lat_p50'),
        ('skipped', 'skipped'), ('declined', 'declined'), ('drawn', 'drawn'), ('frames', 'frames'), ('up/fr', 'up_per_frame'), ('KB/fr', 'up_kb_per_frame'), ('draws', 'draws_p50'), ('tris k', 'tris_k_p50'), ('vis tris k', 'vis_tris_k_p50'), ('canvas', 'canvas')]
LEGACY_BASE = {'N': {'A always', 'A always again', 'B always'}, 'C': {'A', 'A again', 'B'}}


def ms(r):
    return r.get('ms_per_drawn') if r else None


def is_base(tag, r, legacy):
    return r.get('id') in LEGACY_BASE[tag] if legacy else bool(r.get('base'))


def key(tag, r, legacy):
    """the experiment's name in both renderers: 'A hide city' ('A always hide city' in a legacy New pass)"""
    i = r.get('id', '?')
    if legacy and tag == 'N':
        i = i.replace(' always', '').replace(' again', '')
    return i.replace(' again', '')


def analyse_loaded(tag, runs):
    """a run whose rows say whether the scene was loaded (src/gfxDiag.js cityLoaded): state 'loaded' / 'loading' from
    each row's own flag, each experiment against its neighbouring baselines at its pose in the same state"""
    st = lambda r: 'loaded' if r.get('loaded') else 'loading'
    steps = [i for i in range(1, len(runs)) if st(runs[i]) != st(runs[i - 1])]
    rows = []
    for i, r in enumerate(runs):
        o = {'i': i, 'id': r.get('id'), 'key': key(tag, r, False), 'pose': r.get('pose'), 'base': bool(r.get('base')), 'ms': ms(r), 'state': st(r), 'r': r}
        rows.append(o)
        if o['base'] or r.get('pose') == 'route' or o['ms'] is None:
            continue
        like = lambda q: q.get('base') and q.get('pose') == r.get('pose') and ms(q) and st(q) == o['state']
        a = next((runs[j] for j in range(i - 1, -1, -1) if like(runs[j])), None)
        b = next((runs[j] for j in range(i + 1, len(runs)) if like(runs[j])), None)
        sides = [ms(x) for x in (a, b) if x]
        if not sides:
            continue
        ref = sum(sides) / len(sides)
        o.update(ref=round(ref, 1), delta=round(o['ms'] - ref, 1), ratio=round(o['ms'] / ref, 2), sides=[x.get('id') for x in (a, b) if x])
        if len(sides) == 2 and abs(sides[0] - sides[1]) > DRIFT * ref:
            o['flag'] = f'drift ({fmt(sides[0])} / {fmt(sides[1])}: no reading)'
        elif len(sides) == 1:
            o['flag'] = 'one side'
    step = steps[0] if steps else None
    return {'legacy': False, 'steps': steps, 'step_row': step, 'step_after': runs[step - 1].get('id') if step else None, 'rows': rows}


def analyse(tag, runs, carried=False):
    if any('loaded' in r for r in runs):
        return analyse_loaded(tag, runs)
    legacy = not any(r.get('base') for r in runs)
    bi = [i for i, r in enumerate(runs) if is_base(tag, r, legacy) and ms(r)]
    bstate, last = {}, ('hot' if carried else 'cool')
    for i in bi:  # (each baseline against the earlier ones at its pose: STEP x over their cool level is hot; a pose's first inherits)
        m, pose = ms(runs[i]), runs[i].get('pose')
        same = [(ms(runs[j]), bstate[j]) for j in bi if j < i and runs[j].get('pose') == pose]
        cool, hot = [v for v, st in same if st == 'cool'], [v for v, st in same if st == 'hot']
        bstate[i] = last if not same else ('hot' if m >= STEP * min(cool) else 'cool') if cool else ('cool' if m <= min(hot) / STEP else 'hot')
        last = bstate[i]
    steps = [k for n, k in enumerate(bi) if n and bstate[k] != bstate[bi[n - 1]]]
    def state(i):
        if i in bstate:
            return bstate[i]
        a = next((bstate[j] for j in reversed(bi) if j < i), None); b = next((bstate[j] for j in bi if j > i), None)
        if a is not None and b is not None and a != b:
            return 'step'
        return a or b or ('hot' if carried else 'cool')
    step = steps[0] if steps else -1
    before = max([j for j in bi if j < step], default=-1) if step >= 0 else -1
    rows = []
    for i, r in enumerate(runs):
        o = {'i': i, 'id': r.get('id'), 'key': key(tag, r, legacy), 'pose': r.get('pose'), 'base': is_base(tag, r, legacy), 'ms': ms(r), 'state': state(i), 'r': r}
        rows.append(o)
        if o['base'] or r.get('pose') == 'route' or o['ms'] is None:
            continue
        a = next((runs[j] for j in range(i - 1, -1, -1) if is_base(tag, runs[j], legacy) and runs[j].get('pose') == r.get('pose') and ms(runs[j])), None)
        b = next((runs[j] for j in range(i + 1, len(runs)) if is_base(tag, runs[j], legacy) and runs[j].get('pose') == r.get('pose') and ms(runs[j])), None)
        sides = [ms(x) for x in (a, b) if x]
        if not sides:
            continue
        ref = sum(sides) / len(sides)
        o.update(ref=round(ref, 1), delta=round(o['ms'] - ref, 1), ratio=round(o['ms'] / ref, 2), sides=[x.get('id') for x in (a, b) if x])
        if len(sides) == 2 and abs(sides[0] - sides[1]) > DRIFT * ref:
            o['flag'] = f'drift ({fmt(sides[0])} / {fmt(sides[1])}: no reading)'
        elif len(sides) == 1:
            o['flag'] = 'one side'
    return {'legacy': legacy, 'steps': steps, 'step_row': step if step >= 0 else None, 'step_after': runs[before].get('id') if before >= 0 else None, 'rows': rows}


def table(rows, A):
    head = ['row', 'state', 'vs base'] + [c[0] for c in COLS]
    body = []
    for o in A['rows']:
        r = o['r']
        if o['i'] in A['steps']:
            body.append([f"--- state change: {o['state']} from here ---", '', ''] + [''] * len(COLS))
        vs = 'base' if o['base'] else (f"{'+' if o['delta'] > 0 else ''}{fmt(o['delta'])} ms (x{fmt(o['ratio'])})" + (f" {o['flag']}" if o.get('flag') else '')) if 'ref' in o else '–'
        body.append([r.get('id', '?'), o['state'], vs] + [('x'.join(map(str, r[k])) if isinstance(r.get(k), list) else fmt(r.get(k))) for _, k in COLS])
    w = [max(len(str(x[i])) for x in [head] + body) for i in range(len(head))]
    line = lambda xs: '| ' + ' | '.join(str(x).ljust(w[i]) if i < 3 else str(x).rjust(w[i]) for i, x in enumerate(xs)) + ' |'
    return '\n'.join([line(head), '|' + '|'.join('-' * (n + 2) for n in w) + '|'] + [line(b) for b in body])


def readings(tag, A):
    """what the neighbour-relative rows say"""
    out = []
    for o in A['rows']:
        if 'ref' not in o:
            continue
        r = o['r']
        if o.get('flag', '').startswith('drift'):
            out.append(f"{o['id']} ({o['state']}): {o['flag']}")
            continue
        what = f"{o['id']} ({o['state']}): {fmt(o['ref'])} -> {fmt(o['ms'])} ms per drawn frame ({'+' if o['delta'] > 0 else ''}{fmt(o['delta'])}, x{fmt(o['ratio'])}{', ' + o['flag'] if o.get('flag') else ''})"
        if (r.get('set') or {}).get('policy'):
            what += f"; drawn fps {fmt(r.get('drawn_fps'))}, backlog {fmt(r.get('backlog_fr_p50'))} fr, skipped {fmt(r.get('skipped'))}"
        if (r.get('set') or {}).get('canvas'):
            f = r['set']['canvas']; share = (o['ref'] - o['ms']) / o['ref'] / (1 - f)
            what += f"; pixel-proportional share of the frame {round(share * 100)}%"
        out.append(what)
    return out


def by_state(N, C):
    """New against Classic, same experiment and same state: baselines as the mean of a pose's baselines in that state"""
    def groups(A):
        g = {}
        for o in A['rows']:
            if o['ms'] is None or o['state'] == 'step' or (o.get('flag') or '').startswith('drift'):
                continue
            k = (o['pose'] + ' base' if o['base'] else o['key'], o['state'])
            g.setdefault(k, []).append(o)
        return {k: (round(sum(x['ms'] for x in v) / len(v), 1), len(v), [x.get('delta') for x in v if x.get('delta') is not None]) for k, v in g.items()}
    gn, gc = groups(N), groups(C)
    keys = sorted({k for k in gn} | {k for k in gc}, key=lambda k: (k[1], k[0]))
    lines = ['| row | state | New ms (n) | Classic ms (n) | New - Classic | New vs base | Classic vs base |', '|---|---|---|---|---|---|---|']
    for k in keys:
        a, b = gn.get(k), gc.get(k)
        if not a and not b:
            continue
        d = lambda x: fmt(round(sum(x[2]) / len(x[2]), 1)) if x and x[2] else '–'
        lines.append(f"| {k[0]} | {k[1]} | {fmt(a[0]) + f' ({a[1]})' if a else '–'} | {fmt(b[0]) + f' ({b[1]})' if b else '–'} | {fmt(round(a[0] - b[0], 1)) if a and b else '–'} | {d(a)} | {d(b)} |")
    return '\n'.join(lines)


def report(R):
    print(f"Run {R.get('id')} ({R.get('kind')})  started {R.get('started')}  finished {R.get('finished')}" + (f"  STOPPED: {R['aborted']}" if R.get('aborted') else '  DONE'))
    P = R.get('passes') or {}
    AN = {}
    carried = False
    for tag in ('N', 'C'):
        p = P.get(tag)
        if not p:
            continue
        dev = p.get('device') or {}
        print(f"\n## {'New' if tag == 'N' else 'Classic (restricted to New’s layers)'}  {dev.get('gpu')}  canvas {dev.get('canvas')}  version {dev.get('version')} {dev.get('commit')}  start to flying {((p.get('start') or {}).get('start_to_flying_ms') or 0) / 1000:.1f} s")
        if p.get('error'):
            print('FAILED:', p['error'])
        D = p.get('diag') or {}
        if D.get('errors'):
            print('experiment errors:', *D['errors'], sep='\n  ')
        W = D.get('warm')
        if W and 'loaded_at_s' in W:
            print(f"warm-up: {W.get('s')} s, {W.get('rows')} rows, ended {W.get('state')}" + (f", the city loaded at {W.get('loaded_at_s')} s" if W.get('loaded_at_s') is not None else ', the city still loading') + (f" (time limit {W.get('limit_s')} s)" if W.get('timed_out') else '') + f"; baselines [ms, loaded, tall groups queued] {W.get('baselines')}")
        elif W:
            print(f"warm-up: {W.get('s')} s, {W.get('rows')} rows, ended {W.get('state')}" + (f", step at {W.get('step_at_s')} s" if W.get('step_at_s') is not None else ', no step seen') + (' (carried from the pass before)' if W.get('carried') else '') + (f" (time limit {W.get('limit_s')} s)" if W.get('timed_out') else '') + f"; baselines {W.get('baselines')}")
        runs = D.get('runs') or []
        if not runs:
            continue
        c = W.get('carried') if W else False  # (the run's own record: an old run has none, and its passes are a restart apart)
        A = AN[tag] = analyse(tag, runs, bool(c))
        if A['legacy']:
            print('(a run from before the drift-proof plan: its repeated rows taken as the baselines)')
        changes = ', '.join(f"row {i} ({runs[i].get('id')}, {runs[i].get('t')} s): {A['rows'][i]['state']}" for i in A['steps'])
        print(f"state changes: {changes or 'none seen'}")
        print()
        print(table(runs, A))
        print()
        for line in readings(tag, A):
            print('-', line)
        last = A['rows'][-1]['state'] if A['rows'] else None
        carried = last == 'hot'
    if AN.get('N') and AN.get('C'):
        print('\n## New against Classic by state, ms per drawn frame (rows in a step or drifting left out)')
        print(by_state(AN['N'], AN['C']))
        print("\n(vs base: an experiment's ms less its neighbouring baselines' mean, in its own renderer: a hidden family's share)")
    if R.get('diag'):
        print('\nDIAGNOSIS:', json.dumps(R['diag']))
    if R.get('beat'):
        print('\nheartbeat:', *R['beat'], sep='\n  ')
    if R.get('log'):
        print('\nlog:', *R['log'][-20:], sep='\n  ')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--device', help="the device id (Settings shows it: 'device d-...')")
    ap.add_argument('--file', help='a result JSON saved by a local run instead of PostHog')
    ap.add_argument('--json', help="also write the event's result here")
    a = ap.parse_args()
    R = json.load(open(a.file)) if a.file else latest(a.device, 'gfx_diag')
    if a.json:
        json.dump(R, open(a.json, 'w'), indent=1)
    report(R)
    return 0


if __name__ == '__main__':
    sys.exit(main())
