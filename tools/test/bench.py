#!/usr/bin/env python3
"""Skywright frame benchmark: CPU cost per frame and draw calls, per location, at a fixed graphics setting.

  python3 tools/test/bench.py [--quality medium] [--locations islands,canyon,nyc,lauterbrunnen] [--cpu-throttle 4] [--time 21.5]
                              [--preset Kestrel] [--start runway] [--settle 4] [--seconds 6] [--json out.json] [--renderer webgl|webgpu]
                              [--query layout=1] [--profile dir] [--spikes 60] [--burst roads,city]

For each location it flies the preset off the runway at full throttle, lets it settle, then measures over --seconds:
  frame_ms  JavaScript time per frame (every requestAnimationFrame callback: simulation, world streaming, rendering)
  render_ms of which inside renderer.render / the post-processing chain (scene traversal + draw-call submission)
  calls     draw calls per frame (shadow maps and post passes included), tris = triangles per frame
  fps       frames actually delivered (headless Chrome on this machine's GPU, so mostly a CPU number)
--cpu-throttle slows the page's CPU (DevTools emulation) towards a tablet's. The numbers compare runs on one machine;
they are not the tablet's frame rate. Same requirements as smoke.py (Chrome + websockets).

Streaming costs (#388, #407), instead of the steady frame:
  --spikes S   from the moment the flight starts, S seconds: every per-frame update (WATCH: roads, city, towns, flora,
               traffic, the whole World.update) and each World.later entry, timed per call; printed ranked by the worst
               single call, with the worst frame. The question it answers: what made the longest freeze.
  --burst T,.. from the moment the flight starts, the main-thread ms each named update (WATCH's tags, or 'later') took
               until it went quiet: under IDLE_MS a second for QUIET seconds (--burst-timeout caps it); the ms and the
               time reported are up to the last busy second, so the idle tail isn't counted. (Not "no call over 1 ms":
               an idle streamer's own frame, e.g. the roads' visibility loop at 4x, is ~1.2 ms a call, #428.) Streamers
               queue behind each other, so a fixed window cuts a burst off or pads it with idle frames: measure until done.
Both wrap functions from outside (no code in the game). A generator's step is labelled with the update that called it;
when instrumenting a generator by hand, label each step by the phase it STARTS in: a label read after the step has run
names the phase it ended in, which misleads (#399). CPU profiles (--profile) read with tools/test/proftree.py.
"""
import argparse, asyncio, json, os, shutil, sys, tempfile
import websockets

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import free_port, start_server, launch_chrome, CDP  # noqa: E402

# Installed before the game's own scripts: times every animation-frame callback.
HOOK = """(() => {
  const raf = window.requestAnimationFrame.bind(window);
  window.__bench = { js: 0, frames: 0, on: false };
  window.requestAnimationFrame = (cb) => raf((t) => { const s = performance.now(); try { cb(t); } finally { if (__bench.on) __bench.js += performance.now() - s; } });
})();"""

SETUP = """(() => { const S = __sky, B = __bench, r = S.renderer, info = r.info; info.autoReset = false;
  B.render = 0; B.calls = 0; B.tris = 0;
  const wrap = (o, k) => { const f = o[k]; o[k] = function (...a) { const s = performance.now(); try { return f.apply(this, a); } finally { if (B.on && !B.inner) B.render += performance.now() - s; } }; };
  // the post chain calls renderer.render inside: count only the outermost call
  const wrapOuter = (o, k) => { const f = o[k]; o[k] = function (...a) { const s = performance.now(), was = B.inner; B.inner = true; try { return f.apply(this, a); } finally { B.inner = was; if (B.on && !was) B.render += performance.now() - s; } }; };
  wrapOuter(r, 'render'); if (S.post?.render) wrapOuter(S.post, 'render');
  const tick = () => { if (B.on) { B.calls += info.render.calls; B.tris += info.render.triangles; B.frames++; } info.reset(); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  return true; })()"""


