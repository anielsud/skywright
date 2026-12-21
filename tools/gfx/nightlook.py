#!/usr/bin/env python3
"""The city's night look, Classic against New (#642 night city): pictures and deterministic numbers of the walls at dusk and
night at fixed poses, from the same camera in both renderers.

  python3 tools/gfx/nightlook.py shoot --out DIR --label classic --mode classic [--maps nyc,lauterbrunnen,islands]
  python3 tools/gfx/nightlook.py shoot --out DIR --label new_before --mode new
  python3 tools/gfx/nightlook.py stats --out DIR --labels classic,new_before[,new_after]
  python3 tools/gfx/nightlook.py sheet --out DIR --labels classic,new_before,new_after

shoot: the game at Low (resolution 1x, Smooth edges off, pacing Off) on each map, started in the air at 22 h, clear. Poses
(POSES): New York's comparison route held at 20 s (A, from the air), 0.3 s (B, street level) and 40 s, a long view of the
skyline from the harbour, a Lauterbrunnen and a Bora Bora town view (the vehicle held level, the chase camera behind it).
At each pose and time (TIMES: dusk as the lights come on, 22 h, 2 h; noon at A and B) the clock is set (World.setTime) and
two frames are taken: as the game draws it, and with every window lamp out (buildings.js BLD_U.uLit x y z held at 0; the
floodlights and the street-lamp glow kept: tools/gfx/nightlook.js). Classic also renders the walls' mask once a pose
(nightlook.js mask): the same walls at the same camera in both renderers, so it masks New's frames too.
stats: per pose and time, on the wall pixels: lit windows (the frame brighter than its lamps-out twin by > LIT_D in luma),
the rest the unlit wall (its wall surface and dark panes); mean and percentiles of luma (sRGB 0-255, Rec. 709 weights), its
warmth (R - B) / (R + G + B) and chroma, the lit share of the wall, the lit pixels' warm / neutral / cool mix (by R / B), and
the contrast (median lit luma over median unlit wall luma). Writes DIR/stats.json and prints the table.
sheet: contact sheets (one per pose: rows the labels, columns the times) and zoomed crops (CROPS).
"""
import argparse, asyncio, base64, io, json, os, shutil, sys, tempfile, time
import websockets
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'test'))
from smoke import free_port, start_server, launch_chrome, CDP  # noqa: E402

S = 'window.__sky'
POSES = {
    'nyc': [('A', {'t': 20}), ('B', {'t': 0.3}), ('R40', {'t': 40}), ('harbour', {'ll': [40.6905, -74.0255], 'to': [40.7100, -74.0080], 'agl': 220})],
    'lauterbrunnen': [('town', {'town': 'Lauterbrunnen', 'back': 260, 'bearing': 180, 'agl': 70})],
    'islands': [('town', {'town': 'Vaitape', 'back': 320, 'bearing': 270, 'agl': 55})],
}
TIMES = [('dusk', 17.9), ('22h', 22.0), ('2h', 2.0)]
NOON = {'A', 'B'}
LIT_D = 10.0


async def shoot_map(a, cdp, loc):
    await cdp.js(f"""(() => {{ Object.assign({S}.flightCfg, {json.dumps({'location': loc, 'online': False, 'mode': 'free', 'start': 'air', 'time': 22, 'weather': 'clear', 'moon': 'real'})}); {S}.settings.quality = 'low';
        const d = {S}.presets.find((p) => {{ try {{ const x = {S}.analyze(p); return !x.car && !x.boat && !x.heli && !x.rocket && !x.bike; }} catch {{ return false; }} }}) || {S}.presets[0]; {S}.hangar.load(d); {S}.startFlight(); return d.name; }})()""")
    await cdp.wait_for(f'{S}.F && {S}.F.world', 240, 'the flight')
    info = await cdp.js('window.__nl.setup()', timeout=120)
    print(loc, info, flush=True)
    assert info['renderer'] == a.mode, info
    await cdp.wait_for(f'{S}.F.t > 0.5 && !{S}.F.warm', 300, 'flying')
    await cdp.js(f'{S}.F.world.setMoonAge(9), 1')  # (a fixed moon: the same night whatever the date)
    first = True
    for name, p in POSES[loc]:
        if a.only and f'{loc}_{name}' not in a.only.split(','): continue
        pi = await cdp.js(f'window.__nl.pose({json.dumps(p)})')
        await asyncio.sleep(a.settle if 't' in p and len(p) == 1 else a.at_settle)
        if first and loc == 'nyc':  # (the tall groups all in, as fragcount.py waits)
            t0 = time.time()
            while time.time() - t0 < 300:
                tl = await cdp.js("(async () => { const D = await import(new URL('src/gfxDiag.js', location.href).href); return D.cityLoaded(window.__sky.F); })()")
                if tl['loaded']: break
                await asyncio.sleep(2)
            await asyncio.sleep(5)
        first = False
        times = TIMES + ([('noon', 12.0)] if loc == 'nyc' and name in NOON else [])
        for tn, hh in times:
            if a.times and tn not in a.times.split(','): continue
            ti = await cdp.js(f'window.__nl.time({hh})')
            await asyncio.sleep(2.0)
            if a.lit: await cdp.js(f'window.__nl.lit = [{a.lit}], 1'); await asyncio.sleep(1.0)
            await shot(cdp, os.path.join(a.out, a.label, f'{loc}_{name}_{tn}.png'))
            if tn != 'noon':
                await cdp.js('window.__nl.lit = [0, 0, 0], 1'); await asyncio.sleep(1.0)
                await shot(cdp, os.path.join(a.out, a.label, f'{loc}_{name}_{tn}_off.png'))
                await cdp.js(f"window.__nl.lit = {'[' + a.lit + ']' if a.lit else 'null'}, 1")
            if a.mode == 'classic' and tn == '22h':
                m = await cdp.js('window.__nl.mask()', timeout=120)
                open(os.path.join(a.out, 'masks', f'{loc}_{name}.u8'), 'wb').write(base64.b64decode(m['b64']))
                json.dump([m['W'], m['H'], m['codes']], open(os.path.join(a.out, 'masks', f'{loc}_{name}.json'), 'w'))
            print(f'  {loc} {name} {tn} {pi} {ti}', flush=True)


