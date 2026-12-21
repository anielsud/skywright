#!/usr/bin/env python3
"""Triangles, uploads and worker time, Classic against New, on the renderer comparison's route (#642 G1). Deterministic
counts on this machine (no timings ranked): what each renderer submits and sends at the same camera.

  python3 tools/gfx/budget.py --out DIR [--modes new,classic] [--size 1920x1021] [--settle 10] [--no-route] [--no-roads]

For each mode: the game at Low (resolution 1x, Smooth edges off, pacing Off), the comparison's flight (New York, noon,
clear, from the air) held on its route (src/gfxCompare.js makeRoute / pose), Classic restricted to New's layers
(restrictClassic), the city let finish loading (src/gfxDiag.js cityLoaded) and --settle s more. Then:
  - at pose A (20 s along) and B (0.3 s): FRAMES frames counted (tools/gfx/budget.js): per GL framebuffer and key the
    draws and triangles the GPU was given (Classic key: owner / material; New: GL program, named by its samplers), the
    renderers' own counters (Classic renderer.info; New the core's stats: triangles (every shown drawable, before
    culling), visibleTriangles (after its frustum test)), and in New each layer hidden in turn (its visible triangles:
    the drop); uploads per call / target / object and how many re-sent unchanged bytes; New, the gfx calls per layer;
  - Classic: the drawn chunks' carriageways run through src/layout/roadRecords.js at 0, 1 and 2 split rounds (#680):
    triangles, vertices, the variables-only program's share of the area;
  - the route flown once (pacing off, New's frame policy 'always'): per-frame triangles (both counters), draws per key,
    uploads, and the stream workers' ms per job kind (src/diag.js worker_ms_by) and the layout's worker stages.
Writes DIR/<mode>.json and prints the tables.
"""
import argparse, asyncio, json, os, shutil, sys, tempfile, time
from collections import defaultdict
import websockets
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'test'))
from smoke import free_port, start_server, launch_chrome, CDP  # noqa: E402
sys.path.insert(0, HERE)
from fragcount import CFG, POSES, FAM, new_material, new_family  # noqa: E402

S = 'window.__sky'
FRAMES = 20

SETUP = r"""(async () => {
  const S = window.__sky, F = S.F, isNew = S.gfx.renderer === 'new', M = await import(new URL('src/gfxCompare.js', location.href).href);
  const Lm = await import(new URL('src/gfx/layers.js', location.href).href); await import(new URL('src/gfx/layers/index.js', location.href).href);
  const ids = Lm.layerDefs().filter((d) => d.views.includes('flight')).map((d) => d.id);
  const route = M.makeRoute(F.world), ac = F.ac, step0 = ac.step; ac.damage = () => {};
  const st = (window.__bgPose = { t: 20, run: null, route });
  ac.step = function (dt, env) { step0.call(this, dt, env); if (st.run != null) M.pose(ac, route, Math.min(route.T, F.t - st.run), false); else M.pose(ac, route, st.t, true); }; M.pose(ac, route, st.t, true);
  if (!isNew) { const specs = await (await fetch(new URL('tools/test/parity_layers/specs.json', location.href).href, { cache: 'no-store' })).json(); window.__bgR = await M.restrictClassic(F, ids, specs); }
  if (S.pacer) S.pacer.mode = 'off';
  if (isNew) S.gfx.core.loop.gfx.framePolicy('always');
  /* Classic: each drawn object's key (its top-level owner / material), set as three draws it; again for what streams in */
  window.__bgWrap = async () => {
    if (isNew) return 0; const B = window.__bg;
    const { ownerLabels } = await import(new URL('src/gpuBench.js', location.href).href), lab = ownerLabels([[F.world, 'world.'], [F, 'F.']]);
    const top = [...F.scene.children.filter((o) => o !== F.world.group), ...F.world.group.children].filter((o) => !o.isLight && !o.isCamera); let n = 0;
    for (const o of top) { const k = (lab.get(o) || o.name || 'misc_' + o.type).replace(/\s+/g, '_').slice(0, 40);
      o.traverse((m) => { if (!(m.isMesh || m.isLine || m.isPoints || m.isSprite)) return; if (m.__bgK !== k) { m.__bgK = k; n++; }
        if (!m.__bgW) { m.__bgW = true; const ob = m.onBeforeRender; m.onBeforeRender = function (r, sc, cam, geo, mat) { B.key = this.__bgK + '/' + (mat && (mat.name || mat.type)); B.fresh = true; return ob.apply(this, arguments); }; } }); }
    return n; };
  await window.__bgWrap();
  /* New: the gfx calls each layer makes (Layers.frame's cur, else the packet's tag): calls and bytes */
  window.__bgApi = { on: false, by: {}, last: new Map() };
  if (isNew) { const g = S.gfx.core.loop.gfx, L = S.gfx.core.layers, A = window.__bgApi;
    const bytes = (a) => { let b = 0; for (const x of a) { if (x && x.byteLength != null) b += x.byteLength; else if (Array.isArray(x)) b += 4 * x.length; else if (x && typeof x === 'object') for (const v of Object.values(x)) { if (v && v.byteLength != null) b += v.byteLength; else if (Array.isArray(v) && v.length && v[0] && v[0].byteLength != null) for (const y of v) b += y.byteLength; } } return b; };
    for (const n of ['createMesh', 'meshData', 'textureData', 'uploadImage', 'setParam', 'setTexture', 'createDrawable', 'destroyDrawable', 'setMaterial', 'instanceData', 'instanceCount', 'instanceBounds', 'skinBones', 'xformRange', 'xformList', 'visibility', 'drawRange', 'drawOrder', 'drawLayers', 'drawBox', 'occBoxes', 'occDraw', 'occLive', 'occDead', 'globals', 'camera', 'createTexture', 'createInstance', 'destroyMesh', 'destroyTexture', 'destroyInstance']) {
      const f = g[n]; if (typeof f !== 'function') continue;
      g[n] = function (...a) { if (A.on) { const tag = (L.cur || g.packet?.tag || 'other').split(':')[0], e = ((A.by[tag] ||= {})[n] ||= [0, 0, 0]); e[0]++; e[1] += bytes(a);
        if (n === 'setParam') { const k = a[0] + ':' + a[1], v = JSON.stringify(Array.from(typeof a[3] === 'object' ? a[3] : [a[3]])); if (A.last.get(k) === v) e[2]++; A.last.set(k, v); } } return f.apply(this, a); }; } }
  return { renderer: S.gfx.renderer, ids, route: route.info }; })()"""

