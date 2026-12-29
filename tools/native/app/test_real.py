#!/usr/bin/env python3
"""The real app on the emulator: over the web shell that is installed today, and the update flow (../APP.md "The real app").
  tools/native/emulator.sh python3 tools/native/app/test_real.py [--pictures DIR]        ($ADB: the emulator's adb)
It builds what it needs (a few minutes) and signs it with keys it makes and throws away. No network: the emulator's is off, the pages come from the apps
themselves and from a server of this test's own on the loopback. NEVER on a tablet: it installs the real app's ID and empties it."""
import argparse, hashlib, http.server, json, os, re, shutil, subprocess, sys, tempfile, threading, time, urllib.request, zipfile
sys.dont_write_bytecode = True
import websockets.sync.client
import test_store

HERE = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
p = argparse.ArgumentParser(); p.add_argument('--pictures'); a = p.parse_args(); ADB = os.environ['ADB'].split(); REAL, FRAME = 'com.anielsud.skywright', 'com.skywright.frame'; SITE = 'https://anielsud.github.io/skywright/'
SDK = os.environ.get('ANDROID_HOME', '/opt/homebrew/share/android-commandlinetools'); JAVA = os.environ.get('JAVA_HOME', '/opt/homebrew/opt/openjdk@21'); BT = sorted(os.listdir(f'{SDK}/build-tools'))[-1]; BT = f'{SDK}/build-tools/{BT}'
PL = f'{SDK}/platforms/' + sorted(os.listdir(f'{SDK}/platforms'))[-1] + '/android.jar'; T = tempfile.mkdtemp(); bad = []; count = 0


def sh(*x, **k): return subprocess.run(x, check=True, capture_output=True, text=True, **k).stdout
def adb(*x, raw=False): r = subprocess.run(ADB + list(x), capture_output=True, timeout=300).stdout; return r if raw else r.decode(errors='replace')
def log(): return [l.split('SkyFrame: ', 1)[1] for l in adb('logcat', '-d', '-s', 'SkyFrame').splitlines() if 'SkyFrame: ' in l]
def ok(v, what): global count; count += 1; print('ok  ' if v else 'FAIL', what, flush=True); v or bad.append(what)
def wait(f, what, s=60):
    t = time.time()
    while time.time() - t < s:
        r = f()
        if r: return r
        time.sleep(0.4)
    print('\n'.join(log()[-25:])); print(adb('logcat', '-d', '-s', 'AndroidRuntime', 'DEBUG', 'libc')[-3000:]); sys.exit(f'never came: {what}')
def said(part, s=60): return wait(lambda: next((l for l in log() if part in l), None), part, s)
def shot(name): a.pictures and open(f'{a.pictures}/{name}.png', 'wb').write(adb('exec-out', 'screencap', '-p', raw=True))
def start(component, *x): adb('shell', 'am', 'force-stop', component.split('/')[0]); adb('logcat', '-c'); adb('shell', 'am', 'start', '-n', component, *x)


# ---- the page of a running app, through the web view's debugging socket
def js(app, expr, s=60, site=SITE):
    def page():
        pid = adb('shell', 'pidof', app).strip()
        if not pid: return None
        adb('forward', 'tcp:9333', f'localabstract:webview_devtools_remote_{pid}')
        try: L = json.load(urllib.request.urlopen('http://127.0.0.1:9333/json', timeout=10))
        except OSError: return None
        return next((q['webSocketDebuggerUrl'] for q in L if q['type'] == 'page' and q['url'].startswith(site) and '__app-boot' not in q['url']), None)
    url = wait(page, f'the page of {app}', s)
    with websockets.sync.client.connect(url, max_size=None, open_timeout=30) as w:
        w.send(json.dumps({'id': 1, 'method': 'Runtime.evaluate', 'params': {'expression': expr, 'awaitPromise': True, 'returnByValue': True}}))
        while True:
            r = json.loads(w.recv(timeout=s))
            if r.get('id') == 1: assert 'exceptionDetails' not in r['result'], r['result']; return r['result']['result'].get('value')
STORAGE = "Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith('skywright.')).map((k) => [k, localStorage.getItem(k)]))"
WEB = "(async () => ({ workers: (await navigator.serviceWorker.getRegistrations()).length, controlled: !!navigator.serviceWorker.controller, caches: await caches.keys(), url: location.href }))()"


