#!/usr/bin/env python3
"""Shaded fragments per family and per material, Classic against New, at the renderer diagnostics' poses (#642 G1).
Deterministic counts on this machine (no timings): what each renderer shades at the same pose.

  python3 tools/gfx/fragcount.py --out DIR [--modes new,classic] [--size 1920x1021] [--early] [--settle 20]

For each mode: the game at Low (resolution 1x, Smooth edges off, pacing Off), the renderer comparison's flight
(New York, noon, clear, from the air) held on the comparison route (src/gfxCompare.js makeRoute / pose) at pose A
(20 s along: 150 m up the avenue) and pose B (0.3 s: 35 m over Sixth Avenue at 42nd Street), Classic restricted to
New's layers as the comparison does (restrictClassic). The scene is let finish loading first: the tall building groups
all built (src/gfxDiag.js cityLoaded) and --settle s more. --early: pose A is also counted as soon as the flight
flies, before the tall groups are in (the 'step' question).
Per pose: the main scene target's fragments that passed the depth test (tools/gfx/fragcount.js: additive counting
frames) in all and per key, the pixels each key owns at the end of the frame ('win' frames), the depth-complexity
histogram, and the order keys are first drawn in. Keys: Classic, top-level owner / material; New, GL program (named by
its material's parameters). Families as src/gfxDiag.js GROUPS. Writes DIR/<mode>.json and prints the tables.
"""
import argparse, asyncio, json, os, re, shutil, sys, tempfile, time
from collections import defaultdict
import websockets
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'test'))
from smoke import ROOT, free_port, start_server, launch_chrome, CDP  # noqa: E402

S = 'window.__sky'
CFG = {'location': 'nyc', 'online': False, 'mode': 'free', 'start': 'air', 'time': 12, 'weather': 'clear', 'moon': 'real'}
POSES = {'A': 20, 'B': 0.3}
ATS = {}  # (--at: poses off the route, NAME -> [x, y, z, heading])

SETUP = r"""(async () => {
  const S = window.__sky, F = S.F, isNew = S.gfx.renderer === 'new', M = await import(new URL('src/gfxCompare.js', location.href).href);
  const Lm = await import(new URL('src/gfx/layers.js', location.href).href); await import(new URL('src/gfx/layers/index.js', location.href).href);
  const ids = Lm.layerDefs().filter((d) => d.views.includes('flight')).map((d) => d.id);
  const route = M.makeRoute(F.world), ac = F.ac, step0 = ac.step; ac.damage = () => {};
  const st = (window.__fcPose = { t: 20 });
  /* (st.at: a pose off the route, --at: the vehicle held there, level, heading h degrees from north (-z), at speed; the chase camera follows) */
  const T3 = S.THREE, up = new T3.Vector3(0, 1, 0), hold = () => { const [x, y, z, h] = st.at, r = h * Math.PI / 180; ac.x.set(x, y, z); ac.q.setFromAxisAngle(up, -r); ac.v?.set(Math.sin(r) * 55, 0, -Math.cos(r) * 55); ac.w?.set?.(0, 0, 0); };
  ac.step = function (dt, env) { step0.call(this, dt, env); if (st.at) hold(); else M.pose(ac, route, st.t, true); }; M.pose(ac, route, st.t, true);
  if (!isNew) { const specs = await (await fetch(new URL('tools/test/parity_layers/specs.json', location.href).href, { cache: 'no-store' })).json(); window.__fcR = await M.restrictClassic(F, ids, specs); }
  if (S.pacer) S.pacer.mode = 'off';
  if (isNew) S.gfx.core.loop.gfx.framePolicy('always');
  return { renderer: S.gfx.renderer, ids, route: route.info }; })()"""

TALL = r"""(async () => { const D = await import(new URL('src/gfxDiag.js', location.href).href); return { ...D.cityLoaded(window.__sky.F), t: Math.round(window.__sky.F.t) }; })()"""