# per-frame updates timed per call (tag: path from F, the flight): installed once the flight's World is up; World.later's
# entries (run once each, after the start) are timed as each is taken off the queue, each tagged by the start of its source
WATCH = {'world': 'world', 'roads': 'world.roadGroup.userData', 'city': 'world.towns.city', 'towns': 'world.towns', 'flora': 'world.flora', 'traffic': 'traffic'}
SPY = """(() => { const F = __sky.F, W = F?.world; if (!W) return null;
  const S = (window.__spy ??= { t: {}, frameMax: 0, frameAt: 0, t0: performance.now(), on: true }), now = () => performance.now();
  const rec = (tag, d) => { if (!S.on) return; const e = (S.t[tag] ??= { ms: 0, n: 0, max: 0, at: 0, over50: 0, last: 0 }); e.ms += d; e.n++; if (d > e.max) { e.max = d; e.at = (now() - S.t0) / 1000; } if (d > 50) e.over50++; if (d > 1) e.last = now(); };
  const wrap = (o, k, tag) => { if (!o || typeof o[k] !== 'function' || o[k].__spy) return; const f = o[k]; o[k] = function (...a) { const t = now(); try { return f.apply(this, a); } finally { rec(tag, now() - t); } }; o[k].__spy = true; };
  const get = (p) => p.split('.').reduce((o, k) => o?.[k], F);
  for (const [tag, p] of Object.entries(%s)) wrap(get(p), 'update', tag);
  if (W.later && !W.later.__spy) { const L = W.later, shift = L.shift.bind(L), tagOf = (f) => 'later: ' + (f.name ? f.name + ' ' : '') + String(f).replace(/\\s+/g, ' ').slice(0, 70); /* (timed as each job is taken to run: main.js and finishLater shift() them; queued by push or unshift) */
    L.shift = () => { const f = shift(); if (typeof f !== 'function') return f; return () => { const t = now(); try { return f(); } finally { rec(tagOf(f), now() - t); } }; }; L.__spy = true; }
  if (!S.raf) { S.raf = true; const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => raf((t) => { const a = now(); try { cb(t); } finally { const d = now() - a; if (S.on && d > S.frameMax) { S.frameMax = d; S.frameAt = (a - S.t0) / 1000; } } }); }
  return true; })()""" % json.dumps(WATCH)
QUIET = 5
IDLE_MS = 20  # (an update's main-thread ms a second under which it counts as idle: --burst)


async def start_flight(cdp, preset, loc, quality, start, hour):
    S = '__sky'
    if await cdp.js(f'!!{S}.F'):
        await cdp.js(f'{S}.endFlight()')
    await cdp.wait_for(f"!{S}.F", 30, 'the hangar')
    await cdp.js(f"""(() => {{ {S}.settings.quality = {json.dumps(quality)}; {S}.perf.scale = 1; {S}.perf.level = 0; {S}.applyQuality();
        Object.assign({S}.flightCfg, {{ location: {json.dumps(loc)}, start: {json.dumps(start)}, mode: 'free', online: false, time: {hour}, weather: 'clear' }});
        {S}.hangar.load({S}.presets.find((d) => d.name === {json.dumps(preset)})); {S}.startFlight(); }})()""")
    await cdp.wait_for(f'{S}.F && {S}.F.ac && {S}.F.world', 180, f'the flight at {loc} to start')
    await cdp.js('delete window.__spy'); await cdp.js(SPY)  # (wrapped as soon as the World is up: the first frames are the burst's)
    await cdp.wait_for(f'{S}.F.t > 1', 180, f'the flight at {loc} to run')
    await cdp.js(f'{S}.controls.setThrottle(1)')


async def spikes(cdp, preset, loc, quality, seconds, start, hour, profile=None):
    await start_flight(cdp, preset, loc, quality, start, hour)
    if profile:
        await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', interval=200); await cdp.send('Profiler.start')
    for _ in range(int(seconds)):
        await asyncio.sleep(1); await cdp.js(SPY)
    r = await cdp.js('(() => { __spy.on = false; return __spy; })()')
    if profile:
        prof = (await cdp.send('Profiler.stop', _timeout=120))['profile']
        os.makedirs(profile, exist_ok=True); json.dump(prof, open(os.path.join(profile, f'{loc}-spikes.cpuprofile'), 'w'))
    rows = sorted(r['t'].items(), key=lambda kv: -kv[1]['max'])
    print(f"{loc}: worst frame {r['frameMax']:.0f} ms at +{r['frameAt']:.1f} s; worst single calls over {seconds:.0f} s from the start:")
    for tag, e in rows[:15]:
        print(f"  {e['max']:7.1f} ms at +{e['at']:5.1f} s  ({e['n']:5d} calls, {e['ms']:8.0f} ms in all, {e['over50']:3d} over 50 ms)  {tag}")
    return {'location': loc, 'frame_max_ms': round(r['frameMax'], 1), 'spikes': {k: {q: round(v, 1) for q, v in e.items()} for k, e in rows}}


