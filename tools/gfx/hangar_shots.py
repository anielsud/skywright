#!/usr/bin/env python3
"""The hangar in both renderers (#642 H1): the same scenes shot in Classic and in New at one tier, side by side, and the
hangar's figures (draws, triangles, texture memory, frame CPU, a held part's edit cost at a CPU throttle).

  python3 tools/gfx/hangar_shots.py --out DIR                      every scene, both renderers, contact sheets in DIR
  python3 tools/gfx/hangar_shots.py --out DIR --only kestrel,drag  some scenes
  python3 tools/gfx/hangar_shots.py --out DIR --measure            and the figures (CPU throttle 4x: --throttle)
  python3 tools/gfx/hangar_shots.py --out DIR --renderers new      one renderer only (no sheet)
  python3 tools/gfx/hangar_shots.py --keep ...                     leave Chrome and the server up, print their ports;
  python3 tools/gfx/hangar_shots.py --attach CDP:HTTP ...          and reuse them (one game kept warm between runs)

Scenes: empty (no vehicle), kestrel, jumbo (large), centipede (many parts), drag (a wing held and moved, its selection
box), paint (a part selected and painted), place (a part being placed: the ghost), rocket (on its launch stand), flight
(2 s into a flight from the hangar), back (the hangar again after it). Same requirements as tools/test/smoke.py.
"""
import argparse, asyncio, json, os, sys, tempfile, shutil, time, urllib.request
import websockets
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'test'))
from smoke import free_port, start_server, launch_chrome, CDP  # noqa: E402

S = 'window.__sky'
SCENES = ['empty', 'kestrel', 'jumbo', 'centipede', 'drag', 'paint', 'place', 'rocket', 'flight', 'back']
# the wind tunnel (#642 H1): name -> (vehicle, wind m/s, angle, smoke mode, camera position or None for the tunnel's own)
# the hangar's looks (#642 H1 rest): name -> (vehicle, hour, camera position, target)
LOOKS = {'sun_jumbo': ('Jumbo', 9, [30, 24, 34], [0, 0, -2]), 'sun_kestrel': ('Kestrel', 15, [10, 6, 12], [0, 1.2, 0]), 'sky_floor': (None, 12, [0, 14, 30], [0, 0, -10]),
         'floor_key': ('Kestrel', 10, [-12, 4, 14], [0, 0, -4]), 'jumbo_eng': ('Jumbo', 10, [16, 5, 10], [6, 3, 0]), 'sun_top': ('Kestrel', 15, [6, 14, 9], [1, 0, 2]),
         'night': ('Kestrel', 21, [14, 7, 16], [0, 1, -4])}
TUNNEL = {'tunnel': ('Kestrel', 60, 4, 0, None), 'tunnel_speed': ('Kestrel', 60, 12, 1, [-3.5, 6.2, -4.0]), 'tunnel_super': ('Kestrel', 700, 2, 2, None),
          'tunnel_dragonfly': ('Dragonfly', 30, 0, 0, [7.5, 6.5, -5.5]), 'tunnel_hall': ('Kestrel', 60, 4, 0, [-20, 9, -30])}

