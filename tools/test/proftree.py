#!/usr/bin/env python3
"""Read a DevTools CPU profile (bench.py --profile DIR writes <location>.cpuprofile; --spikes, <location>-spikes.cpuprofile).

  python3 tools/test/proftree.py PROFILE [--min-ms 300] [PATTERN ...]
      inclusive time per function (its own time plus everything it called; a recursive function counted once per
      sample), most first; PATTERNs keep only the functions whose 'name file:line' contains one of them
  python3 tools/test/proftree.py PROFILE --tree ROOT [--depth 3] [--min-ms 150]
      top-down from every function whose 'name file:line' starts with ROOT (e.g. 'tallMeshGen realCity.js'), its
      callees' inclusive time nested under it, calls of the same function at one level merged

Inclusive time answers "how much of the frame is under X" (DevTools' Bottom-Up shows self time; its Call Tree splits
one function across every path that reaches it). Samples are 0.2 ms apart at bench.py's interval, so a number under a
few ms is noise.
"""
import argparse, collections, json, sys


def load(path):
    p = json.load(open(path)); N = {n['id']: n for n in p['nodes']}; par = {}
    for n in p['nodes']:
        for c in n.get('children', []):
            par[c] = n['id']
    own = collections.Counter()
    for s, d in zip(p['samples'], p['timeDeltas']):
        own[s] += d
    return N, par, own


def name(N, i):
    cf = N[i]['callFrame']; return f"{cf['functionName'] or '(anon)'} {cf['url'].split('/')[-1]}:{cf['lineNumber'] + 1}"


def inclusive(N, par, own, pats, min_us):
    inc = collections.Counter()
    for nid, us in own.items():
        seen, x = set(), nid
        while x is not None:
            k = name(N, x)
            if k not in seen:
                inc[k] += us; seen.add(k)
            x = par.get(x)
    for k, us in inc.most_common():
        if us < min_us:
            break
        if not pats or any(q in k for q in pats):
            print(f'{us / 1e3:9.1f} ms  {k}')


def tree(N, own, root, depth, min_us):
    tot = {}

    def T(i):
        if i not in tot:
            tot[i] = own[i] + sum(T(c) for c in N[i].get('children', []))
        return tot[i]

    def show(ids, d, ind):
        agg = collections.defaultdict(list)
        for i in ids:
            agg[name(N, i)].append(i)
        for k, v in sorted(agg.items(), key=lambda kv: -sum(T(i) for i in kv[1])):
            t = sum(T(i) for i in v)
            if t < min_us:
                continue
            print(f"{' ' * ind}{t / 1e3:9.1f} ms  {k}")
            if d > 1:
                show([c for i in v for c in N[i].get('children', [])], d - 1, ind + 2)

    roots = [i for i in N if name(N, i).startswith(root)]
    if not roots:
        sys.exit(f'no function starting {root!r} in the profile')
    # (a root called under another root: counted under the outer one only)
    anc = set()
    for i in roots:
        for c in N[i].get('children', []):
            stack = [c]
            while stack:
                x = stack.pop(); anc.add(x); stack.extend(N[x].get('children', []))
    show([i for i in roots if i not in anc], depth, 0)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('profile'), ap.add_argument('patterns', nargs='*')
    ap.add_argument('--tree'), ap.add_argument('--depth', type=int, default=3), ap.add_argument('--min-ms', type=float)
    a = ap.parse_args(); N, par, own = load(a.profile)
    if a.tree:
        tree(N, own, a.tree, a.depth, (a.min_ms if a.min_ms is not None else 150) * 1e3)
    else:
        inclusive(N, par, own, a.patterns, (a.min_ms if a.min_ms is not None else 300) * 1e3)