# ---- what is installed
def build(name, *real, **env):
    e = {**os.environ, 'SKYWRIGHT_KEYSTORE': f'{T}/{env.pop("key", "mine")}.jks', 'SKYWRIGHT_KEYSTORE_PASSWORD': 'throwaway', 'SKYWRIGHT_KEY_ALIAS': 'skywright', **env}
    r = subprocess.run(['bash', f'{HERE}/build.sh', *real, f'{T}/{name}.apk'], env=e, capture_output=True, text=True)
    if r.returncode or not os.path.exists(f'{T}/{name}.apk'): sys.exit(r.stdout[-3000:] + r.stderr[-6000:])
    return f'{T}/{name}.apk'


OLD_JAVA = '''package com.anielsud.skywright;
import android.app.Activity; import android.os.Bundle; import android.webkit.*; import android.util.Log; import java.io.*; import java.util.Map;
public class MainActivity extends Activity {
    WebResourceResponse serve(WebResourceRequest r) {
        String u = r.getUrl().toString(); if (!u.startsWith("https://anielsud.github.io/skywright/")) return null;
        String path = r.getUrl().getPath().substring("/skywright/".length()), name = path.equals("sw.js") ? "sw.js" : path.isEmpty() || path.endsWith(".html") ? "index.html" : null;
        String type = path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : name != null ? "text/html" : "text/plain";
        try { return new WebResourceResponse(type, "utf-8", 200, "OK", Map.of("Cache-Control", "no-store"), name == null ? new ByteArrayInputStream("old".getBytes()) : getAssets().open(name)); } catch (IOException e) { return null; }
    }
    @Override public void onCreate(Bundle b) {
        super.onCreate(b); WebView w = new WebView(this); w.getSettings().setJavaScriptEnabled(true); w.getSettings().setDomStorageEnabled(true); WebView.setWebContentsDebuggingEnabled(true);
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() { @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest r) { return serve(r); } });
        w.setWebViewClient(new WebViewClient() { @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return serve(r); } });
        w.setWebChromeClient(new WebChromeClient() { @Override public boolean onConsoleMessage(ConsoleMessage m) { Log.i("SkyFrame", "page: " + m.message()); return true; } });
        setContentView(w); w.loadUrl("https://anielsud.github.io/skywright/index.html");
    }
}
'''
SAVED = {'skywright.designs': json.dumps([{'name': 'Test Bird \u00e9 \u2708', 'parts': list(range(400))}]), 'skywright.current': '"Test Bird"', 'skywright.settings': '{"quality":"medium"}'}
OLD_PAGE = '''<!doctype html><meta charset="utf-8"><title>old</title><p>the web shell</p><script type="module">
if (!localStorage.getItem('skywright.designs')) for (const [k, v] of Object.entries(%s)) localStorage.setItem(k, v);
await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready;
if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
for (const n of ['skywright-assets-v1', 'skywright-real-v1', 'skywright-squares-n']) await (await caches.open(n)).put('assets/x', new Response('x'));
console.log('old: ready');
</script>''' % json.dumps(SAVED)


def stand_in():
    d = f'{T}/old'; os.makedirs(f'{d}/src'); os.makedirs(f'{d}/assets'); os.makedirs(f'{d}/classes')
    open(f'{d}/src/MainActivity.java', 'w').write(OLD_JAVA); open(f'{d}/assets/index.html', 'w').write(OLD_PAGE); shutil.copy(f'{REPO}/sw.js', f'{d}/assets/sw.js')  # (the site's real worker)
    open(f'{d}/AndroidManifest.xml', 'w').write(f'''<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="{REAL}" android:versionCode="1" android:versionName="1">
<uses-sdk android:minSdkVersion="24" android:targetSdkVersion="36"/><uses-permission android:name="android.permission.INTERNET"/>
<application android:label="Skywright"><activity android:name=".MainActivity" android:exported="true"><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity></application></manifest>''')
    env = {**os.environ, 'JAVA_HOME': JAVA}
    sh(f'{JAVA}/bin/javac', '-source', '17', '-target', '17', '-cp', PL, '-d', f'{d}/classes', f'{d}/src/MainActivity.java', env=env)
    sh(f'{BT}/d8', '--release', '--min-api', '24', '--lib', PL, '--output', d, *[os.path.join(q, f) for q, _, F in os.walk(f'{d}/classes') for f in F], env=env)
    sh(f'{BT}/aapt2', 'link', '-o', f'{d}/a.apk', '-I', PL, '--manifest', f'{d}/AndroidManifest.xml', '-A', f'{d}/assets')
    sh('zip', '-q', 'a.apk', 'classes.dex', cwd=d); sh(f'{BT}/zipalign', '-f', '4', f'{d}/a.apk', f'{d}/b.apk')
    sh(f'{BT}/apksigner', 'sign', '--ks', f'{T}/mine.jks', '--ks-pass', 'pass:throwaway', '--out', f'{T}/old.apk', f'{d}/b.apk', env=env)
    return f'{T}/old.apk'


