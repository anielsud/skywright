#!/usr/bin/env python3
"""What the JavaScript round the render core costs per frame, per layer (#642): each New-mode layer's update time and
the packet bytes it writes, in a NYC Low flight up an avenue at 150 m above the street with every layer on, while the
camera moves (55 m/s) and while it is still (the vehicle held at the end of the run). Also the core's own frame
(sg_frame CPU), draws submitted and after culling, and the frames the core skipped.

  python3 tools/test/layercost.py [--out cost.json] [--move 20] [--still 10] [--port 9200] [--profile DIR]

Check the machine's load first (uptime): timings under a 1-minute load over about 20 are not usable. The flight is
the game's own (unpaused): the vehicle's physics step runs, then the pose along the route is written over it, as
src/gfxCompare.js does. Each live layer's update is wrapped (Layers.live: def replaced by one whose update is timed;
bytes = the packet's write position after minus before, a flush inside an update counted as 0).
"""
import argparse, asyncio, json, os, shutil, sys, tempfile, time
import websockets
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import free_port, start_server, launch_chrome, CDP  # noqa: E402
from goto import start_flight, S  # noqa: E402
import parity  # noqa: E402

# the route: from the buildings port's 'cruise' pose (33rd St, the avenue north), 150 m over the street
ROUTE = {'x': -5899.9, 'z': 8052.9, 'dx': -0.0748, 'dz': -0.9972, 'h': 150, 'v': 55}
INSTALL = """(async (R, moveS, stillS) => {
  const F = __S.F, ac = F.ac, C = __S.gfx.core, L = C.layers, g = C.loop.gfx, P = g.packet, W = F.world, raf = () => new Promise((r) => requestAnimationFrame(r));
  F.paused = false; ac.damage = () => {};
  const n = Math.hypot(R.dx, R.dz), dx = R.dx / n, dz = R.dz / n, yaw = Math.atan2(-dx, -dz), E = new __S.THREE.Euler();
  const st = { t0: null, still: false, at: 0 };
  const pose = () => { const t = st.t0 == null ? 0 : Math.min(moveS, F.t - st.t0), x = R.x + dx * R.v * t, z = R.z + dz * R.v * t, y = (W.heightAt?.(x, z) ?? 12) + R.h;
    E.set(0, yaw, 0, 'YXZ'); ac.x.set(x, y, z); ac.q.setFromEuler(E); if (st.still || st.t0 == null) ac.v.set(0, 0, 0); else ac.v.set(dx * R.v, 0, dz * R.v); ac.w?.set?.(0, 0, 0); ac.onGround = false; ac.syncVisual?.(); };
  const step0 = ac.step; ac.step = function (dt, env) { step0.call(this, dt, env); pose(); }; pose();
  // per layer: update ms and bytes, per phase
  const acc = { move: {}, still: {} }, frames = { move: [], still: [] };
  let phase = null;
  for (const [id, Lv] of L.live) { const d = Lv.def; if (!d.update) continue; const u = d.update;
    Lv.def = Object.assign(Object.create(d), { update(ctx, fr) { const t = performance.now(), a = P.at; try { return u.call(this, ctx, fr); } finally { if (phase) { const r = (acc[phase][id] ||= { ms: [], bytes: 0, n: 0 }); r.ms.push(performance.now() - t); const b = P.at - a; r.bytes += b > 0 ? b : 0; r.n++; } } } }); }
  const lf = L.frame; let layMs = 0; L.frame = function (...x) { const t = performance.now(); try { return lf.apply(this, x); } finally { layMs = performance.now() - t; } };
  for (let i = 0; i < 300; i++) await raf(); /* (settle at the start: Midtown streamed in round it) */
  const run = async (ph, secs) => { phase = ph; const tEnd = performance.now() + secs * 1000, s0 = C.stats?.skipped ?? 0;
    while (performance.now() < tEnd) { await raf(); const s = C.stats || {}; frames[ph].push({ lay: layMs, core: s.cpuMs, draws: s.draws, visible: s.visible, tris: s.triangles, vtris: s.visibleTriangles, rendered: s.rendered }); }
    phase = null; return (C.stats?.skipped ?? 0) - s0; };
  st.t0 = F.t; const skMove = await run('move', moveS);
  st.still = true; st.t0 = F.t - moveS; const skStill = await run('still', stillS);
  L.frame = lf; ac.step = step0;
  const q = (a, p) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null), r3 = (x) => (x == null ? null : Math.round(x * 1000) / 1000);
  const out = {};
  for (const ph of ['move', 'still']) {
    const fr = frames[ph], layers = {};
    for (const [id, r] of Object.entries(acc[ph])) layers[id] = { ms_mean: r3(mean(r.ms)), ms_p90: r3(q(r.ms, 0.9)), bytes_per_frame: Math.round(r.bytes / Math.max(1, r.n)), frames: r.n };
    out[ph] = { frames: fr.length, skipped: ph === 'move' ? skMove : skStill, layers_ms_mean: r3(mean(fr.map((f) => f.lay))), layers_ms_p50: r3(q(fr.map((f) => f.lay), 0.5)), layers_ms_p90: r3(q(fr.map((f) => f.lay), 0.9)),
      core_ms_p50: r3(q(fr.map((f) => f.core), 0.5)), core_ms_p90: r3(q(fr.map((f) => f.core), 0.9)), draws_p50: q(fr.map((f) => f.draws), 0.5), visible_p50: q(fr.map((f) => f.visible), 0.5),
      tris_k_p50: Math.round((q(fr.map((f) => f.tris), 0.5) || 0) / 1000), vtris_k_p50: Math.round((q(fr.map((f) => f.vtris), 0.5) || 0) / 1000),
      bytes_per_frame: Object.values(layers).reduce((s, l) => s + l.bytes_per_frame, 0), layers };
  }
  return out; })"""


