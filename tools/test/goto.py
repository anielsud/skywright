#!/usr/bin/env python3
"""Look again at a 🐞 report: starts the game headless at the report's place, time, weather and quality with the same
vehicle where it was (pos/quat), pauses, puts the camera exactly where the player's was (cam/look/fov), lets the
world stream in around it and takes a picture. Or many pictures in one launch: give several reports, or a JSON list of
poses. A pose is a report, or just {location, at: [x, z], dist?, elev?, heading?, name?} (looks at that ground spot).
If something blocks the view (a tree, a hill), the camera is raised round its subject until clear; noLift: true keeps it.
Chrome starts once; the game starts once per place (and quality, time, weather, vehicle), however many poses it has.

  python3 tools/test/goto.py reports/<report>.json [--out shot.png] [--size 1280x720] [--wait 8]
  python3 tools/test/goto.py poses.json other.json --out shots/      (one PNG per pose, named by its 'name')
  python3 tools/test/goto.py poses.json --out after/ --query layout=0 (the page's query string: a flag to try)
A pose's own 'query' (e.g. "" or "layout=0") overrides --query for it: one launch can shoot with and without a flag.
A query with a path first (e.g. "_main/?layout=0") loads the copy of the game served there (say, main's, put under the
root): one launch can shoot two versions.

(The report JSON is what tools/analytics/reports.py saves.) Same requirements as smoke.py.
"""
import argparse, asyncio, base64, json, os, sys, tempfile, shutil, time
import websockets
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import free_port, start_server, launch_chrome, CDP  # noqa: E402

S = 'window.__sky'
RES = '1'  # (--resolution)


def poses_of(paths):
    out = []
    for path in paths:
        r = json.load(open(path))
        for i, x in enumerate(r if isinstance(r, list) else [r]):
            x.setdefault('name', os.path.splitext(os.path.basename(path))[0] + (f'_{i}' if isinstance(r, list) else ''))
            out.append(x)
    return out


async def start_flight(cdp, loc, tier, tod, weather, vehicle, start=None, before=''):
    """The page just navigated: wait for the hangar, start a free flight (offline) at a place, time, weather and quality
    with a vehicle (a preset's name, else the first), and wait until it flies. before: page JS run as the flight starts
    (F exists, its first frames not yet drawn may have been). Returns the time the start was pressed."""
    await cdp.wait_for(f'{S} && {S}.hangar && {S}.presets.length', 60, 'boot')
    await cdp.wait_for("!document.getElementById('splash')", 30, 'splash')
    cfg = {'location': loc, 'online': False, 'mode': 'free', 'start': start or 'runway'}
    if tod is not None: cfg['time'] = tod
    if weather: cfg['weather'] = weather
    await cdp.js(f"""(() => {{ Object.assign({S}.flightCfg, {json.dumps(cfg)}); {S}.settings.quality = {json.dumps(tier)}; {S}.settings.resolution = {json.dumps(RES)}; /* (never Auto: two shots of one pose would differ by how busy the machine was) */
        const d = {S}.presets.find((p) => p.name === {json.dumps(vehicle)}) || {S}.presets[0]; {S}.hangar.load(d); {S}.startFlight(); return d.name; }})()""")
    t_go = time.time()
    if before:
        await cdp.wait_for(f'{S}.F', 240, 'the flight to be made')
        await cdp.js(before, timeout=60)
    await cdp.wait_for(f'{S}.F && {S}.F.t > 0.5 && !{S}.F.warm', 240, 'flight')
    return t_go


