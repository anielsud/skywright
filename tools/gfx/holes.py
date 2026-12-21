#!/usr/bin/env python3
"""The city's ground holes, Classic against New (#642 readiness 2: distant ground patches gone for seconds in New York,
the water showing through).

  python3 tools/gfx/holes.py --out DIR [--hold on|off] [--secs 25] [--runs 2] [--throttle 4] [--root <a copy of the game>]

Both pages (one warm game each) fly the same scripted path over New York, its time the only input: from (-2500, 450,
11000) north at 120 m/s, a quarter turn to the west from 8 s to 13 s, on (the vehicle put on the path every animation
frame). The sky and the water are not drawn and the clear colour is pure magenta, so a magenta pixel below the horizon
is ground absent: nothing drawn there. About every 0.25 s both pictures (a quarter size) are counted: the share of the
picture below the horizon that is a hole in each, and New's minus Classic's. In New, every animation frame, the chunks
whose today's ground is cut away (layout/runtime.js drawn: mask, cover, trim) while nothing the core can draw stands
there (layers/layout.js Sink.ready, or a leaving fine drawing; readiness 3: a chunk the block's earlier merge still
draws while its new merge is made, Sink.retired, is counted apart, as no hole) are counted: the hold rule's invariant ('cut').
--hold off: the hold switched off (layers/layout.js HOLD), the before. Holes in the first seconds after the jump to the
path are both renderers' streaming of a place 10 km away (New's terrain uploads there later than Classic's), not this.
Out: DIR/holes.json, the pictures of samples with a hole, the table printed."""
import argparse, asyncio, base64, io, json, os, shutil, sys, tempfile, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(HERE, '..', 'test'))
import readiness as RD  # noqa
import smoke  # noqa
import websockets
import numpy as np
from PIL import Image

START = r"""(async () => { const S = window.__sky, R = window.__rd;
  if (S.gfx.renderer === 'new') (await import(new URL('src/gfx/layers/layout.js', location.href).href)).HOLD.on = HOLDON;
  await R.fly('Kestrel', { location: 'nyc', time: 12, weather: 'clear', start: 'air', seed: 1 }); R.cam('chase');
  const F = S.F, T = S.THREE, L = S.gfx.core.layers, key = new T.Color(1, 0, 1);
  if (L) { L.show('world.water', false); L.show('world.sky', false); } else { for (const o of [F.world.water, F.world.sky]) if (o) Object.defineProperty(o, 'visible', { configurable: true, get: () => !window.__hk?.on, set: () => {} }); }
  Object.defineProperty(F.scene, 'background', { configurable: true, get: () => key, set: () => {} });
  window.__FB = (await import(new URL('src/frameBudget.js', location.href).href)).FB; window.__hk = { t0: performance.now(), on: true, sub: {}, cut: 0, cutMax: 0, cutFrames: 0, frames: 0 }; const acc = () => { if (!window.__hk.on) return; const fr = window.__FB.frame, H = window.__hk, Sk = L?.live?.get('world.layout.group')?.ctx?.S, LY = F.world.layout; if (Sk && LY) { let n = 0; for (const k of LY.drawn) { const c = LY.chunks.get(k), Rf = c && Sk.fine.get(c); if (c && c.shown && !Sk.ready(c) && !(Rf?.ready && Rf.draws.every((d) => d.sent))) { if (Sk.retired.some((Rr) => Rr.ready && Rr.cs.has(c))) H.retiredCover = (H.retiredCover || 0) + 1; else { n++; let bR = null; for (const Rb of Sk.blocks.values()) if (Rb.cs.has(c)) bR = Rb; const why = `${c.shown} fine ${Rf ? (Rf.ready ? 'ready' : 'not ready') : 'none'} block ${bR ? (bR.ready ? 'ready' : 'not ready') : 'none'}${Sk.held.has(c) ? ' held' : ''}`; H.why = H.why || {}; H.why[why] = (H.why[why] || 0) + 1; } } } H.frames++; H.cut += n; H.cutMax = Math.max(H.cutMax, n); if (n) H.cutFrames++; } for (const k of ['lay.show', 'lay.arrive', 'lay.merge']) window.__hk.sub[k] = (window.__hk.sub[k] || 0) + (fr.sub?.[k] || 0); window.__hk.share = (window.__hk.share || 0) + (fr.share || 0); window.__hk.n = (window.__hk.n || 0) + 1; requestAnimationFrame(acc); }; acc(); S.controls.setThrottle(1);
  if (!L && !S.renderer.__hk) { const r0 = S.renderer.render.bind(S.renderer); S.renderer.render = (sc, cam) => { if (window.__hk?.on && sc === S.F?.scene) sc.background = key; return r0(sc, cam); }; S.renderer.__hk = 1; }
  const P = { x: -2500, z: 11000, h: 0, t: 0 }; F.ac.x.set(-2500, 450, 11000);
  const tick = () => { if (!window.__hk.on || S.F !== F) return; F.scene.background = key; const t = (performance.now() - window.__hk.t0) / 1000, dt = Math.min(0.1, t - P.t); P.t = t;
    P.h = t < 8 ? 0 : t < 13 ? (t - 8) / 5 * Math.PI / 2 : Math.PI / 2; P.x += -Math.sin(P.h) * 120 * dt; P.z += -Math.cos(P.h) * 120 * dt;
    const ac = F.ac; ac.x.set(P.x, 450, P.z); ac.v.set(-Math.sin(P.h) * 120, 0, -Math.cos(P.h) * 120); ac.q.setFromAxisAngle(new T.Vector3(0, 1, 0), P.h); ac.w?.set?.(0, 0, 0);
    requestAnimationFrame(tick); };
  tick(); return 1; })()"""
