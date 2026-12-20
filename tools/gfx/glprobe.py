#!/usr/bin/env python3
"""GL command-stream and upload accounting, Classic against New, at fixed poses (#642 G1: suspects b, c, e; and the
fence-visibility half of a). Mac-side: no tablet needed.

  python3 tools/gfx/glprobe.py --out DIR [--modes new,classic] [--size 1919x1159] [--profile DIR] [--headed]

For each mode: the game started with that renderer at Low, resolution 1x, pacing Off, a free flight at New York at noon,
the plane held at each pose (POSES: the comparison route's start, 35 m over Sixth Avenue at 42nd Street heading north;
and 1000 m up the avenue at 150 m), world streamed in for --settle s. Then, at each pose:
  frames      rAFs, frames the core drew and skipped (New) over 5 s
  fence lag   a WebGL fence made after each of 60 frames: rAFs until its status reads signalled
  stream      3 whole frames of GL calls (tools/gfx/glprobe.js): per frame and context, the passes (draws per target,
              clears, viewports, masks), blits, invalidates, read-backs, flushes, fences; uploads by kind with bytes
              and the share that re-sent the same bytes as the previous frame to the same object and offset
  layers      New: each layer's update frozen for 3 frames (uploads it causes), and each layer hidden (draws and
              triangles it submits and that survive the core's frustum test). Classic: each top-level owner hidden
              (renderer.info draws and triangles: three's are after culling)
  meshes      New: every createMesh (vertex count, bytes per vertex by attribute) by layer; Classic: each owner's
              geometry, bytes per vertex
Writes DIR/<mode>.json and prints the tables. Chrome's profile: --profile (default a temporary directory), deleted.
"""
import argparse, asyncio, json, os, shutil, sys, tempfile, time
from collections import Counter, defaultdict
import websockets
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'test'))
from smoke import ROOT, free_port, start_server, launch_chrome, CDP  # noqa: E402
from goto import start_flight  # noqa: E402

S = 'window.__sky'
POSES = [{'name': 'start35', 'f': 0.0, 'h': 35}, {'name': 'mid150', 'f': 0.78, 'h': 150}]

SETUP = r"""(async () => {
  const S = window.__sky, P = window.__glp; P.meshes = []; P.cur = null;
  if (S.gfx.renderer === 'new') {
    await S.gfx.core.ready; const L = S.gfx.core.layers, g = S.gfx.core.loop.gfx, cm = g.createMesh, ctx0 = L.context;
    g.createMesh = function (d) { try { const sz = { f32: 4, f16: 2, i8: 1, u8: 1, i16: 2, u16: 2, i32: 4, u32: 4 };
      const per = (d.attributes || []).reduce((s, a) => { const m = /^(\w+?)x(\d)$/.exec(a.type); return s + (m ? sz[m[1]] * +m[2] : 0); }, 0);
      P.meshes.push({ layer: P.cur, v: d.vertexCount, i: d.indexCount, per, attrs: (d.attributes || []).map((a) => a.slot + ':' + a.type).join(' ') }); } catch {}
      return cm.call(this, d); };
    L.context = function (def, gl) { const c = ctx0.call(this, def, gl), m = c.mesh; c.mesh = (d) => { const was = P.cur; P.cur = def.id; try { return m(d); } finally { P.cur = was; } }; return c; };
    const fr = L.frame; L.frame = function (camera, globals = {}) { /* (each layer's update under P.cur; frozen ones skipped) */
      for (const [id, X] of this.live) if (!X.__w && X.def.update) { const u = X.def.update; X.__w = true; X.def = { ...X.def, update(ctx, f) { if (P.frozen === id) return; P.cur = id; try { return u.call(this, ctx, f); } finally { P.cur = null; } } }; }
      return fr.call(this, camera, globals); };
  }
  return S.gfx.renderer; })()"""

