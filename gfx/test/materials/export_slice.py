#!/usr/bin/env python3
"""Export one NYC Low slice from the running game (the trial's exporter, #640, copied for the owned-material check, #642).

Starts the game once in headless system Chrome (tools/test/smoke.py helpers), NYC, quality low, puts the camera at
each pose (goto.py's way: paused flight, world stepped from the camera until streaming settles), then the in-page
module gfx/test/materials/tools/capture.js dumps the visible building + ground meshes within a radius: geometry, world
matrices, the per-draw uniform values and final GLSL of each program, textures, camera, fog, light, canvas.

  python3 gfx/test/materials/export_slice.py                 (both poses -> gfx/test/materials/snapshot/)
  python3 gfx/test/materials/export_slice.py --probe         (only print what is drawn around each pose)
  python3 gfx/test/materials/export_slice.py --poses eye --hour 22 --out snapshot_night
                                                             (the time of day set first: the night bench's uniforms,
                                                             tools/night_uniforms.py; #642 facade night)
  python3 gfx/test/materials/export_slice.py --hangar --port 9260
                                                             (the hangar at Low, no flight: the empty hangar settled, its
                                                             camera at (14, 7, 16) on (0, 3, -6), the floor and the cladding
                                                             batch (env_floor, env_clad) captured -> snapshot/hangar.json; then
                                                             tools/bench_surfaces.py --pose hangar; #642 hangar pixel cost)
  python3 gfx/test/materials/export_slice.py --vehicle Kestrel --port 9262
                                                            (#642 vehicle lean: the hangar with that stock design loaded, every
                                                             mesh of it captured -> snapshot/vehicle.json; then
                                                             tools/bench_surfaces.py --pose vehicle)

Nothing under src/ is changed: the game is driven through window.__sky from outside. Port 8920, one reused Chrome
profile (--profile; delete it when done).
"""
import argparse, asyncio, base64, gzip, json, os, sys, time
import websockets
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'test'))
from smoke import start_server, launch_chrome, free_port, CDP  # noqa: E402

S = 'window.__sky'
# camera on Sixth Avenue (Avenue of the Americas) at W 42nd St, looking up the avenue to W 50th St
POSES = [
    {'name': 'street', 'cam': [40.7546, -73.98414], 'look': [40.7600, -73.98024], 'up': 45, 'lookUp': 25, 'radius': 700},
    {'name': 'cruise', 'cam': [40.7520, -73.9864], 'look': [40.7620, -73.9790], 'up': 150, 'lookUp': 0, 'radius': 1500},
    # low over the Sixth Avenue / W 43rd St junction, looking down at it: lane lines, crossings, junction mouths (#642 roads)
    {'name': 'junction', 'cam': [40.75505, -73.98420], 'look': [40.75560, -73.98370], 'up': 18, 'lookUp': 0, 'radius': 400},
    # street level (#642 pixel cost): a driver's eye 2 m over Sixth Avenue at W 42nd St, looking up the avenue (facades, tarmac
    # with markings, pavements, layout ground fill the screen: the surfaces the per-surface bench draws, bench_globals.html)
    {'name': 'eye', 'cam': [40.7546, -73.98414], 'look': [40.7600, -73.98024], 'up': 2, 'lookUp': 8, 'radius': 400},
]


async def stream(cdp, steps):
    for _ in range(steps):
        # (goto.py --later's way: stepped as __sky.advance steps it, and the World's deferred builds run, so the far
        # tall groups are their real buildings, not their stand-ins)
        await cdp.js(f"""(async () => {{ const F = {S}.F, cam = {S}.rig.cam, SC = await import(new URL('src/stepClock.js', location.href).href);
            SC.stepping(() => {{ for (let i = 0; i < 20; i++) {{ SC.stepTick(1 / 60); F.world.update(1 / 60, cam, cam.position.clone().set(0, 0, 0), []); F.world.towns?.update(1 / 60, F.world.t, null, cam.position); F.world.flora?.update?.(cam.position); }} }});
            const t0 = performance.now(), L = F.world.later; while (L?.length && performance.now() - t0 < 400) L.shift()();
            F.world.roadGroup?.userData.update?.(cam.position, 1e5, 3000); return F.world.later?.length || 0; }})()""", timeout=300)
        await asyncio.sleep(1)