async def place_pose(cdp, r):
    """Pause the flight and put the vehicle and the camera where a pose says (a report's pos/quat/cam/look, or a simple
    {at, dist, elev, heading}); window.__gotoT is what the shot is of."""
    await cdp.js(f"""(() => {{ const F = {S}.F, ac = F.ac, cam = {S}.rig.cam, r = {json.dumps(r)}; F.paused = true; window.__gotoPose = r; /* (the pose itself: a parity_layers shot can read its own fields) */
        let p = r.pos, q = r.quat || [0, 0, 0, 1], c = r.cam, l = r.look;
        if (!c) {{ // a simple pose: {{at: [x, z], dist, elev (deg), heading (deg)}} looks at that spot on the ground
          const [x, z] = r.at, y = F.world.groundAt(x, z, 1e4)?.h ?? F.world.heightAt(x, z);
          const d = r.dist ?? 60, e = (r.elev ?? 35) * Math.PI / 180, h = (r.heading ?? 0) * Math.PI / 180;
          l = [Math.sin(h) * Math.cos(e), -Math.sin(e), -Math.cos(h) * Math.cos(e)];
          c = [x - l[0] * d, y - l[1] * d, z - l[2] * d]; p = p || [x, y + 1, z];
        }}
        window.__gotoT = r.at ? [c[0] + l[0] * (r.dist ?? 60), c[1] + l[1] * (r.dist ?? 60), c[2] + l[2] * (r.dist ?? 60)] : [p[0], p[1], p[2]]; // (what the shot is of: the spot, or the vehicle)
        ac.x.set(p[0], p[1], p[2]); ac.q.set(q[0], q[1], q[2], q[3]); ac.v?.set(0, 0, 0); ac.w?.set?.(0, 0, 0); ac.syncVisual?.();
        window.__gotoEye = r.eye ? cam.position.clone().set(r.eye[0], F.world.heightAt(r.eye[0], r.eye[1]) + (r.eye[2] ?? 300), r.eye[1]) : null; /* (eye: [x, z, height]: near and far are chosen as from there) */ import(new URL('src/showK.js', location.href).href).then((m) => {{ m.LOD_EYE.at = window.__gotoEye; }});
        cam.position.set(c[0], c[1], c[2]); if (r.fov) cam.fov = r.fov; cam.updateProjectionMatrix();
        cam.up.set(0, 1, 0); /* (level: the rig camera keeps the vehicle roll in its up) */ cam.lookAt(c[0] + l[0], c[1] + l[1], c[2] + l[2]); document.querySelectorAll('#modal-root').forEach((e) => (e.style.display = 'none')); return 1; }})()""")


async def stream_round(cdp, r, near, wait, later):
    """Step the paused world from the camera until it has streamed in (one step when near the last pose)."""
    # (terrain, roads and buildings stream in around the camera: paused, the flight loop doesn't update the world,
    # so step it here, from the camera, until the wait is over. The buildings and trees follow the camera from
    # traffic.update in flight (world.towns.update, world.flora.update), not World.update: stepped here too)
    if r.get('noTrees'): await cdp.js(f"(() => {{ const w = {S}.F.world; if (w.flora?.group) w.flora.group.visible = false; return 1; }})()")  # (a debugging shot: the trees hidden, what's under them seen)
    sc = "await import(new URL('src/stepClock.js', location.href).href)" if later else 'null'
    for _ in range(1 if near else max(1, int(wait))):  # (near the last pose: it's streamed in already)
        await cdp.js(f"""(async () => {{ const F = {S}.F, cam = {S}.rig.cam.clone(); if (window.__gotoEye) cam.position.copy(window.__gotoEye); const SC = {sc}; const go = (fn) => SC ? SC.stepping(() => {{ for (let i = 0; i < 20; i++) {{ SC.stepTick(1 / 60); fn(); }} }}) : fn(); /* (--later: as __sky.advance steps it, a fixed amount of work a step, so paused streaming isn't starved of the frame's time budget) */
            go(() => {{ for (let i = 0; i < (SC ? 1 : 20); i++) {{ F.world.update(1 / 60, cam, cam.position.clone().set(0, 0, 0), []); F.world.towns?.update(1 / 60, F.world.t, null, cam.position); F.world.flora?.update?.(cam.position); }} }});
            if ({'true' if later else 'false'}) {{ const t0 = performance.now(), L = F.world.later; while (L?.length && performance.now() - t0 < 400) L.shift()(); }} /* (--later: the builds the game defers to after the start, e.g. tall groups far from it) */
            return 1; }})()""", timeout=300)
        await asyncio.sleep(1)


