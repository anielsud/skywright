#!/usr/bin/env python3
"""The facade codes on screen at the renderer diagnostics' poses (#642 facade composed): which codes the merged walls
show, how much of the screen each holds, and which part of the composed path each composed pixel takes. Deterministic
(no timings).

  python3 tools/gfx/facade_codes.py --out DIR [--size 1920x1021] [--poses A,B] [--route-times C=6,D=45] [--settle 20]

The game in Classic at Low on the renderer comparison's flight (New York, noon, clear), held on the comparison route at
each pose as tools/gfx/fragcount.py holds it, after the tall groups are in. Per pose tools/gfx/facade_codes.js renders the
scene once more with an ID program on the merged walls (the composed path's decision, as building_low.mat makes it) and
counts pixels per code and per class; and cuts the merged walls' composed triangles at the composed path's boundaries
(the triangle growth of a build-side split). Classic and New build the same walls, so the shares hold for both.
Writes DIR/codes.json and prints the tables.
"""
import argparse, asyncio, json, os, shutil, sys, tempfile, time
from collections import defaultdict
import websockets
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(HERE, '..', 'test'))
import fragcount as FC  # noqa: E402
from smoke import free_port, start_server, launch_chrome, CDP  # noqa: E402

S = FC.S
CELL = {v: k for k, v in {'PLAIN': 0, 'WIN_GREEN': 1, 'WIN_BLUE': 2, 'WIN': 3, 'DOOR': 4, 'WOOD_WIN': 5, 'WOOD': 6, 'STONE_WIN': 7, 'ADOBE_WIN': 8, 'ADOBE': 9, 'ADOBE_DOOR': 10, 'APT': 11,
                          'WTANK': 12, 'GLASS': 13, 'BALCONY': 14, 'BOARDS': 15, 'METAL': 16, 'HANGAR_DOOR': 17, 'TILES': 18, 'SLATE': 19, 'SEAM': 20, 'GRAVEL': 21, 'SHINGLE': 22, 'BRICK': 23,
                          'DARKWOOD': 24, 'CONCRETE': 25, 'CHURCH_WIN': 26, 'GARAGE': 27, 'THATCH': 28, 'LOG': 29, 'STONE': 30, 'BRICK_WIN': 31, 'CLAP': 32, 'CLAP_WIN': 33, 'SHOPFRONT': 34,
                          'COBBLE': 35, 'PAVERS': 36, 'ASPHALT': 37, 'DARKTILE': 38, 'WIN_TALL': 39, 'FRAME': 40, 'LOUVRE': 41, 'ADOBE_WIN2': 42, 'SHOP_DOOR': 43, 'TIMBER_WIN': 44,
                          'MASONRY_WIN': 45, 'RAIL_WOOD': 46, 'RAIL_IRON': 47, 'LOG_WIN': 48, 'TRIM': 49, 'RUST': 50, 'MOTEL_DOOR': 51, 'RUST_DOOR': 52, 'CLAP_DOOR': 53, 'WOOD_DOOR': 54,
                          'MASONRY_DOOR': 55, 'ROOF_STONES': 56, 'ROOF_MEMBRANE': 57, 'SHOP3_N': 58, 'LIME': 59, 'LIME_WIN': 60, 'BROWN_WIN': 61, 'ROOF_TAR': 62, 'ROOF_GRAVEL': 63}.items()}


def cls_of(w):
    """A composed program's class from its words: what its ground floor is, band, top, flags"""
    up, gr, door, door2, gH, band, every, fl = w[0], w[1], w[2], w[3], w[4] / 20, w[5] / 80, w[6], w[7]
    top = w[15]
    if gH == 0 and band == 0 and door == 255 and door2 == 255 and not (fl & ~64): return 'upper + top' if top != up else 'trivial (= upper)'
    if fl & 2: return 'shopfront'
    if gr == 58: return 'glass lobby'
    if gr == 50: return 'rusticated base'
    return 'ground floor + door'


def desc(w):
    n = lambda c: CELL.get(c, c)
    fl = w[7]; f = [k for b, k in ((1, 'metric'), (2, 'shop'), (4, 'groundCol'), (8, 'bandCol'), (16, 'cornice'), (32, 'doorUp'), (64, 'flood')) if fl & b]
    return (f"{n(w[0])}/{n(w[1])} gH {w[4] / 20:g} band {w[5] / 80:g} {n(w[11])} door {n(w[2]) if w[2] != 255 else '-'} door2 {n(w[3]) if w[3] != 255 else '-'}"
            f"{' every ' + str(w[6]) if w[6] else ''} top {n(w[15])} {'+'.join(f)}")


