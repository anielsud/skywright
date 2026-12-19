#!/usr/bin/env python3
"""Open gfx/test/ in system Chrome on this machine's GPU, wait for DONE/FAILED, save a screenshot, print the
numbers, then tear the core down and print the teardown result. Needs a server on the repo root, e.g.

  python3 -m http.server 8910 --bind 127.0.0.1        (from the repo root; serves .wasm as application/wasm)
  python3 gfx/test/run.py [--query 'n=1200&frames=300'] [--shot /path/shot.png] [--headed]

Chrome runs with one throwaway profile directory, deleted at the end. Uses tools/test/smoke.py's CDP client
(python3 with `websockets`)."""
import argparse, asyncio, base64, json, os, shutil, subprocess, sys, tempfile, time, urllib.request
import websockets
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'tools', 'test'))
from smoke import find_chrome, free_port, CDP  # noqa: E402


async def main(a):
    port, profile = free_port(), (a.profile or tempfile.mkdtemp(prefix='skygfx-chrome-'))
    args = [find_chrome(), f'--remote-debugging-port={port}', f'--user-data-dir={profile}', '--no-first-run', '--no-default-browser-check',
            '--window-size=1300,900', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
            '--disable-backgrounding-occluded-windows', 'about:blank']
    if not a.headed: args.insert(1, '--headless=new')
    for x in a.chrome_arg: args.insert(1, x)
    proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            try:
                tabs = json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json', timeout=1))
                ws_url = [t for t in tabs if t['type'] == 'page'][0]['webSocketDebuggerUrl']; break
            except Exception: time.sleep(0.2)
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); logs = []
            def on(m, p):
                if m == 'Runtime.consoleAPICalled': logs.append(p.get('type') + ': ' + ' '.join(str(x.get('value', x.get('description', ''))) for x in p.get('args', []))[:400])
                elif m == 'Runtime.exceptionThrown': logs.append('exception: ' + p.get('exceptionDetails', {}).get('exception', {}).get('description', '')[:800])
            cdp.handlers.append(on)
            await cdp.send('Runtime.enable')
            await cdp.send('Network.enable')  # (a reused profile must not serve a stale page, gfx.js or core from its cache)
            await cdp.send('Network.setCacheDisabled', cacheDisabled=True)
            await cdp.send('Page.navigate', url=f'http://127.0.0.1:{a.port}/gfx/test/' + a.page + (('?' + a.query) if a.query else ''))
            t0 = time.time()
            while True:
                await asyncio.sleep(1)
                try: t = await cdp.js('document.title')
                except Exception as e: t = f'(busy: {e})'
                if t in ('DONE', 'FAILED') or time.time() - t0 > a.timeout: break
            print(t, f'({time.time() - t0:.0f} s)')
            print(await cdp.js('document.getElementById("out").textContent'))
            print(json.dumps(await cdp.js('window.__result || null'), indent=1))
            if a.shot:
                shot = await cdp.send('Page.captureScreenshot', format='png')
                with open(a.shot, 'wb') as f: f.write(base64.b64decode(shot['data']))
                print('screenshot', os.path.abspath(a.shot))
            if t == 'DONE':
                print('teardown', json.dumps(await cdp.js('window.__teardown()')))
                await asyncio.sleep(0.5)
                print('after teardown, page still responsive:', await cdp.js('1 + 1') == 2)
            for line in logs[:60]: print('console', line)
    finally:
        proc.kill(); proc.wait()
        if not a.profile: shutil.rmtree(profile, ignore_errors=True)  # (a --profile dir is the caller's to delete)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--query', default=''); ap.add_argument('--headed', action='store_true'); ap.add_argument('--port', type=int, default=8910)
    ap.add_argument('--timeout', type=float, default=120); ap.add_argument('--shot', default='')
    ap.add_argument('--profile', default='', help='reuse this Chrome profile dir across runs (not deleted)')
    ap.add_argument('--page', default='', help='page under gfx/test/ (default index.html), e.g. instancing.html')
    ap.add_argument('--chrome-arg', action='append', default=[], help='extra Chrome switch, e.g. --disable-gpu-program-cache (repeatable)')
    asyncio.run(main(ap.parse_args()))
