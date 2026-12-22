#!/usr/bin/env python3
"""The renderer diagnostics' result (#642: Settings > Developer > Renderer diagnostics, src/gfxDiag.js): what each quality
costs on a device, and what each of Ultra's features costs there.

  python3 tools/analytics/gfx_diag.py --device d-0123abcd     (the id under Settings, "device ...")
  python3 tools/analytics/gfx_diag.py --file result.json      (a local run: tools/test/gfxdiag.py --out)
  ... --rows                                                  every row's numbers too

Each experiment is read against the baselines either side of it (gfxDiag.js analyse, done on the device), by the GPU
timer where the device has one (Macs), else by milliseconds per drawn frame (the tablet: the GPU's time while the GPU is
the limit). A price is what the frame saves without the feature ('with ...': what adding it costs). 'drift': the
baselines disagreed by more than 15%, no reading. Runs up to 1.413.0 (New against Classic, or Low's old experiments)
need this file from their own version. Credentials as tools/analytics/gfx_compare.py.
"""
import argparse, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gfx_compare import latest  # noqa: E402

COLS = [('GPU', 'gpu_p50'), ('GPU p90', 'gpu_p90'), ('ms/drawn', 'ms_per_drawn'), ('fps', 'fps'), ('JS', 'js_p50'), ('JS p90', 'js_p90'), ('layers', 'layers_p50'), ('core', 'core_p50'), ('idle', 'idle_p50'),
        ('fence', 'gpu_lat_p50'), ('up/fr', 'up_per_frame'), ('KB/fr', 'up_kb_per_frame'), ('draws', 'draws_p50'), ('tris k', 'tris_k_p50'), ('in view k', 'vis_tris_k_p50'), ('canvas', 'canvas')]


def fmt(v):
    return '–' if v is None else 'x'.join(map(str, v)) if isinstance(v, list) else f'{v:g}' if isinstance(v, (int, float)) else str(v)


def table(head, body):
    w = [max(len(str(r[i])) for r in [head] + body) for i in range(len(head))]
    line = lambda r: '| ' + ' | '.join(str(x).ljust(w[i]) if i == 0 else str(x).rjust(w[i]) for i, x in enumerate(r)) + ' |'
    return '\n'.join([line(head), '|' + '|'.join('-' * (n + 2) for n in w) + '|'] + [line(r) for r in body])


def mean(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 2) if xs else None