HANGAR = {'name': 'hangar', 'hangar': True, 'meshes': ['env_floor', 'env_clad'], 'texPrefix': 'hangar_', 'cam': [14, 7, 16], 'target': [0, 3, -6]}
# (tools/gfx/hangar_shots.py's settle: textures, props, the reflection bake and the floor's sun bake done, then frames drawn)
SETTLE = """(async () => { const h = window.__sky.hangar, fr = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
    for (let k = 0; k < 1200 && (h.env.restoring || h.env.loading || h.job || !h.env.props || h.crewLodLater || h.oldBatch); k++) { h.needsRender = true; await fr(1); }
    h.needsRender = true; await fr(%d); return h.env.loading; })()"""


VEHICLE = {'name': 'vehicle', 'hangar': True, 'vehicle': True, 'meshes': [], 'texPrefix': 'veh_'}


async def hangar(cdp, out, origin, vehicle=None):
    """the hangar at Low in Classic, no flight (#642 hangar pixel cost): the floor and the cladding batch; with vehicle (a
    stock design's name, #642 vehicle lean): that design loaded and every mesh of it captured, seen from its left side"""
    p = VEHICLE if vehicle else HANGAR
    await cdp.js(f"""(() => {{ const k = 'skywright.settings', s = JSON.parse(localStorage.getItem(k) || '{{}}'); s.renderer = 'classic'; s.quality = 'low'; localStorage.setItem(k, JSON.stringify(s));
        localStorage.setItem('skywright.flight', JSON.stringify({{ time: 10 }})); return 1; }})()""")
    await cdp.send('Page.navigate', url=origin + '/')
    await cdp.wait_for(f"{S} && {S}.hangar && {S}.presets.length && !document.getElementById('splash')", 120, 'boot')
    got = await cdp.js(f'[{S}.gfx.renderer, {S}.settings.quality].join()')
    if got != 'classic,low': raise SystemExit(f'renderer, quality {got}: wanted classic,low')
    d = f"{S}.presets.find((p) => p.name === {json.dumps(vehicle)})" if vehicle else "{ name: 'My Vehicle', parts: [] }"
    await cdp.js(f"(() => {{ const h = {S}.hangar; h.load({d}); h.cancelPlacing?.(); h.sel = -1; h.updateSelection?.(); return 1; }})()")
    await cdp.js(SETTLE % 30, timeout=180)
    if vehicle:  # (the design's left side, a little above: the camera the snapshot's on-screen picks use)
        cam = await cdp.js(f"""(() => {{ const S = {S}, T = S.THREE, g = S.hangar.designGroup; g.updateMatrixWorld(true); const b = new T.Box3().setFromObject(g), c = b.getCenter(new T.Vector3()), r = b.getSize(new T.Vector3()).length() / 2;
            return [[c.x - 1.3 * r, c.y + 0.35 * r, c.z + 0.2 * r], [c.x, c.y, c.z]]; }})()""")
        p = {**p, 'cam': cam[0], 'target': cam[1]}
        await cdp.js(f"(() => {{ const h = {S}.hangar; h.unbatch(); h.batchOff = true; h.needsRender = true; return 1; }})()")  # (every mesh drawn by itself: the batches' multi-draw is not recorded)
    await cdp.js(f"""(() => {{ const h = {S}.hangar; h.camera.position.set(...{p['cam']}); h.controls.target.set(...{p['target']}); h.controls.update(); h.updateNear?.(true); h.needsRender = true;
        document.querySelectorAll('#modal-root').forEach((e) => (e.style.display = 'none')); return 1; }})()""")
    left = await cdp.js(SETTLE % 10, timeout=120)
    print(f'hangar settled (loading {left})', flush=True)
    await cdp.js(f"import(new URL('gfx/test/materials/tools/capture.js', location.href).href).then((m) => (window.__cap = m, 1))")
    pose = {k: v for k, v in p.items() if k not in ('cam', 'target')}
    r = json.loads(await cdp.js(f"window.__cap.exportSlice({json.dumps(pose)}).then(JSON.stringify)", timeout=600))
    for f in r.pop('files'):
        b = base64.b64decode(f['b64']); gz = f['name'].endswith(('.bin', '.raw'))
        open(os.path.join(out, f['name'] + ('.gz' if gz else '')), 'wb').write(gzip.compress(b, 6) if gz else b)
    json.dump(r, open(os.path.join(out, p['name'] + '.json'), 'w'), separators=(',', ':'))
    print(f"{p['name']}: {r['stats']} meshes {r.get('meshNames')}", flush=True)


