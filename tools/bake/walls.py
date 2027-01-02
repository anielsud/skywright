#!/usr/bin/env python3
"""The building walls' pictures, painted once here and stored without loss, so that the game loads them finished (src/buildings.js buildingAtlas):

  assets/walls/<quality>-colour.webp   colour; where its alpha is 0, a hole (railings, frames)
  assets/walls/<quality>-masks.webp    window, tint, roughness
  assets/walls/lean-<set>.ktx2         what the near walls are drawn with, a layer a kind of wall, finished (kern/atlas.cpp) and compressed as the graphics chip holds it (gfx/photo): sets low, medium,
                                       high (Ultra's too), twice as fine as the two above: src/gfx/walls.js LEAN
  assets/walls/lean-codes.bin          what goes with them, a set after another
  assets/walls/averages.bin            each cell's averages, a size after another
  assets/walls/key.txt                 what they were painted from (tools/test/wallpics.js: stale when that has changed)

The painter is tools/bake/walls/paint.js, its photographs beside it. The lettering is in this computer's fonts.
  python3 tools/bake/walls.py [--lean]   about 2 min (--lean: only the last two); look at the pictures, then commit them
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
    const a = P.paintAtlas(px, photos), out = { avg: await b64(new Blob([a.avg])) }, lean = name.startsWith('lean-');
    for (const [k, c] of [['colour', a.col], ['masks', a.dat], ['relief', a.nrm]]) {
      if (k === 'relief' && (!lean || name === 'lean-low')) continue; /* (the relief is baked into the layers) */
      const blob = await new Promise((r) => c.toBlob(r, 'image/webp', 1)); if (blob.type !== 'image/webp') throw new Error('no WebP in this browser');
      const n = c.width, q = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), e = new OffscreenCanvas(n, n).getContext('2d'); e.drawImage(q, 0, 0);
      const x = c.getContext('2d').getImageData(0, 0, n, n).data, y = e.getImageData(0, 0, n, n).data; let bad = 0; for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) bad++;
      if (bad) throw new Error(`${name} ${k}: ${bad} of ${x.length} bytes not as painted once stored`); out[k] = await b64(blob);
    } return out; };
  return B.WALLS; })()"""


LEAN = [(256, 'low'), (384, 'medium'), (512, 'high')]  # (a cell's texels painted, its gutters too; src/gfx/walls.js LEAN has what is left of them)


async def run(origin, ws_url, tmp, whole):
    async with websockets.connect(ws_url, max_size=1 << 28) as ws:
        cdp = CDP(ws); await cdp.send('Runtime.enable'); await cdp.send('Page.enable')
        await cdp.send('Page.navigate', url=origin + 'tools/bake/walls/index.html'); await cdp.wait_for("document.title === 'walls' && document.readyState === 'complete'", 20, 'page')
        avg = b''; os.makedirs(OUT, exist_ok=True); W = await cdp.js(START)
        for px, name in (W if whole else []) + [[px, 'lean-' + n] for px, n in LEAN]:
            t = time.time(); r = await cdp.js(f'paint({px}, "{name}")', timeout=120); a = base64.b64decode(r.pop('avg')); lean = name.startswith('lean-'); avg += b'' if lean else a; kb = []
            for k, v in r.items():
                d = base64.b64decode(v); open(os.path.join(tmp if lean else OUT, f'{name}-{k}.webp'), 'wb').write(d); kb.append(f'{k} {len(d) // 1024} KB')
            print(f'{name}: {", ".join(kb)}; {time.time() - t:.1f} s', flush=True)
        if whole: open(os.path.join(OUT, 'averages.bin'), 'wb').write(avg)


def main():
    port, cdp_port = free_port(), free_port(); srv = start_server(port); profile = tempfile.mkdtemp(prefix='sky-walls-')
    proc, ws_url = launch_chrome(cdp_port, profile, '400,300', ['--disable-accelerated-2d-canvas'])
    try: asyncio.run(run(f'http://127.0.0.1:{port}/', ws_url, profile, '--lean' not in sys.argv))
    finally: proc.kill(); proc.wait(); srv.shutdown()
    subprocess.run(['node', '--import', os.path.join(ROOT, 'tools/test/node/setup.mjs'), os.path.join(ROOT, 'tools/test/wallpics.js'), 'key'], check=True, cwd=ROOT)
    from PIL import Image, ImageOps
    for f in sorted(os.listdir(profile)):
        if f.startswith('lean-') and f.endswith('.webp'): open(os.path.join(profile, f[:-5] + '.raw'), 'wb').write(ImageOps.flip(Image.open(os.path.join(profile, f)).convert('RGBA')).tobytes())  # (its bottom row first)
    subprocess.run(['bash', os.path.join(ROOT, 'gfx/build/06_photo.sh'), 'encoder'], check=True)
    subprocess.run(['node', '--import', os.path.join(ROOT, 'tools/test/node/setup.mjs'), os.path.join(ROOT, 'tools/bake/leanwalls.mjs'), profile], check=True, cwd=ROOT); shutil.rmtree(profile, ignore_errors=True)


if __name__ == '__main__': main()
