#!/usr/bin/env python3
"""The renderer comparison (#642 G1, src/gfxCompare.js) run end to end in headless Chrome on this machine: what the
owner's one tap in Settings > Developer does on the tablet, started through window.__sky.compare instead.

  python3 tools/test/gfxcompare.py --out result.json [--kill] [--port 9120] [--profile DIR]

  1. tools/test/parity_specs.py writes tools/test/parity_layers/specs.json (the deploy makes it for the site);
  2. the game is served on 127.0.0.1:<port> (settings are per origin, port included) and started with a "player's"
     settings (Classic, Medium, Steady 30, so both of the run's pacing segments run), which are kept;
  3. the comparison runs: three passes (Classic, New, Classic), each after its own restart, until its results screen;
     the result is saved (--out; tools/analytics/gfx_compare.py --file prints it), and the player's settings, vehicle and
     flight set-up are checked to be back byte for byte, and the results screen to say DONE;
  4. --kill: a second run is started and Chrome is killed in the middle of its New pass; Chrome is started again on
     the same profile and the game must have put the player's settings back by itself (the watchdog) and say STOPPED.
  --tablet: the page as the tablet's (touch emulation, 1280x800 at dpr 1.5, mobile, CPU throttled --throttle x), the
     player's settings as the tablet's (Low, everything else Auto: Steady 30 pacing, touch controls, threads), a car as
     the saved vehicle, and the run started by touch taps through Settings > Developer as the owner does.
  --faults: then runs that go wrong on purpose (each from a fresh start): a pause mid-route (undone within 5 s, the run
     goes on) then the clock frozen (aborted with a diagnosis); the aircraft's step bypassed (aborted with a
     diagnosis); the Android back button mid-route (Stop); the Stop button tapped in the warm-up. After each the game
     must be back in the hangar, in Classic, with the player's settings restored byte for byte, the results STOPPED.
  --only-faults: the fault runs without the full run first.
  --diag: the renderer diagnostics instead (#642 G1, src/gfxDiag.js: two passes, New then Classic, each a list of short
     experiments; its own button, #gfxdiag): the checks of a finished run (each pass's experiments all measured, none
     failed, every experiment drawing frames; the settings restored, DONE), and --kill stops Chrome in its New pass.
Exits 1 if any check fails. A local or automated page sends no analytics (src/analytics.js sendable): nothing is sent.
Same requirements as smoke.py. Chrome's profile is a temporary directory (or --profile), deleted at the end.
"""
import argparse, asyncio, base64, json, os, shutil, subprocess, sys, tempfile, time
import websockets
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import ROOT, free_port, start_server, launch_chrome, CDP  # noqa: E402

KEYS = ['skywright.settings', 'skywright.current', 'skywright.flight']
PLAYER = {'renderer': 'classic', 'quality': 'medium', 'pacing': 'steady', 'resolution': '1', 'smoothEdges': True, 'analytics': True, 'v': 3}
TABLET = {'quality': 'low', 'analytics': True, 'v': 3}  # (the tablet's: Low, the rest Auto (pacing: Steady 30 on touch))
CAR = "(() => { const S = window.__sky, c = S.presets.find((d) => { try { return S.analyze(d).car; } catch { return false; } }); S.hangar.load(c); return c && c.name; })()"
PROBE = r"""(() => { const S = window.__sky, F = S && S.F, b = document.getElementById('gfxcmp-t'), m = b && /flying the route (\d+) of/.exec(b.textContent);
  return { route: m ? +m[1] : null, banner: b ? b.textContent : null, paused: F ? !!F.paused : null, t: F ? F.t : null, warm: F ? !!F.warm : null, hangar: !F && document.getElementById('hangar-ui').style.display !== 'none' }; })()"""


