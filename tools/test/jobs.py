#!/usr/bin/env python3
"""Skywright browser jobs (#278): one headless Chrome per job, booted once, running tools/test/jobs/<job>.js in the
page against flights in a shared World (each map built once per job, each vehicle swapped in once).

  python3 tools/test/jobs.py                         # every job, in parallel (one Chrome each)
  python3 tools/test/jobs.py nyc                     # one job
  python3 tools/test/jobs.py hangar islands --quality low --keep
  python3 tools/test/jobs.py nyc --quality low --ci  # as CI runs it (one matrix entry per job)

Jobs: hangar (boot, audio, modals, hangar shot, wind tunnel), flight (a start that fails, the builder, a flight with its
effects, Fly again, back in the hangar) and high (a High flight, then a Medium one), both run from this side (render_core),
nyc, islands, canyon-lauterbrunnen, ultra. The in-page side,
and the API a job uses (T.step, T.check, T.start, T.advance, T.frames, ...), is tools/test/jobs/harness.js.

Each step prints PASS/FAIL with its wall time, the frames drawn and the game seconds stepped in it. A step fails if
its code throws or a check in it fails, if it compiles a shader mid-flight (a stall), or if the page logs a console
error, throws, or a request for a file of ours fails while it runs. No step waits for wall-clock time: waits are on
game states or frame counts, with safety timeouts that fail loudly (the page-side one names what it waited for; if the
page stops answering altogether this side gives up on it too). Exits non-zero on any failure.
Geodata tiles come from tools/test/fixtures/geo, never the outside network (--geo; see GeoTiles).
Needs Python 3.9+, the `websockets` package (pip install websockets) and Chrome/Chromium. See tools/test/README.md.
"""
import argparse, asyncio, base64, functools, http.server, json, os, re, shutil, subprocess, sys, tempfile, threading, time, urllib.request

import websockets

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import CDP, Problems, QuietHandler, ROOT, free_port, start_server, launch_chrome  # noqa: E402

JOBS = ['hangar', 'flight', 'high', 'nyc', 'islands', 'canyon-lauterbrunnen', 'ultra']
# these run with every JavaScript view of the core's memory dropped after every call into it, as happens in a player's game whenever that
# memory grows (the game's compiled module lives in it: src/lentK.js). Code that keeps a view past a call fails here each time, not once in a while
STALE = {'nyc', 'islands', 'ultra'}
TAG = '\u0001T'
S = 'window.__sky'
# every WebGL context the page makes, from its start: { c: the canvas, t: the kind, stack } (hangar_new.js checks there is only the game's)
GL_MADE = r"""(() => { const seen = (window.__glMade = []); for (const C of [self.HTMLCanvasElement, self.OffscreenCanvas]) { if (!C) continue; const g = C.prototype.getContext;
  C.prototype.getContext = function (t, o) { const r = g.call(this, t, o); if (r && /webgl/.test(t) && !seen.some((s) => s.c === this)) seen.push({ c: this, t, stack: (new Error().stack || '').split('\n').slice(2, 5).join(' | ') }); return r; }; } })();"""
# the drawing calls left out while a job only waits (harness.js undrawn): everything else a frame does is done, in the game, the core and WebGL. On CI's software
# GPU those calls are nearly all a frame costs (2 to 3 s at High). on: how many waits are under way; left, drawn: calls left out, and made (harness.js checks there were both)
GL_WAITS = r"""(() => { const M = (window.__undrawn = { on: 0, left: 0, drawn: 0 }), wrap = (o) => { for (const k of Object.getOwnPropertyNames(o)) if (/^(multiDraw|draw)(Arrays|Elements|RangeElements)/.test(k)) { const f = o[k];
    o[k] = function (...a) { if (M.on) { M.left++; return undefined; } M.drawn++; return f.apply(this, a); }; } };
  const P = self.WebGL2RenderingContext?.prototype; if (!P) return; wrap(P); const get = P.getExtension, had = new Set();
  P.getExtension = function (n) { const e = get.call(this, n); if (e && /draw/.test(n) && !/buffers/.test(n)) { const p = Object.getPrototypeOf(e); if (!had.has(p)) { had.add(p); wrap(p); } } return e; }; })();"""
