// On-device graphics speed test (#480): what each part of the frame costs the GPU, measured on the player's own device
// (tablets have no GPU timer queries). Settings > "Measure graphics speed", during a flight (paused).
//
// It replays the paused frame: renderer.render K times, then a 1-pixel readPixels, which waits for the GPU to finish.
// Wall time per frame is then max(CPU submit, GPU), so every case is drawn at the full viewport and at a quarter of it
// each way (1/16 of the pixels): the difference is the cost that scales with pixels (the fragment shaders), which is the
// question here; what's left at 1/16 is vertex work + CPU submission. Cases:
//  - the whole frame, and an empty one (clear + overhead);
//  - each owner alone (the top-level groups of the scene / World), the others hidden;
//  - the whole frame with one suspect switched off: the reflection environment (IBL), the height fog, the other
//    float precision in fragment shaders (VARIANTS). These recompile programs (~20 s each on a Mac): the originals are kept
//    alive meanwhile (usedTimes), so going back is instant and the flight compiles nothing new afterwards.
// The result goes to analytics as 'gpu_bench' and is shown to the player.
import * as THREE from 'three';
import { setLowPrecision, lowPrecision } from './precision.js';
import { setLeanPrev } from './buildings.js';
import { FOG, setRockRelief } from './shaders.js';
import { anisoMax, hwAniso, sceneTextures, applyAniso } from './aniso.js';

const K = 4, TRIALS = 3, SHRINK = 4;
const now = () => performance.now();

let LABELS = new Map();
const keyOf = (a) => (LABELS.get(a) || a.name || 'misc_' + a.type).replace(/\s+/g, '_').slice(0, 40);
// the object's ancestor directly under the scene or the World's group (its owner), by name
function ownerName(o, roots) {
  let a = o; while (a.parent && !roots.has(a.parent)) a = a.parent;
  return a.parent ? keyOf(a) : null;
}