HELPERS = r"""
window.__hs = {
  frames(n) { return new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }); },
  ready() { const c = __sky.gfx.core; if (__sky.gfx.renderer !== 'new') return true; const L = c.layers?.report() || {}; return !!c.loop && Object.keys(L).length > 0 && Object.values(L).every((l) => l.ready || l.failed); },
  async settle(n = 20) { const h = __sky.hangar; for (let k = 0; k < 1200 && (h.env.loading || h.job || !h.env.props || !this.ready() || h.crewLodLater || h.oldBatch); k++) { h.needsRender = true; await this.frames(1); } h.needsRender = true; await this.frames(n); },
  look(pos, target) { const h = __sky.hangar; h.camera.position.set(...pos); h.controls.target.set(...target); h.controls.update(); h.updateNear(true); h.needsRender = true; },
  async load(name) { const h = __sky.hangar, d = name ? __sky.presets.find((p) => p.name === name) : { name: 'My Vehicle', parts: [] }; h.load(d); h.cancelPlacing(); h.sel = -1; h.updateSelection(); await this.settle(); return h.design.parts.length; },
  wing() { const ps = __sky.hangar.design.parts; return ps.findIndex((p) => /^w_/.test(p.id)); },
  async tunnel(name, V, aoa, mode, pos) {
    const S = __sky; if (S.tunnel) { S.tunnel.exit(); await this.frames(5); }
    await this.load(name); S.openTunnel();
    for (let k = 0; k < 1200 && !S.tunnel?.ready; k++) await this.frames(1);
    const t = S.tunnel; t.st.V = V; t.st.aoa = aoa; t.st.mode = mode; t.flow.setMode(mode); t.showValues();
    if (pos) { t.camera.position.set(...pos); t.controls.update(); }
    for (let k = 0; k < 600 && (t.flow.dirty || k < 30); k++) await this.frames(1);
    await this.frames(10); return 1;
  },
  // the Vehicles window's picture of each vehicle and the palette's pictures of some parts, as data URLs, and what each cost
  // (ms from asking to the answer; a WebGL context made meanwhile: three's own renderer, which New mode must not make)
  async pictures(names, parts) {
    const S = __sky, T = await import('/src/thumbs.js'), H = await import('/src/hangar.js'), nw = S.gfx.renderer === 'new', out = { vehicles: {}, parts: {}, ms: [], partMs: [] };
    for (const n of names) { const d = S.presets.find((p) => p.name === n), t0 = performance.now(); out.vehicles[n] = await T.renderThumb(d, { size: T.STOCK_SIZE, quality: 0.92 }); out.ms.push(performance.now() - t0); }
    const dr = H.thumbnailDrawer(96, nw ? S.gfx.core : null);
    for (const id of parts) { const t0 = performance.now(); out.parts[id] = await dr.draw(id); out.partMs.push(performance.now() - t0); }
    dr.dispose(); return out;
  },
  async hour(h) { const H = __sky.hangar; H.env.setHour(h); H.needsRender = true; await this.settle(10); return 1; },
  async untunnel() { const S = __sky; if (S.tunnel) { S.tunnel.exit(); await this.frames(5); await this.settle(10); } return 1; },
  stats() {
    const c = __sky.gfx.core, r = __sky.renderer, nw = __sky.gfx.renderer === 'new';
    return nw ? { draws: c.stats?.draws, tris: c.stats?.triangles } : { draws: r.info.render.calls, tris: r.info.render.triangles };
  },
};
1
"""


async def connect(cdp_port):
    tabs = json.load(urllib.request.urlopen(f'http://127.0.0.1:{cdp_port}/json', timeout=5))
    page = [t for t in tabs if t.get('type') == 'page'][0]
    ws = await websockets.connect(page['webSocketDebuggerUrl'], max_size=None)
    return CDP(ws)


async def boot(cdp, url, renderer, tier):
    await cdp.send('Page.navigate', url=url)
    await cdp.wait_for(f'{S} && {S}.hangar', 40, 'boot')
    await cdp.js(f"(() => {{ const k = 'skywright.settings', s = JSON.parse(localStorage.getItem(k) || '{{}}'); s.renderer = {json.dumps(renderer)}; s.quality = {json.dumps(tier)}; localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem('skywright.flight', JSON.stringify({{ time: 10 }})); return 1; }})()")
    await cdp.send('Page.navigate', url=url)
    await cdp.wait_for(f"{S} && {S}.hangar && {S}.presets.length && !document.getElementById('splash')", 120, 'boot')
    got = await cdp.js(f'{S}.gfx.renderer')
    if got != renderer:
        raise SystemExit(f'renderer {got}, wanted {renderer}')
    if renderer == 'new':
        await cdp.wait_for(f'{S}.gfx.core.loop || {S}.gfx.core.failed', 60, 'the render core')
    await cdp.js(HELPERS)
    await cdp.js('__hs.settle(30)', timeout=120)


