#!/usr/bin/env python3
"""The renderer diagnostics (Settings > Developer, src/gfxDiag.js) run on this machine from start to finish, as a player's tap
runs them: every restart, the settings put back, the result.

  python3 tools/test/gfxdiag.py [--out result.json] [--size 1512x860] [--scale 2] [--tablet] [--verbose]

About 5-8 minutes. Then: python3 tools/analytics/gfx_diag.py --file result.json. Checks: every quality's pass ran, no
experiment failed, the settings are back byte for byte. Nothing else heavy should run meanwhile.
"""
import argparse, asyncio, json, os, shutil, sys, tempfile, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import CDP, free_port, launch_chrome, start_server  # noqa: E402
import websockets  # noqa: E402


async def run(a, url, ws_url):
    async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
        cdp = CDP(ws); await cdp.send('Page.enable'); await cdp.send('Runtime.enable')
        w, h = map(int, a.size.split('x')); await cdp.send('Emulation.setDeviceMetricsOverride', width=w, height=h, deviceScaleFactor=a.scale, mobile=a.tablet)
        if a.tablet: await cdp.send('Emulation.setTouchEmulationEnabled', enabled=True, maxTouchPoints=5)
        await cdp.send('Page.navigate', url=url)
        await cdp.wait_for("window.__sky && __sky.hangar && __sky.presets.length && !document.getElementById('splash')", 60, 'the hangar')
        before = await cdp.js("localStorage.getItem('skywright.settings')")
        await cdp.js("__sky.compare.begin({ yes: true }).then((r) => { if (r !== 'started') throw new Error(r); })")
        t0, last = time.time(), None
        while time.time() - t0 < a.limit * 60:
            await asyncio.sleep(3)
            try:
                t = await cdp.js("JSON.stringify({ t: document.querySelector('#gfxcmp-t')?.textContent || null, done: !!document.querySelector('#gfxcmp-close') })", timeout=20)
            except RuntimeError:
                continue  # (a restart, or a long load)
            t = json.loads(t)
            if t['t'] and t['t'] != last and a.verbose: print(f"{time.time() - t0:5.0f} s  {t['t']}", flush=True)
            last = t['t']
            if t['done']: break
        else:
            raise SystemExit(f'✗ not finished in {a.limit} minutes: {last}')
        R = await cdp.js('__sky.compare.result()')
        after = await cdp.js("localStorage.getItem('skywright.settings')")
        return R, before == after, time.time() - t0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', default='gfxdiag.json'); ap.add_argument('--size', default='1512x860'); ap.add_argument('--scale', type=float, default=2, help='device pixels per CSS pixel')
    ap.add_argument('--tablet', action='store_true', help="as a touch screen: a tablet's passes (Low and Medium)")
    ap.add_argument('--limit', type=float, default=15, help='minutes before giving up'); ap.add_argument('--verbose', action='store_true')
    a = ap.parse_args()
    port = free_port(); srv = start_server(port); prof = tempfile.mkdtemp(prefix='skydiag-'); proc, ws_url = launch_chrome(free_port(), prof, a.size.replace('x', ','))
    try:
        R, same, secs = asyncio.run(run(a, f'http://127.0.0.1:{port}/', ws_url))
    finally:
        proc.kill(); srv.shutdown(); shutil.rmtree(prof, ignore_errors=True)
    json.dump(R, open(a.out, 'w'), indent=1)
    P, bad = R['passes'], []
    if R.get('aborted'): bad.append(f"stopped: {R['aborted']}")
    for t in R['order']:
        p = P.get(t) or {}
        if not (p.get('diag') or {}).get('runs'): bad.append(f'pass {t}: no rows ({p.get("error")})')
        elif p['tier'] != p['quality']: bad.append(f"pass {t}: made at {p['tier']}, not {p['quality']}")
        bad += [f'pass {t}: {e}' for e in (p.get('diag') or {}).get('errors') or []]
    if not same: bad.append('the settings are not back as they were')
    print(*[f'✗ {b}' for b in bad], sep='\n')
    print(f"{'FAIL' if bad else 'PASS'}  {len(P)} passes in {secs / 60:.1f} minutes: {os.path.abspath(a.out)}")
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
