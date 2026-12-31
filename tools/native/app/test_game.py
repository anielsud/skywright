"""The game's own page over the C++ game, as a player has it: opened, a saved vehicle that is no stock one taken from the menu, a flight begun by the page's buttons, its controls touched, paused, left and
come back to, ended, and the hangar again; what the statistics would be told, and that nothing leaves the app:
  tools/native/app/build.sh --page page.apk; tools/native/emulator.sh python3 tools/native/app/test_game.py page.apk [--pictures DIR]
The page is stamped here as a deploy stamps it, so that only the app's own guard keeps its statistics in. How a flight itself goes, with nothing drawn: run_test.sh"""
import base64, glob, json, math, os, re, subprocess, sys, time, urllib.request, zipfile
sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import websockets.sync.client
import test_store
# a made-up Xbox controller, plugged into the emulator (evdev's numbers): its stick, triggers, cross and buttons, and motors
class Pad:
    A, B, MENU = 304, 305, 315
    def __init__(self, adb): # (adb: its command line)
        self.p = subprocess.Popen([*adb, 'shell', 'uinput', '-'], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, text=True); stick, cross = {'value': 0, 'minimum': -32768, 'maximum': 32767, 'fuzz': 0, 'flat': 0, 'resolution': 0}, {'value': 0, 'minimum': -1, 'maximum': 1, 'fuzz': 0, 'flat': 0, 'resolution': 0}
        self.say(command='register', name='Xbox Wireless Controller', vid=0x45e, pid=0x2fd, bus='usb', ff_effects_max=1, configuration=[{'type': 100, 'data': [1, 3, 21]}, {'type': 101, 'data': [*range(304, 319)]}, {'type': 103, 'data': [0, 1, 2, 5, 9, 10, 16, 17]}, {'type': 107, 'data': [80]}],
            abs_info=[{'code': c, 'info': cross if c > 15 else {**stick, 'minimum': 0, 'maximum': 1023} if c in (9, 10) else stick} for c in (0, 1, 2, 5, 9, 10, 16, 17)]); time.sleep(3)
    def say(self, **k): self.p.stdin.write(json.dumps({'id': 1, **k}) + '\n'); self.p.stdin.flush()
    def put(self, kind, code, v): self.say(command='inject', events=[kind, code, v, 0, 0, 0])
    def tap(self, code, kind=1, v=1): self.put(kind, code, v); time.sleep(.25); self.put(kind, code, 0); time.sleep(.45)
    def way(self, x, y): self.tap(16 if x else 17, 3, x or y)
    def close(self): self.p.stdin.close(); self.p.wait(10)
REPO = test_store.REPO; ID = 'com.skywright.frame'; TOOLS = 9334 + int(os.environ.get('PORT', 5580)) - 5580 # (a port of the Mac's own for each emulator: two runs at once, each with its PORT, keep apart)
# in the page: its own modules, a receiver in place of the statistics service, and what the game's module or picture would have been fetched as
READY = "(async () => { const { link } = await import('./src/link.js'); return !!link.P?.run && !document.querySelector('#splash') && link.P.run.state === 0 && !!document.querySelector('#stats')?.textContent; })()"
CATCH = """(async () => { const { Analytics } = await import('./src/analytics.js'), was = Analytics.prototype.capture; window.__told = []; window.__sent = [];
  Analytics.prototype.capture = function (n, p) { window.__told.push([n, JSON.parse(JSON.stringify(p ?? {})), this.on]); return was.call(this, n, p); };
  const f = window.fetch; window.fetch = (u, ...a) => { if (/posthog/.test(String(u?.url ?? u))) { window.__sent.push(String(u)); return Promise.resolve(new Response('')); } return f(u, ...a); }; navigator.sendBeacon = (u) => { window.__sent.push(String(u)); return true; };
  window.__raw = f; window.__hand = []; for (const k of ['pointerdown', 'pointerup', 'pointercancel', 'touchcancel', 'click']) addEventListener(k, (e) => window.__hand.push(k + ' ' + (e.target.id || e.target.dataset?.tab || e.target.className || e.target.tagName)), true); return true; })()"""
# no test talks to the service other players meet through: a stand-in for the page's Peer (src/net.js), in place before the flight's screen is opened. With `codes`, two made-up players are flying at the islands,
# beside wherever we are: Ada, whose session it is, and Bob, who comes with a part gone; __told_off(m): something one of them says
NOBODY = """(() => { const codes = %s, ROOM = 'skywright-v2-islands-1', on = codes.length > 0; window.__ours = []; window.__oursN = 0; window.__room = { open: on };
  const Ev = () => ({ f: {}, on(e, g) { (this.f[e] ||= []).push(g); return this; }, say(e, ...a) { for (const g of this.f[e] || []) g(...a); } }), later = (g, ms = 30) => setTimeout(g, ms);
  window.Peer = class { constructor(id) { Object.assign(this, Ev()); this.id = typeof id === 'string' ? id : null; later(() => { if (this.id === ROOM && window.__room.open) this.say('error', { type: 'unavailable-id' }); else this.say('open'); }); }
    connect(id) { const c = Object.assign(Ev(), { open: false, close() { if (this.open) { this.open = false; clearInterval(this.beat); this.say('close'); } } }), players = [['Ada', 1, 0, []], ['Bob', 2, 1, [3]]].map(([name, i, slot, broken], k) => ({ id: i, name, design: codes[k], realism: 'pilot', slot, broken }));
      if (id !== ROOM || !window.__room.open) { later(() => this.say('error', { type: 'peer-unavailable', message: 'Could not connect to peer ' + id })); return c; } later(() => { c.open = true; c.say('open'); }); let first = null, t0 = 0; const say = (m) => later(() => c.open && c.say('data', JSON.parse(JSON.stringify(m))), 5);
      c.send = (m) => { if (Array.isArray(m)) { window.__ours.push(m); window.__oursN++; if (window.__ours.length > 400) window.__ours.shift(); if (!first) { first = m; t0 = performance.now(); c.beat = setInterval(() => { const [, , , x, y, z, a, b, d, w] = first, f = [-2 * (a * d + w * b), -(1 - 2 * (a * a + b * b))], l = Math.hypot(...f) || 1, u = [f[0] / l, f[1] / l]; for (const i of [1, 2]) { const s = i === 1 ? -9 : 9, k = i === 1 ? 26 : 34; say(['s', i, Math.round(performance.now()), x + u[0] * k - u[1] * s, y, z + u[1] * k + u[0] * s, a, b, d, w, 0, 0, 0, 0, 0, 0, 0, 0, 0]); } }, 80); } return; }
        if (m.type === 'peek') say({ type: 'info', count: 2, max: 6, names: ['Ada', 'Bob'], cfg: { location: 'islands', time: 10, weather: 'clear' } }); if (m.type === 'hello') { window.__hello = m; say({ type: 'welcome', you: 3, host: 1, slot: 2, cfg: { location: 'islands', time: 10, weather: 'clear' }, players }); } };
      window.__told_off = say; window.__gone = () => { window.__room.open = false; say({ type: 'bye' }); }; return c; }
    destroy() { this.destroyed = true; } reconnect() {} }; return true; })()"""
