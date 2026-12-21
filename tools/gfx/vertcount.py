#!/usr/bin/env python3
"""Vertex work per frame by layer and program, New at Low (#642 vertex cost). Deterministic counts on this machine (no
timings ranked): what the GPU's vertex stage is given and what of it reaches the screen.

  python3 tools/gfx/vertcount.py --out DIR [--poses A,B,C] [--size 1920x1021] [--settle 10] [--report DIR]
  python3 tools/gfx/vertcount.py --out DIR --location islands --poses S0,S120   (#642 cull2: another place, from the air)

The game at Low (resolution 1x, Smooth edges off, pacing Off), the renderer comparison's flight (New York, noon,
clear, from the air) held on its route (src/gfxCompare.js makeRoute / pose: A = 20 s, B = 0.3 s, C = 2 s), New's frame
policy 'always', the city let finish loading (src/gfxDiag.js cityLoaded) and --settle s more. Per pose
(tools/gfx/vertcount.js, injected):
  - one frame with every draw call recorded and its triangles replayed through its own vertex shader (transform
    feedback): per draw its triangles, indices, unique vertices (vertex-shader invocations with index reuse counted
    once: what a post-transform cache gets at best), and its triangles classified on screen / outside the frustum /
    back-facing and culled / degenerate (and on screen under a pixel), the unique vertices of its on-screen triangles;
  - every layer hidden in turn for one frame (no replay): the draws that go are that layer's (each draw keyed by
    program, vertex array, range and instances), so every draw of the base frame gets its layer;
  - each program's vertex shader measured (gfx/test/materials/tools/shader_size.py measure: SPIR-V instructions after
    spirv-opt -O, texel fetches), the live source as the core compiled it.
Vertex work = unique vertices x instructions (and x texel fetches). Writes DIR/vert_<pose>.json and prints the tables.
Another place (--location, #642 cull2): the route is New York's, so its poses are from the air over the place's middle (its
world origin, 200 m over the ground there), S<deg> heading deg degrees from north (S0, S120, ...), the world let stream in
round it (--at-settle).
"""
import argparse, asyncio, json, os, re, shutil, sys, tempfile, time
from collections import defaultdict
import websockets
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'test'))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'gfx', 'test', 'materials', 'tools'))
from smoke import free_port, start_server, launch_chrome, CDP  # noqa: E402
sys.path.insert(0, HERE)
from budget import boot, TALL, CFG  # noqa: E402
from fragcount import new_material  # noqa: E402

S = 'window.__sky'
POSES = {'A': 20, 'B': 0.3, 'C': 2}

# one drawn frame recorded (tf: replayed), between the Diag's frameBegin and frameDone; o.hide: then each shown layer
# hidden for one frame, its draws' keys
COUNT = r"""(async (o) => {
  const S = window.__sky, V = window.__vc, D = S.diag, L = S.gfx.core.layers, gl = S.gfx.core.gl, ctx = V.ctxOf(gl);
  const raf = () => new Promise((r) => requestAnimationFrame(r));
  const one = async (tf) => { let got = null, want = true; const fb0 = D.frameBegin, fd0 = D.frameDone;
    D.frameBegin = function (now) { if (want) { want = false; V.begin(tf); } return fb0.call(this, now); };
    D.frameDone = function (fs) { const r = fd0.call(this, fs); if (V.on) got = V.end(); return r; };
    try { for (let i = 0; i < 20 && !got; i++) await raf(); } finally { D.frameBegin = fb0; D.frameDone = fd0; if (V.on) V.end(); }
    return (got || []).filter((d) => d.ctx === ctx); };
  const key = (d) => d.p + '/' + d.vao + '/' + d.el + '/' + d.off + '/' + d.count + '/' + d.fb;
  await raf(); await raf();
  const t0 = performance.now(), base = await one(true), tfMs = V.tfMs, ms = performance.now() - t0;
  const out = { base, tfMs, ms, hide: {}, vs: {}, fs: {}, err: V.err.splice(0), cam: S.rig?.cam ? [S.rig.cam.position.x, S.rig.cam.position.y, S.rig.cam.position.z] : null, canvas: [gl.canvas.width, gl.canvas.height] };
  if (o.hide) { for (const [k] of L.live) { if (!L.isShown(k)) continue; L.show(k, false); try { await raf(); const f = await one(false); const c = {}; for (const d of f) c[key(d)] = (c[key(d)] || 0) + 1; out.hide[k] = c; } finally { L.show(k, true); } } await raf(); await raf(); }
  const again = await one(false), c = {}; for (const d of again) c[key(d)] = (c[key(d)] || 0) + 1; out.again = c;
  for (const d of base) { if (!(d.p in out.vs)) { out.vs[d.p] = V.vs.get(d.p) || ''; out.fs[d.p] = V.fs.get(d.p) || ''; } }
  return out; })"""


