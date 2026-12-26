// Job 1: the hangar (no map). Run by tools/test/jobs.py (see harness.js for T). jobs.py boots the page first.
//   audio: init        the AudioContext starts; the clips decode in the background meanwhile (the only job with audio)
//   modal: Settings, modal: How to play    each window opens (the right one) and closes
//   screenshot: hangar the hangar settled, then a screenshot (<job>-hangar.png)
//   wind tunnel: Kestrel, wind tunnel: Dragonfly (a plane and a helicopter): opens; 5 frames drawn with the smoke on
//                      (colour) while the angle sweep starts, the rest of the sweep stepped (no drawing) to the end;
//                      5 frames drawn on the free pivot, 3 s more stepped: it swings; no shader compiled while it ran;
//                      (the tunnel's own ms per drawn frame: logged, no verdict); closes; GPU memory back
//                      to the hangar's (geometries and textures no higher than before it opened)
//   held move:         a held Move step (hangar.js moveParts, #530) moves the wing's built meshes, no rebuild, nothing
//                      uploaded; on release one rebuild spread over frames (rebuildSliced) puts the wing where the held
//                      steps showed it, byte for byte what a full rebuild makes (meshes, solver results); undone after.
//                      "Nothing uploaded" counts what the vehicle's own layer sends the core (vehicleSent): not
//                      the page's other GPU work that can land in the same frames on a slow machine (#717: the frame-rate
//                      governor's resolution step re-bakes the hangar's lighting, 6 MB of PMREM targets)
//   audio: every clip decodes   every clip in assets/sfx/index.json decoded (waited on the loader's own flag)
// (The tunnel's lift curves and forces, every stock vehicle: the Node suite tunnelcheck.)
import { settle as hangarSettled, sweepStepped, pivotStepped } from '../tunnelcheck.js';

const TUNNEL = ['Kestrel', 'Dragonfly'];

export async function run(T) {
  const S = T.S;

  // (served as the site's service worker serves it: COOP/COEP, sw.js; the test server sends them itself, smoke.py)
  await T.step('cross-origin isolated (SharedArrayBuffer)', async () => {
    const ok = !!self.crossOriginIsolated && typeof SharedArrayBuffer === 'function';
    T.check('the page is cross-origin isolated', ok, ok ? '' : `crossOriginIsolated ${self.crossOriginIsolated}, SharedArrayBuffer ${typeof SharedArrayBuffer}`);
  });
  await T.step('audio: init', async () => {
    S.audio.init();
    if (S.audio.ctx?.state === 'suspended') S.audio.ctx.resume();
    await T.until(() => S.audio.ctx?.state === 'running', { what: 'the AudioContext to run', timeout: 30 });
    return `AudioContext running at ${S.audio.ctx.sampleRate} Hz (the clips decode meanwhile: checked last)`;
  });

  for (const [button, title] of [['#btn-settings', 'Settings'], ['#btn-help', 'How to play']]) {
    await T.step(`modal: ${title}`, async () => {
      const root = document.getElementById('modal-root');
      document.querySelector(button).click();
      await T.until(() => root.style.display === 'block', { what: `the ${title} window to open`, timeout: 30 });
      const h2 = root.querySelector('h2')?.textContent;
      T.check(`the ${title} window opens`, h2 === title, `heading ${JSON.stringify(h2)}`);
      root.querySelector('[data-close]').click();
      await T.until(() => root.style.display === 'none', { what: `the ${title} window to close`, timeout: 30 });
    });
  }

  await T.step('screenshot: hangar', async () => {
    const m = await hangarSettled();
    await T.shot('hangar');
    return `${m.drawables} drawables, meshes ${m.meshMB} MB, textures ${m.texMB} MB`;
  });

  await T.step('held move: the meshes glide, one rebuild on release', () => heldMove(T));

  for (const name of TUNNEL) await T.step(`wind tunnel: ${name}`, () => tunnel(T, name));

  await T.step('audio: every clip decodes', async () => {
    const names = Object.keys(await (await fetch('/assets/sfx/index.json')).json());
    await T.until(() => S.audio.samplesLoading === false, { what: 'the clips to finish decoding', timeout: 240 });
    const missing = names.filter((n) => !(n in S.audio.buffers));
    T.check(`all ${names.length} clips decoded`, !missing.length, missing.length ? `${missing.length} did not: ${missing.slice(0, 12).join(', ')}` : '');
    return `${names.length - missing.length}/${names.length} clips`;
  });
}

