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
Frames: held at the diagnostics' poses A and B (src/gfxDiag.js) and at more route times; held at pose A lifted or
lowered so the camera is --heights m over the ground (either side of OCC.h, the switch); held at pose B with the
--damage strongest occluders' buildings damaged (destruction.js get: their state made, as a hit makes it), then with
the damage reset (World.destruct.reset); then along the route (src/gfxCompare.js makeRoute), after the city has loaded
(gfxDiag.js cityLoaded).

  python3 tools/test/occlusion_parity.py [--out occ.json] [--secs 3] [--times 0.3,5,10,15,20,25,30] [--heights 149,151] [--damage 12]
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
  const route = GC.makeRoute(F.world), fly = (window.__oc = { mode: 'hold', holdT: DG.A_T, t0: 0, phase: null, route, res: {}, dy: 0 });
  const step0 = ac.step; ac.step = function (dt, env) { step0.call(this, dt, env); GC.pose(ac, route, fly.mode === 'run' ? Math.min(route.T, F.t - fly.t0) : fly.holdT, fly.mode !== 'run'); ac.x.y += fly.dy; };
  const cf = loop.frame;
  loop.frame = function (camera, ...x) {
    const out = cf.call(this, camera, ...x);
    if (!fly.phase || !g.stats().rendered) return out;
    const r = (fly.res[fly.phase] ||= { frames: 0, on: 0, statsSame: 0, statsDiff: [], tested: 0, hidden: 0, agree: 0, disagree: [], jsOnlyHidden: 0, ms: 0, hMin: 1e9, hMax: -1e9, damaged: F.world.destruct?.states?.size ?? 0 });
    { const e = camera.matrixWorld.elements, h = e[13] - F.world.heightAt(e[12], e[14]); r.hMin = Math.min(r.hMin, h); r.hMax = Math.max(r.hMax, h); } /* (the camera's height over the ground: the switch's input) */
    const I = g.occInfo(); const t0 = performance.now(); city.occlude(camera); r.ms += performance.now() - t0;
    const J = city.occStats; r.frames++; if (J.on) r.on++;
    const a = [J.on, J.cands, J.occluders, J.corners, J.pixels], b = [I.on, I.cands, I.occluders, I.corners, I.pixels];
    if (a.every((v, i) => (i === 0 ? !!v === !!b[i] : v === b[i]))) r.statsSame++; else if (r.statsDiff.length < 8) r.statsDiff.push({ js: a, core: b, t: F.t });
    const byId = new Map(); for (const d of city.core.draws) if (d.id) { byId.set(d.id, d); if (d.tw) byId.set(d.tw.id, d); } /* (a record's plain half, src/gfx/layers/buildings.js FACADE: tested by the record's bounds) */
    const tested = new Set();
    I.ids.forEach((id, k) => { const d = byId.get(id); tested.add(id); r.tested++; if (I.hid[k]) r.hidden++;
      if (!!d?.occ === I.hid[k]) r.agree++; else if (r.disagree.length < 16) r.disagree.push({ id, kind: d?.kind, js: !!d?.occ, core: I.hid[k], t: F.t }); });
    for (const d of city.occHidden || []) if (!tested.has(d.id)) r.jsOnlyHidden++;
    return out;
  };
  return { T: route.T };
})()"""

PHASE = r"""(async (name, mode, holdT, settle, secs, arg) => {
  const F = __S.F, W = F.world, city = W.towns.city, d = window.__oc, raf = () => new Promise((r) => requestAnimationFrame(r)), wait = async (ms) => { const t = performance.now(); while (performance.now() - t < ms) await raf(); };
  const camH = () => { const c = __S.rig.cam; c.updateMatrixWorld(); const e = c.matrixWorld.elements; return e[13] - W.heightAt(e[12], e[14]); };
  d.phase = null; d.mode = 'hold'; d.holdT = holdT; d.dy = 0; await wait(settle * 1000);
  const info = {};
  if (mode === 'height') { for (let k = 0; k < 4; k++) { d.dy += arg - camH(); await wait(500); } info.h = camH(); } /* (the vehicle moved up or down till the camera is arg m over the ground) */
  if (mode === 'damage') { /* (the strongest occluders' buildings damaged, as a hit does: destruction.js get makes the building's state) */
    city.occlude(__S.rig.cam); const C = [...(city.occCand || [])].sort((a, b) => b.s - a.s), done = new Set();
    for (const o of C) { if (done.size >= arg) break; if (!o.dk || done.has(o.dk)) continue; const e = city.hit({ x: o.x, y: o.y, z: o.z }); if (e?.dk === o.dk) { W.destruct.get(e); done.add(o.dk); } }
    info.damaged = done.size; await wait(500);
  }
  if (mode === 'reset') { W.destruct.reset(); await wait(500); info.damaged = W.destruct.states.size; }
  if (mode === 'run') { d.t0 = F.t; d.mode = 'run'; }
  d.phase = name; await wait(secs * 1000); d.phase = null; d.mode = 'hold'; d.dy = 0; return info;
})"""


async def main(a):
    port = free_port(); srv = serve(port, os.path.abspath(ROOT)); origin = f'http://127.0.0.1:{port}'
    profile = tempfile.mkdtemp(prefix='skyocc-'); proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); await cdp.send('Runtime.enable')
            await parity.launch(cdp, origin, 'new', a.quality)
            await start_flight(cdp, 'nyc', a.quality, 12.0, 'clear', None, 'air')
            got = await cdp.js(f'{S}.gfx.renderer')
            if got != 'new':
                raise RuntimeError(f'asked for New at {a.quality}, the game runs {got}')
            await cdp.wait_for(f'{S}.gfx.core.layers && Object.values({S}.gfx.core.layers.report()).every((r) => r.ready || r.failed)', 120, 'the layers made')
            info = await cdp.js(INSTALL.replace('__S', S), timeout=60)
            await cdp.js(f"(async () => {{ const DG = await import(new URL('src/gfxDiag.js', location.href).href), t = performance.now(); while (performance.now() - t < {a.warm * 1000} && !DG.cityLoaded({S}.F).loaded) await new Promise((r) => setTimeout(r, 250)); return 1; }})()", timeout=a.warm + 30)
            loaded = await cdp.js(f"(async () => (await import(new URL('src/gfxDiag.js', location.href).href)).cityLoaded({S}.F))()")
            a_t = await cdp.js("(async () => (await import(new URL('src/gfxDiag.js', location.href).href)).A_T)()")
            phases = [(f't{t}', 'hold', float(t), 0) for t in a.times.split(',') if t]
            phases += [(f'h{h}', 'height', a_t, float(h)) for h in a.heights.split(',') if h]  # (pose A, the camera either side of OCC.h)
            if a.damage: phases += [('damage', 'damage', 0.3, a.damage), ('reset', 'reset', 0.3, 0)]  # (pose B, buildings damaged, then the damage reset)
            phases += [('route', 'run', 0, 0)]
            infos = {}
            for name, mode, t, arg in phases:
                secs = a.route_secs if mode == 'run' else a.secs
                infos[name] = await cdp.js(f"{PHASE.replace('__S', S)}({json.dumps(name)}, {json.dumps(mode)}, {t}, {a.settle}, {secs}, {arg})", timeout=(a.settle + secs) * 4 + 90)
            res = await cdp.js('window.__oc.res')
    finally:
        proc.kill(); srv.shutdown(); shutil.rmtree(profile, ignore_errors=True)
    out = {'phases': res, 'loaded': loaded, 'route_T': info.get('T'), 'quality': a.quality, 'renderer': got, 'set_up': infos}
    json.dump(out, open(a.out, 'w'), indent=1)
    bad = 0
    for ph, r in res.items():
        dis = r['tested'] - r['agree']; sd = r['frames'] - r['statsSame']; bad += dis + sd
        print(f"{ph:7s} frames {r['frames']:4d} (occlusion on {r['on']:4d}): counts identical {r['statsSame']}/{r['frames']}; tested {r['tested']}, hidden {r['hidden']}, "
              f"agree {r['agree']}, disagree {dis}; JS-hidden not tested by the core (frustum-culled or not shown) {r['jsOnlyHidden']}; "
              f"camera {r['hMin']:.1f}-{r['hMax']:.1f} m over the ground, {r['damaged']} buildings damaged")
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
    ap.add_argument('--heights', default='149,151', help='m over the ground the camera is held at, at pose A (OCC.h is 150)')
    ap.add_argument('--damage', type=int, default=12, help='buildings of the strongest occluders damaged at pose B (0: none)')
    ap.add_argument('--quality', default='low', help='the quality tier (low, medium, high, ultra)')
    sys.exit(asyncio.run(main(ap.parse_args())))
