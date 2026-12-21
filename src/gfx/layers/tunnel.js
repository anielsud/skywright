// The wind tunnel in New mode (#642 H1): the building and its desk (tunnelScene.js), the model on its sting, the smoke and
// shock cones (tunnelFlow.js), the force arrows (windTunnel.js), drawn by the render core at Low. Notes:
// src/gfx/layers/notes/hangar.md ("The wind tunnel").
//
//   build side   unchanged and shared: tunnelScene.js (one merged mesh per material, the fan, the dials, the sign, the
//                fixed lights), tunnelFlow.js (the traced streamlines in its ribbon buffers, the cones), windTunnel.js
//                (the Aircraft on the sting, the rake, the ball, the arrows, the UI). Its three objects stay: the
//                physics, the labels and the tests read them.
//   Classic      unchanged
//   New          these layers, from main.js's WindTunnel (ctx.tunnel):
//     tunnel.globals  no drawables: the frame-wide slots the vehicle's program reads (the tunnel's sun, its hemisphere with
//                     the fill folded in, envLite standing for the studio room's reflections, no fog)
//     tunnel-set      every mesh of the tunnel's scene but the model and the smoke: hangar_low (vertex-lit, one read; the
//                     tunnel's sun as the sun, its fill light as the key with a cone that takes everything), the glass
//                     hangar_low_blend, the self-lit lamps, screens, LEDs, needles and sign hangar_low unlit, the arrows
//                     hangar_flat_low over everything (their colours pre-compensated for its tone mapping: three draws
//                     them toneMapped false). Posed by matrixWorld when it changes (the fan, the needles, the arrows)
//     tunnel.model    the vehicle: the flight's vehicle layer (vehicle.js drawVehicle) on its meshes, each by itself (the
//                     tunnel's Aircraft is not batched, in Classic either)
//     tunnel-flow     the smoke: one ribbon mesh (tunnel_flow_low: widened, tumbled and coloured in the vertex stage, the
//                     puffs per pixel), the lines a retrace rewrote sent as byte ranges of their buffers; the shock cones
//                     (tunnel_cone_low, additive) above Mach 1
//     tunnel.crew     (people.js) the vehicle's crew
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { kitFor } from './groundKit.js';
import { whiteOf, indexOf, boxOf } from './traffic.js';
import { setup as vehSetup, drawVehicle } from './vehicle.js';
import { envLayout } from './hangar.js';
import { SLOT } from './frameGlobals.js';
import { core } from '../mode.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other). The
   tunnel opens from the hangar with no loading screen: the hangar's warm-up warms the tunnel's outputs too (layers.js) */
