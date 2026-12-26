#!/usr/bin/env python3
"""The frame's test app put through what an Android app goes through (../APP.md).
  tools/native/emulator.sh python3 tools/native/app/test.py APP.apk [--pictures DIR]     ($ADB: the emulator's adb)"""
import argparse, io, json, os, re, subprocess, sys, time
sys.dont_write_bytecode = True; import test_store
from PIL import Image
sys.dont_write_bytecode = True; p = argparse.ArgumentParser(); p.add_argument('apk'); p.add_argument('--pictures'); a = p.parse_args(); ADB = os.environ['ADB'].split(); ID = 'com.skywright.frame'; bad = []; count = 0


def adb(*x, raw=False): r = subprocess.run(ADB + list(x), capture_output=True, timeout=120).stdout; return r if raw else r.decode(errors='replace')
def log(): return [l.split('SkyFrame: ', 1)[1] for l in adb('logcat', '-d', '-s', 'SkyFrame').splitlines() if 'SkyFrame: ' in l]
def do(what, *x): adb('shell', 'am', 'broadcast', '-a', f'{ID}.DO', '-p', ID, '--es', 'do', what, *x)
def ok(v, what): global count; count += 1; print('ok  ' if v else 'FAIL', what, flush=True); v or bad.append(what)
def wait(f, what, s=30):
    t = time.time()
    while time.time() - t < s:
        r = f()
        if r: return r
        time.sleep(0.3)
    print('\n'.join(log()[-15:])); print('\n'.join([l[:300] for l in adb('logcat', '-d', '-s', 'AndroidRuntime', 'DEBUG', 'libc', 'sky').splitlines() if 'Access denied' not in l][-60:])); print('\n'.join([l[:300] for l in adb('logcat', '-d', '-b', 'all').splitlines() if ID in l and any(w in l for w in ('died', 'Killing', 'kill', 'ANR', 'Fatal signal', 'am_crash'))][-12:])); print(adb('shell', 'cat /proc/meminfo | head -3')); sys.exit(f'never came: {what}')
def state():
    n = str(time.time()); do('state', '--es', 'n', n); return json.loads(wait(lambda: next((l for l in log() if l.startswith(f'state {n} ')), None), 'the state', 120).split(' ', 2)[2])
def said(key, n=0): r = [json.loads(l[5:]) for l in log() if l.startswith('said {')]; r = [m[key] for m in r if key in m]; return r[n:] and r[-1]
def page(): n = len([l for l in log() if l.startswith('said {"page"')]); do('page'); return wait(lambda: said('page', n), 'the page')
def shot(name): im = Image.open(io.BytesIO(adb('exec-out', 'screencap', '-p', raw=True))).convert('RGB'); a.pictures and im.save(f'{a.pictures}/{name}.png'); return im
def patch(im): q = im.crop((int(im.width * .35), int(im.height * .15), int(im.width * .65), int(im.height * .4))).resize((1, 1), Image.BOX); return q.getpixel((0, 0))
def clouds(im): q = im.crop((int(im.width * .15), 0, int(im.width * .8), int(im.height * .3))).resize((100, 40), Image.BOX); p = list(getattr(q, 'get_flattened_data', q.getdata)()); return sum(1 for c in p if min(c) > 60 and c[2] - c[0] < 35) / len(p) # (grey, high up: the clear sky is blue there)
def tap(x, y): adb('shell', 'input', 'tap', str(int(x)), str(int(y))); time.sleep(0.6)
def turn(to):
    t = time.time(); there = lambda z: (z[0] < z[1]) == (to == 1)
    while not there(state()['size']) and time.time() - t < 20: time.sleep(.5)
    if not there(state()['size']): print('not turned: the screen itself', Image.open(io.BytesIO(adb('exec-out', 'screencap', '-p', raw=True))).size, [l.strip()[:200] for l in adb('shell', 'dumpsys', 'window').splitlines() if re.search('otation=|DeferredRotation|mCurrentFocus|mLastOrientation', l)][:14])
def turned(to, name): # the picture once the screen itself has turned (Android shows its frozen old one for 1.4 to 3 s after the app has its new size, and may fade through black)
    t = time.time()
    while True:
        im = shot(name)
        if ((im.width < im.height) == (to == 1) and sum(patch(im)) >= 30) or time.time() - t > 30: return im
        time.sleep(.3)
def drawing(what): s = state(); time.sleep(1); t = state(); ok(t['drawn'] > s['drawn'] + 5 and not t['errors'], f'{what}: drawing ({t["drawn"] - s["drawn"]} frames, {t["error"]})'); return t


