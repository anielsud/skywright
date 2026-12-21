#!/usr/bin/env python3
"""Layer parity, Classic against New (#642 T1): shoots the same poses in both renderers with only the named layers
shown, and compares the pictures. For each layer port: does the core draw what three drew?

  python3 tools/test/parity.py poses.json --layers dev.grid --out DIR
  python3 tools/test/parity.py poses.json --layers world.towns,world.flora --out DIR --max-mad 1.5 --max-over 0.02
  python3 tools/test/parity.py poses.json --layers dev.grid --b classic --out DIR       (Classic against Classic: the noise floor)
  python3 tools/test/parity.py poses.json --layers dev.grid --b-layers none --out DIR   (a wrong layer set: must fail)

Poses: tools/test/goto.py's format (a 🐞 report, or {location, at: [x, z], dist?, elev?, heading?, name?}; tier,
time_of_day, weather, vehicle as there; default tier here: low). The pose helpers are goto.py's.

Layers are owner names, the same in both modes:
  Classic  the scene's and the World group's top-level objects, named as Settings > Measure graphics speed names them
           (gpuBench.js ownerLabels: 'world.<key>', 'F.<key>', else the object's .name). Every other owner is hidden;
           lights stay. The names a Classic shot had are listed in the summary (owners), to choose from.
  New      the core's layers (src/gfx/layers.js: registerLayer ids); Layers.only(names) shows just those.
What a particular layer needs beyond that (a New-only layer's Classic stand-in, a port of part of a Classic owner,
per-pose preparation, something pinned for the shot) is in tools/test/parity_layers/, one file per port (its README):
a port adds a file there, not code here.

What is held equal: one Chrome and one window size; each side's settings written before its launch (renderer, the
pose's tier, resolution 1x so the canvas is the window's size, Smooth edges on, analytics off); the same time of day,
weather and vehicle; the game paused at the pose. Sky and fog: by default each side's own, real colours (New mode
bakes the sky table in the core and sets the same colours as Classic since #642 P5a). --sky <sRGB hex> pins them
instead, to isolate a layer from the sky: after the world has streamed in, both sides get that colour as the scene's
background (what both renderers clear to), its fog colour, Low's lite-fog horizon ring (shaders.js FOG_RING) with no
sky mix and a fixed glow, envLite's horizon and zenith and World.atmo's, and the lite fog's per-frame sums made again
with it. The sky dome is an owner like any other: hidden unless named. HTML over the canvas (HUD, minimap) is hidden
for the shot.

Launches: settings are per origin and read once at load, so each side is its own launch: two game starts per group of
poses (place, tier, time, weather, vehicle), however many poses share it.

Out (DIR): per pose <name>.a.png (side a), <name>.b.png, <name>.diff.png (|a-b| x 4), and parity.json: per pose the
mean absolute difference (0-255, all pixels and channels) and the share of pixels with any channel over 8/255 apart,
pass/fail against --max-mad / --max-over. Exits 1 if any pose fails. Needs numpy and Pillow (pip install numpy pillow).
"""
import argparse, asyncio, base64, importlib.util, io, json, os, shutil, sys, tempfile, time
import websockets
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import free_port, start_server, launch_chrome, CDP  # noqa: E402
from goto import poses_of, start_flight, place_pose, stream_round, lift_view, S  # noqa: E402

try:
    import numpy as np
    from PIL import Image
except ImportError:
    sys.exit('parity.py needs numpy and Pillow: pip install numpy pillow')

# what particular layers need (tools/test/parity_layers/*.py, one file per port: its README)
def layer_specs():
    d, out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'parity_layers'), {}
    for f in sorted(os.listdir(d)):
        if not f.endswith('.py') or f.startswith('_'):
            continue
        spec = importlib.util.spec_from_file_location('parity_layer_' + f[:-3], os.path.join(d, f)); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
        for k, v in getattr(m, 'LAYERS', {}).items():
            if k in out:
                raise SystemExit(f'parity_layers: {k} defined twice ({f})')
            out[k] = v
    return out


