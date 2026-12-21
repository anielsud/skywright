#!/usr/bin/env python3
"""Skywright browser jobs (#278): one headless Chrome per job, booted once, running tools/test/jobs/<job>.js in the
page against flights in a shared World (each map built once per job, each vehicle swapped in once).

  python3 tools/test/jobs.py                         # every job, in parallel (one Chrome each)
  python3 tools/test/jobs.py nyc                     # one job
  python3 tools/test/jobs.py hangar islands --quality low --keep
  python3 tools/test/jobs.py nyc --quality low --ci  # as CI runs it (one matrix entry per job)

Jobs: hangar (boot, audio, modals, hangar shot, wind tunnel; then the render core: Classic fetched none of it, and a
short flight in New mode, #642), nyc, islands, canyon-lauterbrunnen. The in-page side,
and the API a job uses (T.step, T.check, T.start, T.advance, T.frames, ...), is tools/test/jobs/harness.js.

Each step prints PASS/FAIL with its wall time, the frames drawn and the game seconds stepped in it. A step fails if
its code throws or a check in it fails, if it compiles a shader mid-flight (a stall), or if the page logs a console
error, throws, or a request for a file of ours fails while it runs. No step waits for wall-clock time: waits are on
game states or frame counts, with safety timeouts that fail loudly (the page-side one names what it waited for; if the
page stops answering altogether this side gives up on it too). Exits non-zero on any failure.
Geodata tiles come from tools/test/fixtures/geo, never the outside network (--geo; see GeoTiles).
Needs Python 3.9+, the `websockets` package (pip install websockets) and Chrome/Chromium. See tools/test/README.md.
"""
import argparse, asyncio, base64, json, os, re, shutil, subprocess, sys, tempfile, threading, time, urllib.request

import websockets

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import CDP, Problems, free_port, start_server, launch_chrome  # noqa: E402

JOBS = ['hangar', 'nyc', 'islands', 'canyon-lauterbrunnen', 'ultra']
TAG = '\u0001T'
S = 'window.__sky'
# every WebGL context the page makes, from its start: { c: the canvas, t: the kind, stack } (hangar_new.js checks there is only the game's)
GL_MADE = r"""(() => { const seen = (window.__glMade = []); for (const C of [self.HTMLCanvasElement, self.OffscreenCanvas]) { if (!C) continue; const g = C.prototype.getContext;
  C.prototype.getContext = function (t, o) { const r = g.call(this, t, o); if (r && /webgl/.test(t) && !seen.some((s) => s.c === this)) seen.push({ c: this, t, stack: (new Error().stack || '').split('\n').slice(2, 5).join(' | ') }); return r; }; } })();"""
SAVE_LOW = "(() => { const k = 'skywright.settings', s = JSON.parse(localStorage.getItem(k) || '{}'); delete s.renderer; s.quality = 'low'; s.v = Math.max(3, s.v || 0); localStorage.setItem(k, JSON.stringify(s)); return 1; })()"
RULE_JS = """(async () => {
  const K = 'skywright.settings', F = 'skywright.gfxFails', SK = 'skywright.gfxSkip', V = (await import('/src/version.js')).VERSION, out = { V, dead: 0 }; let n = 0;
  const load = (saved, fails, skip) => { localStorage.removeItem(F); sessionStorage.removeItem(SK);
    if (saved === null) localStorage.removeItem(K); else localStorage.setItem(K, JSON.stringify(saved));
    if (fails) localStorage.setItem(F, JSON.stringify(fails)); if (skip) sessionStorage.setItem(SK, '1');
    return import('/src/gfx/mode.js?rule=' + (++n)); };
  const LOW = { quality: 'low', v: 3 };
  let m = await load({ quality: 'medium', v: 3 }, null); out.medium = m.RENDERER + ' ' + m.CHOICE.auto;
  m = await load({ ...LOW, renderer: 'classic' }, null); out.savedClassic = m.RENDERER + ' ' + m.CHOICE.auto;
  m = await load(null, null); out.nothing = m.RENDERER;
  m = await load(LOW, null); out.low = m.RENDERER + ' ' + m.CHOICE.auto;
  const launch = async () => { const mm = await load(LOW, JSON.parse(localStorage.getItem(F) || 'null')); const c = document.createElement('canvas'); mm.core.onDead = () => { out.dead++; }; mm.core.init(c, {}); await mm.core.ready; };
  await launch(); out.afterOne = JSON.parse(localStorage.getItem(F)); out.skipSet = sessionStorage.getItem(SK);
  m = await load(LOW, out.afterOne, true); out.sameTab = m.RENDERER;
  m = await load(LOW, out.afterOne); out.second = m.RENDERER;
  await launch(); out.afterTwo = JSON.parse(localStorage.getItem(F));
  m = await load(LOW, out.afterTwo); out.third = m.RENDERER + ' ' + m.CHOICE.reason;
  m = await load({ ...LOW, renderer: 'new' }, out.afterTwo); out.third_explicit = m.RENDERER;
  m = await load(LOW, { ...out.afterTwo, ver: 'older' }); out.newVersion = m.RENDERER;
  localStorage.setItem(F, JSON.stringify(out.afterTwo)); localStorage.setItem(K, JSON.stringify(LOW)); sessionStorage.removeItem(SK);
  return out; })()"""