# (another place: the vehicle held over its middle from the air, level, at a heading; the chase camera follows)
HOLD = r"""(() => { const S = window.__sky, F = S.F, ac = F.ac, T3 = S.THREE, up = new T3.Vector3(0, 1, 0), x0 = new T3.Vector3(0, (F.world.heightAt?.(0, 0) || 0) + 200, 0);
  const h0 = 0, H = (window.__vcHold = { h: h0, turn: (d) => { H.h = h0 + d * Math.PI / 180; } });
  const step0 = ac.step; ac.step = function (dt, env) { step0.call(this, dt, env); ac.x.copy(x0); ac.q.setFromAxisAngle(up, -H.h); ac.v?.set(Math.sin(H.h) * 55, 0, -Math.cos(H.h) * 55); ac.w?.set?.(0, 0, 0); };
  return 1; })()"""


def keyof(d):
    return f"{d['p']}/{d['vao']}/{d.get('el')}/{d['off']}/{d['count']}/{d['fb']}"


def attribute(m):
    """each base draw's layer: a key drawn n times in the base frame, fewer times with a layer hidden, belongs to that
    layer (the first such layer for each missing copy); keys whose count also differs in an unchanged repeat frame:
    'unsteady'"""
    base = m['base']; cnt = defaultdict(int)
    for d in base: cnt[keyof(d)] += 1
    owner = defaultdict(list)
    for lay, c in m['hide'].items():
        for k, n in cnt.items():
            miss = n - c.get(k, 0)
            if miss > 0: owner[k] += [lay] * miss
    seen = defaultdict(int)
    for d in base:
        k = keyof(d); i = seen[k]; seen[k] += 1
        if m['again'].get(k, 0) != cnt[k]: d['layer'] = 'unsteady'
        else: d['layer'] = owner[k][i] if i < len(owner[k]) else '(not attributed)'


ES31 = 'packUnorm4x8|unpackUnorm4x8|packSnorm4x8|unpackSnorm4x8|bitCount|bitfieldExtract|bitfieldInsert|bitfieldReverse|findLSB|findMSB|uaddCarry|usubBorrow|umulExtended|imulExtended|ldexp|frexp'


def weights(m, cache):
    from shader_size import measure
    W = {}
    for p, src in m['vs'].items():
        if not src: W[p] = {'spirvInstr': None, 'texOps': None}; continue
        h = hash(src)
        if h not in cache:
            try: cache[h] = measure(re.sub(r'\b(' + ES31 + r')\b', r'vc_\1', src), 'vert')  # (the core's ES 3.00 source defines these itself; glslang measures at ES 3.10, where they are built in)
            except Exception as e: cache[h] = {'error': str(e)[:200]}
        W[p] = cache[h]
    return W


def fsname(src):
    import re
    s = [x.replace('materialParams_', '') for x in re.findall(r'uniform\s+(?:\w+\s+)?sampler\w*\s+(\w+)', src)]
    return ' '.join(s) or '(no samplers)'


