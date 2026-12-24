#!/usr/bin/env python3
"""Everything a player can reach, in the render core (#642): one warm game, a list of steps, and at every state a picture,
the page's console errors, the core's error events, failed layers, programs first drawn in play (the warm-up ledger), the
stand-in renderer's misses and the owners with drawn meshes no layer covers (by tools/test/parity_layers/). Two runs at a time (tiers, or halves of the states with --only) are fine on the Mac.

  python3 tools/gfx/readiness.py --out DIR [--only name,prefix*] [--tier low] [--size 1280x720] [--root <a copy of the game>]

Out: DIR/<n>_<state>.png , DIR/log.json (every state's record) and a table printed.
The steps are STATES below: page JS run in the page (`S` is window.__sky, `R` the helpers in HELPERS).
"""
import argparse, asyncio, base64, fnmatch, json, os, shutil, subprocess, sys, tempfile, time
import websockets
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'test'))
from smoke import ROOT, free_port, start_server, find_chrome, CDP, Problems  # noqa: E402
from launch import launch  # noqa: E402
import urllib.request  # noqa: E402

HELPERS = r"""window.__rd = (() => {
  const S = window.__sky, R = {};
  R.frames = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r));
    const C = S.gfx.core; if (S.gfx.renderer === 'new' && C.loop) { const f0 = C.stats?.frame ?? 0; for (let i = 0; i < 240 && !C.dead && (C.stats?.frame ?? 0) < f0 + 2; i++) await new Promise((r) => requestAnimationFrame(r)); } return 1; };
  R.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  R.until = async (fn, ms = 60000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { try { if (fn()) return true; } catch { /* */ } await R.sleep(100); } return false; };
  R.closeModals = () => { for (const b of document.querySelectorAll('#modal-root [data-close]')) b.click(); const m = document.getElementById('modal-root'); if (m) { m.style.display = 'none'; m.innerHTML = ''; } };
  /* a flight: the World kept when only the vehicle or mode changes (harness.js's rule) */
  R.fly = async (name, cfg = {}) => {
    R.closeModals(); const d = S.presets.find((p) => p.name === name) || S.presets[0];
    const want = { online: false, mode: 'free', start: 'runway', weather: 'clear', time: 12, realism: 'pilot', location: 'nyc', ...cfg };
    const old = S.F, swap = old && ['location', 'time', 'weather', 'moon'].every((k) => old.cfg[k] === (want[k] ?? old.cfg[k])) && old.cfg.mode === want.mode;
    S.controls.setThrottle(0); S.controls.pedal.gas = 0; S.controls.keys.clear?.();
    if (swap) { Object.assign(old.cfg, want); Object.assign(S.flightCfg, want); S.swapVehicle(d); } else { if (old) S.endFlight(); Object.assign(S.flightCfg, want); S.hangar.load(d); S.startFlight(want); }
    const ok = await R.until(() => S.F && S.F !== old && S.F.t > 0.3 && !S.F.warm, 240000);
    if (!ok) throw new Error('flight did not start: ' + name);
    S.rig.init = false; return S.F.kind;
  };
  /* step the flight in game time (no drawing), then hold it */
  R.step = (s) => { if (S.F) { S.F.paused = false; S.advance(s); } return S.F?.t; };
  R.hold = () => { if (S.F) S.F.paused = true; };
  R.cam = (mode) => { S.rig.set(mode, S.F.ac); S.rig.init = false; };
  /* the camera put at an offset from the vehicle (metres: behind, up, right, in the vehicle's heading), looking at it */
  R.look = (back = 25, up = 6, right = 0, at = null) => { const T = S.THREE, F = S.F, c = S.rig.cam, p = at ? new T.Vector3(...at) : F.ac.x.clone();
    const f = new T.Vector3(0, 0, -1).applyQuaternion(F.ac.q); f.y = 0; if (f.lengthSq() < 1e-6) f.set(0, 0, -1); f.normalize(); const r = new T.Vector3(-f.z, 0, f.x);
    c.position.copy(p).addScaledVector(f, -back).addScaledVector(r, right); c.position.y += up; c.up.set(0, 1, 0); c.lookAt(p); c.updateMatrixWorld(); return 1; };
  R.stream = async (s = 4) => { const F = S.F, cam = S.rig.cam; for (let k = 0; k < s; k++) { for (let i = 0; i < 20; i++) { F.world.update(1 / 60, cam, cam.position.clone().set(0, 0, 0), []); F.world.towns?.update(1 / 60, F.world.t, null, cam.position); F.world.flora?.update?.(cam.position); } F.world.roadGroup?.userData.update?.(cam.position, 1e5, 3000); await R.sleep(700); } return 1; };
  /* what the New page reports */
  R.coreState = () => { const C = S.gfx.core, L = C.layers, jsMB = +((performance.memory?.usedJSHeapSize || 0) / 1e6).toFixed(1); if (S.gfx.renderer !== 'new') { const m = S.renderer.info?.memory; return { jsMB, geometries: m?.geometries, textures: m?.textures }; }
    const rep = L ? L.report() : {}, w = C.loop?.gfx.warmInfo?.(), st = C.stats || {};
    return { errors: C.errors.length, lastErrors: C.errors.slice(-3).map((e) => e.message), failed: Object.entries(rep).filter(([, r]) => r.failed).map(([k, r]) => k + ': ' + r.failed), unwarmed: w?.unwarmed ?? null,
      unwarmedNames: (L?.warmReport?.() || []).slice?.(0, 6) ?? null, dead: C.dead?.message ?? null, failedStart: C.failed, frame: st.frame, draws: st.draws, tris: st.triangles, misses: [...S.gfx.misses].map(([k, n]) => k + ' x' + n).slice(0, 12),
      jsMB, meshMB: st.meshBytes / 1e6, texMB: st.textureBytes / 1e6, drawables: st.drawables, heapMB: st.heapBytes / 1e6, contextLost: st.contextLost }; };
  /* Classic owners with drawn meshes no New layer covers (no render) */
  R.uncovered = async () => { const F = S.F; if (!F || S.gfx.renderer !== 'new') return null; const cam = S.rig.cam;
    const LM = await import(new URL('src/gfx/layers.js', location.href).href);
    const IDS = new Set(LM.layerDefs().map((d) => d.id)), SP = R.SP || (R.SP = (await (await fetch(new URL('tools/test/parity_layers/specs.json', location.href).href, { cache: 'no-store' })).json()).layers);
    const { ownerLabels } = await import(new URL('src/ownerLabels.js', location.href).href);
    const lab = ownerLabels([[F.world, 'world.'], [F, 'F.']]);
    const top = [...F.scene.children.filter((o) => o !== F.world.group), ...F.world.group.children].filter((o) => !o.isLight && !o.isCamera);
    if (R.namedF?.deref() !== F) { R.namedF = new WeakRef(F); /* (a WeakRef: the flight itself kept here held its World alive in the hangar after it, in every memory reading this tool took, readiness 3) */ for (const p of new Set(Object.values(SP).map((v) => v.prep).filter((p) => p && /airportParts|nameBoard/.test(p)))) { try { await (0, eval)(p.replace(/__S/g, 'window.__sky')); } catch { /* */ } } } /* (the preps that only name the airport's unnamed owners) */
    const parts = Object.entries(SP).filter(([, v]) => v.owner).map(([, v]) => ({ owner: v.owner, keep: (0, eval)(v.keep || '(() => false)') }));
    const objs = new Set(); for (const v of Object.values(SP)) if (v.objects) { try { for (const o of (0, eval)(v.objects)(F) || []) o?.traverse((y) => objs.add(y)); } catch { /* */ } }
    const tri = (o) => { const g = o.geometry; if (!g) return 0; const n = g.index ? g.index.count : g.attributes.position?.count || 0, dr = g.drawRange, c = Math.min(n, dr.count === Infinity ? n : dr.count); return (o.isPoints ? c : o.isLine ? c / 2 : c / 3) * (o.isInstancedMesh ? o.count : 1); };
    const vis = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    const out = [];
    for (const o of top) { const name = (lab.get(o) || o.name || 'misc_' + o.type).replace(/\s+/g, '_').slice(0, 40); if (IDS.has(name)) continue; const ps = parts.filter((p) => p.owner === name), left = [];
      const kept = (c) => ps.some((p) => { try { return p.keep(c, F); } catch { return false; } });
      for (const c of (ps.length ? o.children : [o])) { if (ps.length && kept(c)) continue; c.traverse((x) => { if ((x.isMesh || x.isPoints || x.isLine || x.isSprite) && vis(x) && x.layers.test(cam.layers) && !objs.has(x) && (x.isSprite || tri(x) > 0)) left.push(x); }); }
      if (left.length) out.push(name + ' (' + left.length + ' meshes, ' + Math.round(left.reduce((n, x) => n + tri(x), 0)) + ' tris: ' + [...new Set(left.map((x) => (x.name || x.material?.name || x.type).slice(0, 20)))].slice(0, 4).join(', ') + (name.startsWith('misc') ? ' / kids ' + o.children.slice(0, 4).map((c) => c.name || c.type).join(',') + ' / ' + Object.keys(o.userData || {}).slice(0, 3).join(',') : '') + ')'); }
    return out; };
  /* a peer in multiplayer without the network: the game's own receive path (net.js addPlayer, onData), a snapshot each 66 ms beside the player */
  R.peer = async (name = 'Kestrel', dx = 18, dy = 4, dz = 0) => { const net = S.net, { encodeDesign } = await import(new URL('src/design.js', location.href).href), F = S.F;
    net.role = 'host'; net.myId = 1; net.nextId = 3; net.room = { loc: S.flightCfg.location, n: 1 }; net.cfg = { location: net.room.loc }; net.myDesign = encodeDesign(S.hangar.design);
    if (!net.F) net.attach(F); const d = S.presets.find((p) => p.name === name) || S.presets[0];
    const pl = net.addPlayer({ id: 2, name: 'Pip', design: encodeDesign(d), realism: 'pilot', slot: 1, broken: [] }); pl.seen = 1e15;
    const a = F.ac, snap = () => { if (S.F !== F) return clearInterval(R.peerTm); net.onData(['s', 2, performance.now(), a.x.x + dx, a.x.y + dy, a.x.z + dz, a.q.x, a.q.y, a.q.z, a.q.w, a.v.x, a.v.y, a.v.z, 0.7, 0, 0, 0, 0, 1 | 2], null); };
    clearInterval(R.peerTm); R.peerTm = setInterval(snap, 66); snap(); return !!pl.remote; };
  /* a peer held at a place, its snapshots' velocity along the player's heading at a Mach number given by a function (low finish: a peer through Mach 1 with no network) */
  R.peerM = async (name, dx, dy, dz, mach) => { const net = S.net, { encodeDesign } = await import(new URL('src/design.js', location.href).href), F = S.F, T = S.THREE;
    net.role = 'host'; net.myId = 1; net.nextId = 3; net.room = { loc: S.flightCfg.location, n: 1 }; net.cfg = { location: net.room.loc }; net.myDesign = encodeDesign(S.hangar.design);
    if (!net.F) net.attach(F); const d = S.presets.find((p) => p.name === name) || S.presets[0];
    const pl = net.addPlayer({ id: 2, name: 'Pip', design: encodeDesign(d), realism: 'pilot', slot: 1, broken: [] }); pl.seen = 1e15;
    const a = F.ac, f = new T.Vector3(0, 0, -1).applyQuaternion(a.q), x0 = a.x.clone().add(new T.Vector3(dx, dy, dz)), snap = () => { if (S.F !== F) return clearInterval(R.peerTm); const v = f.clone().multiplyScalar(mach() * 340);
      net.onData(['s', 2, performance.now(), x0.x, x0.y, x0.z, a.q.x, a.q.y, a.q.z, a.q.w, v.x, v.y, v.z, 0.9, 0, 0, 0, 0, 1 | 2], null); };
    clearInterval(R.peerTm); R.peerTm = setInterval(snap, 66); snap(); return pl; };
  R.dark = async (src) => { const im = new Image(); im.src = src; await im.decode(); const c = document.createElement('canvas'); c.width = 96; c.height = 54; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 96, 54); const d = x.getImageData(0, 0, 96, 54).data; let s = 0, v = 0, m = 0;
    for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; s += l; v += l * l; m = Math.max(m, l); } const n = d.length / 4; return { mean: +(s / n).toFixed(1), sd: +Math.sqrt(v / n - (s / n) ** 2).toFixed(1), max: m }; };
  return R;
})(); 1"""

