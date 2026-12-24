#!/usr/bin/env python3
"""The building walls' pictures, painted once here and stored without loss, so that the game loads them finished (src/buildings.js buildingAtlas):

  assets/walls/<quality>-colour.webp   colour; where its alpha is 0, a hole (railings, frames)
  assets/walls/<quality>-masks.webp    window, tint, roughness
  assets/walls/<quality>-relief.webp   which way the surface faces (not at Low, which doesn't use it)
  assets/walls/averages.bin            each cell's averages, a size after another
  assets/walls/key.txt                 what they were painted from (tools/test/wallpics.js: stale when that has changed)

The painter is tools/bake/walls/paint.js, its photographs beside it. The lettering is in this computer's fonts.
  python3 tools/bake/walls.py            about 10 s; look at the pictures, then commit them
"""
import asyncio, base64, os, shutil, subprocess, sys, tempfile, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'test'))
from smoke import ROOT, CDP, free_port, start_server, launch_chrome  # noqa: E402
import websockets  # noqa: E402

OUT = os.path.join(ROOT, 'assets', 'walls')
START = """(async () => {
  const P = await import('/tools/bake/walls/paint.js'), B = await import('/src/buildings.js');
  const photos = await Promise.all(P.PHOTOS.map(async (u) => { const im = new Image(); im.src = u; await im.decode(); return im; }));
  const b64 = async (blob) => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
  window.paint = async (px, name) => {
    const a = P.paintAtlas(px, photos), out = { avg: await b64(new Blob([a.avg])) };
    for (const [k, c] of [['colour', a.col], ['masks', a.dat], ['relief', a.nrm]]) {
      if (k === 'relief' && name === 'low') continue;
      const blob = await new Promise((r) => c.toBlob(r, 'image/webp', 1)); if (blob.type !== 'image/webp') throw new Error('no WebP in this browser');
      const n = c.width, q = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), e = new OffscreenCanvas(n, n).getContext('2d'); e.drawImage(q, 0, 0);
      const x = c.getContext('2d').getImageData(0, 0, n, n).data, y = e.getImageData(0, 0, n, n).data; let bad = 0; for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) bad++;
      if (bad) throw new Error(`${name} ${k}: ${bad} of ${x.length} bytes not as painted once stored`); out[k] = await b64(blob);
    } return out; };
  return B.WALLS; })()"""


async def run(origin, ws_url):
    async with websockets.connect(ws_url, max_size=1 << 28) as ws:
        cdp = CDP(ws); await cdp.send('Runtime.enable'); await cdp.send('Page.enable')
        await cdp.send('Page.navigate', url=origin + 'tools/bake/walls/index.html'); await cdp.wait_for("document.title === 'walls' && document.readyState === 'complete'", 20, 'page')
        avg = b''; os.makedirs(OUT, exist_ok=True)
        for px, name in await cdp.js(START):
            t = time.time(); r = await cdp.js(f'paint({px}, "{name}")'); avg += base64.b64decode(r.pop('avg')); kb = []
            for k, v in r.items():
                d = base64.b64decode(v); open(os.path.join(OUT, f'{name}-{k}.webp'), 'wb').write(d); kb.append(f'{k} {len(d) // 1024} KB')
            print(f'{name}: {", ".join(kb)}; {time.time() - t:.1f} s', flush=True)
        open(os.path.join(OUT, 'averages.bin'), 'wb').write(avg)


def main():
    port, cdp_port = free_port(), free_port(); srv = start_server(port); profile = tempfile.mkdtemp(prefix='sky-walls-')
    proc, ws_url = launch_chrome(cdp_port, profile, '400,300', ['--disable-accelerated-2d-canvas'])
    try: asyncio.run(run(f'http://127.0.0.1:{port}/', ws_url))
    finally: proc.kill(); proc.wait(); srv.shutdown(); shutil.rmtree(profile, ignore_errors=True)
    subprocess.run(['node', '--import', os.path.join(ROOT, 'tools/test/node/setup.mjs'), os.path.join(ROOT, 'tools/test/wallpics.js'), 'key'], check=True, cwd=ROOT)


if __name__ == '__main__': main()
