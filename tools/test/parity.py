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
A layer that exists in New only (a development aid like dev.grid) is added to the Classic flight from its module's
classic(THREE, F) draw side (CLASSIC_SIDES below), so it can be compared too.

What is held equal: one Chrome and one window size; each side's settings written before its launch (renderer, the
pose's tier, resolution 1x so the canvas is the window's size, Smooth edges on, analytics off); the same time of day,
weather and vehicle; the game paused at the pose. Sky and fog: both sides get the same pinned colour (--sky, sRGB hex;
'none' for no pin: each side's own sky colours, which New mode bakes in the core since #642 P5a) after the world
has streamed in: the scene's background (what both renderers clear to) and its fog colour (what three's fog mixes
toward; the core's layers read it from the scene too). The sky dome is an owner like any other: hidden unless named.
HTML over the canvas (HUD, minimap) is hidden for the shot.

Launches: settings are per origin and read once at load, so each side is its own launch: two game starts per group of
poses (place, tier, time, weather, vehicle), however many poses share it.

Out (DIR): per pose <name>.a.png (side a), <name>.b.png, <name>.diff.png (|a-b| x 4), and parity.json: per pose the
mean absolute difference (0-255, all pixels and channels) and the share of pixels with any channel over 8/255 apart,
pass/fail against --max-mad / --max-over. Exits 1 if any pose fails. Needs numpy and Pillow (pip install numpy pillow).
"""
import argparse, asyncio, base64, io, json, os, shutil, sys, tempfile, time
import websockets
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import free_port, start_server, launch_chrome, CDP  # noqa: E402
from goto import poses_of, start_flight, place_pose, stream_round, lift_view, S  # noqa: E402

try:
    import numpy as np
    from PIL import Image
except ImportError:
    sys.exit('parity.py needs numpy and Pillow: pip install numpy pillow')

# layers drawn in New only: the module whose classic(THREE, F) makes their Classic stand-in
CLASSIC_SIDES = {'dev.grid': 'src/gfx/layers/devGrid.js'}
# layers that are some of a Classic owner's objects (a port of part of it): the owner shown, its other objects taken off
# the camera's layers (layer 30, their whole subtree, so their own visibility changes don't bring them back), and page JS
# run as the flight starts to switch Classic to what the port draws so far (src/gfx/LAYERS.md "Buildings")
CLASSIC_PARTS = {
    'world.towns.city': {
        'owner': 'world.towns.group',
        # (the city's wall meshes: its material or its twins; not its roof furniture (instanced), skyline blocks or far city)
        'keep': "((o, F) => { const C = F.world.towns?.city, m = C?.mat; if (!m || o.isInstancedMesh || (o.material !== m && o.material !== m.solidTwin && o.material !== m.cutTwin)) return false;"
                " for (const B of C.sky?.values() || []) if (B.mesh === o) return false; return true; })",
        # (far cells drawn near, FAR.d; the far skyline off, SKY.on: each far group its own mesh)
        'before': "(async () => { (await import(new URL('src/realCity.js', location.href).href)).FAR.d = Infinity; (await import(new URL('src/skyline.js', location.href).href)).SKY.on = false; return 1; })()",
        # (both modes, after a pose's streaming: the tall groups still queued built now (realCity.js tallFlush, as the tests
        # do), then, in New, the frames until the layer has every record in the core: its uploads are a few MB a frame)
        'prep': "(async () => { const C = __S.F.world.towns?.city; C?.tallFlush?.(); for (let n = 0; n < 900 && C?.core?.made.length; n++) await new Promise((r) => requestAnimationFrame(r)); return C?.core?.made.length ?? 0; })()",
    },
}
PARTS_JS = '{' + ', '.join(f"{json.dumps(k)}: {{ owner: {json.dumps(v['owner'])}, keep: {v['keep']} }}" for k, v in CLASSIC_PARTS.items()) + '}'

# page side: show only the named layers (Classic: by owner name; New: the core's registry); pin the sky; hide the HTML
SHOW_ONLY = """(async (want, sky) => {
  const F = __S.F, T3 = __S.THREE, keep = new Set(want), out = { owners: [], shown: [] };
  if (sky) { const col = new T3.Color().setStyle(sky, T3.SRGBColorSpace); F.scene.background = col.clone(); if (F.scene.fog) F.scene.fog.color.copy(col); } /* (--sky none: the real sky) */
  const col = new T3.Color().setStyle(sky, T3.SRGBColorSpace);
  F.scene.background = col.clone(); if (F.scene.fog) F.scene.fog.color.copy(col);
  /* (and what else of the sky table reaches the ground's fog and light (#642 P1): Low's lite fog's horizon ring and zenith
     (shaders.js FOG_RING, fitted to the table) and envLite's horizon and zenith (World.updateEnv, from World.atmo): the
     pinned colour in both modes, the lite fog's per-frame sums done again with it. New mode's stand-in sky has no table) */
  const SH = await import(new URL('src/shaders.js', location.href).href), R = SH.FOG_RING;
  R.a.copy(col); R.z.copy(col); R.b.setRGB(0, 0, 0); R.k.setRGB(0, 0, 0); R.p.setRGB(0, 0, 0);
  for (const k of ['horizon', 'zenith']) F.world.atmo?.[k]?.copy?.(col);
  SH.FOG.envLiteHz.value.copy(col); SH.FOG.envLiteZen.value.copy(col);
  if (F.scene.fog?.isFogLite) SH.setLiteFog(F.scene.fog.color, __S.rig.cam.position.y);
  if (__S.gfx.renderer === 'classic') {
    const { ownerLabels } = await import(new URL('src/gpuBench.js', location.href).href), lab = ownerLabels([[F.world, 'world.'], [F, 'F.']]);
    const key = (o) => (lab.get(o) || o.name || 'misc_' + o.type).replace(/\\s+/g, '_').slice(0, 40);
    const owners = [...F.scene.children.filter((o) => o !== F.world.group), ...F.world.group.children];
    for (const o of owners) { if (o.isLight || o.isCamera) continue; const k = key(o); out.owners.push(k); if (!keep.has(k)) o.visible = false; else out.shown.push(k); } /* (a kept owner keeps the game's own visibility: the detail patch hidden from high up stays hidden) */
  /* (Low's lite fog: its in-scattered colour is the sky ring fitted from the sky table, sky.js, and its glow the sun's
     colour from it; New mode has no sky table yet. Pinned too: no sky mix (the ring is the pinned colour), a fixed glow,
     the per-frame sums made again for the camera, as World.update makes them) */
  { const { FOG, setLiteFog } = await import(new URL('src/shaders.js', location.href).href); FOG.fogSkyMix.value = 0; FOG.fogSunColor.value.setRGB(1, 0.9, 0.7);
    const cam = __S.rig?.cam; cam?.updateMatrixWorld?.(); setLiteFog(col, cam ? cam.matrixWorld.elements[13] : 0); }
  if (__S.gfx.renderer === 'classic') {
    const { ownerLabels } = await import(new URL('src/gpuBench.js', location.href).href), lab = ownerLabels([[F.world, 'world.'], [F, 'F.']]);
    const key = (o) => (lab.get(o) || o.name || 'misc_' + o.type).replace(/\\s+/g, '_').slice(0, 40);
    const owners = [...F.scene.children.filter((o) => o !== F.world.group), ...F.world.group.children], parts = __PARTS;
    for (const [id, p] of Object.entries(parts)) if (keep.has(id)) keep.add(p.owner);
    for (const o of owners) { if (o.isLight || o.isCamera) continue; const k = key(o); out.owners.push(k); o.visible = keep.has(k); if (o.visible && want.includes(k)) out.shown.push(k);
      for (const [id, p] of Object.entries(parts)) if (p.owner === k) { out.owners.push(id); if (want.includes(id)) { out.shown.push(id); if (!want.includes(k)) for (const c of o.children) if (!p.keep(c, F)) c.traverse((x) => x.layers.set(30)); } } }
  } else {
    const L = __S.gfx.core.layers; if (!L) throw new Error('the render core is not running: ' + __S.gfx.core.failed);
    L.only(want); const rep = L.report(); out.owners = Object.keys(rep); out.shown = out.owners.filter((k) => keep.has(k));
    const failed = Object.entries(rep).filter(([, r]) => r.failed); if (failed.length) out.failed = failed;
    out.coreErrors = __S.gfx.core.errors.length;
  }
  out.owners = [...new Set(out.owners)]; out.shown = [...new Set(out.shown)]; /* ('misc_<type>': an unnamed owner; several share the name) */
  if (!document.getElementById('parity-css')) { const st = document.createElement('style'); st.id = 'parity-css'; st.textContent = '* { visibility: hidden !important; transition: none !important } canvas#c { visibility: visible !important }'; /* (transition: none: a HUD message mid-transition, style.css #h-center, kept its visibility for the shot) */ document.head.appendChild(st); }
  await new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }); /* (a few frames drawn with it all in place) */
  return out;
})""".replace('__S', S).replace('__PARTS', PARTS_JS)


def classic_sides(layers):
    js = [f"(await import(new URL({json.dumps(CLASSIC_SIDES[l])}, location.href).href)).classic({S}.THREE, {S}.F)" for l in layers if l in CLASSIC_SIDES]
    pre = ' '.join(f"await {CLASSIC_PARTS[l]['before']};" for l in layers if CLASSIC_PARTS.get(l, {}).get('before'))
    if not js and not pre:
        return ''
    return f"(async () => {{ {pre} for (const o of [{', '.join(js)}]) {S}.F.scene.add(o); return 1; }})()"


async def launch(cdp, origin, renderer, tier):
    """One game launch with this renderer: settings written for the origin first (read once at load)."""
    await cdp.send('Page.navigate', url=origin + '/icon.svg')
    await cdp.wait_for("document.readyState === 'complete'", 30, 'a page of the origin')
    await cdp.js(f"""(() => {{ const k = 'skywright.settings', s = JSON.parse(localStorage.getItem(k) || '{{}}');
        Object.assign(s, {{ renderer: {json.dumps(renderer)}, quality: {json.dumps(tier)}, resolution: '1', smoothEdges: true, analytics: false }});
        s.v = Math.max(3, s.v || 0); /* (main.js moves a settings record without v onto quality Auto: say it is current) */
        localStorage.setItem(k, JSON.stringify(s)); return 1; }})()""")
    await cdp.send('Page.navigate', url=origin + '/')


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
    profile = tempfile.mkdtemp(prefix='skyparity-'); proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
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
                        for prep in [CLASSIC_PARTS[l]['prep'] for l in want if CLASSIC_PARTS.get(l, {}).get('prep')]:
                            await cdp.js(prep.replace('__S', S), timeout=120); await stream_round(cdp, r, True, 1, a.later)
                            await cdp.js(prep.replace('__S', S), timeout=120)
                        await lift_view(cdp, r)
                        if a.js:
                            await cdp.js(f'(() => {{ const __sky = {S}; {a.js}; return 1; }})()', timeout=60)
                        inf = await cdp.js(f'{SHOW_ONLY}({json.dumps(want)}, {json.dumps(None if a.sky == "none" else a.sky)})', timeout=60)
                        shot = await cdp.send('Page.captureScreenshot', format='png')
                        png = base64.b64decode(shot['data'])
                        path = os.path.join(a.out, f"{r['name']}.{side}.png"); open(path, 'wb').write(png)
                        shots.setdefault(r['name'], {})[side] = png
                        info.setdefault(r['name'], {})[side] = {'renderer': renderer, 'layers': want, **inf, 'png': os.path.abspath(path)}
                        missing = [x for x in want if x not in inf['owners']]
                        if missing:
                            print(f"  {r['name']} {side}: no layer named {', '.join(missing)} in {renderer} (has: {', '.join(inf['owners'])})", flush=True)
    finally:
        proc.kill(); srv.shutdown(); shutil.rmtree(profile, ignore_errors=True)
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
    ap.add_argument('--sky', default='#9fb8d0', help="the sky and fog colour both sides get (sRGB hex); 'none': no pin, each side's own sky and fog colours (the sky layer's port, #642 P5a)")
    ap.add_argument('--js', default='', help="page JS run on both sides before each shot (window.__sky is in scope as __sky), e.g. to pin an animation: '__sky.F.world.sky.material.uniforms.uTime.value = 0' (the stars' twinkle)")
    ap.add_argument('--size', default='1280x720'); ap.add_argument('--wait', type=float, default=4, help='streaming rounds per pose (goto.py --wait)')
    ap.add_argument('--port', type=int, default=0, help='static server port (default: a free one)')
    ap.add_argument('--later', action='store_true', help="run the World's deferred builds (World.later: tall groups far from the start) while streaming, as goto.py --later")
    sys.exit(asyncio.run(main(ap.parse_args())))
