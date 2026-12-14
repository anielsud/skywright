"""Profile sheets for the sweep: one PNG per place, one panel per unresolved run, the solve BEFORE (the owner's saved
answers: grey) and AFTER (plus a proposal's answers: orange, red where steeper than 8%) against what the scan measured.

Needs matplotlib, which the city venv does not have: run it with any Python that has matplotlib and the city venv's numpy /
scipy on its path (e.g. a venv with a .pth file pointing at the city venv's site-packages).

    PY -I tools/proto/review/sweep_sheet.py OUTDIR R0869 R0040 ...            # before only (the saved answers)
    PY -I tools/proto/review/sweep_sheet.py OUTDIR --proposals [ids ...]     # before / after for proposals.json (all, or ids)
    PY -I tools/proto/review/sweep_sheet.py OUTDIR --cand FILE [ids ...]     # a candidates file from sweep.py (sweep_cands.json)

Legend: black dots the road's own scan reading (ground), cyan dots deck readings, tan the scan's ground under the road, dashed
brown the checked DEM, cyan dashes deck layers over the road, green today's game, red x readings dropped by a rule, yellow
diamonds pins, violet a matched road's height. Shaded: the place's own run.
"""
import json, sys, math
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import sweep_lib as S, solve_unit


def finals(GR):
    return solve_unit.finals_by_index(GR)


def panel(ax, D, GRb, GRa, r, pins, title):
    P = S.run_profile(D, GRa, r, pad=24)
    fb, fa = finals(GRb), finals(GRa)
    s = np.array(P['s']); g = P['g']
    def arr(v): return np.array([np.nan if q is None else q for q in v], float)
    h = arr(P['h']); v = np.array(P['verdict'])
    meas = np.array([(P['state'][j] in (1, 2, 3) or True) and not P['own'][j] for j in range(len(g))])
    ax.axvspan(s[P['a'] - P['k'][0]] - 2.5, s[P['b'] - P['k'][0]] + 2.5, color='#ffe9c9', zorder=0)
    ax.plot(s, arr(P['dem']), '--', color='#8b5a2b', lw=0.8, label='DEM')
    ax.plot(s, arr(P['ground']), '.', color='#d2b48c', ms=3, label='scan ground')
    ax.plot(s, arr(P['deck_top']), '_', color='#00a0c0', ms=6, label='deck top')
    ax.plot(s, arr(P['deck_low']), '_', color='#0070a0', ms=6, label='deck low')
    ax.plot(s, arr(P['game']), '-', color='#2ca02c', lw=0.8, alpha=0.8, label='game')
    hm = np.where(v == 1, h, np.nan); hd = np.where(v == 2, h, np.nan)
    ax.plot(s, hm, 'o', color='k', ms=2.5, label='reading')
    ax.plot(s, hd, 'o', color='#00b5e0', ms=2.5, label='deck reading')
    ax.plot(s, arr(P['dropped']), 'x', color='red', ms=4, label='dropped')
    yb = np.array([fb.get(q, P['final'][j] if not P['own'][j] else np.nan) if fb.get(q) is not None else (P['h'][j] if (not P['own'][j] and P['h'][j] is not None) else np.nan) for j, q in enumerate(g)], float)
    ya = np.array([fa.get(q) if fa.get(q) is not None else (P['final'][j] if P['final'][j] is not None else np.nan) for j, q in enumerate(g)], float)
    ax.plot(s, yb, '-', color='#888888', lw=2.2, alpha=0.6, label='before')
    ax.plot(s, ya, '-', color='#ff7f0e', lw=1.3, label='after')
    gr = np.abs(np.diff(ya)) / np.maximum(np.diff(s), 0.1)
    ownm = np.array(P['own'])
    for j in np.flatnonzero((gr > 0.08) & (ownm[:-1] | ownm[1:])):
        ax.plot(s[j:j + 2], ya[j:j + 2], '-', color='red', lw=1.6)
    for p in pins:
        st = None
        for lid, (road, i0, n) in GRa['meta'].items():
            if lid == r['line']:
                pass
        ax.plot([p['_s']], [p['h']], 'D', color='gold', mec='k', ms=5) if p.get('_s') is not None else None
    ax.set_title(title, fontsize=7, loc='left')
    ax.tick_params(labelsize=6)
    lo = np.nanmin(np.r_[ya, yb, hm, hd]) if np.isfinite(np.r_[ya, yb, hm, hd]).any() else 0
    hi = np.nanmax(np.r_[ya, yb, hm, hd]) if np.isfinite(np.r_[ya, yb, hm, hd]).any() else 10
    top = np.nanmax(np.r_[arr(P['deck_top']), hi]) if np.isfinite(arr(P['deck_top'])).any() else hi
    ax.set_ylim(lo - 3, max(hi + 3, min(top + 1.5, hi + 20)))


