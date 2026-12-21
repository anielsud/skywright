#!/usr/bin/env python3
"""A long scripted NYC session for the JS heap's curve (heap growth: longsession.py's route and events, made for
retained memory): every sample after a forced garbage collection in the page AND in every worker (CDP
HeapProfiler.collectGarbage), so the curve is what stays alive, not garbage waiting.

Route: out and back across the city (LaGuardia, Manhattan, Jersey City, Secaucus, Fort Lee, Great Neck, Brooklyn, and
back the same way), the vehicle put at the next point every LEG s heading for the one after, so what is bounded by
distance is left behind and met again. Events (minutes): crashes and Fly again, vehicle switches, back to the hangar
and a new flight.

Each sample: the page's JS heap (used, total) and ArrayBuffer backing stores (Runtime.getHeapUsage backingStorageSize),
every worker's heap and backing stores, live instances of a few classes (Runtime.queryObjects: World, Aircraft,
Traffic, Scene, BufferGeometry with the bytes of their arrays, Texture, Worker), renderer.info, the tier the flight
runs at, and every Map / Set / Array of the World (three levels deep) with 200 entries or more (what grows).

  python3 tools/gfx/heapsession.py --out DIR [--minutes 20] [--renderer classic] [--tier low|auto] [--snap 2,10,20]
                                   [--root DIR (another copy of the game, for befores)]

Out: DIR/heap.json (every sample), DIR/snap_<min>.heapsnapshot (with --snap), the table printed.
"""
import argparse, asyncio, json, os, shutil, sys, tempfile, time, subprocess, urllib.request, functools, http.server, threading
import websockets
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'test'))
from smoke import free_port, find_chrome, QuietHandler  # noqa: E402
from readiness import HELPERS  # noqa: E402

PTS = {'lga': (0, -1500), 'mid': (-5400, 11800), 'jc': (-9000, 12800), 'sec': (-13500, 6800), 'ftl': (-11000, -2800), 'gn': (9500, -7200), 'bk': (2000, 15000)}
ROUTE = ['lga', 'mid', 'jc', 'sec', 'ftl', 'sec', 'jc', 'mid', 'lga', 'gn', 'bk', 'mid', 'bk', 'gn']
LEG = 40
EVENTS = {1.5: 'crash', 2.2: 'again', 4: 'switch:Viper', 6: 'crash', 6.5: 'again', 8: 'hangar', 8.5: 'fly:Kestrel', 11: 'switch:Dune Buggy',
          13: 'crash', 13.5: 'again', 15: 'hangar', 15.5: 'fly:Kestrel', 18: 'switch:Speedboat', 21: 'switch:Kestrel', 24: 'crash', 24.5: 'again'}
FLY = "{ location: 'nyc', start: 'air', time: 12, weather: 'clear', landStart: 'road', boatStart: 'water' }"

PROBE = r"""(() => { const S = window.__sky, F = S.F; window.__hp ||= {}; const P = window.__hp;
  if (F) { P.World ||= F.world.constructor; P.Aircraft ||= F.ac.constructor; P.Traffic ||= F.traffic.constructor; }
  P.Scene ||= S.THREE.Scene; P.BufferGeometry ||= S.THREE.BufferGeometry; P.Texture ||= S.THREE.Texture; P.Worker ||= Worker; P.Object3D ||= S.THREE.Object3D; return Object.keys(P); })()"""
