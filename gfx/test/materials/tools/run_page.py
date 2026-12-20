#!/usr/bin/env python3
"""Open the spike page in system Chrome (GPU-backed, not SwiftShader), wait for its DONE/FAILED banner, print the
console's errors and the renderer string. The page POSTs its own results to serve.py, which must be running.

  python3 gfx/test/materials/tools/run_page.py [--query 'pose=street&runs=A,B&frames=60'] [--headed] [--port 8920]
  python3 gfx/test/materials/tools/run_page.py --path gfx/test/bench_globals.html --query warm=10   (the pixel-cost bench)
"""
import argparse, asyncio, json, os, subprocess, sys, time, urllib.request
import websockets
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', '..', '..', 'tools', 'test'))
from smoke import find_chrome, free_port, CDP  # noqa: E402


async def main(a):
    port = free_port()
    args = [find_chrome(), f'--remote-debugging-port={port}', f'--user-data-dir={a.profile}', '--no-first-run', '--no-default-browser-check',
            f'--window-size={a.window}', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank']
    if not a.headed: args.insert(1, '--headless=new')
    proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            try:
                tabs = json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json', timeout=1)); ws_url = [t for t in tabs if t['type'] == 'page'][0]['webSocketDebuggerUrl']; break
            except Exception: time.sleep(0.2)
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); errs = []
            cdp.handlers.append(lambda m, p: errs.append(' '.join(str(x.get('value', x.get('description', ''))) for x in p.get('args', []))[:400]) if m == 'Runtime.consoleAPICalled' and (p.get('type') in ('error', 'warning') or a.verbose) else
                                errs.append(p.get('exceptionDetails', {}).get('exception', {}).get('description', '')[:600]) if m == 'Runtime.exceptionThrown' else None)
            await cdp.send('Runtime.enable')
            await cdp.send('Page.navigate', url=f'http://127.0.0.1:{a.port}/{a.path}' + (('?' + a.query) if a.query else ''))
            t0 = time.time()
            while True:
                await asyncio.sleep(2)
                try: t = await cdp.js('document.title + " | " + (document.getElementById("status")?.textContent || "")')
                except Exception as e: t = f'(busy: {e})'
                if t.startswith(('DONE', 'FAILED')) or time.time() - t0 > a.timeout: break
            print(t, f'({time.time() - t0:.0f} s)')
            print(await cdp.js('JSON.stringify((window.__result?.runs || []).map(r => ({pose: r.pose, label: r.label, first: r.firstFrameMs, compile: r.compileMs, iv: r.interval, rc: r.renderCall, draws: r.draws, tris: r.triangles, sub: r.submittedTriangles, vsGame: r.vsGame, vsA: r.vsA, gl: r.webgl?.renderer})))'))
            print(await cdp.js('window.__result?.saved || null'))
            for e in errs[:40]: print('console:', e)
    finally:
        proc.kill()


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--query', default=''); ap.add_argument('--headed', action='store_true'); ap.add_argument('--port', type=int, default=8920); ap.add_argument('--timeout', type=float, default=900); ap.add_argument('--verbose', action='store_true')
    ap.add_argument('--window', default='1300,1000', help='window size, e.g. 1280,690 for the tablet in landscape')
    ap.add_argument('--path', default='gfx/test/materials/', help='the page, from the repo root (the benches: gfx/test/bench_globals.html)')
    ap.add_argument('--profile', default=os.environ.get('SPIKE_PROFILE') or os.path.join(HERE, '..', '..', '..', '..', '.cache', 'gfx-chrome-profile'))
    asyncio.run(main(ap.parse_args()))
