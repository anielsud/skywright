#!/usr/bin/env python3
"""The city's distance levels in New mode, the render core's (gfx/core/citylod.inl, realCity.js levelsCore) against the
JavaScript decision (realCity.js levels: what Classic runs), frame by frame (#642, draw-side CPU). One NYC flight in
New mode with the check on (CoreCity.check): on every page frame, after the core's answer is written into the records,
realCity.js runs levels() on the same camera with its own gate (lodCheck: Classic's code, its far sets counted, not
made), compares every field it writes (each group's, cell's, far cell's, far set's and roof furniture's visibility,
draw range and far level; the cells' far flags, the skyline's levels, the far city's classes, the gate itself) and puts
the core's back; and the buildings layer compares every live record's state as sent with what looking at it now would
send (buildings.js check: the changed-records-only update leaves nothing behind). Identical means no field differs on
any frame, in both.

Phases: held at the diagnostics' poses A and B (src/gfxDiag.js) and more route times; a climb from pose A by --climb m
and back down (through the cells' far distance and the roof furniture's levels, at --rate m/s); pose B with the --damage
strongest occluders' buildings damaged (their walls cut: the layer's outputs change), then the damage reset; the route
(src/gfxCompare.js makeRoute) after the city has loaded (gfxDiag.js cityLoaded).

  python3 tools/test/lod_parity.py [--out lod.json] [--secs 3] [--times 0.3,5,10,20,30] [--climb 1500] [--damage 12] [--quality low]
"""
import argparse, asyncio, json, os, shutil, sys, tempfile
import websockets
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import ROOT, free_port, launch_chrome, CDP  # noqa: E402
from goto import start_flight, S  # noqa: E402
from drawcost import serve  # noqa: E402
import parity  # noqa: E402

INSTALL = r"""(async () => {
  const S = __S, F = S.F, ac = F.ac, city = F.world.towns.city;
  const GC = await import(new URL('src/gfxCompare.js', location.href).href), DG = await import(new URL('src/gfxDiag.js', location.href).href);
  F.paused = false; ac.damage = () => {}; S.pacer && (S.pacer.mode = 'off');
  const route = GC.makeRoute(F.world), fly = (window.__lp = { mode: 'hold', holdT: DG.A_T, t0: 0, route, dy: 0, vy: 0 });
  const step0 = ac.step; ac.step = function (dt, env) { step0.call(this, dt, env); fly.dy += fly.vy * dt; GC.pose(ac, route, fly.mode === 'run' ? Math.min(route.T, F.t - fly.t0) : fly.holdT, fly.mode !== 'run'); ac.x.y += fly.dy; };
  if (!city.core) return { error: 'no core records: not New mode' };
  return { T: route.T, lod: !!city.core.lod };
})()"""

PHASE = r"""(async (name, mode, holdT, settle, secs, arg) => {
  const F = __S.F, W = F.world, city = W.towns.city, d = window.__lp, raf = () => new Promise((r) => requestAnimationFrame(r)), wait = async (ms) => { const t = performance.now(); while (performance.now() - t < ms) await raf(); };
  d.mode = 'hold'; d.holdT = holdT; d.dy = 0; d.vy = 0; city.core.check = null; await wait(settle * 1000);
  const info = {};
  if (mode === 'damage') { /* (the strongest occluders' buildings damaged, as a hit does: destruction.js get makes the building's state) */
    city.occlude(__S.rig.cam); const C = [...(city.occCand || [])].sort((a, b) => b.s - a.s), done = new Set();
    for (const o of C) { if (done.size >= arg) break; if (!o.dk || done.has(o.dk)) continue; const e = city.hit({ x: o.x, y: o.y, z: o.z }); if (e?.dk === o.dk) { W.destruct.get(e); done.add(o.dk); } }
    info.damaged = done.size;
  }
  if (mode === 'reset') { W.destruct.reset(); info.damaged = W.destruct.states.size; }
  const C = (city.core.check = { frames: 0, moved: 0, gate: 0, records: 0, shown: 0, diff: 0, ex: [], layerFrames: 0, layerRecords: 0, layerShown: 0, layerDiff: 0, layerEx: [] });
  city.visAt = null; /* (both decisions worked out on the phase's first frame: forced, as a far copy's arrival does) */
  if (mode === 'run') { d.t0 = F.t; d.mode = 'run'; }
  if (mode === 'climb') { d.vy = arg; await wait(secs * 500); d.vy = -arg; await wait(secs * 500); d.vy = 0; } else await wait(secs * 1000);
  city.core.check = null; d.mode = 'hold'; d.dy = 0; d.vy = 0;
  const S = city.core.stats; info.full = S.full; info.dirty = S.dirty;
  return { ...C, info };
})"""