async def emulate(cdp, a):
    """--tablet: touch (pointer coarse, ontouchstart, maxTouchPoints), the tablet's viewport, CPU throttled."""
    if not a.tablet:
        return
    await cdp.send('Emulation.setTouchEmulationEnabled', enabled=True, maxTouchPoints=5)
    await cdp.send('Emulation.setDeviceMetricsOverride', width=1280, height=800, deviceScaleFactor=1.5, mobile=True)
    await cdp.send('Emulation.setEmitTouchEventsForMouse', enabled=True, configuration='mobile')
    if a.throttle > 1:
        await cdp.send('Emulation.setCPUThrottlingRate', rate=a.throttle)


async def tap(cdp, sel):
    """A finger's tap on an element (touch events, as on the tablet)."""
    r = await cdp.js(f"(() => {{ const e = document.querySelector({json.dumps(sel)}); if (!e) return null; e.scrollIntoView({{ block: 'center' }}); const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }})()")
    if not r:
        raise AssertionError('nothing to tap: ' + sel)
    await cdp.send('Input.dispatchTouchEvent', type='touchStart', touchPoints=[{'x': r[0], 'y': r[1]}])
    await asyncio.sleep(0.1)
    await cdp.send('Input.dispatchTouchEvent', type='touchEnd', touchPoints=[])


def begin_js(a):
    return "window.__sky.compare.begin({ yes: true" + (", kind: 'diag'" if a.diag else '') + " })"


async def start_by_touch(cdp, button='#gfxcmp'):
    """The owner's way in: the hangar's Settings, Developer, the comparison's button, Start."""
    await tap(cdp, '#btn-settings'); await cdp.wait_for("!!document.querySelector('details.dev > summary')", 20, 'Settings')
    await tap(cdp, 'details.dev > summary'); await cdp.wait_for("document.querySelector('details.dev').open", 10, 'Developer opened')
    await tap(cdp, button); await cdp.wait_for("!!document.getElementById('gfxcmp-go')", 60, 'the confirmation')
    await tap(cdp, '#gfxcmp-go')
    return 'started by touch'


async def page_js(cdp, expr, timeout=60):
    """Evaluate, or None while the page is reloading or busy."""
    try:
        return await cdp.js(expr, timeout=timeout)
    except Exception:
        return None


async def boot(cdp, origin):
    await cdp.send('Page.navigate', url=origin + '/')
    await cdp.wait_for("window.__sky && window.__sky.hangar && window.__sky.presets.length && !document.getElementById('splash')", 120, 'boot')


async def stored(cdp):
    return await cdp.js(f"JSON.stringify(Object.fromEntries({json.dumps(KEYS)}.map((k) => [k, localStorage.getItem(k)])))")


async def state(cdp):
    s = await page_js(cdp, "localStorage.getItem('skywright.gfxCompare')", 20)
    return json.loads(s) if s else None


async def shot(cdp, path):
    r = await cdp.send('Page.captureScreenshot', format='png')
    open(path, 'wb').write(base64.b64decode(r['data']))


async def run(a, ws_url, origin, out_dir, checks):
    async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
        cdp = CDP(ws); await cdp.send('Runtime.enable')
        logs = []
        cdp.handlers.append(lambda m, p: logs.append(' '.join(str(x.get('value', x.get('description', ''))) for x in p.get('args', []))[:300]) if m == 'Runtime.consoleAPICalled' and p.get('type') in ('error', 'warning') else None)
        # the "player's" settings
        await cdp.send('Page.navigate', url=origin + '/icon.svg'); await cdp.wait_for("document.readyState === 'complete'", 30, 'origin page')
        await cdp.js(f"localStorage.setItem('skywright.settings', {json.dumps(json.dumps(TABLET if a.tablet else PLAYER))}); localStorage.removeItem('skywright.gfxCompare'); 1")
        await emulate(cdp, a)
        await boot(cdp, origin)
        if a.tablet:
            print('touch:', await cdp.js("matchMedia('(pointer: coarse)').matches && 'ontouchstart' in window && navigator.maxTouchPoints"), ' saved vehicle:', await cdp.js(CAR), flush=True)
            await asyncio.sleep(2)  # (the hangar saves the vehicle)
        orig = await stored(cdp)
        print('player settings:', json.loads(orig)['skywright.settings'], flush=True)
        if not (a.only_faults or a.only_kill):
            await full_run(a, cdp, orig, out_dir, checks, logs)
        if a.faults or a.only_faults:
            await fault_runs(a, cdp, orig, out_dir, checks)
        # (Chrome writes localStorage to disk a while later, and a killed Chrome loses it: closed properly, so the kill
        # test's next start does not find the closed record still there)
        await asyncio.sleep(2)
        try:
            await cdp.send('Browser.close')
        except Exception:
            pass
        await asyncio.sleep(3)
        return orig