export async function heldMove(T) {
  const h = T.S.hangar, THREE = T.S.THREE, parts = h.design.parts, i = parts.findIndex((p) => /^w_/.test(p.id));
  if (i < 0) { T.check('the vehicle has a wing to move', false, h.design.name); return; }
  const placed = () => { const B = h.built, m = new THREE.Matrix4(); B.at(B.tops[i], m); return m; }, inWorld = () => new THREE.Vector3().setFromMatrixPosition(placed().premultiply(h.built.root.matrixWorld));
  await T.until(() => h.built?.tops[i] >= 0, { what: 'the vehicle built', timeout: 60 });
  // (what its layer sends as it is made would count as sent while held)
  await T.until(() => { const n = T.S.gfx.core.layers.live.get('hangar.designGroup')?.ctx.veh?.now; return !!n && n.built === h.built && n.counts.uploads > 0; }, { what: 'the vehicle drawn', timeout: 120 });
  let info = null; const kinds = [], was = h.onRebuilt; h.onRebuilt = (ms, kind, inf) => { kinds.push(kind); if (inf) info = inf; was(ms, kind, inf); };
  const p0 = [...parts[i].pos], B0 = h.built, w0 = inWorld();
  const U = vehicleSent(T.S); let R = null;
  try {
    h.sel = i; h.holding = true;
    for (let k = 1; k <= 3; k++) { h.setPosVec(p0.map((x, n) => (n === 1 ? x + 0.05 * k : x)), k === 1); await T.frames(1); }
    U.stop();
    const held = [...kinds], w1 = inWorld(), up = U.r;
    T.check('held steps move the meshes, no rebuild', held.length === 3 && held.every((k) => k === 'move'), held.join(','));
    T.check('the wing moved up 15 cm as it was held', Math.abs(w1.y - w0.y - 0.15) < 1e-4 && Math.hypot(w1.x - w0.x, w1.z - w0.z) < 1e-4, `moved ${w1.clone().sub(w0).toArray().map((v) => v.toFixed(4))}`);
    T.check('nothing of the vehicle sent again while held', up.frames > 0 && up.mesh === 0 && up.tex < 32768 * up.frames, `${up.mesh} bytes of its meshes, ${up.tex} of its table of part places, over ${up.frames} frames`);
    const mHeld = placed(); // (in the vehicle's frame: the rebuild sets it on the floor again)
    h.holding = false; R = vehicleSent(T.S);
    await T.until(() => kinds.includes('sliced') && !h.job, { what: 'the sliced rebuild after the release', timeout: 60 });
    const d = placed().elements.reduce((m, v, k) => Math.max(m, Math.abs(v - mHeld.elements[k])), 0);
    T.check('the rebuild puts the wing where the held steps showed it', h.built !== B0 && d < 1e-4, `max matrix difference ${d.toExponential(2)}`);
    const frames = info?.frames ?? 0;
    T.check('the rebuild after the release is spread over frames', kinds.filter((k) => k === 'sliced').length === 1 && !kinds.includes('full') && frames > 2, `${kinds.join(',')}, ${frames} frames`);
    // the sliced build is the synchronous one to the last bit: every mesh's geometry, place and material, and the solver's numbers
    await T.frames(2); R.stop(); T.check('the rebuild does make meshes (the count above works)', R.r.mesh > 1e5, `${(R.r.mesh / 1048576).toFixed(1)} MB`); const A = buildHash(h.built), sA = JSON.stringify(h.stats);
    h.lastRebuild = -1e9; h.rebuild({ full: true }); await T.frames(2); const B = buildHash(h.built), sB = JSON.stringify(h.stats);
    T.check('the sliced rebuild matches a full rebuild byte for byte', A.hash === B.hash && A.meshes === B.meshes, `sliced ${A.hash} (${A.meshes} meshes, ${A.mb} MB) vs full ${B.hash} (${B.meshes}, ${B.mb} MB)`);
    T.check("the solver's results match", sA === sB, '');
    return `${held.length} moves, then ${kinds.slice(held.length).join(',')} (sliced over ${frames} frames, longest piece ${info?.slice_max?.toFixed(0)} ms)`;
  } finally { U.stop(); R?.stop(); h.onRebuilt = was; h.holding = false; h.lastRebuild = -1e9; h.undo(); } // (a full rebuild now: none left pending)
}