async def main(a):
    port = free_port(); srv = serve(port, os.path.abspath(ROOT)); origin = f'http://127.0.0.1:{port}'
    profile = tempfile.mkdtemp(prefix='skylod-'); proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
    res = {}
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
            if info.get('error') or not info.get('lod'):
                raise RuntimeError(f'not checkable: {info}')
            await cdp.js(f"(async () => {{ const DG = await import(new URL('src/gfxDiag.js', location.href).href), t = performance.now(); while (performance.now() - t < {a.warm * 1000} && !DG.cityLoaded({S}.F).loaded) await new Promise((r) => setTimeout(r, 250)); return 1; }})()", timeout=a.warm + 30)
            loaded = await cdp.js(f"(async () => (await import(new URL('src/gfxDiag.js', location.href).href)).cityLoaded({S}.F))()")
            a_t = await cdp.js("(async () => (await import(new URL('src/gfxDiag.js', location.href).href)).A_T)()")
            phases = [(f't{t}', 'hold', float(t), 0) for t in a.times.split(',') if t]
            if a.climb: phases += [('climb', 'climb', a_t, a.climb / (a.secs_climb / 2))]
            if a.damage: phases += [('damage', 'damage', 0.3, a.damage), ('reset', 'reset', 0.3, 0)]
            phases += [('route', 'run', 0, 0)]
            for name, mode, t, arg in phases:
                secs = a.route_secs if mode == 'run' else a.secs_climb if mode == 'climb' else a.secs
                res[name] = await cdp.js(f"{PHASE.replace('__S', S)}({json.dumps(name)}, {json.dumps(mode)}, {t}, {a.settle}, {secs}, {arg})", timeout=(a.settle + secs) * 4 + 90)
            errs = await cdp.js(f'{S}.gfx.core.loop.gfx.errors?.length ?? null')
            errs_ex = await cdp.js(f'JSON.stringify(({S}.gfx.core.loop.gfx.errors || []).slice(0, 8))')  # (the first few, to read)
    finally:
        proc.kill(); srv.shutdown(); shutil.rmtree(profile, ignore_errors=True)
    out = {'phases': res, 'loaded': loaded, 'route_T': info.get('T'), 'quality': a.quality, 'renderer': got, 'core_errors': errs, 'core_errors_first': errs_ex}
    json.dump(out, open(a.out, 'w'), indent=1)
    bad = 0
    for ph, r in res.items():
        b = r['diff'] + r['gate'] + r['layerDiff']; bad += b
        if not r['moved'] and ph in ('climb', 'route'): bad += 1; print(f'{ph}: the levels were never worked out again (no move): not a test')
        print(f"{ph:7s} frames {r['frames']:4d}, worked out again on {r['moved']:4d} (gate disagreed {r['gate']}); records compared {r['records']} ({r['shown']} shown), differ {r['diff']}; "
              f"layer: {r['layerFrames']} frames, {r['layerRecords']} records ({r['layerShown']} drawables shown), differ {r['layerDiff']}; {r['info']}")
        for x in (r['ex'] + r['layerEx'])[:6]: print('   ', x)
    print('loaded', loaded, 'core errors', errs, '->', os.path.abspath(a.out))
    print('IDENTICAL' if not bad else f'DIFFERENCES: {bad}')
    return 1 if bad else 0


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', default='lod_parity.json'); ap.add_argument('--secs', type=float, default=3); ap.add_argument('--route-secs', type=float, default=40)
    ap.add_argument('--secs-climb', type=float, default=16); ap.add_argument('--climb', type=float, default=1500, help='m climbed from pose A and back down (0: none)')
    ap.add_argument('--settle', type=float, default=1.5); ap.add_argument('--warm', type=float, default=150)
    ap.add_argument('--times', default='0.3,5,10,20,30'); ap.add_argument('--size', default='1280x800')
    ap.add_argument('--damage', type=int, default=12, help='buildings of the strongest occluders damaged at pose B (0: none)')
    ap.add_argument('--quality', default='low', help='the quality tier (low, medium, high, ultra)')
    sys.exit(asyncio.run(main(ap.parse_args())))
