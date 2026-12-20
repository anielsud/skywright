#!/usr/bin/env python3
"""The renderer diagnostics' result (#642 G1: Settings > Developer > Renderer diagnostics, src/gfxDiag.js): the latest
gfx_diag event a device sent, or a result JSON a local run saved, as tables: one row per experiment, per renderer, and
the experiments read against their baselines (what each decides: src/gfx/STATUS.md "G1").

  python3 tools/analytics/gfx_diag.py --device d-0123abcd     (the id under Settings, "device ...")
  python3 tools/analytics/gfx_diag.py --file result.json      (a local run: tools/test/gfxcompare.py --diag --out)

ms/drawn is 1000 / drawn frames per second: the GPU's time per frame when the GPU is the limit (JS well under the
interval). Credentials as tools/analytics/gfx_compare.py.
"""
import argparse, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gfx_compare import latest, fmt  # noqa: E402

COLS = [('drawn fps', 'drawn_fps'), ('ms/drawn', 'ms_per_drawn'), ('page fps', 'fps'), ('drawn p50', 'ddt_p50'), ('drawn p90', 'ddt_p90'), ('drawn max', 'ddt_max'),
        ('JS p50', 'js_p50'), ('layers', 'layers_p50'), ('core', 'core_p50'), ('idle', 'idle_p50'), ('backlog fr', 'backlog_fr_p50'), ('bl max', 'backlog_fr_max'), ('fence ms', 'gpu_lat_p50'),
        ('skipped', 'skipped'), ('declined', 'declined'), ('drawn', 'drawn'), ('frames', 'frames'), ('up/fr', 'up_per_frame'), ('KB/fr', 'up_kb_per_frame'), ('draws', 'draws_p50'), ('tris k', 'tris_k_p50'), ('canvas', 'canvas')]


def table(rows):
    head = ['experiment'] + [c[0] for c in COLS]
    body = [[r.get('id', '?')] + [('x'.join(map(str, r[k])) if isinstance(r.get(k), list) else fmt(r.get(k))) for _, k in COLS] for r in rows]
    w = [max(len(str(x[i])) for x in [head] + body) for i in range(len(head))]
    line = lambda xs: '| ' + ' | '.join(str(x).ljust(w[0]) if i == 0 else str(x).rjust(w[i]) for i, x in enumerate(xs)) + ' |'
    return '\n'.join([line(head), '|' + '|'.join('-' * (n + 2) for n in w) + '|'] + [line(b) for b in body])


def by_id(runs):
    return {r.get('id'): r for r in runs}


def ms(r):
    return r.get('ms_per_drawn') if r else None


def readings(tag, runs):
    """the experiments against their baselines: ms per drawn frame, and what it says"""
    R, out = by_id(runs), []
    base_id = 'A always' if tag == 'N' else 'A'
    base = R.get(base_id)
    if not base:
        return out
    b = ms(base)
    again = R.get(base_id + ' again')  # (the baseline measured again after the hide / freeze / order rows: their reference is the mean)
    if again and ms(again) and b:
        out.append(f"baseline {base_id}: {fmt(b)} then {fmt(ms(again))} ms per drawn frame; the rows below are read against the mean")
        b = round((b + ms(again)) / 2, 1)
    if tag == 'N':
        f, p2, p3, fl, again = R.get('A filament'), R.get('A pending2'), R.get('A pending3'), R.get('A flush'), R.get('A filament again')
        if f and b:
            out.append(f"frame skipper: drawn fps {fmt(f.get('drawn_fps'))} with Filament's skipper, {fmt(base.get('drawn_fps'))} drawing every frame"
                       + (f", {fmt(p2.get('drawn_fps'))} on the core's own fences (2)" if p2 else '') + (f", {fmt(p3.get('drawn_fps'))} at latency 3" if p3 else '') + (f", {fmt(fl.get('drawn_fps'))} with a flush" if fl else '')
                       + f"; backlog {fmt(f.get('backlog_fr_p50'))} / {fmt(base.get('backlog_fr_p50'))} frames, fence {fmt(f.get('gpu_lat_p50'))} / {fmt(base.get('gpu_lat_p50'))} ms. "
                       + ('Skipping costs pictures: over-cautious' if (base.get('drawn_fps') or 0) > 1.15 * (f.get('drawn_fps') or 0) else 'About equal: the skipper is right and drawn fps is the GPU rate'))
        if f and again:
            out.append(f"drift: A filament {fmt(f.get('drawn_fps'))} then {fmt(again.get('drawn_fps'))} drawn fps at the end")
    elif R.get('A again'):
        out.append(f"drift: A {fmt(base.get('drawn_fps'))} then {fmt(R['A again'].get('drawn_fps'))} drawn fps at the end")
    for frac in ('1/2', '1/4'):
        k = f'{base_id} {frac} px'
        if R.get(k) and b:
            m = ms(R[k]); share = (b - m) / b / (1 - (0.5 if frac == '1/2' else 0.25)) if b else None
            out.append(f"canvas {frac} of the pixels: {fmt(b)} -> {fmt(m)} ms per drawn frame (pixel-proportional share of the frame: {fmt(round(share * 100)) if share is not None else '-'}%)")
    for k, r in R.items():
        if ' hide ' in k or ' freeze ' in k or k.endswith('first'):
            m = ms(r)
            if m is not None and b:
                out.append(f"{k}: {fmt(b)} -> {fmt(m)} ms per drawn frame ({'-' if m <= b else '+'}{fmt(round(abs(b - m), 1))}); JS {fmt(base.get('js_p50'))} -> {fmt(r.get('js_p50'))}; uploads/frame {fmt(base.get('up_per_frame'))} -> {fmt(r.get('up_per_frame'))}")
    return out


def report(R):
    print(f"Run {R.get('id')} ({R.get('kind')})  started {R.get('started')}  finished {R.get('finished')}" + (f"  STOPPED: {R['aborted']}" if R.get('aborted') else '  DONE'))
    P = R.get('passes') or {}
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
        runs = D.get('runs') or []
        if runs:
            print()
            print(table(runs))
            print()
            for line in readings(tag, runs):
                print('-', line)
    N, C = by_id(((P.get('N') or {}).get('diag') or {}).get('runs') or []), by_id(((P.get('C') or {}).get('diag') or {}).get('runs') or [])
    if N.get('A always') and C.get('A'):
        print('\n## New against Classic, ms per drawn frame (New drawing every frame; Classic as it is)')
        rows = [('pose A', 'A always', 'A'), ('pose A, 1/2 px', 'A always 1/2 px', 'A 1/2 px'), ('pose A, 1/4 px', 'A always 1/4 px', 'A 1/4 px'), ('pose B', 'B always', 'B'), ('pose B, 1/2 px', 'B always 1/2 px', 'B 1/2 px'), ('route', 'route always', 'route')]
        rows += [(f'pose A, {g} hidden', f'A always hide {g}', f'A hide {g}') for g in ('ground', 'city', 'flora', 'traffic', 'vehicle', 'water_sky')]
        print('| | New | Classic | New - Classic |\n|---|---|---|---|')
        for l, n, c in rows:
            a, b = ms(N.get(n)), ms(C.get(c))
            print(f"| {l} | {fmt(a)} | {fmt(b)} | {fmt(round(a - b, 1)) if a is not None and b is not None else '–'} |")
        print('\n(a family\'s cost = the baseline less its hidden row, in each renderer)')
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