export const OUTPUTS = {
  'tunnel-set': ['hangar_low', 'hangar_low_blend', 'hangar_flat_low'],
  'tunnel.model': ['vehicle_low', 'vehicle_low_blend', { output: 'vehicle_low_a', warm: false }, 'vehicle_low_clip', { output: 'vehicle_lamp_low', warm: false }, 'vehicle_low_l0', 'vehicle_low_l8', 'vehicle_low_blend_l0', 'vehicle_low_clip_l0', 'vehicle_low_add_l0', 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'tunnel-flow': ['tunnel_flow_low', 'tunnel_cone_low'],
};

export const GLOBALS = 'tunnel.globals', SET = 'tunnel-set', MODEL = 'tunnel.model', FLOW = 'tunnel-flow';
const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

// ---------------- the look: what stands for what Classic's tunnel has and the core does not ----------------
// (tuned by looking, Classic | New side by side: tools/gfx/hangar_shots.py tunnel scenes)
export const TUNNEL_LOOK = {
  fill: [0.9, 0.92, 0.98],    // the studio room's reflection map (RoomEnvironment x 0.55) as a fill: diffuse and a metal's colour
  envK: 0.9,                  // the vehicle's envLite strength
  envHz: [0.50, 0.52, 0.56], envZen: [0.42, 0.44, 0.48], envGnd: [0.16, 0.16, 0.17], // envLite's horizon, zenith, ground
  fillToHemi: 0.35,           // the fill directional light, for the vehicle (one sun slot): this share of it added to the sky
  glassEnv: 0.9,              // the glass's reflection (metalness of its stand-in: the fill as its colour)
  glassA: 0.2,
  spec: 0.06,                 // a dielectric's reflection of the room (Classic: its PMREM specular, strong at the floor's grazing view), as albedo added                // the glass's opacity (Classic's 0.1 plus its reflection of the room x envMapIntensity 2.2)
  basicGain: 1.35,            // toneMapped-false MeshBasic (the sign): its colour x this before hangar_low's tone mapping
};
const exposure = () => core.renderer?.toneMappingExposure ?? 1;

// ACES as hangar_low's output (include/output.glsl), and its inverse by iteration: a colour three draws toneMapped false
// (the arrows) is sent as the linear colour the tone map turns back into it
const ACES_IN = [0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777], ACES_OUT = [1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602];
const mul = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
function aces(c, ex) {
  const v = mul(ACES_IN, c.map((x) => (x * ex) / 0.6)).map((x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081));
  return mul(ACES_OUT, v).map((x) => Math.min(1, Math.max(0, x)));
}
export function acesInverse(want, ex = 1) {
  const t = want.map((x) => Math.min(0.97, Math.max(0, x))); let x = t.slice();
  for (let k = 0; k < 40; k++) { const y = aces(x, ex); x = x.map((v, i) => Math.max(0, v + (t[i] - y[i]) * (1 + 2 * v))); }
  return x;
}

// ---------------- tunnel.globals ----------------
export function tunnelGlobals(T) {
  const set = T.set, out = {}, put = (k, v) => { out[SLOT[k]] = v; }, L = TUNNEL_LOOK;
  const sun = set.sun, hemi = findLight(T, 'isHemisphereLight'), fill = findLight(T, 'isDirectionalLight', sun);
  const sd = sun.position.clone().sub(sun.target.position).normalize();
  put('sunDir', [sd.x, sd.y, sd.z, exposure()]);
  put('sunColor', [sun.color.r * sun.intensity, sun.color.g * sun.intensity, sun.color.b * sun.intensity, 0]);
  put('ambient', [0, 0, 0, 0]);
  const hd = hemi ? hemi.position.clone().normalize() : new THREE.Vector3(0, 1, 0), hi = hemi?.intensity ?? 0, fk = fill ? fill.intensity * L.fillToHemi : 0;
  put('hemiDir', [hd.x, hd.y, hd.z, 0]);
  put('hemiSky', [(hemi?.color.r ?? 0) * hi + (fill?.color.r ?? 0) * fk, (hemi?.color.g ?? 0) * hi + (fill?.color.g ?? 0) * fk, (hemi?.color.b ?? 0) * hi + (fill?.color.b ?? 0) * fk, 0]);
  put('hemiGround', [(hemi?.groundColor.r ?? 0) * hi, (hemi?.groundColor.g ?? 0) * hi, (hemi?.groundColor.b ?? 0) * hi, 0]);
  put('fogLin', [0, 0, 0, -1]); put('fogMode', [1, 0, 0, 0]); put('fogSun', [sd.x, sd.y, sd.z, 0]); /* (the tunnel has no fog) */
  for (const s of ['fogLA', 'fogLB', 'fogLC', 'fogLP', 'fogLZ', 'fogLExt', 'fogLGlow', 'fogLSF', 'fogLH']) put(s, [0, 0, 0, 0]);
  put('envLite', [...L.envHz, L.envK]); put('envZen', [...L.envZen, 0]); put('envGnd', [...L.envGnd, 0]);
  put('leanSky', [0, 0, 0, 0]); put('leanK', [0, 0, 0, 0]);
  return out;
}
const LIGHTS = new WeakMap(); /* (the set's fixed lights, found once per set: tunnelScene.js makes them once and never changes the set) */
function findLight(T, kind, not = null) {
  let L = LIGHTS.get(T.set); if (!L) LIGHTS.set(T.set, (L = new Map()));
  const k = kind + (not ? '-' + not.uuid : ''); if (L.has(k)) return L.get(k);
  let f = null; T.set.root.traverse((o) => { if (!f && o[kind] && o !== not) f = o; }); L.set(k, f); return f;
}
registerLayer({
  id: GLOBALS, views: ['tunnel'],
  async create(ctx) { if (!ctx.tunnel) throw new Error('no tunnel'); },
  update(ctx) {
    const vals = tunnelGlobals(ctx.tunnel), prev = (ctx.prev ||= {}), changed = {}; let n = 0;
    for (const k in vals) { const v = vals[k], p = prev[k]; if (!p || p.some((x, i) => x !== v[i])) { changed[k] = v; prev[k] = v; n++; } }
    if (n) ctx.gfx.globals(changed);
  },
});

// ---------------- tunnel-set: the building, the desk, the rake, the ball, the arrows ----------------
// one material instance's values (hangar_low's parameters): the tunnel's hemisphere, its fill directional light as the key
// (a point 10 km away along its direction, its cone open: every vertex lit as by a directional light), its sun as the sun
const FAR = 1e4;
function setParams(ctx, it) {
  const T = ctx.tunnel, m = it.o.material, L = TUNNEL_LOOK, kit = ctx.kit, sun = T.set.sun;
  const hemi = findLight(T, 'isHemisphereLight'), fill = findLight(T, 'isDirectionalLight', sun);
  const basic = !!m.isMeshBasicMaterial, c = m.color || new THREE.Color(1, 1, 1);
  if (it.kind === 'flat') { const v = acesInverse([c.r, c.g, c.b], exposure()); ctx.gfx.setParam(it.mi, 'tint', 'float4', [v[0], v[1], v[2], m.transparent ? m.opacity ?? 1 : 1]); return; }
  const gain = basic && m.toneMapped === false ? L.basicGain : 1;
  const fd = fill ? fill.position.clone().sub(fill.target.position).normalize() : new THREE.Vector3(0, 1, 0), fp = fd.clone().multiplyScalar(FAR), fi = fill ? fill.intensity * FAR * FAR : 0;
  const sd = sun.position.clone().sub(sun.target.position).normalize(), hi = hemi?.intensity ?? 0;
  let uvT = [1, 1, 0, 0]; const map = m.map; if (map) { if (map.matrixAutoUpdate) map.updateMatrix(); const e = map.matrix.elements; uvT = [e[0], e[4], e[6], e[7]]; }
  const metal = it.kind === 'glass' ? L.glassEnv : basic ? 0 : m.metalness ?? 0, sp = basic || it.kind === 'glass' ? 0 : L.spec * (1 - metal);
  kit.set(it.mi, [['tint', [c.r * gain + sp, c.g * gain + sp, c.b * gain + sp, it.kind === 'glass' ? L.glassA : m.transparent ? m.opacity ?? 1 : 1]], ['uvT', uvT],
    ['kA', [(hemi?.color.r ?? 0) * hi, (hemi?.color.g ?? 0) * hi, (hemi?.color.b ?? 0) * hi, basic ? 1 : 0]],
    ['kB', [(hemi?.groundColor.r ?? 0) * hi, (hemi?.groundColor.g ?? 0) * hi, (hemi?.groundColor.b ?? 0) * hi, metal]],
    ['env', [L.fill[0], L.fill[1], L.fill[2], 1]],
    ['keyP', [fp.x, fp.y, fp.z, 0.99]], ['keyD', [-fd.x, -fd.y, -fd.z, 1]], ['keyC', fill ? [fill.color.r * fi, fill.color.g * fi, fill.color.b * fi, 0] : [0, 0, 0, 0]],
    ['sunD', [sd.x, sd.y, sd.z, 0]], ['sunC', [sun.color.r * sun.intensity, sun.color.g * sun.intensity, sun.color.b * sun.intensity, 0]]]);
}
function setItem(ctx, o) {
  const g = o.geometry, m = o.material, M = ctx.mats;
  const kind = m.isMeshBasicMaterial && m.depthTest === false ? 'flat' : m.transparent ? 'glass' : 'batch';
  const ix = indexOf(g);
  const L = kind === 'flat' ? { vertexCount: g.attributes.position.count, attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }], buffers: [Float32Array.from(g.attributes.position.array)] } : envLayout(g, { reach: 1 });
  if (kind !== 'flat' && m.side === THREE.BackSide) { const n = (L.buffers[1] = Float32Array.from(L.buffers[1])); for (let i = 0; i < n.length; i++) n[i] = -n[i]; } /* (seen from inside: three lights the back face's flipped normal) */
  const mesh = ctx.mesh({ ...L, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(g) });
  const mi = ctx.instance(kind === 'flat' ? M.flat : kind === 'glass' ? M.blend : M.env), dbl = m.side === THREE.DoubleSide;
  ctx.gfx.setState(mi, kind === 'flat' ? { cull: 'none', doubleSided: true, depthWrite: false, depthTest: false }
    : { cull: dbl ? 'none' : m.side === THREE.BackSide ? 'front' : 'back', doubleSided: dbl, depthWrite: m.depthWrite !== false, depthTest: true });
  const d = ctx.drawable({ mesh, mi, transform: o.matrixWorld.elements, culling: kind === 'batch' });
  if (kind === 'glass') ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: o.renderOrder | 0, globalBlend: true });
  if (kind === 'flat') ctx.gfx.drawOrder(d, ORDER.overlay, { blendOrder: Math.min(30, o.renderOrder | 0), globalBlend: true });
  const it = { o, kind, mesh, mi, d, m16: new Float32Array(o.matrixWorld.elements), vis: null, tris: ix.length / 3 };
  if (kind !== 'flat') {
    const t = m.map || null;
    if (!t || !ctx.kit.bind(mi, 'map', t)) ctx.gfx.setTexture(mi, 'map', ctx.white, SAMPLER.make());
    ctx.gfx.setTexture(mi, 'lmap', ctx.white, SAMPLER.make()); it.map = t;
  }
  setParams(ctx, it);
  return it;
}
registerLayer({
  id: SET, views: ['tunnel'], order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const T = ctx.tunnel; if (!T?.set) throw new Error('no tunnel');
    ctx.kit = kitFor(ctx).acquire(); ctx.white = whiteOf(ctx);
    const [env, blend, flat] = await Promise.all(['hangar_low', 'hangar_low_blend', 'hangar_flat_low'].map((n) => ctx.material(n)));
    ctx.mats = { env, blend, flat };
    T.scene.updateMatrixWorld(true);
    const skip = new Set([T.model, T.flow.group]), items = [];
    const walk = (o) => { if (skip.has(o)) return; if (o.isMesh && o.geometry?.attributes.position?.count && !Array.isArray(o.material)) items.push(setItem(ctx, o)); for (const c of o.children) walk(c); };
    walk(T.scene); ctx.items = items; ctx.ex = exposure();
  },
  update(ctx) {
    const g = ctx.gfx, ds = [], M = [], vd = [], vv = [], ex = exposure(), again = ex !== ctx.ex; ctx.ex = ex;
    for (const it of ctx.items) {
      if (it.kind !== 'flat' && it.map && !it.bound) it.bound = ctx.kit.bind(it.mi, 'map', it.map); /* (a canvas texture arrives with its first upload) */
      if (again && it.kind === 'flat') setParams(ctx, it);
      const e = it.o.matrixWorld.elements; let ch = false; for (let k = 0; k < 16; k++) if (it.m16[k] !== e[k]) { ch = true; it.m16[k] = e[k]; }
      if (ch) { ds.push(it.d); M.push(it.m16); }
      const v = ctx.on && shown(it.o) && it.o.material.visible !== false; if (v !== it.vis) { it.vis = v; vd.push(it.d); vv.push(v); }
    }
    if (ds.length) { const m16 = new Float32Array(16 * ds.length); M.forEach((e, i) => m16.set(e, i * 16)); g.xformList(ds, m16); }
    if (vd.length) g.visibility(vd, vv);
  },
  dispose(ctx) { ctx.kit?.release(); },
});