def report(pose, m, W):
    base = m['base']; fbs = defaultdict(lambda: [0, 0, 0])
    for d in base: e = fbs[d['fb']]; e[0] += 1; e[1] += d['tris']; e[2] += d.get('uniq') or 0
    main = max(fbs.items(), key=lambda x: x[1][1])[0]
    print(f"\n=== pose {pose}: {len(base)} draws, cam {m.get('cam')}, canvas {m.get('canvas')}, replay {m['tfMs']:.0f} ms; errors {m['err'][:4]}")
    print('  per framebuffer (draws / k tris / k unique verts): ' + ', '.join(f"fb{k}{' (main)' if k == main else ''} {v[0]}/{v[1] / 1000:.0f}/{v[2] / 1000:.0f}" for k, v in sorted(fbs.items(), key=lambda x: -x[1][1])))
    def agg(keyf):
        A = defaultdict(lambda: defaultdict(float))
        for d in base:
            k = keyf(d); a = A[k]; w = W.get(str(d['p'])) or W.get(d['p']) or {}; ins = w.get('spirvInstr') or 0; tex = w.get('texOps') or 0; u = d.get('uniq') or 0
            a['draws'] += 1; a['tris'] += d['tris']; a['idx'] += d['idx']; a['uniq'] += u; a['on'] += d.get('on', 0); a['out'] += d.get('out', 0); a['back'] += d.get('back', 0); a['degen'] += d.get('degen', 0); a['sub'] += d.get('sub', 0); a['onV'] += d.get('onV', 0)
            a['work'] += u * ins; a['texw'] += u * tex; a['onwork'] += d.get('onV', 0) * ins; a['ontex'] += d.get('onV', 0) * tex; a['range'] += d.get('range') or 0
            if d['fb'] != main: a['offmain_tris'] += d['tris']
            for i, v in enumerate(d.get('sz') or []): a[f'sz{i}'] += v
            for i, v in enumerate(d.get('band') or []): a[f'b{i}'] += v
            for i, v in enumerate(d.get('bandSub') or []): a[f'bs{i}'] += v
        return A
    tot = agg(lambda d: 'all')['all']
    hdr = f"  {'':44s} {'draws':>5s} {'k tris':>7s} {'on scr':>7s} {'out':>6s} {'back':>6s} {'degen':>5s} {'<1px':>6s} {'k idx':>7s} {'k uniq':>7s} {'k onV':>6s} {'M ins':>7s} {'M ins on':>8s} {'k tex':>7s} {'k tex on':>8s} {'share':>5s}"
    def rows(A, n=40, label=None):
        print(hdr)
        for k, a in sorted(A.items(), key=lambda x: -x[1]['work'])[:n]:
            print(f"  {str(label(k) if label else k)[:44]:44s} {a['draws']:5.0f} {a['tris'] / 1e3:7.1f} {a['on'] / 1e3:7.1f} {a['out'] / 1e3:6.1f} {a['back'] / 1e3:6.1f} {a['degen'] / 1e3:5.1f} {a['sub'] / 1e3:6.1f} {a['idx'] / 1e3:7.1f} {a['uniq'] / 1e3:7.1f} {a['onV'] / 1e3:6.1f} {a['work'] / 1e6:7.1f} {a['onwork'] / 1e6:8.1f} {a['texw'] / 1e3:7.0f} {a['ontex'] / 1e3:8.0f} {a['work'] / max(1, tot['work']):5.0%}")
    print('  by layer (vertex work = unique vertices x vertex-stage SPIR-V instructions; on = of on-screen triangles):')
    rows(agg(lambda d: d.get('layer', '?')))
    print('  all:'); rows({'all': tot})
    BANDS = ('<150', '150-400', '400-1k', '1-3k', '>3k')
    def sizes(A, n=25):
        print(f"  {'(on-screen k tris)':44s} {'on':>6s} {'<1px2':>6s} {'1-4':>6s} {'4-16':>6s} {'>16':>6s} | " + ' '.join(f'{b + " m":>13s}' for b in BANDS) + '   (band: on / of them < 1 px2)')
        for k, a in sorted(A.items(), key=lambda x: -x[1]['work'])[:n]:
            print(f"  {str(k)[:44]:44s} {a['on'] / 1e3:6.1f} {a['sz0'] / 1e3:6.1f} {a['sz1'] / 1e3:6.1f} {a['sz2'] / 1e3:6.1f} {a['sz3'] / 1e3:6.1f} | " + ' '.join(f"{a[f'b{i}'] / 1e3:6.1f}/{a[f'bs{i}'] / 1e3:6.1f}" for i in range(5)))
    print('  on-screen triangles by projected area and by distance (the nearest corner, eye depth), per layer (#642 lod-far):')
    byl = agg(lambda d: d.get('layer', '?')); sizes(byl); sizes({'all': tot})
    m['_summary'] = {k: {kk: round(vv) for kk, vv in v.items()} for k, v in list(byl.items()) + [('all', tot)]}
    names = {p: fsname(src) for p, src in m['fs'].items()}
    print('  by program (layer: vertex shader instructions / texel fetches; fragment samplers):')
    rows(agg(lambda d: (d.get('layer', '?'), d['p'])), 30, lambda k: f"{k[0]} p{k[1]} {(W.get(str(k[1])) or {}).get('spirvInstr')}/{(W.get(str(k[1])) or {}).get('texOps')} {names.get(str(k[1]), '')}")
    return tot


