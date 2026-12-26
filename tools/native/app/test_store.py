"""The store on the emulator (../APP.md "The store"), against a small web server of this test's own on the loopback (adb reverse); test.py runs it after its
own checks. A site folder is made from the APK's copy of the page and a few files of assets/, packed by tools/manifest.py as the deploy does it."""
import hashlib, http.server, json, os, shutil, subprocess, sys, tempfile, threading, time, zipfile

HERE = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
sha = lambda b: hashlib.sha1(b).hexdigest()[:12]


def on_the_mac():
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(['clang++', '-std=c++20', '-O1', f'{HERE}/store.cpp', f'{HERE}/store_test.cpp', '-o', f'{d}/t'], check=True)
        return subprocess.run([f'{d}/t'], env={**os.environ, 'TMPDIR': d}, timeout=60).returncode == 0


class Site:
    def __init__(self, apk):
        self.dir = tempfile.mkdtemp(); self.asked = []; self.spoil = {}; self.files = {}
        with zipfile.ZipFile(apk) as z:
            self.page = {n[len('assets/seed/'):]: z.read(n) for n in z.namelist() if n.startswith('assets/seed/') and not n.startswith('assets/seed/assets/')}
        site = self

        class H(http.server.BaseHTTPRequestHandler):
            protocol_version = 'HTTP/1.1'
            def log_message(self, *x): pass
            def do_GET(self):
                p = self.path.split('?')[0]; p = p[len('/skywright/'):] if p.startswith('/skywright/') else p; site.asked.append(p)
                how = site.spoil.get(p) and site.spoil[p].pop(0)
                try: body = open(os.path.join(site.dir, p), 'rb').read()
                except OSError: self.send_response(404); self.send_header('Content-Length', '0'); self.end_headers(); return
                if how == 'wrong': body = body[:7] + bytes([body[7] ^ 1]) + body[8:]
                if how == 'slow': time.sleep(2)
                self.send_response(200); self.send_header('Content-Length', str(len(body))); self.end_headers()
                if how == 'cut': self.wfile.write(body[:len(body) // 2]); self.wfile.flush(); self.close_connection = True; return
                self.wfile.write(body)

        self.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); self.port = self.server.server_address[1]
        self.url = f'http://127.0.0.1:{self.port}/skywright/'; threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def publish(self, data, page):
        shutil.rmtree(self.dir); os.makedirs(self.dir); self.files = {**data, **page}
        for n, b in self.files.items():
            os.makedirs(os.path.dirname(os.path.join(self.dir, n)) or self.dir, exist_ok=True); open(os.path.join(self.dir, n), 'wb').write(b)
        subprocess.run([sys.executable, '-I', f'{REPO}/tools/manifest.py', self.dir], check=True, capture_output=True)
        f = os.path.join(self.dir, 'assets/manifest.json'); m = json.load(open(f))
        m['files'] += [[n, len(b), sha(b), -1, 0] for n, b in page.items()] # (the page's own: by themselves; manifest.py doesn't list them yet)
        open(f, 'w').write(json.dumps(m, separators=(',', ':'))); self.version = sha(open(f, 'rb').read())
        self.pack = {x[0]: m['packs'][x[3]][0] for x in m['files'] if x[3] >= 0}

    def count(self, p): return self.asked.count(p)
    def close(self): self.server.shutdown(); shutil.rmtree(self.dir, ignore_errors=True)


def run(apk, g):
    adb, log, do, ok, wait, said, page, ID = (g[k] for k in ('adb', 'log', 'do', 'ok', 'wait', 'said', 'page', 'ID'))
    site = Site(apk); blob = lambda t, n=20000: (t * n).encode()[:n]
    # (a folder of assets/ each: a pack each)
    data = {'assets/real/t/a': blob('a'), 'assets/real/t/b': blob('b'), 'assets/hangar/h': blob('h'), 'assets/moon/two': blob('2'), 'assets/models/k': blob('k', 300000), 'assets/earth/e': blob('e'), 'assets/flora/big': blob('f', 900000), 'tex/t1': blob('t')}
    site.publish(data, site.page); v1 = site.version; ids = [0]
    reverse = lambda: adb('reverse', f'tcp:{site.port}', f'tcp:{site.port}'); reverse()

    def start(*x):
        adb('shell', 'am', 'force-stop', ID); adb('logcat', '-c'); adb('shell', 'am', 'start', '-n', f'{ID}/.Main', '--es', 'site', site.url, *x); wait(lambda: said('open'), 'the page', 90)
    def ask(path):
        ids[0] += 1; i = ids[0]; do('ask', '--es', 'path', path, '--ei', 'id', str(i)); return i
    def answer(i): return wait(lambda: next((l.split(' ', 2)[2] for l in log() if l.startswith(f'file {i} ')), None), f'the answer {i}', 90)
    def came(path, b=None): b = site.files[path] if b is None else b; return f'0 {len(b)} {sha(b)}'
    def get(path): return answer(ask(path))
    def report():
        n = len([1 for l in log() if l.startswith('store {')]); do('store'); return json.loads(wait(lambda: (lambda L: L[n][6:] if len(L) > n else None)([l for l in log() if l.startswith('store {')]), 'the report', 90))
    def fetched(path): return (lambda n: (lambda: site.count(path) - n))(site.count(path))
    def said_new(key, f):
        n = len([1 for l in log() if l.startswith('said {"' + key)]); f(); return wait(lambda: (lambda L: json.loads(L[n][5:])[key] if len(L) > n else None)([l for l in log() if l.startswith('said {"' + key)]), key, 90)
    def pid(): return adb('shell', 'pidof', ID).strip()

    adb('shell', 'am', 'force-stop', ID); adb('shell', 'pm', 'clear', ID); site.asked.clear()
    start(); r = wait(lambda: (lambda r: r if r['next'] == v1 and r['ready'] else None)(report()), 'the new set', 90)
    ok(site.asked == ['assets/manifest.json'] and page()['title'] == 'frame', f"first start: the page from the APK, only the set looked for ({site.asked})")
    start(); r = report(); ok(r['set'] == v1 and not r['next'], 'next start: the set is taken up')
    n = fetched(site.pack['assets/real/t/a']); ok(get('assets/real/t/a') == came('assets/real/t/a') and n() == 1, 'a first visit fetches')
    ok(get('assets/real/t/b') == came('assets/real/t/b') and n() == 1, 'its neighbour came in the pack')
    start(); ok(get('assets/real/t/a') == came('assets/real/t/a') and n() == 1, "a second visit doesn't fetch")
    for path, how, what in (('tex/t1', 'wrong', 'a wrong hash: refused, tried again'), ('assets/hangar/h', 'cut', 'the connection cut halfway: tried again')):
        site.spoil[site.pack[path]] = [how]; n = fetched(site.pack[path]); r = get(path); ok(r == came(path) and n() == 2, f'{what} ({r}, {n()} fetches)')
    p = site.pack['assets/moon/two']; site.spoil[p] = ['slow']; n = fetched(p); i, j = ask('assets/moon/two'), ask('assets/moon/two'); ok(answer(i) == answer(j) == came('assets/moon/two') and n() == 1, f'two asks for one file: one fetch ({n()})')

    start('--es', 'hold', 'assets/models/k'); before = report()['files']; ask('assets/models/k'); wait(lambda: any(l.startswith('held in the middle') for l in log()), 'the write', 90)
    start(); r = report(); ok(r['bad'] == 0 and r['temps'] == 0 and r['files'] == before, f'killed in the middle of a write: only whole files after ({r})')
    n = fetched(site.pack['assets/models/k']); ok(get('assets/models/k') == came('assets/models/k') and n() == 1, 'and the file is fetched again')

    used = report()['used']; start('--el', 'limit', str(used + 1000)); p = pid(); x = get('assets/flora/big'); r = report()
    ok(x.startswith('2 full') and pid() == p and r['used'] <= used + 1000 and r['temps'] == 0, f'a full disk: failed, with why ({x[:70]})'); ok(get('assets/real/t/a') == came('assets/real/t/a'), 'and what is here is still served')

    start(); ok(said_new('got', lambda: do('get', '--es', 'a', 'tex/t1'))[1:3] == [200, 20000], "the page's own fetch is answered from the store")
    ok(said_new('got', lambda: do('get', '--es', 'a', 'assets/manifest.json'))[1] == 404, 'no manifest for the page: it downloads nothing twice'); ok(said_new('sw', lambda: do('sw')).startswith('refused'), 'and no service worker')

    old_a = site.files['assets/real/t/a']; data2 = {**data, 'assets/real/t/a': blob('A')}; del data2['assets/real/t/b']
    site.publish(data2, {**site.page, 'index.html': site.page['index.html'].replace(b'<title>frame</title>', b'<title>frame 2</title>')}); v2 = site.version; site.asked.clear()
    start(); r = wait(lambda: (lambda r: r if r['next'] == v2 and r['ready'] else None)(report()), 'the newer set', 90)
    ok(page()['title'] == 'frame' and get('assets/real/t/a') == came('assets/real/t/a', old_a) and site.count('index.html') == 1, 'a new set: the running app keeps the old one, the changed page is got beforehand')
    start(); r = report(); n = len(site.asked); ok(r['set'] == v2 and page()['title'] == 'frame 2', 'next start: the new page'); ok(r['bad'] == 0, 'every kept file whole')
    ok(get('tex/t1') == came('tex/t1') and site.pack['tex/t1'] not in site.asked, 'an unchanged file is kept'); ok(get('assets/real/t/b') == '1 0 ' + sha(b''), 'a file gone from the site: gone')
    ok(get('assets/real/t/a') == came('assets/real/t/a') and site.count(site.pack['assets/real/t/a']) == 1, 'a changed one is fetched when asked for')

    adb('reverse', '--remove', f'tcp:{site.port}'); adb('shell', 'svc', 'wifi', 'disable'); adb('shell', 'svc', 'data', 'disable')
    try:
        n = len(site.asked); start(); p = pid(); ok(page()['title'] == 'frame 2' and len(site.asked) == n, 'no network: the app starts and shows its page')
        ok(get('tex/t1') == came('tex/t1'), 'with what it has'); x = get('assets/earth/e'); ok(x.startswith('2 '), f'what it has not: failed, with why ({x})')
        # (with no network: the browser this opens has nothing to send anywhere)
        do('follow', '--es', 'a', f'http://127.0.0.1:{site.port}/elsewhere'); ok(wait(lambda: any(l.startswith('outside http://127.0.0.1') for l in log()), 'the outside link'), "an address that isn't the site's opens in the browser")
        time.sleep(2); adb('shell', 'am', 'start', '-n', f'{ID}/.Main'); ok(page()['title'] == 'frame 2' and pid() == p, 'and the page stays')
    finally:
        adb('shell', 'svc', 'wifi', 'enable'); adb('shell', 'svc', 'data', 'enable'); adb('shell', 'am', 'force-stop', ID); site.close()
