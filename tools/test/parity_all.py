#!/usr/bin/env python3
"""The whole render core against Classic (#642): every registered layer alone, then all of them together, at every map,
at noon and at sunset, in one command. One summary (sweep.json and a compact table, sweep.md), pass / fail per shot
against the standard targets, and Classic against Classic for every shot that fails (the noise floor), so a real fault
is told apart from a pose where Classic does not agree with itself.

  python3 tools/test/parity_all.py --out DIR                          (everything: 4 maps x 2 times x every pose)
  python3 tools/test/parity_all.py --out DIR --maps nyc --times noon --layers world.deck,world.clouds.mesh
  python3 tools/test/parity_all.py --out DIR --no-noise               (skip the Classic-against-Classic launches)

What is compared is parity.py's (it is imported: the same launch, settings, owner showing / hiding, the same
tools/test/parity_layers/*.py specs). Built for wall time: one Chrome; per map one game start per side (New first: its
layer registry names the shots; then Classic; then, only if a shot failed, Classic again for those shots); the two times
of day are set in the same flight (World.setTime, then the lighting settled); per pose the world streams once (with the
test stepper, as goto.py --later) and every layer's prep runs once; then each shot only changes what is shown. Before
each shot every object's visibility and layer mask are put back as they were after the pose's preparation (parity.py's
show-only and some pins are not reversible), every layer's shot pin is applied (the vehicle's hides the crew: put back
for the shots that show the crew), the frame is drawn until the core has really drawn one with it (New: stats.frame
moved twice; Filament skips frames when the GPU is behind), then the screenshot.

Poses: tools/test/parity_layers/sweep_poses.json (per map). Layers: the core's registry (Layers.report) less those with
nothing to compare (frame.globals, dev.grid; walker: it needs the player out of the vehicle, its own set). Each shot
also records the draws: New's submitted and after culling (stats.draws / visible), Classic's renderer.info calls.

Out: DIR/<map>/<time>/<pose>/<shot>.{a,b,c,diff}.png (a Classic, b New, c Classic again), DIR/sweep.json, DIR/sweep.md.
Exits 1 if any shot fails above its noise.
"""
import argparse, asyncio, base64, json, os, shutil, subprocess, sys, tempfile, time
import websockets
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import free_port, start_server, launch_chrome, CDP  # noqa: E402
from goto import start_flight, place_pose, stream_round, S  # noqa: E402
import parity  # noqa: E402  (its SPECS, SHOW_ONLY, launch, compare)

HERE = os.path.dirname(os.path.abspath(__file__))
TIMES = {'noon': 12.0, 'sunset': 17.9}
SKIP = {'frame.globals', 'dev.grid', 'walker'}
ALL = 'ALL'
SHOW_ONLY = parity.SHOW_ONLY.replace('++n >= 6', '++n >= 2')  # (two frames: DRAWN below then waits for frames the core really drew)

# the pose's spot from the start runway ('rel') or from page JS ('at_js')
RESOLVE = """(async (r) => { const F = __S.F, W = F.world;
  if (r.rel) { const R = W.runway; return { at: [R.x + r.rel[0], R.threshold.z + r.rel[1]] }; }
  if (r.at_js) return await (__AT__);
  return null; })"""
# every object's visible and layer mask, kept after the pose's preparation and put back before each shot
SNAP = """(() => { const m = new Map(); __S.F.scene.traverse((o) => m.set(o, [o.visible, o.layers.mask])); window.__sweepSnap = m; return m.size; })()"""
RESTORE = """(() => { const m = window.__sweepSnap; if (!m) return 0; for (const [o, v] of m) { o.visible = v[0]; o.layers.mask = v[1]; } return m.size; })()"""
CREW_BACK = """(() => { const m = window.__sweepSnap, r = __S.F.ac?.root; if (!m || !r) return 0; let n = 0; r.traverse((o) => { if (o.name === 'crew') { const v = m.get(o); if (v) { o.visible = v[0]; n++; } } }); return n; })()"""
# New: frames until the core has drawn two since (a skipped frame shows the old state); the draws of the last
DRAWN = """(async () => { const raf = () => new Promise((r) => requestAnimationFrame(r)), C = __S.gfx.core;
  if (__S.gfx.fellBack) return { coreDead: __S.gfx.fellBack };
  if (__S.gfx.renderer !== 'new') { for (let i = 0; i < 3; i++) await raf(); const i = __S.renderer?.info?.render; return { calls: i?.calls ?? null, triangles: i?.triangles ?? null }; }
  const f0 = C.stats?.frame ?? 0; for (let i = 0; i < 120 && !C.dead && (C.stats?.frame ?? 0) < f0 + 2; i++) await raf();
  if (C.dead) return { coreDead: C.dead };
  const s = C.stats || {}; return { draws: s.draws, visible: s.visible, triangles: s.triangles, visibleTriangles: s.visibleTriangles, frame: s.frame, skipped: s.skipped }; })()"""

