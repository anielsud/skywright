#!/usr/bin/env python3
"""The renderer comparison (#642 G1, src/gfxCompare.js) run end to end in headless Chrome on this machine: what the
owner's one tap in Settings > Developer does on the tablet, started through window.__sky.compare instead.

  python3 tools/test/gfxcompare.py --out result.json [--kill] [--port 9120] [--profile DIR]

  1. tools/test/parity_specs.py writes tools/test/parity_layers/specs.json (the deploy makes it for the site);
  2. the game is served on 127.0.0.1:<port> (settings are per origin, port included) and started with a "player's"
     settings (Classic, Medium, Steady 30, so both of the run's pacing segments run), which are kept;
  3. the comparison runs: three passes (Classic, New, Classic), each after its own restart, until its results screen;
     the result is saved (--out; tools/analytics/gfx_compare.py --file prints it), and the player's settings, vehicle and
     flight set-up are checked to be back byte for byte, and the results screen to say DONE;
  4. --kill: a second run is started and Chrome is killed in the middle of its New pass; Chrome is started again on
     the same profile and the game must have put the player's settings back by itself (the watchdog) and say STOPPED.
Exits 1 if any check fails. A local or automated page sends no analytics (src/analytics.js sendable): nothing is sent.
Same requirements as smoke.py. Chrome's profile is a temporary directory (or --profile), deleted at the end.
"""
import argparse, asyncio, base64, json, os, shutil, subprocess, sys, tempfile, time
import websockets
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import ROOT, free_port, start_server, launch_chrome, CDP  # noqa: E402

KEYS = ['skywright.settings', 'skywright.current', 'skywright.flight']
PLAYER = {'renderer': 'classic', 'quality': 'medium', 'pacing': 'steady', 'resolution': '1', 'smoothEdges': True, 'analytics': True, 'v': 3}


async def page_js(cdp, expr, timeout=60):
    """Evaluate, or None while the page is reloading or busy."""
    try:
        return await cdp.js(expr, timeout=timeout)
    except Exception:
        return None


async def boot(cdp, origin):
    await cdp.send('Page.navigate', url=origin + '/')
    await cdp.wait_for("window.__sky && window.__sky.hangar && window.__sky.presets.length && !document.getElementById('splash')", 120, 'boot')


async def stored(cdp):
    return await cdp.js(f"JSON.stringify(Object.fromEntries({json.dumps(KEYS)}.map((k) => [k, localStorage.getItem(k)])))")


async def state(cdp):
    s = await page_js(cdp, "localStorage.getItem('skywright.gfxCompare')", 20)
    return json.loads(s) if s else None


async def shot(cdp, path):
    r = await cdp.send('Page.captureScreenshot', format='png')
    open(path, 'wb').write(base64.b64decode(r['data']))


async def run(a, ws_url, origin, out_dir, checks):
    async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
        cdp = CDP(ws); await cdp.send('Runtime.enable')
        logs = []
        cdp.handlers.append(lambda m, p: logs.append(' '.join(str(x.get('value', x.get('description', ''))) for x in p.get('args', []))[:300]) if m == 'Runtime.consoleAPICalled' and p.get('type') in ('error', 'warning') else None)
        # the "player's" settings
        await cdp.send('Page.navigate', url=origin + '/icon.svg'); await cdp.wait_for("document.readyState === 'complete'", 30, 'origin page')
        await cdp.js(f"localStorage.setItem('skywright.settings', {json.dumps(json.dumps(PLAYER))}); localStorage.removeItem('skywright.gfxCompare'); 1")
        await boot(cdp, origin)
        orig = await stored(cdp)
        print('player settings:', json.loads(orig)['skywright.settings'], flush=True)
        t0 = time.time()
        print('begin:', await cdp.js('window.__sky.compare.begin({ yes: true })', timeout=60), flush=True)
        seen = None
        while time.time() - t0 < a.timeout:
            await asyncio.sleep(2)
            st = await state(cdp)
            if not st:
                continue
            k = (st.get('i'), st.get('phase'), st.get('done'))
            if k != seen:
                seen = k; print(f"  {time.time() - t0:6.1f} s  pass {st.get('i')} {st.get('phase')}{' DONE' if st.get('done') else ''}{' aborted: ' + st['aborted'] if st.get('aborted') else ''}", flush=True)
            if st.get('done'):
                break
        await cdp.wait_for("!!document.getElementById('gfxcmp-panel')", 120, 'the results screen')
        await asyncio.sleep(1)
        res = await cdp.js('window.__sky.compare.result()', timeout=60)
        json.dump(res, open(a.out, 'w'), indent=1)
        print('saved', os.path.abspath(a.out), f'({time.time() - t0:.0f} s)', flush=True)
        await shot(cdp, os.path.join(out_dir, 'gfxcompare-results.png'))
        txt = await cdp.js("document.getElementById('gfxcmp-panel').innerText")
        now = await stored(cdp)
        checks.append(('run finished, not stopped', not res.get('aborted'), res.get('aborted') or 'done'))
        checks.append(('three passes', all(t in res['passes'] and 'seg' in res['passes'][t] for t in ('C1', 'N', 'C2')), ', '.join(res['passes'])))
        checks.append(('renderers C1/N/C2', [res['passes'][t].get('renderer') for t in ('C1', 'N', 'C2')] == ['classic', 'new', 'classic'], str([res['passes'].get(t, {}).get('renderer') for t in ('C1', 'N', 'C2')])))
        checks.append(('settings, vehicle and flight set-up restored byte for byte', now == orig, 'same' if now == orig else f'{orig} -> {now}'))
        checks.append(('results screen says DONE', 'DONE' in txt, txt[:80].replace('\n', ' ')))
        checks.append(('route the same in every pass (marks within 0.05 m)', (res['summary'].get('path_dev_m') or 0) <= 0.05 and res['summary'].get('path_marks', 0) > 20, f"{res['summary'].get('path_dev_m')} m over {res['summary'].get('path_marks')} mark pairs"))
        for t in ('C1', 'N', 'C2'):
            for k, sg in res['passes'][t]['seg'].items():
                checks.append((f'{t} {k}: on the route (largest distance from it)', (sg.get('route_dev_m') or 0) <= 0.05, f"{sg.get('route_dev_m')} m, {sg.get('frames')} frames"))
        if logs:
            print('page errors/warnings (first 8):', *logs[:8], sep='\n  ', flush=True)
        # close the results (the record goes)
        await cdp.js("document.getElementById('gfxcmp-close').click(); 1")
        await cdp.wait_for("!localStorage.getItem('skywright.gfxCompare')", 10, 'the record to go')
        await asyncio.sleep(3)  # (Chrome writes localStorage to disk a moment later: the Chrome kill after this must not lose it)
        return orig