for k in ('mine', 'other'):
    sh(f'{JAVA}/bin/keytool', '-genkeypair', '-keystore', f'{T}/{k}.jks', '-storepass', 'throwaway', '-keypass', 'throwaway', '-alias', 'skywright', '-dname', f'CN={k}', '-keyalg', 'RSA', '-validity', '30')
print('building', flush=True)
old = stand_in(); real = build('real', '--real', VERSION_CODE='2'); frame = build('frame'); frame2 = build('frame2', VERSION_CODE='2'); frame3 = build('frame3', VERSION_CODE='3'); forged = build('forged', VERSION_CODE='2', key='other')

adb('root'); adb('wait-for-device'); time.sleep(2)
adb('shell', 'svc', 'wifi', 'disable'); adb('shell', 'svc', 'data', 'disable'); adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable')
adb('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed'); adb('logcat', '-G', '4M')
for i in (REAL, FRAME): adb('uninstall', i)

# ---- today's app, with a saved vehicle, its worker and its caches
ok('Success' in adb('install', old), "the web shell's stand-in installed"); start(f'{REAL}/.MainActivity'); said('old: ready', 90)
w = js(REAL, WEB); ok(w['workers'] == 1 and w['controlled'] and 'skywright-assets-v1' in w['caches'] and len(w['caches']) >= 3, f"it has a worker in control and caches ({w['caches']})")
start(f'{REAL}/.MainActivity'); said('old: ready'); time.sleep(8); adb('shell', 'am', 'force-stop', REAL)  # (the web view writes its storage a few seconds late)

# ---- the new app over it, with no network
ok('Success' in adb('install', '-r', real), 'the real app installs over it (same ID, same key, higher version)'); start(f'{REAL}/.MainActivity')  # (the old activity's name: a home screen icon)
said('web: cleared', 90); ok(any('workers and caches 1 ' in l for l in log()), said('web: cleared')); said('saves: kept'); shot('upgraded'); time.sleep(3)
ok(js(REAL, STORAGE).get('skywright.designs') == SAVED['skywright.designs'], 'the saved vehicle is still there')
w = js(REAL, WEB); old_caches = [c for c in w['caches'] if c != 'skywright-geo-v1']; ok(w['workers'] == 0 and not w['controlled'] and not old_caches and w['url'] == SITE + 'index.html', f"the worker and its caches are gone, at the same address ({w})")
ok(js(REAL, "navigator.userAgent.includes('SkywrightApp/test')"), 'the page knows it is in the app, and one no player has (no PLAYERS=1): its statistics stay here')
files = lambda: adb('shell', 'ls', f'/data/data/{REAL}/files/saves').split()
ok(any(f.startswith('copy-') for f in files()), f'a copy in the app: {files()}')

# ---- the copy is never lost to an emptier one
for k in range(7):
    js(REAL, f"localStorage.removeItem('skywright.designs'); localStorage.setItem('skywright.settings', '{{\"n\":{k}}}'); 1"); adb('shell', 'input', 'keyevent', 'HOME'); time.sleep(1.5); adb('shell', 'am', 'start', '-n', f'{REAL}/.MainActivity'); time.sleep(1.5)
have = [adb('shell', 'cat', f'/data/data/{REAL}/files/saves/{f}') for f in files() if f.startswith('copy-')]
ok(len(have) <= 6 and sum('skywright.designs' in c for c in have) >= 1, f'after 7 copies with no vehicles, one with them is still kept ({len(have)} copies)')

