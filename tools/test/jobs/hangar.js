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
//                      "Nothing uploaded" counts what the frames drawing the hangar's view upload (viewUploads): not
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
    return `${m.geo} geometries, ${m.tex} textures, ${m.progs} shader programs`;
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
  await T.until(() => !!h.objs?.[i], { what: 'the vehicle built', timeout: 60 });
  let info = null; const kinds = [], was = h.onRebuilt; h.onRebuilt = (ms, kind, inf) => { kinds.push(kind); if (inf) info = inf; was(ms, kind, inf); };
  const p0 = [...parts[i].pos], o0 = h.objs[i], w0 = o0.getWorldPosition(new THREE.Vector3());
  const U = viewUploads(T.S);
  try {
    h.sel = i; h.holding = true;
    for (let k = 1; k <= 3; k++) { h.setPosVec(p0.map((x, n) => (n === 1 ? x + 0.05 * k : x)), k === 1); await T.frames(1); }
    U.stop();
    const held = [...kinds], w1 = o0.getWorldPosition(new THREE.Vector3()), up = U.view, kb = (b) => (b / 1024).toFixed(0);
    T.check('held steps move the meshes, no rebuild', held.length === 3 && held.every((k) => k === 'move'), held.join(','));
    T.check('the wing moved up 15 cm as it was held', Math.abs(w1.y - w0.y - 0.15) < 1e-4 && Math.hypot(w1.x - w0.x, w1.z - w0.z) < 1e-4, `moved ${w1.clone().sub(w0).toArray().map((v) => v.toFixed(4))}`);
    T.check('nothing uploaded while held', U.views > 0 && up < 64 * 1024, `${kb(up)} KB in ${U.views} view frames${U.other ? `; ${kb(U.other)} KB by other work (${U.what()})` : ''}`);
    const mHeld = o0.matrix.clone(); // (in the vehicle's frame: the rebuild sets it on the floor again)
    h.holding = false;
    await T.until(() => kinds.includes('sliced') && !h.job, { what: 'the sliced rebuild after the release', timeout: 60 });
    const o1 = h.objs[i]; o1.updateMatrix();
    const d = o1.matrix.elements.reduce((m, v, k) => Math.max(m, Math.abs(v - mHeld.elements[k])), 0);
    T.check('the rebuild puts the wing where the held steps showed it', o1 !== o0 && d < 1e-4, `max matrix difference ${d.toExponential(2)}`);
    const frames = info?.frames ?? 0;
    T.check('the rebuild after the release is spread over frames', kinds.filter((k) => k === 'sliced').length === 1 && !kinds.includes('full') && frames > 2, `${kinds.join(',')}, ${frames} frames`);
    // the sliced build is the synchronous one to the last bit: every mesh's geometry, place and material, and the solver's numbers
    await T.frames(2); const A = buildHash(h.designGroup), sA = JSON.stringify(h.stats);
    h.lastRebuild = -1e9; h.rebuild({ full: true }); await T.frames(2); const B = buildHash(h.designGroup), sB = JSON.stringify(h.stats);
    T.check('the sliced rebuild matches a full rebuild byte for byte', A.hash === B.hash && A.meshes === B.meshes, `sliced ${A.hash} (${A.meshes} meshes, ${A.mb} MB) vs full ${B.hash} (${B.meshes}, ${B.mb} MB)`);
    T.check("the solver's results match", sA === sB, '');
    return `${held.length} moves, then ${kinds.slice(held.length).join(',')} (sliced over ${frames} frames, longest piece ${info?.slice_max?.toFixed(0)} ms)`;
  } finally { U.stop(); h.onRebuilt = was; h.holding = false; h.lastRebuild = -1e9; h.undo(); } // (a full rebuild now: none left pending)
}

// The GPU uploads (the Diag's count, src/diag.js wrapUploads) made inside the renderer.render calls that draw the
// hangar's view (its scene through its camera, the shadow maps with it), apart from those made by renders nested in
// them; and the bytes everything else uploaded meanwhile (the lighting bake's cube faces and PMREM targets, a render
// target made again after a resize, a part picture), by which renders. A held part can only show in the view: what
// moving it uploads is in `view`.
function viewUploads(S) {
  const r = S.renderer, h = S.hangar, up = S.diag.up, b0 = up.b, stack = [], by = {}, add = (k, b) => { if (b) by[k] = (by[k] || 0) + b; };
  const render = r.render, ownR = Object.hasOwn(r, 'render'), bake = h.bakeEnv, ownB = Object.hasOwn(h, 'bakeEnv'); let baking = false;
  let end = null;
  const U = { view: 0, views: 0, get other() { return (end ?? up.b) - b0 - U.view; },
    what() { const rest = U.other - Object.values(by).reduce((a, b) => a + b, 0); return Object.entries({ ...by, 'outside any render': rest }).filter(([, b]) => b >= 1024).map(([k, b]) => `${k} ${(b / 1024).toFixed(0)} KB`).join(', '); },
    stop() {
      end ??= up.b;
      if (r.render !== render) { if (ownR) r.render = render; else delete r.render; }
      if (h.bakeEnv !== bake) { if (ownB) h.bakeEnv = bake; else delete h.bakeEnv; }
    } };
  h.bakeEnv = function (...a) { const b1 = up.b; baking = true; try { return bake.apply(this, a); } finally { baking = false; add("the hangar's lighting bake (bakeEnv)", up.b - b1); } };
  r.render = function (scene, cam) {
    const view = scene === h.scene && cam === h.camera, f = { b: up.b, nested: 0 }; stack.push(f);
    try { return render.apply(this, arguments); } finally {
      stack.pop(); const d = up.b - f.b, self = d - f.nested;
      if (stack.length) stack[stack.length - 1].nested += d;
      if (view) { U.view += self; U.views++; } else if (!baking) add(`${scene === h.scene ? 'the hangar' : scene?.name || scene?.type || 'a scene'} through ${cam?.type || 'a camera'}`, self);
    }
  };
  return U;
}