TALL = r"""(async () => { const D = await import(new URL('src/gfxDiag.js', location.href).href); return { ...D.cityLoaded(window.__sky.F), t: Math.round(window.__sky.F.t) }; })()"""

# n frames counted; o.hide: New, each layer hidden in turn (its visible triangles: the drop)
MEASURE = r"""(async (o) => {
  const S = window.__sky, B = window.__bg, isNew = S.gfx.renderer === 'new', D = S.diag, A = window.__bgApi;
  const gx = isNew ? S.gfx.core.loop.gfx : null, Lc = isNew ? S.gfx.core.layers : null;
  await window.__bgWrap();
  const raf = () => new Promise((r) => requestAnimationFrame(r));
  const fr = []; let want = 0;
  const fd0 = D.frameDone; D.frameDone = function (fs) { const r = fd0.call(this, fs); if (want) { const cs = isNew ? S.gfx.core.stats : null;
    fr.push(cs ? { tris: fs.tris, calls: fs.calls, vtris: cs.visibleTriangles, vis: cs.visible, layerTris: cs.layerTriangles, layerVis: cs.layerVisible, rendered: cs.rendered } : { tris: fs.tris, calls: fs.calls }); } return r; };
  const frames = async (n) => { const k = fr.length; want = 1; while (fr.length - k < n) await raf(); want = 0; return fr.slice(k); };
  try {
    if (gx) gx.statsConfig({ culled: true });
    await raf(); await raf();
    B.reset(); for (const k in A.by) delete A.by[k];
    B.draws = true; B.ups = true; A.on = true;
    const t0 = performance.now(), main = await frames(o.n), ms = performance.now() - t0;
    B.draws = false; B.ups = false; A.on = false;
    const out = { frames: main, ms, d: B.d, u: B.u, api: A.by, restrict: window.__bgR ? { hidden: window.__bgR.info.hidden, parts: window.__bgR.info.parts } : null, ctx: { core: isNew ? B.ctxOf(S.gfx.core.gl) : null, three: B.ctxOf(S.renderer.getContext()) }, progs: {} };
    for (const [p, src] of B.fs) out.progs[p] = { samplers: [...src.matchAll(/uniform\s+(?:\w+\s+)?sampler\w*\s+(\w+)/g)].map((m) => m[1]), len: src.length };
    if (o.hide && isNew) { /* (each layer hidden for 3 frames: the last one's visible triangles against the base's) */
      out.hide = {}; const base = main[main.length - 1].vtris;
      for (const [k] of Lc.live) { if (!Lc.isShown(k)) continue; Lc.show(k, false); try { const f = await frames(3); out.hide[k] = { vtris: base - f[2].vtris, tris: main[main.length - 1].tris - f[2].tris, vis: main[main.length - 1].vis - f[2].vis }; } finally { Lc.show(k, true); } }
      await frames(3);
    }
    return out;
  } finally { D.frameDone = fd0; if (gx) gx.statsConfig({ culled: false }); B.draws = false; B.ups = false; A.on = false; } })"""

