#!/usr/bin/env python3
"""The real places' aerial photographs, stored as the graphics chip holds them (src/photos.js, whose PHOTOS says the sizes and blocks):

  assets/real/<id>/hi-8k.ktx2, hi-4k, hi-2k     the detailed photo as the game shows it: hi.jpg with the ground map's streets and the airport's
                                                infield painted in, taken from the game itself. A size a file, 2k with all the smaller levels
  assets/real/<id>/far-4k.ktx2, far-2k          far.jpg
  assets/real/<id>/hi-2k.jpg                    the photo 2048 across, for what the page reads of it (the Grand Canyon's is its own bake's)

  python3 tools/bake/photos.py [--all] [place ...]     the places whose files aren't of today's photos (tools/test/photos.js key), or --all
                                                       (about 10 minutes for all four, most of it the canyon; needs gfx/build's Filament source: the encoder is made of it)

After a new hi.jpg, far.jpg, ground map, or New York squares: run it, look at the place, commit the files.
"""
import asyncio, base64, json, os, shutil, subprocess, sys, tempfile, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'test'))
from smoke import ROOT, CDP, free_port, start_server, launch_chrome  # noqa: E402
from launch import launch  # noqa: E402
from goto import start_flight  # noqa: E402
import websockets  # noqa: E402

ENCODER = os.path.join(ROOT, '.cache', 'photo', 'photo_encode')
# a picture's rows as text: which: hi, far (as they go to the chip at Ultra), page (the 2048 the page reads)
ROWS = """((which, y, n) => { const D = window.__sky.F.world.real, P = (window.__photo ||= {}); let c = P[which];
  if (!c) { const im = which === 'page' ? null : D.tex[which].image, s = which === 'page' ? D.hiPx.n : im.width; c = P[which] = new OffscreenCanvas(s, s); const g = c.getContext('2d', { willReadFrequently: true, alpha: false });
    if (im) g.drawImage(im, 0, 0); else g.putImageData(new ImageData(new Uint8ClampedArray(D.hiPx.d), s, s), 0, 0); }
  if (!n) return c.width; const d = c.getContext('2d').getImageData(0, y, c.width, n).data, u = new Uint8Array(d.length / 4 * 3); for (let i = 0, k = 0; i < d.length; i += 4) { u[k++] = d[i]; u[k++] = d[i + 1]; u[k++] = d[i + 2]; }
  let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); })"""


async def picture(cdp, which):
    n = await cdp.js(f"{ROWS}('{which}', 0, 0)", timeout=60); out = bytearray()
    for y in range(0, n, 256): out += base64.b64decode(await cdp.js(f"{ROWS}('{which}', {y}, 256)", timeout=60))
    assert len(out) == n * n * 3; return n, bytes(out)


async def run(origin, ws_url, jobs, tmp):
    async with websockets.connect(ws_url, max_size=1 << 28) as ws:
        cdp = CDP(ws); await cdp.send('Runtime.enable'); await cdp.send('Page.enable')
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', source='globalThis.SKY_PHOTOS = false;')
        for pid, j in jobs.items():
            t = time.time(); d = os.path.join(ROOT, 'assets', 'real', pid); await launch(cdp, origin, 'ultra'); await start_flight(cdp, pid, 'ultra', 12, 'clear', None)
            pics = {w: await picture(cdp, w) for w in (['hi', 'far'] + ([] if pid == 'canyon' else ['page']))}
            await cdp.send('Page.navigate', url='about:blank'); print(f'{pid}: painted in {time.time() - t:.0f} s', flush=True)
            for f in os.listdir(d):
                if f.endswith('.ktx2'): os.remove(os.path.join(d, f))
            for w in ('hi', 'far'):
                n, px = pics[w]; assert n == j[w] * 1024, f'{pid} {w}: {n} across, src/photos.js says {j[w]}k'
                raw = os.path.join(tmp, 'picture'); open(raw, 'wb').write(px); t = time.time()
                subprocess.run([ENCODER, raw, str(n), str(j['block']), '2048', j['key'], os.path.join(d, w)], check=True); print(f'  {time.time() - t:.0f} s', flush=True)
            if 'page' in pics:
                from PIL import Image
                n, px = pics['page']; Image.frombytes('RGB', (n, n), px).save(os.path.join(d, 'hi-2k.jpg'), quality=90, optimize=True)


def main():
    args = sys.argv[1:]; subprocess.run(['bash', os.path.join(ROOT, 'gfx/build/06_photo.sh'), 'encoder'], check=True)
    jobs = json.loads(subprocess.run(['node', '--import', os.path.join(ROOT, 'tools/test/node/setup.mjs'), os.path.join(ROOT, 'tools/test/photos.js'), 'key'], check=True, cwd=ROOT, capture_output=True, text=True).stdout.strip().split('\n')[-1])
    names = [a for a in args if not a.startswith('--')] or list(jobs); bad = [n for n in names if n not in jobs]
    if bad: sys.exit(f"no place {', '.join(bad)} ({', '.join(jobs)})")
    jobs = {p: jobs[p] for p in names if '--all' in args or jobs[p]['stale']}
    if not jobs: print('every place is of today’s photos'); return
    port, cdp_port = free_port(), free_port(); srv = start_server(port); tmp = tempfile.mkdtemp(prefix='sky-photos-')
    proc, ws_url = launch_chrome(cdp_port, tmp + '/chrome', '800,600', ['--disable-accelerated-2d-canvas'])
    try: asyncio.run(run(f'http://127.0.0.1:{port}', ws_url, jobs, tmp))
    finally: proc.kill(); proc.wait(); srv.shutdown(); shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__': main()