// a hash of what a build made: every mesh's type, place, visibility, geometry (all attributes, bytes) and material
// type and colour, in order (not batches; not bones or groups, which the crew and the control check pose every frame)
function buildHash(root) {
  let h = 0x811c9dc5 >>> 0, meshes = 0, bytes = 0; const mix = (x) => { h = Math.imul(h ^ x, 16777619) >>> 0; };
  const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer), num = (v) => { f32[0] = v; mix(u32[0]); }, str = (t) => { for (let k = 0; k < t.length; k++) mix(t.charCodeAt(k)); };
  root.traverse((o) => {
    if (o.isBatchedMesh) return; str(o.type + '|' + (o.name || ''));
    if (o.isMesh) { o.updateMatrix(); for (const e of o.matrix.elements) num(e); mix(o.visible ? 1 : 0); }
    if (o.geometry) { meshes++; const g = o.geometry; for (const k of Object.keys(g.attributes).sort()) { str(k); const a = g.attributes[k].array; bytes += a.byteLength; const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i + 3 < u.length; i += 4) mix(u[i] | (u[i + 1] << 8) | (u[i + 2] << 16) | (u[i + 3] << 24)); }
      if (g.index) for (const x of g.index.array) mix(x); }
    for (const m of [].concat(o.material || [])) { str(m.type); if (m.color) { num(m.color.r); num(m.color.g); num(m.color.b); } }
  });
  return { hash: h.toString(16), meshes, mb: +(bytes / 1048576).toFixed(1) };
}

// the geometries and textures a scene draws with that another scene doesn't (the tunnel's own, not the hangar's it shares)
function tunnelOwn(scene, other) {
  const collect = (root) => { const out = new Set(); root?.traverse((o) => {
    if (o.geometry) out.add(o.geometry);
    if (o.skeleton?.boneTexture) out.add(o.skeleton.boneTexture);
    for (const m of [].concat(o.material || [])) if (m) for (const v of Object.values(m)) { if (v?.isTexture) out.add(v); else if (Array.isArray(v)) v.forEach((x) => x?.isTexture && out.add(x)); }
    if (o.isBatchedMesh) for (const k of ['_matricesTexture', '_indirectTexture', '_colorsTexture']) if (o[k]?.isTexture) out.add(o[k]);
    for (const m of [].concat(o.material || [])) for (const v of [...Object.values(m?.uniforms || {}), ...Object.values(m?.userData?.U || {})]) if (v?.value?.isTexture) out.add(v.value);
  }); return out; }; // (as main.js collectGpu, which the tunnel's dispose frees by; not the scene's environment, a render target it frees itself)
  const keep = collect(other), own = collect(scene); for (const r of keep) own.delete(r); return own;
}

async function tunnel(T, name) {
  const S = T.S, d = S.presets.find((p) => p.name === name);
  if (!d) throw new Error(`no stock vehicle named ${name}`);
  S.hangar.load(d);
  const mem0 = await hangarSettled(), tc0 = window.__tunnelCompiles || 0;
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
    const perf = t.stats4test(), compiles = (window.__tunnelCompiles || 0) - tc0;
    T.check('no shader compiled while it ran (a stall)', compiles === 0, compiles ? `${compiles} compiled in the wind tunnel` : '');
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
      `${own.size - kept.length} of ${own.size} geometries and textures disposed${kept.length ? `; kept: ${kept.slice(0, 5).map((r) => `${r.type} ${r.name || r.uuid.slice(0, 8)}`).join(', ')}` : ''}; renderer geometries ${mem0.geo} -> ${mem1.geo}, textures ${mem0.tex} -> ${mem1.tex}`);
    return `${sw.points}-point sweep, pivot swung; geo/tex ${mem0.geo}/${mem0.tex} -> ${mem1.geo}/${mem1.tex}`;
  } finally {
    if (S.tunnel) S.tunnel.exit(); // (a failed check above: leave the hangar as the next step expects it)
  }
}