// What the vehicle's own layer sent the core while a part is held (Layers.sentReport, counted a layer): its meshes and
// textures. Only its own: on a slow machine other things land in the same frames (#717: the frame-rate governor's
// resolution step re-bakes the hangar's lighting; the selection box's corners follow the part every frame)
function vehicleSent(S) {
  const c = S.gfx.core, now = () => { const n = c.layers.sentReport()['hangar.designGroup']; return [n.meshBytes, n.texBytes]; }, [m0, t0] = now(), f0 = c.stats.frame; let end = null;
  return { stop() { if (!end) { const [m, t] = now(); end = { mesh: m - m0, tex: t - t0, frames: c.stats.frame - f0 }; } }, get r() { return end; } };
}

// a hash of what a build made: every list it's drawn from (its corners, its paint, its runs), where each piece is at rest, the pieces that draw by
// themselves and its people's shapes (not what the hangar moves every frame: the controls being checked, people's bones, the live panels' needles)
function buildHash(B) {
  let h = 0x811c9dc5 >>> 0, meshes = 0, bytes = 0; const mix = (x) => { h = Math.imul(h ^ x, 16777619) >>> 0; }, str = (t) => { for (let k = 0; k < t.length; k++) mix(t.charCodeAt(k)); };
  const all = (a) => { bytes += a.byteLength; const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i + 3 < u.length; i += 4) mix(u[i] | (u[i + 1] << 8) | (u[i + 2] << 16) | (u[i + 3] << 24)); };
  const mesh = (g, m, live = false) => { meshes++; for (const k of Object.keys(g.attributes).sort()) { str(k); if (!live || k !== 'position') all(g.attributes[k].array); } if (g.index) all(g.index.array); str(m.type + '|' + m.name); if (m.color) all(Float32Array.of(m.color.r, m.color.g, m.color.b)); };
  for (const b of B.batch.batches) { mesh(b.geometry, b.material); for (const r of b.ranges()) all(Int32Array.of(r.part, r.vs, r.vc, r.is, r.ic)); } all(B.at);
  const solid = B.solidOf(); for (const q of B.solos) { const { P, ix } = solid(q.node), m = q.paint >= 0 ? B.material(q.paint) : q.mesh.material; /* (a head-up display's its own) */ meshes++; if (q.what !== 5 /* (solo.js LIVE) */) all(P); if (ix) all(ix); str(m.type + '|' + m.name); all(Float32Array.from(q.colour || [])); mix(q.what); mix(q.node); mix(q.part); }
  for (const c of B.crew) c.root.traverse((o) => { if (o.isMesh) mesh(o.geometry, o.material); });
  return { hash: h.toString(16), meshes, mb: +(bytes / 1048576).toFixed(1) };
}

// the geometries and textures a scene draws with that another scene doesn't (the tunnel's own, not the hangar's it shares)
function tunnelOwn(scene, other) {
  const collect = (root) => { const out = new Set(); root?.traverse((o) => {
    if (o.geometry) out.add(o.geometry);
    if (o.skeleton?.boneTexture) out.add(o.skeleton.boneTexture);
    for (const m of [].concat(o.material || [])) if (m) for (const v of Object.values(m)) { if (v?.isTexture) out.add(v); else if (Array.isArray(v)) v.forEach((x) => x?.isTexture && out.add(x)); }
    for (const m of [].concat(o.material || [])) for (const v of [...Object.values(m?.uniforms || {}), ...Object.values(m?.userData?.U || {})]) if (v?.value?.isTexture) out.add(v.value);
  }); return out; }; // (as main.js collectGpu, which the tunnel's dispose frees by; not the scene's environment, a render target it frees itself)
  const keep = collect(other), own = collect(scene); for (const r of keep) own.delete(r); return own;
}