async def full_run(a, cdp, orig, out_dir, checks, logs):
        t0 = time.time()
        print('begin:', await (start_by_touch(cdp, '#gfxdiag' if a.diag else '#gfxcmp') if a.tablet else cdp.js(begin_js(a), timeout=60)), flush=True)
        last_beat = None
        seen = None
        while time.time() - t0 < a.timeout:
            await asyncio.sleep(2)
            st = await state(cdp)
            if not st:
                continue
            k = (st.get('i'), st.get('phase'), st.get('done'))
            if k != seen:
                seen = k; print(f"  {time.time() - t0:6.1f} s  pass {st.get('i')} {st.get('phase')}{' DONE' if st.get('done') else ''}{' aborted: ' + st['aborted'] if st.get('aborted') else ''}", flush=True)
            if st.get('beat') and st['beat'][-1] != last_beat:
                last_beat = st['beat'][-1]; print('          ', last_beat, flush=True)
            if st.get('done'):
                break
        await cdp.wait_for("!!document.getElementById('gfxcmp-panel')", 120, 'the results screen')
        await asyncio.sleep(1)
        res = await cdp.js('window.__sky.compare.result()', timeout=60)
        json.dump(res, open(a.out, 'w'), indent=1)
        print('saved', os.path.abspath(a.out), f'({time.time() - t0:.0f} s)', flush=True)
        await shot(cdp, os.path.join(out_dir, 'gfxcompare-results.png'))
        txt = await cdp.js("document.getElementById('gfxcmp-panel').innerText")
        now = await stored(cdp)
        checks.append(('run finished, not stopped', not res.get('aborted'), res.get('aborted') or 'done'))
        if a.diag:
            return await diag_checks(a, cdp, res, orig, now, txt, checks, logs)
        checks.append(('three passes', all(t in res['passes'] and 'seg' in res['passes'][t] for t in ('C1', 'N', 'C2')), ', '.join(res['passes'])))
        checks.append(('renderers C1/N/C2', [res['passes'][t].get('renderer') for t in ('C1', 'N', 'C2')] == ['classic', 'new', 'classic'], str([res['passes'].get(t, {}).get('renderer') for t in ('C1', 'N', 'C2')])))
        checks.append(('settings, vehicle and flight set-up restored byte for byte', now == orig, 'same' if now == orig else f'{orig} -> {now}'))
        for t in ('C1', 'N', 'C2'):
            p = res['passes'].get(t, {}); w = p.get('warm') or {}
            print(f"  {t}: start to flying {(p.get('start') or {}).get('start_to_flying_ms')} ms; preps (ms) {w.get('preps')}, over the limit {w.get('prep_long')}, skipped {w.get('prep_skipped')}; pauses undone {p.get('pauses')}, dialogs closed {p.get('dialogs')}", flush=True)
        for t in ('C1', 'N', 'C2'):  # (G1: each pass held at the start until the city is loaded, gfxDiag.js cityLoaded; the route's state per leg)
            p = res['passes'].get(t, {}); h = p.get('hold') or {}
            print(f"  {t} city hold: {h.get('state')} after {h.get('s')} s (loaded at {h.get('loaded_at_s')} s, timed out {h.get('timed_out')}), tall groups at its start {(h.get('at_start') or {}).get('tall_q')}; windows {h.get('windows')}", flush=True)
            checks.append((f'{t}: a city hold with a state', h.get('state') in ('loaded', 'loading') and h.get('s') is not None, json.dumps({k: h.get(k) for k in ('state', 's', 'loaded_at_s', 'timed_out')})))
            for k, sg in (p.get('seg') or {}).items():
                L = sg.get('legs') or {}
                print(f"  {t} {k} legs: " + '; '.join(f"{n} {l.get('ms_per_drawn')} ms/drawn, {l.get('state')} ({l.get('loaded_frac')}), tall q {l.get('tall_q_max')}, low q {l.get('low_q_max')}, sky pend {l.get('sky_pend_max')}" for n, l in L.items()), flush=True)
                checks.append((f'{t} {k}: every leg drawn and its city state sampled', len(L) == 3 and all(l.get('drawn', 0) > 0 and l.get('samples', 0) > 0 for l in L.values()), str({n: (l.get('drawn'), l.get('samples')) for n, l in L.items()})))
        checks.append(('no pause had to be undone, no dialog closed', all(not res['passes'].get(t, {}).get('pauses') and not res['passes'].get(t, {}).get('dialogs') for t in ('C1', 'N', 'C2')), str([(res['passes'].get(t, {}).get('pauses'), res['passes'].get(t, {}).get('dialogs')) for t in ('C1', 'N', 'C2')])))
        checks.append(('results screen says DONE', 'DONE' in txt, txt[:80].replace('\n', ' ')))
        checks.append(('route the same in every pass (marks within 0.05 m)', (res['summary'].get('path_dev_m') or 0) <= 0.05 and res['summary'].get('path_marks', 0) > 20, f"{res['summary'].get('path_dev_m')} m over {res['summary'].get('path_marks')} mark pairs"))
        if res.get('diag'):
            print('diagnosis:', json.dumps(res['diag']), *(res.get('beat') or [])[-8:], sep='\n  ', flush=True)
        for t in ('C1', 'N', 'C2'):
            for k, sg in (res['passes'].get(t, {}).get('seg') or {}).items():
                checks.append((f'{t} {k}: on the route (largest distance from it)', (sg.get('route_dev_m') or 0) <= 0.05, f"{sg.get('route_dev_m')} m, {sg.get('frames')} frames"))
        if logs:
            print('page errors/warnings (first 8):', *logs[:8], sep='\n  ', flush=True)
        # close the results (the record goes)
        await cdp.js("document.getElementById('gfxcmp-close').click(); 1")
        await cdp.wait_for("!localStorage.getItem('skywright.gfxCompare')", 10, 'the record to go')


