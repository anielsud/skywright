#!/usr/bin/env python3
"""The game's pictures that never change (instrument panels, tyre treads, plane skin, labels...), painted once here and stored without loss, so the
game loads them finished (src/pictures.js):

  assets/pictures/<name>.webp
  assets/pictures/key.txt      what they were painted from (tools/test/storedpics.js: stale when that has changed)

The painters are in tools/bake/pictures/. To add one: a function there, its name in its file's `paint` and in src/pictures.js PICTURES. The lettering is
in this computer's fonts. A picture can be redrawn in a paint program instead, but the next bake paints it over: take its painter out first.
  python3 tools/bake/pictures.py         about 10 s; look at the pictures, then commit them
"""
import asyncio, base64, os, shutil, subprocess, sys, tempfile, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'test'))
from smoke import ROOT, CDP, free_port, start_server, launch_chrome  # noqa: E402
import websockets  # noqa: E402

OUT = os.path.join(ROOT, 'assets', 'pictures')
START = """(async () => {
  const { ALL } = await import('/tools/bake/pictures/index.js'), { PICTURES } = await import('/src/pictures.js'), P = ALL();
  const a = Object.keys(P).sort().join(), b = [...PICTURES].sort().join(); if (a !== b) throw new Error(`painted ${a}; the game asks for ${b}`);
  window.store = async (name) => {
    const c = P[name], blob = await new Promise((r) => c.toBlob(r, 'image/webp', 1)); if (blob.type !== 'image/webp') throw new Error('no WebP in this browser');
    const q = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), e = new OffscreenCanvas(c.width, c.height).getContext('2d'); e.drawImage(q, 0, 0);
    const x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, y = e.getImageData(0, 0, c.width, c.height).data; let bad = 0; for (let i = 0; i < x.length; i++) if (x[i] !== y[i] && x[i | 3]) bad++;
    if (bad) throw new Error(`${name}: ${bad} of ${x.length} bytes not as painted once stored`);
    const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return [btoa(s), c.width, c.height]; };
  return PICTURES; })()"""


async def run(origin, ws_url):
    async with websockets.connect(ws_url, max_size=1 << 28) as ws:
        cdp = CDP(ws); await cdp.send('Runtime.enable'); await cdp.send('Page.enable')
        await cdp.send('Page.navigate', url=origin + 'tools/bake/pictures/index.html'); await cdp.wait_for("document.title === 'pictures' && document.readyState === 'complete'", 20, 'page')
        os.makedirs(OUT, exist_ok=True); names, total = await cdp.js(START), 0
        for n in names:
            v, w, h = await cdp.js(f'store("{n}")'); d = base64.b64decode(v); total += len(d); open(os.path.join(OUT, f'{n}.webp'), 'wb').write(d); print(f'{n}: {w} x {h}, {len(d) / 1024:.1f} KB', flush=True)
        for f in sorted(set(os.listdir(OUT)) - {f'{n}.webp' for n in names} - {'key.txt'}): print(f'not one of them any more: assets/pictures/{f}')
        print(f'{len(names)} pictures, {total / 1e6:.1f} MB')


def main():
    port, cdp_port = free_port(), free_port(); srv = start_server(port); profile = tempfile.mkdtemp(prefix='sky-pics-')
    proc, ws_url = launch_chrome(cdp_port, profile, '400,300', ['--disable-accelerated-2d-canvas'])
    try: asyncio.run(run(f'http://127.0.0.1:{port}/', ws_url))
    finally: proc.kill(); proc.wait(); srv.shutdown(); shutil.rmtree(profile, ignore_errors=True)
    subprocess.run(['node', '--import', os.path.join(ROOT, 'tools/test/node/setup.mjs'), os.path.join(ROOT, 'tools/test/storedpics.js'), 'key'], check=True, cwd=ROOT)


if __name__ == '__main__': main()