# ---- the web view loses its storage (the newest copy spoiled too): the vehicles come back
adb('shell', 'am', 'force-stop', REAL)
owner = adb('shell', 'stat', '-c', '%u:%g', f'/data/data/{REAL}/files/saves').strip(); adb('shell', f'echo "{{spoiled" > /data/data/{REAL}/files/saves/copy-999.json; chown {owner} /data/data/{REAL}/files/saves/copy-999.json')
adb('shell', f'rm -rf "/data/data/{REAL}/app_webview/Default/Local Storage"'); start(f'{REAL}/.MainActivity'); said('offered back', 60); time.sleep(3)
ok(js(REAL, STORAGE).get('skywright.designs') == SAVED['skywright.designs'], 'storage wiped: the vehicle is put back from the copy, before the game starts')
ok(not any('web: cleared' in l for l in log()), 'the old worker is cleared once, not at every start')

# ---- none of the test's switches
pid = adb('shell', 'pidof', REAL).strip(); adb('shell', 'am', 'broadcast', '-a', f'{FRAME}.DO', '-p', REAL, '--es', 'do', 'state', '--es', 'n', '1'); time.sleep(2)
ok(not any(l.startswith('state ') for l in log()), "it doesn't listen to the test's messages")
start(f'{REAL}/com.skywright.frame.Main', '--es', 'site', 'http://127.0.0.1:1/', '--es', 'updates', 'http://127.0.0.1:1/'); time.sleep(8)
ok(js(REAL, 'location.href') == SITE + 'index.html' and not any('127.0.0.1:1' in l for l in log()), "and takes no address from whoever starts it")
with zipfile.ZipFile(real) as z: names = z.namelist()
ok('assets/site.txt' not in names and 'assets/seed/assets/manifest.json' in names and 'assets/seed/index.html' in names, 'the APK: the seed, no site.txt')

# ---- a tablet that never had it, in airplane mode
adb('shell', 'am', 'force-stop', REAL); adb('shell', 'pm', 'clear', REAL); start(f'{REAL}/.MainActivity')
UP = "({ splash: !!document.querySelector('#splash:not(.hide)'), message: document.querySelector('#splash .boot-msg')?.textContent || '' })"; t0 = time.time()
while (seen := js(REAL, UP, 120))['splash'] and time.time() - t0 < 300: time.sleep(3)
time.sleep(3); shot('first-offline'); ok(not seen['splash'], f"first start with no network: the game is up ({seen}, {time.time() - t0:.0f} s)"); adb('shell', 'am', 'force-stop', REAL)


# ---- the update flow, in the test app against a server here
class Release:
    def __init__(self):
        self.files = {}; release = self

        class H(http.server.BaseHTTPRequestHandler):
            protocol_version = 'HTTP/1.1'
            def log_message(self, *x): pass
            def do_GET(self):
                b = release.files.get(self.path); self.send_response(200 if b is not None else 404); self.send_header('Content-Length', str(len(b or b''))); self.end_headers(); self.wfile.write(b or b'')
        self.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); self.port = self.server.server_address[1]; threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def publish(self, apk, code, sha=None):
        b = open(apk, 'rb').read(); self.files = {'/u/Skywright.apk': b, '/u/update.json': json.dumps({'code': code, 'size': len(b), 'sha256': sha or hashlib.sha256(b).hexdigest()}).encode()}


R = Release(); adb('reverse', f'tcp:{R.port}', f'tcp:{R.port}'); ok('Success' in adb('install', frame), 'the test app installed')
version = lambda: int(re.search(r'versionCode=(\d+)', adb('shell', 'dumpsys', 'package', FRAME))[1])
update = lambda: start(f'{FRAME}/.Main', '--es', 'updates', f'http://127.0.0.1:{R.port}/u/')
left = lambda: adb('shell', 'ls', f'/data/data/{FRAME}/files/update').split()
R.publish(forged, 2); update(); x = said('update:', 90); ok('another signature' in x and not left() and version() == 1, f'an APK with another signature is refused ({x})')
R.publish(frame2, 2, sha='0' * 64); update(); x = said('update:', 90); ok('not the file' in x and not left(), f"one that isn't what update.json names is refused ({x})")
R.publish(frame, 1); update(); x = said('update:', 90); ok('none newer' in x and not left(), f'the same version: nothing fetched ({x})')
adb('shell', 'appops', 'set', FRAME, 'REQUEST_INSTALL_PACKAGES', 'allow'); R.publish(frame2, 2); update(); x = said('update:', 90); ok('ready, version 2' in x and left() == ['next.apk'] and version() == 1, f'a newer one is fetched and waits ({x})')
R.files = {}; update(); said('update: asking', 90)