async def diag_checks(a, cdp, res, orig, now, txt, checks, logs):
    P = res.get('passes') or {}
    checks.append(('diagnostics: two passes, New then Classic', [P.get(t, {}).get('renderer') for t in ('N', 'C')] == ['new', 'classic'], str({t: P[t].get('renderer') for t in P})))
    for t in ('N', 'C'):
        D = (P.get(t) or {}).get('diag') or {}
        runs = D.get('runs') or []
        checks.append((f'diagnostics {t}: every experiment measured', len(runs) == len(D.get('plan') or [None]) and not D.get('errors'), f"{len(runs)} of {len(D.get('plan') or [])}; errors {D.get('errors')}"))
        thin = [r['id'] for r in runs if (r.get('drawn') or 0) < 5]
        checks.append((f'diagnostics {t}: every experiment drew frames', not thin, f'under 5 drawn: {thin}' if thin else f"drawn {min((r.get('drawn') or 0) for r in runs) if runs else 0}+ each"))
        for r in runs:
            print(f"  {t} {r['id']:<28} drawn {r.get('drawn_fps')} fps ({r.get('ms_per_drawn')} ms), page {r.get('fps')}, JS {r.get('js_p50')}, skipped {r.get('skipped')}, declined {r.get('declined')}, up/fr {r.get('up_per_frame')}, canvas {r.get('canvas')}", flush=True)
    for t in ('N', 'C'):  # (G1: a warm-up till the city is loaded, baselines between the rows, every row read against them)
        D = (P.get(t) or {}).get('diag') or {}
        W, A = D.get('warm') or {}, D.get('analysis') or {}
        print(f"  {t} warm-up: {W.get('s')} s, {W.get('rows')} rows, {W.get('state')}, loaded at {W.get('loaded_at_s')} s, timed out {W.get('timed_out')}; baselines {W.get('baselines')}", flush=True)
        checks.append((f'diagnostics {t}: a warm-up with a state', W.get('state') in ('loading', 'loaded') and (W.get('rows') or 0) >= 1, json.dumps({k: W.get(k) for k in ('state', 's', 'rows', 'loaded_at_s', 'timed_out')})))
        rows = [o for o in A.get('rows') or [] if not o.get('base') and o.get('pose') != 'route']
        noref = [o['id'] for o in rows if o.get('ref') is None]
        checks.append((f'diagnostics {t}: every experiment read against a neighbouring baseline', bool(rows) and not noref, f'no baseline beside: {noref}' if noref else f"{len(rows)} rows, {sum(1 for o in rows if o.get('sides') == 2)} with both sides"))
        fam = {(r.get('pose'), (r.get('set') or {}).get('hide')) for r in D.get('runs') or [] if (r.get('set') or {}).get('hide')}
        checks.append((f'diagnostics {t}: the family rows at both poses', len(fam) == 6, str(sorted(fam))))  # (#642 vertex cost: ground, city, vehicle at A and B)
    N = {}
    for r in ((P.get('N') or {}).get('diag') or {}).get('runs') or []:
        N.setdefault(r['id'], r)
    for k, f in (('A 1/16 px', 1 / 16), ('B 1/16 px', 1 / 16)):  # (#642 vertex cost: a quarter of the width and height)
        if N.get(k) and N.get(k[0] + ' base'):
            c0, c1 = N[k[0] + ' base'].get('canvas') or [0, 0], N[k].get('canvas') or [0, 0]; q = (c1[0] * c1[1]) / max(1, c0[0] * c0[1])
            checks.append((f'diagnostics: the {k} canvas had about a sixteenth of the pixels', abs(q - f) < 0.01, f'{c0} -> {c1} ({q:.3f})'))
    if N.get('A base') and N.get('A 1/2 px'):
        c0, c1 = N['A base'].get('canvas') or [0, 0], N['A 1/2 px'].get('canvas') or [0, 0]
        q = (c1[0] * c1[1]) / max(1, c0[0] * c0[1])
        checks.append(('diagnostics: the half canvas had about half the pixels', 0.4 < q < 0.6, f'{c0} -> {c1} ({q:.2f})'))
    if N.get('A always'):
        checks.append(("diagnostics: 'always' drew every frame (skipped 0)", N['A always'].get('skipped') == 0, f"skipped {N['A always'].get('skipped')}, declined {N['A always'].get('declined')}"))
    checks.append(('settings, vehicle and flight set-up restored byte for byte', now == orig, 'same' if now == orig else f'{orig} -> {now}'))
    checks.append(('results screen says DONE', 'DONE' in txt, txt[:80].replace('\n', ' ')))
    back = 'new' if a.tablet else 'classic'  # (the player's settings back as they were: the tablet's, Low with nothing saved for the renderer, is New by default (#642); the player's saved Classic stays Classic)
    checks.append((f'game back in {back.title()} after the run (the player\'s own renderer setting restored, unset as unset)', await cdp.js('window.__sky.gfx.renderer') == back, ''))
    if logs:
        print('page errors/warnings (first 8):', *logs[:8], sep='\n  ', flush=True)
    await cdp.js("document.getElementById('gfxcmp-close').click(); 1")
    await cdp.wait_for("!localStorage.getItem('skywright.gfxCompare')", 10, 'the record to go')


