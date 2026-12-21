#!/usr/bin/env python3
"""A long New-mode session for its memory curve (#642 default-readiness): NYC at Low, the vehicle flown across the city
(put at the next point of a route every 30 s, heading for the one after), and every 60 s one of: a crash (every part
broken), a restart, a vehicle switch (a plane, a car, a boat, a helicopter, back). Every 10 s, after a forced garbage
collection: the page's JS heap, the core's GPU bytes (meshes, textures, skins, shadow and post targets), its wasm heap,
its live drawables and Filament objects, every layer's ids (drawables, meshes, instances, textures) and the core's error
count.

  python3 tools/gfx/longsession.py --out DIR [--minutes 10] [--renderer new]

Out: DIR/memory.json (every sample), DIR/memory.png (the curves), the table printed.
"""
import argparse, asyncio, json, os, shutil, sys, tempfile, time, subprocess, urllib.request
import websockets
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'test'))
from smoke import free_port, start_server, find_chrome, CDP, Problems  # noqa: E402
from parity import launch  # noqa: E402
from readiness import HELPERS  # noqa: E402

ROUTE = [(0, -1500), (-2500, 8000), (-6000, 15000), (-3000, 21000), (2000, 13000), (-1000, 4000)]
VEHICLES = ['Viper', 'Dune Buggy', 'Speedboat', 'Dragonfly', 'Kestrel']
SAMPLE = r"""(async () => { const S = window.__sky, C = S.gfx.core, L = C.layers, st = C.stats || {}; try { window.gc?.(); } catch { /* */ } await new Promise((r) => setTimeout(r, 200));
  const own = { drawable: 0, mesh: 0, mi: 0, texture: 0, instances: 0 };
  if (L) for (const x of L.live.values()) for (const k of Object.keys(own)) own[k] += x.ctx?.own?.[k]?.length || 0;
  const m = performance.memory || {};
  return { jsMB: +(m.usedJSHeapSize / 1e6).toFixed(1), jsTotalMB: +(m.totalJSHeapSize / 1e6).toFixed(1), meshMB: +(st.meshBytes / 1e6).toFixed(1), texMB: +(st.textureBytes / 1e6).toFixed(1), skinMB: +((st.skinBytes || 0) / 1e6).toFixed(2),
    shadowMB: +((st.shadowMapBytes || 0) / 1e6).toFixed(1), postMB: +((st.postTargetBytes || 0) / 1e6).toFixed(1), wasmMB: +((st.heapBytes || 0) / 1e6).toFixed(1), drawables: st.drawables, fil: st.filament, own, layers: L ? L.live.size : 0,
    errors: C.errors.length, dead: C.dead?.message ?? null, frame: st.frame, kind: S.F?.kind ?? null, t: S.F?.t ?? null }; })()"""
GO = r"""((x, z, nx, nz) => { const S = window.__sky, F = S.F, ac = F.ac, T = S.THREE; const d = new T.Vector3(nx - x, 0, nz - z).normalize(), y = Math.max(F.world.heightAt(x, z), 0) + (F.kind === 'plane' || F.kind === 'heli' ? 320 : 2);
  ac.x.set(x, y, z); ac.q.setFromAxisAngle(new T.Vector3(0, 1, 0), Math.atan2(-d.x, -d.z)); if (F.kind === 'plane') { ac.v.copy(d).multiplyScalar(65); S.controls.setThrottle(0.8); } else { ac.v.set(0, 0, 0); S.controls.pedal.gas = 1; S.controls.setThrottle(0.6); } ac.syncVisual?.(); S.rig.init = false; return F.kind; })"""
CRASH = r"""(() => { const ac = window.__sky.F.ac; ac.parts.forEach((p, k) => { if (k && p.alive) ac.breakPart(p.i, 'impact'); }); return ac.parts.filter((p) => p.alive).length; })()"""