// extra: more [name, on, off] variants for this scene (the hangar's, main.js)
export async function runGpuBench({ renderer, scene, camera, target = null, roots = [], labels = new Map(), extra = [], onProgress = () => {} }) {
  LABELS = labels;
  const gl = renderer.getContext(), px = new Uint8Array(4);
  const yieldUi = () => new Promise((r) => setTimeout(r, 0));
  const was = { target: renderer.getRenderTarget(), vp: renderer.getViewport(new THREE.Vector4()), autoClear: renderer.autoClear,
    infoReset: renderer.info.autoReset, env: scene.environment, fog: scene.fog, envLiteK: FOG.envLiteK.value, fogLite: FOG.fogLite.value };
  const rootSet = new Set([scene, ...roots]);
  const size = renderer.getDrawingBufferSize(new THREE.Vector2()), dpr = renderer.getPixelRatio();
  const W = size.x / dpr, H = size.y / dpr; // (viewport is in CSS pixels)
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const draw = (sc = scene) => renderer.render(sc, camera);
  // one case: K frames after a warm-up frame (which compiles anything new); median of TRIALS; ms per frame
  const timeIt = (shrink, sc) => {
    renderer.setRenderTarget(target); renderer.setViewport(0, 0, W / shrink, H / shrink);
    draw(sc); sync();
    const walls = [], cpus = [];
    for (let t = 0; t < TRIALS; t++) {
      let cpu = 0; const t0 = now();
      for (let k = 0; k < K; k++) { const c0 = now(); draw(sc); cpu += now() - c0; }
      sync(); walls.push((now() - t0) / K); cpus.push(cpu / K);
    }
    walls.sort((a, b) => a - b); cpus.sort((a, b) => a - b);
    return { wall: walls[TRIALS >> 1], cpu: cpus[TRIALS >> 1] };
  };
  const both = (sc) => { const f = timeIt(1, sc), s = timeIt(SHRINK, sc); return { full: f.wall, cpu: f.cpu, small: s.wall, px: Math.max(0, (f.wall - s.wall) * (SHRINK * SHRINK) / (SHRINK * SHRINK - 1)) }; };
  const r2 = (x) => Math.round(x * 100) / 100;

  // keep every current program alive while variants compile their own (so restoring is free)
  const progs = renderer.info.programs.slice(); for (const p of progs) p.usedTimes++;
  // the other float precision in fragment shaders (precision.js: mediump at Low on touch devices; the variant is then
  // 'highp', what that saves, else 'mediump'). Programs that fail to link are counted (link_fail) so a variant can't look
  // fast by not drawing (1.307's tablet run: 12 of ~51 programs, "11 ms vs 48", #488).
  const low0 = lowPrecision(), precName = low0 ? 'highp' : 'mediump';
  const failed = () => renderer.info.programs.filter((p) => p.diagnostics && !p.diagnostics.runnable).length;
  const mats = new Set(); scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) mats.add(m); });
  const precision = (low) => { setLowPrecision(low); for (const m of mats) m.needsUpdate = true; };

  const out = { canvas_w: size.x, canvas_h: size.y, dpr, k: K, shrink: SHRINK, mediump: low0 };
  // the camera's pose (#543), as a bug_report has it (cam, look, fov): tools/test/goto.py can put a Node probe or a shot
  // back where a bench was taken, so its per-owner times can be set against counted pixels
  { const d = new THREE.Vector3(), p = new THREE.Vector3(), r2 = (v) => Math.round(v * 100) / 100; camera.updateMatrixWorld(); camera.getWorldDirection(d); camera.getWorldPosition(p);
    out.cam = [r2(p.x), r2(p.y), r2(p.z)]; out.look = [d.x, d.y, d.z].map((v) => Math.round(v * 1e4) / 1e4); out.fov = camera.fov ?? null; }
  try {
    renderer.info.autoReset = true;
    onProgress('empty frame'); await yieldUi();
    const empty = new THREE.Scene(); empty.background = scene.background;
    out.empty = both(empty);
    onProgress('whole frame'); await yieldUi();
    out.frame = both();
    // what one frame draws, per owner
    const drawn = new Map(), rbd = renderer.renderBufferDirect;
    renderer.renderBufferDirect = function (cam, sc, geo, mat, obj, grp) { const n = ownerName(obj, rootSet); if (n) { const e = drawn.get(n) || drawn.set(n, { calls: 0 }).get(n); e.calls++; } return rbd.apply(this, arguments); };
    renderer.setRenderTarget(target); draw(); renderer.renderBufferDirect = rbd;
    // the owners' top-level objects, so each can be shown alone
    const tops = new Map();
    for (const r of rootSet) for (const c of r.children) if (!rootSet.has(c)) { const key = keyOf(c); (tops.get(key) || tops.set(key, []).get(key)).push(c); }
    const vis = new Map(); for (const [, cs] of tops) for (const c of cs) vis.set(c, c.visible);
    out.owners = {};
    for (const [name, cs] of tops) {
      if (!drawn.has(name) || !cs.some((c) => c.visible)) continue;
      onProgress(name); await yieldUi();
      for (const [c] of vis) c.visible = false; for (const c of cs) c.visible = vis.get(c);
      const r = both(); r.calls = drawn.get(name).calls; out.owners[name] = r;
      for (const [c, v] of vis) c.visible = v;
    }
    // the frame with one suspect off
    const aMax = anisoMax() ?? hwAniso() ?? 1, hw = hwAniso() ?? aMax, anisoCapped = aMax < hw, texs = sceneTextures(scene);
    const VARIANTS = [
      ['no_env', () => { scene.environment = null; FOG.envLiteK.value = 0; }, () => { scene.environment = was.env; FOG.envLiteK.value = was.envLiteK; }],
      ['no_fog', () => { scene.fog = null; }, () => { scene.fog = was.fog; }],
      [precName, () => precision(!low0), () => precision(low0)],
      // the other anisotropic filtering limit (aniso.js: 2 at Low; the variant is then 'aniso_full', what the cap saves)
      [anisoCapped ? 'aniso_full' : 'aniso_low', () => applyAniso(renderer, texs, anisoCapped ? hw : 2), () => applyAniso(renderer, texs, aMax)],
    ];
    // Low: the lean walls as they were before #480 round 5 (facade bytes read per pixel, two atlas reads at anisotropy 8)
    if ([...mats].some((m) => m.defines && 'BLD_LEAN' in m.defines)) VARIANTS.push(['bld_prev', () => setLeanPrev(true), () => setLeanPrev(false)]);
    // Low: the per-vertex fog's sums as they were before #480 round 6 (shaders.js FOG.fogVtx 2: a uniform, nothing recompiles)
    // Low since #480 round 7 (shaders.js FogLite): fog_prev is the fog as it was before (FogExp2, its per-vertex sums with
    // the sky table, FOG.fogVtx 1), env_prev the reflection environment map instead of its sky-and-ground stand-in
    if (scene.fog?.isFogLite) VARIANTS.push(['fog_prev', () => { scene.fog = new THREE.FogExp2(was.fog.color, was.fog.density); FOG.fogLite.value = 0; FOG.fogVtx.value = 1; }, () => { scene.fog = was.fog; FOG.fogLite.value = 1; }]);
    else if (FOG.fogVtx.value === 1) VARIANTS.push(['fog_prev', () => { FOG.fogVtx.value = 2; }, () => { FOG.fogVtx.value = 1; }]);
    // Low (#480 round 7b): no_fog swaps every program for one without fog; fog_vs0 keeps the fog programs and only skips the
    // fog's sums (a uniform: the varyings are still written and read). no_fog - fog_vs0 is then what the fog's program shape
    // costs (its varyings, its code's registers), fog_vs0 alone what its per-vertex sums cost
    if (scene.fog?.isFogLite) VARIANTS.push(['fog_vs0', () => { FOG.fogLite.value = 0; }, () => { FOG.fogLite.value = 1; }]);
    // Low (#480 round 8): fog_shape_prev, the FogLite vertex shaders with the from-space branch they carried before
    // (shaders.js FOG_SHAPE_PREV: a define, so its own programs): what dropping it saved
    if (scene.fog?.isFogLite) {
      const defs = new Map(), shape = (on) => { for (const m of mats) { if (on) { defs.set(m, m.defines); m.defines = { ...m.defines, FOG_SHAPE_PREV: '' }; } else if (defs.has(m)) m.defines = defs.get(m); m.needsUpdate = true; } };
      VARIANTS.push(['fog_shape_prev', () => shape(true), () => shape(false)]);
    }
    if (!was.env && scene.userData.envPrev) VARIANTS.push(['env_prev', () => { scene.environment = scene.userData.envPrev(); FOG.envLiteK.value = 0; }, () => { scene.environment = was.env; FOG.envLiteK.value = was.envLiteK; }]);
    // the rock relief (shaders.js rockRelief, #565/#566: a define, so its own programs): no_relief, what it costs
    const rel = [...mats].filter((m) => m.userData?.rockRelief && m.defines.ROCK_RELIEF), relLv = new Map(rel.map((m) => [m, m.defines.ROCK_RELIEF]));
    if (rel.length) VARIANTS.push(['no_relief', () => setRockRelief(rel, 0), () => { for (const [m, lv] of relLv) setRockRelief([m], lv); }]);
    // Bora Bora's reef surf (shaders.js waterMaterial WATER_REEF, #567: a define, so its own programs): no_surf, what it
    // costs
    const reefM = [...mats].filter((m) => m.defines && 'WATER_REEF' in m.defines);
    if (reefM.length) VARIANTS.push(['no_surf', () => { for (const m of reefM) { delete m.defines.WATER_REEF; m.needsUpdate = true; } }, () => { for (const m of reefM) { m.defines.WATER_REEF = ''; m.needsUpdate = true; } }]);
    VARIANTS.push(...extra);
    out.variants = {};
    for (const [name, on, off] of VARIANTS) {
      onProgress(name.replace(/_/g, ' ')); await yieldUi();
      // A/B/A: the normal frame timed right before and after each variant (the GPU's clocks drift over a run: #480's first
      // tablet run saw the 1/16 baseline double), the variant's own numbers next to their mean
      const a0 = both();
      const fail0 = failed(), c0 = now(); on(); renderer.setRenderTarget(target); draw(); sync(); const compile = now() - c0;
      let v; try { v = { ...both(), compile_ms: Math.round(compile), link_fail: failed() - fail0 }; } finally { off(); }
      renderer.setRenderTarget(target); draw(); sync(); const a1 = both();
      v.ref_full = (a0.full + a1.full) / 2; v.ref_px = (a0.px + a1.px) / 2; v.ref_small = (a0.small + a1.small) / 2; out.variants[name] = v;
    }
  } finally {
    scene.environment = was.env; scene.fog = was.fog; setLowPrecision(low0); FOG.envLiteK.value = was.envLiteK; FOG.fogLite.value = was.fogLite;
    renderer.setRenderTarget(was.target); renderer.setViewport(was.vp); renderer.autoClear = was.autoClear; renderer.info.autoReset = was.infoReset;
    draw(); sync(); // (back on the original programs before releasing the hold)
    for (const p of progs) p.usedTimes--;
  }
  // rounding, and ns per pixel of the pixel-scaled part
  const npx = size.x * size.y, fix = (r) => { for (const k of ['full', 'cpu', 'small', 'px', 'ref_full', 'ref_px', 'ref_small']) if (r[k] != null) r[k] = r2(r[k]); r.ns_px = r2(r.px * 1e6 / npx); return r; };
  fix(out.empty); fix(out.frame); for (const r of Object.values(out.owners)) fix(r); for (const r of Object.values(out.variants)) fix(r);
  return out;
}

