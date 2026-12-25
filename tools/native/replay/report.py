#!/usr/bin/env python3
"""What the players sent back (serve.py), side by side.   python3 tools/native/replay/report.py DIR/results"""
import glob, json, os, sys
q = lambda a, p: (sorted(a)[min(len(a) - 1, int(p * len(a)))] if a else float('nan'))
print(f"{'':34}{'frames/s':>9}{'gap p50':>9}{'p90':>7}{'p99':>7}{'core ms':>9}{'p90':>7}{'gpu ms':>8}{'cpu all':>9}{'start':>8}{'errors':>7}")
for f in sorted(glob.glob(os.path.join(sys.argv[1], '*.json')), key=lambda f: (os.path.basename(f).split('-', 1)[1], f)):
    r = json.load(open(f)); n = os.path.basename(f)[:-5].replace('.rec.gz', '')
    if 'failed' in r: print(f'{n:34}', 'FAILED', r['failed']); continue
    g, c, u = r['gap'], r['core'], [x for x in r['gpu'] if x > 0]
    print(f"{n:34}{r['drawn'] / r['secs']:9.1f}{q(g, .5):9.1f}{q(g, .9):7.1f}{q(g, .99):7.1f}{q(c, .5):9.2f}{q(c, .9):7.2f}{q(u, .5):8.1f}{r.get('allThreadsMs', float('nan')):9.1f}{(r['createMs'] + r['loadMs'] + r['settleMs']) / 1000:7.1f}s{r['errors']:7d}  {r['error'][:80]}  draws {r['draws']} samples {r.get('samples')} triangles {r['triangles']} skipped {r['ticks'] - r['drawn']}")