async def kill_test(a, chrome_port, profile, origin, out_dir, checks, size):
    proc, ws_url = launch_chrome(chrome_port, profile, size)
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); await cdp.send('Runtime.enable')
            await boot(cdp, origin)
            if await state(cdp):
                checks.append(('kill test: no record left from the first run', False, 'a record was still there')); return
            orig = await stored(cdp)
            print('kill test: begin:', await cdp.js('window.__sky.compare.begin({ yes: true })', timeout=60), flush=True)
            t0 = time.time()
            while time.time() - t0 < 600:
                await asyncio.sleep(1)
                st = await state(cdp)
                fl = await page_js(cdp, "!!(window.__sky?.F && !window.__sky.F.warm && window.__sky.F.t > 12)", 10)
                if st and st.get('i') == 1 and st.get('phase') == 'fly' and fl:
                    mid = await stored(cdp)
                    print('  in pass N, flying; settings now:', json.loads(mid)['skywright.settings'], flush=True)
                    break
            else:
                checks.append(('kill test reached the New pass', False, 'timeout')); return
    finally:
        proc.kill(); proc.wait()  # (the Chrome this script started: the page dies mid-pass)
    print('  Chrome killed mid-pass', flush=True)
    await asyncio.sleep(2)
    proc, ws_url = launch_chrome(free_port(), profile, size)
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); await cdp.send('Runtime.enable')
            await boot(cdp, origin)
            await cdp.wait_for("!!document.getElementById('gfxcmp-panel')", 60, 'the results screen after the restart')
            await asyncio.sleep(1)
            st = await state(cdp); now = await stored(cdp); txt = await cdp.js("document.getElementById('gfxcmp-panel').innerText")
            r = await cdp.js('window.__sky.gfx.renderer')
            await shot(cdp, os.path.join(out_dir, 'gfxcompare-watchdog.png'))
            checks.append(('watchdog: settings restored on the next start', now == orig, 'same' if now == orig else f'{orig} -> {now}'))
            checks.append(('watchdog: the game runs Classic', r == 'classic', r))
            checks.append(('watchdog: record says stopped', bool(st and st.get('done') and st.get('aborted')), (st or {}).get('aborted')))
            checks.append(('watchdog: results screen says STOPPED', 'STOPPED' in txt, txt[:120].replace('\n', ' ')))
            await cdp.js("document.getElementById('gfxcmp-close').click(); 1")
    finally:
        proc.kill(); proc.wait()


async def main(a):
    subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'test', 'parity_specs.py')], check=True)
    out_dir = os.path.dirname(os.path.abspath(a.out)) or '.'
    srv = start_server(a.port); origin = f'http://127.0.0.1:{a.port}'
    profile = a.profile or tempfile.mkdtemp(prefix='skygfxcmp-'); os.makedirs(profile, exist_ok=True)
    checks = []
    try:
        proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
        try:
            await run(a, ws_url, origin, out_dir, checks)
        finally:
            proc.kill(); proc.wait()
        if a.kill:
            await kill_test(a, free_port(), profile, origin, out_dir, checks, a.size.replace('x', ','))
    finally:
        srv.shutdown()
        shutil.rmtree(profile, ignore_errors=True)
    bad = 0
    for name, ok, why in checks:
        print(f"{'PASS' if ok else 'FAIL'}  {name}: {why}"); bad += not ok
    return 1 if bad else 0


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', default='gfx_compare.json', help='the result JSON (and the screenshots beside it)')
    ap.add_argument('--port', type=int, default=9120)
    ap.add_argument('--profile', default='', help="Chrome's profile directory (made, and deleted at the end)")
    ap.add_argument('--size', default='1280x800')
    ap.add_argument('--kill', action='store_true', help='then the watchdog test: Chrome killed mid-pass, restarted')
    ap.add_argument('--timeout', type=float, default=1500, help='seconds the run may take')
    sys.exit(asyncio.run(main(ap.parse_args())))