async def main(a):
    port = a.port or free_port(); srv = start_server(port); origin = f'http://127.0.0.1:{port}'
    profile = a.profile or tempfile.mkdtemp(prefix='skycost-'); proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
    load = [os.getloadavg()]
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); await cdp.send('Runtime.enable')
            await parity.launch(cdp, origin, 'new', 'low')
            await start_flight(cdp, 'nyc', 'low', 12.0, 'clear', None, None)
            await cdp.wait_for(f'{S}.gfx.core.layers && Object.values({S}.gfx.core.layers.report()).every((r) => r.ready || r.failed)', 120, 'the layers made')
            await cdp.js(f'{S}.gfx.core.loop.gfx.statsConfig({{ culled: true }})')
            await cdp.js(f"{S}.gfx.core.layers.only(Object.keys({S}.gfx.core.layers.report()).filter((k) => k !== 'dev.grid'))")
            load.append(os.getloadavg())
            out = await cdp.js(f"{INSTALL.replace('__S', S)}({json.dumps(ROUTE)}, {a.move}, {a.still})", timeout=a.move + a.still + 120)
            load.append(os.getloadavg())
            out['report'] = await cdp.js(f'{S}.gfx.core.layers.report()')
    finally:
        proc.kill(); srv.shutdown()
        if not a.profile: shutil.rmtree(profile, ignore_errors=True)
    out['load'] = load; out['route'] = ROUTE
    json.dump(out, open(a.out, 'w'), indent=1)
    for ph in ('move', 'still'):
        o = out[ph]
        print(f"{ph}: {o['frames']} frames, skipped {o['skipped']}; layers JS p50 {o['layers_ms_p50']} / p90 {o['layers_ms_p90']} ms (mean {o['layers_ms_mean']}); core p50 {o['core_ms_p50']} ms; draws {o['draws_p50']} submitted / {o['visible_p50']} visible; {o['bytes_per_frame']} B a frame")
        for id, l in sorted(o['layers'].items(), key=lambda kv: -(kv[1]['ms_mean'] or 0)):
            print(f"   {id:26s} {l['ms_mean']:.3f} ms mean, p90 {l['ms_p90']:.3f}, {l['bytes_per_frame']:7d} B/frame")
    print('load (1, 5, 15 min):', [tuple(round(x, 1) for x in l) for l in load], '->', os.path.abspath(a.out))


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', default='layercost.json'); ap.add_argument('--move', type=float, default=20); ap.add_argument('--still', type=float, default=10)
    ap.add_argument('--size', default='1280x720'); ap.add_argument('--port', type=int, default=0); ap.add_argument('--profile', default='')
    sys.exit(asyncio.run(main(ap.parse_args())))