# A state: name, js (page JS in both pages, may await; `S`, `R` in scope), optional wait (s after), shot (default true),
# and 'cdp': a list of [method, params] sent to both pages before the js.
NYC = "{ location: 'nyc', time: 12, weather: 'clear' }"
STATES = [
    dict(name='hangar', js="await R.sleep(1500)"),
    dict(name='hangar_vehicles', js="document.getElementById('btn-planes').click(); await R.sleep(6000)"),
    dict(name='hangar_select', js="R.closeModals(); S.hangar.sel = 0; S.hangar.onChange?.(); await R.sleep(800)"),
    dict(name='hangar_sym_place', js="S.hangar.sel = null; S.hangar.onChange?.(); document.querySelector('#cats [data-cat=wing]')?.click(); await R.sleep(600); document.querySelector('#sym-seg [data-sym=\"2\"]')?.click(); await R.sleep(600)"),
    dict(name='hangar_jumbo', js="S.hangar.load(S.presets.find((p) => p.name === 'Jumbo')); await R.sleep(2500)"),
    dict(name='tunnel', js="S.hangar.load(S.presets[0]); S.openTunnel(); await R.until(() => S.tunnel?.ready, 60000); S.tunnel.st.mode = 1; S.tunnel.flow?.setMode?.(1); await R.sleep(2500)"),
    dict(name='tunnel_closed', js="S.tunnel.exit(); await R.until(() => !S.tunnel, 30000); await R.sleep(800)"),
    dict(name='loading_screen', js=f"R.closeModals(); Object.assign(S.flightCfg, {NYC}, {{ online: false, mode: 'free', start: 'runway' }}); S.hangar.load(S.presets[0]); S.startFlight(); await R.sleep(1500)", frames=False),
    dict(name='nyc_runway_chase', js="await R.until(() => S.F && S.F.t > 0.3 && !S.F.warm, 240000); R.cam('chase'); R.step(0.5); R.hold()"),
    dict(name='nyc_cockpit', js="R.cam('cockpit'); R.step(0.3); R.hold()"),
    dict(name='nyc_orbit', js="R.cam('orbit'); R.step(0.3); R.hold()"),
    dict(name='nyc_tower', js="R.cam('tower'); R.step(0.3); R.hold()"),
    dict(name='nyc_flyby', js="R.cam('flyby'); R.step(0.3); R.hold()"),
    dict(name='nyc_takeoff_air', js="R.cam('chase'); S.controls.setThrottle(1); R.step(25); R.hold(); S.controls.setThrottle(0.7)"),
    dict(name='nyc_peer', js="await R.fly('Kestrel', { location: 'nyc', start: 'air' }); R.cam('chase'); await R.peer('Viper', 14, 3, -10); R.step(0.8); R.hold(); await R.sleep(400)"),
    dict(name='nyc_peer_side', js="R.look(10, 3, -34)"),
    dict(name='nyc_pause_menu', js="S.F.paused = false; S.onAction('pause'); await R.sleep(500)"),
    dict(name='nyc_report_shot', js="R.closeModals(); S.F.paused = false; S.onAction('report'); await R.sleep(1500); const im = document.querySelector('#modal-root img'); window.__rdShot = im ? await R.dark(im.src) : 'no picture'; return window.__rdShot"),
    dict(name='nyc_rings', js="R.closeModals(); await R.fly('Kestrel', { location: 'nyc', mode: 'rings', start: 'air' }); R.cam('chase'); R.step(4); R.hold()"),
    dict(name='nyc_rings_look', js="const r = S.F.mission.rings[0], q = S.F.mission.rings[1], c = S.rig.cam; c.position.copy(r.p).addScaledVector(r.n, -90); c.position.y += 12; c.up.set(0, 1, 0); c.lookAt(q.p); c.updateMatrixWorld(); await R.stream(2)"),
    dict(name='nyc_landing_mode', js="await R.fly('Kestrel', { location: 'nyc', mode: 'landing' }); R.cam('chase'); R.step(1); R.hold()"),
    dict(name='nyc_hud_hornet', js="await R.fly('Hornet', { location: 'nyc', start: 'air' }); R.cam('cockpit'); R.step(1); R.hold()"),
    dict(name='nyc_sr71_sonic', js="await R.fly('SR-71 Blackbird', { location: 'nyc', start: 'air' }); R.cam('chase'); S.controls.setThrottle(1); R.step(30); R.hold()"),
    # (readiness 3: a supersonic peer, its snapshots carrying the player's velocity, set to Mach 1.25: net.sonic's vapour, glow and boom)
    dict(name='nyc_peer_sonic', js="const a = S.F.ac, f = new S.THREE.Vector3(0, 0, -1).applyQuaternion(a.q); a.v.copy(f).multiplyScalar(425); await R.peer('SR-71 Blackbird', 40, 6, -30); S.F.paused = false; await R.sleep(1500); R.hold(); const p = S.net.players.get(2).remote; R.look(30, 6, -25, p.ac.x.toArray()); return { mach: +(p.ac.airspeed / 340).toFixed(2), vapour: p.sonic?.vapour?.visible ?? null }"),
    dict(name='nyc_crash_building', js="await R.fly('Kestrel', { location: 'nyc', start: 'air' }); const m = await import(new URL('tools/test/shadercheck.js', location.href).href).catch(() => null); const F = S.F, ac = F.ac, W = F.world; const boxes = W.wallBoxes(0, 0, 3000); let best = null; for (const b of boxes) if (b.y1 - b.y0 > 25 && (!best || Math.hypot(b.x, b.z) < Math.hypot(best.x, best.z))) best = b; window.__rdB = best; const y = (best.y0 + best.y1) / 2, k = Math.max(best.hl, best.hw) + 60; ac.x.set(best.x - k, y, best.z); ac.v.set(90, 0, 0); ac.q.set(0, -Math.SQRT1_2, 0, Math.SQRT1_2); R.cam('chase'); const l0 = ac.stats?.partsLost ?? 0; for (let i = 0; i < 300 && (ac.stats?.partsLost ?? 0) === l0; i++) R.step(1 / 60); R.step(0.6); R.hold(); R.look(-40, 30, 70, [best.x, y, best.z])"),
    dict(name='nyc_crash_end_screen', js="S.F.paused = false; await R.sleep(6000)"),
    dict(name='nyc_damaged_far', js="R.closeModals(); R.hold(); const b = window.__rdB; R.look(0, 0, 0); const c = S.rig.cam; c.position.set(b.x - 1500, (b.y0 + b.y1) / 2 + 150, b.z + 300); c.lookAt(b.x, (b.y0 + b.y1) / 2, b.z); c.updateMatrixWorld(); await R.stream(3)"),
    dict(name='nyc_walker', js="R.closeModals(); await R.fly('Kestrel', { location: 'nyc' }); R.step(1); S.onAction('exit'); await R.until(() => S.F.onFoot && !S.F.blink, 8000); R.step(1.5); R.cam('chase'); R.step(0.4); R.hold()"),
    dict(name='nyc_walker_close', js="R.look(5, 1.5, 2, [S.F.walker.x.x, S.F.walker.x.y + 1, S.F.walker.x.z])"),
    dict(name='nyc_ragdoll', js="const T = S.THREE, w = S.F.walker; S.F.paused = false; w.knock({ v: new T.Vector3(10, 0, 0), y: w.x.y + 1, hop: 2 }, S.F.env, S.F.world); R.step(0.5); R.hold(); R.look(7, 2, 3, [w.x.x, w.x.y + 0.5, w.x.z])"),
    dict(name='nyc_heli_pad', js="await R.fly('Dragonfly', { location: 'nyc' }); R.cam('chase'); R.step(0.5); R.hold()"),
    dict(name='nyc_heli_up', js="S.controls.setThrottle(1); R.step(4); R.hold()"),
    dict(name='nyc_rocket_pad', js="await R.fly('Rocket', { location: 'nyc' }); R.cam('chase'); R.step(0.5); R.hold()"),
    dict(name='nyc_rocket_launch', js="S.controls.setThrottle(1); R.step(8); R.hold()"),
    dict(name='nyc_rocket_space', js="const ac = S.F.ac; ac.x.y = 60000; ac.v.set(0, 800, 0); R.step(0.2); R.hold(); R.look(40, 5, 10)"),
    dict(name='nyc_rocket_orbit_down', js="const c = S.rig.cam, ac = S.F.ac; c.position.set(ac.x.x, 200000, ac.x.z + 1); c.lookAt(ac.x.x, 0, ac.x.z); c.updateMatrixWorld()"),
    dict(name='nyc_car', js="await R.fly('Dune Buggy', { location: 'nyc' }); R.cam('chase'); S.controls.pedal.gas = 1; R.step(3); R.hold()"),
    dict(name='nyc_bike', js="await R.fly('Dirt Bike', { location: 'nyc' }); R.cam('chase'); S.controls.keys.add('w'); R.step(3); R.hold(); S.controls.keys.clear?.()"),
    dict(name='nyc_boat', js="await R.fly('Speedboat', { location: 'nyc' }); R.cam('chase'); S.controls.pedal.gas = 1; R.step(5); R.hold()"),
    dict(name='nyc_resize_portrait', cdp=[['Emulation.setDeviceMetricsOverride', {'width': 720, 'height': 1280, 'deviceScaleFactor': 1, 'mobile': False}]], js="dispatchEvent(new Event('resize')); await R.sleep(800)"),
    dict(name='nyc_resize_back', cdp=[['Emulation.clearDeviceMetricsOverride', {}]], js="dispatchEvent(new Event('resize')); await R.sleep(800)"),
    dict(name='nyc_res_half', js="S.settings.resolution = '0.5'; S.applyQuality(); await R.sleep(800)"),
    dict(name='nyc_hidden_shown', js="S.F.paused = false; Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); await R.sleep(1500); const r = { paused: S.F.paused, menu: document.querySelector('#modal-root h2')?.textContent ?? null }; delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); await R.sleep(500); return r"),
    dict(name='nyc_after_shown', js="S.settings.resolution = '1'; S.applyQuality(); R.closeModals(); S.F.paused = false; await R.sleep(1200); return { frame: S.gfx.core.stats?.frame }"),
    dict(name='nyc_night_runway', js="await R.fly('Kestrel', { location: 'nyc', time: 22 }); R.cam('chase'); R.step(0.5); R.hold()"),
    dict(name='nyc_night_city', js="S.controls.setThrottle(1); R.step(30); R.hold(); R.look(60, 25, 0)"),
    dict(name='nyc_dusk', js="await R.fly('Kestrel', { location: 'nyc', time: 18.6, start: 'air' }); R.cam('chase'); R.step(0.5); R.hold()"),
    dict(name='nyc_storm', js="await R.fly('Kestrel', { location: 'nyc', time: 14, weather: 'storm', start: 'air' }); R.cam('chase'); R.step(2); R.hold()"),
    dict(name='nyc_fog', js="await R.fly('Kestrel', { location: 'nyc', time: 12, weather: 'fog', start: 'air' }); R.cam('chase'); R.step(1); R.hold()"),
    dict(name='lau_snow', js="await R.fly('Kestrel', { location: 'lauterbrunnen', time: 12, weather: 'snow' }); R.cam('chase'); R.step(1); R.hold()"),
    dict(name='lau_falls_air', js="await R.fly('Kestrel', { location: 'lauterbrunnen', time: 12, weather: 'clear', start: 'air' }); R.cam('chase'); R.step(1); R.hold()"),
    dict(name='islands_seaplane', js="await R.fly('Albatross', { location: 'islands', time: 12, weather: 'cloudy', start: 'water' }); R.cam('chase'); S.controls.setThrottle(1); R.step(4); R.hold()"),
    dict(name='islands_jetski_waterpark', js="await R.fly('Jet Ski', { location: 'islands', time: 12, weather: 'cloudy', boatStart: 'waterpark' }); R.cam('chase'); S.controls.pedal.gas = 1; R.step(3); R.hold()"),
    dict(name='islands_overcast_rain', js="await R.fly('Kestrel', { location: 'islands', time: 9, weather: 'rain', start: 'air' }); R.cam('chase'); R.step(1); R.hold()"),
    dict(name='canyon_evel', js="await R.fly('Dirt Bike', { location: 'canyon', time: 12, weather: 'clear', landStart: 'evel' }); R.cam('chase'); R.step(0.5); R.hold()"),
    dict(name='canyon_sunrise_air', js="await R.fly('Kestrel', { location: 'canyon', time: 6.3, weather: 'clear', start: 'air' }); R.cam('chase'); R.step(1); R.hold()"),
    dict(name='canyon_newmoon_night', js="await R.fly('Kestrel', { location: 'canyon', time: 1, weather: 'clear', moon: 'full', start: 'air' }); R.cam('chase'); R.step(1); R.hold(); R.look(30, 2, 0)"),
    dict(name='crash_pieces', js="await R.fly('Kestrel', { location: 'islands', time: 12, weather: 'clear', start: 'runway' }); R.cam('chase'); const a = S.F.ac; a.x.y += 3; a.q.multiply(new S.THREE.Quaternion().setFromAxisAngle(new S.THREE.Vector3(0, 0, 1), 0.5)); a.v.set(0, -13, 0).add(a.forward.multiplyScalar(14)); R.step(2.5); R.hold(); R.look(7, 4, 9); return { lost: a.parts.filter((p) => !p.alive).length }"),
    dict(name='trees_fresh', js="await R.fly('Kestrel', { location: 'nyc', time: 12, weather: 'clear', start: 'air' }); R.hold(); const c = S.rig.cam; c.position.set(-2500, 260, 9000); c.up.set(0, 1, 0); c.lookAt(-2500, 0, 7600); c.updateMatrixWorld(); await R.stream(3)"),
    dict(name='trees_after_restart', js="S.restartFlight(); await R.until(() => S.F && S.F.t > 0.3 && !S.F.warm, 240000); R.hold(); const c = S.rig.cam; c.position.set(-2500, 260, 9000); c.up.set(0, 1, 0); c.lookAt(-2500, 0, 7600); c.updateMatrixWorld(); await R.stream(3)"),
    dict(name='viper_smoke', js="await R.fly('Viper', { location: 'nyc', time: 12, weather: 'clear', start: 'air' }); R.cam('chase'); S.F.ac.smokeOn = true; S.F.paused = false; await R.sleep(3000); R.hold(); R.look(30, 6, 14)"),
    # (low finish: the airshow smoke in game time, not wall time, so both pages fly the same: from the chase camera and from the side)
    dict(name='smoke_chase', js="await R.fly('Viper', { location: 'nyc', time: 12, weather: 'clear', start: 'air' }); R.cam('chase'); S.F.ac.smokeOn = true; R.step(6); R.hold(); R.look(40, 8, 0); return { live: S.F.effects.smoke.gpu ? S.F.effects.smoke.spawns : S.F.effects.smoke.n }"),
    dict(name='smoke_side', js="R.look(10, 3, -60); return 1"),
    # (low finish: a peer taken through Mach 1 by the game's own receive path: 0.9 for 1.5 s arms its boom, then 1.03: the cone, then the rings)
    dict(name='peer_sonic_cone', js="await R.fly('Kestrel', { location: 'nyc', time: 12, weather: 'clear', start: 'runway' }); R.cam('chase'); let m = 0.9; const pl = await R.peerM('SR-71 Blackbird', 8, 14, -70, () => m); S.F.paused = false; await R.sleep(1500); m = 1.03; await R.sleep(450); const p = pl.remote, X = p.sonic; return { mach: +p.ac.mach.toFixed(2), vapour: X.vapour.visible, vI: +X.vapourI.toFixed(2), rings: X.rings.length }", frames=False),
    dict(name='peer_sonic_side', js="const X = S.net.players.get(2).remote.sonic, p = S.net.players.get(2).remote; R.hold(); R.look(0, 4, 40, p.ac.x.toArray()); return { vapour: X.vapour.visible, vI: +X.vapourI.toFixed(2), rings: X.rings.length }"),
    dict(name='night_pool_probe', js="await R.fly('Kestrel', { location: 'nyc', time: 22 }); R.cam('chase'); R.step(0.5); R.hold(); const F = S.F, a = F.ac.x, sp = F.nav?.spot, L = S.gfx.core.layers?.live?.get('F.nav')?.ctx?.L; const t = new S.THREE.Vector3(); sp?.target?.getWorldPosition(t); return { acY: +a.y.toFixed(2), heightAt: +F.world.heightAt(a.x, a.z).toFixed(2), groundAt: +(F.world.groundAt(a.x, a.z)?.h ?? NaN).toFixed(2), heightAhead: +F.world.heightAt(t.x, t.z).toFixed(2), groundAhead: +(F.world.groundAt(t.x, t.z)?.h ?? NaN).toFixed(2), spotI: sp?.intensity, spotY: sp ? +sp.getWorldPosition(new S.THREE.Vector3()).y.toFixed(2) : null, targetY: +t.y.toFixed(2), poolVis: L?.pool?.vis ?? null }"),
    dict(name='nyc_bridge', js="await R.fly('Kestrel', { location: 'nyc', time: 12, weather: 'clear', start: 'air' }); R.hold(); const LM = S.F.world.towns.landmarks, b = LM.D.osm.bridges.find((x) => x.name === 'Brooklyn Bridge'), cx = (b.a[0] + b.b[0]) / 2, cz = (b.a[1] + b.b[1]) / 2, dx = b.b[0] - b.a[0], dz = b.b[1] - b.a[1], L = Math.hypot(dx, dz), c = S.rig.cam; c.position.set(cx - dz / L * 700, 160, cz + dx / L * 700); c.up.set(0, 1, 0); c.lookAt(cx, 40, cz); c.updateMatrixWorld(); await R.stream(3); return { names: LM.group.children.filter((o) => /^bridge/.test(o.name)).length }"),
    dict(name='nyc_bridge_close', js="const LM = S.F.world.towns.landmarks, b = LM.D.osm.bridges.find((x) => x.name === 'Brooklyn Bridge'), cx = (b.a[0] + b.b[0]) / 2, cz = (b.a[1] + b.b[1]) / 2, dx = b.b[0] - b.a[0], dz = b.b[1] - b.a[1], L = Math.hypot(dx, dz), c = S.rig.cam; c.position.set(cx - dz / L * 160 + dx / L * 200, 70, cz + dx / L * 160 + dz / L * 200); c.up.set(0, 1, 0); c.lookAt(cx, 50, cz); c.updateMatrixWorld(); await R.stream(1)"),
    dict(name='patches_probe', js="await R.fly('Kestrel', { location: 'nyc', time: 12, weather: 'clear', start: 'air' }); R.hold(); const c = S.rig.cam; c.position.set(-2500, 260, 9000); c.up.set(0, 1, 0); c.lookAt(-2500, 0, 7600); c.updateMatrixWorld(); await R.stream(4)"),
    dict(name='patches_no_water', js="const L = S.gfx.core.layers; if (L) L.show('world.water', false); else S.F.world.water && (S.F.world.water.visible = false); await R.sleep(300)"),
    dict(name='patches_no_layout', js="const L = S.gfx.core.layers; if (L) { L.show('world.water', true); L.show('world.layout.group', false); } await R.sleep(300)"),
    dict(name='layout_fresh', js="await R.fly('Kestrel', { location: 'nyc', time: 13, weather: 'clear', start: 'air' }); R.hold(); const c = S.rig.cam; c.position.set(-2500, 260, 9000); c.up.set(0, 1, 0); c.lookAt(-2500, 0, 7600); c.updateMatrixWorld(); await R.stream(4); const Lc = S.gfx.core.layers?.live?.get('world.layout.group')?.ctx, LY = S.F.world.layout; const ch = [...LY.chunks.values()]; return { chunks: ch.length, fine: ch.filter((c) => c.shown === 'fine').length, coarse: ch.filter((c) => c.shown === 'coarse').length, other: [...new Set(ch.map((c) => String(c.shown)))].join(','), fineNoData: ch.filter((c) => c.shown === 'fine' && !c.d?.fine).length, coarseNoData: ch.filter((c) => c.shown === 'coarse' && !c.d?.coarse).length, blocks: LY.blocks.size, sinkFine: Lc?.S?.fine?.size ?? null, sinkBlocks: Lc?.S?.blocks?.size ?? null, sinkIsLayer: LY.sink === Lc?.S, dirty: LY.blocksDirty.size, missing: [...LY.blocks.values()].filter((B) => !Lc?.S?.blocks?.has(B)).map((B) => B.k + ':' + B.cs.size + ':' + [...B.cs].filter((c) => c.d?.coarse).length) }"),
    dict(name='layout_restart', js="S.restartFlight(); await R.until(() => S.F && S.F.t > 0.3 && !S.F.warm, 240000); R.hold(); const c = S.rig.cam; c.position.set(-2500, 260, 9000); c.up.set(0, 1, 0); c.lookAt(-2500, 0, 7600); c.updateMatrixWorld(); await R.stream(4); const Lc = S.gfx.core.layers?.live?.get('world.layout.group')?.ctx, LY = S.F.world.layout; const ch = [...LY.chunks.values()]; return { chunks: ch.length, fine: ch.filter((c) => c.shown === 'fine').length, coarse: ch.filter((c) => c.shown === 'coarse').length, other: [...new Set(ch.map((c) => String(c.shown)))].join(','), fineNoData: ch.filter((c) => c.shown === 'fine' && !c.d?.fine).length, coarseNoData: ch.filter((c) => c.shown === 'coarse' && !c.d?.coarse).length, blocks: LY.blocks.size, sinkFine: Lc?.S?.fine?.size ?? null, sinkBlocks: Lc?.S?.blocks?.size ?? null, sinkIsLayer: LY.sink === Lc?.S, dirty: LY.blocksDirty.size, missing: [...LY.blocks.values()].filter((B) => !Lc?.S?.blocks?.has(B)).map((B) => B.k + ':' + B.cs.size + ':' + [...B.cs].filter((c) => c.d?.coarse).length) }"),
    # (the parked planes: from close by, then from further, zoomed in on; the traffic's plane and helicopter just past where each is drawn simplified, airWater.js TRAFFIC_LV)
    dict(name='parked_near', js="await R.fly('Kestrel', { location: 'islands', time: 12, weather: 'clear', start: 'runway' }); const W = S.F.world; await R.until(() => W.parked?.objects?.length, 60000); await R.sleep(2000); R.hold(); const a = W.parked.objects[0].at, c = S.rig.cam; c.position.set(a[12] + 22, a[13] + 9, a[14] + 22); c.up.set(0, 1, 0); c.lookAt(a[12], a[13] + 1, a[14]); c.updateMatrixWorld()"),
    dict(name='parked_mid', js="const a = S.F.world.parked.objects[0].at, c = S.rig.cam; c.position.set(a[12] + 90, a[13] + 25, a[14] + 90); c.fov = 18; c.updateProjectionMatrix(); c.lookAt(a[12], a[13] + 1, a[14]); c.updateMatrixWorld()"),
    dict(name='traffic_plane', js="const p = S.F.traffic.pattern.pos, c = S.rig.cam; c.position.set(p.x + 40, p.y + 12, p.z + 40); c.fov = 30; c.updateProjectionMatrix(); c.lookAt(p.x, p.y, p.z); c.updateMatrixWorld()"),
    dict(name='traffic_heli', js="const p = S.F.traffic.heli.pos, c = S.rig.cam; c.position.set(p.x + 14, p.y + 55, p.z + 10); c.lookAt(p.x, p.y, p.z); c.updateMatrixWorld()"),
    dict(name='mem_nyc1', js="await R.fly('Kestrel', { location: 'nyc', time: 12, weather: 'clear', start: 'air' }); await R.sleep(3000)"),
    dict(name='mem_hangar1', js="S.endFlight(); await R.until(() => !S.F && document.getElementById('hangar-ui').style.display === '', 30000); await R.sleep(3000); try { window.gc?.(); } catch { /* */ }"),
    dict(name='mem_islands', js="await R.fly('Kestrel', { location: 'islands', time: 12, weather: 'clear', start: 'air' }); await R.sleep(3000)"),
    dict(name='mem_hangar2', js="S.endFlight(); await R.until(() => !S.F && document.getElementById('hangar-ui').style.display === '', 30000); await R.sleep(3000); try { window.gc?.(); } catch { /* */ }"),
    dict(name='mem_nyc2', js="await R.fly('Kestrel', { location: 'nyc', time: 12, weather: 'clear', start: 'air' }); await R.sleep(3000)"),
    dict(name='mem_hangar3', js="S.endFlight(); await R.until(() => !S.F && document.getElementById('hangar-ui').style.display === '', 30000); await R.sleep(3000); try { window.gc?.(); } catch { /* */ }"),
    dict(name='mem_canyon', js="await R.fly('Kestrel', { location: 'canyon', time: 12, weather: 'clear', start: 'air' }); await R.sleep(3000)"),
    dict(name='mem_hangar4', js="S.endFlight(); await R.until(() => !S.F && document.getElementById('hangar-ui').style.display === '', 30000); await R.sleep(3000); try { window.gc?.(); } catch { /* */ }"),
    dict(name='back_to_hangar', js="S.endFlight(); await R.until(() => !S.F && document.getElementById('hangar-ui').style.display === '', 30000); await R.sleep(1500)"),
]