COUNTS = r"""(() => { const S = window.__sky, F = S.F, W = F?.world, out = {};
  out.tier = W?.qName ?? null; out.kind = F?.kind ?? null; out.t = F?.t ?? null; out.state = F ? 'flight' : 'hangar';
  const m = S.renderer?.info?.memory; if (m) { out.rGeo = m.geometries; out.rTex = m.textures; out.programs = (S.renderer.info.programs || []).length; }
  if (F) { let n = 0, mesh = 0; F.scene.traverse((o) => { n++; if (o.isMesh) mesh++; }); out.sceneObjs = n; out.sceneMeshes = mesh; }
  const coll = {}; if (W) { const seen = new Set(); const walk = (o, path, d) => { if (!o || typeof o !== 'object' || seen.has(o) || d > 3) return; seen.add(o);
      if (o.isObject3D || o.isBufferGeometry || o.isMaterial || o.isTexture || ArrayBuffer.isView(o)) return;
      let n = null; if (o instanceof Map || o instanceof Set) n = o.size; else if (Array.isArray(o)) n = o.length; if (n != null && n >= 200) coll[path] = n;
      if (o instanceof Map) { let k = 0; for (const v of o.values()) { if (k++ > 3) break; walk(v, path + '[v]', d + 1); } return; }
      if (Array.isArray(o) || o instanceof Set) return;
      for (const k of Object.keys(o)) { let v; try { v = o[k]; } catch { continue; } walk(v, path + '.' + k, d + 1); } };
    walk(W, 'W', 0); walk(F.traffic, 'traffic', 1); }
  out.coll = coll; return out; })()"""
GEO_BYTES = r"""function () { const seen = new Set(); let b = 0, idx = 0; for (const g of this) { for (const a of Object.values(g.attributes || {})) { const arr = a.array || a.data?.array; if (arr && !seen.has(arr.buffer)) { seen.add(arr.buffer); b += arr.buffer.byteLength; } }
  const ia = g.index?.array; if (ia && !seen.has(ia.buffer)) { seen.add(ia.buffer); b += ia.buffer.byteLength; idx++; } } return { n: this.length, MB: +(b / 1e6).toFixed(1) }; }"""
GO = r"""((x, z, nx, nz) => { const S = window.__sky, F = S.F; if (!F || F.warm) return 'none'; const ac = F.ac, T = S.THREE; const d = new T.Vector3(nx - x, 0, nz - z).normalize(), y = Math.max(F.world.heightAt(x, z), 0) + (F.kind === 'plane' || F.kind === 'heli' ? 320 : 2);
  ac.x.set(x, y, z); ac.q.setFromAxisAngle(new T.Vector3(0, 1, 0), Math.atan2(-d.x, -d.z)); if (F.kind === 'plane') { ac.v.copy(d).multiplyScalar(65); S.controls.setThrottle(0.8); } else { ac.v.set(0, 0, 0); S.controls.pedal.gas = 1; S.controls.setThrottle(0.6); } ac.syncVisual?.(); S.rig.init = false; return F.kind; })"""
CRASH = r"""(() => { const ac = window.__sky.F.ac; ac.parts.forEach((p, k) => { if (k && p.alive) ac.breakPart(p.i, 'impact'); }); return ac.parts.filter((p) => p.alive).length; })()"""
AGAIN = "(async () => { const S = window.__sky, o = S.F; S.restartFlight(); await window.__rd.until(() => S.F && S.F !== o && S.F.t > 0.3 && !S.F.warm, 240000); return 1; })()"
FRAMES = r"""(() => { const P = window.__hp; if (!P.fl) { P.fl = { worst: 0, n: 0, over50: 0, over100: 0, last: performance.now() }; const f = () => { const t = performance.now(), d = t - P.fl.last; P.fl.last = t;
  if (window.__sky.F && !window.__sky.F.warm && document.getElementById('loading')?.classList.contains('show') !== true) { P.fl.n++; if (d > P.fl.worst) P.fl.worst = d; if (d > 50) P.fl.over50++; if (d > 100) P.fl.over100++; } requestAnimationFrame(f); }; requestAnimationFrame(f); }
  const r = { ...P.fl }; P.fl.worst = 0; P.fl.n = 0; P.fl.over50 = 0; P.fl.over100 = 0; delete r.last; return r; })()"""