SNAP, RESTORE, CREW_BACK, DRAWN = (x.replace('__S', S) for x in (SNAP, RESTORE, CREW_BACK, DRAWN))


DEFAULT_MAPS = 'nyc,canyon,lauterbrunnen,islands'


def changed_layer_files():
    """the layer files changed against origin/main (committed or not): their text, to find the layer ids they register"""
    out = subprocess.run(['git', 'diff', '--name-only', 'origin/main', '--', ':/src/gfx/layers/'], capture_output=True, text=True, cwd=HERE).stdout.split()
    root = os.path.abspath(os.path.join(HERE, '..', '..'))
    return [open(os.path.join(root, f)).read() for f in out if f.endswith('.js') and os.path.exists(os.path.join(root, f))]


def alone_has(alone, layer):
    """alone: layer ids, or the texts of changed layer files (a layer is in if its id is quoted there)"""
    return any(layer == x or (len(x) > 80 and (f"'{layer}'" in x)) for x in alone)


def load_poses():
    return json.load(open(os.path.join(HERE, 'parity_layers', 'sweep_poses.json')))


def spec_js(layer, key):
    v = parity.SPECS.get(layer, {}).get(key)
    return v.replace('__S', S) if v else None


async def settle_time(cdp, hour):
    """the time of day set in the flight, the World's lighting applied and stepped, a few frames drawn (New: the sky
    table bakes, its rows come back two frames later and the World's lighting is applied again with them)"""
    await cdp.js(f"""(async () => {{ const F = {S}.F, cam = {S}.rig.cam; F.world.setTime({hour}); const raf = () => new Promise((r) => requestAnimationFrame(r));
        for (let i = 0; i < 4; i++) {{ F.world.update(1 / 60, cam, cam.position.clone().set(0, 0, 0), []); await raf(); await raf(); }}
        F.world.applyLighting(); for (let i = 0; i < 6; i++) await raf(); return F.world.time; }})()""", timeout=120)