async def scene(cdp, name, shot):
    """put the hangar into a scene and shoot it; returns what it did"""
    hs = '__hs'
    if name not in TUNNEL:
        await cdp.js(f'{hs}.untunnel()', timeout=60)
    if name == 'empty':
        await cdp.js(f'{hs}.load(null)', timeout=120)
        await cdp.js(f'{hs}.look([14, 7, 16], [0, 3, -6]); {hs}.settle(10)', timeout=60)
    elif name in ('kestrel', 'jumbo', 'centipede', 'rocket'):
        await cdp.js(f'{hs}.load({json.dumps(name.capitalize())})', timeout=120)
    elif name == 'drag':
        await cdp.js(f'{hs}.load("Kestrel")', timeout=120)
        await cdp.js(f"""(async () => {{ const h = {S}.hangar, i = {hs}.wing(); h.sel = i; h.updateSelection(); h.onChange(); h.holding = true; const p0 = [...h.design.parts[i].pos];
            for (let k = 1; k <= 6; k++) {{ h.setPosVec(p0.map((x, n) => (n === 1 ? x + 0.08 * k : x)), k === 1); await {hs}.frames(1); }} await {hs}.frames(5); return 1; }})()""", timeout=60)
    elif name == 'paint':
        await cdp.js(f'{hs}.load("Kestrel")', timeout=120)
        await cdp.js(f"""(async () => {{ const h = {S}.hangar; h.sel = 0; h.updateSelection(); h.onChange(); h.paint(0x2e7d32); await {hs}.settle(); h.sel = 0; h.updateSelection(); h.onChange(); await {hs}.frames(5); return 1; }})()""", timeout=120)
    elif name == 'place':
        await cdp.js(f'{hs}.load("Kestrel")', timeout=120)
        await cdp.js(f"""(async () => {{ const h = {S}.hangar; h.startPlacing('e_turbofan'); const g = h.ghost; g.visible = true; g.position.set(0, 2.6, 1.5); h.needsRender = true; await {hs}.frames(8); return 1; }})()""", timeout=60)
    elif name == 'flight':
        await cdp.js(f'{hs}.load("Kestrel")', timeout=120)
        await cdp.js(f"(() => {{ Object.assign({S}.flightCfg, {{ location: 'islands', online: false, mode: 'free', start: 'runway', time: 10 }}); {S}.startFlight(); return 1; }})()")
        await cdp.wait_for(f'{S}.F && {S}.F.t > 2 && !{S}.F.warm', 240, 'the flight')
    elif name == 'pictures':
        r = await cdp.js(f'{hs}.pictures(["Kestrel", "Jumbo", "Dragonfly", "Rocket"], ["w_trainer", "e_turbofan", "ck_bubble", "fus_fighter"])', timeout=300)
        import base64
        base = os.path.dirname(shot) if shot else '.'
        tag = os.path.basename(shot).rsplit('_', 1)[1].split('.')[0] if shot else 'x'
        for kind in ('vehicles', 'parts'):
            for k, u in r[kind].items():
                if u:
                    open(os.path.join(base, f'pic_{k}_{tag}.' + ('webp' if u.startswith('data:image/webp') else 'png')), 'wb').write(base64.b64decode(u.split(',', 1)[1]))
        return {'ms': [round(x) for x in r['ms']], 'partMs': [round(x) for x in r['partMs']]}
    elif name in LOOKS:
        v, hr, pos, tgt = LOOKS[name]
        await cdp.js(f'{hs}.load({json.dumps(v)})', timeout=120)
        await cdp.js(f'{hs}.hour({hr}); {hs}.look({json.dumps(pos)}, {json.dumps(tgt)}); {hs}.settle(10)', timeout=120)
    elif name in TUNNEL:
        v, V, aoa, mode, pos = TUNNEL[name]
        await cdp.js(f'{hs}.tunnel({json.dumps(v)}, {V}, {aoa}, {mode}, {json.dumps(pos)})', timeout=180)
    elif name == 'back':
        if not await cdp.js(f'!!{S}.F'):
            await scene(cdp, 'flight', None)
        await cdp.js(f'{S}.endFlight(); 1')
        await cdp.wait_for(f"!{S}.F && document.getElementById('hangar-ui').style.display === ''", 60, 'the hangar')
        await cdp.js(f'{hs}.settle(30)', timeout=180)
    if shot:
        await cdp.screenshot(shot)
    return await cdp.js(f'{hs}.stats()')