async def run(a):
    port = free_port(); srv = start_server(port); origin = f'http://127.0.0.1:{port}'
    profile = tempfile.mkdtemp(prefix='vertcount-'); os.makedirs(a.out, exist_ok=True)
    proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
    try:
        async with websockets.connect(ws_url, max_size=2 ** 31) as ws:
            cdp = CDP(ws)
            await cdp.send('Page.enable'); await cdp.send('Runtime.enable')
            await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=open(os.path.join(HERE, 'vertcount.js')).read())
            await boot(cdp, origin, 'new', a.tier)
            t0 = time.time()
            while True:
                tl = await cdp.js(TALL)
                if tl['loaded']: break
                if time.time() - t0 > 300: print('  tall groups still queued after 300 s', tl); break
                await asyncio.sleep(2)
            print(f'city in after {time.time() - t0:.0f} s; settling {a.settle} s', flush=True)
            await asyncio.sleep(a.settle)
            if a.setup: await cdp.js(open(a.setup).read(), timeout=120)
            if a.location != 'nyc': await cdp.js(HOLD)
            for p in a.poses.split(','):
                if p.startswith('S'): await cdp.js(f'window.__vcHold.turn({float(p[1:] or 0)}), 1'); await asyncio.sleep(a.at_settle)
                else: await cdp.js(f'window.__bgPose.t = {POSES[p]}, 1'); await asyncio.sleep(6)
                m = await cdp.js(f'{COUNT}({json.dumps({"hide": not a.no_hide})})', timeout=900)
                json.dump(m, open(os.path.join(a.out, f'vert_{p}.json'), 'w'))
                print(f'  pose {p} counted ({len(m["base"])} draws, replay {m["tfMs"]:.0f} ms)', flush=True)
    finally:
        proc.kill(); proc.wait(); srv.shutdown(); shutil.rmtree(profile, ignore_errors=True)


def show(d, poses):
    cache = {}
    for p in poses.split(','):
        f = os.path.join(d, f'vert_{p}.json')
        if not os.path.exists(f): continue
        m = json.load(open(f)); attribute(m); W = weights(m, cache); report(p, m, W)
        json.dump(m['_summary'], open(os.path.join(d, f'summary_{p}.json'), 'w'), indent=1)
        json.dump({'weights': W}, open(os.path.join(d, f'weights_{p}.json'), 'w'), indent=1)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out'); ap.add_argument('--report', help='print the tables of DIR/vert_<pose>.json, no run')
    ap.add_argument('--tier', default='low', help='the quality tier (#642 Medium content)'); ap.add_argument('--poses', default='A,B,C'); ap.add_argument('--size', default='1920x1021'); ap.add_argument('--settle', type=float, default=10)
    ap.add_argument('--no-hide', action='store_true', help='no per-layer frames (no layer attribution)')
    ap.add_argument('--setup', help='a JS file evaluated once the city is in (a switch to count against)')
    ap.add_argument('--location', default='nyc', help='the place (#642 cull2); not nyc: poses S<deg>, the start held from the air')
    ap.add_argument('--at-settle', type=float, default=15, help='s the world streams in round an S pose before it is counted')
    a = ap.parse_args()
    CFG['location'] = a.location
    if a.report: show(a.report, a.poses)
    else: asyncio.run(run(a)); show(a.out, a.poses)
