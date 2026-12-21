#!/usr/bin/env python3
"""Every stock vehicle in both renderers (#642 vehicle looks): the Vehicles window's picture (the studio: fixed key, fixed
camera) and the hangar at a fixed hour from three angles (front three-quarter, rear three-quarter from above, from the
crew's seat looking out and back along the frame), Classic against New, one warm game per renderer.

  python3 tools/gfx/vehicle_sweep.py --keep                    start the server and two Chromes (classic, new), boot both,
                                                               print the --attach value, stay up
  python3 tools/gfx/vehicle_sweep.py --attach C:N:HTTP --out DIR [--only Kestrel,Dragonfly] [--reload]
                                                               the sweep: DIR/<vehicle>_<view>_{classic,new}.png,
                                                               DIR/sweep.json (per view: mean |diff| / 255 and the share
                                                               of pixels over 16 / 255), DIR/sheet_*.png
  --reload: boot New again first (after a material bake); Classic stays as it is.
  --tag T: write New's pictures as <vehicle>_<view>_T.png (a before / after pair: --tag before, then --tag after).
"""
import argparse, asyncio, json, os, sys, tempfile, time, base64
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'test'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import free_port, start_server, launch_chrome  # noqa: E402
from hangar_shots import connect, boot, HELPERS  # noqa: E402

S = '__sky'
HOUR = 10
VIEWS = ['thumb', 'front', 'rear', 'seat']
SWEEP = r"""
window.__vs = {
  names() { return __sky.presets.map((p) => p.name); },
  // the hangar's camera for one view of the loaded design (false: no such view, e.g. no seat)
  async view(v) {
    const S = __sky, h = S.hangar, T = S.THREE, g = h.designGroup; g.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(g), c = box.getCenter(new T.Vector3()), r = Math.max(1, box.getSize(new T.Vector3()).length() / 2);
    document.getElementById('hangar-ui')?.style.setProperty('visibility', 'hidden');
    if (v === 'front' || v === 'rear') {
      const d = v === 'front' ? new T.Vector3(-0.8, 0.42, -0.95) : new T.Vector3(0.85, 0.75, 0.9);
      d.normalize(); const p = c.clone().addScaledVector(d, r * 1.45); __hs.look([p.x, p.y, p.z], [c.x, c.y, c.z]);
      await __hs.settle(8);
      /* (the vehicle's box on screen: the part of the picture the difference is measured over) */
      const cam = h.camera, W = innerWidth, H = innerHeight; let x0 = W, x1 = 0, y0 = H, y1 = 0;
      for (let i = 0; i < 8; i++) { const q = new T.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam);
        x0 = Math.min(x0, (q.x + 1) / 2 * W); x1 = Math.max(x1, (q.x + 1) / 2 * W); y0 = Math.min(y0, (1 - q.y) / 2 * H); y1 = Math.max(y1, (1 - q.y) / 2 * H); }
      return [Math.max(0, x0 | 0), Math.max(0, y0 | 0), Math.min(W, Math.ceil(x1)), Math.min(H, Math.ceil(y1))];
    } else if (v === 'seat') {
      let crew = null; g.traverse((o) => { if (!crew && o.name === 'crew') crew = o; }); if (!crew) return false;
      const cb = new T.Box3().setFromObject(crew); if (cb.isEmpty()) return false;
      const e = new T.Vector3((cb.min.x + cb.max.x) / 2, cb.min.y + (cb.max.y - cb.min.y) * 0.92, (cb.min.z + cb.max.z) / 2);
      /* (the seat: just above the first crew figure's head, looking left, down and back along the frame) */
      e.y += 0.12; const t = e.clone().add(new T.Vector3(-1, -0.35, 0.6)); __hs.look([e.x, e.y, e.z], [t.x, t.y, t.z]);
    }
    await __hs.settle(8); return [0, 0, innerWidth, innerHeight];
  },
  async thumb(name) { const T = await import('/src/thumbs.js'); const d = __sky.presets.find((p) => p.name === name); return T.renderThumb(d, { size: T.STOCK_SIZE, quality: 1 }); },
};
1
"""


def diff(a, b):
    from PIL import Image, ImageChops
    A, B = Image.open(a).convert('RGB'), Image.open(b).convert('RGB')
    if A.size != B.size:
        B = B.resize(A.size)
    d = ImageChops.difference(A, B).convert('L')
    h = d.histogram(); n = sum(h)
    return {'mean': round(sum(i * c for i, c in enumerate(h)) / n, 2), 'over16': round(100 * sum(h[17:]) / n, 2)}


async def run_one(cdp, name, out, r, tag):
    await cdp.js(f'__hs.load({json.dumps(name)})', timeout=180)
    await cdp.js(f'__hs.hour({HOUR})', timeout=120)
    got = {}
    for v in VIEWS:
        p = os.path.join(out, f'{slug(name)}_{v}_{tag}.png')
        if v == 'thumb':
            u = await cdp.js(f'__vs.thumb({json.dumps(name)})', timeout=120)
            if not u:
                continue
            open(p, 'wb').write(base64.b64decode(u.split(',', 1)[1]))
            from PIL import Image
            Image.open(p).save(p)  # (webp in a .png: written again as png)
        else:
            box = await cdp.js(f'__vs.view({json.dumps(v)})', timeout=120)
            if not box:
                continue
            await cdp.screenshot(p)
            from PIL import Image
            Image.open(p).crop(tuple(box)).save(p)  # (the vehicle's box only: the floor's sun patches are not the subject)
        got[v] = p
    return got