COUNT = r"""(async (opts) => {
  const S = window.__sky, F = S.F, P = window.__fc, isNew = S.gfx.renderer === 'new', gl = isNew ? S.gfx.core.gl : S.renderer.getContext();
  const raf = () => new Promise((r) => requestAnimationFrame(r));
  if (isNew) S.gfx.core.loop.gfx.framePolicy('always');
  P.keyFor = null; P.split = opts.split ? new RegExp(opts.split) : null;
  if (!isNew) {
    const { ownerLabels } = await import(new URL('src/gpuBench.js', location.href).href), lab = ownerLabels([[F.world, 'world.'], [F, 'F.']]);
    const top = [...F.scene.children.filter((o) => o !== F.world.group), ...F.world.group.children].filter((o) => !o.isLight && !o.isCamera);
    for (const o of top) { const k = (lab.get(o) || o.name || 'misc_' + o.type).replace(/\s+/g, '_').slice(0, 40);
      o.traverse((m) => { if (!(m.isMesh || m.isLine || m.isPoints || m.isSprite)) return; const ob = m.onBeforeRender;
        if (m.__fcK !== k) { m.__fcK = k; if (!m.__fcW) { m.__fcW = true; m.onBeforeRender = function (r, sc, cam, geo, mat, grp) { P.key = this.__fcK + '/' + (mat && (mat.name || mat.type)); P.fresh = true; return ob.apply(this, arguments); }; } } }); }
  }
  P.main = undefined;
  const d0 = await P.frame(gl, 'discover');
  P.main = +Object.entries(d0.fbs).sort((a, b) => b[1].big - a[1].big)[0][0];
  const d = await P.frame(gl, 'discover'), keys = Object.keys(d.keys).filter((k) => d.keys[k].draws > 0).sort((a, b) => d.keys[a].first - d.keys[b].first);
  const out = { renderer: S.gfx.renderer, canvas: [gl.canvas.width, gl.canvas.height], main: P.main, fbs: d0.fbs, keys: {}, frames: [], order: keys };
  for (let i = 0; i < keys.length; i += 2) {
    const a = await P.frame(gl, 'add', keys[i], keys[i + 1]), w = await P.frame(gl, 'win', keys[i], keys[i + 1]);
    if (!a || !w) { out.frames.push({ fail: keys[i] }); continue; }
    out.frames.push({ all: a.all, win_all: w.all, draws: a.draws, ungated: a.ungated, info: a.info });
    if (i === 0) { out.hist = a.hist; out.info = a.info; out.px = a.px; out.nocolor = a.nocolor; out.ungatedKeys = a.ungatedKeys; }
    for (const [k, f, v] of [[keys[i], a.k1, w.k1], [keys[i + 1], a.k2, w.k2]]) if (k != null) out.keys[k] = { frags: f, win: v, draws: d.keys[k].draws, prims: d.keys[k].prims, blend: d.keys[k].blend, progs: Object.keys(d.keys[k].progs).map(Number) };
  }
  if (isNew) {
    out.progs = {};
    for (const k of keys) for (const p of out.keys[k]?.progs || []) { const src = P.fs.get(p) || ''; out.progs[p] = {
      samplers: [...src.matchAll(/uniform\s+(?:\w+\s+)?sampler\w*\s+(\w+)/g)].map((m) => m[1]),
      params: (/MaterialParams\s*\{([^}]*)\}/.exec(src)?.[1] || '').split(';').map((s) => s.trim().split(/\s+/).pop()).filter(Boolean),
      len: src.length, discard: /\bdiscard\b/.test(src) }; }
  }
  if (isNew) S.gfx.core.loop.gfx.framePolicy();
  return out; })"""

GROUPS = {
    'ground': ['world.terrain', 'world.patch', 'world.detail', 'world.tiles.group', 'farfield', 'world.layout.group', 'airport.ground', 'dev.grid'],
    'city': ['world.towns.city', 'world.towns.city.far', 'world.towns.city.sky', 'world.towns.city.furn', 'farCity', 'world.airportLOD'],
    'flora': ['world.flora.group', 'canopy'],
    'traffic': ['traffic.cars', 'traffic.signals', 'traffic.balloons', 'traffic.pattern', 'traffic.heli', 'traffic.birds', 'traffic.boats', 'world.crowd.group', 'world.crowd.fallers', 'walker'],
    'vehicle': ['F.ac.root', 'F.ac.crew'],
    'water_sky': ['world.water', 'world.sky', 'world.clouds.mesh', 'world.deck', 'world.rain', 'world.snow', 'world.streams.group', 'world.falls.group'],
    'effects': ['fx.smoke', 'fx.fire', 'world.destruct.group', 'F.sonic.vapour', 'F.sonic.plasma', 'F.sonic.ringWarm', 'F.nav'],  # (#642 P9: particles, debris, sonic, landing lights)
}
FAM = {o: g for g, L in GROUPS.items() for o in L}
FAM.update({'world.towns.group': 'city', 'F.traffic.group': 'traffic'})  # (Classic's owners for those layers)