async def wait_route(cdp, at, what, timeout=600):
    """Until the banner says the route is at `at` s or more (pass C1's first segment)."""
    t0 = time.time()
    while time.time() - t0 < timeout:
        p = await page_js(cdp, PROBE, 10)
        if p and p.get('route') is not None and p['route'] >= at:
            return p
        await asyncio.sleep(0.5)
    raise AssertionError(f'timed out waiting for {what}')


async def after_stop(cdp, orig, name, checks, want_aborted, want_why=None):
    """A run that was stopped or aborted: back in the hangar, Classic, the settings restored, STOPPED (and why)."""
    t0 = time.time()
    while time.time() - t0 < 60:
        st = await state(cdp)
        if st and st.get('done'):
            break
        await asyncio.sleep(0.25)
    took = time.time() - t0
    await cdp.wait_for("!!document.getElementById('gfxcmp-panel') && window.__sky && !window.__sky.F", 120, f'{name}: the results in the hangar')
    await asyncio.sleep(1)
    st = await state(cdp) or {}; now = await stored(cdp)
    txt = await cdp.js("document.getElementById('gfxcmp-panel').innerText")
    g = await cdp.js("({ r: window.__sky.gfx.renderer, hangar: document.getElementById('hangar-ui').style.display !== 'none', flight: !!window.__sky.F, paused: null })")
    d = st.get('diag') or {}
    checks.append((f'{name}: aborted as expected', want_aborted in (st.get('aborted') or ''), f"{st.get('aborted')} ({took:.1f} s after the fault)"))
    if want_why:
        checks.append((f'{name}: diagnosis', d.get('why') == want_why, json.dumps(d)[:700]))
        checks.append((f'{name}: heartbeat kept', len(st.get('beat') or []) > 0, (st.get('beat') or ['none'])[-1]))
        checks.append((f'{name}: the results show the diagnosis', 'What the flight was doing' in txt, txt[:60].replace('\n', ' ')))
    checks.append((f'{name}: back in the hangar, no flight, Classic', g['hangar'] and not g['flight'] and g['r'] == 'classic', str(g)))
    checks.append((f'{name}: settings restored byte for byte', now == orig, 'same' if now == orig else f'{orig} -> {now}'))
    checks.append((f'{name}: results say STOPPED', 'STOPPED' in txt, txt[:100].replace('\n', ' ')))
    print(f'  {name}: {st.get("aborted")}; diag {json.dumps(d)[:400]}', flush=True)
    await cdp.js("document.getElementById('gfxcmp-close').click(); 1")
    await cdp.wait_for("!localStorage.getItem('skywright.gfxCompare')", 10, 'the record to go')