async def run_side(cdp, origin, renderer, loc, plan, layers, a, out_dir, tag):
    """One game start with this renderer at this map; plan(layers): {time: {pose name: [shots]}}; layers None: the core's
    registry (New). Returns {(time, pose, shot): {png, draws, owners, ...}} and what it learnt (registry, layers)."""
    t0 = time.time()
    await parity.launch(cdp, origin, renderer, 'low')
    await start_flight(cdp, loc, 'low', 12.0, 'clear', None, None)
    got = await cdp.js(f'{S}.gfx.renderer')
    if got != renderer:
        raise RuntimeError(f'asked for {renderer}, the game runs {got}')
    if renderer == 'new':
        await cdp.wait_for(f'{S}.gfx.core.layers && Object.values({S}.gfx.core.layers.report()).every((r) => r.ready || r.failed)', 120, 'the layers made')
        await cdp.js(f'{S}.gfx.core.loop.gfx.statsConfig({{ culled: true }})')
    print(f'{tag} {renderer} at {loc} flying after {time.time() - t0:.1f} s', flush=True)
    poses = {p['name']: p for p in load_poses()[loc]}
    res, meta = {}, {'flying_s': round(time.time() - t0, 1)}
    if renderer == 'new':
        meta['registry'] = await cdp.js(f'{S}.gfx.core.layers.report()')
        if layers is None: layers = [k for k in meta['registry'] if k not in SKIP]
    meta['layers'] = layers; plan = plan(layers)
    preps = list(dict.fromkeys(p for p in (spec_js(l, 'prep') for l in layers if l not in SKIP) if p))
    pins = {l: spec_js(l, 'shot') for l in layers if spec_js(l, 'shot')}
    for ti, (tname, shots_by_pose) in enumerate(plan.items()):
        await settle_time(cdp, TIMES[tname])
        prev = None
        for pname, shots in shots_by_pose.items():
            r = dict(poses[pname]); r.setdefault('noLift', True)
            if r.get('rel') or r.get('at_js'):
                q = await cdp.js(f"{RESOLVE.replace('__S', S).replace('__AT__', r.get('at_js', 'null').replace('__S', S))}({json.dumps(r)})", timeout=30)
                if not q:
                    print(f'  {pname}: no spot at {loc}, skipped', flush=True); continue
                r['at'] = q['at']
                if q.get('heading') is not None: r['heading'] = q['heading']
            tp = time.time()
            await place_pose(cdp, r)
            here = r.get('at') or (r.get('cam') or [0, 0, 0])[::2]
            near = prev is not None and ((here[0] - prev[0]) ** 2 + (here[1] - prev[1]) ** 2) ** 0.5 < 150; prev = here
            await stream_round(cdp, r, near, a.wait, True)
            for p in preps:  # (as parity.py: run, one more streaming round, run again)
                await cdp.js(p, timeout=180); await stream_round(cdp, r, True, 1, True); await cdp.js(p, timeout=180)
            await place_pose(cdp, r)  # (the camera as the pose says: a prep may have stepped the vehicle)
            await cdp.js(SNAP)
            pin_err = {}
            for shot in shots:
                want = layers if shot == ALL else [shot]
                await cdp.js(RESTORE)
                for l, js in pins.items():  # (every pin, both sides, every shot: the clocks held equal; the crew's only when the crew is shown without its vehicle)
                    if l == 'F.ac.crew' and not (shot == 'F.ac.crew'):
                        continue
                    try: await cdp.js(f'(() => {{ const __sky = {S}; {js}; return 1; }})()', timeout=60)
                    except RuntimeError as err:  # (a pin that throws here: recorded, the shot still taken)
                        pin_err.setdefault(l, str(err)[:200])
                if shot in (ALL, 'F.ac.crew'):
                    await cdp.js(CREW_BACK)
                inf = await cdp.js(f'{SHOW_ONLY}({json.dumps(want)}, null)', timeout=60)
                parity.core_dead_check(inf, f'{loc} {tname} {pname} {shot}')
                dr = await cdp.js(DRAWN, timeout=60)
                parity.core_dead_check(dr, f'{loc} {tname} {pname} {shot}')
                png = base64.b64decode((await cdp.send('Page.captureScreenshot', format='png'))['data'])
                d = os.path.join(out_dir, loc, tname, pname); os.makedirs(d, exist_ok=True)
                path = os.path.join(d, f'{shot}.{tag}.png'); open(path, 'wb').write(png)
                res[(tname, pname, shot)] = {'png': path, 'draws': dr, 'owners': inf.get('owners'), 'shown': inf.get('shown'),
                                             'failed': inf.get('failed'), 'coreErrors': inf.get('coreErrors'), 'pin_errors': dict(pin_err) or None}
            if renderer == 'new':  # (the core's error events so far, and failed layers: what made a shot fail besides its pixels)
                ce = await cdp.js(f"(() => {{ const C = {S}.gfx.core, r = C.layers.report(); return {{ n: C.errors.length, last: C.errors.slice(-4).map((e) => e.code + ' op 0x' + e.op.toString(16) + ': ' + e.message), failed: Object.entries(r).filter(([, v]) => v.failed).map(([k, v]) => k + ': ' + v.failed) }}; }})()")
                meta.setdefault('errors', {})[f'{tname}/{pname}'] = ce
                if ce['n'] or ce['failed']: print(f'  {tag} {tname} {pname}: core errors {ce}', flush=True)
            print(f'  {tag} {tname} {pname}: {len(shots)} shots in {time.time() - tp:.0f} s', flush=True)
    if renderer == 'new':  # (per layer the largest instance set on one drawable over the map's poses, and any set the core refused for its size)
        meta['instances'] = await cdp.js(f'{S}.gfx.core.layers.instanceReport?.() ?? null')
        bad = (meta['instances'] or {}).get('refused')
        if bad: print(f'  {tag}: instance sets over the core limit {bad[:4]}', flush=True)
    return res, meta


def table(summary):
    rows = ['| map | time | pose | shot | MAD | % > 8 | noise MAD | noise % | verdict | draws New sub/vis | Classic |', '|---|---|---|---|---|---|---|---|---|---|---|']
    for s in summary['shots']:
        if s['verdict'] == 'pass' and s['shot'] != ALL:
            continue
        n = s.get('noise') or {}
        dn, dc = s.get('draws_new') or {}, s.get('draws_classic') or {}
        rows.append(f"| {s['map']} | {s['time']} | {s['pose']} | {s['shot']} | {s.get('mad')} | {round(100 * s.get('over8', 0), 3)} | {n.get('mad', '')} | {round(100 * n['over8'], 3) if 'over8' in n else ''} | {s['verdict']} | {dn.get('draws')}/{dn.get('visible')} | {dc.get('calls')} |")
    return '\n'.join(rows)