# Classic: the drawn chunks' carriageways through roadRecords at 0, 1, 2 rounds
ROADS = r"""(async () => {
  const S = window.__sky, F = S.F, L = F.world.layout, R = await import(new URL('src/layout/roadRecords.js', location.href).href), cam = S.rig.cam.position;
  const out = {}; const t0 = performance.now();
  for (const c of L.chunks.values()) for (const level of ['fine', 'coarse']) {
    if (c.shown !== level) continue; const p = c.d?.[level]?.parts?.tarmac; if (!p || !p.attrs?.aM0) continue;
    const near = Math.hypot(c.cx - cam.x, c.cz - cam.z) < 600 ? 'near' : 'far';
    for (const rounds of [0, 1, 2]) { const r = R.roadRecords(p, { rounds }), k = `${level} ${near} r${rounds}`, e = (out[k] ||= { chunks: 0, tris_in: 0, tris: 0, v_in: 0, v: 0, area_v: 0, area_d: 0, vlp_tris: 0, d_tris: 0, ms: 0 });
      e.chunks++; e.tris_in += r.st.tris; e.tris += r.st.trisOut; e.v_in += r.st.vIn; e.v += r.st.vOut; e.area_v += r.st.area.v; e.area_d += r.st.area.d; e.d_tris += r.vAt / 3; e.vlp_tris += (r.idx.length - r.vAt) / 3; e.ms += r.st.ms; } }
  return { by: out, ms: performance.now() - t0, cam: [cam.x, cam.z] }; })()"""

ROUTE_BEGIN = r"""(async () => {
  const S = window.__sky, F = S.F, B = window.__bg, A = window.__bgApi, isNew = S.gfx.renderer === 'new', D = S.diag, P = await import(new URL('src/pool.js', location.href).href);
  const gx = isNew ? S.gfx.core.loop.gfx : null; const R = (window.__bgRoute = { fr: [], jobs0: JSON.parse(JSON.stringify(P.JOBS)), t0: performance.now() });
  await window.__bgWrap(); R.wrapT = setInterval(() => { window.__bgWrap(); }, 1000);
  const fd0 = D.frameDone; R.fd0 = fd0; D.frameDone = function (fs) { const r = fd0.call(this, fs); const cs = isNew ? S.gfx.core.stats : null;
    R.fr.push(cs ? [fs.tris, fs.calls, cs.visibleTriangles, cs.visible] : [fs.tris, fs.calls]); return r; };
  if (gx) gx.statsConfig({ culled: true });
  B.reset(); for (const k in A.by) delete A.by[k]; B.draws = true; B.ups = true; A.on = true;
  D.start(); window.__bgPose.run = F.t; return 1; })()"""

ROUTE_END = r"""(async () => {
  const S = window.__sky, B = window.__bg, A = window.__bgApi, isNew = S.gfx.renderer === 'new', D = S.diag, R = window.__bgRoute, P = await import(new URL('src/pool.js', location.href).href);
  B.draws = false; B.ups = false; A.on = false; clearInterval(R.wrapT); D.frameDone = R.fd0; if (isNew) S.gfx.core.loop.gfx.statsConfig({ culled: false });
  const W = D.finish() || {}; window.__bgPose.run = null;
  const jobs = {}; for (const [k, f] of Object.entries(P.JOBS)) for (const [g, e] of Object.entries(f)) { const e0 = R.jobs0[k]?.[g] || { n: 0, ms: 0 }; if (e.n - e0.n) (jobs[k] ||= {})[g] = [e.n - e0.n, Math.round((e.ms - e0.ms) * 10) / 10]; }
  return { s: (performance.now() - R.t0) / 1000, fr: R.fr, d: B.d, u: B.u, api: A.by, ctx: { core: isNew ? B.ctxOf(S.gfx.core.gl) : null, three: B.ctxOf(S.renderer.getContext()) },
    worker: { util: W.worker_util, busy_ms: W.worker_busy_ms, by: W.worker_ms_by, threads: W.threads, layout: W.worker_ms_layout, city: W.worker_ms_city, road: W.worker_ms_road, flora: W.worker_ms_flora }, jobs }; })()"""


