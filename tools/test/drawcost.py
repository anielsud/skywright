#!/usr/bin/env python3
"""New mode's draw-side CPU per drawn frame (#642): each layer's update and stream hook, the packet bytes each writes,
the rest of coreLoop's frame, gfx.js's send, and the core's frame call (sg_frame: apply / render / execute / stats), at
the renderer diagnostics' poses A and B (src/gfxDiag.js) and along its route (src/gfxCompare.js makeRoute), NYC Low.
One game, kept warm: the city loaded first (gfxDiag.js cityLoaded), then the phases measured in turn, --reps times.

  python3 tools/test/drawcost.py [--out cost.json] [--throttle 4] [--secs 6] [--reps 2] [--root DIR] [--port 9230]

--throttle: Chrome's CPU throttle while measuring (4 = a rough stand-in for the tablet's CPU: compare ratios, not ms).
--root: serve another copy of the game (say a worktree of main) to compare before and after under the same load; run
the two interleaved. Check the machine's load first (uptime): the result records it.
"""
import argparse, asyncio, functools, http.server, json, os, shutil, sys, tempfile, threading
import websockets
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import ROOT, QuietHandler, free_port, launch_chrome, CDP  # noqa: E402
from goto import start_flight, S  # noqa: E402
import parity  # noqa: E402

INSTALL = r"""(async () => {
  const S = __S, F = S.F, ac = F.ac, C = S.gfx.core, L = C.layers, loop = C.loop, g = loop.gfx, P = g.packet;
  const GC = await import(new URL('src/gfxCompare.js', location.href).href), DG = await import(new URL('src/gfxDiag.js', location.href).href);
  F.paused = false; ac.damage = () => {}; S.pacer && (S.pacer.mode = 'off');
  const route = GC.makeRoute(F.world), fly = (window.__dc = { mode: 'hold', holdT: DG.A_T, t0: 0, phase: null, route });
  const step0 = ac.step; ac.step = function (dt, env) { step0.call(this, dt, env); GC.pose(ac, route, fly.mode === 'run' ? Math.min(route.T, F.t - fly.t0) : fly.holdT, fly.mode !== 'run'); };
  const acc = (fly.acc = {});
  const rec = (k) => (acc[fly.phase] ||= { layers: {}, frames: [] }, acc[fly.phase]);
  for (const [id, Lv] of L.live) { const d = Lv.def;
    const w = Object.create(d);
    if (d.update) w.update = function (ctx, fr) { const t = performance.now(), a = P.at; try { return d.update.call(this, ctx, fr); } finally { if (fly.phase) { const r = (rec().layers[id] ||= { up: [], st: [], bytes: 0 }); r.up.push(performance.now() - t); const b = P.at - a; r.bytes += b > 0 ? b : 0; } } };
    if (d.stream) w.stream = function (ctx, fr) { const t = performance.now(); try { return d.stream.call(this, ctx, fr); } finally { if (fly.phase) { const r = (rec().layers[id] ||= { up: [], st: [], bytes: 0 }); r.st.push(performance.now() - t); } } };
    Lv.def = w; }
  let lay = 0, send = 0, total = 0, bytes = 0;
  /* the page's whole JS per animation frame (every rAF callback: the game's frame, main.js occlude included) and the
     buildings' JS occlusion (realCity.js occlude: Classic's path, and New's before #642 moved it into the core) */
  const raf0 = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf0((ts) => { const t = performance.now(); try { cb(ts); } finally { if (fly.phase) { const r = rec(); r.page = (r.page || 0) + performance.now() - t; r.pageN = (r.pageN || 0) + 1; } } });
  const city = F.world.towns?.city;
  if (city?.occlude) { const oc = city.occlude; city.occlude = function (...x) { const t = performance.now(); try { return oc.apply(this, x); } finally { if (fly.phase) { const r = rec(); r.occ = (r.occ || 0) + performance.now() - t; r.occN = (r.occN || 0) + 1; } } }; }
  /* the city's build side per page frame (realCity.js update: its streaming and its levels by distance) and the levels
     alone (levels: Classic's JS; levelsCore: New's, the core's decision and its answer written into the records) */
  if (city?.update) { const up = city.update; city.update = function (...x) { const t = performance.now(); try { return up.apply(this, x); } finally { if (fly.phase) { const r = rec(); r.cu = (r.cu || 0) + performance.now() - t; } } }; }
  for (const k of ['levels', 'levelsCore']) if (city?.[k]) { const f = city[k]; city[k] = function (...x) { const t = performance.now(); try { return f.apply(this, x); } finally { if (fly.phase) { const r = rec(); r.lv = (r.lv || 0) + performance.now() - t; } } }; }
  const lf = L.frame; L.frame = function (...x) { const t = performance.now(); try { return lf.apply(this, x); } finally { lay = performance.now() - t; } };
  const gf = g.frame; g.frame = function (...x) { bytes = P.at; const t = performance.now(); try { return gf.apply(this, x); } finally { send = performance.now() - t; } };
  const cf = loop.frame; loop.frame = function (...x) { const t = performance.now(); try { return cf.apply(this, x); } finally { total = performance.now() - t;
    if (fly.phase) { const s = g.stats(); if (s.rendered) rec().frames.push([total, lay, send, s.cpuMs, s.applyMs, s.renderMs, s.executeMs, s.statsMs, bytes, s.draws]); else (rec().undrawn = (rec().undrawn || 0) + 1); } } };
  return { T: route.T };
})()"""