def new_material(p):
    """A New program's material, from its fragment source's sampler names (gfx/materials/*.mat; the parameter names
    are minified)."""
    return ' '.join(s.replace('materialParams_', '') for s in p.get('samplers', [])) or '(no samplers)'


def new_family(p):
    """A New program's family (src/gfxDiag.js GROUPS) from its samplers: building_low* read the cell codes, the far
    city's boxes (far_city_low) and a few others have none"""
    j = ' '.join(p.get('samplers', []))
    if 'codes' in j: return 'city'
    if 'atlasA' in j: return 'city (lean facades: facade_lean*)'  # (#642 facade lean adopt: the array atlas, the rest read in the vertex stage)
    if j == 'materialParams_map': return 'city (plain facades: building_low_pl*; and any other map-only program)'  # (#642: the plain outputs read the codes in the vertex stage only)
    if not j: return 'no samplers (far city boxes, ...)'
    if any(s in j for s in ('gTables', 'fineTex', 'layCut')) or j in ('materialParams_tDet', 'materialParams_nrm'): return 'ground'
    if 'tImpN' in j or 'tShadow' in j: return 'flora'
    if 'moonTex' in j: return 'water_sky'
    if 'livData' in j or 'kinds' in j: return 'traffic'
    if 'alphaMap' in j or 'rmMap' in j: return 'vehicle'
    return 'other'


# (New: the city's meshes in the core now, per vertex layout (src/gfx/layers/buildings.js geo.memN); the wall cut's counts
# (src/realCity.js CUT_STATS: every writer since the start); the triangles the layer submitted per kind (preTris))
MEM = """(async () => { const S = window.__sky, c = S.F.world.towns?.city, R = c?.core; if (S.gfx.renderer !== 'new' || !R) return null;
  const per = {}; for (const g of R.geos) { const m = g.memN; if (!m || !g.id) continue; const o = (per[m.lay] ||= { geos: 0, v: 0, tris: 0, vBytes: 0, iBytes: 0 }); o.geos++; o.v += g.n; o.tris += m.idx / 3; o.vBytes += m.vBytes; o.iBytes += m.iBytes; }
  const rc = await import(new URL('src/realCity.js', location.href).href), pl = await import(new URL('src/pool.js', location.href).href);
  const jobs = {}; for (const [k, v] of Object.entries(pl.JOBS)) if (v.work) jobs[k] = v.work;
  return { live: per, cut: { ...rc.CUT_STATS }, waste: rc.WASTE.on ? { ...rc.WASTE.n } : null, jobs, tall: { ...(c.tallStats || {}) }, preTris: { ...(R.stats?.preTris || {}) }, pre: { ...(R.stats?.pre || {}) } }; })()"""


async def count_pose(cdp, pose, label):
    if pose in ATS:  # (--at: a pose off the route; the world streams in round it first)
        await cdp.js(f'window.__fcPose.at = {json.dumps(ATS[pose])}, 1'); await asyncio.sleep(ARGS.at_settle)
    else:
        await cdp.js(f'window.__fcPose.at = null, window.__fcPose.t = {POSES[pose]}, 1')
    await asyncio.sleep(4)
    t = time.time(); m = await cdp.js(f'{COUNT}({json.dumps({'split': ARGS.split})})', timeout=600); m['pose'] = pose; m['label'] = label; m['tall'] = await cdp.js(TALL)
    m['split'] = await cdp.js("(() => { const S = window.__sky, c = S.F.world.towns?.city?.core; return S.gfx.renderer === 'new' ? { split: c?.stats?.split ?? null, twins: c?.stats?.twins ?? null, errors: S.gfx.core.loop.gfx.stats().errors } : null; })()")  # (New: the buildings layer's plain / composed split, src/gfx/layers/buildings.js FACADE; the core's errors)
    m['mem'] = await cdp.js(MEM)  # (New: the city's meshes in the core per vertex layout, the wall cut's counts, the triangles submitted per kind)
    print(f'  {label}: {len(m["keys"])} keys counted in {time.time() - t:.0f} s', flush=True)
    return m


