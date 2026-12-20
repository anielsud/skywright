#!/usr/bin/env python3
"""What New mode does not draw, per map (#642 world rest): in a Classic flight at Low, every top-level owner (the scene's
and the World group's children, named as Settings > Measure graphics speed names them: gpuBench.js ownerLabels) with
drawn meshes that no New layer of its name, no part spec's keep and no 'objects' spec covers (tools/test/parity_layers/,
as the renderer comparison restricts Classic), after every spec's prep has run (they name the unnamed owners: the
airport's, the traffic's). Per owner: the meshes left, their triangles (instances counted) and their share of the screen
(only they drawn into a 320 x 180 target from the pose's camera, black elsewhere).

  python3 tools/gfx/ownerdump.py --out DIR [--maps islands,nyc,canyon,lauterbrunnen] [--pose '{"at": [0, -1500], "dist": 3000, "elev": 30}']

Out: DIR/<map>.json (every owner, 'drawn' ones too) and the table of the rest printed. Hidden owners (the space view's
below 5 km, rain in clear weather) are not counted: give a pose and weather where they show to see them.
"""
import argparse, asyncio, json, os, shutil, subprocess, sys, tempfile
import websockets
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'test'))
from smoke import ROOT, free_port, start_server, launch_chrome, CDP  # noqa: E402
from goto import start_flight, place_pose, stream_round  # noqa: E402
from parity import launch  # noqa: E402

DUMP = r"""(async () => {
  const S = window.__sky, F = S.F, T3 = S.THREE, renderer = S.renderer, cam = S.rig.cam;
  const LM = await import(new URL('src/gfx/layers.js', location.href).href); await import(new URL('src/gfx/layers/index.js', location.href).href);
  const IDS = new Set(LM.layerDefs().map((d) => d.id)), SP = (await (await fetch(new URL('tools/test/parity_layers/specs.json', location.href).href, { cache: 'no-store' })).json()).layers;
  for (const p of new Set(Object.values(SP).map((v) => v.prep).filter(Boolean))) { try { await (0, eval)(p.replace(/__S/g, 'window.__sky')); } catch { /* (a prep for what this place lacks) */ } }
  const { ownerLabels } = await import(new URL('src/gpuBench.js', location.href).href);
  const lab = ownerLabels([[F.world, 'world.'], [F, 'F.']]);
  const top = [...F.scene.children.filter((o) => o !== F.world.group), ...F.world.group.children].filter((o) => !o.isLight && !o.isCamera);
  const parts = Object.entries(SP).filter(([, v]) => v.owner).map(([id, v]) => ({ owner: v.owner, keep: (0, eval)(v.keep || '(() => false)') }));
  const objs = new Set(); for (const v of Object.values(SP)) if (v.objects) { try { for (const o of (0, eval)(v.objects)(F) || []) o?.traverse((y) => objs.add(y)); } catch { /* */ } }
  const tri = (o) => { const g = o.geometry; if (!g) return 0; const n = g.index ? g.index.count : g.attributes.position?.count || 0, dr = g.drawRange, c = Math.min(n, dr.count === Infinity ? n : dr.count);
    return (o.isPoints ? c : o.isLine ? c / 2 : c / 3) * (o.isInstancedMesh ? o.count : 1) * (g.isInstancedBufferGeometry && g.instanceCount !== Infinity ? g.instanceCount : 1); };
  const vis = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  const rows = [];
  for (const o of top) {
    const name = (lab.get(o) || o.name || 'misc_' + o.type).replace(/\s+/g, '_').slice(0, 40), layer = IDS.has(name), ps = parts.filter((p) => p.owner === name), left = [];
    const kept = (c) => ps.some((p) => { try { return p.keep(c, F); } catch { return false; } });
    if (!layer) for (const c of (ps.length ? o.children : [o])) { if (ps.length && kept(c)) continue; c.traverse((x) => { if ((x.isMesh || x.isPoints || x.isLine) && vis(x) && x.layers.test(cam.layers) && !objs.has(x) && tri(x) > 0) left.push(x); }); }
    const names = new Set(); for (const x of left) if (names.size < 5) names.add((x.name || x.material?.name || x.type).slice(0, 28));
    rows.push({ o, left, name, status: layer || !left.length ? 'drawn' : ps.length ? 'part' : 'unported', meshes: left.length, tris: Math.round(left.reduce((n, x) => n + tri(x), 0)), sample: [...names] });
  }
  const rt = new T3.WebGLRenderTarget(320, 180), buf = new Uint8Array(320 * 180 * 4), bg = F.scene.background, fog = F.scene.fog, masks = new Map();
  F.scene.background = new T3.Color(0, 0, 0); F.scene.fog = null; F.scene.traverse((x) => masks.set(x, x.layers.mask));
  for (const r of rows) {
    if (!r.left.length) { r.screen = 0; continue; }
    const want = new Set(r.left); F.scene.traverse((x) => { x.layers.mask = want.has(x) ? masks.get(x) : (x.isMesh || x.isPoints || x.isLine || x.isSprite ? 1 << 30 : masks.get(x)); });
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(F.scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, 320, 180, buf);
    let n = 0; for (let k = 0; k < buf.length; k += 4) if (buf[k] | buf[k + 1] | buf[k + 2]) n++;
    r.screen = +(100 * n / (320 * 180)).toFixed(2);
  }
  for (const [x, m] of masks) x.layers.mask = m; F.scene.background = bg; F.scene.fog = fog; renderer.setRenderTarget(null); rt.dispose();
  return JSON.stringify(rows.map(({ o, left, ...r }) => r));
})()"""


async def main(a):
    subprocess.run([sys.executable, os.path.join(ROOT, 'tools/test/parity_specs.py')], check=True, stdout=subprocess.DEVNULL)
    os.makedirs(a.out, exist_ok=True)
    port = free_port(); srv = start_server(port); origin = f'http://127.0.0.1:{port}'
    profile = tempfile.mkdtemp(prefix='skydump-'); proc, ws_url = launch_chrome(free_port(), profile, '1280,720')
    pose = json.loads(a.pose); pose.setdefault('name', 'dump')
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); await cdp.send('Runtime.enable')
            for loc in a.maps.split(','):
                await launch(cdp, origin, 'classic', 'low')
                await start_flight(cdp, loc, 'low', a.time, a.weather or None, None)
                await place_pose(cdp, pose); await stream_round(cdp, pose, False, a.wait, True)
                rows = json.loads(await cdp.js(DUMP, timeout=300))
                json.dump(rows, open(os.path.join(a.out, loc + '.json'), 'w'), indent=1)
                print(f'== {loc}\n{"owner":42} {"status":9} {"meshes":>6} {"tris":>9} {"screen%":>8}  sample', flush=True)
                for r in sorted(rows, key=lambda r: (r['status'] != 'unported', -r['tris'])):
                    if r['status'] != 'drawn': print(f"{r['name']:42} {r['status']:9} {r['meshes']:6} {r['tris']:9} {r['screen']:8}  {', '.join(r['sample'])[:90]}", flush=True)
    finally:
        proc.kill(); srv.shutdown(); shutil.rmtree(profile, ignore_errors=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', required=True); ap.add_argument('--maps', default='islands,nyc,canyon,lauterbrunnen')
    ap.add_argument('--pose', default='{"at": [0, -1500], "dist": 3000, "elev": 30, "heading": 0, "noLift": true}')
    ap.add_argument('--time', type=float, default=12); ap.add_argument('--weather', default=''); ap.add_argument('--wait', type=float, default=4)
    asyncio.run(main(ap.parse_args()))