PROBE = r"""(() => { const S = window.__sky, F = S.F, c = S.rig.cam, T = S.THREE; if (!F) return null; const f = new T.Vector3(0, 0, -1).applyQuaternion(c.quaternion); f.y = 0; f.normalize();
  const p = c.position.clone().addScaledVector(f, 30000); p.y = 0; p.project(c); const LY = F.world.layout;
  return { t: +((performance.now() - window.__hk.t0) / 1000).toFixed(2), hy: (1 - p.y) / 2, x: Math.round(F.ac.x.x), y: Math.round(F.ac.x.y), z: Math.round(F.ac.x.z), dirty: LY?.blocksDirty?.size ?? null, sub: Object.fromEntries(Object.entries(window.__hk.sub).map(([k, v]) => [k, +v.toFixed(1)])), frames: window.__hk.n, cut: window.__hk.cut, cutMax: window.__hk.cutMax, cutFrames: window.__hk.cutFrames, cutOf: window.__hk.frames, retiredCover: window.__hk.retiredCover || 0, why: window.__hk.why || {}, share: +(window.__hk.share / Math.max(1, window.__hk.n)).toFixed(2), frame: S.gfx.core.stats?.frame ?? null, lay: (() => { const L = S.gfx.core.layers; if (!L) return null; const r = L.report(), o = {}; for (const k in r) { const v = r[k]; if (/terrain|patch|detail|tiles|farfield|layout|roads|water|sky/.test(k)) o[k] = v.drawables + '/' + v.meshes + (v.ready ? '' : ' NOTREADY') + (v.shown ? '' : ' hidden'); } return o; })() }; })()"""


def holes(png, hy):
    a = np.asarray(Image.open(io.BytesIO(png)).convert('RGB')).astype(np.int16); h = a.shape[0]
    y0 = max(0, min(h, int(hy * h) + 2)); b = a[y0:]
    if not b.size: return 0.0, None
    m = (b[:, :, 0] > 200) & (b[:, :, 1] < 70) & (b[:, :, 2] > 200)
    return float(m.mean()), m


