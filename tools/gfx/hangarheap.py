#!/usr/bin/env python3
"""What the hangar holds after a flight (#642 readiness 3): one renderer, Low, NYC then the islands (or --maps), back to
the hangar after each, then a forced GC in the page and every worker (CDP HeapProfiler.collectGarbage, as
heapsession.py) and:
  - the page's JS heap and ArrayBuffer bytes, the workers' (Runtime.getHeapUsage);
  - live instances of World, Aircraft, Traffic (Runtime.queryObjects: it collects garbage first, so a count is what is
    reachable, not a WeakRef that can still resolve for a few collections);
  - New: the core's stats (mesh and texture bytes, wasm heap, drawables);
  - with --analyse BIN: a heap snapshot streamed into that analyser (heapsession.py's, with --path World ...): the
    retaining path of every World still alive, never written to disk.

  python3 tools/gfx/hangarheap.py --out DIR --renderer classic|new [--maps nyc,islands] [--fly 45] [--analyse BIN] [--js 'await R.uncovered()']

Out: DIR/hangar.json (one row per hangar visit), DIR/snap_<n>.txt (the analyser's report), the rows printed.
"""
import argparse, asyncio, json, os, shutil, sys, tempfile, time, subprocess, urllib.request, functools, http.server, threading
import websockets
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'test'))
from smoke import free_port, find_chrome, QuietHandler  # noqa: E402
from readiness import HELPERS  # noqa: E402
from heapsession import CDP, sample, GO, PTS  # noqa: E402

LEGS = {'nyc': ['lga', 'mid', 'jc', 'mid'], 'islands': None, 'canyon': None, 'lauterbrunnen': None}
CORE = r"""(() => { const S = window.__sky, C = S.gfx.core, st = C?.stats; if (S.gfx.renderer !== 'new' || !st) return null;
  return { meshMB: +(st.meshBytes / 1e6).toFixed(1), texMB: +(st.textureBytes / 1e6).toFixed(1), wasmMB: +(st.heapBytes / 1e6).toFixed(1), drawables: st.drawables, errors: C.errors.length,
    layers: Object.keys(C.layers?.report?.() || {}).length }; })()"""


async def snapshot(cdp, path, analyse):
    """Streamed into the analyser's stdin (heapsession.py's way): its report in path."""
    await cdp.send('HeapProfiler.collectGarbage', _timeout=120)
    args = [analyse, '-', '--min', '5', '--depth', '10', '--top', '40']
    for k in ('World', 'Aircraft', 'RealData', 'Traffic', 'Vehicles', 'CityScenery'): args += ['--path', k]
    out = open(path, 'w'); proc = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=out, stderr=subprocess.DEVNULL, text=True)
    cdp.chunks = proc.stdin
    try: await cdp.send('HeapProfiler.takeHeapSnapshot', _timeout=900, reportProgress=False, captureNumericValue=False)
    finally: cdp.chunks = None; proc.stdin.close()
    await asyncio.get_event_loop().run_in_executor(None, proc.wait); out.close()