def report(R, rows=False):
    print(f"Run {R.get('id')}  started {R.get('started')}  finished {R.get('finished')}" + (f"  STOPPED: {R['aborted']}" if R.get('aborted') else '  DONE'))
    P = R.get('passes') or {}
    if 'N' in P or 'C' in P:
        sys.exit('A run from 1.413.0 or before: read it with that version of this file (git show 1fbe3dc:tools/analytics/gfx_diag.py).')
    body = []
    for tag in R.get('order') or P:
        p = P.get(tag)
        if not p:
            continue
        D, dev = p.get('diag') or {}, p.get('device') or {}
        if len(body) == 0 and dev:
            print(f"{dev.get('gpu')}, canvas {fmt(dev.get('canvas'))}, version {dev.get('version')} {dev.get('commit')}, resolution {dev.get('resolution')}, battery {(p.get('battery') or {}).get('level')}")
        if p.get('error'):
            print(f"{p.get('quality')}: FAILED: {p['error']}")
        if p.get('tier') and p['tier'] != p.get('quality'):
            print(f"{p['quality']}: the world was made at {p['tier']}")
        for e in D.get('errors') or []:
            print(f"{p.get('quality')}: {e}")
        W = D.get('warm') or {}
        if W.get('state') == 'loading':
            print(f"{p.get('quality')}: the city was still loading after {W.get('s')} s")
        A, runs = D.get('analysis') or {}, D.get('runs') or []
        for pose in 'AB':
            at = [(r, a) for r, a in zip(runs, A.get('rows') or []) if r.get('pose') == pose and a.get('state') == 'loaded']
            late = '' if any(r.get('base') for r, a in at) else ' *'
            if late: at = [(r, a) for r, a in zip(runs, A.get('rows') or []) if r.get('pose') == pose and r.get('phase') == 'main']
            b = [r for r, a in at if r.get('base')]
            half = next((a for r, a in at if r['id'].endswith('1/2 px')), {})
            px = round(-half['delta'] / half['ref'] / 0.5 * 100) if half.get('ref') and not str(half.get('flag', '')).startswith('drift') else None
            m = lambda k: mean([r.get(k) for r in b])
            loose = A.get('by') == 'gpu' and b and max(r['gpu_p90'] / r['gpu_p50'] for r in b) > 1.1  # (the clock moved within a view)
            if loose: px = None
            if b:
                body.append([f"{p['quality']} {pose}{' ~' if loose else ''}{late}", fmt(m('gpu_p50')), fmt(m('ms_per_drawn')), fmt(m('js_p50')), fmt(m('idle_p50')), f'{px}%' if px is not None else '–', fmt(m('draws_p50')), fmt(m('vis_tris_k_p50'))])
    print('\nWhat each quality costs (means of the plain views, the city loaded; A: 150 m up, B: street level)\n')
    print(table(['quality', 'GPU ms', 'ms/drawn', 'JS ms', 'idle ms', 'pixels', 'draws', 'tris in view k'], body))
    if any('~' in r[0] for r in body): print("\n~: the GPU had time to spare and slowed its clock, so this time is too high and unsteady: only an upper limit")
    if any('*' in r[0] for r in body): print("\n*: the city was still loading behind these views (less of it drawn than there will be)")
    for tag, p in P.items():
        D = p.get('diag') or {}; A = D.get('analysis') or {}; got = {}
        for a in A.get('rows') or []:
            if a.get('ref') is not None and not a['id'].endswith('1/2 px'):
                got.setdefault(a['id'][2:], {})[a['pose']] = a
        if got:
            def cell(k, a):
                if not a: return '–'
                if str(a.get('flag', '')).startswith('drift'): return 'drift'
                d = a['delta'] if k.startswith('with ') else -a['delta']
                return f"{d:+.2f} ({d / a['ref'] * 100:+.0f}%)" + ('' if a.get('state') == 'loaded' else ' *')
            print(f"\n{p.get('quality')}: what the frame saves with one thing changed ('with': what it adds), ms by {'the GPU timer' if A.get('by') == 'gpu' else 'drawn frames'}\n")
            print(table(['feature', 'A', 'B'], [[k, cell(k, g.get('A')), cell(k, g.get('B'))] for k, g in got.items()]))
            n = [round(abs(x - y) / ((x + y) / 2) * 100, 1) for pose in 'AB' for bs in [[a['ms'] for a in A['rows'] if a['base'] and a['pose'] == pose and runs[a['i']].get('phase') == 'main' and a['ms']]] for x, y in zip(bs, bs[1:])]
            if n: print(f"\n(neighbouring plain views differ by {sorted(n)[len(n) // 2]:g}% in the middle case, {max(n):g}% at most: a price under that is noise)")
        if rows and D.get('runs'):
            print(f"\n{p.get('quality')}, every row\n")
            print(table(['row', 'state'] + [c for c, _ in COLS], [[r['id'], 'loaded' if r.get('loaded') else 'loading'] + [fmt(r.get(k)) for _, k in COLS] for r in D['runs']]))
    if R.get('diag'):
        print('\nDIAGNOSIS:', json.dumps(R['diag']))
    if R.get('beat'):
        print('\nheartbeat:', *R['beat'], sep='\n  ')
    if R.get('aborted') and R.get('log'):
        print('\nlog:', *R['log'][-20:], sep='\n  ')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--device', help="the device id (Settings shows it: 'device d-...')")
    ap.add_argument('--file', help='a result JSON saved by a local run instead of PostHog')
    ap.add_argument('--json', help="also write the event's result here")
    ap.add_argument('--rows', action='store_true', help="every row's numbers too")
    a = ap.parse_args()
    R = json.load(open(a.file)) if a.file else latest(a.device, 'gfx_diag')
    if a.json:
        json.dump(R, open(a.json, 'w'), indent=1)
    report(R, a.rows)
    return 0


if __name__ == '__main__':
    sys.exit(main())
