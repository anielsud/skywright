#!/usr/bin/env python3
"""The city by day and at low sun, Classic against New (#642 low sun): pictures and deterministic numbers of the walls, roofs
and streets at fixed poses and hours, per tier, from the same camera in each renderer.

  python3 tools/gfx/lowsun.py shoot --out DIR --configs classic:classic:,before:new:.cache/before/,after:new: --tier medium
  python3 tools/gfx/lowsun.py stats --out DIR --tier medium --labels classic,before,after
  python3 tools/gfx/lowsun.py sheet --out DIR --tier medium --labels classic,before,after

shoot: per config (label:renderer:root, root a copy of the game served under the origin) and map, one game start (resolution
1x, Smooth edges on, as the game's defaults above Low); per hour (TIMES, in order) and pose (POSES: Midtown from the air along
and across the avenues, the harbour skyline, a street canyon, Brooklyn's brick rows; a Lauterbrunnen town view) the camera
placed (tools/gfx/lowsun.js pose: the vehicle out of the shot, Classic's shadow box 25 m in front of the camera, where a
flying vehicle is), the world streamed, the clock set (tools/test/parity_all.py settle_time; the buildings' lights for it,
lowsun.js focus) and a frame taken. Classic also renders, once a pose, the ID mask (lowsun.js mask: facade code, class, normal's bearing) and, above Low, each hour a twin frame with its
sun's shadows at strength 0 (three's light.shadow.intensity): the pixels darker with them are in Classic's shadow.
stats: per pose and hour, on Classic's mask (so the same pixels in every renderer): walls split by the face's bearing to the
sun (sunlit: the horizontal normal's dot with the sun's horizontal direction > 0.35, grazing, away: < -0.35) and, above Low, by
whether the pixel is in Classic's shadow; roofs; streets (up-facing ground that is not a building); the sky just over the
skyline (the haze). For each: mean luma (sRGB 0-255, Rec. 709), mean hue (degrees, chroma-weighted) and saturation (HSV, 0-1);
the sunlit / away luma ratio; brick (homes' codes) and glass (coated-glass codes) saturation. Writes DIR/<tier>/stats.json
and prints a table.
sheet: contact sheets per pose (rows the labels, columns the hours).
"""
import argparse, asyncio, base64, json, math, os, shutil, sys, tempfile, time
import websockets
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'test'))
from smoke import free_port, start_server, launch_chrome, CDP  # noqa: E402
from goto import start_flight, place_pose, stream_round, S  # noqa: E402
from parity_all import settle_time  # noqa: E402

POSES = {
    'nyc': [
        ('air', {'cam': [-5899.9, 162.2, 8052.9], 'heading': -4.3, 'pitch': 14}),   # (#723's sheet: Midtown from the air)
        ('air_x', {'cam': [-5899.9, 162.2, 8052.9], 'heading': 85.7, 'pitch': 14}),  # (the same, across)
        ('harbour', {'ll': [40.6905, -74.0255], 'to': [40.7100, -74.0080], 'agl': 220, 'pitch': 6}),
        ('canyon', {'at': [-5906.0, 7920.0], 'dist': 40, 'elev': 4, 'heading': 29}),
        ('brown', {'ll': [40.6890, -73.9790], 'to': [40.6880, -73.9770], 'agl': 3, 'pitch': 2}),  # (Brooklyn's brick rows)
    ],
    'lauterbrunnen': [('town', {'at': [-1560.0, 790.0], 'dist': 260, 'elev': 14, 'heading': 300})],
}
TIMES = [7.6, 12.0, 17.2, 18.5, 22.0]
SHADE_D = 4.0  # (luma: a pixel this much darker with Classic's shadows than without is in shadow)


async def launch(cdp, origin, root, renderer, tier):
    await cdp.send('Page.navigate', url=origin + '/icon.svg')
    await cdp.wait_for("document.readyState === 'complete'", 30, 'origin')
    await cdp.js(f"""(() => {{ const k = 'skywright.settings', s = JSON.parse(localStorage.getItem(k) || '{{}}');
        Object.assign(s, {{ renderer: {json.dumps(renderer)}, quality: {json.dumps(tier)}, resolution: '1', smoothEdges: true, pacing: 'off', analytics: false }}); delete s.rendererFellBack; s.v = Math.max(3, s.v || 0);
        localStorage.setItem(k, JSON.stringify(s)); return 1; }})()""")
    await cdp.send('Page.navigate', url=origin + '/' + root)