async def fault_runs(a, cdp, orig, out_dir, checks):
    """--faults: each run started through the hook (the touch start is the full run's), then made to go wrong."""
    begin = "window.__sky.compare.begin({ yes: true })"
    # 1. a pause mid-route (the game's pause menu, as the Escape key or the pause button opens it): undone within
    #    5 s and the route goes on; then the game's clock frozen: aborted with the diagnosis 'stall'
    print('fault 1: pause mid-route, then the clock frozen', flush=True)
    await cdp.js(begin, timeout=60)
    await wait_route(cdp, 6, 'the route (fault 1)')
    await cdp.js("window.__sky.onAction('pause'); 1"); t0 = time.time()
    ok = False
    while time.time() - t0 < 8:
        p = await page_js(cdp, PROBE, 10)
        if p and p['paused'] is False:
            ok = True; break
        await asyncio.sleep(0.1)
    took = time.time() - t0
    t1 = (await page_js(cdp, PROBE, 10) or {}).get('route'); await asyncio.sleep(3); t2 = (await page_js(cdp, PROBE, 10) or {}).get('route')
    st = await state(cdp) or {}
    checks.append(('fault 1: the pause undone within 5 s', ok and took <= 5, f'{took:.2f} s'))
    checks.append(('fault 1: the route goes on after it', t1 is not None and t2 is not None and t2 > t1, f'route {t1} s -> {t2} s'))
    checks.append(('fault 1: the pause in the log', any('was paused' in l for l in st.get('log') or []), [l for l in st.get('log') or [] if 'paused' in l][:2]))
    await cdp.js("(() => { const F = window.__sky.F, t = F.t; Object.defineProperty(F, 't', { get: () => t, set() {}, configurable: true }); return t; })()")
    await after_stop(cdp, orig, 'fault 1 (clock frozen)', checks, 'stood still', 'stall')
    # 2. the aircraft's step bypassed (the route's pose no longer applied): the diagnosis 'step'
    print("fault 2: the aircraft's step bypassed", flush=True)
    await cdp.js(begin, timeout=60)
    await wait_route(cdp, 4, 'the route (fault 2)')
    await cdp.js("(() => { const ac = window.__sky.F.ac, s = ac.step; ac.step = function () {}; return 1; })()")
    await after_stop(cdp, orig, 'fault 2 (step bypassed)', checks, 'step', 'step')
    # 3. the Android back button mid-route: Stop
    print('fault 3: the back button mid-route', flush=True)
    await cdp.js(begin, timeout=60)
    await wait_route(cdp, 4, 'the route (fault 3)')
    await cdp.js("window.skywrightBack(); 1")
    await after_stop(cdp, orig, 'fault 3 (back button)', checks, 'stopped from the back button', 'stopped from the back button')
    # 4. the Stop button tapped in the warm-up
    print('fault 4: Stop tapped in the warm-up', flush=True)
    await cdp.js(begin, timeout=60)
    await cdp.wait_for("/warming up/.test(document.getElementById('gfxcmp-t')?.textContent || '')", 600, 'the warm-up (fault 4)')
    await tap(cdp, '#gfxcmp-stop') if a.tablet else await cdp.js("document.getElementById('gfxcmp-stop').click(); 1")
    await after_stop(cdp, orig, 'fault 4 (Stop button)', checks, 'stopped from the Stop button', 'stopped from the Stop button')