async def run_mode(a, mode, origin, ws_url):
    async with websockets.connect(ws_url, max_size=2 ** 30) as ws:
        cdp = CDP(ws)
        await cdp.send('Page.enable'); await cdp.send('Runtime.enable')
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=open(os.path.join(HERE, 'fragcount.js')).read())
        if a.waste or a.cut_off: await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=(('window.__skyWaste = true;' if a.waste else '') + ('window.__skyFacadeCut = false;' if a.cut_off else '')))  # (src/realCity.js WASTE, src/cityBuild.js FACADE_CUT: read as the game loads)
        await cdp.send('Page.navigate', url=origin + '/')
        await cdp.wait_for('window.__sky && window.__sky.settings', 120, 'boot')
        await cdp.js(f"""(() => {{ let s = {{}}; try {{ s = JSON.parse(localStorage.getItem('skywright.settings') || '{{}}') || {{}}; }} catch {{}}
            Object.assign(s, {{ renderer: '{mode}', quality: '{a.tier}', resolution: '1', smoothEdges: false, pacing: 'off', analytics: false, v: Math.max(3, s.v || 0) }});
            localStorage.setItem('skywright.settings', JSON.stringify(s)); return 1; }})()""")
        await cdp.send('Page.navigate', url=origin + '/')
        await cdp.wait_for("window.__sky && window.__sky.hangar && window.__sky.presets.length && !document.getElementById('splash')", 120, 'boot 2')
        if mode == 'new': await cdp.js(f'{S}.gfx.core.ready.then(() => 1)', timeout=120)
        await cdp.js(f"""(() => {{ Object.assign({S}.flightCfg, {json.dumps(CFG)}); {S}.settings.quality = '{a.tier}';
            const d = {S}.presets.find((p) => {{ try {{ const x = {S}.analyze(p); return !x.car && !x.boat && !x.heli && !x.rocket && !x.bike; }} catch {{ return false; }} }}) || {S}.presets[0]; {S}.hangar.load(d); {S}.startFlight(); return d.name; }})()""")
        await cdp.wait_for(f'{S}.F && {S}.F.world', 240, 'the flight')
        info = await cdp.js(SETUP, timeout=120)
        assert info['renderer'] == mode, f'asked for {mode}, runs {info["renderer"]}'
        if a.tier != 'low' and mode == 'new': await cdp.js(f"(() => {{ {S}.gfx.core.layers.setPost?.(false); return 1; }})()")  # (#642 Medium content: above Low post-processing draws the scene into Filament's own buffer, which the counting frames do not see: off while counting)
        if a.hide and mode == 'new': await cdp.js(f"(() => {{ for (const id of {json.dumps(a.hide.split(','))}) {S}.gfx.core.layers.show(id, false); return 1; }})()")
        await cdp.wait_for(f'{S}.F.t > 0.5 && !{S}.F.warm', 240, 'flying')
        res = {'mode': mode, 'counts': []}
        if a.early:
            res['counts'].append(await count_pose(cdp, 'A', 'A early'))
        t0 = time.time()
        while True:
            tl = await cdp.js(TALL)
            if tl['loaded']: break
            if time.time() - t0 > 300: print('  tall groups still queued after 300 s', tl); break
            await asyncio.sleep(2)
        print(f'{mode}: tall groups in after {time.time() - t0:.0f} s more ({tl}); settling {a.settle} s', flush=True)
        await asyncio.sleep(a.settle)
        for p in ARGS.poses.split(','):
            res['counts'].append(await count_pose(cdp, p, p))
            if mode == 'new' and a.centre:  # (the buildings in Filament's own order: src/gfx/layers/buildings.js NEAR_FIRST off)
                await cdp.js("import(new URL('src/gfx/layers/buildings.js', location.href).href).then((B) => { B.NEAR_FIRST.on = false; return 1; })")
                try:
                    res['counts'].append(await count_pose(cdp, p, p + ' centre order'))
                finally:
                    await cdp.js("import(new URL('src/gfx/layers/buildings.js', location.href).href).then((B) => { B.NEAR_FIRST.on = true; return 1; })")
        return res