async def main(a):
    os.makedirs(a.out, exist_ok=True)
    root = os.path.abspath(a.root or os.path.join(HERE, '..', '..'))
    port = free_port(); http.server.ThreadingHTTPServer.allow_reuse_address = True
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(QuietHandler, directory=root)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{port}'
    prof = tempfile.mkdtemp(prefix='skyhh-'); cport = free_port()
    proc = subprocess.Popen([find_chrome(), '--headless=new', f'--remote-debugging-port={cport}', f'--user-data-dir={prof}', '--no-first-run', '--no-default-browser-check', '--mute-audio',
                             '--window-size=1280,720', '--hide-scrollbars', '--enable-precise-memory-info', '--js-flags=--expose-gc', 'about:blank'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    rows = []; out = os.path.join(a.out, 'hangar.json')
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
                Object.assign(s, {{ renderer: {json.dumps(a.renderer)}, quality: 'low', resolution: '1', smoothEdges: true, analytics: false }}); delete s.rendererFellBack;
                s.v = Math.max(3, s.v || 0); localStorage.setItem(k, JSON.stringify(s)); return 1; }})()""")
            await cdp.send('Page.navigate', url=origin + '/')
            await cdp.wait_for("window.__sky && window.__sky.hangar && window.__sky.presets.length", 120, 'boot')
            await cdp.wait_for("!document.getElementById('splash')", 60, 'splash')
            await cdp.js(HELPERS); await asyncio.sleep(3)

            async def visit(label, n):
                r = await sample(cdp, label); r['core'] = await cdp.js(CORE)
                r['weakRefResolves'] = await cdp.js("window.__hhWorld ? !!window.__hhWorld.deref() : null")  # (a WeakRef made in flight, read after the collections above)
                if a.hangar_js: r['hangarJs'] = await cdp.js(f"(async () => {{ const S = window.__sky, R = window.__rd; {a.hangar_js} }})()", timeout=60)
                if a.analyse:
                    t0 = time.time(); await snapshot(cdp, os.path.join(a.out, f'snap_{n}.txt'), a.analyse); r['snapS'] = round(time.time() - t0)
                rows.append(r); json.dump({'args': vars(a), 'rows': rows}, open(out, 'w'), indent=1)
                print(json.dumps({k: r.get(k) for k in ('event', 'jsMB', 'abMB', 'wJsMB', 'wAbMB', 'inst', 'core', 'weakRefResolves', 'hangarJs', 'snapS', 'err')}), flush=True)
            await visit('boot hangar', 0)
            for n, place in enumerate(a.maps.split(','), 1):
                await cdp.js(f"window.__rd.fly('Kestrel', {{ location: {json.dumps(place)}, start: 'air', time: 12, weather: 'clear' }})", timeout=300)
                legs = LEGS.get(place); t0 = time.time(); k = 0
                while time.time() - t0 < a.fly:
                    if legs:
                        p, q = PTS[legs[k % len(legs)]], PTS[legs[(k + 1) % len(legs)]]; k += 1
                        try: await cdp.js(f"{GO}({p[0]}, {p[1]}, {q[0]}, {q[1]})", timeout=30)
                        except Exception: pass
                    await asyncio.sleep(a.fly / 4)
                inflight = await sample(cdp, f'{place}: in flight'); inflight['core'] = await cdp.js(CORE); rows.append(inflight)
                print(json.dumps({k: inflight.get(k) for k in ('event', 'jsMB', 'abMB', 'wJsMB', 'wAbMB', 'inst', 'core')}), flush=True)
                await cdp.js("window.__hhWorld = new WeakRef(window.__sky.F.world), 1")
                if a.js: await cdp.js(f"(async () => {{ const S = window.__sky, R = window.__rd; {a.js} }})()", timeout=120)
                await cdp.js("(async () => { window.__sky.endFlight(); await window.__rd.sleep(3000); return 1; })()", timeout=60)
                await visit(f'hangar after {place}', n)
    finally:
        proc.kill(); srv.shutdown(); shutil.rmtree(prof, ignore_errors=True)


if __name__ == '__main__':
    import signal; signal.signal(signal.SIGTERM, lambda *_: sys.exit(1))
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', required=True); ap.add_argument('--renderer', default='classic'); ap.add_argument('--maps', default='nyc,islands')
    ap.add_argument('--fly', type=float, default=45, help='s flown at each place'); ap.add_argument('--root'); ap.add_argument('--analyse')
    ap.add_argument('--hangar-js', help='page JS run at each hangar visit, its value in the row (hangarJs)')
    ap.add_argument('--js', help='page JS run at the end of each flight, before the hangar (S, R in scope): e.g. what a tool keeps')
    asyncio.run(main(ap.parse_args()))