async def kill_test(a, chrome_port, profile, origin, out_dir, checks, size):
    proc, ws_url = launch_chrome(chrome_port, profile, size)
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); await cdp.send('Runtime.enable'); await emulate(cdp, a)
            await boot(cdp, origin)
            if await state(cdp):
                checks.append(('kill test: no record left from the first run', False, f"a record was still there: {json.dumps({k: v for k, v in (await state(cdp) or {}).items() if k in ('id', 'i', 'phase', 'done', 'aborted')})}")); return
            orig = await stored(cdp)
            print('kill test: begin:', await cdp.js(begin_js(a), timeout=60), flush=True)
            t0 = time.time()
            while time.time() - t0 < 600:
                await asyncio.sleep(1)
                st = await state(cdp)
                fl = await page_js(cdp, "!!(window.__sky?.F && !window.__sky.F.warm && window.__sky.F.t > 12)", 10)
                if st and st.get('i') == (0 if a.diag else 1) and st.get('phase') == 'fly' and fl:
                    mid = await stored(cdp)
                    print('  in pass N, flying; settings now:', json.loads(mid)['skywright.settings'], flush=True)
                    break
            else:
                checks.append(('kill test reached the New pass', False, 'timeout')); return
    finally:
        proc.kill(); proc.wait()  # (the Chrome this script started: the page dies mid-pass)
    print('  Chrome killed mid-pass', flush=True)
    await asyncio.sleep(2)
    proc, ws_url = launch_chrome(free_port(), profile, size)
    try:
        async with websockets.connect(ws_url, max_size=None, ping_interval=None) as ws:
            cdp = CDP(ws); await cdp.send('Runtime.enable'); await emulate(cdp, a)
            await boot(cdp, origin)
            try:
                # (Chrome keeps localStorage writes in memory a while: a killed Chrome can lose the record's last ones, the
                # pass's start included. Then the next start finds the pass still loading and runs it again, to the end:
                # also right (the banner and Stop are up, the settings go back at the end). Time for that)
                await cdp.wait_for("!!document.getElementById('gfxcmp-panel') && window.__sky && !window.__sky.F", 900, 'the results screen (in the hangar) after the restart')
            except AssertionError:  # (what the page was doing instead)
                print('  after the restart:', await page_js(cdp, "JSON.stringify({ rec: (() => { const s = JSON.parse(localStorage.getItem('skywright.gfxCompare') || 'null'); return s && { i: s.i, phase: s.phase, done: s.done, aborted: s.aborted, updated: s.updated, now: Date.now(), log: s.log } })(), banner: document.getElementById('gfxcmp-t')?.textContent, F: !!window.__sky?.F, r: window.__sky?.gfx?.renderer, splash: !!document.getElementById('splash') })", 20), flush=True)
                raise
            await asyncio.sleep(1)
            st = await state(cdp); now = await stored(cdp); txt = await cdp.js("document.getElementById('gfxcmp-panel').innerText")
            r = await cdp.js('window.__sky.gfx.renderer')
            await shot(cdp, os.path.join(out_dir, 'gfxcompare-watchdog.png'))
            checks.append(('watchdog: settings restored on the next start', now == orig, 'same' if now == orig else f'{orig} -> {now}'))
            checks.append(('watchdog: the game runs Classic', r == 'classic', r))
            again = bool(st and st.get('done') and not st.get('aborted') and sum('start' in l for l in st.get('log') or []) >= 1)
            print('  after the restart:', 'the run went on (the killed Chrome lost the record\'s last writes) and finished' if again else 'the watchdog stopped the run', flush=True)
            checks.append(('watchdog: record says stopped (or the pass ran again and finished)', bool(st and st.get('done') and (st.get('aborted') or again)), (st or {}).get('aborted') or ('finished, log: ' + ' / '.join((st or {}).get('log') or []))[:300]))
            checks.append(('watchdog: results screen says STOPPED (or DONE)', 'STOPPED' in txt or (again and 'DONE' in txt), txt[:120].replace('\n', ' ')))
            await cdp.js("document.getElementById('gfxcmp-close').click(); 1")
    finally:
        proc.kill(); proc.wait()