# New mode: the core's own memory (readiness 3): GPU mesh and texture bytes, the wasm heap (it never shrinks: its high-water
# mark), drawables, the layers' resources, and the packet's largest size and its buffer now (gfx.js Packet peak / limit)
CORE = r"""(() => { const S = window.__sky, C = S.gfx?.core, st = C?.stats; if (S.gfx?.renderer !== 'new' || !st) return null; const L = C.layers, P = C.loop?.gfx?.packet;
  const own = { drawable: 0, mesh: 0, mi: 0, texture: 0, instances: 0 }; if (L) for (const x of L.live.values()) for (const k of Object.keys(own)) own[k] += x.ctx?.own?.[k]?.length || 0;
  return { meshMB: +(st.meshBytes / 1e6).toFixed(1), texMB: +(st.textureBytes / 1e6).toFixed(1), wasmMB: +(st.heapBytes / 1e6).toFixed(1), drawables: st.drawables, fil: st.filament, own, layers: L ? L.live.size : 0, errors: C.errors.length,
    packetPeakMB: P ? +((P.peak || 0) / 1e6).toFixed(1) : null, packetBufMB: P ? +(P.buf.byteLength / 1e6).toFixed(1) : null }; })()"""


class CDP:
    def __init__(self, ws):
        self.ws, self.n, self.pending, self.handlers = ws, 0, {}, []
        self.sessions = {}  # sessionId -> url (workers)
        self.chunks = None
        self.reader = asyncio.ensure_future(self._read())

    async def _read(self):
        async for raw in self.ws:
            m = json.loads(raw)
            if 'id' in m:
                fut = self.pending.pop(m['id'], None)
                if fut and not fut.done(): fut.set_result(m)
                continue
            meth, p = m.get('method'), m.get('params', {})
            if meth == 'Target.attachedToTarget':
                ti = p['targetInfo']
                if ti['type'] in ('worker', 'shared_worker', 'dedicated_worker'):
                    self.sessions[p['sessionId']] = ti['url']
                    asyncio.ensure_future(self.send('Runtime.runIfWaitingForDebugger', session=p['sessionId'], _timeout=10))
            elif meth == 'Target.detachedFromTarget':
                self.sessions.pop(p.get('sessionId'), None)
            elif meth == 'HeapProfiler.addHeapSnapshotChunk' and self.chunks is not None:
                self.chunks.write(p['chunk'])

    async def send(self, method, _timeout=60, session=None, **params):
        self.n += 1; fut = asyncio.get_event_loop().create_future(); self.pending[self.n] = fut
        msg = {'id': self.n, 'method': method, 'params': params}
        if session: msg['sessionId'] = session
        await self.ws.send(json.dumps(msg))
        try: m = await asyncio.wait_for(fut, _timeout)
        except asyncio.TimeoutError: raise RuntimeError(f'{method}: no reply in {_timeout} s') from None
        if 'error' in m: raise RuntimeError(f"{method}: {m['error'].get('message')}")
        return m.get('result', {})

    async def js(self, expr, timeout=60):
        r = await self.send('Runtime.evaluate', _timeout=timeout + 5, expression=expr, awaitPromise=True, returnByValue=True, timeout=int(timeout * 1000))
        if 'exceptionDetails' in r:
            d = r['exceptionDetails']; raise RuntimeError((d.get('exception') or {}).get('description') or d.get('text'))
        return r['result'].get('value')

    async def wait_for(self, expr, t, what):
        t0 = time.time()
        while time.time() - t0 < t:
            try:
                if await self.js(expr, 10): return
            except Exception: pass
            await asyncio.sleep(0.5)
        raise RuntimeError('timed out: ' + what)


async def instances(cdp, name, fn=None):
    proto = (await cdp.send('Runtime.evaluate', expression=f"window.__hp.{name}.prototype"))['result']['objectId']
    arr = (await cdp.send('Runtime.queryObjects', prototypeObjectId=proto, objectGroup='hp'))['objects']['objectId']
    r = await cdp.send('Runtime.callFunctionOn', objectId=arr, functionDeclaration=fn or 'function () { return this.length; }', returnByValue=True)
    return r['result'].get('value')