async def lift_view(cdp, r):
    """Raise the camera round its subject until nothing stands in the way (unless the pose says noLift)."""
    # (a camera inside a tree, a hill or a building shows nothing: if anything stands between the camera and
    # what it looks at, raise the camera round that point, 5 degrees at a time, until the view is clear)
    if r.get('noLift'):
        return
    lifted = await cdp.js(f"""(() => {{ const T3 = {S}.THREE, F = {S}.F, cam = {S}.rig.cam, t = new T3.Vector3(...window.__gotoT);
        const blocked = () => {{ const dir = cam.position.clone().sub(t), d = dir.length(), s0 = Math.min(8, d / 4), q = new T3.Vector3(); dir.normalize(); // (from 8 m out: the vehicle parked on the spot is part of the subject, not in the way)
          for (let s = s0; s < d - 1; s += 2) {{ q.copy(t).addScaledVector(dir, s); const g = F.world.groundAt(q.x, q.z, q.y + 1e3); // (the game's own collision: buildings, trees, structures; and the ground)
            if (F.world.treeHit(q) || (g?.h ?? -1e9) > q.y + 0.3) return true; }} return false; }};
        let n = 0; for (; n < 16 && blocked(); n++) {{ const off = cam.position.clone().sub(t), d = off.length(), e = Math.asin(Math.min(1, off.y / d)) + 5 * Math.PI / 180, hz = Math.hypot(off.x, off.z) || 1;
          if (e > 1.45) break; cam.position.set(t.x + off.x / hz * Math.cos(e) * d, t.y + Math.sin(e) * d, t.z + off.z / hz * Math.cos(e) * d); cam.lookAt(t); }}
        return n; }})()""", timeout=120)
    if lifted: print(f"  {r['name']}: camera raised {int(lifted) * 5} degrees (view was blocked)", flush=True)


async def main(a):
    poses = poses_of(a.poses)
    # one Chrome for everything; one game start per (place, quality, time, weather, vehicle), however many poses share it
    groups = {}
    for r in poses:
        groups.setdefault((r['location'], r.get('tier') or 'medium', r.get('time_of_day'), r.get('weather'), r.get('vehicle'), r.get('query', a.query)), []).append(r)
    port = free_port(); srv = start_server(port); origin = f'http://127.0.0.1:{port}'
    profile = tempfile.mkdtemp(prefix='skygoto-'); proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
    os.makedirs(a.out, exist_ok=True) if len(poses) > 1 else None
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); await cdp.send('Runtime.enable')
            for (loc, tier, tod, weather, vehicle, query), rs in groups.items():
                t_nav = time.time()
                await cdp.send('Page.navigate', url=origin + '/' + (query if '?' in query else '?' + query if query else ''))  # (a query with its own '?': a path first, another copy of the game under the root)
                t_go = await start_flight(cdp, loc, tier, tod, weather, vehicle, rs[0].get('start'))
                t_fly = time.time()
                if a.stats:  # how long the place took to load (start pressed -> flying)
                    print(json.dumps({'location': loc, 'query': query, 'boot_s': round(t_go - t_nav, 2), 'load_s': round(t_fly - t_go, 2)}), flush=True)
                prev = None  # (the last pose's spot: a pose near it needs no streaming wait)
                for r in rs:
                    await place_pose(cdp, r)
                    here = r.get('eye') or r.get('at') or (r.get('pos') or [0, 0, 0])[::2]
                    near = prev is not None and ((here[0] - prev[0]) ** 2 + (here[1] - prev[1]) ** 2) ** 0.5 < 150; prev = here
                    await stream_round(cdp, r, near, a.wait, a.later)
                    await lift_view(cdp, r)
                    if r.get('eval'): print(json.dumps({'pose': r['name'], 'eval': await cdp.js(r['eval'], timeout=60)}), flush=True)  # (a pose's own probe of the page, after the world has streamed in)
                    await cdp.js(f"(() => {{ const F = {S}.F, v = F?.traffic?.vehicles; if (!v) return; for (let i = 0; i < 3; i++) v.update(1 / 30, {S}.rig.cam.position); }})()"); await asyncio.sleep(.4)  # (paused, the traffic doesn't follow the camera: the parked cars near it)
                    shot = await cdp.send('Page.captureScreenshot', format='png')
                    out = a.out if len(poses) == 1 else os.path.join(a.out, r['name'] + '.png')
                    open(out, 'wb').write(base64.b64decode(shot['data'])); print(out, flush=True)
    finally:
        proc.kill(); srv.shutdown(); shutil.rmtree(profile, ignore_errors=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('poses', nargs='+'); ap.add_argument('--out', default='goto.png', help='a file for one pose, a directory for several'); ap.add_argument('--size', default='1280x720'); ap.add_argument('--wait', type=float, default=8); ap.add_argument('--query', default='', help="the page's query string"); ap.add_argument('--stats', action='store_true', help='print each place\'s load time')
    ap.add_argument('--later', action='store_true', help="run the World's deferred builds (World.later: far tall groups, parked planes) while streaming; without it they show as their far stand-ins")
    ap.add_argument('--resolution', default=RES, help="how much of the window's own pixels: 1, or 0.75 as the tablet runs")
    a = ap.parse_args(); RES = a.resolution
    asyncio.run(main(a))