def chrome(size, profile):
    port = free_port()
    args = [find_chrome(), '--headless=new', f'--remote-debugging-port={port}', f'--user-data-dir={profile}', '--no-first-run', '--no-default-browser-check',
            '--autoplay-policy=no-user-gesture-required', '--mute-audio', f'--window-size={size}', '--hide-scrollbars', '--enable-precise-memory-info', '--js-flags=--expose-gc', 'about:blank']
    proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(100):
        try:
            tabs = json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json', timeout=1))
            pages = [t for t in tabs if t.get('type') == 'page']
            if pages: return proc, pages[0]['webSocketDebuggerUrl']
        except Exception: pass
        time.sleep(0.2)
    raise SystemExit('Chrome did not start')


class Page:
    def __init__(self, name, ws, origin):
        self.name, self.cdp, self.problems = name, CDP(ws), Problems(origin)
        self.cdp.handlers.append(self.problems.on)

    async def boot(self, origin, tier):
        for m in ('Runtime.enable', 'Log.enable', 'Network.enable', 'Page.enable'): await self.cdp.send(m)
        await launch(self.cdp, origin, tier)
        await self.cdp.wait_for("window.__sky && window.__sky.hangar && window.__sky.presets.length", 120, 'boot')
        await self.cdp.wait_for("!document.getElementById('splash')", 60, 'splash')
        got = await self.cdp.js('window.__sky.gfx.renderer')
        if got != self.name: raise SystemExit(f'the {self.name} page runs {got}: {await self.cdp.js("JSON.stringify(window.__sky.gfx.choice)")}')
        await self.cdp.js(HELPERS)

    async def run(self, st):
        for m, p in st.get('cdp', []): await self.cdp.send(m, **p)
        if st.get('pre_wait'): await asyncio.sleep(st['pre_wait'])
        t0 = time.time(); val = err = None
        try:
            val = await self.cdp.js(f"(async () => {{ const S = window.__sky, R = window.__rd; {st['js']} }})()", timeout=st.get('timeout', 300))
        except Exception as e:
            err = str(e)[:300]
        for m, p in st.get('post_cdp', []): await self.cdp.send(m, **p)
        if st.get('frames', True):
            try: await self.cdp.js("window.__rd.frames(6)", timeout=60)
            except Exception as e: err = (err or '') + ' frames: ' + str(e)[:100]
        shot = (await self.cdp.send('Page.captureScreenshot', format='png'))['data']
        core = unc = None
        try:
            core = await self.cdp.js("window.__rd.coreState()", timeout=30)
            unc = await self.cdp.js("window.__rd.uncovered()", timeout=60)
        except Exception as e:
            err = (err or '') + ' state: ' + str(e)[:100]
        return dict(value=val, error=err, s=round(time.time() - t0, 1), core=core, uncovered=unc, problems=self.problems.take()), base64.b64decode(shot)