async def boot(cdp, origin, mode, tier='low'):
    await cdp.send('Page.navigate', url=origin + '/')
    await cdp.wait_for('window.__sky && window.__sky.settings', 120, 'boot')
    await cdp.js(f"""(() => {{ let s = {{}}; try {{ s = JSON.parse(localStorage.getItem('skywright.settings') || '{{}}') || {{}}; }} catch {{}}
        Object.assign(s, {{ renderer: '{mode}', quality: '{tier}', resolution: '1', smoothEdges: false, pacing: 'off', analytics: false, v: Math.max(3, s.v || 0) }});
        localStorage.setItem('skywright.settings', JSON.stringify(s)); return 1; }})()""")
    await cdp.send('Page.navigate', url=origin + '/')
    await cdp.wait_for("window.__sky && window.__sky.hangar && window.__sky.presets.length && !document.getElementById('splash')", 120, 'boot 2')
    if mode == 'new': await cdp.js(f'{S}.gfx.core.ready.then(() => 1)', timeout=120)
    await cdp.js(f"""(() => {{ Object.assign({S}.flightCfg, {json.dumps(CFG)}); {S}.settings.quality = '{tier}';
        const d = {S}.presets.find((p) => {{ try {{ const x = {S}.analyze(p); return !x.car && !x.boat && !x.heli && !x.rocket && !x.bike; }} catch {{ return false; }} }}) || {S}.presets[0]; {S}.hangar.load(d); {S}.startFlight(); return d.name; }})()""")
    await cdp.wait_for(f'{S}.F && {S}.F.world', 240, 'the flight')
    info = await cdp.js(SETUP, timeout=120)
    assert info['renderer'] == mode, f'asked for {mode}, runs {info["renderer"]}'
    await cdp.wait_for(f'{S}.F.t > 0.5 && !{S}.F.warm', 240, 'flying')
    return info


async def run_mode(a, mode, origin, ws_url):
    async with websockets.connect(ws_url, max_size=2 ** 30) as ws:
        cdp = CDP(ws)
        await cdp.send('Page.enable'); await cdp.send('Runtime.enable')
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=open(os.path.join(HERE, 'budget.js')).read())
        info = await boot(cdp, origin, mode)
        t0 = time.time()
        while True:
            tl = await cdp.js(TALL)
            if tl['loaded']: break
            if time.time() - t0 > 300: print('  tall groups still queued after 300 s', tl); break
            await asyncio.sleep(2)
        print(f'{mode}: city in after {time.time() - t0:.0f} s ({tl}); settling {a.settle} s', flush=True)
        await asyncio.sleep(a.settle)
        res = {'mode': mode, 'info': info, 'poses': {}}
        for p in a.poses.split(','):
            await cdp.js(f'window.__bgPose.t = {POSES[p]}, 1'); await asyncio.sleep(5)
            res['poses'][p] = await cdp.js(f'{MEASURE}({json.dumps({"n": FRAMES, "hide": True})})', timeout=300)
            if mode == 'classic' and a.roads: res['poses'][p]['roads'] = await cdp.js(ROADS, timeout=600)
            print(f'  pose {p} counted', flush=True)
        if a.route:
            await cdp.js(f'window.__bgPose.t = 0, 1'); await asyncio.sleep(4)
            T = info['route']['seconds']
            await cdp.js(ROUTE_BEGIN)
            await cdp.wait_for(f'{S}.F.t - window.__bgPose.run >= {T}', T * 6 + 60, 'the route')
            res['route'] = await cdp.js(ROUTE_END, timeout=120)
            print(f'  route flown in {res["route"]["s"]:.0f} s', flush=True)
        return res


