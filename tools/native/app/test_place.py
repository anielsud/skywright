"""Places loaded by the app's C++ alone, no page in it (placeHost.h), from the real files: on the emulator, after test.py's own checks or by itself:
  tools/native/emulator.sh python3 tools/native/app/test_place.py APP.apk [PLACE:TIER ...]     (default: islands:0, nyc:1)"""
import glob, json, os, sys, time
sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import test_store
REPO = test_store.REPO; ID = 'com.skywright.frame'


# the app opened over a site of its own that has these places' files -> it, how to close it
def site_of(apk, g, wanted):
    adb, log, do, wait, said = (g[k] for k in ('adb', 'log', 'do', 'wait', 'said')); site = test_store.Site(apk); data = {}
    for f in [f for p in {p for p, _ in wanted} for f in glob.glob(f'{REPO}/assets/real/{p}/**', recursive=True)] + glob.glob(f'{REPO}/assets/walls/*') + [f for k in ('models', 'people', 'traffic') for f in glob.glob(f'{REPO}/assets/{k}/*')] + [f'{REPO}/assets/landmarks/liberty.glb']:
        if os.path.isfile(f): data[os.path.relpath(f, REPO)] = open(f, 'rb').read()
    site.publish(data, {**site.page, 'src/stamps.js': open(f'{REPO}/src/stamps.js', 'rb').read()}); adb('reverse', f'tcp:{site.port}', f'tcp:{site.port}')
    try:
        adb('shell', 'am', 'force-stop', ID); adb('shell', 'pm', 'clear', ID)
        for _ in range(2): # (the set is taken up at the second start)
            adb('shell', 'am', 'force-stop', ID); adb('logcat', '-c'); adb('shell', 'am', 'start', '-n', f'{ID}/.Main', '--es', 'site', site.url); wait(lambda: said('open'), 'the page', 240)
            n = len([1 for l in log() if l.startswith('store {')]); do('store'); r = json.loads(wait(lambda: next((l[6:] for l in log()[::-1] if l.startswith('store {')), None), 'the store', 240)); t = time.time()
            while not (r['ready'] or r['set'] == site.version) and time.time() - t < 90: time.sleep(1); do('store'); time.sleep(.5); r = json.loads([l[6:] for l in log() if l.startswith('store {')][-1])
    except BaseException: site.close(); raise
    return site, site.close


def run(apk, g, wanted=(('islands', 0), ('nyc', 1))):
    log, do, ok, wait = (g[k] for k in ('log', 'do', 'ok', 'wait')); _, close = site_of(apk, g, wanted)
    try:
        def load(p, tier):
            n = len([1 for l in log() if l.startswith('place ')]); do('place', '--es', 'a', p, '--ei', 'tier', str(tier)); l = wait(lambda: (lambda L: L[n] if len(L) > n else None)([l for l in log() if l.startswith('place ')]), f'{p} at tier {tier}', 180); return json.loads(l.split(' ', 3)[3])
        for p, tier in wanted:
            for how in ('fetched', 'kept'):
                r = load(p, tier); ok(not r['why'] and r['levels'][0] >= 12 and r['levels'][1] >= 12, f"{p} at tier {tier}, {how}: {r['why'] or 'all of it in'}, {r['ms']} ms (its photographs {r['photos']} ms, {r['blocks'] / 1e6:.1f} MB as the chip holds them)")
    finally: close()


if __name__ == '__main__':
    apk, *W = sys.argv[1:]; sys.argv = ['test.py', apk]; src = open(f'{HERE}/test.py').read(); head = src[:src.index('\ndef page()')] if '\ndef page()' in src else src; g = {'__name__': 'x', '__file__': f'{HERE}/test.py'}; exec(head, g)
    g['adb']('install', '-r', apk); run(apk, g, [(a.split(':')[0], int(a.split(':')[1])) for a in W] or (('islands', 0), ('nyc', 1))); print(f"{g['count']} checks, {len(g['bad'])} failed"); sys.exit(bool(g['bad']))