// the result as rows for the player (and the analytics event as flat properties)
export function benchRows(b) {
  const rows = [['Whole frame', b.frame], ['Empty frame', b.empty], ...Object.entries(b.owners).sort((x, y) => y[1].px - x[1].px), ...Object.entries(b.variants).flatMap(([k, v]) => [['Frame, ' + k.replace(/_/g, ' ') + (v.link_fail ? ` (${v.link_fail} shaders failed: not drawn)` : ''), v], ['  (normal frame, before + after)', { full: v.ref_full, px: v.ref_px, small: v.ref_small }]])];
  return rows.map(([n, r]) => ({ name: n, full: r.full, px: r.px, small: r.small, cpu: r.cpu, calls: r.calls }));
}
export function benchEvent(b) {
  const e = { canvas_w: b.canvas_w, canvas_h: b.canvas_h, dpr: b.dpr, mediump: !!b.mediump, cam: b.cam, look: b.look, fov: b.fov, ...(b.where || {}) };
  const put = (p, r) => { e[p + '_ms'] = r.full; e[p + '_px_ms'] = r.px; e[p + '_small_ms'] = r.small; e[p + '_cpu_ms'] = r.cpu; };
  put('frame', b.frame); put('empty', b.empty);
  for (const [k, r] of Object.entries(b.owners)) put('o_' + k, r);
  for (const [k, r] of Object.entries(b.variants)) { put('v_' + k, r); e['v_' + k + '_compile_ms'] = r.compile_ms; e['v_' + k + '_link_fail'] = r.link_fail; e['v_' + k + '_ref_ms'] = r.ref_full; e['v_' + k + '_ref_px_ms'] = r.ref_px; }
  e.json = JSON.stringify(b);
  return e;
}

// names for the scene's unnamed groups: the property that holds each (world.roadGroup, F.traffic.group, ...)
export function ownerLabels(holders) {
  const lab = new Map();
  const scan = (o, pre, depth) => { for (const k of Object.keys(o)) { let v; try { v = o[k]; } catch { continue; }
    if (v?.isObject3D) { if (!lab.has(v)) lab.set(v, pre + k); } else if (v && typeof v === 'object' && depth > 0 && !Array.isArray(v) && !(v instanceof Map) && !(v instanceof Set) && !v.isMaterial && !v.isBufferGeometry && !v.isTexture) scan(v, pre + k + '.', depth - 1); } };
  for (const [o, pre] of holders) if (o) scan(o, pre, 1);
  return lab;
}