async def burst(cdp, preset, loc, quality, tags, timeout, start, hour):
    await start_flight(cdp, preset, loc, quality, start, hour)
    t0 = await cdp.js('performance.now()'); done = {}; busy = {}  # (busy[tag]: its totals and time at its last busy second)
    prev = {}
    while True:
        await asyncio.sleep(1); await cdp.js(SPY)
        r = await cdp.js('(() => ({ t: __spy.t, now: performance.now() }))()')
        el = (r['now'] - t0) / 1000
        def of(tag):  # ('later': every World.later entry together)
            es = [e for k, e in r['t'].items() if (k.startswith('later: ') if tag == 'later' else k == tag)]
            return {'ms': sum(e['ms'] for e in es), 'n': sum(e['n'] for e in es), 'max': max([e['max'] for e in es] or [0]), 'last': max([e['last'] for e in es] or [0])}
        for tag in tags:
            e = of(tag)
            if tag in done:
                continue
            if e['ms'] - prev.get(tag, 0) >= IDLE_MS or tag not in busy:
                busy[tag] = {**e, 'quiet_at_s': round(el, 1)}
            prev[tag] = e['ms']
            if el > 2 * QUIET and el - busy[tag]['quiet_at_s'] > QUIET:
                done[tag] = busy[tag]
        if len(done) == len(tags) or el > timeout:
            break
    for tag in tags:
        e = done.get(tag) or {**of(tag), 'quiet_at_s': None}
        print(f"{loc} {tag:<8} {e['ms']:8.0f} ms on the main thread in {e['n']} calls, worst {e['max']:.0f} ms; " + (f"done at +{e['quiet_at_s']} s" if e['quiet_at_s'] is not None else f"STILL BUSY at the {timeout:.0f} s timeout"))
        done[tag] = {k: (round(v, 1) if isinstance(v, float) else v) for k, v in e.items() if k != 'last'}
    return {'location': loc, 'burst': done}


async def bench(cdp, preset, loc, quality, seconds, start='runway', hour=10, profile=None, settle=4):
    S = '__sky'
    if await cdp.js(f'!!{S}.F'):
        await cdp.js(f'{S}.endFlight()')
    await cdp.wait_for(f"!{S}.F", 30, 'the hangar')
    await cdp.js(f"""(() => {{ {S}.settings.quality = {json.dumps(quality)}; {S}.perf.scale = 1; {S}.perf.level = 0; {S}.applyQuality();
        Object.assign({S}.flightCfg, {{ location: {json.dumps(loc)}, start: {json.dumps(start)}, mode: 'free', online: false, time: {hour}, weather: 'clear' }});
        {S}.hangar.load({S}.presets.find((d) => d.name === {json.dumps(preset)})); {S}.startFlight(); }})()""")
    await cdp.wait_for(f'{S}.F && {S}.F.ac && {S}.F.t > 1', 180, f'the flight at {loc} to start')
    await cdp.js(f'{S}.controls.setThrottle(1)')
    await asyncio.sleep(settle)  # take off, let streaming settle (--settle: longer measures steady flight, past the start's one-off builds)
    # hold the graphics still: no adaptive resolution or feature shedding while measuring
    await cdp.js(f'(() => {{ const p = {S}.perf; p.scale = 1; p.level = 0; p.lastChange = 1e15; {S}.applyQuality(); Object.assign(__bench, {{ js: 0, render: 0, calls: 0, tris: 0, frames: 0, on: true }}); }})()')
    if profile:
        await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', interval=200); await cdp.send('Profiler.start')
    await asyncio.sleep(seconds)
    b = await cdp.js('(() => { __bench.on = false; return { ...__bench }; })()')
    if profile:
        prof = (await cdp.send('Profiler.stop', _timeout=120))['profile']
        os.makedirs(profile, exist_ok=True); json.dump(prof, open(os.path.join(profile, f'{loc}.cpuprofile'), 'w'))
    await cdp.js(f'{S}.perf.lastChange = 0')
    n = max(1, b['frames'])
    return {'location': loc, 'fps': round(n / seconds, 1), 'frame_ms': round(b['js'] / n, 2), 'render_ms': round(b['render'] / n, 2),
            'calls': round(b['calls'] / n), 'tris': round(b['tris'] / n)}