HOLD = r"""(async (pose) => {
  const S = window.__sky, F = S.F, ac = F.ac, RW = await import(new URL('src/realworld.js', location.href).href), meta = F.world.real.meta;
  const a = RW.toLocal(meta, 40.7549, -73.9840), b = RW.toLocal(meta, 40.7654, -73.9764), dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
  const x = a[0] + dx * pose.f, z = a[1] + dz * pose.f, y = F.world.heightAt(x, z) + pose.h, yaw = Math.atan2(-dx / L, -dz / L);
  const q = new S.THREE.Quaternion().setFromEuler(new S.THREE.Euler(0, yaw, 0, 'YXZ'));
  if (!ac.__step0) ac.__step0 = ac.step;
  const s0 = ac.__step0; ac.damage = () => {};
  ac.step = function (dt, env) { s0.call(this, dt, env); ac.x.set(x, y, z); ac.q.copy(q); ac.v.set(0, 0, 0); ac.w?.set?.(0, 0, 0); ac.onGround = false; ac.syncVisual?.(); };
  ac.step(0, F.env); F.paused = false; return [Math.round(x), Math.round(y), Math.round(z)]; })"""

MEASURE = r"""(async () => {
  const S = window.__sky, P = window.__glp, isNew = S.gfx.renderer === 'new', C = S.gfx.core, g = isNew ? C.loop.gfx : null;
  const gl = isNew ? C.gl : S.renderer.getContext(), raf = () => new Promise((r) => requestAnimationFrame(r)), fr = async (n) => { for (let i = 0; i < n; i++) await raf(); };
  const out = { renderer: S.gfx.renderer, gpu: (() => { const x = gl.getExtension('WEBGL_debug_renderer_info'); return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : null; })(), canvas: [gl.canvas.width, gl.canvas.height] };
  if (isNew) { g.statsConfig({ culled: true }); await fr(3); }
  /* frames over 5 s */
  { const s0 = isNew ? { ...C.stats } : null, t0 = performance.now(); let n = 0; while (performance.now() - t0 < 5000) { await raf(); n++; } const s1 = isNew ? C.stats : null, sec = (performance.now() - t0) / 1000;
    out.frames = { rafs_per_s: +(n / sec).toFixed(1), drawn_per_s: isNew ? +((s1.frame - s0.frame) / sec).toFixed(1) : null, skipped: isNew ? s1.skipped - s0.skipped : null, gpu_pending: isNew ? s1.gpuPending : null, gpu_lat_ms: isNew ? +s1.gpuLatencyMs.toFixed(1) : null, backlog_frames: isNew ? s1.frame - s1.gpuDoneFrame : null }; }
  out.fence = await P.fenceLag(gl, 60);
  const tot = () => isNew ? { draws: C.stats.draws, tris: C.stats.triangles, vis: C.stats.visible, visTris: C.stats.visibleTriangles, layerDraws: C.stats.layerDraws, layerVisible: C.stats.layerVisible } : { draws: S.renderer.info.render.calls, tris: S.renderer.info.render.triangles };
  out.totals = tot();
  const cap = await P.capture(3); out.stream = cap.rec; out.counts = cap.counts; out.err = cap.err;
  out.ctxs = P.ctxs.map((c) => c === gl ? 'this' : 'other');
  const upOf = (rec) => { const u = rec.filter((r) => r.f === 'up' && r.fr > 0), k = Math.max(1, new Set(rec.filter((r) => r.fr > 0).map((r) => r.fr)).size); return { n: u.length / k, b: u.reduce((s, r) => s + r.bytes, 0) / k }; };
  /* per layer / owner */
  out.layers = {};
  if (isNew) {
    const L = C.layers, base = upOf(cap.rec), K = (r) => r.kind + ':' + r.obj + ':' + r.at;
    const baseUps = new Map(cap.rec.filter((r) => r.f === 'up' && r.fr === 2).map((r) => [K(r), r]));
    out.fanout = C.stats.globalsFanout;
    for (const [id, X] of L.live) {
      if (!X.ready || X.failed) continue;
      P.frozen = id; await raf(); const c = await P.capture(2); P.frozen = null; const u = upOf(c.rec), had = new Set(c.rec.filter((r) => r.f === 'up' && r.fr === 1).map(K));
      const gone = [...baseUps.values()].filter((r) => !had.has(K(r))), by = {};
      for (const r of gone) { const k = r.kind === 'bufferData' && r.t === 0x8a11 ? 'ubo' : r.kind.startsWith('tex') ? 'tex' : r.kind + '/' + r.t; const e = (by[k] ||= { n: 0, b: 0, same: 0 }); e.n++; e.b += r.bytes; e.same += r.same ? 1 : 0; }
      const t0 = tot(); L.show(id, false); await fr(3); const t1 = tot(); L.show(id, true); await fr(2);
      out.layers[id] = { gone: by, up_n_saved: +(base.n - u.n).toFixed(1), up_kb_saved: Math.round((base.b - u.b) / 1024), draws: t0.draws - t1.draws, tris: t0.tris - t1.tris, vis: t0.vis - t1.vis, visTris: t0.visTris - t1.visTris };
    }
    out.meshes = P.meshes;
  } else {
    const { ownerLabels } = await import(new URL('src/gpuBench.js', location.href).href), F = S.F;
    const lab = ownerLabels([[F.world, 'world.'], [F, 'F.']]);
    const top = [...F.scene.children.filter((o) => o !== F.world.group), ...F.world.group.children].filter((o) => !o.isLight && !o.isCamera);
    for (const o of top) {
      if (!o.visible) continue; const k = (lab.get(o) || o.name || 'misc_' + o.type).replace(/\s+/g, '_').slice(0, 40);
      const t0 = tot(); o.visible = false; await fr(3); const t1 = tot(); o.visible = true; await fr(2);
      let v = 0, bytes = 0, inst = 0, meshes = 0; const seen = new Set();
      o.traverse((m) => { const G = m.geometry; if (!m.isMesh || !G || seen.has(G)) return; seen.add(G); meshes++; const p = G.attributes.position; if (!p) return; v += p.count;
        for (const A of Object.values(G.attributes)) { const arr = A.isInterleavedBufferAttribute ? A.data?.array : A.array; if (!arr) continue; const BPE = arr.BYTES_PER_ELEMENT; bytes += p.count * A.itemSize * BPE; if (A.isInstancedBufferAttribute) inst++; } });
      const e = (out.layers[k] ||= { draws: 0, tris: 0, meshes: 0, verts: 0, bytes: 0 }); e.draws += t0.draws - t1.draws; e.tris += t0.tris - t1.tris; e.meshes += meshes; e.verts += v; e.bytes += bytes;
    }
  }
  if (isNew) g.statsConfig({ culled: false });
  return out; })()"""


