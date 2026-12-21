#!/usr/bin/env python3
"""The city's build queue after the flight starts (realCity.js tallLater / tallStep: the tall groups beyond TALL_NOW of the
start are built after the start, on the stream pool's worker): a timeline of what runs when, in one real flight at New
York, Low, as the tablet's (touch, one background thread, the page's CPU throttled --throttle x).

  python3 tools/test/cityqueue.py --renderer new|classic [--throttle 4] [--seconds 70] [--shots 5,10,20 --out DIR] [--json f]

Measured from the flight start (the loading screen lifting): every job the stream pool's worker ran (kind, posted, started,
done: the pool stamps them, pool.js JOBS), every World.later job on the main thread (ms), the groups queued over time
(gfxDiag.js cityLoaded's tall_q), when each tall group arrived, the longest frames, and "boxes in view": the tall groups
not built yet inside the start view (within --view-km of the camera and --cone degrees of where it looks).
Nothing is sent to analytics (a local page). Same requirements as smoke.py. Chrome's profile is deleted at the end.
"""
import argparse, asyncio, base64, json, os, shutil, sys, tempfile, time
import websockets

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import free_port, start_server, launch_chrome, CDP  # noqa: E402

HOOK = """(() => {
  const Q = window.__cq = { jobs: [], frames: [], samples: [], later: [], arr: [], sent: [], t0: null, view: %s, on: false };
  const W0 = window.Worker, T0 = performance.timeOrigin;
  window.Worker = function (...a) { const w = new W0(...a); w.addEventListener('message', (e) => { const d = e.data; if (d && d.tq != null && d.kd) Q.jobs.push([d.kd, d.tq, d.ts - T0, d.te - T0, performance.now(), d.id, d.tall ? (d.ask ? 'ask' : 'tall') : '']); }); return w; };
  window.Worker.prototype = W0.prototype;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { const s = performance.now(); try { cb(t); } finally { const e = performance.now(); if (Q.on) { Q.frames.push([s, e - s]); Q.tick && Q.tick(e); } } });
})();"""

# once the flight exists: wrap what is to be timed (from outside: no code in the game)
SETUP = r"""(() => { const S = window.__sky, F = S.F, Q = window.__cq, W = F.world, C = W.towns.city, now = () => performance.now();
  const todo = (C.tallTodo || []).map(([k, recs]) => { let x = 0, z = 0; for (const r of recs) { x += r.cx; z += r.cz; } return { k, x: x / recs.length, z: z / recs.length, n: recs.length }; });
  Q.todo = todo;
  const wrap = (o, k, f) => { const g = o[k]; o[k] = function (...a) { return f.call(this, g, a); }; };
  wrap(C, 'tallSend', function (g, a) { Q.sent.push([now(), a[0][0], a[0][1].length]); return g.apply(this, a); });
  wrap(C, 'tallArrived', function (g, a) { const n0 = C.tallGroups.length, t = now(); try { return g.apply(this, a); } finally { const d = now() - t; if (d > 0.2 || C.tallGroups.length !== n0) Q.arr.push([t, d, C.tallGroups.length - n0, C.tallGroups.length]); } });
  wrap(C, 'tallBuilt', function (g, a) { Q.arr.push([now(), 0, 1, -1, 'page', a[0][0]]); return g.apply(this, a); });
  wrap(C, 'update', function (g, a) { Q.cam = a[1]; return g.apply(this, a); });
  const L = W.later; if (L && !L.__cq) { const shift = L.shift.bind(L); L.shift = () => { const f = shift(); if (typeof f !== 'function') return f; return () => { const t = now(); try { return f(); } finally { Q.later.push([t, now() - t, String(f).replace(/\s+/g, ' ').slice(0, 60), L.length]); } }; }; L.__cq = true; }
  let last = 0;
  Q.tick = (e) => { if (e - last < 250) return; last = e;
    if (Q.t0 == null) { if (F.warm) return; Q.t0 = e; }
    const c = C, q = (c.tallQ?.length || 0) + (c.tallJob ? 1 : 0) + (c.tallArr?.length || 0), sk = c.skyInfo?.() || {};
    const built = new Set(c.tallGroups.map((g) => g.k)), cam = Q.cam, ac = F.ac.x; let fx = ac.x - cam.x, fz = ac.z - cam.z; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    let nv = 0, nb = 0; for (const t of todo) { if (built.has(t.k)) continue; nb++; const dx = t.x - cam.x, dz = t.z - cam.z, d = Math.hypot(dx, dz); if (d < Q.view[0] && (dx * fx + dz * fz) / (d || 1) > Math.cos(Q.view[1] * Math.PI / 180)) nv++; }
    Q.samples.push({ t: +((e - Q.t0) / 1000).toFixed(2), q, later: W.later?.length || 0, sky: sk.pend || 0, farQ: c.farQ?.length ?? null, low: (c.queue?.length || 0) + (c.lowArr?.length || 0), lowJobs: c.cwTiles?.size || 0, boxes: nb, view: nv, built: built.size, ft: +F.t.toFixed(1) });
  };
  Q.on = true;
  return todo.length; })()"""