async def shot(cdp, path):
    await cdp.js('(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r)); return 1; })()', timeout=60)
    r = await cdp.send('Page.captureScreenshot', format='png', _timeout=60)
    open(path, 'wb').write(base64.b64decode(r['data']))


async def shoot(a):
    cfgs = [c.split(':') for c in a.configs.split(',')]
    od = os.path.join(a.out, a.tier); os.makedirs(os.path.join(od, 'masks'), exist_ok=True)
    port = free_port(); srv = start_server(port); origin = f'http://127.0.0.1:{port}'
    profile = tempfile.mkdtemp(prefix='lowsun-'); proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
    suns = {}
    try:
        async with websockets.connect(ws_url, max_size=2 ** 30, ping_interval=None) as ws:
            cdp = CDP(ws); await cdp.send('Runtime.enable'); await cdp.send('Page.enable')
            def onlog(m, p):
                if m == 'Runtime.exceptionThrown': print('exception', p.get('exceptionDetails', {}).get('exception', {}).get('description', '')[:400], flush=True)
            cdp.handlers.append(onlog)
            await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=open(os.path.join(HERE, 'lowsun.js')).read())
            for label, renderer, root in cfgs:
                os.makedirs(os.path.join(od, label), exist_ok=True)
                for loc in a.maps.split(','):
                    t1 = time.time()
                    await launch(cdp, origin, root, renderer, a.tier)
                    await start_flight(cdp, loc, a.tier, 12, 'clear', None, 'runway')
                    if renderer == 'new': await cdp.js(f'{S}.gfx.core.ready.then(() => 1)', timeout=120)
                    got = await cdp.js(f'{S}.gfx.renderer'); assert got == renderer, got
                    print(f'{label}: {got} at {loc} ({a.tier}) after {time.time() - t1:.0f} s', flush=True)
                    if a.prejs: print(' prejs', await cdp.js(open(a.prejs).read(), timeout=60), flush=True)
                    # (the hours outside, in order: a pose's streaming steps the towns, which set the buildings' lights for the
                    # clock as it is; lowsun.js focus sets them again after the clock is set)
                    hours = sorted(float(t) for t in a.times.split(','))
                    for hi, hh in enumerate(hours):
                        for name, p in POSES[loc]:
                            if a.only and f'{loc}_{name}' not in a.only.split(','): continue
                            r = await cdp.js(f'window.__ls.pose({json.dumps(p)})'); r['name'] = name
                            await place_pose(cdp, r); await cdp.js('window.__ls.focus()')
                            await stream_round(cdp, r, False, a.wait if hi == 0 else 2, True)
                            t0 = time.time()
                            while time.time() - t0 < 240:  # (the city all in at this pose, as nightlook.py waits: its tall groups, skyline, World.later)
                                tl = await cdp.js("(async () => { const D = await import(new URL('src/gfxDiag.js', location.href).href); const c = D.cityLoaded(window.__sky.F); return c.loaded && !c.low_q; })()")
                                if tl: break
                                await stream_round(cdp, r, False, 2, True)
                            await cdp.js('window.__ls.hide()')
                            if hi == 0 and renderer == 'classic' and not a.nomask:
                                m = await cdp.js('window.__ls.mask()', timeout=120)
                                open(os.path.join(od, 'masks', f'{loc}_{name}.u8'), 'wb').write(base64.b64decode(m['b64']))
                                json.dump([m['W'], m['H'], m['codes']], open(os.path.join(od, 'masks', f'{loc}_{name}.json'), 'w'))
                            await settle_time(cdp, hh); await cdp.js('window.__ls.focus()')
                            suns[f'{loc}_{hh:g}'] = await cdp.js('window.__ls.sun()')
                            base = os.path.join(od, label, f'{loc}_{name}_{hh:g}')
                            await shot(cdp, base + '.png')
                            if renderer == 'classic' and a.tier != 'low':
                                await cdp.js('window.__ls.shadow(0)'); await shot(cdp, base + '_ns.png'); await cdp.js('window.__ls.shadow(1)')
                            print(f'  {label} {loc} {name} {hh:g}', flush=True)
    finally:
        proc.kill(); proc.wait(); srv.shutdown(); shutil.rmtree(profile, ignore_errors=True)
    sp = os.path.join(od, 'suns.json'); old = json.load(open(sp)) if os.path.exists(sp) else {}
    old.update(suns); json.dump(old, open(sp, 'w'), indent=1)