GRACE = 120  # s past a step's own (page-side) safety timeout before this side calls the page hung
GEO_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures', 'geo')
# src/geostream.js's two tile hosts: Terrarium heights (z/x/y.png) and EOX Sentinel-2 imagery (z/y/x.jpg)
GEO_URLS = [(re.compile(r'^https://s3\.amazonaws\.com/elevation-tiles-prod/terrarium/(\d+)/(\d+)/(\d+)\.png$'), 'png', False),
            (re.compile(r'^https://tiles\.maps\.eox\.at/wmts/1\.0\.0/s2cloudless_3857/default/g/(\d+)/(\d+)/(\d+)\.jpg$'), 'jpg', True)]
GEO_PATTERNS = ['https://s3.amazonaws.com/elevation-tiles-prod/*', 'https://tiles.maps.eox.at/*']


class GeoTiles:
    """Serves geostream.js's tile requests (made from its Web Worker; a page-level Fetch.enable sees those too) from
    tools/test/fixtures/geo/<z>/<x>/<y>.png|jpg, so no job touches the outside network for geodata. A tile not in the
    set gets a 404, which the game handles as offline (the next coarser level, then the baked edge colour). mode:
    'fixtures' (default), 'record' (fixtures, else the real host, saving what it returns), 'net' (no interception)."""

    def __init__(self, cdp, mode):
        self.cdp, self.mode = cdp, mode
        self.served, self.fetched, self.missed = 0, 0, {}  # missed: fixture path -> times

    async def enable(self):
        if self.mode == 'net':
            return
        self.cdp.handlers.append(self.on)
        await self.cdp.send('Fetch.enable', patterns=[{'urlPattern': u, 'requestStage': 'Request'} for u in GEO_PATTERNS])

    @staticmethod
    def path_of(url):
        for rx, ext, yx in GEO_URLS:
            m = rx.match(url)
            if m:
                z, a, b = m.groups()
                x, y = (b, a) if yx else (a, b)
                return os.path.join(GEO_DIR, z, x, f'{y}.{ext}'), ext
        return None, None

    def on(self, method, p):
        if method == 'Fetch.requestPaused':
            asyncio.ensure_future(self.answer(p['requestId'], p['request']['url']))

    async def answer(self, rid, url):
        path, ext = self.path_of(url)
        body = None
        if path and os.path.exists(path):
            with open(path, 'rb') as f:
                body = f.read()
            self.served += 1
        elif path and self.mode == 'record':
            body = await asyncio.get_event_loop().run_in_executor(None, self.download, url, path)
            if body is not None:
                self.fetched += 1
        if body is None:
            key = os.path.relpath(path, GEO_DIR) if path else url
            self.missed[key] = self.missed.get(key, 0) + 1
        hdrs = [{'name': 'Access-Control-Allow-Origin', 'value': '*'}]  # (the worker fetches with mode: 'cors')
        try:
            if body is None:
                await self.cdp.send('Fetch.fulfillRequest', requestId=rid, responseCode=404, responseHeaders=hdrs, body='')
            else:
                png = body[:4] == b'\x89PNG'  # (EOX answers some empty-sea .jpg tiles with a PNG)
                hdrs.append({'name': 'Content-Type', 'value': 'image/png' if png else 'image/jpeg'})
                await self.cdp.send('Fetch.fulfillRequest', requestId=rid, responseCode=200, responseHeaders=hdrs, body=base64.b64encode(body).decode())
        except Exception:  # noqa: BLE001 - the page went away / navigated: nothing waits for this answer
            pass

    @staticmethod
    def download(url, path):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'skywright-tests'}), timeout=30) as r:
                body = r.read()
        except Exception:  # noqa: BLE001 - a host error is recorded as a miss
            return None
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'wb') as f:
            f.write(body)
        return body

    def summary(self):
        if self.mode == 'net':
            return 'geodata: real network (--geo net)'
        n = sum(self.missed.values())
        s = f'geodata: {self.served} served from fixtures' + (f', {self.fetched} recorded from the hosts' if self.mode == 'record' else '') + f', {n} fell back (404, {len(self.missed)} tiles)'
        if self.missed:
            s += ': ' + ' '.join(sorted(self.missed)[:12]) + (' ...' if len(self.missed) > 12 else '')
        return s


def clean(name):
    return ''.join(c if c.isalnum() or c in '-_' else '_' for c in name)[:80]