async function tunnel(T, name) {
  const S = T.S, d = S.presets.find((p) => p.name === name);
  if (!d) throw new Error(`no stock vehicle named ${name}`);
  S.hangar.load(d);
  const mem0 = await hangarSettled(), tc0 = T.counters();
  S.openTunnel();
  try {
    await T.until(() => S.tunnel?.ready, { what: 'the tunnel to open', timeout: 120 });
    const t = S.tunnel;
    // the smoke in colour and the sweep started: a few frames drawn like that (the smoke's shaders), the rest stepped
    t.st.mode = 1; t.flow.setMode(1); t.startSweep();
    await T.frames(5, { what: 'the tunnel sweeping with the smoke on' });
    const sw = sweepStepped(t);
    T.check('the angle sweep runs to the end', sw.done && sw.aoa >= 35 - 1e-6 && sw.from <= -9 && sw.to >= 34 && sw.points >= 60 && sw.finite,
      `${sw.points} points of the lift curve from ${sw.from} to ${sw.to} deg, finite ${sw.finite} (${sw.steps} steps)`);
    // the free pivot: nudged, a few frames drawn, then swung on stepped
    t.setPivot(true); t.piv.thd = 0.6; t.piv.psd = 0.4;
    await T.frames(5, { what: 'the tunnel on the free pivot' });
    const pv = pivotStepped(t, 3);
    T.check('it swings on the free pivot', pv.finite && pv.F && pv.moved > 1e-3, `moved ${pv.moved.toFixed(3)} rad in 3 s, finite ${pv.finite && pv.F}`);
    const perf = t.stats4test(), compiles = T.since(tc0).stall;
    T.check('no shader compiled while it ran (a stall)', compiles === 0, compiles ? `${compiles} first drawn with no warm-up` : '');
    // (the tunnel's own work per drawn frame: information, not a verdict. Its smoke retraces to a time budget per frame
    // (tunnelFlow.js update), so neither ms nor lines per frame is a machine-independent count; no timing verdicts)
    if (perf.frames) T.log(`${name}: the tunnel's own work ${perf.cpuMs.toFixed(1)} ms a frame over ${perf.frames} timed frames (${perf.lines} smoke lines)`);
    // what the tunnel holds that the hangar doesn't: each must be disposed when it closes. (Not a before/after count of
    // the renderer's memory: textures the game is still loading in the background, e.g. the flight textures preloaded
    // after boot, can arrive between the two counts and read as a leak on a busy machine.)
    const own = tunnelOwn(t.scene, S.hangar.scene), freed = new Set();
    for (const r of own) r.addEventListener('dispose', () => freed.add(r));
    t.exit();
    await T.until(() => !S.tunnel && !document.getElementById('tunnel-ui'), { what: 'the tunnel to close', timeout: 30 });
    const mem1 = await hangarSettled(), kept = [...own].filter((r) => !freed.has(r));
    T.check("closing it frees what it used (everything the tunnel held that the hangar doesn't)", own.size > 0 && kept.length === 0,
      `${own.size - kept.length} of ${own.size} geometries and textures disposed${kept.length ? `; kept: ${kept.slice(0, 5).map((r) => `${r.type} ${r.name || r.uuid.slice(0, 8)}`).join(', ')}` : ''}; the core's meshes ${mem0.meshMB} -> ${mem1.meshMB} MB, textures ${mem0.texMB} -> ${mem1.texMB} MB`);
    return `${sw.points}-point sweep, pivot swung; meshes ${mem0.meshMB} -> ${mem1.meshMB} MB`;
  } finally {
    if (S.tunnel) S.tunnel.exit(); // (a failed check above: leave the hangar as the next step expects it)
  }
}