PHASE = r"""(async (name, mode, holdT, settle, secs) => {
  const F = __S.F, d = window.__dc, raf = () => new Promise((r) => requestAnimationFrame(r)), wait = async (ms) => { const t = performance.now(); while (performance.now() - t < ms) await raf(); };
  d.phase = null; d.mode = 'hold'; d.holdT = holdT; await wait(settle * 1000);
  if (mode === 'run') { d.t0 = F.t; d.mode = 'run'; }
  d.phase = name; await wait(secs * 1000); d.phase = null; d.mode = 'hold'; return 1;
})"""

REPORT = r"""(() => {
  const d = window.__dc, q = (a, p) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0), r3 = (x) => (x == null ? null : Math.round(x * 1000) / 1000), out = {};
  for (const [ph, A] of Object.entries(d.acc)) {
    const fr = A.frames, col = (i) => fr.map((f) => f[i]), n = fr.length || 1, layers = {};
    for (const [id, r] of Object.entries(A.layers)) layers[id] = { up_mean: r3(mean(r.up)), up_p50: r3(q(r.up, 0.5)), st_mean: r3(mean(r.st)), bytes: Math.round(r.bytes / Math.max(1, r.up.length)), n: r.up.length };
    const k = ['total', 'layers', 'send', 'core', 'apply', 'render', 'execute', 'stats'], o = { drawn: fr.length, undrawn: A.undrawn || 0, layers };
    k.forEach((name, i) => { o[name + '_p50'] = r3(q(col(i), 0.5)); o[name + '_mean'] = r3(mean(col(i))); });
    o.bytes_mean = Math.round(mean(col(8))); o.draws_p50 = q(col(9), 0.5);
    o.page_per_raf = r3((A.page || 0) / Math.max(1, A.pageN || 0)); o.page_per_drawn = r3((A.page || 0) / n); o.raf = A.pageN || 0; o.occlude_per_raf = r3((A.occ || 0) / Math.max(1, A.pageN || 0)); o.occlude_calls = A.occN || 0; o.city_update_per_raf = r3((A.cu || 0) / Math.max(1, A.pageN || 0)); o.levels_per_raf = A.lv == null ? null : r3(A.lv / Math.max(1, A.pageN || 0));
    out[ph] = o;
  }
  return out; })()"""


def serve(port, root):
    handler = functools.partial(QuietHandler, directory=root)
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