class Job:
    """One job in one Chrome: boot, run the job module, print its steps as their events arrive."""

    def __init__(self, args, job, url, ws_url, shots):
        self.a, self.job, self.url, self.ws_url, self.shots = args, job, url, ws_url, shots
        self.results = []  # (name, ok, seconds)
        self.events = None  # (made in run(): a Queue binds to the running loop on Python 3.9)
        self.cur = None  # the step running: {'name', 'timeout', 't0'}
        self.geo = None

    def on_console(self, method, p):
        if method != 'Runtime.consoleAPICalled' or p.get('type') != 'debug':
            return
        a = p.get('args') or []
        v = a[0].get('value') if a else None
        if isinstance(v, str) and v.startswith(TAG):
            try:
                self.events.put_nowait(json.loads(v[len(TAG):]))
            except ValueError:
                pass

    def line(self, ok, name, secs, frames=None, stepped=None, detail=''):
        extra = '' if frames is None else f' {frames:4d} fr {stepped:6.1f} s game'
        print(f'{"PASS" if ok else "FAIL"}  {name:<46} {secs:6.1f} s{extra}  {detail if ok else ""}'.rstrip(), flush=True)

    async def fail_shot(self, name):
        try:
            path = os.path.join(self.shots, f'FAIL-{self.job}-{clean(name)}.png')
            await self.cdp.screenshot(path)
            print(f'      screenshot: {path}', flush=True)
        except Exception:  # noqa: BLE001
            pass

    def problems_lines(self, probs):
        for p in probs[:10]:
            print(f'      {p[:400]}', flush=True)
        if len(probs) > 10:
            print(f'      ... and {len(probs) - 10} more', flush=True)

    async def boot(self):
        cdp = self.cdp
        await cdp.send('Page.navigate', url=self.url)
        t = 240 if self.a.ci else 90
        await cdp.wait_for(f"{S} && {S}.hangar && {S}.presets.length && !document.getElementById('splash')", t, 'the game to boot (window.__sky, splash gone)')
        info = await cdp.js(f'({{ presets: {S}.presets.length, gl: !!{S}.renderer.getContext() }})')
        if not info['gl']:
            raise AssertionError('no WebGL context')
        if self.a.quality:
            await cdp.js(f'{S}.settings.quality = {json.dumps(self.a.quality)}; {S}.applyQuality(); 1')
        # (#642: nothing is saved for the renderer or the quality, so the rule gives Classic (Auto quality), and the harness sets the
        # tier in memory after the boot, never saved: every job's body is Classic, and says so; the default at Low is the hangar
        # job's own steps below, which save Low)
        got = await cdp.js(f'{S}.gfx.renderer')
        if got != 'classic':
            raise AssertionError(f'the job body means to run in Classic, the game booted in {got} (rendererChoice.js: {json.dumps(await cdp.js(S + ".gfx.choice"))})')
        return f"{info['presets']} presets, quality {self.a.quality or 'as saved'}, renderer Classic"

    async def run(self):
        self.events = asyncio.Queue()
        async with websockets.connect(self.ws_url, max_size=None, ping_interval=None) as ws:
            self.cdp = cdp = CDP(ws)
            self.probs = probs = Problems(self.url.rstrip('/'))
            cdp.handlers.append(probs.on)
            cdp.handlers.append(self.on_console)
            self.requested = []
            cdp.handlers.append(self.on_request)
            for d in ('Page', 'Runtime', 'Log', 'Network'):
                await cdp.send(f'{d}.enable')
            if self.a.cpu_throttle > 1:  # (a slow machine on purpose: flake hunting, #717)
                await cdp.send('Emulation.setCPUThrottlingRate', rate=self.a.cpu_throttle)
            self.geo = GeoTiles(cdp, self.a.geo)
            await self.geo.enable()
            # boot: this side's own step (the page has no harness until it is up)
            t0 = time.time()
            try:
                detail, err = await self.boot(), None
            except Exception as e:  # noqa: BLE001
                detail, err = '', str(e) or type(e).__name__
            await asyncio.sleep(0.2)
            p = probs.take()
            ok = err is None and not p
            self.results.append(('boot', ok, time.time() - t0))
            self.line(ok, 'boot', time.time() - t0, detail=detail)
            if err:
                print(f'      error: {err}', flush=True)
            self.problems_lines(p)
            if err:
                await self.fail_shot('boot')
                return
            opts = {'quality': self.a.quality, 'ci': self.a.ci}
            await cdp.js(f"import('/tools/test/jobs/harness.js').then((h) => {{ h.runJob({json.dumps(self.job)}, {json.dumps(opts)}); return 1; }})", timeout=120)
            await self.events_loop()
            if self.job == 'hangar':
                await self.new_renderer()

    def on_request(self, method, p):
        if method == 'Network.requestWillBeSent':
            self.requested.append(p.get('request', {}).get('url', ''))

    async def new_renderer(self):
        """The render core in the game (#642): Classic fetched none of it, then New mode (Settings > Developer > Renderer)
        boots, makes the core, starts a flight and flies a few seconds with no uncaught error, console error or core
        error event; then sets off the effects (an explosion, a splash, a sonic boom, a crash into the ground) and checks
        their layers drew them (#642 P9). One page reload; the rest of the job ran in Classic before it."""
        cdp, probs, name, t0 = self.cdp, self.probs, 'renderer New: core boots and flies', time.time()
        core = [u for u in self.requested if '/vendor/gfx/' in u or '/src/gfx/gfx.js' in u or '/src/gfx/coreLoop.js' in u]
        ok = not core
        self.results.append(('renderer Classic: fetched no render core', ok, 0))
        self.line(ok, 'renderer Classic: fetched no render core', 0, detail=f'{len(self.requested)} requests')
        if core:
            print(f'      fetched: {", ".join(core[:5])}', flush=True)
        t = 240 if self.a.ci else 90
        err, detail = None, ''
        try:
            await self.default_rule()
            # (the default: Low saved, nothing saved for the renderer: New, by the rule (#642). A failure here is step (a))
            await cdp.js(SAVE_LOW)
            await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=GL_MADE)  # (every WebGL context the page makes: New mode makes one, the game's)
            await cdp.send('Page.navigate', url=self.url)
            await cdp.wait_for(f"{S} && {S}.hangar && {S}.presets.length && !document.getElementById('splash')", t, 'the game to boot in New mode')
            ch = await cdp.js(f'({{ r: {S}.gfx.renderer, c: {S}.gfx.choice, saved: JSON.parse(localStorage.getItem("skywright.settings") || "{{}}").renderer ?? null }})')
            dok = ch['r'] == 'new' and ch['c']['auto'] and ch['saved'] is None
            self.results.append(('renderer default: Low with nothing saved runs New', dok, 0))
            self.line(dok, 'renderer default: Low with nothing saved runs New', 0, detail=f"{ch['c']['reason']}, renderer saved: {ch['saved']}")
            if not dok:
                raise AssertionError('the default at Low did not give New: ' + json.dumps(ch))
            await cdp.js('localStorage.setItem("skywright.gfxFails", JSON.stringify({ n: 1, ver: "x" })); 1')  # (one failed launch on record: the core coming up and living ends it, checked below)
            await cdp.wait_for(f'{S}.gfx.core.loop || {S}.gfx.core.failed', t, 'the render core to start')
            failed = await cdp.js(f'{S}.gfx.core.failed')
            if failed:
                raise AssertionError('the render core failed: ' + failed)
            await cdp.js(f'{S}.gfx.core.alive(); 1')
            rec = await cdp.js('JSON.parse(localStorage.getItem("skywright.gfxFails") || "{}").n')
            self.results.append(('renderer default: a core that lived ends the failures in a row', rec == 0, 0))
            self.line(rec == 0, 'renderer default: a core that lived ends the failures in a row', 0, detail=f'failed launches on record: {rec}')
            if self.a.quality:
                await cdp.js(f'{S}.settings.quality = {json.dumps(self.a.quality)}; {S}.applyQuality(); 1')
            hn = await cdp.js("import('/tools/test/jobs/hangar_new.js').then((m) => m.inHangar())", timeout=t * 2)  # (#642 H1: the builder's loop on the core)
            self.results.append(('renderer New: the hangar builds and draws', hn['ok'], 0))
            self.line(hn['ok'], 'renderer New: the hangar builds and draws', 0, detail=hn['detail'] if hn['ok'] else '; '.join(hn['fails'])[:400])
            await cdp.js(f"(() => {{ Object.assign({S}.flightCfg, {{ location: 'islands', online: false, mode: 'free', start: 'runway' }}); {S}.hangar.load({S}.presets[0]); {S}.startFlight(); return 1; }})()")
            await cdp.wait_for(f'{S}.F && {S}.F.t > 3 && !{S}.F.warm', t * 2, 'the flight to fly 3 s in New mode')
            # (a flight is never switched: the tier changed in play, the renderer stays; the rule would say Classic at the next start)
            await cdp.js(f"{S}.settings.quality = 'high'; {S}.applyQuality(); 1")
            sw = await cdp.js(f"({{ r: {S}.gfx.renderer, f: !!{S}.F, loop: !!{S}.gfx.core.loop, dead: !!{S}.gfx.core.dead }})")
            sok = sw['r'] == 'new' and sw['f'] and sw['loop'] and not sw['dead']
            self.results.append(('renderer default: a tier change in a flight does not switch renderer', sok, 0))
            self.line(sok, 'renderer default: a tier change in a flight does not switch renderer', 0, detail='High set at Low in New: ' + json.dumps(sw))
            await cdp.js(f"{S}.settings.quality = 'low'; {S}.applyQuality(); 1")
            r = await cdp.js(f"(() => {{ const c = {S}.gfx.core; return {{ errors: c.errors.map((e) => `${{e.code}} op ${{e.op}}: ${{e.message}}`), frames: c.loop.frames, draws: c.stats?.draws, layers: c.layers.report(), misses: [...{S}.gfx.misses.keys()] }}; }})()")
            bad = [f'{k}: {v["failed"]}' for k, v in r['layers'].items() if v['failed']]
            if r['errors'] or bad:
                raise AssertionError('core errors: ' + '; '.join(r['errors'][:5] + bad))
            detail = f"{r['frames']} core frames, {r['draws']} draws, layers {', '.join(r['layers']) or 'none'}"
            # (#642 P9: the effects in New mode: an explosion, a splash, a sonic boom, then the vehicle flown into the ground
            # (a break-up); about 2 s of frames, then no core error, every effect layer made and drawing)
            fx = await cdp.js(f"""(async () => {{ const S = {S}, F = S.F, ac = F.ac, raf = () => new Promise((r) => requestAnimationFrame(r));
                const p = ac.x.clone(); p.z -= 60; F.effects.explosion(p, 1); F.effects.splash(p, 20); F.sonic.boom({{ effects: F.effects, world: F.world }});
                /* (#642 looks rest: a building's debris in New mode, the destruct layer's records (a typed-array fault there once
                   killed the renderer unnoticed): wall chunks of a windowed cell and a plain one, glass shards, round p) */
                const X = F.world.destruct, Cm = await import('/src/facades.js');
                for (let i = 0; i < 24; i++) X.spawn(X.chunks, p.x + (i % 5) * 2, p.y + 4, p.z + (i % 3) * 2, i % 4 - 2, 3, i % 3 - 1, 1.2, 0.8, 1, [i % 2 ? Cm.C.GLASS : Cm.C.PLAIN, 120, 140, 160], 4);
                for (let i = 0; i < 12; i++) X.spawn(X.shards, p.x + i, p.y + 3, p.z, 1, 2, 1, 0.4, 0.4, 1, new S.THREE.Color(0.6, 0.7, 0.8), 10);
                const g = F.world.heightAt(ac.x.x, ac.x.z); ac.x.y = g + 12; ac.v.set(0, -45, -30); ac.syncVisual?.();
                const t0 = F.t; while (F.t - t0 < 1.5) await raf();
                const veh = () => S.gfx.core.loop.layers.live.get('F.ac.root')?.ctx.veh?.built; /* (the pieces are looked for every 8 drawn frames: a loaded machine draws few in 1.5 s) */
                for (let i = 0; i < 300 && F.debris?.length && !veh()?.debris?.size; i++) await raf();
                const c = S.gfx.core, L = c.loop.layers, rep = L.report(), fxm = await import('/src/gfx/layers/fx.js'), st = fxm.fxStats(L), V = L.live.get('F.ac.root')?.ctx.veh?.built;
                const dm = await import('/src/gfx/layers/destruct.js'), ds = dm.destructStats(L);
                return {{ chunks: (ds?.chunks || []).reduce((n, q) => n + q.n, 0), shards: ds?.pools?.[1]?.n ?? 0, errors: c.errors.map((e) => `${{e.code}} op ${{e.op}}: ${{e.message}}`), rep: Object.fromEntries(['fx.smoke', 'fx.fire', 'world.destruct.group', 'F.sonic.vapour', 'F.sonic.plasma', 'F.sonic.ringWarm', 'F.nav'].map((k) => [k, rep[k] || null])),
                  smoke: st['fx.smoke']?.records ?? 0, fire: st['fx.fire']?.records ?? 0, alive: !!st['fx.smoke']?.alive, rings: F.sonic.rings.length, debris: F.debris?.length ?? 0, pieces: V?.debris?.size ?? 0, dead: !!ac.dead }}; }})()""", timeout=60)
            missing = [k for k, v in fx['rep'].items() if not v or v['failed'] or not v['ready']]
            if fx['errors'] or missing or not fx['smoke'] or not fx['fire'] or not fx['alive']:
                raise AssertionError(f"effects in New mode: core errors {fx['errors'][:5]}, layers missing or failed {missing}, records smoke {fx['smoke']} fire {fx['fire']} alive {fx['alive']}")
            if fx['chunks'] < 2 or fx['shards'] < 2:
                raise AssertionError(f"effects in New mode: a building's debris not drawn (chunk records {fx['chunks']}, shard records {fx['shards']})")
            if fx['debris'] and not fx['pieces']:
                raise AssertionError(f"effects in New mode: {fx['debris']} break-up pieces in the flight, none drawn")
            detail += f"; effects: {fx['smoke']} smoke and {fx['fire']} fire records, {fx['rings']} boom rings, {fx['debris']} break-up pieces ({fx['pieces']} meshes drawn), building debris {fx['chunks']} chunk and {fx['shards']} shard records"
            # (readiness 3: the restart test in New mode, restart.js's counts; the canyon-lauterbrunnen job runs it in Classic)
            rs = await cdp.js("import('/tools/test/jobs/hangar_new.js').then((m) => m.restarts(2))", timeout=t * 3)
            self.results.append(('renderer New: Fly again keeps one World, its listeners and layers flat', rs['ok'], 0))
            self.line(rs['ok'], 'renderer New: Fly again keeps one World, its listeners and layers flat', 0, detail=rs['detail'] if rs['ok'] else '; '.join(rs['fails'])[:400])
            if not rs['ok']: print('      ' + '; '.join(rs['fails'])[:600] + ' (' + rs['detail'] + ')', flush=True)
            hb = await cdp.js("import('/tools/test/jobs/hangar_new.js').then((m) => m.back())", timeout=t * 2)  # (back from the flight: the hangar's layers again)
            self.results.append(('renderer New: back in the hangar', hb['ok'], 0))
            self.line(hb['ok'], 'renderer New: back in the hangar', 0, detail=hb['detail'] if hb['ok'] else '; '.join(hb['fails'])[:400])
            # (readiness 3: "the hangar holds no World" in New: nothing keeps it (kept, the stream pool, flora) and, after a
            # forced collection, no World is alive at all (Runtime.queryObjects counts what is reachable: a WeakRef can still
            # resolve for a collection or two). Before #727 / #728 the last World stayed whole here, ~1.3 GB at New York)
            hw = await cdp.js("import('/tools/test/jobs/hangar_new.js').then((m) => m.holds())", timeout=60)
            await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.collectGarbage', _timeout=120)
            proto = (await cdp.send('Runtime.evaluate', expression='window.__jobWorldProto'))['result']['objectId']
            arr = (await cdp.send('Runtime.queryObjects', _timeout=120, prototypeObjectId=proto, objectGroup='job'))['objects']['objectId']
            alive = (await cdp.send('Runtime.callFunctionOn', objectId=arr, functionDeclaration='function () { return this.length; }', returnByValue=True))['result']['value']
            await cdp.send('Runtime.releaseObjectGroup', objectGroup='job'); await cdp.js('delete window.__jobWorldProto, 1')
            hok = not hw['kept'] and not hw['holds'] and alive == 0
            self.results.append(('renderer New: the hangar holds no World', hok, 0))
            hd = f"{alive} World(s) alive after a forced collection" + (', kept' if hw['kept'] else '') + (', held by ' + ', '.join(hw['holds']) if hw['holds'] else '')
            self.line(hok, 'renderer New: the hangar holds no World', 0, detail=hd)
            if not hok: print('      ' + hd, flush=True)
            # (#642 D1: the wind tunnel warms its own outputs behind its opening screen: open it, wind past Mach 1 (the cone),
            # back to the hangar; its first draws go in the ledger below. Its opening waited on with this step's safety net, t: the
            # fixed 60 s it had was 2x what a CI runner takes, a flake on a slow one, #717)
            tn = await cdp.js(f"""(async () => {{ const S = {S}, raf = () => new Promise((r) => requestAnimationFrame(r)); S.openTunnel(); const t0 = performance.now();
                while (performance.now() - t0 < {t * 1000} && (!S.tunnel?.ready || document.querySelector('#tunnel-ui .wt-load'))) await raf();
                const ok = !!S.tunnel?.ready && !document.querySelector('#tunnel-ui .wt-load'), inp = document.querySelector('#tunnel-ui input[data-k=V]');
                if (inp) {{ inp.value = 1000; inp.dispatchEvent(new Event('input')); }} for (let i = 0; i < 60; i++) await raf();
                const fail = Object.entries(S.gfx.core.layers.report()).filter(([k, v]) => v.failed).map(([k, v]) => k + ': ' + v.failed); S.closeTunnel(); for (let i = 0; i < 20; i++) await raf();
                return {{ ok: ok && !fail.length, ms: Math.round(performance.now() - t0), fail }}; }})()""", timeout=t * 2)
            self.results.append(('renderer New: the wind tunnel opens', tn['ok'], 0))
            self.line(tn['ok'], 'renderer New: the wind tunnel opens', 0, detail=f"{tn['ms']} ms to its first frame" if tn['ok'] else '; '.join(tn['fail'])[:400] or 'still opening')
            # (#642 Medium 3: every tier's lean facade codes against Classic's cells at that tier: kind, window share, wall colour)
            at = await cdp.js("import('/tools/test/jobs/hangar_new.js').then((m) => m.atlasTiers())", timeout=t * 2)
            self.results.append(('renderer New: the lean facade codes are Classic\'s cells at every tier', at['ok'], 0))
            self.line(at['ok'], 'renderer New: the lean facade codes are Classic\'s cells at every tier', 0, detail=at['detail'] if at['ok'] else '; '.join(at['fails'])[:400])
            # (#642 Medium: a flight at Medium, the first tier above Low: shadows on, its switch off and on; the ledger below covers it)
            md = await cdp.js("import('/tools/test/jobs/hangar_new.js').then((m) => m.medium())", timeout=t * 3)
            self.results.append(('renderer New: a Medium flight with the sun\'s shadows', md['ok'], 0))
            self.line(md['ok'], 'renderer New: a Medium flight with the sun\'s shadows', 0, detail=md['detail'] if md['ok'] else '; '.join(md['fails'])[:400])
            # (#642 D1, the warm-up: the core's first-draw ledger over the hangar, the flight, its effects, the hangar again and the tunnel:
            # no (material, variant) first drawn after a loading phase without a warm draw, and no layer asked for an output
            # it did not declare (OUTPUTS). Exact counts, no timing: gfx/core/warm.inl)
            wr = await cdp.js(f"(() => {{ const r = {S}.gfx.core.layers.warmReport(); return {{ unwarmed: r.unwarmed, pairs: r.pairs, drawn: r.drawn, outputs: r.outputs, list: r.list.slice(0, 12).map((e) => e.output + ':' + e.variant), refused: r.refused.slice(0, 12).map((e) => e.id + ' ' + e.name), compat: r.compat }}; }})()")
            wok = wr['unwarmed'] == 0 and not wr['refused'] and not wr['compat'] and wr['drawn'] > 0
            self.results.append(('renderer New: nothing first drawn after loading (warm-up)', wok, 0))
            self.line(wok, 'renderer New: nothing first drawn after loading (warm-up)', 0, detail=f"{wr['outputs']} outputs, {wr['drawn']} warm draws, {wr['pairs']} programs drawn")
            if not wok:
                print(f"      un-warmed first draws {wr['unwarmed']}: {', '.join(wr['list'])}; undeclared: {', '.join(wr['refused']) or 'none'}; layers with no OUTPUTS: {', '.join(wr['compat']) or 'none'}", flush=True)
        except Exception as e:  # noqa: BLE001
            err = str(e) or type(e).__name__
        finally:
            try:
                await cdp.js("(() => { const k = 'skywright.settings', s = JSON.parse(localStorage.getItem(k) || '{}'); delete s.renderer; localStorage.setItem(k, JSON.stringify(s)); return 1; })()")
            except Exception:  # noqa: BLE001
                pass
        await asyncio.sleep(0.2)
        p = probs.take()
        ok = err is None and not p
        self.results.append((name, ok, time.time() - t0))
        self.line(ok, name, time.time() - t0, detail=detail)
        if err:
            print(f'      error: {err}', flush=True)
        self.problems_lines(p)
        if not ok:
            await self.fail_shot(name)

    async def default_rule(self):
        """#642: which renderer a start uses, in the real browser, and the core's failures in a row. Still in the Classic page of
        the job, after its 'fetched no render core' check. Each case writes the saved state and loads mode.js afresh (a query on
        its URL: a new evaluation of the real module, which reads the storage as it loads) instead of booting the game; the
        failures are real ones (core.init with the core's wasm blocked, twice), the last launch a real boot."""
        cdp, probs, t = self.cdp, self.probs, 240 if self.a.ci else 90
        def put(label, ok, detail=''):
            self.results.append((label, ok, 0)); self.line(ok, label, 0, detail=detail)
        probs.take()
        await cdp.send('Network.setBlockedURLs', urls=['*skygfx.wasm*'])
        try:
            r = await cdp.js(RULE_JS, timeout=t)
        finally:
            await cdp.send('Network.setBlockedURLs', urls=[])
        probs.take()  # (the two failed starts log their errors and a failed request, on purpose)
        put('renderer default: Medium with nothing saved runs Classic', r['medium'] == 'classic true', r['medium'])
        put('renderer default: nothing saved at all (a first launch) runs Classic', r['nothing'] == 'classic', r['nothing'])
        put('renderer default: Low with nothing saved for the renderer is New, Automatic', r['low'] == 'new true', r['low'])
        put('renderer default: saved Classic at Low runs Classic, a choice', r['savedClassic'] == 'classic false', r['savedClassic'])
        a1, a2 = r['afterOne'] or {}, r['afterTwo'] or {}
        put('renderer fallback: the wasm failing to load is a failed launch, counted', r['dead'] == 2 and a1.get('n') == 1 and a2.get('n') == 2 and a2.get('ver') == r['V'], f"deaths {r['dead']}, on record {a1.get('n')} then {a2.get('n')} (version {a2.get('ver')})")
        put('renderer fallback: the tab that lost its core stays Classic; the next launch tries New again', r['skipSet'] == '1' and r['sameTab'] == 'classic' and r['second'] == 'new', f"same tab {r['sameTab']}, next launch {r['second']}")
        put('renderer fallback: after two failed launches the third does not try New', r['third'].startswith('classic'), r['third'])
        put('renderer fallback: a saved New is still New; a new game version tries New again', r['third_explicit'] == 'new' and r['newVersion'] == 'new', f"explicit {r['third_explicit']}, new version {r['newVersion']}")
        # (the third launch for real: a boot with two failures on record runs Classic, fetches no core, and says so once, through analytics' own gate)
        await cdp.js('localStorage.removeItem("skywright.gfxDisabledSent"); 1')
        mark = len(self.requested)
        await cdp.send('Page.navigate', url=self.url)
        await cdp.wait_for(f"{S} && {S}.hangar && {S}.presets.length && !document.getElementById('splash')", t, 'the game to boot with two failed launches on record')
        b = await cdp.js(f'({{ r: {S}.gfx.renderer, reason: {S}.gfx.choice.reason, sent: JSON.parse(localStorage.getItem("skywright.gfxDisabledSent") || "null"), v: JSON.parse(localStorage.getItem("skywright.gfxFails") || "{{}}").n }})')
        core = [u for u in self.requested[mark:] if '/vendor/gfx/' in u or '/src/gfx/coreLoop.js' in u]
        put('renderer fallback: the third launch boots Classic, no core fetched, the report made once', b['r'] == 'classic' and not core and b['sent'] and b['v'] == 2, f"{b['reason']}; core requests {len(core)}")
        await cdp.js('localStorage.removeItem("skywright.gfxFails"); sessionStorage.removeItem("skywright.gfxSkip"); 1')
        probs.take()

    async def events_loop(self):
        cdp, probs = self.cdp, self.probs
        last = 'boot'
        while True:
            limit = (self.cur['timeout'] + GRACE) if self.cur else 300 * (2 if self.a.ci else 1)
            t_wait = time.time()
            ev = None
            while ev is None:
                try:
                    ev = await asyncio.wait_for(self.events.get(), 5)
                except asyncio.TimeoutError:
                    if cdp.reader.done():
                        where = f"in step '{self.cur['name']}'" if self.cur else f"after '{last}'"
                        self.results.append((self.cur['name'] if self.cur else f'after {last}', False, 0))
                        print(f'FAIL  the browser went away {where}', flush=True)
                        return
                    if time.time() - t_wait > limit:
                        where = f"step '{self.cur['name']}'" if self.cur else f"the next step after '{last}'"
                        name = self.cur['name'] if self.cur else f'after {last}'
                        self.results.append((name, False, time.time() - (self.cur or {'t0': t_wait})['t0']))
                        print(f'FAIL  {name:<46} the page stopped answering in {where} ({limit:.0f} s without word)', flush=True)
                        self.problems_lines(probs.take())
                        await self.fail_shot(name)
                        return
            e = ev.get('e')
            if e == 'begin':
                stray = probs.take()
                if stray:  # (between steps: the previous step's async tail, or the job's own code)
                    self.results.append((f'between steps (after {last})', False, 0))
                    print(f'FAIL  {"between steps (after " + last + ")":<46}', flush=True)
                    self.problems_lines(stray)
                self.cur = {'name': ev['name'], 'timeout': ev.get('timeout') or 600, 't0': time.time()}
                print(f'  ..  {ev["name"]}', flush=True)
            elif e == 'check':
                if ev.get('inStep'):
                    print(f'      {"ok  " if ev["ok"] else "FAIL"}  {ev["name"]}' + (f'  ({ev["detail"]})' if ev.get('detail') else ''), flush=True)
                else:
                    self.results.append((ev['name'], ev['ok'], 0))
                    self.line(ev['ok'], ev['name'], 0, detail=ev.get('detail', ''))
                    if not ev['ok'] and ev.get('detail'):
                        print(f'      {ev["detail"][:600]}', flush=True)
            elif e == 'log':
                print(f'      {ev["msg"]}', flush=True)
            elif e == 'shot':
                try:
                    await cdp.screenshot(os.path.join(self.shots, f'{self.job}-{clean(ev["name"])}.png'))
                except Exception as x:  # noqa: BLE001 - the page's T.shot still gets its answer; a missing picture isn't a failure
                    print(f'      screenshot {ev["name"]} failed: {x}', flush=True)
                await cdp.js(f'window.__T && window.__T.ack({int(ev["id"])})')
            elif e == 'end':
                p = probs.take()
                ok = bool(ev['ok']) and not p
                secs = ev.get('ms', 0) / 1000
                self.results.append((ev['name'], ok, secs))
                self.line(ok, ev['name'], secs, ev.get('frames', 0), ev.get('stepped', 0), ev.get('detail', ''))
                if ev.get('error'):
                    print(f'      error: {ev["error"][:1500]}', flush=True)
                self.problems_lines(p)
                if not ok:
                    await self.fail_shot(ev['name'])
                last, self.cur = ev['name'], None
            elif e == 'done':
                await asyncio.sleep(0.3)
                p = probs.take()
                if ev.get('error'):
                    self.results.append((f'{self.job} (outside any step)', False, 0))
                    print(f'FAIL  the job threw outside any step: {ev["error"][:1500]}', flush=True)
                if p:
                    self.results.append((f'after the last step ({last})', False, 0))
                    print(f'FAIL  after the last step ({last})', flush=True)
                    self.problems_lines(p)
                return


