#!/usr/bin/env python3
"""The renderer comparison's result (#642 G1: Settings > Developer > Renderer comparison, src/gfxCompare.js): the
latest gfx_compare event a device sent, or a result JSON a local run saved, as tables (C1, N, C2, N against the mean
of the two Classic passes).

  python3 tools/analytics/gfx_compare.py --device d-0123abcd     (the id under Settings, "device ...")
  python3 tools/analytics/gfx_compare.py                         (the latest from any device)
  python3 tools/analytics/gfx_compare.py --file result.json      (a local run: tools/test/gfxcompare.py --out)
  python3 tools/analytics/gfx_compare.py --device d-... --json out.json --longest

PostHog credentials as the other tools here (a personal key with query access, never committed): POSTHOG_API_KEY,
POSTHOG_PROJECT_ID (and POSTHOG_HOST) from the environment, else from ~/.config/skywright/posthog.env.
"""
import argparse, json, os, sys, urllib.request

ENV = os.path.expanduser('~/.config/skywright/posthog.env')
ROWS = [
    ('DRAWN frames per second', 'drawn_fps'), ('Drawn-frame interval p50 (ms)', 'ddt_p50'), ('Drawn-frame interval p90', 'ddt_p90'), ('Drawn-frame interval max', 'ddt_max'),
    ('Page frames per second', 'fps'), ('Page-frame interval p50 (ms)', 'dt_p50'), ('Page-frame interval p90', 'dt_p90'), ('Page-frame interval p99', 'dt_p99'), ('Page-frame interval max', 'dt_max'),
    ('Intervals over 2 refreshes', 'over2'), ('Intervals over 3 refreshes', 'over3'), ('Intervals over 5 refreshes', 'over5'),
    ('Main-thread JS per frame p50', 'js_p50'), ('Main-thread JS per frame p90', 'js_p90'), ('  game step p50', 'step_p50'), ('  game step p90', 'step_p90'), ('  between step and draw p50', 'prep_p50'), ('  streaming p50', 'stream_p50'),
    ('  render call p50', 'render_p50'), ('  render call p90', 'render_p90'), ('  layer updates p50 (New)', 'layers_p50'), ('  layer updates p90 (New)', 'layers_p90'),
    ('  core frame() p50 (New)', 'core_p50'), ('  core packet apply p50 (New)', 'core_apply_p50'), ('  core packet apply p90 (New)', 'core_apply_p90'), ('  Filament render p50 (New)', 'core_render_p50'), ('  Filament render p90 (New)', 'core_render_p90'),
    ('Idle per frame p50', 'idle_p50'), ('Idle per frame p90', 'idle_p90'), ('GPU time p50 (timer query)', 'gpu_p50'), ('GPU backlog p50 (fence ms)', 'gpu_lat_p50'), ('GPU backlog max', 'gpu_lat_max'),
    ('Core skipped frames (New)', 'skipped'), ('Draws p50', 'draws_p50'), ('Visible draws p50 (New)', 'visible_p50'), ('  ground draws p50 (New)', 'ground_draws_p50'), ('  city draws p50 (New)', 'city_draws_p50'), ('Triangles p50 (k; New: shown, before culling)', 'tris_k_p50'), ('Visible triangles p50 (k, New)', 'vis_tris_k_p50'),
    ('Uploads per second', 'up_per_s'), ('Upload MB per second', 'up_mb_per_s'), ('Worker busy (%)', 'worker_util'), ('Resolution scale min', 'res_min'), ('Resolution scale max', 'res_max'), ('Frames', 'frames'), ('Seconds', 'seconds'),
    ('City loaded (share of the route; legs below)', 'city_loaded'),
]
WARM = [('City hold: state, s (G1: ! = time limit)', lambda p: (lambda h: f"{h.get('state')}{'!' if h.get('timed_out') else ''} {h.get('s')}" if h else None)(p.get('hold'))),
        ('City hold: loaded at (s)', lambda p: (p.get('hold') or {}).get('loaded_at_s')),
        ('City hold: tall groups queued at its start', lambda p: ((p.get('hold') or {}).get('at_start') or {}).get('tall_q')),
        ('Start to flying (s)', lambda p: (p.get('start') or {}).get('start_to_flying_ms', 0) / 1000), ('Warm-up stalls (>50 ms)', lambda p: (p.get('warm') or {}).get('stalls')),
        ('Warm-up stall total (ms)', lambda p: (p.get('warm') or {}).get('stall_ms')), ('Warm-up longest (ms)', lambda p: (p.get('warm') or {}).get('max_ms')),
        ('Shader first uses (C) / programs linked (N)', lambda p: (p.get('warm') or {}).get('shader_uses') if p.get('renderer') == 'classic' else (p.get('warm') or {}).get('programs_linked')),
        ('Layer preps (ms)', lambda p: (p.get('warm') or {}).get('prep_ms'))]