def button():
    adb('shell', 'uiautomator', 'dump', '/sdcard/u.xml'); m = re.search(r'text="(?:Update|UPDATE|Install)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', adb('shell', 'cat', '/sdcard/u.xml'))
    return m and [(int(m[1]) + int(m[3])) // 2, (int(m[2]) + int(m[4])) // 2]
x, y = wait(button, "Android's question", 60); shot('update'); adb('shell', 'input', 'tap', str(x), str(y)); wait(lambda: version() == 2, 'the update installed', 90); ok(True, "the next start hands it to Android, one tap, and it is installed")
update(); wait(lambda: not left(), 'the file gone'); ok(True, 'and the file is deleted after')
# (what the page calls: src/page/appUpdate.js) Now the app is its own installer: left, it is replaced without a question; on the screen, or in the middle of coming back, never
J = lambda e: js(FRAME, e, site='https://appassets.androidplatform.net/')
time.sleep(5); R.publish(frame3, 3); J('copied.update(true)'); wait(lambda: J('copied.update(false)') == 'ready', 'the next one, fetched while the app is open', 90); ok(version() == 2, 'one published while the app is open is found and fetched')
J('copied.left(), 1'); time.sleep(12); ok(version() == 2 and adb('shell', 'pidof', FRAME).strip() and not any('put in' in l for l in log()), 'on the screen it is not replaced')
J('copied.left(), 1'); adb('shell', 'input', 'keyevent', 'HOME'); x = said('put in, unasked', 60); wait(lambda: version() == 3 or any('wants it asked' in l or 'installer says' in l for l in log()), 'the end of it', 90); ok(version() == 3 and not button(), f'left, it is replaced with no question: version {version()}'); update(); wait(lambda: not left(), 'the file gone')

# ---- a set that needs newer C++ is kept back
with zipfile.ZipFile(frame2) as z: core = json.loads(z.read('assets/seed/assets/manifest.json'))['core']
site = test_store.Site(frame2); adb('reverse', f'tcp:{site.port}', f'tcp:{site.port}')
def publish(title, need):
    site.publish({'tex/t1': b't' * 100}, {**site.page, 'index.html': site.page['index.html'].replace(b'<title>frame</title>', f'<title>{title}</title>'.encode())})
    f = os.path.join(site.dir, 'assets/manifest.json'); m = json.load(open(f)); m['core'] = need; json.dump(m, open(f, 'w'), separators=(',', ':'))
def report():
    adb('shell', 'am', 'broadcast', '-a', f'{FRAME}.DO', '-p', FRAME, '--es', 'do', 'store'); return json.loads(wait(lambda: next((l[6:] for l in log() if l.startswith('store {')), None), 'the report'))
def title():
    n = len([1 for l in log() if l.startswith('said {"page"')]); adb('shell', 'am', 'broadcast', '-a', f'{FRAME}.DO', '-p', FRAME, '--es', 'do', 'page')
    return json.loads(wait(lambda: (lambda L: L[n][5:] if len(L) > n else None)([l for l in log() if l.startswith('said {"page"')]), "the page's title"))['page']['title']
def run(): start(f'{FRAME}/.Main', '--es', 'site', site.url); said('"open"', 90); time.sleep(6); adb('logcat', '-c'); return report()
publish('needs a newer app', core + 1); adb('shell', 'pm', 'clear', FRAME); run(); r = run(); run(); ok(r['kept'] == core + 1 and not r['ready'] and title() == 'frame', f"a set needing a newer C++ is held back, start after start ({r['kept']}, {r['core']})")
publish('for this app', core); run(); r = run(); ok(title() == 'for this app' and not r['kept'], 'one for this C++ is taken up at the next start')

adb('shell', 'am', 'force-stop', FRAME); site.close(); R.server.shutdown(); adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'disable'); shutil.rmtree(T, ignore_errors=True)
print(f'{count} checks, {len(bad)} failed', bad); sys.exit(bool(bad))