def run_one(a, job):
    port = a.port or free_port()
    srv = None if a.url else start_server(port)
    url = (a.url or f'http://127.0.0.1:{port}').rstrip('/') + '/'
    shots = os.path.abspath(a.out) if a.out else tempfile.mkdtemp(prefix=f'skywright-{job}-')
    os.makedirs(shots, exist_ok=True)
    profile = tempfile.mkdtemp(prefix='skywright-chrome-')
    proc, ws_url = launch_chrome(a.cdp_port or free_port(), profile, a.size.replace('x', ','))
    print(f'Skywright job {job}: {url} (quality {a.quality or "as saved"}{", CI" if a.ci else ""})', flush=True)
    t0, j = time.time(), Job(a, job, url, ws_url, shots)
    try:
        asyncio.run(j.run())
    except Exception as e:  # noqa: BLE001
        j.results.append((f'{job} harness', False, 0))
        print(f'FAIL  the harness itself: {e}', flush=True)
    finally:
        proc.terminate()
        try:
            proc.wait(5)
        except subprocess.TimeoutExpired:
            proc.kill()
        if srv:
            srv.shutdown()
        shutil.rmtree(profile, ignore_errors=True)
    failed = [n for n, ok, _ in j.results if not ok]
    if j.geo:
        print(j.geo.summary(), flush=True)
    print('-' * 72)
    if failed or not j.results:
        print(f'FAIL  {job}: {len(failed)} of {len(j.results)} failed in {time.time() - t0:.0f} s: {", ".join(failed)}')
    else:
        print(f'PASS  {job}: all {len(j.results)} in {time.time() - t0:.0f} s')
    if a.keep or a.out or failed:
        print(f'screenshots: {shots}')
    else:
        shutil.rmtree(shots, ignore_errors=True)
    return 1 if failed or not j.results else 0