slug = lambda n: n.lower().replace(' ', '-')


def sheet(rows, path, label):
    from PIL import Image, ImageDraw
    cols = len(rows[0][1])
    W, H = 320, 200
    out = Image.new('RGB', (cols * (W + 6) + 6, len(rows) * (H + 18) + 24), (30, 30, 30))
    d = ImageDraw.Draw(out); d.text((6, 6), label, fill=(240, 240, 240))
    for k, (title, ims) in enumerate(rows):
        y = 24 + k * (H + 18); d.text((6, y), title, fill=(240, 240, 240))
        for j, p in enumerate(ims):
            if p and os.path.exists(p):
                im = Image.open(p).convert('RGB'); im.thumbnail((W, H)); out.paste(im, (6 + j * (W + 6), y + 14))
    out.save(path)


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--keep', action='store_true')
    ap.add_argument('--attach', default='')
    ap.add_argument('--out', default='')
    ap.add_argument('--only', default='')
    ap.add_argument('--reload', action='store_true')
    ap.add_argument('--tag', default='new')
    ap.add_argument('--size', default='960x600')
    ap.add_argument('--lean', default='', help='on|off: New draws vehicles with the lean family (vehicleLean.js LEAN.on) or today\'s programs')
    a = ap.parse_args()
    w, h = map(int, a.size.split('x'))
    if a.keep:
        http = free_port(); srv = start_server(http); procs = []; ports = []
        for r in ('classic', 'new'):
            cp = free_port(); prof = tempfile.mkdtemp(prefix=f'vsweep-{r}-')
            proc, _ = launch_chrome(cp, prof, f'{w},{h}'); procs.append(proc); ports.append(cp)
        cdps = [await connect(p) for p in ports]
        for cdp, r in zip(cdps, ('classic', 'new')):
            await cdp.send('Emulation.setDeviceMetricsOverride', width=w, height=h, deviceScaleFactor=1, mobile=False)
        await asyncio.gather(*[boot(c, f'http://127.0.0.1:{http}/', r, 'low') for c, r in zip(cdps, ('classic', 'new'))])
        print(f'KEPT: --attach {ports[0]}:{ports[1]}:{http} (pids {procs[0].pid} {procs[1].pid})', flush=True)
        try:
            while True:
                await asyncio.sleep(3600)
        finally:
            for p in procs:
                p.kill()
            srv.shutdown()
    cc, cn, http = map(int, a.attach.split(':'))
    os.makedirs(a.out, exist_ok=True)
    C, N = await connect(cc), await connect(cn)
    for cdp in (C, N):
        await cdp.send('Emulation.setDeviceMetricsOverride', width=w, height=h, deviceScaleFactor=1, mobile=False)
    if a.reload:
        await boot(N, f'http://127.0.0.1:{http}/', 'new', 'low')
    for cdp in (C, N):
        await cdp.js(HELPERS); await cdp.js(SWEEP)
    if a.lean:  # (#642 vehicle lean adopt: off is today's programs; a before / after pair in one warm game)
        await N.js(f"import('/src/gfx/layers/vehicleLean.js').then((m) => {{ m.LEAN.on = {'true' if a.lean == 'on' else 'false'}; return 1; }})")
    names = [n for n in a.only.split(',') if n] or await C.js('__vs.names()')
    jp = os.path.join(a.out, 'sweep.json')
    res = json.load(open(jp)) if os.path.exists(jp) else {}
    t0 = time.time()
    for name in names:
        gc, gn = await asyncio.gather(run_one(C, name, a.out, 'classic', 'classic'), run_one(N, name, a.out, 'new', a.tag))
        row = res.setdefault(name, {})
        for v in VIEWS:
            if v in gc and v in gn:
                row.setdefault(v, {})[a.tag] = diff(gc[v], gn[v])
        print(f'{time.time() - t0:6.0f} s  {name:24s} ' + '  '.join(f'{v} {row[v][a.tag]["mean"]:.1f}/{row[v][a.tag]["over16"]:.1f}%' for v in VIEWS if v in row and a.tag in row[v]), flush=True)
        json.dump(res, open(jp, 'w'), indent=1)
    errs = await N.js(f"(() => {{ const c = {S}.gfx.core; return c.errors.map((e) => e.code + ': ' + e.message).slice(0, 10); }})()")
    if errs:
        print('core errors:', errs)
    # contact sheets: per vehicle one row Classic | New (tag) for each view
    rows = []
    for name in names:
        for v in VIEWS:
            pc = os.path.join(a.out, f'{slug(name)}_{v}_classic.png')
            if os.path.exists(pc):
                rows.append((f'{name} {v}', [pc] + [os.path.join(a.out, f'{slug(name)}_{v}_{t}.png') for t in ('new', 'before', 'after') if os.path.exists(os.path.join(a.out, f'{slug(name)}_{v}_{t}.png'))]))
    for k in range(0, len(rows), 12):
        sheet(rows[k:k + 12], os.path.join(a.out, f'sheet_{k // 12 + 1:02d}.png'), 'Classic | New ...')


if __name__ == '__main__':
    asyncio.run(main())