// ---------------- tunnel.model: the vehicle on the sting ----------------
registerLayer({
  id: MODEL, views: ['tunnel'], order: ORDER.world, bits: BITS.world,
  async create(ctx) { if (!ctx.tunnel?.ac) throw new Error('no tunnel'); await vehSetup(ctx, true, false); ctx.opt = { on: true, sig: ctx.tunnel.ac }; },
  update(ctx, { camera }) {
    const t0 = performance.now(), V = ctx.veh, ac = ctx.tunnel.ac;
    if (ctx.acRef?.root !== ac.root || ctx.acRef.batch !== (ac.batch || null)) ctx.acRef = { root: ac.root, batch: ac.batch || null };
    drawVehicle(ctx, ctx.acRef, camera, ctx.opt); /* (unbatched: every mesh by itself, as the hangar's while it is unbatched) */
    V.ms += performance.now() - t0; V.frames++;
  },
});

// ---------------- tunnel-flow: the smoke and the shock cones ----------------
// the ribbon mesh from tunnelFlow.js's buffers: position, aTan (custom0), aData (custom1) as they are (rewritten by its
// retrace), aSide and aSeed (uv0) once
function flowMesh(ctx, mesh3) {
  const g = mesh3.geometry, A = g.attributes, n = A.position.count, ss = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { ss[i * 2] = A.aSide.array[i]; ss[i * 2 + 1] = A.aSeed.array[i]; }
  const ix = g.index.array;
  const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indexType: 'u32', indices: ix instanceof Uint32Array ? ix : Uint32Array.from(ix),
    attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 },
      { slot: 'custom1', type: 'f32x4', buffer: 2, offset: 0, stride: 16 }, { slot: 'uv0', type: 'f32x2', buffer: 3, offset: 0, stride: 8 }],
    buffers: [A.position.array, A.aTan.array, A.aData.array, ss], aabb: { center: [0, 5, 0], half: [60, 60, 60] } });
  const d = ctx.drawable({ mesh, mi: ctx.flowMi, culling: false });
  ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: mesh3.renderOrder | 0, globalBlend: true });
  for (const a of [A.position, A.aTan, A.aData]) a.clearUpdateRanges();
  return { m3: mesh3, mesh, d, vers: [A.position.version, A.aTan.version, A.aData.version], count: null, vis: null, bytes: 0 };
}
const rm = (list, id) => { const k = list.indexOf(id); if (k >= 0) list.splice(k, 1); };
registerLayer({
  id: FLOW, views: ['tunnel'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const T = ctx.tunnel; if (!T?.flow) throw new Error('no tunnel');
    const [flow, cone] = await Promise.all(['tunnel_flow_low', 'tunnel_cone_low'].map((n) => ctx.material(n)));
    ctx.flowMi = ctx.instance(flow); ctx.coneMi = ctx.instance(cone);
    const cg = T.flow.cones[0].geometry, A = cg.attributes, ix = indexOf(cg);
    const f = (a, k) => Float32Array.from({ length: a.count * k }, (_, i) => a.getComponent((i / k) | 0, i % k));
    ctx.coneMesh = ctx.mesh({ vertexCount: A.position.count, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix,
      attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }, { slot: 'uv0', type: 'f32x2', buffer: 2, offset: 0, stride: 8 }],
      buffers: [f(A.position, 3), f(A.normal, 3), f(A.uv, 2)], aabb: boxOf(cg) });
    ctx.cones = T.flow.cones.map((c) => { const d = ctx.drawable({ mesh: ctx.coneMesh, mi: ctx.coneMi, culling: false, transform: c.matrixWorld.elements }); ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: c.renderOrder | 0, globalBlend: true }); return { c, d, vis: null }; });
    ctx.ribbon = null; ctx.sent = { bytes: 0, frames: 0 };
  },
  update(ctx) {
    const T = ctx.tunnel, F = T.flow, g = ctx.gfx, U = F.uniforms;
    if (ctx.ribbon?.m3 !== F.mesh) { /* (setModel / buildLines made new buffers) */
      if (ctx.ribbon) { g.destroyDrawable(ctx.ribbon.d); rm(ctx.own.drawable, ctx.ribbon.d); g.destroyMesh(ctx.ribbon.mesh); rm(ctx.own.mesh, ctx.ribbon.mesh); }
      ctx.ribbon = F.mesh ? flowMesh(ctx, F.mesh) : null;
    }
    const R = ctx.ribbon;
    if (R) {
      const A = R.m3.geometry.attributes;
      [A.position, A.aTan, A.aData].forEach((a, b) => {
        if (a.version === R.vers[b]) return; R.vers[b] = a.version;
        const rs = a.updateRanges;
        if (!rs.length) { g.meshData(R.mesh, b, a.array); R.bytes += a.array.byteLength; }
        else for (const r of rs) { const s = a.array.subarray(r.start, r.start + r.count); g.meshData(R.mesh, b, s, r.start * 4); R.bytes += s.byteLength; }
        a.clearUpdateRanges(); /* (three's renderer clears them as it uploads; New has no renderer to) */
      });
      const dr = R.m3.geometry.drawRange.count, n = Number.isFinite(dr) ? dr : 0xffffffff;
      if (n !== R.count) { R.count = n; g.drawRange(R.d, 0, n); }
      const v = ctx.on && shown(R.m3); if (v !== R.vis) { R.vis = v; g.visibility([R.d], v); }
      g.setParam(ctx.flowMi, 'u0', 'float4', [U.uTime.value, U.uFlow.value, U.uWidth.value, U.uMode.value]);
      g.setParam(ctx.flowMi, 'u1', 'float4', [U.uTurbAmp.value, U.uSpacing.value, U.uOpacity.value, 0]);
    }
    let any = false; /* (the cones' program is in OUTPUTS: warm-drawn at the hangar's boot, never first linked when the wind passes Mach 1) */
    for (const c of ctx.cones) {
      const v = ctx.on && shown(c.c); if (v) { any = true; g.xformList([c.d], new Float32Array(c.c.matrixWorld.elements)); }
      if (v !== c.vis) { c.vis = v; g.visibility([c.d], v); }
    }
    if (any) { const cu = F.coneU; g.setParam(ctx.coneMi, 'u0', 'float4', [cu.uTime.value, cu.uStrength.value, 0, 0]); g.setParam(ctx.coneMi, 'u1', 'float4', [cu.uColor.value.r, cu.uColor.value.g, cu.uColor.value.b, 0]); }
    ctx.sent.frames++;
  },
});

// what the tunnel's layers hold and cost (tools: tools/gfx/hangar_shots.py, the hangar job)
export function tunnelStats(layers) {
  const L = (id) => layers?.live?.get(id)?.ctx, set = L(SET), fl = L(FLOW), veh = L(MODEL)?.veh;
  return {
    set: set && { drawables: set.items?.length || 0, tris: (set.items || []).reduce((s, it) => s + it.tris, 0) },
    flow: fl && { ribbon: !!fl.ribbon, bytesPerFrame: fl.ribbon && fl.sent.frames ? fl.ribbon.bytes / fl.sent.frames : 0 },
    vehicle: veh && { builds: veh.builds, solo: veh.built?.solo.size, msPerFrame: veh.frames ? veh.ms / veh.frames : 0 },
  };
}