FETCHED = "performance.getEntriesByType('resource').map((r) => new URL(r.name).pathname).filter((p) => /\\.(js|wasm)$/.test(p))"


def run(apk, g, P_=None):
    adb, log, do, ok, wait, state, shot = (g[k] for k in ('adb', 'log', 'do', 'ok', 'wait', 'state', 'shot')); site = test_store.Site(apk); data = {}; run_ = lambda: state()['game']['run']
    with zipfile.ZipFile(apk) as z: data = {n[len('assets/seed/'):]: z.read(n) for n in z.namelist() if n.startswith('assets/seed/assets/') and n != 'assets/seed/assets/manifest.json'}
    for f in glob.glob(f'{REPO}/assets/real/islands/**', recursive=True) + glob.glob(f'{REPO}/assets/walls/*') + glob.glob(f'{REPO}/assets/traffic/*') + glob.glob(f'{REPO}/assets/thumbs/*') + glob.glob(f'{REPO}/assets/sfx/*.ogg') + [f'{REPO}/assets/landmarks/liberty.glb']:
        if os.path.isfile(f): data[os.path.relpath(f, REPO)] = open(f, 'rb').read()
    boot = f'{REPO}/assets/boot/parts.json' # (the parts' pictures, which a deploy bakes: tools/bake/boot.py. Without them the list's pictures are blank here, as in any build that isn't stamped)
    if os.path.isfile(boot): data['assets/boot/parts.json'] = json.dumps({**json.load(open(boot)), 'key': 'another'}).encode() # (another build's: the app is often a release behind)
    v = site.page['src/version.js'].replace(b"COMMIT = 'dev'", b"COMMIT = '9a67a7d'"); assert v != site.page['src/version.js']
    def js(expr, s=60):
        def page():
            pid = adb('shell', 'pidof', ID).strip()
            if not pid: return None
            adb('forward', f'tcp:{TOOLS}', f'localabstract:webview_devtools_remote_{pid}')
            try: L = json.load(urllib.request.urlopen(f'http://127.0.0.1:{TOOLS}/json', timeout=10))
            except OSError: return None
            return next((q['webSocketDebuggerUrl'] for q in L if q['type'] == 'page' and q['url'].startswith(site.url) and '__app-boot' not in q['url']), None)
        with websockets.sync.client.connect(wait(page, 'the page', s), max_size=None, open_timeout=30) as w:
            w.send(json.dumps({'id': 1, 'method': 'Runtime.evaluate', 'params': {'expression': expr, 'awaitPromise': True, 'returnByValue': True}}))
            while True:
                r = json.loads(w.recv(timeout=s))
                if r.get('id') == 1: assert 'exceptionDetails' not in r['result'], (expr[:200], r['result']); return r['result']['result'].get('value')
    P = lambda what: js(f"import('./src/link.js').then(({{ link }}) => link.P.{what})")
    def spot(sel, x=.5, y=.5): # (a place on something of the page's, in the screen's pixels: seen, and not under anything else)
        r = wait(lambda: js(f"(() => {{ const e = document.querySelector({json.dumps(sel)}); if (!e) return null; e.scrollIntoView({{ block: 'nearest' }}); const r = e.getBoundingClientRect(), x = r.x + r.width * {x}, y = r.y + r.height * {y}, t = document.elementFromPoint(x, y); return r.width && (t === e || e.contains(t)) ? [x * devicePixelRatio, y * devicePixelRatio] : null; }})()"), f'{sel} to touch', 40); return [str(int(v)) for v in r]
    def press(sel, **k): # (a busy emulator can hold a finger up so long that it is no tap: again then, and said)
        for _ in range(4):
            js('window.__hand.length = 0'); adb('shell', 'input', 'tap', *spot(sel, **k))
            if until(lambda: js("window.__hand.some((e) => e.startsWith('click'))"), 8): time.sleep(.5); return
            print(f"     {sel}: no click came of a tap: {js('window.__hand')}, frames sent and done {state()['at_'][:2]}, Android's own queue: {[l.strip()[:160] for l in adb('shell', 'dumpsys', 'input').splitlines() if 'Queue' in l and 'length' in l and 'length=0' not in l][:4]}", flush=True)
    def touch(sel): adb('shell', 'input', 'tap', *spot(sel)); time.sleep(1) # (a flight's own buttons: they act as the finger comes down, and no click follows)
    def until(f, s=60):
        t = time.time()
        while not (r := f()) and time.time() - t < s: time.sleep(.5)
        return r
    def seen(name): n = state()['at_'][0]; ok(until(lambda: (lambda s: s['at_'][1] > n + 6 or s['idle'] > 20 and s['at_'][1] >= s['at_'][0] - 3)(state()), 480), f'{name}: drawn, and the GPU done with it'); time.sleep(1.5); return shot(name)
    start = lambda: (adb('shell', 'am', 'force-stop', ID), adb('logcat', '-c'), adb('shell', 'am', 'start', '-n', f'{ID}/.Main', '--es', 'site', site.url), wait(lambda: js(READY), 'the hangar', 240))
    try:
        site.publish(data, {**site.page, 'src/version.js': v, 'src/stamps.js': open(f'{REPO}/src/stamps.js', 'rb').read()}); adb('reverse', f'tcp:{site.port}', f'tcp:{site.port}'); adb('shell', 'am', 'force-stop', ID); adb('shell', 'pm', 'clear', ID)
        start(); had = lambda: (do('store'), time.sleep(1), json.loads([l[6:] for l in log() if l.startswith('store {')][-1]))[2]; until(lambda: (lambda r: r['ready'] or r['set'] == site.version)(had()), 300)
        # a player's own: a stock one with a smoke generator more, saved as the page saves it, and Low for this slow machine
        js("""import('./src/page/lists.js').then(({ PRESETS }) => { const d = structuredClone(PRESETS[0]); d.name = 'Test Bird'; d.parts.push({ ...structuredClone(d.parts[0]), id: 'x_smoke', parent: 0 }); localStorage.setItem('skywright.designs', JSON.stringify([d]));
          localStorage.setItem('skywright.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('skywright.settings') || '{}'), quality: 'low', touch: 'on', v: 3 })); return 1; })"""); time.sleep(6)
        start(); ok(had()['set'] == site.version, 'the page is the site\'s, stamped as a deploy'); js(CATCH); js(NOBODY % '[]'); F = js(FETCHED); bad = [p for p in F if '/vendor/' in p and 'peerjs' not in p or p.endswith(('.wasm', '/gameHere.js', 'K.js', '/linkWasm.js'))]
        ok(len(F) > 20 and not bad, f'the page is up in the hangar, {len(F)} scripts and none of the game\'s ({bad[:5]})'); r = run_(); ok(r['state'] == 0 and r['hangar'] == 1, 'the C++ has its hangar open'); seen('hangar'); L = until(lambda: (lambda L: all(w == 96 for w in L) and L)(js("[...document.querySelectorAll('#part-list .part-card img')].map((e) => e.naturalWidth)")), 60) or js("[...document.querySelectorAll('#part-list .part-card img')].map((e) => e.naturalWidth)"); ok(not os.path.isfile(boot) or L and all(w == 96 for w in L), f'the parts have their pictures: {L}')
        n0 = js("import('./src/page/lists.js').then(({ PRESETS }) => PRESETS[0].parts.length)"); press('#btn-planes'); press('[data-tab="mine"]'); seen('vehicles'); press('.row2 [data-load="mine:0"]')
        ok(until(lambda: js("document.querySelector('#plane-name').value") == 'Test Bird', 20) and P('hangar.told') > 0, 'a saved vehicle, chosen from the menu'); seen('chosen')
        # building: a part touched, held up by a button, a new one put on, taken off, a step back (kern/yard.h; what it's built of: yardHost.cpp)
        # its picture for the menu, drawn by the game and kept by the page
        K = "JSON.parse(localStorage.getItem('skywright.thumbs') || '{}')"; ok(until(lambda: js(f"Object.values({K}).length") == 1, 60), 'the saved vehicle has its picture'); u = js(f"Object.values({K})[0]") or ','
        if P_: open(f'{P_}/saved.webp', 'wb').write(base64.b64decode(u.split(',')[1]))
        n = js(f"(async () => {{ const i = new Image(); i.src = Object.values({K})[0]; await i.decode(); const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = i.width; c.height = i.height; g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let r = 0; for (let k = 0; k < d.length; k += 4) r += d[k] > d[k + 2] + 60; return [c.width, c.height, r / d.length * 4]; }})()"); ok(n[:2] == [320, 240] and n[2] > .01, f'320 by 240, its red on it: {n}')
        PART = os.environ.get('PART') # (one of the slow parts by itself: build, lost, pad, tunnel, online, settings, flight; sound: only whether the recordings open)
        if PART in (None, 'build'):
            B = lambda: (state(), json.loads([l[5:] for l in log() if l.startswith('more {')][-1]))[1]['bench']; b = B(); ok(b['parts'] == n0 + 1 and b['built'] > 0 and b['crew'] > 0 and 1 < b['round'] < 30 and not b['why'], f'it is built on the bench, somebody in it: {b}')
            mid = lambda: js("(() => { for (const [x, y] of [[.5, .5], [.5, .55], [.45, .5], [.55, .5], [.5, .45]]) { const e = document.elementFromPoint(innerWidth * x, innerHeight * y); if (e?.tagName === 'CANVAS' || e?.id === 'hangar-ui' || e === document.body) return [innerWidth * x * devicePixelRatio, innerHeight * y * devicePixelRatio]; } return null; })()")
            def tap(at): adb('shell', 'input', 'tap', *[str(int(v)) for v in at]); time.sleep(1)
            at = wait(mid, 'somewhere on the picture', 30); tap(at); r = until(lambda: (lambda b: b['chosen'] >= 0 and b)(B()), 10); ok(r and not js("document.querySelector('#sel-panel').hidden"), f"a part touched is chosen: {r}"); seen('touched')
            m = B(); x, y = spot('[data-nudge="m1,1"]'); adb('shell', 'input', 'swipe', x, y, x, y, '1500'); b = B(); ok(b['moves'] > m['moves'] + 3, f"held up, it moves: {b['moves'] - m['moves']} steps"); r = until(lambda: (lambda b: b['built'] > m['built'] and b['moved'] == 0 and b['crew'] > 0 and b)(B()), 10); ok(r, f'and is built again: {r or B()}')
            n = B()['parts']; press('[data-cat="fuselage"]'); press('#part-list .part-card'); tap(at); r = until(lambda: (lambda b: b['parts'] > n and b)(B()), 10); ok(r, f'a part chosen from the list, put on where it was touched: {r}'); seen('put')
            press('[data-del]'); ok(until(lambda: B()['parts'] == n, 10), 'and taken off'); press('#btn-undo'); ok(until(lambda: B()['parts'] > n, 10), 'a step back: there again'); seen('undone'); press('#btn-planes'); press('[data-tab="mine"]'); press('.row2 [data-load="mine:0"]'); ok(until(lambda: B()['parts'] == n0 + 1, 20), 'the saved one again')
            # left alone, nothing of it is drawn; a part held over it is seen before it is put on; a rocket and a boat stand on something
            time.sleep(6); i = state(); time.sleep(4); j = state(); ok(j['idle'] > i['idle'] > 0 and j['drawn'] == i['drawn'], f"left alone, it isn't drawn: {j['drawn'] - i['drawn']} frames in 4 s, {j['idle'] - i['idle']} let go")
            hand = lambda what, at: adb('shell', 'input', 'motionevent', what, *[str(int(v)) for v in at]); press('[data-cat="wing"]' if js("!!document.querySelector('[data-cat=\"wing\"]')") else '[data-cat="fuselage"]'); press('#part-list .part-card'); hand('DOWN', at); hand('MOVE', (at[0] + 12, at[1] - 6)); time.sleep(2); seen('ghost'); hand('UP', (at[0] + 12, at[1] - 6)); time.sleep(1)
            NAMES = js("import('./src/page/lists.js').then(({ PRESETS }) => PRESETS.map((p) => p.parts.length))")
            for name, k in (('rocket', 14), ('bike', 15), ('boat', 18)):
                press('#btn-planes'); press('[data-tab="presets"]'); js(f"document.querySelector('.pc-pic[data-load=\"preset:{k}\"]').scrollIntoView({{ block: 'center' }}) || 1"); time.sleep(4); shot(f'menu_{name}'); press(f'.pc-pic[data-load="preset:{k}"]'); r = until(lambda: (lambda b: b['parts'] == NAMES[k] and b['stood'] and b)(B()), 30); ok(r, f'a {name} stands on something: {r or B()}'); time.sleep(8); seen(f'on_{name}')
            press('#btn-planes'); press('[data-tab="mine"]'); press('.row2 [data-load="mine:0"]'); until(lambda: B()['parts'] == n0 + 1, 20)
        if PART == 'build': return
        # the wind tunnel: in, blown harder, out; at Low, then at High (closed and opened again at it)
        def tunnel(q):
            W = lambda: (state(), json.loads([l[5:] for l in log() if l.startswith('more {')][-1]))[1].get('wind'); press('#btn-tunnel'); r = until(lambda: (lambda w: js("!!document.querySelector('#tunnel-ui') && !document.querySelector('#tunnel-ui .wt-load')?.offsetParent") and w and w[2] > 0 and w)(W()), 120); ok(r and r[5] > 5, f'{q}: the wind tunnel: speed, angle, lift, drag, stall, smoke: {r}'); seen(f'tunnel_{q}')
            js("(() => { const e = document.querySelector('#tunnel-ui input[data-k=\"V\"]'); e.value = 560; e.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()"); b = until(lambda: (lambda w: w[0] > r[0] * 1.5 and w)(W()), 20); ok(b and b[2] > r[2] * 2, f'{q}: blown harder: {b}'); seen(f'tunnel_{q}_fast'); s = state(); ok(not s['errors'] and not s['game']['lost'], f"{q}: nothing missing, no complaint: {s['error']} {s['game']['why']}")
            press('#tunnel-ui [data-exit]'); ok(until(lambda: run_()['state'] == 0 and not W(), 20), f'{q}: and out of it'); seen(f'untunnel_{q}'); t = js("window.__told.filter((e) => e[0] === 'wind_tunnel').map((e) => e[1])"); ok(t and t[-1]['plane'] == 'custom' and t[-1]['kind'] == 'plane' and t[-1]['design_hash'] and t[-1]['quality'] == q, f'{q}: the visit is noted: {json.dumps(t[-1:])[:300]}')
        def at(q): js(f"localStorage.setItem('skywright.settings', JSON.stringify({{ ...JSON.parse(localStorage.getItem('skywright.settings')), quality: '{q}' }})) || 1"); time.sleep(6); start(); js(CATCH); js(NOBODY % '[]'); press('#btn-planes'); press('[data-tab="mine"]'); press('.row2 [data-load="mine:0"]')
        if PART in (None, 'tunnel'):
            tunnel('low')
            if PART: at('high'); tunnel('high'); return
        # with two others, made up: found by the flight's screen, flown beside, one losing a part and leaving, then the one whose session it was (kern/others.h; nothing here is connected to anything)
        def others():
            codes = subprocess.run(['node', '--import', './tools/test/node/setup.mjs', '-e', "Promise.all([import('./src/design.js'), import('./src/page/lists.js')]).then(([d, l]) => console.log(JSON.stringify([1, 2].map((k) => d.encodeDesign(l.PRESETS[k])))))"], cwd=REPO, capture_output=True, text=True, check=True).stdout; js(NOBODY % codes.strip().splitlines()[-1])
            O = lambda: (state(), json.loads([l[5:] for l in log() if l.startswith('more {')][-1]))[1]['others']; toast = lambda s: js(f"document.querySelector('#flight-ui').textContent.includes({json.dumps(s)}) || document.body.textContent.includes({json.dumps(s)})")
            press('#btn-fly'); press('[data-loc="islands"]'); ok(until(lambda: js("document.querySelector('.mp-online').textContent.includes('Ada')"), 30), 'online: the flight\'s screen says who is there'); seen('who'); press('#go'); r = until(lambda: (lambda r: (r['state'] == 2 and r['warm'] == 0 or r['failed']) and r)(run_()), 300); ok(r and not r['failed'], f'it flies: {r or run_()}')
            h = js('window.__hello'); ok(h and h['name'] and len(h['design']) > 50 and 'x_smoke' in base64.b64decode(h['design'] + '==').decode('latin1'), 'they were told what we fly'); L = until(lambda: (lambda o: len(o) == 2 and all(q[5] for q in o) and o)(O()), 60); a = run_()['at']; ok(L and all(math.dist(q[1:4], a) < 60 for q in L), f'both there, built and drawn, beside us: {L}')
            T = "[...document.querySelectorAll('.mp-label')].map((e) => [e.textContent, e.getBoundingClientRect().x, e.style.display])"; ok(until(lambda: sorted(t[0].split(' ')[1] for t in js(T)) == ['Ada', 'Bob'], 20), f'their names on them: {js(T)}'); X = js("[...document.querySelectorAll('.mp-label')].map((e) => { const r = e.getBoundingClientRect(); return [(r.x + r.width / 2) / innerWidth, r.bottom / innerHeight]; })"); ok(len(X) == 2 and all(.25 < x < .75 and .2 < y < .6 for x, y in X) and abs(X[0][0] - X[1][0]) > .05, f'the names stand over them: {X}'); seen('others')
            n = js('window.__oursN'); until(lambda: js('window.__oursN') > n, 30); p0 = run_()['at']; w = js('window.__ours.at(-1)'); p1 = run_()['at']; ok(js('window.__oursN') > n and w[1] == 3 and math.dist(w[3:6], p0) + math.dist(w[3:6], p1) < math.dist(p0, p1) + 2, f'ours is told to them ({n} before, {js("window.__oursN")} now): {w[:6]}, between {p0} and {p1}'); b = {q[0]: q for q in O()}
            js("window.__said = [], new MutationObserver((L) => { for (const m of L) for (const e of m.addedNodes) if (e.classList?.contains('toast')) window.__said.push(e.textContent); }).observe(document.body, { childList: true, subtree: true }) || 1"); toast = lambda s: any(s in t for t in js('window.__said')) # (kept as they come: one stands for 3.4 s, less than a look at the state can take here)
            js("window.__told_off({ type: 'event', id: 1, kind: 'break', i: 5 }) || 1"); ok(until(lambda: {q[0]: q for q in O()}[1][4] > b[1][4], 30), 'a part of Ada\'s breaks off'); ok(until(lambda: toast('Ada: '), 10) and not toast('undefined'), f"and it is said, with its name: {js('window.__said')}"); seen('broken')
            js("window.__told_off({ type: 'left', id: 2 }) || 1"); ok(until(lambda: [q[0] for q in O()] == [1], 30) and toast('Bob left'), 'Bob leaves'); js('window.__gone() || 1'); ok(until(lambda: O() == [] and toast('hosting the session now'), 40), 'Ada too: the session goes on, ours'); seen('alone')
            adb('shell', 'input', 'keyevent', 'BACK'); press('[data-a="hangar"]'); ok(until(lambda: run_()['state'] == 0, 20) and not js("!!document.querySelector('#mp-labels')"), 'and back in the hangar'); ok(not js("performance.getEntriesByType('resource').some((r) => /peerjs\\.com/.test(r.name))"), 'the real service was never asked'); js(NOBODY % '[]')
        if PART in (None, 'online'): others()
        if PART == 'online': return
        # two of the settings, each off and on again in a flight, at Low and at High: the edges, and the far treetops (over the islands)
        def settings(q):
            n0 = js("(async () => { document.querySelector('#btn-settings').click(); const b = document.querySelector('[data-cd=\"2\"]'); b.click(); await new Promise((r) => setTimeout(r, 300)); const full = (await import('./src/link.js')).link.set.run.cliff; document.querySelector('[data-cd=\"auto\"]').click(); return [b.offsetParent !== null, full, JSON.parse(localStorage.getItem('skywright.settings')).cliffDetail]; })()"); adb('shell', 'input', 'keyevent', 'BACK'); time.sleep(1); ok(n0 == [True, 3, 'auto'], f'{q}: Cliff detail is among the settings, and the game hears Full: {n0}')
            press('#btn-fly'); press('[data-loc="islands"]'); press('#go'); r = until(lambda: (lambda r: (r['state'] == 2 and r['warm'] == 0 or r['failed']) and r)(run_()), 300); ok(r and not r['failed'], f'{q}: it flies'); time.sleep(12); seen(f'set_{q}'); a = state(); D = lambda: (lambda s: (s['draws'], s['triangles']))(state())
            def turn(box, on, name): adb('shell', 'input', 'keyevent', 'BACK'); press('[data-a="settings"]'); js(f"(() => {{ const e = document.querySelector('{box}'); if (e.checked !== {on}) e.click(); return 1; }})()"); time.sleep(1); adb('shell', 'input', 'keyevent', 'BACK'); ok(until(lambda: run_()['why'] == 0, 15), f'{q}: {name}: set, and on with it'); time.sleep(3); return seen(f'{name}_{q}')
            far = lambda: js("import('./src/link.js').then(({ link }) => link.set.run.far)"); f0 = far(); turn('#farcity', 'false', 'far_off'); b = D(); f1 = far(); turn('#farcity', 'true', 'far_on'); c = D(); a = (a['draws'], a['triangles']); ok([f0, f1, far()] == [1, 0, 1], f'{q}: the far land: there, off, on again, as the game hears it'); ok(q != 'low' or abs(b[0] - a[0]) > 2 and abs(b[0] - c[0]) > 2 and abs(c[0] - a[0]) < abs(b[0] - a[0]), f"{q}: the far treetops, there, off (the trees themselves go further then: other draws), on again (told apart at Low only: at High it is one draw from here, less than what else moves): {a}, {b}, {c}")
            turn('#aa', 'false', 'edges_off'); x = state()['samples']; turn('#aa', 'true', 'edges_on'); s = state(); ok(x[0] == 0 and s['samples'][0] == 1 and not s['errors'] and run_()['state'] == 2 and not run_()['dead'], f"{q}: the edges, off and on again: {x}, {s['samples']} (asked for, what this device's windows can have), no complaint: {s['error']}")
            p = [e[1] for e in js("window.__told.filter((e) => e[0] === 'flight_perf')")]; ok(p and q in (p[0].get('quality'), p[0].get('quality_tier')), f'{q}: flight_perf: {json.dumps(p[:1])[:900]}'); h = [e[1] for e in js("window.__told.filter((e) => e[0] === 'hangar_perf')")]; ok(h, f'{q}: hangar_perf: {json.dumps(h[:1])[:600]}'); ok(not js('window.__told.some((e) => e[2])') and js('window.__sent') == [], f'{q}: none sent')
            adb('shell', 'input', 'keyevent', 'BACK'); press('[data-a="hangar"]'); until(lambda: run_()['state'] == 0, 20)
        if PART == 'settings':
            m = js("performance.getEntriesByType('resource').map((r) => new URL(r.name).pathname).filter((p) => p.includes('/assets/models/'))"); ok(not m, f'no model file fetched by the page: {m[:4]}'); settings('low'); at('high'); time.sleep(12); settings('high'); return
        # the graphics lost (Graphics.java): in the hangar with a vehicle saved a moment before, in a flight, and a third time soon after, when it asks first. (A still hangar draws nothing, so nothing is noticed till something moves: hence the swipe.) Each time a new process, in the hangar, with nothing of the player's changed
        if PART in (None, 'lost'):
            js(CATCH); js("(() => { const L = JSON.parse(localStorage.getItem('skywright.designs')); L.push({ ...L[0], name: 'Late Bird' }); localStorage.setItem('skywright.designs', JSON.stringify(L)); })()")
            KEPT = "[localStorage.getItem('skywright.designs'), JSON.parse(localStorage.getItem('skywright.settings')).quality]"; had_ = js(KEPT); pid = lambda: adb('shell', 'pidof', ID).strip(); again = lambda: any('graphics: gone' in l for l in log())
            for k, where in enumerate(('the hangar', 'a flight', 'the hangar, once more')):
                if k == 1: js(NOBODY % '[]'); press('#btn-fly'); press('[data-loc="islands"]'); press('#go'); ok(until(lambda: run_()['state'] == 2 and run_()['warm'] == 0, 300), 'a flight goes')
                was = pid(); adb('logcat', '-c'); ok(js('copied.lose(1)'), f'in {where} the graphics go'); adb('shell', 'input', 'swipe', '960', '900', '1060', '900', '400'); ok(until(again, 90), f"noticed: {[l for l in log() if 'graphics' in l]}")
                if k == 2:
                    time.sleep(6); ok(pid() == was, 'the third time it waits'); t_ = js("window.__told.filter((e) => e[0] === 'graphics_reset').map((e) => [e[1].why, e[1].n, e[1].stopped, e[1].view])"); ok(t_ == [[3, 3, True, 'hangar']], f'the statistics would know: {t_}'); shot('asks'); adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml'); x = adb('shell', 'cat', '/sdcard/ui.xml'); b = re.search(r'text="Try again"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', x, re.I); ok('keep stopping' in x and b, 'and asks')
                    if b: b = [int(v) for v in b.groups()]; adb('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2))
                ok(until(lambda: pid() not in ('', was) and ' ' not in pid(), 60), f'started again by itself: {was} -> {pid()}'); wait(lambda: js(READY), 'the hangar', 240); n = state()['drawn']; ok(until(lambda: state()['drawn'] > n + 3, 60) or state()['idle'] > 20, 'and draws'); ok(run_()['state'] == 0 and js(KEPT) == had_, "in the hangar, the player's vehicles and settings as they were"); js(CATCH)
            was = pid(); js('setTimeout(() => copied.lose(0), 300)'); ok(until(lambda: pid() not in ('', was) and ' ' not in pid(), 60), f'ended by the driver, as after a real reset: Android opens it again: {was} -> {pid()}'); wait(lambda: js(READY), 'the hangar', 240); ok(js(KEPT) == had_, 'with everything of the player\'s'); js(CATCH)
            shot('after_lost')
            if PART == 'lost': return
            js(NOBODY % '[]')
        # a game controller (#881): from the hangar into a flight and back without a finger
        if PART in (None, 'pad'):
            js(NOBODY % '[]'); q = Pad(os.environ['ADB'].split()); at = lambda: js("(() => { const e = document.querySelector('.pad-at'); return e && (e.id || e.dataset.a || e.dataset.loc || e.textContent.trim().slice(0, 24)); })()"); page_ = lambda: js("[document.body.classList.contains('pad-on'), document.body.classList.contains('touch-on'), !!document.querySelector('#modal-root .modal'), document.querySelector('#hint').textContent]")
            try:
                for _ in range(6): # (the web view tells of one after a press or two)
                    q.way(1, 0)
                    if at(): break
                ok(at(), f'the controller moves about the hangar: {at()}'); shot('pad_hangar')
                for _ in range(10):
                    if at() == 'btn-fly': break
                    q.way(1, 0)
                ok(at() == 'btn-fly', f'to the way out: {at()}'); q.tap(q.A); ok(until(lambda: page_()[2] and at() == 'go', 15), f'A opens the flight: {at()}'); q.tap(q.B); ok(until(lambda: not page_()[2], 10) and run_()['state'] == 0, 'B closes it, and the app stays open'); q.tap(q.A); until(lambda: page_()[2], 10)
                press('[data-loc="islands"]'); time.sleep(.5)
                for _ in range(24): # (a click by the page itself is no finger: still the controller's)
                    if at() == 'go': break
                    q.way(0, 1)
                ok(at() == 'go', f'down to where it starts: {at()}'); q.tap(q.A); ok(until(lambda: run_()['state'] == 2 and run_()['warm'] == 0, 300), 'and it flies'); v = page_(); ok(v[0] and not v[1], f'no touch controls: {v}'); shot('pad_flight')
                m = js("(() => { const g = [...navigator.getGamepads()].find(Boolean); return g && [g.id, g.mapping, g.vibrationActuator ? g.vibrationActuator.type || 'yes' : null]; })()"); ok(m and m[1] == 'standard', f'the controller, as the web view has it: {m}')
                q.tap(q.MENU); ok(until(lambda: page_()[2] and at() == 'resume', 10), f'Menu pauses: {at()}'); shot('pad_paused'); q.tap(q.B); ok(until(lambda: not page_()[2], 10) and run_()['state'] == 2, 'B flies on'); adb('shell', 'input', 'tap', '960', '500'); ok(until(lambda: page_()[1], 10), 'a finger: the touch controls are back')
                q.tap(q.MENU); ok(until(lambda: page_()[2] and at(), 10), f'Menu again: {at()}'); went = []
                for _ in range(12):
                    went.append(at())
                    if went[-1] == 'hangar': break
                    q.way(0, 1)
                q.tap(q.A); ok(until(lambda: run_()['state'] == 0, 60), f'and back to the hangar: {went}, {page_()}')
            finally: q.close()
            if PART == 'pad': return
        H = lambda: json.loads(js('copied.soundSays()')); h = until(lambda: (lambda h: h['clips'] > 100 and not h['left'] and h)(H()), 300); ok(h, f'every recording is opened: {h or H()}'); h or print('\n'.join([l for l in log() if l.startswith('sound:') or 'sfx' in l][:12]))
        if PART == 'sound': return
        # a flight, by the page's buttons
        press('#btn-fly'); press('[data-loc="islands"]'); seen('setup'); press('#go'); until(lambda: run_()['state'] == 1 or run_()['state'] == 2, 20); shot('loading'); r = until(lambda: (lambda r: (r['state'] == 2 and r['warm'] == 0 or r['failed']) and r)(run_()), 300)
        ok(r and not r['failed'] and r['place'] == 'islands' and r['parts'] == n0 + 1 and r['ground'] == 1, f"it flies that design: {r and r['parts']} parts (the stock one has {n0}), on the runway: {r and r['failed']}")
        T = js("[document.querySelector('#loading').classList.contains('show'), document.querySelector('#flight-ui').style.display, document.body.classList.contains('touch-on'), document.querySelector('#hud').textContent]"); ok(not T[0] and T[1] == '' and T[2], 'the loading screen is gone, the flight\'s screen and its touch controls are up'); seen('runway')
        told = lambda name: js(f"window.__told.filter((e) => e[0] === {json.dumps(name)})"); b = told('flight_start'); d = b and b[0][1] or {}
        ok(len(b) == 1 and d['plane'] == 'custom' and d['kind'] == 'plane' and d['location'] == 'islands' and d['start'] == 'runway' and d['parts'] == n0 + 1 and d['engine'] is True and 'x_smoke' in d['part_types'] and d['design_hash'] and d['touch'] is True, f'flight_start is put together: {json.dumps(d)[:300]}')
        # (the loading screen gives up on what is still to come after a minute, kern/run.h settle: on a busy Mac this machine is that slow. Then the rest has to come in the flight)
        a = until(lambda: told('flight_ready'), 10); y = a and a[0][1] or {}; rest = lambda: (state(), json.loads([l[5:] for l in log() if l.startswith('more {')][-1]))[1]['busy']
        ok(len(a) == 1 and y['renderer'] == 'native' and (y['ready_via'] == 'loaded' or y['ready_via'] == 'giveup' and y['settle_ms'] >= 60000), f"flight_ready: {y.get('total_ms')} ms, {y.get('ready_via')}"); ok(until(lambda: rest() == 0, 300), f'everything it is drawn with has come: {rest()} still to')
        C = lambda: js("(() => { const c = document.querySelector('#h-map'); const d = c.getContext('2d').getImageData(c.width * .2, c.height * .2, c.width * .6, c.height * .6).data, s = new Set(); for (let k = 0; k < d.length; k += 40) s.add(d[k] >> 4 << 8 | d[k + 1] >> 4 << 4 | d[k + 2] >> 4); return s.size; })()"); ok(until(lambda: C() > 12, 60), f'the round map shows the place: {C()} colours')
        # out of it, a few steps, and in again
        M = lambda: (state(), json.loads([l[5:] for l in log() if l.startswith('more {')][-1]))[1]; touch('[data-act="exit"]'); r = until(lambda: (lambda m: m['foot'][1] and m)(M()), 20); ok(r and js("document.body.classList.contains('onfoot')"), f"out of it, and on foot: {r and r['foot']}"); seen('onfoot')
        x, y = spot('.t-stick-zone'); a = M()['foot']; adb('shell', 'input', 'swipe', x, y, x, str(int(y) + 130), '900'); b = M()['foot']; ok(b[4] > a[4] + .5, f'the stick walks them: {b[4] - a[4]:.1f} m'); seen('walked')
        for _ in range(4): # (back to where they can reach it)
            if js("document.querySelector('[data-act=\"exit\"]').textContent") == 'GET IN': break
            adb('shell', 'input', 'swipe', x, y, x, str(int(y) - 130), '900'); time.sleep(1)
        touch('[data-act="exit"]'); ok(until(lambda: not M()['foot'][1], 20), 'and in again')
        # the throttle's slider under a finger, then the stick
        x, y = spot('.t-throttle', y=.9); _, top = spot('.t-throttle', y=.04); adb('shell', 'input', 'swipe', x, y, x, top, '900'); r = until(lambda: (lambda r: r['throttle'] > .85 and r)(run_()), 20); ok(r, f"a finger on the throttle: {run_()['throttle']}")
        r = until(lambda: (lambda r: r['speed'] > 34 and r)(run_()), 60); ok(r, f"it runs up: {run_()['speed']} m/s"); y0 = run_()['at'][1]; x, y = spot('.t-stick-zone', x=.5, y=.5)
        for _ in range(6): # (a pull, as long as it needs one)
            adb('shell', 'input', 'swipe', x, y, x, str(int(y) + 130), '1500')
            if (r := run_())['at'][1] > y0 + 12 or r['dead']: break
        ok(r['at'][1] > y0 + 5 and not r['dead'], f"a pull on the stick: {r['at'][1] - y0:.1f} m up"); seen('climb')
        h = until(lambda: (lambda h: h['peak'] > .003 and h)(H()), 15); ok(h and h['on'] and h['loud'] > .001 and not h['dropped'], f'it is heard, its engine too, nothing told is lost: {h or H()}') # (speakerHost.cpp)
        # the report's picture
        u = js("copied.shot(960, 72)"); b = base64.b64decode(u.split(',')[1]) if ',' in u else b''; ok(b[:2] == b'\xff\xd8' and len(b) > 15000, f'a picture for a report: {len(b)} bytes'); P_ and open(f'{P_}/report.jpg', 'wb').write(b)
        # paused by the back button, and on again; by leaving the app
        adb('shell', 'input', 'keyevent', 'BACK'); m = "document.querySelector('#modal-root h2')?.textContent"; ok(until(lambda: run_()['why'] == 1, 15) and js(m) == 'Paused', 'the back button pauses, the menu is up'); a = run_(); time.sleep(2); ok(run_()['steps'] == a['steps'], 'and nothing moves'); ok(until(lambda: H()['peak'] < .001, 15), f"nor is anything heard: {H()['peak']}"); seen('paused')
        adb('shell', 'input', 'keyevent', 'BACK'); ok(until(lambda: run_()['steps'] > a['steps'] and run_()['why'] == 0, 15) and not js(m), 'back again: on with it')
        # (and what the page says of being left to who would replace the app then: src/page/appUpdate.js)
        js("(() => { const c = globalThis.copied; window.__leaves = 0; globalThis.copied = new Proxy({}, { get: (_, k) => k === 'left' ? () => { window.__leaves++; } : typeof c[k] === 'function' ? (...a) => c[k](...a) : c[k] }); return 1; })()")
        adb('shell', 'input', 'keyevent', 'HOME'); time.sleep(4); adb('shell', 'am', 'start', '-n', f'{ID}/.Main'); time.sleep(3); ok(js('window.__leaves') == 0, 'left in a flight: the app may not be replaced'); b = run_(); ok(until(lambda: run_()['why'] == 1, 15) and js(m) == 'Paused' and b['flights'] == 1, 'the app left and come back to: paused, the same flight')
        h = H(); time.sleep(1); ok(h['opened'] == 2 and H()['played'] > h['played'], f'its sound stopped meanwhile and plays again: {h}')
        press('[data-a="hangar"]'); ok(until(lambda: run_()['state'] == 0, 20) and until(lambda: run_()['hangar'] == 1, 5) and js("document.querySelector('#hangar-ui').style.display") == '' and js("document.querySelector('#plane-name').value") == 'Test Bird', 'and back in the hangar, the same vehicle there'); seen('back')
        adb('shell', 'input', 'keyevent', 'HOME'); time.sleep(4); adb('shell', 'am', 'start', '-n', f'{ID}/.Main'); time.sleep(3); x = js('[window.__leaves, document.hidden]'); ok(x[0] >= 1, f'left from the hangar: it may {x}')
        e = until(lambda: told('flight_end'), 10) or [[0, {}]]; d = e[0][1]; ok(len(e) == 1 and d.get('exit') == 'hangar' and d['plane'] == 'custom' and d['design_hash'] == told('flight_start')[0][1]['design_hash'] and d['max_speed_kmh'] > 100 and d['renderer'] == 'native' and d['fps_avg'], f'flight_end is put together: {json.dumps(d)[:400]}')
        # nothing of it was sent, and nothing could be
        ok(js('window.__told.length') >= 3 and not js('window.__told.some((e) => e[2])') and js('window.__sent') == [] and not js("localStorage.getItem('skywright.analyticsQueue')"), f"{js('window.__told.length')} events, none sent or kept for later"); ok(not any('kept back' in l for l in log()), 'none was even tried')
        ok(js("window.__raw('https://eu.i.posthog.com/batch/', { method: 'POST', body: '{}' }).then((r) => r.status, () => 0)") in (0, 403) and any('kept back' in l for l in log()), 'one sent by hand stops in the app')
        # the settings, and the back button over them
        js("""(async () => { document.querySelector('#btn-settings').click(); })()"""); seen('settings'); ok(js("!!document.querySelector('#modal-root .modal')"), 'the settings open'); adb('shell', 'input', 'keyevent', 'BACK'); time.sleep(1); ok(not js("!!document.querySelector('#modal-root .modal')"), 'the back button closes them')
        s = state(); ok(not s['errors'], f"the core has no complaint: {s['error']}"); bad = [l for l in log() if l.startswith('page: ') and ('rror' in l)]; ok(not bad, f'the page said no error {bad[:3]}')
        time.sleep(5); start(); ok(js("JSON.parse(localStorage.getItem('skywright.designs'))[0].name") == 'Test Bird' and js("document.querySelector('#plane-name').value") == 'Test Bird', 'closed and opened again: the saved vehicle is there, and it stands in the hangar')
        # closed in the middle of a flight: its flight_end so far is kept (only where statistics are on: here a stand-in says they are, and nothing goes out), and is gone after the next start
        js(CATCH); js("import('./src/analytics.js').then(({ Analytics }) => { Object.defineProperty(Analytics.prototype, 'on', { get: () => true }); Analytics.prototype.capture = Analytics.prototype.flush = () => {}; return 1; })"); press('#btn-fly'); press('[data-loc="islands"]'); press('#go')
        K = "JSON.parse(localStorage.getItem('skywright.flightOpen') || 'null')"; k = until(lambda: js(K), 300); ok(k and k['props']['exit'] == 'closed' and k['props']['plane'] == 'custom' and k['at'] > 1e12, f'a flight that goes on: its flight_end so far is kept: {json.dumps(k)[:200]}'); time.sleep(5); start(); ok(js(K) is None, 'closed in the middle, and opened again: taken out')
    finally: site.close()


if __name__ == '__main__':
    A = sys.argv[1:]; P_ = A[A.index('--pictures') + 1] if '--pictures' in A else None; A = [a for a in A if a not in ('--pictures', P_)]
    sys.argv = ['test.py', A[0]] + (['--pictures', P_] if P_ else []); src = open(f'{HERE}/test.py').read(); g = {'__name__': 'x', '__file__': f'{HERE}/test.py'}; exec(src[:src.index('\nif not test_store.on_the_mac()')], g)
    g['adb']('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed'); g['adb']('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0'); g['adb']('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1'); g['adb']('install', '-r', A[0]); g['adb']('logcat', '-G', '8M'); run(A[0], g, P_); print(f"{g['count']} checks, {len(g['bad'])} failed"); sys.exit(bool(g['bad']))