def run_many(a, jobs):
    """Each job in its own jobs.py (own server, Chrome and screenshot folder), all at once; lines prefixed as they come."""
    t0, procs = time.time(), {}
    base = [sys.executable, os.path.abspath(__file__), '--size', a.size] + (['--quality', a.quality] if a.quality else []) + (['--ci'] if a.ci else []) + (['--keep'] if a.keep else []) + (['--url', a.url] if a.url else []) + ['--geo', a.geo] + (['--cpu-throttle', str(a.cpu_throttle)] if a.cpu_throttle > 1 else [])
    for job in jobs:
        cmd = base + [job] + (['--out', os.path.join(os.path.abspath(a.out), job)] if a.out else [])
        procs[job] = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    w = max(len(j) for j in jobs)

    def pump(job, p):
        for ln in p.stdout:
            print(f'[{job:<{w}}] {ln.rstrip()}', flush=True)
    threads = [threading.Thread(target=pump, args=(j, p), daemon=True) for j, p in procs.items()]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    bad = [j for j, p in procs.items() if p.wait() != 0]
    print('=' * 72)
    print(f"{'FAIL' if bad else 'PASS'}  {len(jobs) - len(bad)}/{len(jobs)} jobs passed in {time.time() - t0:.0f} s" + (f": failed {', '.join(bad)}" if bad else ''))
    return 1 if bad else 0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('jobs', nargs='*', metavar='job', help=f'jobs to run (default: all of {", ".join(JOBS)})')
    ap.add_argument('--quality', choices=['auto', 'low', 'medium', 'high', 'ultra'], default='medium', help="graphics setting (default medium; CI: low)")
    ap.add_argument('--size', default='1000x700', help='window size WxH (it does not change a software GPU\'s frame time)')
    ap.add_argument('--ci', action='store_true', help='a CI runner: safety timeouts doubled, no frame-time limits')
    ap.add_argument('--out', metavar='DIR', help='screenshot directory (implies --keep; per job DIR/<job> when several run)')
    ap.add_argument('--keep', action='store_true', help='keep the screenshots (always kept on failure)')
    ap.add_argument('--url', help='test an already running server instead of serving this checkout')
    ap.add_argument('--geo', choices=['fixtures', 'record', 'net'], default='fixtures', help="geodata tiles: from tools/test/fixtures/geo, 404 past them (default); record: fetch and save the missing ones; net: the real hosts")
    ap.add_argument('--cpu-throttle', type=float, default=1, metavar='X', help="slow the page's main thread X times (Chrome's CPU throttling): a slow runner on purpose")
    ap.add_argument('--port', type=int, default=0, help='static server port (default: a free one)')
    ap.add_argument('--cdp-port', type=int, default=0, help='Chrome debugging port (default: a free one)')
    a = ap.parse_args()
    sys.stdout.reconfigure(line_buffering=True)
    jobs = a.jobs or JOBS
    for j in jobs:
        if j not in JOBS and not os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'jobs', f'{j}.js')):
            ap.error(f'no job {j!r} (tools/test/jobs/{j}.js); jobs: {", ".join(JOBS)}')
    if len(jobs) > 1:
        if a.port or a.cdp_port:
            ap.error('--port / --cdp-port fix one job\'s ports: run one job with them')
        return run_many(a, jobs)
    return run_one(a, jobs[0])


if __name__ == '__main__':
    sys.exit(main())
