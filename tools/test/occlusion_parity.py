#!/usr/bin/env python3
"""The city's occlusion culling in New mode, the render core's (gfx/core/occlusion.inl) against the JavaScript path's
(src/realCity.js occlude, src/occlusion.js: what Classic runs), frame by frame (#642). One NYC Low flight in New mode;
after every drawn frame the JavaScript occlude() is run with the same camera on the same records (in New mode its
result, each record's `occ`, is drawn by nobody: it is only compared), and the core's last pass is read back
(gfx.occInfo). Compared per frame:
  - the switch (on below OCC.h m over the ground), candidates, occluders drawn, corner depths worked out and pixels
    written: the same numbers, exactly (the same arithmetic in the same precision);
  - each drawable the core tested (shown and inside the frustum): occluded in the core exactly when the JavaScript
    path hid its record.
Frames: held at the diagnostics' poses A and B (src/gfxDiag.js) and at more route times, then along the route
(src/gfxCompare.js makeRoute), after the city has loaded (gfxDiag.js cityLoaded).

  python3 tools/test/occlusion_parity.py [--out occ.json] [--secs 3] [--times 0.3,5,10,15,20,25,30]
"""
import argparse, asyncio, json, os, shutil, sys, tempfile
import websockets
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import ROOT, free_port, launch_chrome, CDP  # noqa: E402
from goto import start_flight, S  # noqa: E402
from drawcost import serve  # noqa: E402
import parity  # noqa: E402

INSTALL = r"""(async () => {
  const S = __S, F = S.F, ac = F.ac, loop = S.gfx.core.loop, g = loop.gfx, city = F.world.towns.city;
  const GC = await import(new URL('src/gfxCompare.js', location.href).href), DG = await import(new URL('src/gfxDiag.js', location.href).href);
  F.paused = false; ac.damage = () => {}; S.pacer && (S.pacer.mode = 'off');
  const route = GC.makeRoute(F.world), fly = (window.__oc = { mode: 'hold', holdT: DG.A_T, t0: 0, phase: null, route, res: {} });
  const step0 = ac.step; ac.step = function (dt, env) { step0.call(this, dt, env); GC.pose(ac, route, fly.mode === 'run' ? Math.min(route.T, F.t - fly.t0) : fly.holdT, fly.mode !== 'run'); };
  const cf = loop.frame;
  loop.frame = function (camera, ...x) {
    const out = cf.call(this, camera, ...x);
    if (!fly.phase || !g.stats().rendered) return out;
    const r = (fly.res[fly.phase] ||= { frames: 0, on: 0, statsSame: 0, statsDiff: [], tested: 0, hidden: 0, agree: 0, disagree: [], jsOnlyHidden: 0, ms: 0 });
    const I = g.occInfo(); const t0 = performance.now(); city.occlude(camera); r.ms += performance.now() - t0;
    const J = city.occStats; r.frames++; if (J.on) r.on++;
    const a = [J.on, J.cands, J.occluders, J.corners, J.pixels], b = [I.on, I.cands, I.occluders, I.corners, I.pixels];
    if (a.every((v, i) => (i === 0 ? !!v === !!b[i] : v === b[i]))) r.statsSame++; else if (r.statsDiff.length < 8) r.statsDiff.push({ js: a, core: b, t: F.t });
    const byId = new Map(); for (const d of city.core.draws) if (d.id) byId.set(d.id, d);
    const tested = new Set();
    I.ids.forEach((id, k) => { const d = byId.get(id); tested.add(id); r.tested++; if (I.hid[k]) r.hidden++;
      if (!!d?.occ === I.hid[k]) r.agree++; else if (r.disagree.length < 16) r.disagree.push({ id, kind: d?.kind, js: !!d?.occ, core: I.hid[k], t: F.t }); });
    for (const d of city.occHidden || []) if (!tested.has(d.id)) r.jsOnlyHidden++;
    return out;
  };
  return { T: route.T };
})()"""

PHASE = r"""(async (name, mode, holdT, settle, secs) => {
  const F = __S.F, d = window.__oc, raf = () => new Promise((r) => requestAnimationFrame(r)), wait = async (ms) => { const t = performance.now(); while (performance.now() - t < ms) await raf(); };
  d.phase = null; d.mode = 'hold'; d.holdT = holdT; await wait(settle * 1000);
  if (mode === 'run') { d.t0 = F.t; d.mode = 'run'; }
  d.phase = name; await wait(secs * 1000); d.phase = null; d.mode = 'hold'; return 1;
})"""


async def main(a):
    port = free_port(); srv = serve(port, os.path.abspath(ROOT)); origin = f'http://127.0.0.1:{port}'
    profile = tempfile.mkdtemp(prefix='skyocc-'); proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); await cdp.send('Runtime.enable')
            await parity.launch(cdp, origin, 'new', 'low')
            await start_flight(cdp, 'nyc', 'low', 12.0, 'clear', None, 'air')
            await cdp.wait_for(f'{S}.gfx.core.layers && Object.values({S}.gfx.core.layers.report()).every((r) => r.ready || r.failed)', 120, 'the layers made')
            info = await cdp.js(INSTALL.replace('__S', S), timeout=60)
            await cdp.js(f"(async () => {{ const DG = await import(new URL('src/gfxDiag.js', location.href).href), t = performance.now(); while (performance.now() - t < {a.warm * 1000} && !DG.cityLoaded({S}.F).loaded) await new Promise((r) => setTimeout(r, 250)); return 1; }})()", timeout=a.warm + 30)
            loaded = await cdp.js(f"(async () => (await import(new URL('src/gfxDiag.js', location.href).href)).cityLoaded({S}.F))()")
            phases = [(f't{t}', 'hold', float(t)) for t in a.times.split(',')] + [('route', 'run', 0)]
            for name, mode, t in phases:
                secs = a.route_secs if mode == 'run' else a.secs
                await cdp.js(f"{PHASE.replace('__S', S)}({json.dumps(name)}, {json.dumps(mode)}, {t}, {a.settle}, {secs})", timeout=(a.settle + secs) * 4 + 60)
            res = await cdp.js('window.__oc.res')
    finally:
        proc.kill(); srv.shutdown(); shutil.rmtree(profile, ignore_errors=True)
    out = {'phases': res, 'loaded': loaded, 'route_T': info.get('T')}
    json.dump(out, open(a.out, 'w'), indent=1)
    bad = 0
    for ph, r in res.items():
        dis = r['tested'] - r['agree']; sd = r['frames'] - r['statsSame']; bad += dis + sd
        print(f"{ph:7s} frames {r['frames']:4d} (occlusion on {r['on']:4d}): counts identical {r['statsSame']}/{r['frames']}; tested {r['tested']}, hidden {r['hidden']}, "
              f"agree {r['agree']}, disagree {dis}; JS-hidden not tested by the core (frustum-culled or not shown) {r['jsOnlyHidden']}")
        for x in r['statsDiff'][:3]: print('   counts differ', x)
        for x in r['disagree'][:5]: print('   disagree', x)
    print('loaded', loaded, '->', os.path.abspath(a.out))
    print('IDENTICAL' if not bad else f'DIFFERENCES: {bad}')
    return 1 if bad else 0


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', default='occlusion_parity.json'); ap.add_argument('--secs', type=float, default=3); ap.add_argument('--route-secs', type=float, default=40)
    ap.add_argument('--settle', type=float, default=1.5); ap.add_argument('--warm', type=float, default=150)
    ap.add_argument('--times', default='0.3,5,10,15,20,25,30'); ap.add_argument('--size', default='1280x800')
    sys.exit(asyncio.run(main(ap.parse_args())))