async def main(a):
    os.makedirs(a.out, exist_ok=True)
    port = free_port(); srv = start_server(port); origin = f'http://127.0.0.1:{port}'
    prof = tempfile.mkdtemp(prefix='skylong-'); cport = free_port()
    proc = subprocess.Popen([find_chrome(), '--headless=new', f'--remote-debugging-port={cport}', f'--user-data-dir={prof}', '--no-first-run', '--no-default-browser-check', '--mute-audio',
                             '--window-size=1280,720', '--hide-scrollbars', '--enable-precise-memory-info', '--js-flags=--expose-gc', 'about:blank'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    rows = []
    try:
        for _ in range(100):
            try: ws_url = [t for t in json.load(urllib.request.urlopen(f'http://127.0.0.1:{cport}/json', timeout=1)) if t.get('type') == 'page'][0]['webSocketDebuggerUrl']; break
            except Exception: time.sleep(0.2)
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); pr = Problems(origin); cdp.handlers.append(pr.on)
            for m in ('Runtime.enable', 'Log.enable', 'Network.enable', 'Page.enable'): await cdp.send(m)
            await launch(cdp, origin, a.renderer, a.tier)
            await cdp.wait_for("window.__sky && window.__sky.hangar && window.__sky.presets.length", 120, 'boot')
            await cdp.wait_for("!document.getElementById('splash')", 60, 'splash')
            await cdp.js(HELPERS)
            rows.append({'s': 0, 'event': 'hangar', **(await cdp.js(SAMPLE, timeout=30))}); print(json.dumps(rows[-1]), flush=True)
            await cdp.js("window.__rd.fly('Kestrel', { location: 'nyc', start: 'air', time: 12, weather: 'clear' })", timeout=300)
            t0 = time.time(); k = 0; leg = 0; vi = 0; nxt_leg = 0; nxt_evt = 60
            while time.time() - t0 < a.minutes * 60:
                s = time.time() - t0; ev = None
                if s >= nxt_leg:
                    x, z = ROUTE[leg % len(ROUTE)]; nx, nz = ROUTE[(leg + 1) % len(ROUTE)]; leg += 1; nxt_leg += 30
                    try: await cdp.js(f"{GO}({x}, {z}, {nx}, {nz})", timeout=30)
                    except Exception as e: ev = 'go failed: ' + str(e)[:80]
                if s >= nxt_evt:
                    nxt_evt += 60; kind = ['crash', 'switch', 'restart'][k % 3]; k += 1
                    try:
                        if kind == 'crash':
                            ev = f'crash ({await cdp.js(CRASH, timeout=30)} parts left)'
                        elif kind == 'switch':
                            name = VEHICLES[vi % len(VEHICLES)]; vi += 1
                            await cdp.js(f"window.__rd.fly({json.dumps(name)}, {{ location: 'nyc', start: 'air', time: 12, weather: 'clear', landStart: 'road', boatStart: 'water' }})", timeout=300); ev = 'switch to ' + name
                        else:
                            await cdp.js("(async () => { const S = window.__sky, o = S.F; S.restartFlight(); await window.__rd.until(() => S.F && S.F !== o && S.F.t > 0.3 && !S.F.warm, 240000); return 1; })()", timeout=300); ev = 'restart'
                        x, z = ROUTE[leg % len(ROUTE)]; nx, nz = ROUTE[(leg + 1) % len(ROUTE)]
                        if kind != 'crash': await cdp.js(f"{GO}({x}, {z}, {nx}, {nz})", timeout=30)
                    except Exception as e: ev = f'{kind} failed: {str(e)[:100]}'
                await asyncio.sleep(max(0, 10 - ((time.time() - t0) % 10)))
                try: r = await cdp.js(SAMPLE, timeout=30)
                except Exception as e: r = {'error': str(e)[:100]}
                rows.append({'s': round(time.time() - t0), 'event': ev, **r}); print(json.dumps({k2: v for k2, v in rows[-1].items() if k2 != 'fil'}), flush=True)
                json.dump(rows, open(os.path.join(a.out, 'memory.json'), 'w'), indent=1)
            await cdp.js("window.__sky.endFlight()", timeout=60); await asyncio.sleep(3)
            rows.append({'s': round(time.time() - t0), 'event': 'hangar again', **(await cdp.js(SAMPLE, timeout=30))}); print(json.dumps(rows[-1]), flush=True)
            json.dump({'rows': rows, 'problems': pr.take()[:40]}, open(os.path.join(a.out, 'memory.json'), 'w'), indent=1)
    finally:
        proc.kill(); srv.shutdown(); shutil.rmtree(prof, ignore_errors=True)
    try:
        import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
        R = [r for r in rows if 'jsMB' in r]; xs = [r['s'] for r in R]
        fig, ax = plt.subplots(2, 1, figsize=(10, 7), sharex=True)
        for key in ('jsMB', 'meshMB', 'texMB', 'wasmMB'): ax[0].plot(xs, [r[key] for r in R], label=key)
        ax[0].set_ylabel('MB'); ax[0].legend()
        for key in ('drawable', 'mesh', 'mi', 'texture', 'instances'): ax[1].plot(xs, [r['own'][key] for r in R], label=key)
        ax[1].set_ylabel('layer ids'); ax[1].legend(); ax[1].set_xlabel('s')
        for r in R:
            if r.get('event'): ax[0].axvline(r['s'], color='grey', lw=0.5); ax[0].text(r['s'], ax[0].get_ylim()[1] * 0.95, r['event'][:10], rotation=90, fontsize=6)
        fig.savefig(os.path.join(a.out, 'memory.png'), dpi=110)
    except Exception as e:
        print('no plot:', e)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', required=True); ap.add_argument('--minutes', type=float, default=10); ap.add_argument('--renderer', default='new'); ap.add_argument('--tier', default='low')
    asyncio.run(main(ap.parse_args()))