async def main(a):
    if a.quick:  # (the layer author's loop: one map, noon, three poses, all together, alone only what changed; no noise launch)
        a.maps = a.maps if a.maps != DEFAULT_MAPS else 'nyc'; a.times = a.times if a.times != 'noon,sunset' else 'noon'
        a.poses = a.poses or 'cruise,street,harbour'; a.no_noise = True
    maps = a.maps.split(','); times = a.times.split(',')
    alone = a.alone.split(',') if a.alone else changed_layer_files() if a.quick else None
    allposes = load_poses()
    os.makedirs(a.out, exist_ok=True)
    port = a.port or free_port(); srv = start_server(port); origin = f'http://127.0.0.1:{port}'
    profile = a.profile or tempfile.mkdtemp(prefix='skysweep-')
    proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
    t0 = time.time(); summary = {'maps': maps, 'times': times, 'thresholds': {'max_mad': a.max_mad, 'max_over': a.max_over}, 'shots': [], 'per_map': {}}
    load0 = os.getloadavg()
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); await cdp.send('Runtime.enable')
            for loc in maps:
                tm = time.time()
                pnames = [p['name'] for p in allposes[loc] if not a.poses or p['name'] in a.poses.split(',')]
                # New first: its registry names the layers (the shots), then Classic shoots the same
                layers = a.layers.split(',') if a.layers else None
                if alone is None:
                    plan = lambda ls: {t: {p: ls + ([ALL] if len(ls) > 1 else []) for p in pnames} for t in times}
                else:  # (--quick / --alone: all together, plus alone only the named layers or those whose files changed)
                    plan = lambda ls: {t: {p: [l for l in ls if alone_has(alone, l)] + [ALL] for p in pnames} for t in times}
                try:
                    rb, mb = await run_side(cdp, origin, 'new', loc, plan, layers, a, a.out, 'b')
                except parity.CoreDead as e:  # (a dead core: this map stops here, failed, and the sweep goes on to the next)
                    print(f'{loc}: FAIL {e}', flush=True)
                    summary['per_map'][loc] = {'core_dead': str(e), 'seconds': round(time.time() - tm, 1)}
                    summary['shots'].append({'map': loc, 'time': '', 'pose': '', 'shot': 'core', 'verdict': 'FAIL', 'pass': False, 'mad': None, 'over8': 0, 'core_dead': str(e)})
                    json.dump(summary, open(os.path.join(a.out, 'sweep.json'), 'w'), indent=1)
                    continue
                layers = mb['layers']
                ra, ma = await run_side(cdp, origin, 'classic', loc, plan, layers, a, a.out, 'a')
                fails = {}
                for k, A in ra.items():
                    B = rb.get(k)
                    if not B: continue
                    d = A['png'][:-6] + '.diff.png'
                    m = parity.compare(open(A['png'], 'rb').read(), open(B['png'], 'rb').read(), d)
                    ok = 'error' not in m and m['mad'] <= a.max_mad and m['over8'] <= a.max_over and not B.get('failed') and not B.get('coreErrors')
                    e = {'map': loc, 'time': k[0], 'pose': k[1], 'shot': k[2], **m, 'pass': ok, 'diff': os.path.abspath(d), 'a': os.path.abspath(A['png']), 'b': os.path.abspath(B['png']),
                         'draws_new': B['draws'], 'draws_classic': A['draws'], 'core_errors': B.get('coreErrors'), 'failed_layers': B.get('failed'), 'pin_errors': A.get('pin_errors') or B.get('pin_errors')}
                    if k[2] != ALL and k[2] not in (A.get('owners') or []): e['classic_missing'] = True
                    summary['shots'].append(e)
                    if not ok: fails.setdefault(k[0], {}).setdefault(k[1], []).append(k[2])
                owners = sorted(set(sum((A.get('owners') or [] for A in ra.values()), [])))
                summary['per_map'][loc] = {'layers': layers, 'classic_owners': owners, 'unported': [o for o in owners if o not in (mb.get('registry') or {}) and o not in parity.SPECS],
                                           'registry': mb.get('registry'), 'errors': mb.get('errors'), 'instances': mb.get('instances'), 'seconds': None, 'flying_s': {'new': mb['flying_s'], 'classic': ma['flying_s']}}
                if fails and not a.no_noise:
                    rc, _ = await run_side(cdp, origin, 'classic', loc, lambda ls: {t: {p: plan(ls)[t][p] for p in pnames if p in fails.get(t, {}) or any(p in v for v in fails.values())} for t in times}, layers, a, a.out, 'c')  # (every shot of each pose with a failure, every time: Classic's state reached as on side a; a smaller plan reached another state, 95 of 255 apart)
                    for e in summary['shots']:
                        k = (e['time'], e['pose'], e['shot'])
                        if e['map'] != loc or k not in rc: continue
                        n = parity.compare(open(e['a'], 'rb').read(), open(rc[k]['png'], 'rb').read(), rc[k]['png'][:-6] + '.noise.png')
                        e['noise'] = n
                for e in summary['shots']:
                    if e['map'] != loc: continue
                    n = e.get('noise')
                    pix = 'error' not in e and e['mad'] <= a.max_mad and e['over8'] <= a.max_over
                    e['verdict'] = 'pass' if e['pass'] else 'errors' if pix else ('noise' if n and 'mad' in n and e['mad'] <= max(a.max_mad, 1.5 * n['mad']) and e['over8'] <= max(a.max_over, 1.5 * n['over8']) else 'FAIL')
                summary['per_map'][loc]['seconds'] = round(time.time() - tm, 1)
                print(f'{loc}: {sum(1 for e in summary["shots"] if e["map"] == loc and e["verdict"] == "pass")} pass, '
                      f'{sum(1 for e in summary["shots"] if e["map"] == loc and e["verdict"] == "noise")} within Classic noise, '
                      f'{sum(1 for e in summary["shots"] if e["map"] == loc and e["verdict"] == "errors")} with core errors, {sum(1 for e in summary["shots"] if e["map"] == loc and e["verdict"] == "FAIL")} fail in {time.time() - tm:.0f} s', flush=True)
                json.dump(summary, open(os.path.join(a.out, 'sweep.json'), 'w'), indent=1)
    finally:
        proc.kill(); srv.shutdown()
        if not a.profile:
            shutil.rmtree(profile, ignore_errors=True)
    summary['seconds'] = round(time.time() - t0, 1); summary['load'] = {'start': load0, 'end': os.getloadavg()}
    try: summary['commit'] = subprocess.run(['git', 'rev-parse', '--short', 'HEAD'], capture_output=True, text=True, cwd=HERE).stdout.strip()
    except Exception: pass
    json.dump(summary, open(os.path.join(a.out, 'sweep.json'), 'w'), indent=1)
    md = f"# parity_all {summary.get('commit')}: {summary['seconds']} s, load {load0[0]:.0f} -> {summary['load']['end'][0]:.0f}\n\n" + table(summary) + '\n'
    open(os.path.join(a.out, 'sweep.md'), 'w').write(md)
    bad = [e for e in summary['shots'] if e['verdict'] in ('FAIL', 'errors')]  # ('errors': the pixels match, but the core reported errors or a layer failed)
    print(md, flush=True)
    print(f"{len(summary['shots'])} shots, {len(bad)} fail above noise, {summary['seconds']} s: {os.path.abspath(os.path.join(a.out, 'sweep.json'))}", flush=True)
    return 1 if bad else 0


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', required=True)
    ap.add_argument('--maps', default=DEFAULT_MAPS)
    ap.add_argument('--quick', action='store_true', help="a layer author's loop (about 2 minutes): nyc, noon, the poses cruise, street and harbour, every layer together and alone only the layers whose files under src/gfx/layers/ differ from origin/main (or --alone), no noise launch")
    ap.add_argument('--alone', default='', help='with or without --quick: only these layers alone (comma-separated), plus all together')
    ap.add_argument('--times', default='noon,sunset', help='comma-separated: ' + ', '.join(f'{k} ({v} h)' for k, v in TIMES.items()))
    ap.add_argument('--poses', default='', help='only these pose names (default: every pose of each map)')
    ap.add_argument('--layers', default='', help="only these layers (default: the core's whole registry, less " + ', '.join(sorted(SKIP)) + ')')
    ap.add_argument('--max-mad', type=float, default=1.0); ap.add_argument('--max-over', type=float, default=0.005)
    ap.add_argument('--no-noise', action='store_true', help='no Classic-against-Classic launch for the shots that fail')
    ap.add_argument('--size', default='960x540'); ap.add_argument('--wait', type=float, default=4, help='streaming rounds per pose')
    ap.add_argument('--port', type=int, default=0); ap.add_argument('--profile', default='')
    sys.exit(asyncio.run(main(ap.parse_args())))