SPECS = layer_specs()
PARTS_JS = '{' + ', '.join(f"{json.dumps(k)}: {{ owner: {json.dumps(v['owner'])}, keep: {v['keep']} }}" for k, v in SPECS.items() if v.get('owner')) + '}'
OBJS_JS = '{' + ', '.join(f"{json.dumps(k)}: {v['objects']}" for k, v in SPECS.items() if v.get('objects')) + '}'

# page side: show only the named layers (Classic: by owner name; New: the core's registry); pin the sky; hide the HTML
SHOW_ONLY = """(async (want, sky) => {
  const F = __S.F, T3 = __S.THREE, keep = new Set(want), out = { owners: [], shown: [] };
  if (sky) { /* (--sky: one colour for everything the sky table feeds, both modes; see the docstring) */
    const col = new T3.Color().setStyle(sky, T3.SRGBColorSpace); F.scene.background = col.clone(); if (F.scene.fog) F.scene.fog.color.copy(col);
    const SH = await import(new URL('src/shaders.js', location.href).href), R = SH.FOG_RING;
    R.a.copy(col); R.z.copy(col); R.b.setRGB(0, 0, 0); R.k.setRGB(0, 0, 0); R.p.setRGB(0, 0, 0);
    for (const k of ['horizon', 'zenith']) F.world.atmo?.[k]?.copy?.(col);
    SH.FOG.envLiteHz.value.copy(col); SH.FOG.envLiteZen.value.copy(col); SH.FOG.fogSkyMix.value = 0; SH.FOG.fogSunColor.value.setRGB(1, 0.9, 0.7);
    if (F.scene.fog?.isFogLite) { const cam = __S.rig?.cam; cam?.updateMatrixWorld?.(); SH.setLiteFog(col, cam ? cam.matrixWorld.elements[13] : 0); }
  }
  if (__S.gfx.renderer === 'classic') {
    const { ownerLabels } = await import(new URL('src/gpuBench.js', location.href).href), lab = ownerLabels([[F.world, 'world.'], [F, 'F.']]);
    const key = (o) => (lab.get(o) || o.name || 'misc_' + o.type).replace(/\\s+/g, '_').slice(0, 40);
    const owners = [...F.scene.children.filter((o) => o !== F.world.group), ...F.world.group.children], parts = __PARTS;
    for (const [id, p] of Object.entries(parts)) if (keep.has(id)) keep.add(p.owner);
    /* (a kept owner keeps the game's own visibility: the detail patch hidden from high up stays hidden) */
    for (const o of owners) { if (o.isLight || o.isCamera) continue; const k = key(o); out.owners.push(k); if (!keep.has(k)) o.visible = false; else if (want.includes(k)) out.shown.push(k);
      const ps = Object.entries(parts).filter(([, p]) => p.owner === k), wp = ps.filter(([id]) => want.includes(id)).map(([, p]) => p); /* (several parts of one owner shown: a child kept if any of them keeps it) */
      for (const [id] of ps) { out.owners.push(id); if (want.includes(id)) out.shown.push(id); }
      if (wp.length && !want.includes(k)) for (const c of o.children) if (!wp.some((p) => p.keep(c, F))) c.traverse((x) => x.layers.set(30)); }
    /* (a layer drawn from objects of several owners (parity_layers 'objects': world.water also draws the shore, the layout's
       water and the lakes): wanted, its objects are drawn whatever their owner (an owner not shown otherwise is shown with
       only them); not wanted, they are taken off the camera's layers where their owner is shown) */
    const top = (o) => { let p = o; while (p.parent && p.parent !== F.scene && p.parent !== F.world.group) p = p.parent; return p; }, only = new Map();
    for (const [id, fn] of Object.entries(__OBJS)) {
      let list = []; try { list = (fn(F) || []).filter(Boolean); } catch (e) { console.warn('parity objects ' + id, e.message); }
      out.owners.push(id); if (want.includes(id)) out.shown.push(id);
      for (const x of list) { const k = top(x);
        if (!want.includes(id)) { if (k.visible) x.traverse((y) => y.layers.set(30)); continue; }
        x.traverse((y) => y.layers.enable(0)); /* (a prep may have taken it off: layout.py) */ if (!k.visible) { let s = only.get(k); if (!s) only.set(k, (s = new Set())); x.traverse((y) => s.add(y)); } }
    }
    for (const [k, s] of only) { k.visible = true; k.traverse((y) => { if (!s.has(y)) y.layers.set(30); }); }
  } else {
    const L = __S.gfx.core.layers; if (!L) throw new Error('the render core is not running: ' + __S.gfx.core.failed);
    L.only(want); const rep = L.report(); out.owners = Object.keys(rep); out.shown = out.owners.filter((k) => keep.has(k));
    const failed = Object.entries(rep).filter(([, r]) => r.failed); if (failed.length) out.failed = failed;
    out.coreErrors = __S.gfx.core.errors.length;
  }
  const dead = __S.gfx.core?.dead || __S.gfx.fellBack; if (dead) out.coreDead = dead; /* (dead now, or died and the game restarted into Classic: main.js core.onDead) */
  out.owners = [...new Set(out.owners)]; out.shown = [...new Set(out.shown)]; /* ('misc_<type>': an unnamed owner; several share the name) */
  if (!document.getElementById('parity-css')) { const st = document.createElement('style'); st.id = 'parity-css'; st.textContent = '* { visibility: hidden !important; transition: none !important } canvas#c { visibility: visible !important }'; /* (transition: none: a HUD message mid-transition, style.css #h-center, kept its visibility for the shot) */ document.head.appendChild(st); }
  await new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }); /* (a few frames drawn with it all in place) */
  if (__S.gfx.renderer === 'new') { const C = __S.gfx.core, f0 = C.stats?.frame ?? 0; for (let i = 0; i < 120 && !C.dead && (C.stats?.frame ?? 0) < f0 + 2; i++) await new Promise((r) => requestAnimationFrame(r)); if (C.dead) out.coreDead = C.dead; } /* (and two the core really drew: Filament skips frames when the GPU is behind, and the screen keeps the last one drawn) */
  return out;
})""".replace('__S', S).replace('__PARTS', PARTS_JS).replace('__OBJS', OBJS_JS)