def creds():
    if not os.environ.get('POSTHOG_API_KEY') and os.path.exists(ENV):
        for line in open(ENV):
            line = line.strip()
            if line.startswith('export '):
                line = line[7:]
            if '=' in line and not line.startswith('#'):
                k, v = line.split('=', 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    key, proj = os.environ.get('POSTHOG_API_KEY'), os.environ.get('POSTHOG_PROJECT_ID')
    if not key or not proj:
        sys.exit(f'Set POSTHOG_API_KEY and POSTHOG_PROJECT_ID (or put them in {ENV}).')
    return key, proj, os.environ.get('POSTHOG_HOST', 'https://eu.posthog.com')


def latest(device, event='gfx_compare'):
    key, proj, host = creds()
    who = f"AND distinct_id = '{device.replace(chr(39), '')}'" if device else ''
    q = f"SELECT distinct_id, timestamp, properties FROM events WHERE event = '{event}' {who} ORDER BY timestamp DESC LIMIT 1"
    # (force_blocking: never PostHog's cached answer, which misses a run just sent)
    req = urllib.request.Request(f'{host}/api/projects/{proj}/query/', method='POST', data=json.dumps({'refresh': 'force_blocking', 'query': {'kind': 'HogQLQuery', 'query': q}}).encode(),
                                 headers={'Authorization': f'Bearer {key}', 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        rows = json.load(r).get('results', [])
    if not rows:
        sys.exit(f'no {event} event' + (f' from {device}' if device else ''))
    did, ts, props = rows[0]
    p = json.loads(props) if isinstance(props, str) else props
    print(f'# {event} from {did} at {ts}\n')
    return p


def fmt(v):
    if v is None:
        return '–'
    if isinstance(v, float):
        return f'{v:.2f}'.rstrip('0').rstrip('.') if abs(v) < 100 else f'{v:.0f}'
    return str(v)


def mean_c(a, b):
    xs = [x for x in (a, b) if isinstance(x, (int, float))]
    return sum(xs) / len(xs) if xs else None


def table(title, rows):
    w = max(len(r[0]) for r in rows) if rows else 10
    out = [f'## {title}', '', f"| {'':<{w}} | {'C1':>8} | {'N':>8} | {'C2':>8} | {'N / mean C':>10} |", f"|{'-' * (w + 2)}|{'-' * 10}|{'-' * 10}|{'-' * 10}|{'-' * 12}|"]
    for l, a, n, b in rows:
        c = mean_c(a, b)
        ratio = f'x{n / c:.2f}' if isinstance(n, (int, float)) and c else '–'
        out.append(f'| {l:<{w}} | {fmt(a):>8} | {fmt(n):>8} | {fmt(b):>8} | {ratio:>10} |')
    return '\n'.join(out) + '\n'


def legs(P, segs):
    """Per leg of the route (up Sixth Avenue, the turn, down Seventh): ms per drawn frame in each pass and whether the
    city was loaded through the leg (gfxDiag.js cityLoaded, sampled once a second; low tiles queued shown too). N / mean C
    only where every pass flew that leg with the city loaded throughout: legs compared like for like."""
    for k in segs:
        g = {t: ((P.get(t) or {}).get('seg') or {}).get(k) or {} for t in ('C1', 'N', 'C2')}
        names = next((list(x['legs']) for x in g.values() if x.get('legs')), None)
        if not names:
            continue
        print(f"## Legs, route {k} (pacing {g['C1'].get('pace')}): ms per drawn frame [city loaded share, most tall groups / low tiles queued]\n")
        print(f"| leg | {'C1':>22} | {'N':>22} | {'C2':>22} | N / mean C |\n|---|{'-' * 24}|{'-' * 24}|{'-' * 24}|---|")
        for n in names:
            L = {t: (g[t].get('legs') or {}).get(n) or {} for t in g}
            def cell(l):
                return f"{fmt(l.get('ms_per_drawn'))} [{fmt(l.get('loaded_frac'))}, {l.get('tall_q_max', '–')}/{l.get('low_q_max', '–')}]" if l else '–'
            like = all(L[t].get('state') == 'loaded' for t in L if g[t])
            c = mean_c(L['C1'].get('ms_per_drawn'), L['C2'].get('ms_per_drawn'))
            nn = L['N'].get('ms_per_drawn')
            ratio = (f'x{nn / c:.2f}' if like else 'loading: not like for like') if isinstance(nn, (int, float)) and c else '–'
            span = next((L[t].get('s') for t in L if L[t].get('s')), [None, None])
            print(f"| {n} {fmt(span[0])}-{fmt(span[1])} s | {cell(L['C1']):>22} | {cell(L['N']):>22} | {cell(L['C2']):>22} | {ratio} |")
        print()


def report(R, longest=False):
    P = R.get('passes') or {}
    dev = next((P[t].get('device') for t in ('N', 'C1', 'C2') if P.get(t, {}).get('device')), {}) or {}
    print(f"Run {R.get('id')}  started {R.get('started')}  finished {R.get('finished')}" + (f"  STOPPED: {R['aborted']}" if R.get('aborted') else '  DONE'))
    print(f"GPU {dev.get('gpu')}  canvas {dev.get('canvas')}  dpr {dev.get('dpr')}  cores {dev.get('cores')}  version {dev.get('version')} {dev.get('commit')}  device {dev.get('device_id')}")
    print(f"settings: resolution {dev.get('resolution')}, smooth edges {dev.get('smooth_edges')}, pacing {dev.get('pacing')} (player's: {R.get('pace_player')}), threads {dev.get('threads')}, far city {dev.get('far_city')}")
    bat = [R.get('battery_start')] + [(P.get(t) or {}).get('battery') for t in ('C1', 'N', 'C2')]
    print('battery: start', bat[0], ' after each pass', [None if not b else (round(b['level'] * 100), b['charging']) for b in bat[1:]])
    rt = (P.get('C1') or {}).get('route') or {}
    S = R.get('summary') or {}
    print(f"route: {rt.get('seconds')} s, {rt.get('length_m')} m, avenue spacing {rt.get('spacing_m')} m, snapped {rt.get('snapped')} ({rt.get('snap_m')} m); passes' positions at the same marks within {S.get('path_dev_m')} m over {S.get('path_marks')} mark pairs")
    for t in ('C1', 'N', 'C2'):
        p = P.get(t) or {}
        if p.get('error'):
            print(f'{t}: FAILED {p["error"]}')
        rs = p.get('restrict')
        if rs:
            print(f"{t} Classic restricted to New's layers: {len(rs.get('hidden') or [])} owners hidden ({', '.join((rs.get('hidden') or [])[:12])}{'…' if len(rs.get('hidden') or []) > 12 else ''}); parts {rs.get('parts')}; before {rs.get('befores')}; stand-ins {rs.get('stand_ins')}; learnt {rs.get('learnt')} names; re-applied {rs.get('runs')} times, {rs.get('ms')} ms in all (max {rs.get('max_ms')})")
    if P.get('N'):
        print('New layers:', ', '.join(P['N'].get('layers') or []))
    print()
    segs = sorted({k for p in P.values() for k in (p.get('seg') or {})})
    for p in P.values():  # (events before G1's drawn-frame rows: drawn frames per second worked out from the skipped count; intervals unknown)
        for g in (p.get('seg') or {}).values():
            if g.get('drawn_fps') is None and g.get('fps') is not None:
                g['drawn_fps'] = round(g['fps'] * (1 - (g.get('skipped') or 0) / max(1, g.get('frames') or 1)), 1)
                g['drawn_derived'] = True
    if any(g.get('drawn_derived') for p in P.values() for g in (p.get('seg') or {}).values()):
        print('(this event predates the drawn-frame rows: DRAWN frames per second is page fps x (1 - skipped / frames); the drawn-frame intervals are not known)\n')
    for k in segs:
        g = {t: ((P.get(t) or {}).get('seg') or {}).get(k) or {} for t in ('C1', 'N', 'C2')}
        title = f"Route with the player's pacing ({g['C1'].get('pace')})" if k == 'P' else 'Route with pacing Off'
        rows = [(l, g['C1'].get(f), g['N'].get(f), g['C2'].get(f)) for l, f in ROWS if any(g[t].get(f) is not None for t in g)]
        print(table(title + f"  (refresh {g['C1'].get('vsync_ms')} ms)", rows))
    legs(P, segs)
    print(table('Start (left out of the route tables)', [(l, *(f(P[t]) if P.get(t) else None for t in ('C1', 'N', 'C2'))) for l, f in WARM]))
    for t in ('C1', 'N', 'C2'):
        w = ((P.get(t) or {}).get('hold') or {}).get('windows')
        if w:
            print(f"{t} city hold windows [s, ms per drawn frame, loaded, tall groups queued]: {' '.join(str(x) for x in w)}")
    if longest:
        for k in segs:
            for t in ('C1', 'N', 'C2'):
                L = ((P.get(t) or {}).get('seg') or {}).get(k, {}).get('longest') or []
                print(f'### {t} {k}: the 8 longest frame intervals')
                for x in L:
                    print('  ', json.dumps(x))
    for t in ('C1', 'N', 'C2'):
        w = (P.get(t) or {}).get('warm') or {}
        if w.get('preps') is not None:
            print(f"{t} preps (ms): {w.get('preps')}  over the limit (went on): {w.get('prep_long') or '-'}  not run: {w.get('prep_skipped') or '-'}  pauses undone: {(P.get(t) or {}).get('pauses')}  dialogs closed: {(P.get(t) or {}).get('dialogs')}")
    D = R.get('diag')
    if D:
        print('\nDIAGNOSIS (what the flight was doing when the run stopped):')
        for k, v in D.items():
            print(f'  {k}: {json.dumps(v) if isinstance(v, (list, dict)) else v}')
    if R.get('beat'):
        print('\nheartbeat (every 5 s: pass, phase, wall s since the start, route s / total, game time, position, speed m/s, paused, frames and steps in the last second):', *R['beat'], sep='\n  ')
    if R.get('log'):
        print('\nlog:', *R['log'][-20:], sep='\n  ')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--device', help="the device id (Settings shows it: 'device d-...')")
    ap.add_argument('--file', help='a result JSON saved by a local run instead of PostHog')
    ap.add_argument('--json', help='also write the event\'s result here')
    ap.add_argument('--longest', action='store_true', help='also print each pass\'s 8 longest frames')
    a = ap.parse_args()
    R = json.load(open(a.file)) if a.file else latest(a.device)
    if a.json:
        json.dump(R, open(a.json, 'w'), indent=1)
    report(R, a.longest)
    return 0


if __name__ == '__main__':
    sys.exit(main())