DUMP = """(() => { const Q = window.__cq, t0 = Q.t0, r = (x) => +((x - t0) / 1000).toFixed(2); return { t0, jobs: Q.jobs.map((j) => [j[0], r(j[1]), r(j[2]), r(j[3]), r(j[4]), j[5], j[6]]), frames: Q.frames.filter((f) => f[0] >= t0).map((f) => [r(f[0]), +f[1].toFixed(1)]),
  samples: Q.samples, later: Q.later.map((l) => [r(l[0]), +l[1].toFixed(1), l[2], l[3]]), arr: Q.arr.map((l) => [r(l[0]), +l[1].toFixed(1), l[2], l[3], l[4] || '', l[5] || '']), sent: Q.sent.map((s) => [r(s[0]), s[1], s[2]]) }; })()"""


async def main(a):
    port = free_port()
    srv = start_server(port)
    profile = tempfile.mkdtemp(prefix='skycq-')
    proc, ws_url = launch_chrome(free_port(), profile, '1280,800')
    origin = f'http://127.0.0.1:{port}'
    shots = [float(x) for x in a.shots.split(',')] if a.shots else []
    out = {}
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws)
            await cdp.send('Runtime.enable'); await cdp.send('Page.enable')
            await cdp.send('Emulation.setTouchEmulationEnabled', enabled=True, maxTouchPoints=5)
            await cdp.send('Emulation.setDeviceMetricsOverride', width=1280, height=800, deviceScaleFactor=1, mobile=True)
            await cdp.send('Page.navigate', url=f'{origin}/')
            await cdp.wait_for('window.__sky && window.__sky.hangar', 120, 'the app to boot')
            st = {'renderer': a.renderer, 'quality': 'low', 'threads': 1, 'analytics': False, 'v': 3}
            await cdp.js(f"localStorage.setItem('skywright.settings', {json.dumps(json.dumps(st))})")
            await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=HOOK % json.dumps([a.view_km * 1000, a.cone]))
            await cdp.send('Page.navigate', url=f'{origin}/')
            await cdp.wait_for('window.__sky && window.__sky.hangar && window.__cq', 120, 'the app to boot')
            if a.throttle > 1:
                await cdp.send('Emulation.setCPUThrottlingRate', rate=a.throttle)
            S = '__sky'
            await cdp.js(f"""(() => {{ {S}.settings.quality = 'low'; {S}.perf.scale = 1; {S}.perf.level = 0; {S}.applyQuality();
                Object.assign({S}.flightCfg, {{ location: 'nyc', start: {json.dumps(a.start)}, mode: 'free', online: false, time: 10, weather: 'clear' }});
                {S}.hangar.load({S}.presets.find((d) => d.name === 'Kestrel')); {S}.startFlight(); }})()""")
            await cdp.wait_for(f'{S}.F && {S}.F.world && {S}.F.world.towns && {S}.F.world.towns.city && {S}.F.world.towns.city.tallTodo', 240, 'the flight')
            out['todo'] = await cdp.js(SETUP)
            await cdp.wait_for('window.__cq.t0 != null', 240, 'the flight to start')
            if a.fly:
                await cdp.js(f'{S}.controls.setThrottle(1)')
            if shots:
                os.makedirs(a.out, exist_ok=True)
            k = 0
            while True:
                await asyncio.sleep(0.25)
                s = await cdp.js('(() => { const Q = window.__cq; return Q.samples.length ? Q.samples[Q.samples.length - 1] : null; })()')
                if not s:
                    continue
                if k < len(shots) and s['t'] >= shots[k]:
                    r = await cdp.send('Page.captureScreenshot', format='png', _timeout=60)
                    open(os.path.join(a.out, f'{a.tag or a.renderer}_{int(shots[k])}s.png'), 'wb').write(base64.b64decode(r['data'])); k += 1
                if s['t'] >= a.seconds:
                    break
            out['data'] = await cdp.js(DUMP, timeout=120)
    finally:
        proc.kill(); proc.wait(); shutil.rmtree(profile, ignore_errors=True); srv.shutdown()
    if a.json:
        json.dump({'args': vars(a), **out}, open(a.json, 'w'))
    report(out)


def report(out):
    D = out['data']; S_ = D['samples']
    print(f"todo {out['todo']} groups; samples {len(S_)}")
    last = -99
    for s in S_:
        if s['t'] - last >= 4:
            last = s['t']; print(f"  {s['t']:6.1f}s  tall_q {s['q']:4d}  later {s['later']:4d}  sky {s['sky']:3d}  farQ {s['farQ']}  low {s['low']:3d}  boxes-in-view {s['view']:3d}")
    z = next((s['t'] for s in S_ if s['view'] == 0), None); ld = next((s['t'] for s in S_ if s['q'] == 0 and not s['sky'] and not s['later']), None)
    print(f'  nothing in view is boxes at {z} s; city loaded at {ld} s')
    fr = sorted(D['frames'], key=lambda f: -f[1])[:5]
    print('  worst frames (s, ms):', fr)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--renderer', default='new'), ap.add_argument('--throttle', type=float, default=4)
    ap.add_argument('--seconds', type=float, default=70), ap.add_argument('--start', default='runway')
    ap.add_argument('--shots', default=''), ap.add_argument('--out', default=''), ap.add_argument('--tag', default='')
    ap.add_argument('--json'), ap.add_argument('--fly', action='store_true', help='full throttle (the plane flies); default: held on the ground, as the tablet diagnostics hold a pose')
    ap.add_argument('--view-km', type=float, default=4), ap.add_argument('--cone', type=float, default=45, help='half angle, degrees')
    asyncio.run(main(ap.parse_args()))