async def shot(cdp, path):
    r = await cdp.send('Page.captureScreenshot', format='png', _timeout=60)
    open(path, 'wb').write(base64.b64decode(r['data']))


async def shoot(a):
    os.makedirs(os.path.join(a.out, a.label), exist_ok=True); os.makedirs(os.path.join(a.out, 'masks'), exist_ok=True)
    port = free_port(); srv = start_server(port); origin = f'http://127.0.0.1:{port}'
    profile = a.profile or tempfile.mkdtemp(prefix='nightlook-')
    proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
    try:
        async with websockets.connect(ws_url, max_size=2 ** 30) as ws:
            cdp = CDP(ws)
            await cdp.send('Page.enable'); await cdp.send('Runtime.enable')
            await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=open(os.path.join(HERE, 'nightlook.js')).read())
            for loc in a.maps.split(','):
                await cdp.send('Page.navigate', url=origin + '/')
                await cdp.wait_for('window.__sky && window.__sky.settings', 120, 'boot')
                await cdp.js(f"""(() => {{ let s = {{}}; try {{ s = JSON.parse(localStorage.getItem('skywright.settings') || '{{}}') || {{}}; }} catch {{}}
                    Object.assign(s, {{ renderer: '{a.mode}', quality: 'low', resolution: '1', smoothEdges: false, pacing: 'off', analytics: false, v: Math.max(3, s.v || 0) }});
                    localStorage.setItem('skywright.settings', JSON.stringify(s)); return 1; }})()""")
                await cdp.send('Page.navigate', url=origin + '/')
                await cdp.wait_for("window.__sky && window.__sky.hangar && window.__sky.presets.length && !document.getElementById('splash')", 120, 'boot 2')
                if a.mode == 'new': await cdp.js(f'{S}.gfx.core.ready.then(() => 1)', timeout=120)
                await shoot_map(a, cdp, loc)
    finally:
        proc.kill(); proc.wait(); srv.shutdown()
        if not a.profile: shutil.rmtree(profile, ignore_errors=True)


def load(path):
    import numpy as np
    from PIL import Image
    return np.asarray(Image.open(path).convert('RGB')).astype(np.float32)


