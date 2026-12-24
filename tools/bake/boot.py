#!/usr/bin/env python3
"""Start-up data the deploy bakes, so a player's device doesn't have to work it out while the game opens:

  assets/boot/parts.json     the palette's part pictures ({ key: COMMIT, pics: { partId: data URL } })
  assets/boot/postures.json  every stock vehicle's crew postures, solved ({ solver: SOLVER, list: [[key, r]] })

Run by .github/workflows/deploy.yml after it stamps src/version.js (COMMIT, SOLVER): the game only uses the pictures for
that same COMMIT and the postures for that same SOLVER, so a stale or missing file just means the device works them out
itself, as before. Locally (COMMIT 'dev') the game ignores these files; the outputs are not committed (.gitignore). Same
requirements as tools/test/smoke.py (Chrome + websockets).

In CI the postures of the last deploy with the same SOLVER are restored into assets/boot first (deploy.yml,
actions/cache): the game takes them before building anything, so only what changed is solved again. A picture that
couldn't be drawn, or a crew left unsolved, fails the deploy step loudly.

  python3 tools/bake/boot.py
"""
import asyncio, json, os, shutil, sys, tempfile, time

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'test'))
from smoke import ROOT, CDP, free_port, start_server, launch_chrome  # noqa: E402
import websockets  # noqa: E402

OUT = os.path.join(ROOT, 'assets', 'boot')
JS = """(async () => {
  const S = window.__sky, { thumbnailDrawer } = await import('./src/hangar.js');
  const crew = await import('./src/crew.js'), V = await import('./src/version.js'), { PARTS } = await import('./src/parts.js');
  const T = { t: performance.now() }, lap = (k) => { const n = performance.now(); T[k] = Math.round(n - T.t); T.t = n; };
  // Each picture is drawn in a hangar frame or four, and on CI's software graphics those are the cost: so Low, in a tiny
  // window (run() sets it), for the pictures only (they come out the same). And the page's own drawing of the same
  // pictures (main.js drawPartThumbs: none are baked yet) is held, by the flag it waits on while the sounds decode.
  const q0 = S.settings.quality;
  Object.defineProperty(S.audio, 'samplesLoading', { get: () => true, set() {}, configurable: true });
  S.settings.quality = 'low'; S.applyQuality();
  await S.gfx.core.settle(); const dr = thumbnailDrawer(96, S.gfx.core), pics = {}; // (drawn by the render core, each a frame or two later)
  for (const id in PARTS) try { pics[id] = await dr.draw(id); } catch (e) { console.warn('picture failed', id, e); }
  dr.dispose(); S.settings.quality = q0; S.applyQuality(); lap('pictures');
  // the crews' postures: solved by building each vehicle once
  const { Built } = await import('./src/built.js'), people = {};
  for (const d of S.presets) try { const b = new Built(d, { lit: false }); people[d.name] = b.crew.length; b.end(); } catch (e) { console.warn('build failed', d.name, e); people[d.name] = -1; }
  lap('vehicles (postures)');
  delete T.t;
  return { parts: { key: V.COMMIT, pics }, postures: { solver: V.SOLVER, ...crew.solvedPostures() }, people, ms: T };
})()"""


async def run(url, ws_url):
    async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
        cdp = CDP(ws)
        await cdp.send('Page.enable'); await cdp.send('Runtime.enable')
        await cdp.send('Page.navigate', url=url)
        await cdp.wait_for('window.__sky && window.__sky.presets.length', 120, 'window.__sky')
        await cdp.send('Emulation.setDeviceMetricsOverride', width=160, height=120, deviceScaleFactor=1, mobile=False)
        r = await cdp.js(JS, timeout=900)
        await cdp.send('Emulation.clearDeviceMetricsOverride')
        write(r)
        print(f"ms per stage {r['ms']}")
        # (a part with no picture is drawn on the player's device: a bake of nothing would go unnoticed)
        pics = r['parts']['pics']; none = [k for k, v in pics.items() if not (isinstance(v, str) and v.startswith('data:image/') and len(v) > 300)]
        pbad = [f"part pictures: {len(none)} of {len(pics)} not drawn: {', '.join(none[:8])}"] if none or not pics else []
        lost = [k for k, n in r['people'].items() if n < 0]
        if lost or not r['postures']['list']: pbad.append(f"postures: {len(r['postures']['list'])} solved; not built: {', '.join(lost)}")
        return r, pbad


def write(r):
    os.makedirs(OUT, exist_ok=True)
    for name in ('parts', 'postures'):
        with open(os.path.join(OUT, f'{name}.json'), 'w') as f: json.dump(r[name], f, separators=(',', ':'))


def main():
    t0 = time.time()
    port, cdp_port = free_port(), free_port()
    srv = start_server(port)
    profile = tempfile.mkdtemp(prefix='sky-bake-')
    # (2D canvases kept off the GPU: on CI's software graphics they filled its process to 4 GB, 1.412.0)
    proc, ws_url = launch_chrome(cdp_port, profile, '800,600', ['--disable-accelerated-2d-canvas'])
    try:
        r, bad = asyncio.run(run(f'http://127.0.0.1:{port}/', ws_url))
    finally:
        proc.kill(); proc.wait(); srv.shutdown(); shutil.rmtree(profile, ignore_errors=True)
    kb = lambda n: os.path.getsize(os.path.join(OUT, f'{n}.json')) // 1024
    print(f"baked {len(r['parts']['pics'])} part pictures ({kb('parts')} KB, key {r['parts']['key']}), "
          f"{len(r['postures']['list'])} + {len(r['postures']['rides'])} rider postures ({kb('postures')} KB, solver {r['postures']['solver']}) in {time.time() - t0:.0f} s")
    if bad:  # (the game works out itself what is missing: fail the step, so it's seen)
        print(f'\nBAKE CHECK FAILED: {len(bad)} problem(s)', file=sys.stderr)
        for b in bad[:20]:
            print('  ' + b[:600], file=sys.stderr)
        sys.exit(1)


if __name__ == '__main__':
    main()
