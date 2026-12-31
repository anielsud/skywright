"""A place's streets, buildings and landmarks drawn by the app, from cameras of the test's own: that they come in, that what is far comes in as the camera goes there, and that all is given back on leaving. Pictures, drawables, memory:
  tools/native/emulator.sh python3 tools/native/app/test_city.py APP.apk [--pictures DIR] POSES.json PLACE:TIER ...
POSES.json: a list of poses as tools/test/goto.py takes them ({ location, name, cam: [x, y, z], look: [x, y, z], fov }): the same file gives the website's pictures of the same views"""
import json, math, os, re, sys, time
sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import test_place, test_store
ID = 'com.skywright.frame'; PHOTO = ('canyon', 'lauterbrunnen') # (src/nearPhoto.js PLACES)


def eye_of(p):
    x, y, z = p['look']; n = math.hypot(x, y, z); a, b = math.atan2(-x, -z) / 2, math.asin(y / n) / 2
    return [1, *p['cam'], math.cos(a) * math.sin(b), math.sin(a) * math.cos(b), -math.sin(a) * math.sin(b), math.cos(a) * math.cos(b), p.get('fov', 60)]


def run(apk, g, poses, wanted):
    adb, log, do, ok, read, shot = (g[k] for k in ('adb', 'log', 'do', 'ok', 'state', 'shot'))
    def state():
        try: return read()
        except json.JSONDecodeError as e: raise SystemExit(f'not JSON at {e.pos}: {e.doc}')
    _, close = test_place.site_of(apk, g, wanted); arg = lambda *a: "'" + json.dumps(*a) + "'"
    say = lambda *a: do('say', '--es', 'a', arg(a)); look = lambda q: do('eye', '--es', 'a', arg(q))
    def memory():
        t = adb('shell', 'dumpsys', 'meminfo', ID); f = lambda k: next((int(m[1]) // 1024 for m in [re.search(rf'^\s*{k}:?\s+(\d+)', t, re.M)] if m), -1); return {'all': f('TOTAL PSS'), 'native': f('Native Heap'), 'graphics': f('Graphics')}
    def until(f, s, what):
        t = time.time()
        while not f(q := state()):
            if time.time() - t > s or q['game']['run']['failed']: ok(False, f'{what}: not in {s} s: {q["game"]}'); return q
            time.sleep(1)
        return q
    try:
        for place, tier in wanted:
            had = state()['game']['photo'][0]
            do('set', '--es', 'a', arg({'run': {'quality': tier + 1}})); time.sleep(.5); say('run.start', 0, json.dumps(dict(location=place, time=10, weather='clear', moon='full', realism='pilot', mode='free', start='air', stock=0)))
            until(lambda q: q['game']['run']['state'] == 2 and q['game']['run']['warm'] == 0, 400, f'a flight over {place} at tier {tier}'); say('run.pause', 1); was = None
            for p in [p for p in poses if p['location'] == place]:
                look(eye_of(p)); time.sleep(3); q = until(lambda q: q['game']['city'][2] == 0 and q['pending'] == 0, 300 * (1 + tier), p['name'])
                if place in PHOTO: ph = until(lambda q: q['game']['photo'][0] - had >= q['game']['photo'][2] ** 2 // 2, 300 * (1 + tier), 'the sharp photograph near by')['game']['photo']; time.sleep(4); ok(ph[0] > had and not ph[1] and ph[2] == (8 if tier > 1 else 4), f'its sharp photograph: {ph[0] - had} tiles put in, {ph[1]} lost, {ph[2]} across')
                n = q['drawn']; q = until(lambda q: q['drawn'] > n + 12, 300, 'frames drawn'); time.sleep(2); shot(f"{place}-{tier}-{p['name']}"); c, G = q['game']['city'], q['game']
                ok(not q['errors'] and not G['lost'] and not G['why'], f"{place} at tier {tier}, {p['name']}: {G['layers']} layers, {q['draws']} draws, {q['triangles']} triangles, {c[0]:.0f} of the city's meshes in the renderer ({c[1] / 1e6:.1f} MB), {G['squares']} of the streets (draws, triangles, meshes, joined), {c[3]:.0f} squares of railways, {G['due']} layers due, memory {memory()} MB, {q['error'] or G['why'] or 'no error'}")
                if place == 'nyc': ok(c[0] > 0 and G['walls'][0] >= 1 and (was is None or c[0] != was), f"its buildings are in{'' if was is None else ', others with them than before'}"); was = c[0]
            look([0]); say('run.end'); q = until(lambda q: q['game']['run']['state'] == 0 and q['game']['city'] == [0, 0, 0, 0], 60, 'left'); time.sleep(3); q = state(); ok(q['game']['layers'] == 6 and not q['errors'], f"left: {q['game']['layers']} layers, {q['draws']} draws, memory {memory()} MB ({q['error'] or 'no error'})")
    finally: close()


if __name__ == '__main__':
    A = sys.argv[1:]; P = A[A.index('--pictures') + 1] if '--pictures' in A else None; A = [a for a in A if a not in ('--pictures', P)]; apk, poses, *W = A
    sys.argv = ['test.py', apk] + (['--pictures', P] if P else []); src = open(f'{HERE}/test.py').read(); g = {'__name__': 'x', '__file__': f'{HERE}/test.py'}; exec(src[:src.index('\nif not test_store.on_the_mac()')], g)
    g['adb']('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed'); g['adb']('install', '-r', apk); g['adb']('logcat', '-G', '8M'); run(apk, g, json.load(open(poses)), [(a.split(':')[0], int(a.split(':')[1])) for a in W]); print(f"{g['count']} checks, {len(g['bad'])} failed", g['bad']); sys.exit(bool(g['bad']))