def stats(a):
    import numpy as np
    out, rows = {}, []
    for lab in a.labels.split(','):
        for loc, poses in POSES.items():
            for name, _ in poses:
                mp = os.path.join(a.out, 'masks', f'{loc}_{name}.u8')
                if not os.path.exists(mp): continue
                mj = json.load(open(mp[:-3] + '.json'))
                if len(mj) < 3: continue
                W, H, codes = mj
                ID = np.frombuffer(open(mp, 'rb').read(), np.uint8).reshape(H, W, 3)
                mk = ID[..., 1] > 20
                mk[: int(0.2 * H), : int(0.1 * W)] = False; mk[: int(0.2 * H), int(0.86 * W):] = False  # (the canvas's own instruments: the attitude ball, the map)
                nc = len(codes) // 8; cz = np.array([codes[(nc + c) * 4 + 2] for c in range(nc)] + [-1] * (256 - nc))
                kz = cz[ID[..., 0]]; code = ID[..., 0]
                KINDS = {'home': (kz > -0.5) & (kz < 0.5) & (code != 11) & (code != 39), 'apt/tall': (code == 11) | (code == 39), 'shop': (kz > 0.5) & (kz < 1.5), 'glass': kz > 3.5}
                for tn, _ in TIMES:
                    f = os.path.join(a.out, lab, f'{loc}_{name}_{tn}.png')
                    if not os.path.exists(f): continue
                    im, off = load(f), load(f[:-4] + '_off.png')
                    if im.shape[:2] != mk.shape: continue
                    lu = lambda x: 0.2126 * x[..., 0] + 0.7152 * x[..., 1] + 0.0722 * x[..., 2]
                    L, L0 = lu(im), lu(off)
                    lit = mk & (L - L0 > LIT_D); un = mk & ~lit
                    def desc(sel):
                        if sel.sum() == 0: return None
                        px = im[sel]; l = L[sel]; s = px.sum(1) + 1e-3
                        return {'n': int(sel.sum()), 'mean': float(l.mean()), 'p10': float(np.percentile(l, 10)), 'p50': float(np.percentile(l, 50)), 'p90': float(np.percentile(l, 90)),
                                'warm': float(((px[:, 0] - px[:, 2]) / s).mean()), 'chroma': float((px.max(1) - px.min(1)).mean()), 'rgb': [float(x) for x in px.mean(0)]}
                    d = {'wall': int(mk.sum()), 'unlit': desc(un), 'lit': desc(lit), 'kinds': {}}
                    for kn, ks in KINDS.items():
                        ks = ks & mk & (ID[..., 1] > 200)
                        if ks.sum() < 200: continue
                        kl = ks & lit; e = {'px': int(ks.sum()), 'share': float(kl.sum() / ks.sum())}
                        if kl.sum() > 20:
                            px = im[kl]; rb = (px[:, 0] + 1) / (px[:, 2] + 1)
                            e.update({'mean': float(L[kl].mean()), 'warm': float((rb > 1.45).mean()), 'neutral': float(((rb > 1.12) & (rb <= 1.45)).mean()), 'cool': float((rb <= 1.12).mean())})
                        d['kinds'][kn] = e
                    if d['lit']:
                        px = im[lit]; rb = (px[:, 0] + 1) / (px[:, 2] + 1)
                        d['mix'] = {'warm': float((rb > 1.45).mean()), 'neutral': float(((rb > 1.12) & (rb <= 1.45)).mean()), 'cool': float((rb <= 1.12).mean())}
                        d['share'] = d['lit']['n'] / d['wall']
                        d['contrast'] = d['lit']['p50'] / max(d['unlit']['p50'], 1.0)
                    out[f'{lab}/{loc}_{name}_{tn}'] = d
                    u, li = d['unlit'] or {}, d['lit'] or {}
                    rows.append((lab, f'{loc}_{name}', tn, d['wall'] / mk.size, u.get('mean', 0), u.get('p10', 0), u.get('p50', 0), u.get('p90', 0), u.get('warm', 0), d.get('share', 0), li.get('mean', 0), li.get('p50', 0),
                                 d.get('mix', {}).get('warm', 0), d.get('mix', {}).get('neutral', 0), d.get('mix', {}).get('cool', 0), li.get('warm', 0), d.get('contrast', 0)))
    json.dump(out, open(os.path.join(a.out, 'stats.json'), 'w'), indent=1)
    print('per kind (pose time renderer: kind lit share, lit mean, warm/neutral/cool)')
    for k in sorted(out, key=lambda k: (k.split('/')[1], k.split('/')[0])):
        print(' ', k.split('/')[1], k.split('/')[0], '; '.join(f"{kn} {e['share']:.3f} {e.get('mean', 0):.0f} {e.get('warm', 0):.2f}/{e.get('neutral', 0):.2f}/{e.get('cool', 0):.2f}" for kn, e in out[k]['kinds'].items()))
    rows.sort(key=lambda r: (r[1], r[2], r[0]))
    hdr = '| pose | time | renderer | wall px | unlit mean | p10/p50/p90 | unlit warmth | lit share | lit mean | lit p50 | warm/neutral/cool | lit warmth | contrast |'
    print(hdr); print('|' + '---|' * (hdr.count('|') - 1))
    for r in rows:
        print(f'| {r[1]} | {r[2]} | {r[0]} | {r[3]:.2f} | {r[4]:.1f} | {r[5]:.0f}/{r[6]:.0f}/{r[7]:.0f} | {r[8]:+.3f} | {r[9]:.3f} | {r[10]:.0f} | {r[11]:.0f} | {r[12]:.2f}/{r[13]:.2f}/{r[14]:.2f} | {r[15]:+.3f} | {r[16]:.1f} |')