def load(path):
    import numpy as np
    from PIL import Image
    return np.asarray(Image.open(path).convert('RGB')).astype(np.float32)


def stats(a):
    import numpy as np
    od = os.path.join(a.out, a.tier); suns = json.load(open(os.path.join(od, 'suns.json')))
    labs = a.labels.split(','); out, rows = {}, []
    lu = lambda x: 0.2126 * x[..., 0] + 0.7152 * x[..., 1] + 0.0722 * x[..., 2]
    def desc(im, L, sel):
        n = int(sel.sum())
        if n < 150: return None
        px = im[sel] / 255.0; mx, mn = px.max(1), px.min(1); c = mx - mn
        r, g, b = px[:, 0], px[:, 1], px[:, 2]
        hx = np.where(mx == r, ((g - b) / np.maximum(c, 1e-6)) % 6, np.where(mx == g, (b - r) / np.maximum(c, 1e-6) + 2, (r - g) / np.maximum(c, 1e-6) + 4)) * 60
        hw = c + 1e-6; hr = np.deg2rad(hx)
        hue = math.degrees(math.atan2((np.sin(hr) * hw).sum(), (np.cos(hr) * hw).sum())) % 360
        return {'n': n, 'luma': float(L[sel].mean()), 'hue': hue, 'sat': float((c / np.maximum(mx, 1e-6)).mean()), 'rgb': [round(float(v) * 255, 1) for v in px.mean(0)]}
    for loc, poses in POSES.items():
        for name, _ in poses:
            mp = os.path.join(od, 'masks', f'{loc}_{name}.u8')
            if not os.path.exists(mp): continue
            W, H, codes = json.load(open(mp[:-3] + '.json'))
            ID = np.frombuffer(open(mp, 'rb').read(), np.uint8).reshape(H, W, 3)
            cls, code = ID[..., 1], ID[..., 0]
            nc = len(codes) // 8; cz = np.array([codes[(nc + c) * 4 + 2] for c in range(nc)] + [-1] * (256 - nc))
            kz = cz[code]
            ang = (ID[..., 2].astype(np.float32) / 255.0 - 0.5) * 2 * math.pi; nx, nz = np.cos(ang), np.sin(ang)
            wall, roof, street = cls == 255, cls == 200, cls == 100
            brick = wall & (kz > -0.5) & (kz < 0.5) & (code != 11) & (code != 39); glass = wall & (kz > 3.5)
            sky = cls == 0; cols = np.argmax(~sky, axis=0); hz = np.zeros_like(sky)
            for x in range(0, W):
                y1 = cols[x]
                if y1 > 40: hz[max(0, y1 - 30):y1 - 4, x] = True
            for hh in [float(t) for t in a.times.split(',')]:
                sn = suns.get(f'{loc}_{hh:g}')
                if not sn: continue
                d = sn['dir']; hl = math.hypot(d[0], d[2]) or 1; dot = (nx * d[0] + nz * d[2]) / hl
                orient = {'sunlit': wall & (dot > 0.35), 'grazing': wall & (np.abs(dot) <= 0.35), 'away': wall & (dot < -0.35)}
                shf = None
                cf = os.path.join(od, 'classic', f'{loc}_{name}_{hh:g}.png')
                if os.path.exists(cf[:-4] + '_ns.png'):
                    shf = (lu(load(cf[:-4] + '_ns.png')) - lu(load(cf))) > SHADE_D
                for lab in labs:
                    f = os.path.join(od, lab, f'{loc}_{name}_{hh:g}.png')
                    if not os.path.exists(f): continue
                    im = load(f)
                    if im.shape[:2] != (H, W): continue
                    L = lu(im)
                    d0 = {'wall': desc(im, L, wall), 'roof': desc(im, L, roof), 'street': desc(im, L, street), 'haze': desc(im, L, hz), 'brick': desc(im, L, brick), 'glass': desc(im, L, glass)}
                    for k, s in orient.items():
                        d0[k] = desc(im, L, s)
                        if shf is not None: d0[k + '_lit'] = desc(im, L, s & ~shf); d0[k + '_shd'] = desc(im, L, s & shf)
                    if shf is not None: d0['street_shd'] = desc(im, L, street & shf); d0['street_lit'] = desc(im, L, street & ~shf); d0['shd_share_wall'] = float((wall & shf).sum() / max(wall.sum(), 1))
                    out[f'{lab}/{loc}_{name}_{hh:g}'] = d0
                    g = lambda k, f='luma': (d0.get(k) or {}).get(f, float('nan'))
                    ratio = g('sunlit') / g('away') if d0.get('away') and d0.get('sunlit') else float('nan')
                    rows.append((f'{loc}_{name}', hh, lab, g('sunlit'), g('grazing'), g('away'), ratio, g('sunlit_shd'), g('away_shd'), g('roof'), g('street'), g('street_shd'), g('wall', 'hue'), g('brick', 'sat'), g('glass', 'sat'), g('glass'), (d0.get('haze') or {}).get('rgb')))
    json.dump(out, open(os.path.join(od, 'stats.json'), 'w'), indent=1)
    hdr = '| pose | h | renderer | wall sunlit | grazing | away | sunlit:away | sunlit in shd | away in shd | roof | street | street in shd | wall hue | brick sat | glass sat | glass luma | haze rgb |'
    print(hdr); print('|' + '---|' * (hdr.count('|') - 1))
    rows.sort(key=lambda r: (r[0], r[1], labs.index(r[2])))
    f = lambda v, k=0: '-' if v != v else f'{v:.{k}f}'
    for r in rows:
        print(f'| {r[0]} | {r[1]:g} | {r[2]} | {f(r[3])} | {f(r[4])} | {f(r[5])} | {f(r[6], 2)} | {f(r[7])} | {f(r[8])} | {f(r[9])} | {f(r[10])} | {f(r[11])} | {f(r[12])} | {f(r[13], 2)} | {f(r[14], 2)} | {f(r[15])} | {",".join(str(round(v)) for v in r[16]) if r[16] else "-"} |')