MEASURE = r"""
(async () => {
  const S = __sky, h = S.hangar, hs = __hs, nw = S.gfx.renderer === 'new', out = {};
  await hs.load('Kestrel');
  // the hangar's frame as main.js times it (hangar_perf's fstat: the frame body's JS, the render call's part, draws, triangles)
  const rec = []; const was = S.hperf.frame.bind(S.hperf); S.hperf.frame = (raw, drew, fs) => { if (drew) rec.push({ js: fs.js, rd: fs.rd, calls: fs.calls, tris: fs.tris }); return was(raw, drew, fs); };
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  try {
    // an orbit: the camera moved every frame (each frame draws)
    rec.length = 0; const t0 = h.controls.target.clone(), p0 = h.camera.position.clone();
    for (let k = 0; k < 60; k++) { const a = k * 0.02, d = p0.clone().sub(t0); d.applyAxisAngle(new S.THREE.Vector3(0, 1, 0), 0.02); h.camera.position.copy(t0).add(d); h.needsRender = true; await hs.frames(1); }
    out.orbit = { frames: rec.length, js: med(rec.map((r) => r.js)), rd: med(rec.map((r) => r.rd)), draws: med(rec.map((r) => r.calls)), tris: med(rec.map((r) => r.tris)) };
    // a held Move step a frame (hangar.js moveParts: the part's meshes moved, the batches follow, no rebuild)
    const i = hs.wing(); h.sel = i; h.updateSelection(); h.holding = true; const q0 = [...h.design.parts[i].pos], ed = []; rec.length = 0;
    for (let k = 1; k <= 60; k++) { const t = performance.now(); h.setPosVec(q0.map((x, n) => (n === 1 ? x + 0.01 * k : x)), k === 1); ed.push(performance.now() - t); await hs.frames(1); }
    h.holding = false;
    out.drag = { frames: rec.length, edit: med(ed), js: med(rec.map((r) => r.js)), rd: med(rec.map((r) => r.rd)), total: med(ed) + med(rec.map((r) => r.js)) };
    await hs.settle();
    // a paint (a full rebuild in both renderers): the edit's call and the frames until it shows
    rec.length = 0; let t = performance.now(); h.paint(0xc62828); const editMs = performance.now() - t; await hs.frames(2);
    out.paint = { edit: editMs, js: rec.map((r) => r.js), shownAfter: performance.now() - t };
    await hs.settle();
  } finally { S.hperf.frame = was; }
  // texture memory: every texture the hangar's frame reads, as the renderer holds it (bytes, mips counted)
  const tex = new Map(), add = (k, w, h, bpp, mips, what) => { if (!tex.has(k)) tex.set(k, { b: w * h * bpp * (mips ? 4 / 3 : 1), what }); };
  if (!nw) {
    const keys = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'lightMap', 'emissiveMap', 'alphaMap', 'bumpMap'];
    h.scene.traverse((o) => { for (const m of [].concat(o.material || [])) { for (const k of keys) { const t = m[k]; if (t?.image?.width) add(t, t.image.width, t.image.height, 4, t.generateMipmaps !== false && t.minFilter !== 1006, k); } for (const u of Object.values(m.uniforms || {})) { const t = u?.value; if (t?.isTexture && t.image?.width) add(t, t.image.width, t.image.height, t.isDataTexture && t.image.data instanceof Float32Array ? 16 : 4, false, 'uniform'); } } });
    const E = h.env; for (const l of [E.sun, E.key]) if (l.shadow.map) add(l.shadow.map, l.shadow.map.width, l.shadow.map.height, 4, false, 'shadow');
    if (E.sunRT) add(E.sunRT, E.sunRT.width, E.sunRT.height, 4, false, 'sunRT'); if (E.envRT) add(E.envRT, E.envRT.width, E.envRT.height, 8, false, 'pmrem'); if (E.cubeRT) add(E.cubeRT, 256 * 6, 256, 8, false, 'cube');
  } else {
    const L = S.gfx.core.layers;
    for (const [, l] of L.live) { const c = l.ctx; if (c.kit) for (const [t, r] of c.kit.texs) add('k' + r.id, r.w, r.h, r.fmt === 'r8' ? 1 : 4, r.levels > 1, 'kit'); if (c.veh) for (const [t, e] of c.veh.tex) { const im = t.image; if (im?.width) add('v' + e.id, im.width, im.height, im.data instanceof Float32Array ? 16 : 4, t.generateMipmaps !== false && !(im.data instanceof Float32Array), 'veh'); } }
  }
  out.texMB = [...tex.values()].reduce((s, t) => s + t.b, 0) / 1048576; out.textures = tex.size;
  // pictures (#642 H1): the Vehicles window's (a picture asked for, to its answer, each of 6 vehicles, after one to warm up)
  // and the longest page frame while they are drawn (the hitch), and a part picture
  {
    const T = await import('/src/thumbs.js'), H = await import('/src/hangar.js'), names = ['Kestrel', 'Jumbo', 'Dragonfly', 'Rocket', 'Centipede', 'Dune Buggy'];
    await T.renderThumb(S.presets.find((p) => p.name === 'Kestrel'), { size: T.SAVED_SIZE });
    let worst = 0, last = performance.now(), on = true; const tick = () => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; if (on) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    const ms = [], t0 = performance.now();
    await Promise.all(names.map((n) => { const s = performance.now(); return T.renderThumb(S.presets.find((p) => p.name === n) || S.presets[0], { size: T.SAVED_SIZE }).then(() => ms.push(performance.now() - s)); }));
    const all = performance.now() - t0; on = false;
    const dr = H.thumbnailDrawer(96, nw ? S.gfx.core : null); await dr.draw('w_trainer'); const pm = []; for (const id of ['e_turbofan', 'ck_bubble', 'fus_fighter', 'w_swept']) { const s = performance.now(); await dr.draw(id); pm.push(performance.now() - s); } dr.dispose();
    out.pictures = { vehicles: names.length, allMs: all, perVehicleMs: all / names.length, worstFrameMs: worst, partMs: med(pm) };
  }
  // the wind tunnel (#642 H1): 90 drawn frames with the smoke on, the Kestrel: its own frame work (windTunnel.js perf: the
  // frame body with the render call), draws and triangles
  {
    await hs.load('Kestrel'); S.openTunnel();
    for (let k = 0; k < 1200 && !S.tunnel?.ready; k++) await hs.frames(1);
    const t = S.tunnel; if (nw) for (let k = 0; k < 600 && !Object.entries(S.gfx.core.layers.report()).filter(([id]) => /^tunnel/.test(id)).every(([, l]) => l.ready || l.failed); k++) await hs.frames(1);
    for (let k = 0; k < 400 && t.flow.dirty; k++) await hs.frames(1);
    await hs.frames(20); const P = t.perf, n0 = P.n || 0, c0 = P.cpu || 0, calls = [], tris = [];
    for (let k = 0; k < 90; k++) { await hs.frames(1); const st = nw ? S.gfx.core.stats : null; calls.push(nw ? st?.draws : S.renderer.info.render.calls); tris.push(nw ? st?.triangles : S.renderer.info.render.triangles); }
    out.tunnel = { frames: (P.n || 0) - n0, cpuMs: ((P.cpu || 0) - c0) / Math.max(1, (P.n || 0) - n0), draws: med(calls), tris: med(tris), coreTexMB: nw ? (S.gfx.core.stats?.textureBytes || 0) / 1048576 : null, rendererTextures: nw ? null : S.renderer.info.memory.textures };
    t.exit(); for (let k = 0; k < 300 && S.tunnel; k++) await hs.frames(1); await hs.settle();
  }
  return out;
})()
"""


