#!/usr/bin/env python3
"""The near cells' self-overdraw, and what splitting them would save (#642 near split). Deterministic counts on this
machine (fragments, triangles, draws; no timings), New mode only.

  python3 tools/gfx/nearsplit.py --out DIR [--poses A,B,C,D,E] [--variants off,on,on400,piece,bld,bld200] [--k 6] [--d 400]
  python3 tools/gfx/nearsplit.py --report DIR

The flight, poses and counting are tools/gfx/fragcount.py's (New York, noon, Low, 1920x934 by default, city loaded):
A (20 s along the comparison route), B (0.3 s), C, D, E (2, 8, 40 s). --k: tallAssemble.js NEAR_PIECES.k for the run (the
cells cut k x k, a piece's buildings together in the list; 1: main's order). At each pose, each variant is counted:
  base     the game as it is
  off      src/gfx/layers/buildings.js NEAR_SPLIT off: every near cell one drawable (with its plain half); with --k 1
           this is main's state
  on, onD  NEAR_SPLIT on (the core's split, gfx/core/drawbox.inl DRAW_PARTS), within its default or D m
  pre      (in the table) off plus a depth-only pre-pass oracle, worked out from off's counts, not drawn: it saves all
           the city waste and costs the city's triangles again and its fragments again depth-only
  emulated in JavaScript at the pose (the headroom before the core had it): NEAR_SPLIT off, every near cell within
  --d (or D) m of the camera (nearest point of its box) hidden and drawn as separate drawables over the same mesh,
  each with a box the core ranks (DRAW_BOX cull + near first) and the cell's occlusion bounds:
  piece    each piece of the cell (consecutive buildings of one piece: its main run and its late run, each half)
  bld, bldD every building (a record of the cell's list, realCity.js partsOf) its own box and ranges
City draws in the table are GL draw calls (what fragcount.js saw); 'near-split draws' the emulation's drawables.
Writes DIR/new.json and prints the table.
"""
import argparse, asyncio, json, os, shutil, sys, tempfile, time
import websockets
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(HERE, '..', 'test'))
from smoke import free_port, start_server, launch_chrome, CDP  # noqa: E402
import fragcount as FC  # noqa: E402

S = 'window.__sky'
POSES = {'A': 20, 'B': 0.3, 'C': 2, 'D': 8, 'E': 40}

EMU = r"""(async (o) => {
  const S = window.__sky, F = S.F, R = F.world.towns.city.core, g = S.gfx.core.loop.gfx;
  const B = await import(new URL('src/gfx/layers/buildings.js', location.href).href), Lm = await import(new URL('src/gfx/layers.js', location.href).href);
  const Oc = await import(new URL('src/occlusion.js', location.href).href);
  const st = (window.__ns ||= { made: [], hid: [] });
  for (const id of st.made) g.destroyDrawable(id); st.made = [];
  if (st.hid.length) { g.visibility(st.hid, true); st.hid = []; }
  if (o.split != null && B.NEAR_SPLIT) B.NEAR_SPLIT.on = o.split;
  if (B.NEAR_SPLIT) B.NEAR_SPLIT.d = o.sd || B.NEAR_SPLIT.d0 || (B.NEAR_SPLIT.d0 = B.NEAR_SPLIT.d);
  if (!o.mode) return { reverted: true };
  const cam = o.cam, D = o.d, ctx = { stats: { split: { miss: 0, clamp: 0 } } }, rg = [0, 0, 0, 0];
  const dist = (b) => Math.hypot(Math.max(b[0] - cam[0], 0, cam[0] - b[3]), Math.max(b[1] - cam[1], 0, cam[1] - b[4]), Math.max(b[2] - cam[2], 0, cam[2] - b[5]));
  let cells = 0, parts = 0, draws = 0, made = 0, tris = 0;
  for (const d of R.draws) {
    if (d.kind !== 'cell' || !d.id || !d.parts || dist(d.box) > D) continue;
    const tw = d.tw, cOn = d.sent === 1, pOn = !!tw && tw.sent === 1; if (!cOn && !pOn) continue;
    cells++;
    const P = d.parts, nb = P.n, A = d.base + d.drawRange.start, N = d.drawRange.count, per = o.mode === 'bld';
    /* (runs: consecutive buildings of one piece (tallAssemble.js NEAR_PIECES: a piece's buildings are together in the list), or each building) */
    const runs = []; for (let b = 0; b < nb; b++) { const L = runs[runs.length - 1]; if (!per && L && P.piece[L.b1 - 1] === P.piece[b]) L.b1 = b + 1; else runs.push({ b0: b, b1: b + 1 }); }
    parts += runs.length;
    const occB = Oc.worldBounds(d);
    for (const r of runs) {
      const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let b = r.b0; b < r.b1; b++) for (let k = 0; k < 3; k++) { bb[k] = Math.min(bb[k], P.box[b * 6 + k]); bb[k + 3] = Math.max(bb[k + 3], P.box[b * 6 + k + 3]); }
      for (const sec of [0, 1]) {
        const s = d.base + P.off[r.b0 * 4 + sec * 2], e = d.base + P.off[(r.b1 - 1) * 4 + sec * 2] + P.off[(r.b1 - 1) * 4 + sec * 2 + 1], n = e - s;
        if (n <= 0 || s < A || e > A + N) continue;
        B.mapRange(ctx, d.geo, s, n, rg);
        for (const [os, on, mi, shown] of [[rg[0], rg[1], tw?.mi, pOn], [rg[2], rg[3], d.mi, cOn]]) {
          if (!on || !shown) continue;
          draws++;
          const id = g.createDrawable({ mesh: d.geo.id, mi, transform: d.geo.m, order: Lm.ORDER.world, layers: Lm.BITS.world | Lm.BITS.city, offset: os, count: on });
          g.drawBox(id, bb, { cull: true, nearFirst: true }); g.occDraw(id, occB); st.made.push(id); made++; tris += on / 3;
        }
      }
    }
    if (cOn) st.hid.push(d.id); if (pOn) st.hid.push(tw.id);
  }
  if (st.hid.length) g.visibility(st.hid, false);
  return { cells, parts, draws, made, tris, miss: ctx.stats.split.miss, clamp: ctx.stats.split.clamp };
})"""

