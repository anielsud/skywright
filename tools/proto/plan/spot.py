"""Stage 4: ten random stretches whose lanes the lane policy changed (README "Lane policy"), for the owner's spot check.

  python -I spot.py [BEFORE_roads.json] [SEED]   -> plan/spot.json, plan/spot.txt

Per stretch: road name, the middle of its changed part (game x, z and lat, lon), the tagged layout and its source, the
layout before (the previous run's roads.json, if given: the old per-stretch width rule) and after (the pieces: lanes per
direction, parking sides, margin, lane width, the lane group's offset across the roadbed, and why).
"""
import sys, json, random
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pcommon import OUT, load_json, dump_json
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'surface'))
from common import game2ll  # noqa: E402

CHANGE = ('dropped', 'added')


def lay(nf, nb, pr, pl):
    pk = '+'.join(s for s, v in (('R', pr), ('L', pl)) if v) or 'none'
    return f'{nf} fwd / {nb} bwd, parking {pk}'


def main():
    before = load_json(sys.argv[1]) if len(sys.argv) > 1 else None
    seed = int(sys.argv[2]) if len(sys.argv) > 2 else 20261213
    roads = load_json(OUT / 'roads.json'); z_ = np.load(OUT / 'stations.npz'); d = {k: z_[k] for k in ('x', 'z', 's', 'level', 'boro')}
    old = {}
    if before:
        for r in before:
            for st in r['stretches']: old[(r['row'], st['i0'])] = st
    cand = [(r, st) for r in roads for st in r['stretches'] if (d['level'][st['i0']:st['i1']] == 0).all() and d['boro'][st['i0']] < 5
            and any(any(w.split(' ')[1] in CHANGE for w in p['why']) for p in st['pieces'])]
    random.Random(seed).shuffle(cand)
    out = []
    for r, st in cand[:10]:
        ch = [p for p in st['pieces'] if any(w.split(' ')[1] in CHANGE for w in p['why'])]
        p0 = max(ch, key=lambda p: p['i1'] - p['i0']); k = (p0['i0'] + p0['i1']) // 2
        x, z = float(d['x'][k]), float(d['z'][k]); lon, lat = game2ll(x, z)
        o = old.get((r['row'], st['i0']))
        rec = dict(name=r['name'] or '(no name)', cls=r['cls'], road=r['key'], way=st['way'], x=round(x, 1), z=round(z, 1),
                   lat=round(float(lat), 6), lon=round(float(lon), 6), width_med=st['width_med'],
                   tagged=lay(st['n_fwd_tag'], st['n_bwd_tag'], st['park_r_tag'], st['park_l_tag']) + f" (lanes {st['lanes_src']}, parking {st['park_src']})",
                   before=(lay(o['n_fwd'], o['n_bwd'], o['park_r'], o['park_l']) + (f"; {', '.join(o['adjust'])}" if o['adjust'] else '')) if o else None,
                   after=[dict(m=round(float(d['s'][p['i1'] - 1] - d['s'][p['i0']]) + 2.5, 1), layout=lay(p['n_fwd'], p['n_bwd'], p['park_r'], p['park_l']),
                               lane_w=p['lane_w'], margin=[p['margin_r'], p['margin_l']], off=p['off'], why=p['why']) for p in st['pieces'] if p['lane_w'] is not None])
        out.append(rec)
    dump_json(out, OUT / 'spot.json', indent=1)
    lines = []
    for i, r in enumerate(out, 1):
        lines.append(f"{i}. {r['name']} ({r['cls']}), way {r['way']}, x {r['x']} z {r['z']} ({r['lat']}, {r['lon']}), roadbed {r['width_med']} m")
        lines.append(f"   tagged: {r['tagged']}")
        lines.append(f"   before: {r['before']}")
        for p in r['after']:
            lines.append(f"   after:  {p['m']:6.1f} m  {p['layout']}, lanes {p['lane_w']} m, margin R/L {p['margin']}, offset {p['off']}"
                         + (f"  [{'; '.join(p['why'])}]" if p['why'] else ''))
    (OUT / 'spot.txt').write_text('\n'.join(lines) + '\n'); print('\n'.join(lines))


if __name__ == '__main__':
    main()