async def sample(cdp, label, census=True):
    t0 = time.time(); row = {'event': label}
    await cdp.send('HeapProfiler.collectGarbage', _timeout=120)
    ws = {}
    for sid, url in list(cdp.sessions.items()):
        try:
            await cdp.send('HeapProfiler.collectGarbage', session=sid, _timeout=60); u = await cdp.send('Runtime.getHeapUsage', session=sid, _timeout=30)
            name = url.split('/')[-1].split('?')[0] or url[:40]
            w = ws.setdefault(name, {'n': 0, 'usedMB': 0, 'abMB': 0}); w['n'] += 1; w['usedMB'] += u['usedSize'] / 1e6; w['abMB'] += u.get('backingStorageSize', 0) / 1e6
        except Exception as e: ws.setdefault('err', str(e)[:60])
    for w in ws.values():
        if isinstance(w, dict): w['usedMB'] = round(w['usedMB'], 1); w['abMB'] = round(w['abMB'], 1)
    await cdp.send('HeapProfiler.collectGarbage', _timeout=120)
    u = await cdp.send('Runtime.getHeapUsage', _timeout=60)
    row.update(jsMB=round(u['usedSize'] / 1e6, 1), jsTotalMB=round(u['totalSize'] / 1e6, 1), abMB=round(u.get('backingStorageSize', 0) / 1e6, 1), embMB=round(u.get('embedderHeapUsedSize', 0) / 1e6, 1))
    row['workers'] = ws; row['wJsMB'] = round(sum(w['usedMB'] for w in ws.values() if isinstance(w, dict)), 1); row['wAbMB'] = round(sum(w['abMB'] for w in ws.values() if isinstance(w, dict)), 1)
    if not census:
        row['sampleS'] = round(time.time() - t0, 1); return row
    try:
        await cdp.js(PROBE)
        inst = {}
        for k in ('World', 'Aircraft', 'Traffic', 'Scene', 'Texture', 'Worker'):
            try: inst[k] = await instances(cdp, k)
            except Exception as e: inst[k] = None
        try: inst['geo'] = await instances(cdp, 'BufferGeometry', GEO_BYTES)
        except Exception as e: inst['geo'] = str(e)[:60]
        await cdp.send('Runtime.releaseObjectGroup', objectGroup='hp')
        row['inst'] = inst
        row.update(await cdp.js(COUNTS, 60))
        row['frames'] = await cdp.js(FRAMES)
    except Exception as e: row['err'] = str(e)[:200]
    try: row['core'] = await cdp.js(CORE)
    except Exception as e: row['core'] = str(e)[:80]
    row['sampleS'] = round(time.time() - t0, 1)
    return row


ANALYSE = []


async def snapshot(cdp, path, a=None):
    """A heap snapshot after a forced GC. With --analyse it is streamed into that analyser's stdin and never written
    (they are 1-4 GB each); the first one's object ids are kept for the later ones' diffs."""
    t0 = time.time()
    await cdp.send('HeapProfiler.collectGarbage', _timeout=120)
    if a and a.analyse:
        base = path[:-len('.heapsnapshot')]; first = os.path.join(os.path.dirname(path), 'ids_first.bin')
        args = [a.analyse, '-', '--min', '5', '--depth', '16', '--top', '60'] + (['--old-ids', first] if os.path.exists(first) else ['--ids-out', first])
        out = open(base + '.txt', 'w'); proc = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=out, stderr=subprocess.DEVNULL, text=True)
        cdp.chunks = proc.stdin
        try: await cdp.send('HeapProfiler.takeHeapSnapshot', _timeout=900, reportProgress=False, captureNumericValue=False)
        finally: cdp.chunks = None; proc.stdin.close()
        th = threading.Thread(target=proc.wait); th.start(); ANALYSE.append(th)
        return round(time.time() - t0, 1)
    with open(path, 'w') as f:
        cdp.chunks = f
        try: await cdp.send('HeapProfiler.takeHeapSnapshot', _timeout=900, reportProgress=False, captureNumericValue=False)
        finally: cdp.chunks = None
    return round(time.time() - t0, 1)