def sheet(D, uid, A0, cand, out, info=''):
    Mb = S.assess(D, uid, A0); Ma = S.assess(D, uid, A0 + cand) if cand else Mb
    GRb, GRa = Mb['GR'], Ma['GR']
    runs = [r for r in GRa['runs'] if r['uid'] == uid]
    runs = sorted(runs, key=lambda r: -(abs(r['max_grade_pct']) * 5 + r['len_m']))[:6]
    n = max(1, len(runs)); cols = 2 if n > 1 else 1; rows = math.ceil(n / cols)
    fig, axs = plt.subplots(rows, cols, figsize=(7.5 * cols, 2.6 * rows + 0.9), squeeze=False)
    U = D.U[uid]
    # pins: station on the run's road
    pins = []
    for a in cand:
        for p in a.get('pins', []):
            pins.append(dict(p))
    for i, r in enumerate(runs):
        ax = axs[i // cols][i % cols]
        road, i0, nn = GRa['meta'][r['line']]
        ps = []
        for p in pins:
            if p['way'] in r['ways'] or True:
                wi = D.widx.get(int(p['way']))
                if wi is None: continue
                for wj, fwd, off in D.road_ways[road]:
                    if wj == wi:
                        L = D.ways[wj]['len']; ps.append(dict(p, _s=off + (p['at_m'] if fwd else L - p['at_m'])))
        rb = next((q for q in GRb['runs'] if q['uid'] == uid and q['line'] == r['line'] and abs(q['s0'] - r['s0']) < 30), None)
        t = f"{r['name']}  ways {','.join(str(w) for w in r['ways'][:3])}  {r['len_m']:.0f} m  grade {rb['max_grade_pct'] if rb else '-'} -> {r['max_grade_pct']}%  gap {r['min_gap_m']}  {'; '.join(r['warn'])[:90]}"
        panel(ax, D, GRb, GRa, r, ps, t)
    for j in range(n, rows * cols): axs[j // cols][j % cols].axis('off')
    fig.suptitle(f"{uid} [{U['pattern']}] {' / '.join(U['names'][:3])}  group {','.join(Ma['members'])}\n"
                 f"before {Mb['steepest_pct']}% {len(Mb['warnings'])} warn  ->  after {Ma['steepest_pct']}% {len(Ma['warnings'])} warn   {info}"[:400], fontsize=8, x=0.01, ha='left')
    fig.tight_layout(rect=(0, 0, 1, 0.93 if rows > 1 else 0.86))
    fig.savefig(out, dpi=90); plt.close(fig)


def grid(D, jobs, A0, out, per=4):
    """contact sheets: `per` places per PNG, one row each, the two runs the proposal moves most (else the steepest)"""
    for b in range(0, len(jobs), per):
        chunk = jobs[b:b + per]
        fig, axs = plt.subplots(len(chunk), 2, figsize=(15, 2.5 * len(chunk)), squeeze=False)
        for i, (uid, cand, info) in enumerate(chunk):
            try:
                Mb = S.assess(D, uid, A0); Ma = S.assess(D, uid, A0 + cand) if cand else Mb
                GRb, GRa = Mb['GR'], Ma['GR']; fb, fa = finals(GRb), finals(GRa)
                runs = [r for r in GRa['runs'] if r['uid'] == uid]
                mv = lambda r: max([abs((fa.get(g) or 0) - (fb.get(g) or 0)) for g in range(r['gi'][0], r['gi'][1] + 1)] or [0])
                runs = sorted(runs, key=lambda r: (-mv(r), -len(r['warn']), -abs(r['max_grade_pct'])))[:2]
                for k in range(2):
                    ax = axs[i][k]
                    if k >= len(runs): ax.axis('off'); continue
                    r = runs[k]; road = GRa['meta'][r['line']][0]; ps = []
                    for a in cand:
                        for p in a.get('pins', []):
                            wi = D.widx.get(int(p['way']))
                            for wj, fwd, off in D.road_ways[road]:
                                if wj == wi: L = D.ways[wj]['len']; ps.append(dict(p, _s=off + (p['at_m'] if fwd else L - p['at_m'])))
                    t = (f"{uid} [{D.U[uid]['pattern']}] {info}  |  " if k == 0 else '') + f"{r['name'][:30]} {r['len_m']:.0f} m  {r['max_grade_pct']}%  gap {r['min_gap_m']}  {'; '.join(r['warn'])[:60]}"
                    panel(ax, D, GRb, GRa, r, ps, t)
                axs[i][0].text(0.0, -0.22, f"before {Mb['steepest_pct']}% {[S.warn_kind(w) for w in Mb['warnings']]} -> after {Ma['steepest_pct']}% {[S.warn_kind(w) for w in Ma['warnings']]}", transform=axs[i][0].transAxes, fontsize=6)
            except Exception as e:
                axs[i][0].set_title(f'{uid} failed {e}', fontsize=7)
        fig.tight_layout(); fig.savefig(out / f'grid_{b // per:03d}.png', dpi=80); plt.close(fig)


def main():
    out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True); args = [a for a in sys.argv[2:] if a != '--grid']
    D = S.load(); A0 = S.owner_answers()
    jobs = []
    if args and args[0] in ('--proposals', '--cand'):
        f = HERE / 'proposals.json' if args[0] == '--proposals' else Path(args[1]); ids = set(args[1 if args[0] == '--proposals' else 2:])
        P = json.load(open(f))['proposals']
        seen = set()
        for p in P:
            if ids and p['unit'] not in ids: continue
            if p['unit'] in seen: continue
            seen.add(p['unit'])
            jobs.append((p['unit'], [S.ANS.validate(dict(a)) for a in p['answers'] if a['kind'] != 'note'], f"{p['recipe']} [{p['confidence']}]"))
    elif args and args[0] == '--owner':   # the owner's own answers on these places: before without them, after with them
        ids = args[1:]
        for u in ids:
            ws = {w for w in D.U[u].get('ways', [])}
            mine = [a for a in A0 if ({st['way'] for st in a['stretches']} | {p['way'] for p in a['pins']}) & ws]
            jobs.append((u, mine, 'owner: ' + ', '.join(a['kind'] for a in mine)))
        A0 = [a for a in A0 if not any(a is m for _, c, _ in jobs for m in c)]
    else:
        jobs = [(u, [], '') for u in args]
    if '--grid' in sys.argv:
        grid(D, jobs, A0, out)
        print(f'{len(jobs)} places in {out}/grid_*.png'); return
    for uid, cand, info in jobs:
        try: sheet(D, uid, A0, cand, out / f'{uid}.png', info)
        except Exception as e: print(uid, 'failed', e)
    print(f'{len(jobs)} sheets in {out}')


if __name__ == '__main__':
    main()