SAVE_LOW = "(() => { const k = 'skywright.settings', s = JSON.parse(localStorage.getItem(k) || '{}'); delete s.renderer; s.quality = 'low'; s.v = Math.max(3, s.v || 0); localStorage.setItem(k, JSON.stringify(s)); return 1; })()"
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
        print(f'{"PASS" if ok else "FAIL"}  {name:<46} {secs:6.1f} s{extra}  {detail}'.rstrip(), flush=True)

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
        if os.environ.get('SKY_CORES'):  # (as on a machine with so many: CI's have 4, which is two stream workers)
            await cdp.send('Emulation.setHardwareConcurrencyOverride', hardwareConcurrency=int(os.environ['SKY_CORES']))
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=GL_WAITS)
        await cdp.send('Page.navigate', url=self.url)
        t = 240 if self.a.ci else 90
        await cdp.wait_for(f"{S} && {S}.hangar && {S}.presets.length && !document.getElementById('splash')", t, 'the game to boot (window.__sky, splash gone)')
        info = await cdp.js(f'({{ presets: {S}.presets.length, gl: !!{S}.gfx.core.gl }})')
        if not info['gl']:
            raise AssertionError('no WebGL 2 context')
        await cdp.wait_for(f'{S}.gfx.core.loop || {S}.gfx.core.failed', t, 'the render core to start')
        failed = await cdp.js(f'{S}.gfx.core.failed')
        if failed:
            raise AssertionError('the render core failed: ' + failed)
        if self.a.quality:
            await cdp.js(f'{S}.settings.quality = {json.dumps(self.a.quality)}; {S}.applyQuality(); 1')
        # (the harness sets the tier in memory after the boot, never saved)
        return f"{info['presets']} presets, quality {self.a.quality or 'as saved'}"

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
            if self.job in ('flight', 'high'):  # (no module of its own: each starts the game itself)
                await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=GL_WAITS)
                return await self.render_core()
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

    def on_request(self, method, p):
        if method == 'Network.requestWillBeSent':
            self.requested.append(p.get('request', {}).get('url', ''))

    async def render_core(self):
        """The render core in the game (#642), in two jobs that need nothing of each other. flight: what a player sees when it
        cannot start (graphics_stopped), then a fresh boot, the hangar, a flight of a few seconds with no uncaught error,
        console error or core error event, its effects (an explosion, a splash, a sonic boom, a crash into the ground: their
        layers drew them, #642 P9), restarts, back in the hangar, the wind tunnel. high: a boot, a High flight, then a Medium
        one. Each ends with the warm-up's ledger over all it did."""
        flight = self.job == 'flight'
        cdp, probs, name, t0 = self.cdp, self.probs, 'core: boots and flies' if flight else 'core: boots, and flies at High and Medium', time.time()
        t = 240 if self.a.ci else 90
        err, detail = None, ''
        try:
            if flight:
                await self.graphics_stopped()
                await cdp.js(SAVE_LOW)
            else:
                await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=SAVE_LOW)  # (its page starts once)
            await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=GL_MADE)  # (every WebGL context the page makes: one, the game's)
            await cdp.send('Page.navigate', url=self.url)
            await cdp.wait_for(f"{S} && {S}.hangar && {S}.presets.length && !document.getElementById('splash')", t, 'the game to boot')
            await cdp.js('localStorage.setItem("skywright.gfxFails", JSON.stringify({ n: 1, ver: ' + json.dumps(await cdp.js("import('/src/version.js').then((m) => m.VERSION)")) + ' })); 1')  # (one failed launch on record: the core coming up and living ends it, checked below)
            await cdp.wait_for(f'{S}.gfx.core.loop || {S}.gfx.core.failed', t, 'the render core to start')
            failed = await cdp.js(f'{S}.gfx.core.failed')
            if failed:
                raise AssertionError('the render core failed: ' + failed)
            await cdp.js(f'{S}.gfx.core.alive(); 1')
            rec = await cdp.js('JSON.parse(localStorage.getItem("skywright.gfxFails") || "{}").n')
            self.results.append(('core: one that lived ends the failures in a row', rec == 0, 0))
            self.line(rec == 0, 'core: one that lived ends the failures in a row', 0, detail=f'failed launches on record: {rec}')
            if self.a.quality:
                await cdp.js(f'{S}.settings.quality = {json.dumps(self.a.quality)}; {S}.applyQuality(); 1')
            if flight:
                detail = await self.fly(t)
            else:
                # (#642: a flight at High: shadows and post-processing on, their switches off and on; and one at Medium, made for the
                # tablet: neither there. The ledger below covers both)
                for fn, what in (('high', "core: a High flight with the sun's shadows"), ('medium', 'core: a Medium flight, no shadow map, no post-processing')):
                    # (on CI's software GPU a High frame takes seconds, over a hundred of them near the step's limit: a quarter of the pixels, nothing here is about the picture)
                    if self.a.ci: await cdp.send('Emulation.setDeviceMetricsOverride', width=640, height=360, deviceScaleFactor=1, mobile=False)
                    md = await cdp.js(f"import('/tools/test/jobs/hangar_new.js').then((m) => m.{fn}())", timeout=t * 3)
                    if self.a.ci: await cdp.send('Emulation.clearDeviceMetricsOverride')
                    self.results.append((what, md['ok'], 0))
                    self.line(md['ok'], what, 0, detail=md['detail'] if md['ok'] else '; '.join(md['fails'])[:400])
            # (#642 D1, the warm-up: the core's first-draw ledger over the hangar, the flight, its effects, the hangar again and the tunnel:
            # no (material, variant) first drawn after a loading phase without a warm draw, and no layer asked for an output
            # it did not declare (OUTPUTS). Exact counts, no timing: gfx/core/warm.inl)
            wr = await cdp.js(f"(() => {{ const r = {S}.gfx.core.layers.warmReport(); return {{ unwarmed: r.unwarmed, pairs: r.pairs, drawn: r.drawn, outputs: r.outputs, list: r.list.slice(0, 12).map((e) => e.output + ':' + e.variant), refused: r.refused.slice(0, 12).map((e) => e.id + ' ' + e.name), compat: r.compat }}; }})()")
            wok = wr['unwarmed'] == 0 and not wr['refused'] and not wr['compat'] and wr['drawn'] > 0
            self.results.append(('core: nothing first drawn after loading (warm-up)', wok, 0))
            self.line(wok, 'core: nothing first drawn after loading (warm-up)', 0, detail=f"{wr['outputs']} outputs, {wr['drawn']} warm draws, {wr['pairs']} programs drawn")
            if not wok:
                print(f"      un-warmed first draws {wr['unwarmed']}: {', '.join(wr['list'])}; undeclared: {', '.join(wr['refused']) or 'none'}; layers with no OUTPUTS: {', '.join(wr['compat']) or 'none'}", flush=True)
        except Exception as e:  # noqa: BLE001
            err = str(e) or type(e).__name__
            try:
                err += '; [stage, frames, s] ' + str(await cdp.js('JSON.stringify([...(window.__stages || []), ["in all", ' + S + '.gfx.core.loop.frames, 0]])', timeout=60))
            except Exception:  # noqa: BLE001 (the page itself is stuck)
                err += '; the page answers nothing'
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

    async def fly(self, t):
        """The flight job between its boot and the ledger (render_core)."""
        cdp = self.cdp
        hn = await cdp.js("import('/tools/test/jobs/hangar_new.js').then((m) => m.inHangar())", timeout=t * 2)  # (#642 H1: the builder's loop on the core)
        self.results.append(('core: the hangar builds and draws', hn['ok'], 0))
        self.line(hn['ok'], 'core: the hangar builds and draws', 0, detail=hn['detail'] if hn['ok'] else '; '.join(hn['fails'])[:400])
        if not hn['ok']: print('      ' + '; '.join(hn['fails'])[:600], flush=True)
        await cdp.js(f"(() => {{ Object.assign({S}.flightCfg, {{ location: 'islands', online: false, mode: 'free', start: 'runway' }}); {S}.hangar.load({S}.presets[0]); {S}.startFlight(); return 1; }})()")
        await cdp.wait_for(f'{S}.F && {S}.F.t > 3 && !{S}.F.warm', t * 2, 'the flight to fly 3 s')
        r = await cdp.js(f"(() => {{ const c = {S}.gfx.core; return {{ errors: c.errors.map((e) => `${{e.code}} op ${{e.op}}: ${{e.message}}`), frames: c.loop.frames, draws: c.stats?.draws, layers: c.layers.report(), misses: [...{S}.gfx.misses.keys()] }}; }})()")
        bad = [f'{k}: {v["failed"]}' for k, v in r['layers'].items() if v['failed']]
        if r['errors'] or bad:
            raise AssertionError('core errors: ' + '; '.join(r['errors'][:5] + bad))
        detail = f"{r['frames']} core frames, {r['draws']} draws, layers {', '.join(r['layers']) or 'none'}"
        # (#642 P9: the effects: an explosion, a splash, a sonic boom, then the vehicle flown into the ground
        # (a break-up); about 2 s of frames, then no core error, every effect layer made and drawing)
        fx = await cdp.js(f"""(async () => {{ const S = {S}, F = S.F, ac = F.ac, raf = () => new Promise((r) => requestAnimationFrame(r));
            const p = ac.x.clone(); p.z -= 60; F.effects.explosion(p, 1); F.effects.splash(p, 20); F.sonic.boom();
            /* (#642 looks rest: a building's debris in New mode, the destruct layer's records (a typed-array fault there once
               killed the renderer unnoticed): wall chunks of a windowed cell and a plain one, glass shards, round p) */
            const X = F.world.destruct, Cm = await import('/src/facades.js');
            X.fx = F.effects; for (let i = 0; i < 24; i++) X.bit(false, p.x + (i % 5) * 2, p.y + 4, p.z + (i % 3) * 2, 1.2, i % 2 ? Cm.C.GLASS : Cm.C.PLAIN, 0.4, 0.5, 0.6);
            for (let i = 0; i < 12; i++) X.bit(true, p.x + i, p.y + 3, p.z, 0.4, 0, 0.6, 0.7, 0.8);
            const g = F.world.heightAt(ac.x.x, ac.x.z); ac.x.y = g + 12; ac.v.set(0, -45, -30); ac.syncVisual?.();
            const t0 = F.t; while (F.t - t0 < 1.5) await raf();
            const veh = () => S.gfx.core.loop.layers.live.get('F.ac.root')?.ctx.veh?.now; /* (a loaded machine draws few frames in 1.5 s) */
            const lying = () => [F.ac.vessel].reduce((n, S) => {{ const B = S?.built, T = B && S.nOff && veh()?.built === B && veh().counts.uploads ? new Float32Array(S.E.memory.buffer, S.E.vsAt(S.p, 5) >>> 0, S.floats) : null; return n + (T ? B.rows.filter((k, r) => S.off(k) && (T[r * 16 + 15] || T[(r + B.rows.length) * 16 + 15])).length : 0); }}, 0); /* (their pieces with a place in the table the layer sent) */
            for (let i = 0; i < 300 && F.debris?.length && !lying(); i++) await raf();
            const c = S.gfx.core, L = c.loop.layers, rep = L.report(), sm = F.effects.smoke.look(), fi = F.effects.fire.look();
            const dm = await import('/src/gfx/layers/destruct.js'), ds = dm.destructStats(L);
            return {{ chunks: (ds?.chunks || []).reduce((n, q) => n + q.n, 0), shards: ds?.pools?.[1]?.n ?? 0, errors: c.errors.map((e) => `${{e.code}} op ${{e.op}}: ${{e.message}}`), rep: Object.fromEntries(['fx', 'world.destruct.group', 'F.nav'].map((k) => [k, rep[k] || null])),
              smoke: sm.spawns, fire: fi.spawns, alive: sm.t < sm.end, rings: F.sonic.look().rings, debris: F.debris?.length ?? 0, pieces: lying(), dead: !!ac.dead }}; }})()""", timeout=60)
        missing = [k for k, v in fx['rep'].items() if not v or v['failed'] or not v['ready']]
        if fx['errors'] or missing or not fx['smoke'] or not fx['fire'] or not fx['alive']:
            raise AssertionError(f"effects: core errors {fx['errors'][:5]}, layers missing or failed {missing}, records smoke {fx['smoke']} fire {fx['fire']} alive {fx['alive']}")
        if fx['chunks'] < 2 or fx['shards'] < 2:
            raise AssertionError(f"effects: a building's debris not drawn (chunk records {fx['chunks']}, shard records {fx['shards']})")
        if fx['debris'] and not fx['pieces']:
            raise AssertionError(f"effects: {fx['debris']} break-up pieces in the flight, none drawn")
        detail += f"; effects: {fx['smoke']} smoke and {fx['fire']} fire records, {fx['rings']} boom rings, {fx['debris']} break-up pieces ({fx['pieces']} meshes drawn), building debris {fx['chunks']} chunk and {fx['shards']} shard records"
        # (readiness 3: the restart test, restart.js's counts)
        rs = await cdp.js("import('/tools/test/jobs/hangar_new.js').then((m) => m.restarts(2))", timeout=t * 3)
        self.results.append(('core: Fly again keeps one World, its listeners and layers flat', rs['ok'], 0))
        self.line(rs['ok'], 'core: Fly again keeps one World, its listeners and layers flat', 0, detail=rs['detail'] if rs['ok'] else '; '.join(rs['fails'])[:400])
        if not rs['ok']: print('      ' + '; '.join(rs['fails'])[:600] + ' (' + rs['detail'] + ')', flush=True)
        hb = await cdp.js("import('/tools/test/jobs/hangar_new.js').then((m) => m.back())", timeout=t * 2)  # (back from the flight: the hangar's layers again)
        self.results.append(('core: back in the hangar', hb['ok'], 0))
        self.line(hb['ok'], 'core: back in the hangar', 0, detail=hb['detail'] if hb['ok'] else '; '.join(hb['fails'])[:400])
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
        self.results.append(('core: the hangar holds no World', hok, 0))
        hd = f"{alive} World(s) alive after a forced collection" + (', kept' if hw['kept'] else '') + (', held by ' + ', '.join(hw['holds']) if hw['holds'] else '')
        self.line(hok, 'core: the hangar holds no World', 0, detail=hd)
        if not hok: print('      ' + hd, flush=True)
        if not hok and os.environ.get('SKY_HEAP'):  # (what holds it: tools/test/whoholds.mjs SKY_HEAP's file World)
            with open(os.environ['SKY_HEAP'], 'w') as f:
                take = lambda m, p: f.write(p['chunk']) if m == 'HeapProfiler.addHeapSnapshotChunk' else None
                cdp.handlers.append(take); await cdp.send('HeapProfiler.takeHeapSnapshot', _timeout=900, reportProgress=False); cdp.handlers.remove(take)
        # (#642 D1: the wind tunnel warms its own outputs behind its opening screen: open it, wind past Mach 1 (the cone),
        # back to the hangar; its first draws go in the ledger below. Its opening waited on with this step's safety net, t: the
        # fixed 60 s it had was 2x what a CI runner takes, a flake on a slow one, #717)
        tn = await cdp.js(f"""(async () => {{ const S = {S}, raf = () => new Promise((r) => requestAnimationFrame(r)), {{ undrawn }} = await import('/tools/test/jobs/harness.js'); S.openTunnel(); const t0 = performance.now();
            while (performance.now() - t0 < {t * 1000} && (!S.tunnel?.ready || document.querySelector('#tunnel-ui .wt-load'))) await raf();
            const ok = !!S.tunnel?.ready && !document.querySelector('#tunnel-ui .wt-load'), inp = document.querySelector('#tunnel-ui input[data-k=V]');
            if (inp) {{ inp.value = 1000; inp.dispatchEvent(new Event('input')); }} await undrawn(async () => {{ for (let i = 0; i < 60; i++) await raf(); }});
            const fail = Object.entries(S.gfx.core.layers.report()).filter(([k, v]) => v.failed).map(([k, v]) => k + ': ' + v.failed); S.closeTunnel(); await undrawn(async () => {{ for (let i = 0; i < 20; i++) await raf(); }});
            return {{ ok: ok && !fail.length, ms: Math.round(performance.now() - t0), fail }}; }})()""", timeout=t * 2)
        self.results.append(('core: the wind tunnel opens', tn['ok'], 0))
        self.line(tn['ok'], 'core: the wind tunnel opens', 0, detail=f"{tn['ms']} ms to its first frame" if tn['ok'] else '; '.join(tn['fail'])[:400] or 'still opening')
        # (#642 Medium 3: every tier's lean facade codes against Classic's cells at that tier: kind, window share, wall colour)
        at = await cdp.js("import('/tools/test/jobs/hangar_new.js').then((m) => m.atlasTiers())", timeout=t * 2)
        self.results.append(('core: the lean facade codes are the atlas\'s cells at every tier', at['ok'], 0))
        self.line(at['ok'], 'core: the lean facade codes are the atlas\'s cells at every tier', 0, detail=at['detail'] if at['ok'] else '; '.join(at['fails'])[:400])
        return detail

    async def graphics_stopped(self):
        """A core that cannot start (its wasm blocked): the page starts again by itself once, then stops and says so (main.js
        onDead, graphicsStopped) instead of going round for ever; with the wasm back, Try again brings the game up."""
        cdp, probs, t = self.cdp, self.probs, 240 if self.a.ci else 90
        probs.take()  # (a fresh browser: no failed starts on record)
        await cdp.send('Network.setBlockedURLs', urls=['*skygfx.wasm*'])
        try:
            await cdp.send('Page.navigate', url=self.url)
            await cdp.wait_for("document.querySelector('#gfx-stopped button')", t, 'the page to say the graphics cannot start')
            r = await cdp.js('({ n: JSON.parse(localStorage.getItem("skywright.gfxFails") || "{}").n, text: document.querySelector("#gfx-stopped h2").textContent, top: document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest("#gfx-stopped") != null })')
        finally:
            await cdp.send('Network.setBlockedURLs', urls=[])
        ok = r['n'] == 2 and r['top']
        self.results.append(('core: cannot start, one restart, then a page that says so', ok, 0))
        self.line(ok, 'core: cannot start, one restart, then a page that says so', 0, detail=f"{r['n']} failed starts, \"{r['text']}\", over everything {r['top']}")
        if not ok: print('      ' + json.dumps(r), flush=True)
        await cdp.js("document.querySelector('#gfx-stopped button').click(); 1")
        await asyncio.sleep(0.5)
        await cdp.wait_for(f"{S} && {S}.gfx.core.loop && !document.getElementById('splash') && !document.getElementById('gfx-stopped')", t, 'Try again to bring the game up')
        self.results.append(('core: Try again brings the game up', True, 0)); self.line(True, 'core: Try again brings the game up', 0)
        await asyncio.sleep(0.2); probs.take()  # (the failed starts log their errors and a failed request, on purpose)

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