async def main(a):
    os.makedirs(a.out, exist_ok=True)
    root = os.path.abspath(a.root or os.path.join(HERE, '..', '..'))
    port = free_port(); http.server.ThreadingHTTPServer.allow_reuse_address = True
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(QuietHandler, directory=root)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{port}'
    prof = tempfile.mkdtemp(prefix='skyheap-'); cport = free_port()
    flags = [find_chrome(), '--headless=new', f'--remote-debugging-port={cport}', f'--user-data-dir={prof}', '--no-first-run', '--no-default-browser-check', '--mute-audio',
             '--window-size=1280,720', '--hide-scrollbars', '--enable-precise-memory-info', '--js-flags=--expose-gc', 'about:blank']
    if a.throttle_gpu: flags.insert(1, '--disable-gpu-vsync')
    proc = subprocess.Popen(flags, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    rows = []; snaps = sorted(float(x) for x in a.snap.split(',')) if a.snap else []
    out = os.path.join(a.out, 'heap.json')
    def save(): json.dump({'args': vars(a), 'rows': rows}, open(out, 'w'), indent=1)
    def show(r):
        print(json.dumps({k: r.get(k) for k in ('s', 'event', 'tier', 'kind', 'jsMB', 'abMB', 'wJsMB', 'wAbMB', 'inst', 'core', 'rGeo', 'rTex', 'sceneMeshes', 'frames', 'sampleS', 'err')}), flush=True)
    try:
        for _ in range(100):
            try: ws_url = [t for t in json.load(urllib.request.urlopen(f'http://127.0.0.1:{cport}/json', timeout=1)) if t.get('type') == 'page'][0]['webSocketDebuggerUrl']; break
            except Exception: time.sleep(0.2)
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws)
            for m in ('Runtime.enable', 'Page.enable', 'HeapProfiler.enable'): await cdp.send(m)
            await cdp.send('Target.setAutoAttach', autoAttach=True, waitForDebuggerOnStart=False, flatten=True)
            await cdp.send('Page.navigate', url=origin + '/icon.svg'); await asyncio.sleep(1)
            await cdp.js(f"""(() => {{ const k = 'skywright.settings', s = JSON.parse(localStorage.getItem(k) || '{{}}');
                Object.assign(s, {{ renderer: {json.dumps(a.renderer)}, quality: {json.dumps(a.tier)}, resolution: '1', smoothEdges: true, analytics: false }}); delete s.rendererFellBack;
                s.v = Math.max(3, s.v || 0); localStorage.setItem(k, JSON.stringify(s)); return 1; }})()""")
            await cdp.send('Page.navigate', url=origin + '/')
            await cdp.wait_for("window.__sky && window.__sky.hangar && window.__sky.presets.length", 120, 'boot')
            await cdp.wait_for("!document.getElementById('splash')", 60, 'splash')
            await cdp.js(HELPERS); await asyncio.sleep(3)
            r = await sample(cdp, 'boot hangar'); r['s'] = 0; rows.append(r); show(r); save()
            await cdp.js(f"window.__rd.fly('Kestrel', {FLY})", timeout=300)
            t0 = time.time(); leg = 0; nxt_leg = 0; ev_list = sorted(EVENTS.items()); nxt_sample = 20; nxt_census = 0
            while time.time() - t0 < a.minutes * 60:
                s = time.time() - t0; ev = []
                if s >= nxt_leg:
                    p = PTS[ROUTE[leg % len(ROUTE)]]; q = PTS[ROUTE[(leg + 1) % len(ROUTE)]]; leg += 1; nxt_leg += LEG
                    try: await cdp.js(f"{GO}({p[0]}, {p[1]}, {q[0]}, {q[1]})", timeout=30)
                    except Exception as e: ev.append('go failed: ' + str(e)[:80])
                while ev_list and s >= ev_list[0][0] * 60:
                    _, kind = ev_list.pop(0)
                    try:
                        if kind == 'crash': ev.append(f'crash ({await cdp.js(CRASH, timeout=30)} left)')
                        elif kind == 'again': await cdp.js(AGAIN, timeout=300); ev.append('fly again')
                        elif kind == 'hangar': await cdp.js("(async () => { window.__sky.endFlight(); await window.__rd.sleep(3000); return 1; })()", timeout=60); ev.append('hangar')
                        elif kind.startswith('switch:'):
                            name = kind.split(':')[1]; await cdp.js(f"window.__rd.fly({json.dumps(name)}, {FLY})", timeout=300); ev.append('switch ' + name)
                        elif kind.startswith('fly:'):
                            name = kind.split(':')[1]; await cdp.js(f"window.__rd.fly({json.dumps(name)}, {FLY})", timeout=300); ev.append('new flight ' + name)
                        if kind not in ('crash', 'hangar'):
                            p = PTS[ROUTE[leg % len(ROUTE)]]; q = PTS[ROUTE[(leg + 1) % len(ROUTE)]]
                            await cdp.js(f"{GO}({p[0]}, {p[1]}, {q[0]}, {q[1]})", timeout=30)
                    except Exception as e: ev.append(f'{kind} failed: {str(e)[:100]}')
                if snaps and s >= snaps[0] * 60:
                    mn = snaps.pop(0); path = os.path.join(a.out, f'snap_{mn:g}.heapsnapshot')
                    try: ev.append(f'snapshot {mn:g} ({await snapshot(cdp, path, a)} s)')
                    except Exception as e: ev.append('snapshot failed: ' + str(e)[:80])
                if s >= nxt_sample or ev:
                    if s >= nxt_sample: nxt_sample = max(nxt_sample + a.every, s + a.every / 2)
                    full = bool(ev) or s >= nxt_census
                    if full: nxt_census = s + a.census
                    try: r = await sample(cdp, '; '.join(ev) or None, full)
                    except Exception as e: r = {'event': '; '.join(ev), 'err': str(e)[:200]}
                    r['s'] = round(s); rows.append(r); show(r); save()
                await asyncio.sleep(1)
            await cdp.js("(async () => { window.__sky.endFlight(); await window.__rd.sleep(3000); return 1; })()", timeout=60)
            r = await sample(cdp, 'hangar at end'); r['s'] = round(time.time() - t0); rows.append(r); show(r); save()
            if a.end_snap:
                await snapshot(cdp, os.path.join(a.out, 'snap_end.heapsnapshot'), a)
            for th in ANALYSE: th.join()
    finally:
        proc.kill(); srv.shutdown(); shutil.rmtree(prof, ignore_errors=True)


if __name__ == '__main__':
    import signal; signal.signal(signal.SIGTERM, lambda *_: sys.exit(1))  # (so the finally below closes Chrome)
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', required=True); ap.add_argument('--minutes', type=float, default=20); ap.add_argument('--renderer', default='classic'); ap.add_argument('--tier', default='low')
    ap.add_argument('--snap', default=''); ap.add_argument('--every', type=float, default=30); ap.add_argument('--root'); ap.add_argument('--end-snap', action='store_true'); ap.add_argument('--throttle-gpu', action='store_true')
    ap.add_argument('--census', type=float, default=120, help='s between full samples (live instances, collections)'); ap.add_argument('--analyse', help='a snapshot analyser binary: each snapshot read by it and deleted')
    asyncio.run(main(ap.parse_args()))