def sheet(pairs, path, label):
    from PIL import Image, ImageDraw
    ims = [(n, Image.open(a), Image.open(b)) for n, a, b in pairs]
    w, h = ims[0][1].size
    s = 0.5
    W, H = int(w * s), int(h * s)
    out = Image.new('RGB', (2 * W + 30, len(ims) * (H + 26) + 30), (30, 30, 30))
    d = ImageDraw.Draw(out)
    d.text((10, 8), f'{label}   Classic | New', fill=(240, 240, 240))
    for k, (n, a, b) in enumerate(ims):
        y = 30 + k * (H + 26)
        d.text((10, y), n, fill=(240, 240, 240))
        out.paste(a.convert('RGB').resize((W, H)), (10, y + 14))
        out.paste(b.convert('RGB').resize((W, H)), (20 + W, y + 14))
    out.save(path)


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True)
    ap.add_argument('--only', default=','.join(SCENES))
    ap.add_argument('--renderers', default='new', choices=['new'])
    ap.add_argument('--quality', default='low')
    ap.add_argument('--size', default='1280x800')
    ap.add_argument('--measure', action='store_true')
    ap.add_argument('--throttle', type=float, default=4)
    ap.add_argument('--keep', action='store_true')
    ap.add_argument('--attach', default='')
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    srv = proc = None; prof = None
    if a.attach:
        cdp_port, http_port = map(int, a.attach.split(':'))
    else:
        http_port, cdp_port = free_port(), free_port()
        srv = start_server(http_port)
        prof = tempfile.mkdtemp(prefix='hangar-shots-')
        proc, _ = launch_chrome(cdp_port, prof, a.size.replace('x', ','))
    url = f'http://127.0.0.1:{http_port}/'
    cdp = await connect(cdp_port)
    w, h = map(int, a.size.split('x'))
    await cdp.send('Emulation.setDeviceMetricsOverride', width=w, height=h, deviceScaleFactor=1, mobile=False)
    errs = []
    cdp.handlers.append(lambda m, p: errs.append(p.get('exceptionDetails', {}).get('exception', {}).get('description') or p.get('exceptionDetails', {}).get('text')) if m == 'Runtime.exceptionThrown' else (errs.append(p['args'][0].get('value')) if m == 'Runtime.consoleAPICalled' and p.get('type') == 'error' and p.get('args') else None))
    await cdp.send('Runtime.enable')
    scenes = [s for s in a.only.split(',') if s]
    res = {}
    try:
        for r in a.renderers.split(','):
            t0 = time.time()
            try: await boot(cdp, url, r, a.quality)
            except BaseException: print('page errors:', *[str(e)[:600] for e in errs[:6]], sep='\n  '); raise
            res[r] = {'boot_s': round(time.time() - t0, 1)}
            for s in scenes:
                res[r][s] = await scene(cdp, s, os.path.join(a.out, f'{s}_{r}.png'))
                print(f'{r:8s} {s:10s} {res[r][s]}', flush=True)
            if a.measure:
                if await cdp.js(f'!!{S}.F'):
                    await scene(cdp, 'back', None)
                await cdp.send('Emulation.setCPUThrottlingRate', rate=a.throttle)
                try:
                    res[r]['measure'] = await cdp.js(MEASURE, timeout=600)
                finally:
                    await cdp.send('Emulation.setCPUThrottlingRate', rate=1)
                print(f'{r:8s} measure    {json.dumps(res[r]["measure"])}', flush=True)
            if r == 'new':
                res[r]['core'] = await cdp.js(f"(() => {{ const c = {S}.gfx.core; return {{ errors: c.errors.map((e) => e.code + ': ' + e.message).slice(0, 10), layers: c.layers?.report(), misses: [...{S}.gfx.misses.keys()].slice(0, 20) }}; }})()")
                print('new      core', json.dumps(res[r]['core'])[:1500], flush=True)
        if errs:
            print('page errors:', *[str(e)[:300] for e in errs[:12]], sep='\n  ')
        res['errors'] = [str(e)[:500] for e in errs]
        json.dump(res, open(os.path.join(a.out, 'results.json'), 'w'), indent=1)
        rs = a.renderers.split(',')
        if 'classic' in rs and 'new' in rs:
            pairs = [(s, os.path.join(a.out, f'{s}_classic.png'), os.path.join(a.out, f'{s}_new.png')) for s in scenes if os.path.exists(os.path.join(a.out, f'{s}_classic.png'))]  # (the pictures scene saves its own files)
            for k in range(0, len(pairs), 4):
                sheet(pairs[k:k + 4], os.path.join(a.out, f'sheet_{k // 4 + 1}.png'), f'hangar at {a.quality}')
            print('sheets in', a.out)
    finally:
        if a.keep and not a.attach:
            print(f'KEPT: --attach {cdp_port}:{http_port} (Chrome pid {proc.pid})', flush=True)
            while True:
                await asyncio.sleep(3600)
        if proc:
            proc.kill(); proc.wait()
        if srv:
            srv.shutdown()
        if prof:
            shutil.rmtree(prof, ignore_errors=True)


if __name__ == '__main__':
    asyncio.run(main())