def report(res):
    for m in res['counts']:
        px = m['px']; fr = m['frames']
        alls = [f['all'] for f in fr if 'all' in f]
        print(f"\n=== {res['mode']} {m['label']}  canvas {m['canvas']} target fb {m['main']} {m.get('info')}  tall {m.get('tall')}")
        print(f"fragments shaded (passed depth) per pixel: {alls[0] / px:.3f} (frames {min(alls) / px:.3f}-{max(alls) / px:.3f}); nocolor draws {m.get('nocolor')}; ungated (colour kept out) {m.get('ungatedKeys')}")
        h = m['hist']; print('depth complexity histogram (share of pixels with n layers):', ' '.join(f'{i}:{c / px:.3f}' for i, c in enumerate(h) if c / px >= 0.002))
        fam = defaultdict(lambda: [0, 0, 0, 0])
        for k, v in m['keys'].items():
            g = FAM.get(k.split('/')[0].split('#')[0], 'other') if res['mode'] == 'classic' else new_family(m['progs'].get(str(v['progs'][0]), {}))
            e = fam[g]; e[0] += v['frags']; e[1] += v['win']; e[2] += v['draws']; e[3] += v['prims']
        print(f"{'family':34s} {'frags/px':>9s} {'owns px':>8s} {'draws':>6s}")
        for g, e in sorted(fam.items(), key=lambda x: -x[1][0]): print(f'{g:34s} {e[0] / px:9.3f} {e[1] / px:8.3f} {e[2]:6d}')
        print(f"{'key (draw order)':58s} {'frags/px':>9s} {'owns px':>8s} {'over':>5s} {'draws':>6s} {'prims k':>8s} {'blend':>5s}")
        for k in m['order']:
            v = m['keys'].get(k)
            if not v: continue
            name = k
            if res['mode'] == 'new': name = k + ' ' + ' '.join(new_material(m['progs'].get(str(p), {})) for p in v['progs'])[:50]
            print(f"{name[:58]:58s} {v['frags'] / px:9.4f} {v['win'] / px:8.4f} {v['frags'] / max(1, v['win']):5.2f} {v['draws']:6d} {v['prims'] / 1000:8.1f} {v['blend']:5d}")


async def main(a):
    CFG['location'] = a.location
    port = free_port(); srv = start_server(port); origin = f'http://127.0.0.1:{port}'
    profile = a.profile or tempfile.mkdtemp(prefix='fragcount-')
    os.makedirs(a.out, exist_ok=True)
    proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
    try:
        for mode in a.modes.split(','):
            res = await run_mode(a, mode, origin, ws_url)
            json.dump(res, open(os.path.join(a.out, mode + '.json'), 'w'))
            report(res)
    finally:
        proc.kill(); proc.wait(); srv.shutdown()
        if not a.profile: shutil.rmtree(profile, ignore_errors=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True)
    ap.add_argument('--modes', default='new,classic')
    ap.add_argument('--tier', default='low', help='the quality tier (#642 Medium content: low, medium, high, ultra)')
    ap.add_argument('--size', default='1920x1021')
    ap.add_argument('--settle', type=float, default=20)
    ap.add_argument('--early', action='store_true')
    ap.add_argument('--waste', action='store_true', help="New: count the city writers' triangles by kind and the wasted ones (src/realCity.js WASTE)")
    ap.add_argument('--cut-off', action='store_true', help="New: the walls as before New's wall cut (src/cityBuild.js FACADE_CUT off)")
    ap.add_argument('--poses', default='A,B')
    ap.add_argument('--hide', default='', help='New: these layers hidden (comma-separated ids: what a layer adds, against a run without --hide)')
    ap.add_argument('--location', default='nyc', help="the place (default nyc; another place's poses are --at poses: the route is New York's)")
    ap.add_argument('--at', default='', help='poses off the route: NAME=x:y:z:heading (the vehicle held there, level, heading in degrees from north, -z), comma separated; name them in --poses (e.g. --at BR=-4330:120:12500:330 --poses A,B,BR)')
    ap.add_argument('--at-settle', type=float, default=15, help='s the world streams in round an --at pose before it is counted')
    ap.add_argument('--route-times', default='', help='more poses: NAME=SECONDS along the comparison route, comma separated (e.g. C=3,D=60: lower down than A)')
    ap.add_argument('--centre', action='store_true', help="New: each pose counted again with the buildings in Filament's own order (NEAR_FIRST off)")
    ap.add_argument('--split', help='keys matching this regex counted per draw (their place in the frame)')
    ap.add_argument('--profile')
    ap.add_argument('--report', help='print the tables of DIR/<mode>.json files already written, no run')
    a = ARGS = ap.parse_args()
    for kv in filter(None, a.route_times.split(',')): k, v = kv.split('='); POSES[k] = float(v)
    for kv in filter(None, a.at.split(',')): k, v = kv.split('='); ATS[k] = [float(x) for x in v.split(':')]
    if a.report:
        for mode in a.modes.split(','): report(json.load(open(os.path.join(a.report, mode + '.json'))))
    else:
        asyncio.run(main(a))