async def main(a):
    port = a.port or free_port()
    srv = start_server(port)
    profile = tempfile.mkdtemp(prefix='skybench-')
    proc, ws_url = launch_chrome(a.cdp_port or free_port(), profile, '1280,800')
    origin = f'http://127.0.0.1:{port}'
    rows = []
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws)
            await cdp.send('Runtime.enable'); await cdp.send('Page.enable')
            await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=HOOK)
            if a.cpu_throttle > 1:
                await cdp.send('Emulation.setCPUThrottlingRate', rate=a.cpu_throttle)
            qs = [f'renderer={a.renderer}'] if a.renderer else []
            if a.query:
                qs.append(a.query)
            q = '?' + '&'.join(qs) if qs else ''
            await cdp.send('Page.navigate', url=f'{origin}/{q}')
            await cdp.wait_for('window.__sky && window.__sky.hangar', 120, 'the app to boot')
            await cdp.js(SETUP)
            for loc in a.locations.split(','):
                if a.spikes:
                    rows.append(await spikes(cdp, a.preset, loc, a.quality, a.spikes, a.start, a.time, a.profile)); continue
                if a.burst:
                    rows.append(await burst(cdp, a.preset, loc, a.quality, a.burst.split(','), a.burst_timeout, a.start, a.time)); continue
                r = await bench(cdp, a.preset, loc, a.quality, a.seconds, a.start, a.time, a.profile, a.settle)
                rows.append(r)
                print(f"{r['location']:<15} {r['fps']:6.1f} fps   frame {r['frame_ms']:6.2f} ms   render {r['render_ms']:6.2f} ms   {r['calls']:5d} calls   {r['tris'] / 1e6:5.2f} M tris", flush=True)
    finally:
        proc.kill(); proc.wait(); shutil.rmtree(profile, ignore_errors=True); srv.shutdown()
    if a.json:
        json.dump({'args': vars(a), 'rows': rows}, open(a.json, 'w'), indent=1)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--quality', default='medium'), ap.add_argument('--preset', default='Kestrel')
    ap.add_argument('--locations', default='islands,canyon,nyc,lauterbrunnen')
    ap.add_argument('--settle', type=float, default=4, help='seconds flown before measuring (4: the start; ~25: steady flight)')
    ap.add_argument('--seconds', type=float, default=6), ap.add_argument('--cpu-throttle', type=float, default=1)
    ap.add_argument('--renderer', default=None), ap.add_argument('--json')
    ap.add_argument('--start', default='runway', help='flight start: runway, park, water, waterpark, marina…')
    ap.add_argument('--time', type=float, default=10, help='hour of the day (e.g. 21.5: night, the windows and street lamps lit)')
    ap.add_argument('--port', type=int), ap.add_argument('--cdp-port', type=int)
    ap.add_argument('--query', default='', help='extra page query, e.g. layout=1')
    ap.add_argument('--profile', help='a directory: a DevTools CPU profile of each measured window saved there (<location>.cpuprofile)')
    ap.add_argument('--spikes', type=float, help='seconds from the start: every update and World.later entry ranked by its worst single call')
    ap.add_argument('--burst', help=f"updates ({','.join(WATCH)}, later): each one's main-thread ms from the start until it's quiet for {QUIET} s")
    ap.add_argument('--burst-timeout', type=float, default=240)
    asyncio.run(main(ap.parse_args()))