def classic_sides(layers):
    js = [f"(await import(new URL({json.dumps(SPECS[l]['classic_side'])}, location.href).href)).classic({S}.THREE, {S}.F)" for l in layers if SPECS.get(l, {}).get('classic_side')]
    pre = ' '.join(f"await {SPECS[l]['before'].replace('__S', S)};" for l in layers if SPECS.get(l, {}).get('before'))
    if not js and not pre:
        return ''
    return f"(async () => {{ {pre} for (const o of [{', '.join(js)}]) {S}.F.scene.add(o); return 1; }})()"


async def launch(cdp, origin, renderer, tier):
    """One game launch with this renderer: settings written for the origin first (read once at load). renderer None: nothing
    saved for it, the default (New at Low, Classic above, #642)."""
    await cdp.send('Page.navigate', url=origin + '/icon.svg')
    await cdp.wait_for("document.readyState === 'complete'", 30, 'a page of the origin')
    await cdp.js(f"""(() => {{ const k = 'skywright.settings', s = JSON.parse(localStorage.getItem(k) || '{{}}');
        Object.assign(s, {{ quality: {json.dumps(tier)}, resolution: '1', smoothEdges: true, analytics: false }}); if ({json.dumps(renderer)} === null) delete s.renderer; else s.renderer = {json.dumps(renderer)}; delete s.rendererFellBack; /* (a core that died on an earlier launch: main.js's note of it) */
        s.v = Math.max(3, s.v || 0); /* (main.js moves a settings record without v onto quality Auto: say it is current) */
        localStorage.setItem(k, JSON.stringify(s)); return 1; }})()""")
    await cdp.send('Page.navigate', url=origin + '/')


class CoreDead(RuntimeError):
    """New mode's render core died (gfx.js: a WebAssembly trap or a failed Filament precondition): nothing it shows after
    that is a picture of anything, so the comparison stops at once instead of waiting out every later shot."""


