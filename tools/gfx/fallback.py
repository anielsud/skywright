#!/usr/bin/env python3
"""New mode's ways out (#642 default-readiness): a player is never left with a blank or frozen screen.

  python3 tools/gfx/fallback.py --out DIR [--root <a copy of the game>] [--only dead_flight,dead_hangar,wasm,nogl2,ctx_lost,ctx_restored]

Each case in a fresh page of one headless Chrome, New at Low: the core killed mid-flight and in the hangar (the module's
next call throws, as a WebAssembly trap does), the core's wasm refused at load (the request blocked), no WebGL 2 for the
core (getContext refused), the WebGL context lost (WEBGL_lose_context) and lost then restored. For each: pictures over
time (DIR/<case>_<n>.png), how bright and how varied the canvas is in each (a blank canvas is flat), which renderer the
page runs after it, and the page's console errors. --root serves another copy of the game (main's: the before).
"""
import argparse, asyncio, base64, io, json, os, shutil, sys, tempfile, time
import websockets
from PIL import Image, ImageStat
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'test'))
import smoke  # noqa: E402
from smoke import free_port, start_server, CDP, Problems  # noqa: E402
from parity import launch  # noqa: E402
from readiness import chrome, HELPERS  # noqa: E402

S = 'window.__sky'
KILL = f"(() => {{ const M = {S}.gfx.core.loop.gfx.module, f = M._sg_frame; M._sg_frame = () => {{ M._sg_frame = f; throw new WebAssembly.RuntimeError('unreachable (fallback.py: a trap)'); }}; return 1; }})()"
LOSE = f"(() => {{ const x = {S}.renderer.domElement.getContext('webgl2').getExtension('WEBGL_lose_context'); window.__lose = x; x.loseContext(); return !!x; }})()"
RESTORE = "(() => { window.__lose.restoreContext(); return 1; })()"
NOGL2 = "HTMLCanvasElement.prototype.getContext = ((g) => function (k, o) { return k === 'webgl2' ? null : g.call(this, k, o); })(HTMLCanvasElement.prototype.getContext);"
FLY = f"""(async () => {{ const S = {S}; Object.assign(S.flightCfg, {{ location: 'nyc', time: 12, weather: 'clear', online: false, mode: 'free', start: 'runway' }}); S.hangar.load(S.presets[0]); S.startFlight();
  for (let i = 0; i < 2400 && !(S.F && S.F.t > 0.5 && !S.F.warm); i++) await new Promise((r) => setTimeout(r, 100)); return !!S.F; }})()"""


def look(png):
    im = Image.open(io.BytesIO(png)).convert('L'); w, h = im.size; st = ImageStat.Stat(im.crop((int(w * .3), int(h * .3), int(w * .7), int(h * .7))))  # (the middle: the 3D view, not the page's panels)
    return {'mean': round(st.mean[0], 1), 'sd': round(st.stddev[0], 1)}


async def shots(cdp, out, name, n, every):
    rows = []
    for k in range(n):
        try:
            png = base64.b64decode((await cdp.send('Page.captureScreenshot', format='png'))['data'])
            p = os.path.join(out, f'{name}_{k}.png'); open(p, 'wb').write(png)
            st = await cdp.js(f"JSON.stringify({{ r: window.__sky?.gfx?.renderer ?? null, state: window.__sky ? (window.__sky.F ? 'flight' : 'hangar') : 'booting', fell: window.__sky?.gfx?.fellBack ?? null, dead: window.__sky?.gfx?.core?.dead?.message ?? null, failed: window.__sky?.gfx?.core?.failed ?? null, frame: window.__sky?.gfx?.core?.stats?.frame ?? null, hint: document.querySelector('#hint, .hint')?.textContent?.slice(0, 90) ?? null }})", timeout=10)
            rows.append({'t': round(k * every, 1), 'picture': p, **look(png), **json.loads(st)})
        except Exception as e:
            rows.append({'t': round(k * every, 1), 'error': str(e)[:120]})
        await asyncio.sleep(every)
    return rows


async def case(name, origin, out, root_note, renderer='new'):
    prof = tempfile.mkdtemp(prefix='skyfb-'); proc, ws_url = chrome('1280,720', prof)
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); pr = Problems(origin); cdp.handlers.append(pr.on)
            for m in ('Runtime.enable', 'Log.enable', 'Network.enable', 'Page.enable'): await cdp.send(m)
            if name == 'wasm': await cdp.send('Network.setBlockedURLs', urls=['*skygfx.wasm*'])
            if name == 'nogl2': await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=NOGL2)
            await launch(cdp, origin, renderer, 'low')
            booted = True
            try:
                await cdp.wait_for(f"{S} && {S}.hangar && {S}.presets.length", 90, 'boot')
                await cdp.wait_for("!document.getElementById('splash')", 60, 'splash')
            except AssertionError as e:
                booted = str(e)
            if name in ('wasm', 'nogl2'):
                await cdp.send('Network.setBlockedURLs', urls=[])
                rows = await shots(cdp, out, name, 6, 2.0)
                return {'case': name, 'booted': booted, 'rows': rows, 'problems': pr.take()[:8]}
            if name.endswith('_flight') or name.startswith('ctx'):
                await cdp.js(FLY, timeout=300)
            await asyncio.sleep(1.5)
            before = await shots(cdp, out, name + '_before', 1, 0)
            if name.startswith('dead'): await cdp.js(KILL)
            else: await cdp.js(LOSE)
            if name == 'ctx_restored':
                await asyncio.sleep(1.5); await cdp.js(RESTORE)
            rows = await shots(cdp, out, name, 7, 1.5)
            return {'case': name, 'booted': booted, 'before': before, 'rows': rows, 'problems': pr.take()[:8]}
    finally:
        proc.kill(); shutil.rmtree(prof, ignore_errors=True)


async def main(a):
    os.makedirs(a.out, exist_ok=True)
    if a.root: smoke.ROOT = os.path.abspath(a.root)
    port = free_port(); srv = start_server(port) if not a.root else None
    if a.root:
        import functools, http.server, threading
        h = functools.partial(smoke.QuietHandler, directory=os.path.abspath(a.root)); srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), h); threading.Thread(target=srv.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{port}'
    res = []
    try:
        for name in a.only.split(','):
            r = await case(name, origin, a.out, a.root, a.renderer); res.append(r)
            print(json.dumps({'case': name, 'booted': r['booted'], 'rows': [{k: v for k, v in x.items() if k != 'picture'} for x in r.get('before', []) + r['rows']], 'problems': r['problems'][:4]}), flush=True)
            json.dump(res, open(os.path.join(a.out, 'fallback.json'), 'w'), indent=1)
    finally:
        srv.shutdown()


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', required=True); ap.add_argument('--root', default=''); ap.add_argument('--renderer', default='new'); ap.add_argument('--only', default='dead_flight,dead_hangar,wasm,nogl2,ctx_lost,ctx_restored')
    asyncio.run(main(ap.parse_args()))