async def run(a, origin, ws_url):
    async with websockets.connect(ws_url, max_size=2 ** 30) as ws:
        cdp = CDP(ws)
        await cdp.send('Page.enable'); await cdp.send('Runtime.enable')
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=open(os.path.join(HERE, 'fragcount.js')).read())
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=open(os.path.join(HERE, 'facade_codes.js')).read())
        await cdp.send('Page.navigate', url=origin + '/')
        await cdp.wait_for('window.__sky && window.__sky.settings', 120, 'boot')
        await cdp.js("""(() => { let s = {}; try { s = JSON.parse(localStorage.getItem('skywright.settings') || '{}') || {}; } catch {}
            Object.assign(s, { renderer: 'classic', quality: 'low', resolution: '1', smoothEdges: false, pacing: 'off', analytics: false, v: Math.max(3, s.v || 0) });
            localStorage.setItem('skywright.settings', JSON.stringify(s)); return 1; })()""")
        await cdp.send('Page.navigate', url=origin + '/')
        await cdp.wait_for("window.__sky && window.__sky.hangar && window.__sky.presets.length && !document.getElementById('splash')", 120, 'boot 2')
        await cdp.js(f"""(() => {{ Object.assign({S}.flightCfg, {json.dumps(FC.CFG)}); {S}.settings.quality = 'low';
            const d = {S}.presets.find((p) => {{ try {{ const x = {S}.analyze(p); return !x.car && !x.boat && !x.heli && !x.rocket && !x.bike; }} catch {{ return false; }} }}) || {S}.presets[0]; {S}.hangar.load(d); {S}.startFlight(); return d.name; }})()""")
        await cdp.wait_for(f'{S}.F && {S}.F.world', 240, 'the flight')
        await cdp.js(FC.SETUP.replace('if (!isNew) { const specs', 'if (false) { const specs'), timeout=120)  # (no Classic restriction: every layer occludes as in the game)
        await cdp.wait_for(f'{S}.F.t > 0.5 && !{S}.F.warm', 240, 'flying')
        t0 = time.time()
        while True:
            tl = await cdp.js(FC.TALL)
            if tl['loaded']: break
            if time.time() - t0 > 300: print('  tall groups still queued after 300 s', tl); break
            await asyncio.sleep(2)
        print(f'tall groups in after {time.time() - t0:.0f} s; settling {a.settle} s', flush=True)
        await asyncio.sleep(a.settle)
        out = []
        for p in a.poses.split(','):
            await cdp.js(f'window.__fcPose.t = {FC.POSES[p]}, 1'); await asyncio.sleep(5)
            m = await cdp.js('window.__facadeCodes({})', timeout=600); m['pose'] = p; m['t'] = FC.POSES[p]; out.append(m)
            print(f'  pose {p}: walls {m["wall"] / m["px"]:.3f} of the screen' + (f'; the cut failed: {m["cutErr"]}' if m.get('cutErr') else ''), flush=True)
        return out


def report(out):
    tot = defaultdict(float); words = {}
    for m in out:
        px = m['px']; per = {k: v for k, v in m['per'].items() if not k.startswith('k')}; words.update(m['words'])
        wall = m['wall']; comp = sum(v for k, v in per.items() if int(k) >= 64)
        print(f"\n=== pose {m['pose']} (t {m['t']} s)  canvas {m['canvas']}: merged walls {wall / px:.3f} of the screen, instanced pieces {m['inst'] / px:.3f}; composed {comp / max(1, wall):.3f} of the walls")
        pc = sum(v for c, v in zip(m['classes'], m['cls']) if c not in ('top shade', 'shop ground', 'cornice top'))
        print(f"  composed pixels the piece program would draw (all but shop ground, cornice, the shade under it): {pc / max(1, comp):.3f}; of all wall pixels {pc / max(1, wall):.3f}")
        print('  composed pixels by class of the path:', ', '.join(f'{c} {v / max(1, comp):.3f}' for c, v in zip(m['classes'], m['cls']) if v))
        t = m['tri']; print(f"  merged-wall triangles {t['all']}, composed {t['composed']}; cut at the bands {t['cutH']} ({t['cutH'] / max(1, t['composed']):.2f}x), and at the ground floor's bays {t['cut']} ({t['cut'] / max(1, t['composed']):.2f}x): all walls x{(t['all'] - t['composed'] + t['cut']) / max(1, t['all']):.2f} (counted on the walls whose arrays the page still holds: {m['walls'] - (t.get('wallsNoCpu') or 0)} of {m['walls']})")
        for k, v in sorted(per.items(), key=lambda x: -x[1])[:14]:
            c = int(k); w = m['words'].get(k) or m['words'].get(str(c))
            ks = m['per'].get('k' + k)
            print(f"  code {c:3d} {v / max(1, wall):6.3f} of walls  {cls_of(w) + ': ' + desc(w) if w else CELL.get(c, '')}" + (('  [' + ' '.join(f'{cl[:6]} {x / v:.2f}' for cl, x in zip(m['classes'], ks) if x) + ']') if ks else ''))
        for k, v in per.items(): tot[k] += v / max(1, wall) / len(out)
    print('\n=== mean over the poses (share of the merged walls on screen)')
    byc = defaultdict(float)
    for k, v in tot.items():
        c = int(k); byc['plain code' if c < 64 else cls_of(words.get(k) or words.get(str(c)))] += v
    for k, v in sorted(byc.items(), key=lambda x: -x[1]): print(f'  {k:24s} {v:.3f}')
    print(f'  distinct composed codes seen: {len([k for k in tot if int(k) >= 64])}')


async def main(a):
    port = free_port(); srv = start_server(port); origin = f'http://127.0.0.1:{port}'
    profile = tempfile.mkdtemp(prefix='facadecodes-'); os.makedirs(a.out, exist_ok=True)
    proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
    try:
        out = await run(a, origin, ws_url)
        json.dump(out, open(os.path.join(a.out, 'codes.json'), 'w')); report(out)
    finally:
        proc.kill(); proc.wait(); srv.shutdown(); shutil.rmtree(profile, ignore_errors=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', required=True); ap.add_argument('--size', default='1920x1021'); ap.add_argument('--settle', type=float, default=20)
    ap.add_argument('--poses', default='A,B,C,D'); ap.add_argument('--route-times', default='C=6,D=45')
    ap.add_argument('--report', help='print the tables of DIR/codes.json, no run')
    a = ap.parse_args()
    for kv in filter(None, a.route_times.split(',')): k, v = kv.split('='); FC.POSES[k] = float(v)
    if a.report: report(json.load(open(os.path.join(a.report, 'codes.json'))))
    else: asyncio.run(main(a))