def med(a):
    a = sorted(x for x in a if x is not None and x >= 0)
    return a[len(a) // 2] if a else None


def fam_of(mode, k, progs):
    if mode == 'classic': return FAM.get(k.split('/')[0].split('#')[0], 'other')
    return new_family(progs.get(str(k[1:]), {}))


def key_name(mode, k, progs):
    return k if mode == 'classic' else k + ' ' + new_material(progs.get(str(k[1:]), {}))


def ups_table(u, ctx, secs, frames):
    c = u.get(str(ctx), {})
    rows = defaultdict(lambda: [0, 0, 0, 0, 0])
    for k, e in c.items():
        fn, tgt, obj = k.split(':')
        r = rows[(fn, tgt)]; r[0] += e['n']; r[1] += e['b']; r[2] += e['same']; r[3] += e['sameB']; r[4] += 1
    tot = [sum(r[i] for r in rows.values()) for i in range(4)]
    print(f"  uploads on the drawing context: {tot[0] / secs:.0f}/s {tot[1] / secs / 1048576:.2f} MB/s ({tot[0] / frames:.1f}/frame, {tot[1] / frames / 1024:.0f} KB/frame); unchanged re-sends {tot[2] / max(1, tot[0]):.0%} of calls, {tot[3] / max(1, tot[1]):.0%} of bytes")
    print(f"  {'call':22s} {'target':>7s} {'objects':>7s} {'per fr':>7s} {'KB/fr':>8s} {'same %':>7s} {'same KB/fr':>10s}")
    for (fn, tgt), r in sorted(rows.items(), key=lambda x: -x[1][1]):
        print(f"  {fn:22s} {tgt:>7s} {r[4]:7d} {r[0] / frames:7.1f} {r[1] / frames / 1024:8.1f} {r[2] / max(1, r[0]):7.0%} {r[3] / frames / 1024:10.1f}")


def api_table(api, frames):
    if not api: return
    print(f"  gfx calls per layer, per frame (calls / KB):")
    for tag, m in sorted(api.items(), key=lambda x: -sum(v[1] for v in x[1].values())):
        s = ' '.join(f"{n}:{v[0] / frames:.1f}/{v[1] / frames / 1024:.1f}" + (f" ({v[2] / v[0]:.0%} same values)" if n == 'setParam' and len(v) > 2 else '') for n, v in sorted(m.items(), key=lambda x: -x[1][1]) if v[0])
        print(f"    {tag[:34]:34s} {s}")


def draw_table(mode, d, ctx, progs, frames):
    c = d.get(str(ctx), {})
    fbs = sorted(c.items(), key=lambda x: -x[1]['tris'])
    print('  per framebuffer (draws / k triangles per frame): ' + ', '.join(f"fb{fb} {v['draws'] / frames:.0f}/{v['tris'] / frames / 1000:.0f}k" for fb, v in fbs))
    fam = defaultdict(lambda: [0, 0]); keys = []
    for fb, v in fbs:
        for k, e in v['keys'].items():
            g = fam_of(mode, k, progs); fam[g][0] += e['draws']; fam[g][1] += e['tris']; keys.append((e['tris'], e['draws'], fb, key_name(mode, k, progs)))
    print(f"  {'family':34s} {'draws':>6s} {'k tris':>8s}")
    for g, e in sorted(fam.items(), key=lambda x: -x[1][1]): print(f"  {g:34s} {e[0] / frames:6.0f} {e[1] / frames / 1000:8.1f}")
    print(f"  {'key':62s} {'fb':>4s} {'draws':>6s} {'k tris':>8s}")
    for t, n, fb, name in sorted(keys, reverse=True)[:28]: print(f"  {name[:62]:62s} {fb:>4s} {n / frames:6.0f} {t / frames / 1000:8.1f}")


def report(res):
    mode = res['mode']
    for p, m in res['poses'].items():
        fr = m['frames']; n = len(fr); ctx = m['ctx']['core'] if mode == 'new' else m['ctx']['three']
        print(f"\n=== {mode} pose {p}: {n} frames")
        if mode == 'new':
            print(f"  core stats: triangles (shown, before culling) {med([f['tris'] for f in fr]) / 1000:.0f}k, visibleTriangles {med([f['vtris'] for f in fr]) / 1000:.0f}k; draws {med([f['calls'] for f in fr])} (visible {med([f['vis'] for f in fr])})")
            lt = fr[-1].get('layerTris'); lv = fr[-1].get('layerVis')
            if lt: print(f"  per stats bit (before culling, k tris): {[round(x / 1000) for x in lt]}; visible draws {lv}")
        else:
            print(f"  renderer.info: triangles {med([f['tris'] for f in fr]) / 1000:.0f}k, calls {med([f['calls'] for f in fr])}")
            if m.get('restrict'): print(f"  owners hidden by the restriction to New's layers: {m['restrict']['hidden']}")
        draw_table(mode, m['d'], ctx, m['progs'], n)
        if m.get('hide'):
            print(f"  each layer hidden (visible k tris / before-culling k tris / visible draws it takes):")
            for k, e in sorted(m['hide'].items(), key=lambda x: -x[1]['vtris']):
                if e['vtris'] or e['tris'] or e['vis']: print(f"    {k[:40]:40s} {e['vtris'] / 1000:8.1f} {e['tris'] / 1000:8.1f} {e['vis']:5d}")
        ups_table(m['u'], ctx, m['ms'] / 1000, n); api_table(m.get('api'), n)
        if m.get('roads'):
            print(f"  carriageways (drawn chunks) through roadRecords, cam {m['roads']['cam']}, {m['roads']['ms'] / 1000:.1f} s:")
            print(f"    {'set':20s} {'chunks':>6s} {'k tris in':>9s} {'k tris':>8s} {'x':>5s} {'k verts':>8s} {'vlp area':>8s} {'vlp tris':>8s} {'ms':>7s}")
            for k, e in sorted(m['roads']['by'].items()):
                print(f"    {k:20s} {e['chunks']:6d} {e['tris_in'] / 1000:9.1f} {e['tris'] / 1000:8.1f} {e['tris'] / max(1, e['tris_in']):5.2f} {e['v'] / 1000:8.1f} {e['area_v'] / max(1e-9, e['area_v'] + e['area_d']):8.1%} {e['vlp_tris'] / max(1, e['tris']):8.1%} {e['ms']:7.0f}")
    R = res.get('route')
    if R:
        fr = R['fr']; n = len(fr); ctx = R['ctx']['core'] if mode == 'new' else R['ctx']['three']
        print(f"\n=== {mode} route: {n} frames in {R['s']:.0f} s")
        if mode == 'new': print(f"  triangles p50 (before culling, the comparison's) {med([f[0] for f in fr]) / 1000:.0f}k; visibleTriangles p50 {med([f[2] for f in fr]) / 1000:.0f}k; draws p50 {med([f[1] for f in fr])}, visible {med([f[3] for f in fr])}")
        else: print(f"  renderer.info triangles p50 {med([f[0] for f in fr]) / 1000:.0f}k; calls p50 {med([f[1] for f in fr])}")
        draw_table(mode, R['d'], ctx, {}, n) if mode == 'classic' else draw_table(mode, R['d'], ctx, res['poses'].get('A', {}).get('progs', {}), n)
        ups_table(R['u'], ctx, R['s'], n); api_table(R.get('api'), n)
        work = {k: f['work'] for k, f in R['jobs'].items() if 'work' in f}
        print(f"  worker work per job kind (pool.js JOBS 'work'), ms per s of route: " + ', '.join(f"{k} {v[1] / R['s']:.1f} ({v[0]} jobs)" for k, v in sorted(work.items(), key=lambda x: -x[1][1])) + f"; all {sum(v[1] for v in work.values()) / R['s']:.1f}")
        for k in ('layout.fine', 'layout.coarse'):
            f = R['jobs'].get(k)
            if f: print(f"    {k} worker stages, ms per job: " + ' '.join(f"{g[2:]} {v[1] / max(1, v[0]):.1f}" for g, v in sorted(f.items()) if g.startswith('w_')))
        for k, f in sorted(R['jobs'].items()):
            print(f"    {k:18s} " + ' '.join(f"{g}:{v[0]}/{v[1]:.0f}ms" for g, v in sorted(f.items())))


async def main(a):
    port = free_port(); srv = start_server(port); origin = f'http://127.0.0.1:{port}'
    profile = a.profile or tempfile.mkdtemp(prefix='budget-')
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
    ap.add_argument('--size', default='1920x1021')
    ap.add_argument('--settle', type=float, default=10)
    ap.add_argument('--poses', default='A,B')
    ap.add_argument('--no-route', dest='route', action='store_false')
    ap.add_argument('--no-roads', dest='roads', action='store_false')
    ap.add_argument('--profile')
    ap.add_argument('--report', help='print the tables of DIR/<mode>.json files already written, no run')
    a = ARGS = ap.parse_args()
    if a.report:
        for mode in a.modes.split(','): report(json.load(open(os.path.join(a.report, mode + '.json'))))
    else:
        asyncio.run(main(a))