def sheet(a):
    from PIL import Image, ImageDraw
    od = os.path.join(a.out, a.tier); labs = a.labels.split(','); sd = os.path.join(od, 'sheets'); os.makedirs(sd, exist_ok=True)
    times = [float(t) for t in a.times.split(',')]
    for loc, poses in POSES.items():
        for name, _ in poses:
            ims = [[os.path.join(od, l, f'{loc}_{name}_{t:g}.png') for t in times] for l in labs]
            if not any(os.path.exists(p) for r in ims for p in r): continue
            w, h = 640, 360
            sh = Image.new('RGB', (w * len(times), (h + 18) * len(labs)), (20, 20, 20)); dr = ImageDraw.Draw(sh)
            for i, r in enumerate(ims):
                for j, p in enumerate(r):
                    if os.path.exists(p): sh.paste(Image.open(p).convert('RGB').resize((w, h), Image.LANCZOS), (j * w, i * (h + 18) + 18))
                    dr.text((j * w + 4, i * (h + 18) + 3), f'{labs[i]} {a.tier}  {loc} {name} {times[j]:g} h', fill=(255, 255, 255))
            sh.save(os.path.join(sd, f'{loc}_{name}.png'))
    print('sheets in', sd)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('cmd', choices=['shoot', 'stats', 'sheet'])
    ap.add_argument('--out', required=True); ap.add_argument('--tier', default='medium')
    ap.add_argument('--configs', default='classic:classic:,new:new:'); ap.add_argument('--labels', default='classic,new')
    ap.add_argument('--maps', default='nyc,lauterbrunnen'); ap.add_argument('--times', default=','.join(f'{t:g}' for t in TIMES))
    ap.add_argument('--size', default='1280x720'); ap.add_argument('--wait', type=float, default=6)
    ap.add_argument('--only', default=''); ap.add_argument('--nomask', action='store_true'); ap.add_argument('--prejs', default='')
    a = ap.parse_args()
    {'shoot': lambda: asyncio.run(shoot(a)), 'stats': lambda: stats(a), 'sheet': lambda: sheet(a)}[a.cmd]()