CAMHOOK = r"""(() => { const L = window.__sky.gfx.core.loop; if (!L.__nsc) { const f = L.frame; L.frame = function (c, g) { window.__nsCam = c; return f.call(this, c, g); }; L.__nsc = 1; } return 1; })()"""
CAM = r"""(() => { const e = window.__nsCam.matrixWorld.elements; return [e[12], e[13], e[14]]; })()"""


def city(m):
    px = m['px']; f = w = dr = pr = 0
    for k, v in m['keys'].items():
        if FC.new_family(m['progs'].get(str(v['progs'][0]), {})) != 'city': continue
        f += v['frags']; w += v['win']; dr += v['draws']; pr += v['prims']
    alls = [x['all'] for x in m['frames'] if 'all' in x]
    return {'all': alls[0] / px, 'city': f / px, 'own': w / px, 'waste': (f - w) / px, 'draws': dr, 'tris': pr}


async def count(cdp, pose, label, var, a):
    t = time.time()
    if var.startswith('piece') or var.startswith('bld'):
        cam = await cdp.js(CAM); mode = 'bld' if var.startswith('bld') else 'piece'; dd = var[len(mode):]
        emu = await cdp.js(f'{EMU}({json.dumps({"mode": mode, "d": float(dd) if dd else a.d, "cam": cam, "split": False})})', timeout=120)
    elif var in ('off', 'pre') or var.startswith('on'):
        emu = await cdp.js(f'{EMU}({json.dumps({"mode": None, "split": var.startswith("on"), "sd": float(var[2:]) if var.startswith("on") and var[2:] else None})})', timeout=120)
    else:
        emu = None
    await asyncio.sleep(1.5)
    m = await cdp.js(f'{FC.COUNT}({json.dumps({"split": None})})', timeout=600)
    m['pose'] = pose; m['label'] = label; m['var'] = var; m['emu'] = emu
    m['core'] = await cdp.js(f"(() => {{ const g = {S}.gfx.core.loop.gfx, s = g.stats(), ri = g.rankInfo(16); return {{ errors: s.errors, ranked: ri.ranked, slots: ri.slots, overflow: ri.overflow, split: g.splitInfo ? g.splitInfo() : null }}; }})()")
    await cdp.js(f'{EMU}({json.dumps({"mode": None, "split": True})})', timeout=120)
    c = city(m)
    print(f"  {label:6s} {var:5s} all {c['all']:.3f} city {c['city']:.3f} own {c['own']:.3f} waste {c['waste']:.3f} city draws {c['draws']} tris {c['tris'] / 1e3:.0f}k emu {emu} core {m['core']} ({time.time() - t:.0f} s)", flush=True)
    return m