async def main(a):
    os.makedirs(a.out, exist_ok=True)
    if a.root: smoke.ROOT = os.path.abspath(a.root)
    port = RD.free_port(); srv = RD.start_server(port); origin = f'http://127.0.0.1:{port}'
    procs, profiles, pages = [], [], []
    rows = []
    try:
        for name in ('classic', 'new'):
            prof = tempfile.mkdtemp(prefix=f'skyh-{name}-'); profiles.append(prof)
            proc, ws_url = RD.chrome(a.size.replace('x', ','), prof); procs.append(proc)
            ws = await websockets.connect(ws_url, max_size=None, ping_interval=None)
            pages.append(RD.Page(name, ws, origin))
        await asyncio.gather(*(p.boot(origin, 'low') for p in pages))
        if a.throttle > 1: await asyncio.gather(*(p.cdp.send('Emulation.setCPUThrottlingRate', rate=a.throttle) for p in pages))
        for run in range(a.runs):
            await asyncio.gather(*(p.cdp.js(START.replace('HOLDON', 'true' if a.hold == 'on' else 'false'), timeout=300) for p in pages))
            t0 = time.time(); k = 0
            while time.time() - t0 < a.secs:
                async def one(p):
                    pr = await p.cdp.js(PROBE, timeout=30)
                    shot = (await p.cdp.send('Page.captureScreenshot', format='png', clip={'x': 0, 'y': 0, 'width': 1280, 'height': 720, 'scale': 0.25}))['data']
                    return pr, base64.b64decode(shot)
                (pc, sc), (pn, sn) = await asyncio.gather(*(one(p) for p in pages))
                hc, mc = holes(sc, pc['hy']); hn, mn = holes(sn, pn['hy'])
                rec = dict(run=run, k=k, classic=pc, new=pn, hole_c=round(hc, 4), hole_n=round(hn, 4), new_minus_classic=round(max(0.0, hn - hc), 4))
                rows.append(rec)
                if hn > 0.002 or hc > 0.002:
                    Image.open(io.BytesIO(sc)).save(os.path.join(a.out, f'r{run}_{k:03d}_classic.png')); Image.open(io.BytesIO(sn)).save(os.path.join(a.out, f'r{run}_{k:03d}_new.png'))
                print(f"r{run} {k:3d} t={pn['t']:6} C hole {hc:.4f} dirty {pc['dirty']} | N hole {hn:.4f} dirty {pn['dirty']} | pos {pn['x']},{pn['y']},{pn['z']} {json.dumps(pn.get('lay')) if hn > 0.002 else ''}", flush=True)
                k += 1; await asyncio.sleep(0.15)
            await asyncio.gather(*(p.cdp.js("window.__hk.on = false; for (const k of ['a', 's', 'd']) window.__sky.controls.keys.delete(k); 1") for p in pages))
        json.dump(rows, open(os.path.join(a.out, 'holes.json'), 'w'), indent=1)
        for run in range(a.runs):
            last = [r for r in rows if r['run'] == run][-1]['new']; print(f"run {run}: New frames with ground cut and nothing drawable there {last.get('cutFrames')} of {last.get('cutOf')}, chunk-frames {last.get('cut')}, at most {last.get('cutMax')} chunks; chunk-frames drawn by the block's earlier merge meanwhile (not holes) {last.get('retiredCover')}; the cut chunks' states {last.get('why')}", flush=True)
        for side in ('hole_c', 'hole_n', 'new_minus_classic'):
            v = [r[side] for r in rows]; print(side, 'mean', round(sum(v) / len(v), 5), 'max', max(v), 'samples>0.1%', sum(x > 0.001 for x in v), 'of', len(v))
    finally:
        for p in procs: p.kill()
        srv.shutdown()
        for d in profiles: shutil.rmtree(d, ignore_errors=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--out', required=True); ap.add_argument('--root', default=''); ap.add_argument('--secs', type=float, default=30); ap.add_argument('--runs', type=int, default=1); ap.add_argument('--size', default='1280x720'); ap.add_argument('--hold', default='on'); ap.add_argument('--throttle', type=float, default=1, help='CPU throttle rate for both pages (Emulation.setCPUThrottlingRate)')
    asyncio.run(main(ap.parse_args()))
