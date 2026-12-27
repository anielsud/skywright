"""A flight in the app, no JavaScript in its frame: begun, flown, crashed, begun again and ended by what the page says over the border, as the game's page does (page/index.html), over a real place's files:
  tools/native/emulator.sh python3 tools/native/app/test_flight.py APP.apk [--pictures DIR] [PLACE:TIER ...]     (default: islands:0)
The first place's flight is flown whole; each other's is begun in the air and flown for a few seconds. How the run itself behaves, with nothing drawn, in half a minute on the Mac: run_test.sh"""
import json, os, sys, time
sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import test_place, test_store
ID = 'com.skywright.frame'; THROTTLE, CUT, CAMERA, PULL, PUSH = 11, 15, 21, 1, 0 # (kern/controls.h Key: R, F, C, down, up)


def run(apk, g, wanted=(('islands', 0),)):
    adb, log, do, ok, wait, said, state, shot = (g[k] for k in ('adb', 'log', 'do', 'ok', 'wait', 'said', 'state', 'shot')); site, close = test_place.site_of(apk, g, wanted)
    tap = lambda *a: do('tap', '--es', 'a', "'" + json.dumps(a) + "'")
    say = lambda *a: do('say', '--es', 'a', "'" + json.dumps(a) + "'"); put = lambda **k: do('set', '--es', 'a', "'" + json.dumps(k) + "'"); game = lambda: state()['game']; run_ = lambda: {**game()['run'], **next(json.loads(l[5:]) for l in reversed(log()) if l.startswith('more {'))}; heard = []
    def told():
        n = str(time.time()); do('told', '--es', 'a', n); m = wait(lambda: next((m for l in log() if l.startswith('said {"told"') for m in [json.loads(l[5:])] if m['n'] == n), None), 'what the page was told'); heard.extend(m['told']); return m['shows']
    def begin(place, tier, start):
        put(run={'quality': tier + 1}); time.sleep(.5); say('run.start', 0, json.dumps(dict(location=place, time=10, weather='clear', moon='full', realism='pilot', mode='free', start=start, stock=0))); there(place)
    def there(what):
        t = time.time()
        while not ((s := state())['game']['run']['state'] == 2 and s['game']['run']['warm'] == 0):
            if s['game']['run']['failed'] or time.time() - t > 300: print('\n'.join(log()[-10:])); sys.exit(f'no flight over {what}: {s["game"]}')
            time.sleep(1)
    def until(f, s):
        t = time.time()
        while not f(r := run_()) and time.time() - t < s: time.sleep(.3)
        return r
    def seen(name): # (a busy emulator shows a frame seconds after it is drawn)
        n = state()['drawn']; wait(lambda: state()['drawn'] > n + 12, 'frames drawn', 180); time.sleep(1.5); return shot(name)
    def light(im): q = list(im.convert('L').crop((0, 720, 1920, 1200)).resize((32, 8)).get_flattened_data()); return sum(q) / len(q) # (black until the first frame is out: nothing to compare with)
    def ground(im): a, b = (list(q.convert('L').crop((0, 720, 1920, 1200)).resize((32, 8)).get_flattened_data()) for q in (im, idle)); return sum(abs(x - y) for x, y in zip(a, b)) / len(a) # (how unlike the sky demo's empty lower half)
    def shown(name): # (at Ultra the emulator's processor draws a frame in many seconds, and they queue)
        t = time.time(); im = seen(name)
        while ground(im) <= 12 and time.time() - t < 240: time.sleep(5); im = shot(name)
        print(f'     {name}: seen after {time.time() - t:.0f} s, {state()["drawn"]} drawn'); return ground(im) > 12
    try:
        wait(lambda: light(seen('idle')) > 60, 'the sky', 240); idle = shot('idle'); place, tier = wanted[0]; begin(place, tier, 'runway'); wait(lambda: state()['game']['due'] == 0, 'its walls', 240); time.sleep(1.5); s = state(); G = s['game']; r = G['run']; print(json.dumps(s))
        ok(r['ground'] == 1 and r['dead'] == 0 and r['tier'] == tier, f"it stands on the runway over {place}, made in {r['making'] or r['made']} ms"); ok(not s['errors'] and not G['lost'] and not G['why'] and G['layers'] >= 10 and G['standing'] >= 11, f"its World is drawn: {G['layers']} layers, {G['standing']} of them its airport and what stands there, {s['draws']} draws, {s['triangles']} triangles, {s['error'] or G['why'] or 'no error'}")
        ok(shown('runway'), 'and is to be seen'); v = told(); ok(v['state'] == 2 and v['tier'] == tier and [x[0] for x in heard if x[0] in ('run.loading', 'run.began', 'run.ready')] == ['run.loading', 'run.began', 'run.ready'], f'the page has it: {[x[0] for x in heard]}')
        y0 = r['at'][1]; say('input.key', THROTTLE, 1); r = until(lambda r: r['speed'] >= 33, 90); ok(r['speed'] >= 33 and r['throttle'] == 1, f"held throttle: {r['speed']} m/s"); pulls = 1; tap(PULL, 1000)
        while (r := until(lambda r: r['at'][1] > y0 + 20 or r['dead'], 8))['at'][1] < y0 + 20 and not r['dead'] and pulls < 6: pulls += 1; tap(PULL, 400)
        ok(r['at'][1] > y0 + 12 and r['ground'] == 0 and not r['dead'], f"it climbs: {r['at'][1] - y0:.1f} m over the runway at {r['speed']} m/s")
        f = run_()['figure']; ok(f['drawn'] > 0 and f['tris'] > 5000 and f['crew'] == 1 and f['lamps'] > 0 and f['pictures'] > 0 and not f['dark'], f"the vehicle is drawn: {f['drawn']} drawables, {f['tris']} triangles, {f['pictures']} pictures, {f['lamps']} lamps, its pilot")
        say('run.pause', 1); time.sleep(1); ok(shown('climb'), 'the land under it is to be seen'); a = run_(); time.sleep(1.5); b = run_(); ok(a['steps'] == b['steps'] and b['why'] == 1, 'paused, nothing moves'); say('run.pause', 0); time.sleep(1.5); ok(run_()['steps'] > b['steps'], 'and on again')
        say('input.key', CAMERA, 1); say('input.key', CAMERA, 0); r = until(lambda r: r['figure']['seat'] == 0, 20); say('run.pause', 1); ok(r['figure']['seat'] == 0 and r['figure']['drawn'] > 0, f"the camera's button: out of the {r['figure']['seats'][0]}'s seat"); seen('cockpit'); say('run.pause', 0); time.sleep(1)
        [(say('input.key', CAMERA, 1), say('input.key', CAMERA, 0), time.sleep(1)) for _ in range(4) if run_()['figure']['seat'] >= 0]
        a = run_(); adb('shell', 'input', 'keyevent', 'HOME'); time.sleep(4); adb('shell', 'am', 'start', '-n', f'{ID}/.Main'); time.sleep(1.5); b = run_(); ok(b['flights'] == a['flights'] and b['t'] - a['t'] < 5 and b['place'] == place, f"the app left and come back to: the same flight ({b['t'] - a['t']:.1f} s on)"); say('run.pause', 0)
        # (crashed from an air start, 100 m up and more: a dive from the 20 m it had climbed to can be a soft hit, which breaks it and leaves it flying. Once down, the throttle is shut: an engine still on would drive what is left of it about)
        say('input.key', THROTTLE, 0); say('run.end'); time.sleep(3); begin(place, tier, 'air'); a = run_(); high = a['at'][1] - y0; ok(high > 100 and not a['dead'], f'begun in the air, {high:.0f} m up'); told(); heard.clear(); say('input.key', THROTTLE, 1); say('input.key', PUSH, 1); way = []; r = until(lambda r: way.append((round(r['at'][1] - y0, 1), r['speed'], r['moves'])) or (r['ground'] and (say('input.key', THROTTLE, 0), say('input.key', CUT, 1)) and None) or r['over'], 120); say('input.key', PUSH, 0); say('input.key', CUT, 0); time.sleep(1); told()
        ok(r['over'] == 1 and any(x[0] == 'run.ended' for x in heard), f"nose down into the ground: it's over, and the page is told{'' if r['over'] else ': ' + json.dumps({k: r[k] for k in ('at', 'speed', 'moves', 'throttle', 'vs', 'left', 'dead', 'wrecked', 'ground', 'over', 'why')}) + f', at first {a["left"]} parts; m up, m/s in the air, over the ground: {way[-12:]}'}"); seen('crash')
        n = run_()['flights']; say('run.restart'); r = until(lambda r: r['flights'] == n + 1, 20); there(place); r = run_(); ok(r['flights'] == n + 1 and not r['dead'] and r['left'] == a['left'] and r['at'][1] > y0 + 60 and state()['game']['standing'] == G['standing'], 'again: whole, in the air, its airport still there'); say('run.end'); time.sleep(3); s = state(); ok(s['game']['run']['state'] == 0 and s['game']['layers'] == 6 and not s['errors'], f"and home: the World's layers are gone, the sky of its own is back ({s['error']})")
        for place, tier in wanted[1:]:
            begin(place, tier, 'air'); wait(lambda: state()['game']['due'] == 0, 'its walls', 240); time.sleep(3); s = state(); G = s['game']; r = G['run']; ok(not r['dead'] and r['steps'] > 0 and not s['errors'] and not G['lost'] and G['standing'] >= 11 and shown(f'{place}-{tier}'), f"over {place} at tier {tier}: {G['layers']} layers ({G['standing']} standing there), {s['draws']} draws, {s['triangles']} triangles, {s['error'] or G['why'] or 'no error'}"); say('run.pause', 1); time.sleep(15); seen(f'{place}-{tier}'); say('run.pause', 0); say('run.end'); time.sleep(2)
    finally: close()


if __name__ == '__main__':
    A = sys.argv[1:]; P = A[A.index('--pictures') + 1] if '--pictures' in A else None; A = [a for a in A if a not in ('--pictures', P)]; apk, *W = A
    sys.argv = ['test.py', apk] + (['--pictures', P] if P else []); src = open(f'{HERE}/test.py').read(); g = {'__name__': 'x', '__file__': f'{HERE}/test.py'}; exec(src[:src.index('\nif not test_store.on_the_mac()')], g)
    g['adb']('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed'); g['adb']('install', '-r', apk); g['adb']('logcat', '-G', '8M'); run(apk, g, [(a.split(':')[0], int(a.split(':')[1])) for a in W] or (('islands', 0),)); print(f"{g['count']} checks, {len(g['bad'])} failed", g['bad']); sys.exit(bool(g['bad']))