def summarise(m):
    """The stream of 3 frames to tables: per frame and context (frame 0 has no previous frame to compare uploads with: left out)."""
    rec = [r for r in m['stream'] if r['fr'] > 0]
    lines = []
    for fr in sorted({r['fr'] for r in rec}):
        for c in sorted({r['c'] for r in rec if r['fr'] == fr}):
            R = [r for r in rec if r['fr'] == fr and r['c'] == c]
            lines.append(f"  frame {fr} context {c} ({m['ctxs'][c] if c < len(m['ctxs']) else '?'}): {len(R)} records")
            seq, cur = [], None
            for r in R:
                f = r['f']
                if f == 'draw':
                    k = (r['fb'], r['cm'], r['dm'])
                    if not cur or cur['k'] != k:
                        cur = {'k': k, 'draws': 0, 'prims': 0, 'blend': 0, 'progs': set()}; seq.append(cur)
                    cur['draws'] += 1; cur['prims'] += r['n'] * r['inst'] // (3 if r['mode'] == 4 else 1); cur['blend'] += r['bl']; cur['progs'].add(r['prog'])
                elif f in ('up', 'getSyncParameter'):
                    continue
                else:
                    cur = None; seq.append({'ev': f, **{k: v for k, v in r.items() if k not in ('f', 'c', 'fr')}})
            # collapse runs of identical events
            out, last, n = [], None, 0
            for s in seq:
                t = json.dumps(s, default=list) if 'ev' in s else None
                if t and t == last: n += 1; continue
                if last and n: out[-1] += f'  x{n + 1}'
                n = 0; last = t
                if 'ev' in s: out.append('    ' + t)
                else: out.append(f"    DRAWS fb={s['k'][0]} colorMask={s['k'][1]} depthMask={s['k'][2]}: {s['draws']} draws, {s['prims']} prims, {s['blend']} blended, {len(s['progs'])} programs")
            if last and n: out[-1] += f'  x{n + 1}'
            lines += out[:80] + (['    ...'] if len(out) > 80 else [])
            ups = [r for r in R if r['f'] == 'up']
            by = defaultdict(lambda: [0, 0, 0, 0])
            for u in ups:
                k = u['kind'] + (f"/{u.get('fmt'):#x}/{u.get('type'):#x}" if 'tex' in u['kind'] else f"/{u.get('t'):#x}")
                b = by[k]; b[0] += 1; b[1] += u['bytes']; b[2] += u['same']; b[3] += u['bytes'] if u['same'] else 0
            for k, (n_, b_, sn, sb) in sorted(by.items(), key=lambda x: -x[1][1]):
                lines.append(f'    upload {k:40s} n={n_:4d} kb={b_ / 1024:8.1f}  same-as-last-frame n={sn} kb={sb / 1024:.1f}')
    return '\n'.join(lines)