async def main(a):
    srv = start_server(a.port); origin = f'http://127.0.0.1:{a.port}'
    os.makedirs(a.profile, exist_ok=True)
    proc, ws_url = launch_chrome(free_port(), a.profile, '1280,800')
    out = os.path.join(HERE, a.out); os.makedirs(out, exist_ok=True)
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); await cdp.send('Runtime.enable')
            t0 = time.time()
            if a.vehicle:
                await cdp.send('Page.navigate', url=origin + '/')
                await cdp.wait_for(f'{S} && {S}.hangar', 90, 'boot')
                await hangar(cdp, out, origin, a.vehicle)
                return
            if a.hangar:
                await cdp.send('Page.navigate', url=origin + '/')
                await cdp.wait_for(f'{S} && {S}.hangar', 90, 'boot')
                await hangar(cdp, out, origin)
                return
            await cdp.send('Page.navigate', url=origin + '/')
            await cdp.wait_for(f'{S} && {S}.hangar && {S}.presets.length', 90, 'boot')
            await cdp.wait_for("!document.getElementById('splash')", 60, 'splash')
            await cdp.js(f"""(() => {{ Object.assign({S}.flightCfg, {{location: 'nyc', online: false, mode: 'free', start: 'runway'}}); {S}.settings.quality = 'low';
                {S}.hangar.load({S}.presets[0]); {S}.startFlight(); return 1; }})()""")
            await cdp.wait_for(f'{S}.F && {S}.F.t > 0.5 && !{S}.F.warm', 300, 'flight')
            print(f'game started in {time.time() - t0:.1f} s', flush=True)
            if a.hour is not None:  # (parity_all.py settle_time's way: the World's lighting applied for that hour and drawn)
                h = await cdp.js(f"""(async () => {{ const F = {S}.F, raf = () => new Promise((r) => requestAnimationFrame(r)); F.world.setTime({a.hour});
                    for (let i = 0; i < 6; i++) await raf(); F.world.applyLighting(); for (let i = 0; i < 6; i++) await raf(); return F.world.time; }})()""", timeout=120)
                print(f'time of day {h}', flush=True)
            await cdp.js(f"import(new URL('gfx/test/materials/tools/capture.js', location.href).href).then((m) => (window.__cap = m, 1))")
            done = []
            for p in [p for p in POSES if not a.poses or p['name'] in a.poses.split(',')]:
                t1 = time.time()
                await cdp.js(f"""(async () => {{ const F = {S}.F, cam = {S}.rig.cam, p = {json.dumps(p)}; F.paused = true;
                    const {{ toLocal }} = await import(new URL('src/realworld.js', location.href).href);
                    const [cx, cz] = toLocal(F.world.real.meta, ...p.cam), [lx, lz] = toLocal(F.world.real.meta, ...p.look);
                    const gy = (x, z) => F.world.heightAt(x, z); /* (the terrain, not a roof) */
                    window.__pose = {{ c: [cx, gy(cx, cz) + p.up, cz], l: [lx, gy(lx, lz) + p.lookUp, lz] }};
                    cam.position.set(...window.__pose.c); cam.up.set(0, 1, 0); cam.lookAt(...window.__pose.l); cam.updateProjectionMatrix();
                    F.ac.x.set(cx, gy(cx, cz) - 50, cz); F.ac.syncVisual?.(); /* (the player's plane out of the shot: under the street) */
                    document.querySelectorAll('#modal-root').forEach((e) => (e.style.display = 'none')); return 1; }})()""", timeout=60)
                await stream(cdp, a.wait)
                # re-aim (stepping may not move the camera, but be sure) and re-measure the ground under it once streamed
                await cdp.js(f"""(() => {{ const F = {S}.F, cam = {S}.rig.cam, P = window.__pose; cam.position.set(...P.c); cam.lookAt(...P.l); cam.updateMatrixWorld(); return 1; }})()""")
                if a.hour is not None:  # (again after streaming: the stepped world keeps its time, but be sure)
                    await cdp.js(f"(async () => {{ const F = {S}.F; F.world.setTime({a.hour}); F.world.applyLighting(); return 1; }})()", timeout=60)
                await asyncio.sleep(1.5)  # (a few drawn frames: programs current, culling and LOD at this pose)
                print(f"{p['name']}: streamed in {time.time() - t1:.1f} s", flush=True)
                if a.probe:
                    shot = await cdp.send('Page.captureScreenshot', format='png')
                    open(os.path.join(out, f"probe_{p['name']}.png"), 'wb').write(base64.b64decode(shot['data']))
                    print(json.dumps(json.loads(await cdp.js(f"JSON.stringify(window.__cap.summary({p['radius']}))", timeout=60)), indent=1), flush=True)
                    continue
                r = json.loads(await cdp.js(f"window.__cap.exportSlice({json.dumps(p)}).then(JSON.stringify)", timeout=600))
                for f in r.pop('files'):  # (binary data gzipped: the page inflates it with DecompressionStream)
                    b = base64.b64decode(f['b64']); gz = f['name'].endswith(('.bin', '.raw'))
                    open(os.path.join(out, f['name'] + ('.gz' if gz else '')), 'wb').write(gzip.compress(b, 6) if gz else b)
                json.dump(r, open(os.path.join(out, p['name'] + '.json'), 'w'), separators=(',', ':'))
                print(f"{p['name']}: {r['stats']}", flush=True)
                done.append(p['name'])
            if not a.probe:
                json.dump({'poses': done, 'made': time.strftime('%Y-%m-%d %H:%M:%S')}, open(os.path.join(out, 'index.json'), 'w'))
    finally:
        proc.kill(); srv.shutdown()


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--probe', action='store_true'); ap.add_argument('--hangar', action='store_true', help='the hangar at Low instead of the poses (no flight): snapshot/hangar.json'); ap.add_argument('--vehicle', default=None, help='a stock design in the hangar at Low, every mesh of it (#642 vehicle lean): snapshot/vehicle.json'); ap.add_argument('--port', type=int, default=8920)
    ap.add_argument('--poses', default='', help='comma-separated pose names (default: all)')
    ap.add_argument('--hour', type=float, default=None, help='the time of day to set before the poses (default: the flight\'s own)')
    ap.add_argument('--out', default='snapshot', help='the folder under gfx/test/materials/ to write to')
    ap.add_argument('--wait', type=int, default=10, help='streaming steps per pose (each 20 world updates + 1 s)')
    ap.add_argument('--profile', default=os.environ.get('SPIKE_PROFILE') or os.path.join(ROOT, '.cache', 'gfx-chrome-profile'))
    asyncio.run(main(ap.parse_args()))