async def main(a):
    subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'test', 'parity_specs.py')], check=True)
    out_dir = os.path.dirname(os.path.abspath(a.out)) or '.'
    srv = start_server(a.port); origin = f'http://127.0.0.1:{a.port}'
    profile = a.profile or tempfile.mkdtemp(prefix='skygfxcmp-'); os.makedirs(profile, exist_ok=True)
    checks = []
    try:
        proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
        try:
            await run(a, ws_url, origin, out_dir, checks)
        finally:
            proc.kill(); proc.wait()
        if a.kill:
            await kill_test(a, free_port(), profile, origin, out_dir, checks, a.size.replace('x', ','))
    finally:
        srv.shutdown()
        shutil.rmtree(profile, ignore_errors=True)
    bad = 0
    for name, ok, why in checks:
        print(f"{'PASS' if ok else 'FAIL'}  {name}: {why}"); bad += not ok
    return 1 if bad else 0


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', default='gfx_compare.json', help='the result JSON (and the screenshots beside it)')
    ap.add_argument('--port', type=int, default=9120)
    ap.add_argument('--profile', default='', help="Chrome's profile directory (made, and deleted at the end)")
    ap.add_argument('--size', default='1280x800')
    ap.add_argument('--kill', action='store_true', help='then the watchdog test: Chrome killed mid-pass, restarted')
    ap.add_argument('--timeout', type=float, default=1500, help='seconds the run may take')
    ap.add_argument('--tablet', action='store_true', help="the tablet's page, settings and saved vehicle; the run started by touch taps")
    ap.add_argument('--throttle', type=float, default=4, help='--tablet: CPU throttling (x slower)')
    ap.add_argument('--faults', action='store_true', help='then the fault runs (a pause, a frozen clock, a bypassed step, back, Stop)')
    ap.add_argument('--only-faults', action='store_true', help='the fault runs only')
    ap.add_argument('--only-kill', action='store_true', help='with --kill: the kill test only')
    ap.add_argument('--diag', action='store_true', help='the renderer diagnostics (src/gfxDiag.js) instead of the comparison')
    sys.exit(asyncio.run(main(ap.parse_args())))