def stale_views(port):
    """start_server, with the render core's two scripts changed so that its memory 'grows' (by nothing, which drops every view all the same)
    after each call into it"""
    def patched(path, old, new):
        with open(os.path.join(ROOT, path), encoding='utf-8') as f:
            s = f.read()
        if s.count(old) != 1:
            raise SystemExit(f'jobs.py stale_views: {path} no longer has "{old.strip()}" once')
        return s.replace(old, new).encode()
    made, view = '  const M = await coreModule(factory, opts);\n', 'function updateMemoryViews'
    files = {'/vendor/gfx/skygfx.js': patched('vendor/gfx/skygfx.js', view, 'Module["bump"]=()=>{wasmMemory.grow(0);updateMemoryViews()};' + view),
             '/src/gfx/gfx.js': patched('src/gfx/gfx.js', made, made + "  for (const k of ['_sg_submit', '_sg_tape', '_malloc', '_sg_frame']) { const f = M[k]; M[k] = (...a) => { const r = f(...a); M.bump(); return r; }; }\n")}

    class Handler(QuietHandler):
        def do_GET(self):
            body = files.get(self.path.split('?')[0])
            if body is None:
                return super().do_GET()
            self.send_response(200)
            self.send_header('Content-Type', 'text/javascript')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Handler, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def run_one(a, job):
    port = a.port or free_port()
    srv = None if a.url else stale_views(port) if job in STALE else start_server(port)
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