async def main(a):
    os.makedirs(a.out, exist_ok=True)
    subprocess.run([sys.executable, os.path.join(ROOT, 'tools/test/parity_specs.py')], check=True, stdout=subprocess.DEVNULL)
    if a.root: import smoke; smoke.ROOT = os.path.abspath(a.root)  # (another copy of the game: main's, the before)
    port = free_port(); srv = start_server(port); origin = f'http://127.0.0.1:{port}'
    procs, profiles, log = [], [], []
    want = a.only.split(',') if a.only else None
    try:
        pages = []
        for name in ('new',):
            prof = tempfile.mkdtemp(prefix=f'skyrd-{name}-'); profiles.append(prof)
            proc, ws_url = chrome(a.size.replace('x', ','), prof); procs.append(proc)
            ws = await websockets.connect(ws_url, max_size=None, ping_interval=None)
            pages.append(Page(name, ws, origin))
        await asyncio.gather(*(p.boot(origin, a.tier) for p in pages))
        print(f'booted ({a.tier})', flush=True)
        for i, st in enumerate(STATES):
            if want and not any(fnmatch.fnmatch(st['name'], w) for w in want) and not st.get('always'): continue
            rb, sb = await pages[0].run(st)
            path = os.path.join(a.out, f"{i:02d}_{st['name']}.png"); open(path, 'wb').write(sb)
            rec = dict(state=st['name'], picture=path, new=rb); log.append(rec)
            c = rb.get('core') or {}
            print(f"{st['name']:26} {rb['s']:5}s {'ERR ' + rb['error'] if rb['error'] else ''} {len(rb['problems'])}p "
                  f"coreErr {c.get('errors')} failed {len(c.get('failed') or [])} unwarmed {c.get('unwarmed')} draws {c.get('draws')} dead {c.get('dead')} | val {json.dumps(rb['value'])[:60]}", flush=True)
            if rb.get('uncovered'): print('    uncovered in New: ' + '; '.join(rb['uncovered'])[:600], flush=True)
            for p in rb['problems'][:4]: print('    problem: ' + p[:200], flush=True)
            json.dump(log, open(os.path.join(a.out, 'log.json'), 'w'), indent=1)
    finally:
        for p in procs: p.kill()
        srv.shutdown()
        for d in profiles: shutil.rmtree(d, ignore_errors=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', required=True); ap.add_argument('--only', default=''); ap.add_argument('--tier', default='low'); ap.add_argument('--size', default='1280x720'); ap.add_argument('--root', default='', help='serve another copy of the game (e.g. main\'s: the before)')
    asyncio.run(main(ap.parse_args()))