def core_dead_check(inf, where):
    d = (inf or {}).get('coreDead')
    if d:
        recs = ', '.join(r['op'] + (f" [{r['tag']}]" if r.get('tag') else '') for r in (d.get('records') or [])[-8:])
        raise CoreDead(f"render core dead at {where}: {d.get('message')} (last records: {recs})")


def compare(pa, pb, out_diff):
    a = np.asarray(Image.open(io.BytesIO(pa)).convert('RGB')).astype(np.int16)
    b = np.asarray(Image.open(io.BytesIO(pb)).convert('RGB')).astype(np.int16)
    if a.shape != b.shape:
        return {'error': f'sizes differ: {a.shape[1]}x{a.shape[0]} vs {b.shape[1]}x{b.shape[0]}'}
    d = np.abs(a - b)
    Image.fromarray(np.clip(d * 4, 0, 255).astype(np.uint8)).save(out_diff)
    return {'mad': round(float(d.mean()), 4), 'over8': round(float((d.max(axis=2) > 8).mean()), 6), 'size': [a.shape[1], a.shape[0]]}


async def main(a):
    poses = poses_of(a.poses)
    for r in poses:
        r.setdefault('noLift', True)  # (the hidden owners would still lift the camera: the game's collision)
    layers = [x for x in a.layers.split(',') if x]
    b_layers = layers if a.b_layers is None else [x for x in a.b_layers.split(',') if x and x != 'none']
    sides = [('a', a.a, layers), ('b', a.b, b_layers)]
    groups = {}
    for r in poses:
        groups.setdefault((r['location'], r.get('tier') or 'low', r.get('time_of_day'), r.get('weather'), r.get('vehicle'), r.get('start')), []).append(r)
    os.makedirs(a.out, exist_ok=True)
    port = a.port or free_port(); srv = start_server(port); origin = f'http://127.0.0.1:{port}'
    profile = a.profile or tempfile.mkdtemp(prefix='skyparity-'); proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
    shots, info, t0 = {}, {}, time.time()
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); await cdp.send('Runtime.enable')
            for (loc, tier, tod, weather, vehicle, start), rs in groups.items():
                for side, renderer, want in sides:
                    t1 = time.time()
                    await launch(cdp, origin, renderer, tier)
                    await start_flight(cdp, loc, tier, tod, weather, vehicle, start, before=classic_sides(want) if renderer == 'classic' else '')
                    got = await cdp.js(f'{S}.gfx.renderer')
                    if got != renderer:
                        raise RuntimeError(f'side {side}: asked for {renderer}, the game runs {got}')
                    print(f'{side}: {renderer} at {loc} ({tier}) flying after {time.time() - t1:.1f} s', flush=True)
                    prev = None
                    for r in rs:
                        await place_pose(cdp, r)
                        here = r.get('at') or (r.get('pos') or [0, 0, 0])[::2]
                        near = prev is not None and ((here[0] - prev[0]) ** 2 + (here[1] - prev[1]) ** 2) ** 0.5 < 150; prev = here
                        await stream_round(cdp, r, near, a.wait, a.later)
                        for prep in dict.fromkeys(SPECS[l]['prep'] for l in want if SPECS.get(l, {}).get('prep')):  # (one prep shared by several layers: run once)
                            await cdp.js(prep.replace('__S', S), timeout=120); await stream_round(cdp, r, True, 1, a.later)
                            await cdp.js(prep.replace('__S', S), timeout=120)
                        await lift_view(cdp, r)
                        for js in [SPECS[l]['shot'].replace('__S', S) for l in want if SPECS.get(l, {}).get('shot')] + ([a.js] if a.js else []):
                            await cdp.js(f'(() => {{ const __sky = {S}; {js}; return 1; }})()', timeout=60)
                        inf = await cdp.js(f'{SHOW_ONLY}({json.dumps(want)}, {json.dumps(None if a.sky == "none" else a.sky)})', timeout=60)
                        core_dead_check(inf, f"{r['name']} ({side})")
                        shot = await cdp.send('Page.captureScreenshot', format='png')
                        png = base64.b64decode(shot['data'])
                        path = os.path.join(a.out, f"{r['name']}.{side}.png"); open(path, 'wb').write(png)
                        shots.setdefault(r['name'], {})[side] = png
                        info.setdefault(r['name'], {})[side] = {'renderer': renderer, 'layers': want, **inf, 'png': os.path.abspath(path)}
                        missing = [x for x in want if x not in inf['owners']]
                        if missing:
                            print(f"  {r['name']} {side}: no layer named {', '.join(missing)} in {renderer} (has: {', '.join(inf['owners'])})", flush=True)
    finally:
        proc.kill(); srv.shutdown()
        if not a.profile:
            shutil.rmtree(profile, ignore_errors=True)
    results, ok_all = [], True
    for r in poses:
        n = r['name']
        diff = os.path.abspath(os.path.join(a.out, f'{n}.diff.png'))
        m = compare(shots[n]['a'], shots[n]['b'], diff)
        ok = 'error' not in m and m['mad'] <= a.max_mad and m['over8'] <= a.max_over and not any(info[n][s].get('failed') or info[n][s].get('coreErrors') for s in 'ab')
        ok_all &= ok
        results.append({'pose': n, 'pass': ok, **m, 'diff': diff, 'a': info[n]['a'], 'b': info[n]['b']})
        print(f"{'PASS' if ok else 'FAIL'}  {n}: mean abs diff {m.get('mad')} / 255, {100 * m.get('over8', 0):.3f}% of pixels over 8/255  ({diff})", flush=True)
    summary = {'layers': layers, 'b_layers': b_layers, 'a': a.a, 'b': a.b, 'sky': a.sky, 'thresholds': {'max_mad': a.max_mad, 'max_over': a.max_over},
               'pass': ok_all, 'seconds': round(time.time() - t0, 1), 'poses': results}
    json.dump(summary, open(os.path.join(a.out, 'parity.json'), 'w'), indent=1)
    print(f"{'PASS' if ok_all else 'FAIL'}  {len(results)} poses in {summary['seconds']} s: {os.path.abspath(os.path.join(a.out, 'parity.json'))}", flush=True)
    return 0 if ok_all else 1


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('poses', nargs='+')
    ap.add_argument('--layers', required=True, help='comma-separated layer (owner) names shown, the rest hidden')
    ap.add_argument('--out', required=True, help='directory for the pictures and parity.json')
    ap.add_argument('--a', default='classic', choices=['classic', 'new'], help='side a renderer (default classic)')
    ap.add_argument('--b', default='new', choices=['classic', 'new'], help='side b renderer (default new)')
    ap.add_argument('--b-layers', default=None, help="side b's layers instead of --layers ('none': no layer; a negative check)")
    ap.add_argument('--max-mad', type=float, default=1.0, help='pass: mean absolute difference at most this (0-255; default 1.0)')
    ap.add_argument('--max-over', type=float, default=0.005, help='pass: share of pixels over 8/255 apart at most this (default 0.005)')
    ap.add_argument('--sky', default='none', help="'none' (default): each side's own, real sky and fog colours; an sRGB hex (e.g. '#9fb8d0'): that colour pinned on both sides for everything the sky table feeds, to isolate a layer from the sky")
    ap.add_argument('--js', default='', help="page JS run on both sides before each shot (window.__sky is in scope as __sky), e.g. to pin an animation: '__sky.F.world.sky.material.uniforms.uTime.value = 0' (the stars' twinkle)")
    ap.add_argument('--size', default='1280x720'); ap.add_argument('--wait', type=float, default=4, help='streaming rounds per pose (goto.py --wait)')
    ap.add_argument('--port', type=int, default=0, help='static server port (default: a free one)')
    ap.add_argument('--profile', default='', help='a Chrome profile directory to use and keep (default: a temporary one, deleted)')
    ap.add_argument('--later', action='store_true', help="run the World's deferred builds (World.later: tall groups far from the start) while streaming, as goto.py --later")
    sys.exit(asyncio.run(main(ap.parse_args())))