if not test_store.on_the_mac(): sys.exit('the store fails on the Mac: see above') # (quick, and the emulator is slow)
# the emulator's own driver may keep no compiled shaders: Android's ANGLE does (the renderer is printed at the end)
adb('shell', 'settings', 'put', 'global', 'angle_gl_driver_all_angle', '1'); adb('shell', 'settings', 'put', 'global', 'angle_debug_package', 'com.android.angle')
adb('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed'); adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0'); adb('shell', 'settings', 'put', 'system', 'user_rotation', '0'); adb('install', '-r', a.apk); adb('logcat', '-c'); adb('logcat', '-G', '4M'); adb('shell', 'am', 'start', '-n', f'{ID}/.Main'); wait(lambda: said('open'), 'the page'); time.sleep(2)
s = drawing('started'); w, h = s['size']; print('numbers', said('open'), 'size', w, h); q = page(); ok(q['downs'] == 0 and abs(s['in'][2] - 3.14159) < 1e-4, "the page's numbers are in the C++"); t = state()['time']; wait(lambda: page()['seen'][0] >= t, "the C++'s numbers, as new as the one just read, in the page"); ok(page()['seen'][0] <= state()['time'] + 1e-6, "the C++'s are in the page")
tap(w * .5, h * .75); t, q = state(), page(); ok(t['touches'][0] == 1 and t['touches'][2] == 1 and q['downs'] == 0 and abs(t['at'][0] - w * .5) < 2, 'a touch off the page is the C++\'s alone')
t0 = time.time(); early = []
while sum(day := patch(im := shot('day'))) < 30 and time.time() - t0 < 30: early.append((round(time.time() - t0, 1), state()['drawn'])) # (a busy emulator shows the first frames seconds after they are drawn)
if early: print('black at first, though drawn: (s, frames)', early)
ok(t['game']['read'] == 3 and t['game']['records'] > 30 and t['draws'] >= 2, f"the game's C++ draws: {t['draws']} draws, {t['triangles']} triangles, {t['game']}"); ok(day[2] > day[0] + 10 and day[2] > 90, f'the sky shows through the page {day}'); ok(clouds(im) > 0.2, f'with clouds in it ({clouds(im):.0%})')
g = t['game']; ok(g['layers'] == 6 and g['materials'] >= 8 and g['pictures'] >= 4 and not g['lost'], f"its layers set up as on the website: {g['layers']} layers, {g['materials']} materials, {g['pictures']} pictures, {g['lost']} lost")
wait(lambda: state()['game']['walls'][0], 'the walls'); g = state()['game']; ok(g['walls'] == [1, 0, 1], f"the walls of the town from the store, baked and all of the town's layer here: {g['walls']} (sets, plain ones, ready)")
for _ in range(4): # (a busy emulator may take a whole swipe between two frames, or late: drawn slower, and again)
    adb('shell', 'input', 'swipe', str(w * .5), str(h * .7), str(w * .7), str(h * .7), '1200'); t0 = time.time()
    while (u := state())['game']['yaw'] - t['game']['yaw'] <= 0.5 and time.time() - t0 < 8: pass
    if u['game']['yaw'] - t['game']['yaw'] > 0.5: break