async def run_mode(a, mode, origin, ws_url):
    async with websockets.connect(ws_url, max_size=2 ** 30) as ws:
        cdp = CDP(ws)
        await cdp.send('Page.enable'); await cdp.send('Runtime.enable')
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', source=open(os.path.join(HERE, 'glprobe.js')).read())
        await cdp.send('Page.navigate', url=origin + '/')
        await cdp.wait_for('window.__sky && window.__sky.settings', 120, 'boot')
        await cdp.js(f"""(() => {{ let s = {{}}; try {{ s = JSON.parse(localStorage.getItem('skywright.settings') || '{{}}') || {{}}; }} catch {{}}
            Object.assign(s, {{ renderer: '{mode}', quality: 'low', resolution: '1', smoothEdges: false, pacing: 'off', analytics: false, v: Math.max(3, s.v || 0) }});
            localStorage.setItem('skywright.settings', JSON.stringify(s)); return 1; }})()""")
        await cdp.send('Page.navigate', url=origin + '/')
        await cdp.wait_for("window.__sky && window.__sky.hangar && window.__sky.presets.length && !document.getElementById('splash')", 120, 'boot 2')
        got = await cdp.js(SETUP, timeout=120)
        assert got == mode, f'asked for {mode}, runs {got}'
        await start_flight(cdp, 'nyc', 'low', 12, 'clear', None, 'air')
        await cdp.js(f"{S}.pacer && ({S}.pacer.mode = 'off'), 1")
        res = {'mode': mode, 'poses': {}}
        for p in POSES:
            at = await cdp.js(f'{HOLD}({json.dumps(p)})', timeout=60)
            print(f'{mode} {p["name"]} at {at}: settling {a.settle} s', flush=True)
            await asyncio.sleep(a.settle)
            t = time.time(); m = await cdp.js(MEASURE, timeout=900); m['at'] = at
            print(f'  measured in {time.time() - t:.0f} s', flush=True)
            res['poses'][p['name']] = m
        return res


