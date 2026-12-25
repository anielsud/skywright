#!/usr/bin/env python3
"""A flight's drawing written down: everything the page tells the render core, from the core's start to the end of a stretch
of the diagnostics' route over New York (src/gfxCompare.js), so the same drawing can be played back by the same core in a
browser and as a native app (README.md here).

  python3 tools/native/replay/record.py OUT.rec [--tier low] [--frames 600] [--size 1280x770] [--scale 1.5]
"""
import argparse, asyncio, functools, http.server, json, os, shutil, sys, tempfile, threading
import websockets
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', '..', 'test'))
from smoke import ROOT, QuietHandler, free_port, launch_chrome, CDP  # noqa: E402
from goto import start_flight, S  # noqa: E402
from launch import launch  # noqa: E402


class Handler(QuietHandler):
    out = None

    def do_GET(self):
        if self.path == '/vendor/gfx/skygfx.js': self.path = '/tools/native/replay/record.js'
        super().do_GET()

    def do_POST(self):
        left = int(self.headers['Content-Length'])
        while left: b = self.rfile.read(min(left, 1 << 20)); self.out.write(b); left -= len(b)
        self.send_response(200); self.send_header('Content-Length', '0'); self.end_headers()


async def main(a):
    port = free_port(); Handler.out = open(a.out, 'wb'); srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Handler, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    profile = tempfile.mkdtemp(prefix='skyrec-'); proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','), extra=(f'--force-device-scale-factor={a.scale}',))
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); await cdp.send('Runtime.enable'); w, h = map(int, a.size.split('x')); await cdp.send('Emulation.setDeviceMetricsOverride', width=w, height=h, deviceScaleFactor=float(a.scale), mobile=False); await launch(cdp, f'http://127.0.0.1:{port}', a.tier)
            await cdp.js(f"localStorage.setItem('skywright.settings', JSON.stringify({{ ...JSON.parse(localStorage.getItem('skywright.settings')), resolution: 'full' }}))")
            await start_flight(cdp, 'nyc', a.tier, 12.0, 'clear', None, 'air')
            await cdp.wait_for(f'{S}.gfx.core.layers && Object.values({S}.gfx.core.layers.report()).every((r) => r.ready || r.failed)', 120, 'the layers made')
            print(await cdp.js(f"""(async () => {{ const S = {S}, F = S.F, GC = await import(new URL('src/gfxCompare.js', location.href).href), DG = await import(new URL('src/gfxDiag.js', location.href).href), raf = () => new Promise((r) => requestAnimationFrame(r));
              F.paused = false; if (S.pacer) S.pacer.mode = 'off'; const route = GC.makeRoute(F.world), st = {{ t0: null }}; S.fixedDt = 1 / 60;
              F.steer = () => GC.pose(F.ac, route, st.t0 === null ? 0 : Math.min(route.T, F.t - st.t0), st.t0 === null);
              const t = performance.now(); let L; while (!(L = DG.cityLoaded(F)).loaded && performance.now() - t < 120000) await new Promise((r) => setTimeout(r, 250));
              const lead = __rec.frames; __rec.mark('go'); st.t0 = F.t; const n0 = __rec.frames; while (__rec.frames - n0 < {a.frames}) await raf(); const g = S.gfx.core.loop.gfx, s = g.stats(), c = S.renderer.domElement; const end = await __rec.stop();
              return JSON.stringify({{ ...end, lead, loaded: L.loaded, routeSeconds: route.T, canvas: [c.width, c.height], draws: s.draws, triangles: s.triangles, errors: s.errors }}); }})()""", timeout=400))
            shot = await cdp.send('Page.captureScreenshot', format='jpeg', quality=70)
            import base64; open(a.out + '.jpg', 'wb').write(base64.b64decode(shot['data']))
    finally:
        proc.kill(); proc.wait(); shutil.rmtree(profile, ignore_errors=True); srv.shutdown(); Handler.out.close()
    print(f'{a.out}: {os.path.getsize(a.out) / 1e6:.0f} MB')

p = argparse.ArgumentParser(); p.add_argument('out'); p.add_argument('--tier', default='low'); p.add_argument('--frames', type=int, default=600); p.add_argument('--size', default='1280x770'); p.add_argument('--scale', default='1.5')
asyncio.run(main(p.parse_args()))