ok(u['game']['yaw'] - t['game']['yaw'] > 0.5, f"a finger turns the C++'s camera ({u['game']['yaw'] - t['game']['yaw']:.2f})"); t = u
k = w / q['w']; bx, by = 60 * k, 45 * k; ok(im.getpixel((int(26 * k), int(45 * k)))[1] > 150, 'the page is over the picture')
tap(bx, by); t2, q = state(), page(); ok(q['menu'] and q['downs'] == 1 and t2['touches'] == t['touches'], "a touch on the page's button is the page's alone")
tap(w * .5, h * .5); t2, q = state(), page(); ok(not q['menu'] and t2['touches'] == t['touches'], 'an open menu has the whole screen'); time.sleep(.5)
q0 = page(); do('fingers'); time.sleep(1); t2, q = state(), page(); ok([x - y for x, y in zip(t2['touches'], t['touches'])] == [1, 2, 1, 0] and q['downs'] == q0['downs'] + 1 and q['most'] == 1 and q['stray'] == 0, f'two fingers, one each {t2["touches"]} {q}')
if q['menu']: tap(w * .5, h * .5)
do('night'); time.sleep(1.5)
night = patch(shot('night')); ok(state()['game']['hour'] == 22 and sum(night) < sum(day) / 3, f'an hour the page changed is in the picture {night}'); do('day')
adb('shell', 'input', 'keyevent', 'BACK'); time.sleep(.5); ok(page()['back'] == 1, 'back goes to the page')
do('cost'); C = wait(lambda: next((json.loads(l[5:]) for l in log() if l.startswith('said {"cost"')), None), 'the costs', 90); print('COST', json.dumps(C)); ok(C['cost']['wrong'] == 0, 'blocks of every size cross whole'); time.sleep(1); shot('cost'); do('close'); time.sleep(.5)
pid = adb('shell', 'pidof', ID).strip(); s = state(); adb('shell', 'input', 'keyevent', 'HOME'); time.sleep(5); adb('shell', 'am', 'start', '-n', f'{ID}/.Main'); time.sleep(1.5); t = drawing('home and back'); ok(t['windows'] == s['windows'] + 1 and t['away'] == s['away'] + 1, 'the window went and came'); ok(t['time'] - s['time'] < 6.5, f"the time away wasn't played ({t['time'] - s['time']:.1f} s)")
for to, name in ((1, 'upright'), (0, 'across')): # the screen turned
    adb('shell', 'settings', 'put', 'system', 'user_rotation', str(to)); turn(to); t = drawing(name); im = turned(to, name); ok((t['size'][0] < t['size'][1]) == (to == 1) and t['size'] == list(im.size), f'turned: {t["size"]}'); x, y = t['size']; tap(x * .5, y * .75); u = state(); ok(u['touches'][0] == t['touches'][0] + 1 and abs(u['at'][1] - y * .75) < 2, 'turned: touches where they are'); tap(bx, by); ok(page()['menu'], "turned: the page's button"); tap(x * .5, y * .5)
    t0 = time.time()
    while sum(c := patch(shot(name))) < 30 and time.time() - t0 < 30: pass # (black: the turned screen's first frames not shown yet, as at the start)
    ok(c[2] > 90, f'turned: the picture {c}')
# the border (kern/border.h, src/link.js): its script (tools/test/borderScript.js), the page killed in the middle of it, and another that goes on
n = len([1 for l in log() if '"open"' in l]); do('long'); at = wait(lambda: (lambda m: m if m and m[0] >= 60 and m[2] > 50 else None)(said('long')), 'the script', 60); do('crash'); wait(lambda: len([1 for l in log() if '"open"' in l]) > n, 'the page again'); last = said('long'); time.sleep(1)
do('script'); r = wait(lambda: said('script'), 'the script to its end', 120); print('killed at step', last[0], 'event', last[2]); [ok(v, f'the border: {what} ({why[:120]})') for what, v, why in r]
s = state(); do('hide'); time.sleep(.8); t = state(); ok(t['window'] == 0 and t['front'] == 1, 'the window lost while in front'); time.sleep(2.5); t = drawing('a new window'); ok(t['windows'] == s['windows'] + 1, 'and given back')
n = len([1 for l in log() if '"open"' in l]); s = state(); do('crash'); wait(lambda: len([1 for l in log() if '"open"' in l]) > n, 'the page again'); time.sleep(1); t = drawing('the page crashed'); ok(adb('shell', 'pidof', ID).strip() == pid and t['drawn'] > s['drawn'], 'the app went on without it'); u = state()['touches'][0]; tap(bx, by); ok(page()['menu'] and state()['touches'][0] == u, "the new page has its touches"); tap(w * .5, h * .5)
n = len([1 for l in log() if '"open"' in l]); do('finish'); time.sleep(3); adb('shell', 'am', 'start', '-n', f'{ID}/.Main'); wait(lambda: len([1 for l in log() if '"open"' in l]) > n, 'the page of a new activity'); time.sleep(1); t = drawing('the activity thrown away'); ok(adb('shell', 'pidof', ID).strip() == pid and t['frames'] > s['frames'], 'the same core in a new activity')
wait(lambda: state()['pending'] == 0, 'the shaders'); s = state(); adb('shell', 'am', 'force-stop', ID); adb('logcat', '-c'); adb('shell', 'am', 'start', '-n', f'{ID}/.Main'); wait(lambda: said('open'), 'the page'); time.sleep(3); t = drawing('started again'); print('shaders: first start', s['made'], 'made,', s['store'], '; second', t['made'], 'made', t['kept'], 'kept', t['store']); ok(t['made'] == 0 and t['kept'] > 0, 'the second start makes no shader')
print(json.dumps(t)); shot('end'); test_store.run(a.apk, globals()); print('driver:', next((l.split('): ', 1)[-1] for l in adb('logcat', '-d').splitlines() if re.search(r'ANGLE \(|OpenGL ES 3', l)), 'not said')); print(f'{count} checks, {len(bad)} failed', bad); sys.exit(bool(bad))