def report(res):
    for name, m in res['poses'].items():
        print(f"\n=== {res['mode']} {name} at {m['at']}  gpu {m['gpu']} canvas {m['canvas']}")
        print(f"frames: {m['frames']}")
        lag = [d['rafs'] for d in m['fence']['done']]; ms = sorted(d['ms'] for d in m['fence']['done'])
        print(f"fence lag (rAFs until signalled): {dict(sorted(Counter(lag).items()))}  ms p50 {ms[len(ms) // 2]:.1f} max {ms[-1]:.1f}  never: {m['fence']['never']}" if lag else f"fence: {m['fence']}")
        print(f"globals fan-out last frame: {m.get('fanout')}")
        print(f"totals: {m['totals']}  call counts (3 frames incl. lead-in): {m['counts']}  err {m['err']}")
        print(summarise(m))
        L = m['layers']
        if res['mode'] == 'new':
            print(f"{'layer':32s} {'up n/fr':>8s} {'up kb/fr':>9s} {'draws':>6s} {'tris k':>8s} {'vis':>5s} {'visTris k':>9s}")
            for k, v in sorted(L.items(), key=lambda x: -(x[1]['tris'] or 0)):
                g = ' '.join(f"{t}:{e['n']}({e['same']} same, {e['b'] / 1024:.1f}kb)" for t, e in v.get('gone', {}).items())
                if v['draws'] or g: print(f"{k:32s} {v['up_n_saved']:8.1f} {v['up_kb_saved']:9d} {v['draws']:6d} {v['tris'] / 1000:8.1f} {v['vis']:5d} {v['visTris'] / 1000:9.1f}  {g}")
            mb = defaultdict(lambda: [0, 0, 0, Counter()])
            for x in m['meshes']:
                e = mb[x['layer'] or '?']; e[0] += 1; e[1] += x['v']; e[2] += x['v'] * x['per']; e[3][f"{x['per']}B {x['attrs']}"] += 1
            print(f"{'meshes by layer':32s} {'n':>5s} {'verts k':>8s} {'B/vert':>7s}  layouts")
            for k, (n, v, b, lay) in sorted(mb.items(), key=lambda x: -x[1][2]):
                print(f"{k:32s} {n:5d} {v / 1000:8.1f} {b / max(1, v):7.1f}  {'; '.join(f'{c}x {l}' for l, c in lay.most_common(3))}")
        else:
            print(f"{'owner':40s} {'draws':>6s} {'tris k':>8s} {'meshes':>6s} {'verts k':>8s} {'B/vert':>7s}")
            for k, v in sorted(L.items(), key=lambda x: -x[1]['tris']):
                if v['draws'] or v['verts']: print(f"{k:40s} {v['draws']:6d} {v['tris'] / 1000:8.1f} {v['meshes']:6d} {v['verts'] / 1000:8.1f} {v['bytes'] / max(1, v['verts']):7.1f}")


async def main(a):
    port = 9230
    try:
        srv = start_server(port)
    except OSError:
        srv = None  # (someone serves the repo on 9230 already: used as is)
    origin = f'http://127.0.0.1:{port}'
    profile = a.profile or tempfile.mkdtemp(prefix='glprobe-')
    os.makedirs(a.out, exist_ok=True)
    proc, ws_url = launch_chrome(free_port(), profile, a.size.replace('x', ','))
    if a.headed:
        pass
    try:
        for mode in a.modes.split(','):
            res = await run_mode(a, mode, origin, ws_url)
            json.dump(res, open(os.path.join(a.out, mode + '.json'), 'w'))
            report(res)
    finally:
        proc.kill(); proc.wait()
        if srv: srv.shutdown()
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True)
    ap.add_argument('--modes', default='new,classic')
    ap.add_argument('--size', default='1919x1159')
    ap.add_argument('--settle', type=float, default=15)
    ap.add_argument('--profile')
    ap.add_argument('--headed', action='store_true', help='(unused: headless Chrome)')
    asyncio.run(main(ap.parse_args()))