async def main(a):
    port = a.port or free_port(); srv = serve(port, os.path.abspath(a.root or ROOT)); origin = f'http://127.0.0.1:{port}'
    profile = tempfile.mkdtemp(prefix='skydraw-'); proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
    load = [os.getloadavg()]
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); await cdp.send('Runtime.enable')
            await parity.launch(cdp, origin, 'new', 'low')
            await start_flight(cdp, 'nyc', 'low', 12.0, 'clear', None, 'air')
            await cdp.wait_for(f'{S}.gfx.core.layers && Object.values({S}.gfx.core.layers.report()).every((r) => r.ready || r.failed)', 120, 'the layers made')
            info = await cdp.js(INSTALL.replace('__S', S), timeout=60)
            # the city loaded at pose A (unthrottled), as the diagnostics' warm-up
            await cdp.js(f"(async () => {{ const DG = await import(new URL('src/gfxDiag.js', location.href).href), t = performance.now(); while (performance.now() - t < {a.warm * 1000} && !DG.cityLoaded({S}.F).loaded) await new Promise((r) => setTimeout(r, 250)); return DG.cityLoaded({S}.F); }})()", timeout=a.warm + 30)
            loaded = await cdp.js(f"(async () => (await import(new URL('src/gfxDiag.js', location.href).href)).cityLoaded({S}.F))()")
            logs = {}  # (console lines while measuring, by their first 120 characters: a warning printed every frame costs)
            cdp.handlers.append(lambda m, p: m == 'Runtime.consoleAPICalled' and logs.__setitem__(k := (p.get('type', '') + ': ' + ' '.join(str(x.get('value', x.get('description', ''))) for x in p.get('args', [])))[:120], logs.get(k, 0) + 1))
            if a.throttle > 1: await cdp.send('Emulation.setCPUThrottlingRate', rate=a.throttle)
            load.append(os.getloadavg())
            prof = None
            for r in range(a.reps):
                for name, mode, t in (('A', 'hold', 20), ('B', 'hold', 0.3), ('route', 'run', 0)):
                    on = a.profile and r == 0 and name == a.profile
                    if on:
                        await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', interval=200); await cdp.send('Profiler.start')
                    await cdp.js(f"{PHASE.replace('__S', S)}({json.dumps(name)}, {json.dumps(mode)}, {t}, {a.settle}, {a.secs})", timeout=(a.settle + a.secs) * 4 + 60)
                    if on:
                        prof = (await cdp.send('Profiler.stop', _timeout=120))['profile']
            out_n = await cdp.js(f'{S}.gfx.core.loop.gfx.stats().drawables')
            if a.eval: print('eval:', json.dumps(await cdp.js(a.eval.replace('__S', S), timeout=60)))
            load.append(os.getloadavg())
            out = await cdp.js(REPORT, timeout=60)
            await cdp.send('Emulation.setCPUThrottlingRate', rate=1)
    finally:
        proc.kill(); srv.shutdown(); shutil.rmtree(profile, ignore_errors=True)
    out = {'phases': out, 'load': load, 'loaded': loaded, 'throttle': a.throttle, 'root': a.root or ROOT, 'route_T': info.get('T')}
    out['live_drawables'] = out_n; out['console'] = dict(sorted(logs.items(), key=lambda kv: -kv[1])[:20])
    for k, v in list(out['console'].items())[:8]: print(f'console x{v}: {k}')
    json.dump(out, open(a.out, 'w'), indent=1)
    if prof:  # (self time by function: what the frame's time goes to, JS and the core's wasm alike)
        nodes = {n['id']: n for n in prof['nodes']}; own = {}; tot = sum(prof['timeDeltas']) or 1
        for sid, d in zip(prof['samples'], prof['timeDeltas']):
            c = nodes[sid]['callFrame']; k = f"{c['functionName'] or '(anon)'} {c['url'].rsplit('/', 1)[-1]}:{c['lineNumber'] + 1}"; own[k] = own.get(k, 0) + d
        json.dump(prof, open(a.out + '.cpuprofile', 'w'))
        print(f'profile of {a.profile}: self time, share of all samples')
        for k, v in sorted(own.items(), key=lambda kv: -kv[1])[:a.top]:
            print(f'   {100 * v / tot:5.1f}%  {k}')
    print('live drawables', out_n)
    for ph, o in out['phases'].items():
        print(f"{ph}: page JS {o['page_per_raf']} ms a page frame ({o['raf']}), {o['page_per_drawn']} a drawn frame; JS occlude {o['occlude_per_raf']} ms a page frame ({o['occlude_calls']} calls)")
        print(f"{ph}: realCity update {o['city_update_per_raf']} ms a page frame, of which its levels {o['levels_per_raf']}")
        print(f"{ph}: drawn {o['drawn']} (undrawn {o['undrawn']}), coreLoop.frame p50 {o['total_p50']} ms: layers {o['layers_p50']}, send {o['send_p50']} (core {o['core_p50']}: apply {o['apply_p50']}, render {o['render_p50']}, stats {o['stats_p50']}); {o['bytes_mean']} B, {o['draws_p50']} draws")
        for id, l in sorted(o['layers'].items(), key=lambda kv: -((kv[1]['up_mean'] or 0) + (kv[1]['st_mean'] or 0))):
            if (l['up_mean'] or 0) + (l['st_mean'] or 0) >= 0.005:
                print(f"   {id:26s} update {l['up_mean']:.3f} (p50 {l['up_p50']:.3f})  stream {l['st_mean']:.3f}  {l['bytes']:7d} B")
    print('loaded', loaded, 'load (1, 5, 15 min):', [tuple(round(x, 1) for x in l) for l in load], '->', os.path.abspath(a.out))


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', default='drawcost.json'); ap.add_argument('--throttle', type=float, default=4)
    ap.add_argument('--secs', type=float, default=6); ap.add_argument('--settle', type=float, default=2); ap.add_argument('--reps', type=int, default=2)
    ap.add_argument('--warm', type=float, default=150); ap.add_argument('--root', default='')
    ap.add_argument('--profile', default='', help='a phase (A, B, route): a CPU profile of it, first rep'); ap.add_argument('--top', type=int, default=60)
    ap.add_argument('--eval', default='', help='page JS to print at the end (__S: window.__sky)')
    ap.add_argument('--size', default='1280x800'); ap.add_argument('--port', type=int, default=0)
    sys.exit(asyncio.run(main(ap.parse_args())))