CROPS = [  # (name, picture, box: left, top, width, height as fractions)
    ('stone_tower_22h', 'nyc_A_22h.png', (0.16, 0.02, 0.26, 0.62)), ('stone_tower_dusk', 'nyc_A_dusk.png', (0.16, 0.02, 0.26, 0.62)),
    ('glass_tower_22h', 'nyc_R40_22h.png', (0.52, 0.18, 0.34, 0.62)), ('glass_street_22h', 'nyc_B_22h.png', (0.55, 0.2, 0.45, 0.8)),
    ('brick_street_dusk', 'nyc_R40_dusk.png', (0.0, 0.4, 0.5, 0.6)), ('brick_street_22h', 'nyc_R40_22h.png', (0.0, 0.4, 0.5, 0.6)),
    ('shop_street_22h', 'nyc_B_22h.png', (0.2, 0.55, 0.6, 0.45)), ('shop_street_2h', 'nyc_B_2h.png', (0.2, 0.55, 0.6, 0.45)),
    ('far_skyline_22h', 'nyc_harbour_22h.png', (0.28, 0.25, 0.5, 0.3)), ('far_skyline_dusk', 'nyc_harbour_dusk.png', (0.28, 0.25, 0.5, 0.3)),
    ('far_skyline_2h', 'nyc_harbour_2h.png', (0.28, 0.25, 0.5, 0.3)), ('far_uptown_22h', 'nyc_A_22h.png', (0.35, 0.28, 0.5, 0.35)),
    ('town_lauterbrunnen_22h', 'lauterbrunnen_town_22h.png', (0.15, 0.3, 0.7, 0.5)), ('town_bora_bora_22h', 'islands_town_22h.png', (0.1, 0.25, 0.8, 0.5)),
]


def sheet(a):
    from PIL import Image, ImageDraw
    labs = a.labels.split(',')
    sd = os.path.join(a.out, 'sheets'); os.makedirs(sd, exist_ok=True)
    for loc, poses in POSES.items():
        for name, _ in poses:
            times = [t for t, _ in TIMES] + (['noon'] if loc == 'nyc' and name in NOON else [])
            ims = [[os.path.join(a.out, l, f'{loc}_{name}_{t}.png') for t in times] for l in labs]
            if not any(os.path.exists(p) for r in ims for p in r): continue
            w, h = 640, 400
            sh = Image.new('RGB', (w * len(times), (h + 18) * len(labs)), (20, 20, 20)); dr = ImageDraw.Draw(sh)
            for i, r in enumerate(ims):
                for j, p in enumerate(r):
                    if os.path.exists(p): sh.paste(Image.open(p).convert('RGB').resize((w, h), Image.LANCZOS), (j * w, i * (h + 18) + 18))
                    dr.text((j * w + 4, i * (h + 18) + 3), f'{labs[i]}  {loc} {name} {times[j]}', fill=(255, 255, 255))
            sh.save(os.path.join(sd, f'{loc}_{name}.png'))
    for cn, pic, box in CROPS:
        row = []
        for l in labs:
            p = os.path.join(a.out, l, pic)
            if not os.path.exists(p): continue
            im = Image.open(p).convert('RGB'); W, H = im.size
            c = im.crop((int(box[0] * W), int(box[1] * H), int((box[0] + box[2]) * W), int((box[1] + box[3]) * H)))
            c = c.resize((c.width * 2, c.height * 2), Image.NEAREST); row.append((l, c))
        if not row: continue
        cw, ch = row[0][1].size
        sh = Image.new('RGB', (cw * len(row), ch + 18), (20, 20, 20)); dr = ImageDraw.Draw(sh)
        for i, (l, c) in enumerate(row): sh.paste(c, (i * cw, 18)); dr.text((i * cw + 4, 3), f'{l}  {cn}', fill=(255, 255, 255))
        sh.save(os.path.join(sd, f'crop_{cn}.png'))
    print('sheets in', sd)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('cmd', choices=['shoot', 'stats', 'sheet'])
    ap.add_argument('--out', required=True); ap.add_argument('--label'); ap.add_argument('--labels', default='classic,new_before')
    ap.add_argument('--mode', choices=['classic', 'new']); ap.add_argument('--maps', default='nyc,lauterbrunnen,islands')
    ap.add_argument('--size', default='1280x800'); ap.add_argument('--settle', type=float, default=6); ap.add_argument('--at-settle', type=float, default=15)
    ap.add_argument('--profile'); ap.add_argument('--only', default='', help='shoot only these poses (map_pose, comma separated)')
    ap.add_argument('--lit', default='', help="the lit frames' shares held: home,office,shop (a probe: e.g. 0,1,0 every office's share 1)")
    ap.add_argument('--times', default='', help='only these times (dusk,22h,2h,noon)')
    a = ap.parse_args()
    if a.cmd == 'shoot': asyncio.run(shoot(a))
    elif a.cmd == 'stats': stats(a)
    else: sheet(a)