async def run(a, origin, ws_url):
    async with websockets.connect(ws_url, max_size=2 ** 30) as ws:
        cdp = CDP(ws)
        await cdp.send('Page.enable'); await cdp.send('Runtime.enable')
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=open(os.path.join(HERE, 'fragcount.js')).read())
        await cdp.send('Page.navigate', url=origin + '/')
        await cdp.wait_for('window.__sky && window.__sky.settings', 120, 'boot')
        await cdp.js("""(() => { let s = {}; try { s = JSON.parse(localStorage.getItem('skywright.settings') || '{}') || {}; } catch {}
            Object.assign(s, { renderer: 'new', quality: 'low', resolution: '1', smoothEdges: false, pacing: 'off', analytics: false, v: Math.max(3, s.v || 0) });
            localStorage.setItem('skywright.settings', JSON.stringify(s)); return 1; })()""")
        await cdp.send('Page.navigate', url=origin + '/')
        await cdp.wait_for("window.__sky && window.__sky.hangar && window.__sky.presets.length && !document.getElementById('splash')", 120, 'boot 2')
        await cdp.js(f'{S}.gfx.core.ready.then(() => 1)', timeout=120)
        await cdp.js(f"import(new URL('src/tallAssemble.js', location.href).href).then((M) => {{ M.NEAR_PIECES.k = {a.k}; return 1; }})")
        await cdp.js(f"""(() => {{ Object.assign({S}.flightCfg, {json.dumps(FC.CFG)}); {S}.settings.quality = 'low';
            const d = {S}.presets.find((p) => {{ try {{ const x = {S}.analyze(p); return !x.car && !x.boat && !x.heli && !x.rocket && !x.bike; }} catch {{ return false; }} }}) || {S}.presets[0]; {S}.hangar.load(d); {S}.startFlight(); return d.name; }})()""")
        await cdp.wait_for(f'{S}.F && {S}.F.world', 240, 'the flight')
        await cdp.js(FC.SETUP, timeout=120); await cdp.js(CAMHOOK)
        await cdp.wait_for(f'{S}.F.t > 0.5 && !{S}.F.warm', 240, 'flying')
        t0 = time.time()
        while True:
            tl = await cdp.js(FC.TALL)
            if tl['loaded']: break
            if time.time() - t0 > 300: print('  tall groups still queued after 300 s', tl); break
            await asyncio.sleep(2)
        print(f'tall groups in after {time.time() - t0:.0f} s; settling {a.settle} s', flush=True)
        await asyncio.sleep(a.settle)
        res = {'counts': [], 'd': a.d, 'k': a.k}
        for p in a.poses.split(','):
            await cdp.js(f'window.__fcPose.t = {POSES[p]}, 1'); await asyncio.sleep(4)
            for v in a.variants.split(','):
                if v == 'pre': continue
                res['counts'].append(await count(cdp, p, p, v, a))
        return res


def report(res):
    rows = {}
    for m in res['counts']: rows[(m['pose'], m['var'])] = (city(m), m)
    poses = list(dict.fromkeys(p for p, _ in rows)); vars_ = list(dict.fromkeys(v for _, v in rows))
    if any(v == 'off' for v in vars_): vars_.append('pre')
    print(f"\nfragments per screen pixel (city waste = city fragments shaded and later covered), draws, triangles k; near cells within {res.get('d')} m for the emulated variants")
    print(f"{'pose':5s} {'variant':7s} {'all':>6s} {'city':>6s} {'waste':>6s} {'saved':>6s} {'city draws':>10s} {'near-split draws':>16s} {'city tris k':>11s}")
    for p in poses:
        base = rows.get((p, 'off')) or rows.get((p, 'base'))
        for v in vars_:
            if v == 'pre':
                if not (p, 'off') in rows: continue
                c = rows[(p, 'off')][0]
                print(f"{p:5s} {'pre':7s} {c['all'] - c['waste']:6.3f} {c['own']:6.3f} {0:6.3f} {c['waste']:6.3f} {c['draws'] * 2:10d} {'':>16s} {c['tris'] * 2 / 1e3:11.0f}  (+{c['city']:.2f} screens depth-only)")
                continue
            if (p, v) not in rows: continue
            c, m = rows[(p, v)]; e = m.get('emu') or {}
            sv = base[0]['waste'] - c['waste'] if base else 0
            nd = e.get('draws', '') if e else ''
            print(f"{p:5s} {v:7s} {c['all']:6.3f} {c['city']:6.3f} {c['waste']:6.3f} {sv:6.3f} {c['draws']:10d} {str(nd):>16s} {c['tris'] / 1e3:11.0f}")


async def main(a):
    port = free_port(); srv = start_server(port); origin = f'http://127.0.0.1:{port}'
    profile = tempfile.mkdtemp(prefix='nearsplit-'); os.makedirs(a.out, exist_ok=True)
    proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
    try:
        res = await run(a, origin, ws_url)
        json.dump(res, open(os.path.join(a.out, 'new.json'), 'w'))
        report(res)
    finally:
        proc.kill(); proc.wait(); srv.shutdown(); shutil.rmtree(profile, ignore_errors=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--out')
    ap.add_argument('--size', default='1920x934')
    ap.add_argument('--settle', type=float, default=10)
    ap.add_argument('--poses', default='A,B,C,D,E')
    ap.add_argument('--variants', default='off,piece,bld')
    ap.add_argument('--k', type=int, default=6, help='tallAssemble.js NEAR_PIECES.k for the run (the cells cut k x k; 1: not cut)')
    ap.add_argument('--d', type=float, default=400, help='emulated variants: near cells within this many metres of the camera')
    ap.add_argument('--report')
    a = ap.parse_args()
    if a.report: report(json.load(open(os.path.join(a.report, 'new.json'))))
    else: asyncio.run(main(a))
