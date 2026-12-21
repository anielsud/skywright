// The supersonic effects in New mode (#642 P9): the vapour cone, the plasma sheath and the sonic boom's shock rings of
// src/sonic.js (F.sonic). The hot-skin glow is the vehicle's (its heat flag, layers/vehicle.js) and the shock diamonds in
// the flames are meshes in the vehicle's tree (drawn by it, additive). Notes: src/gfx/layers/notes/effects.md.
//
//   build side   sonic.js: SonicFX.update decides from the flight (Mach, the air, humidity) how strong each effect is
//                and where it sits (the meshes' transforms and their uniforms: intensity, the noise's time, colour),
//                and a boom adds two ring meshes that grow and fade for 1.6 s
//   Classic      unchanged: those meshes
//   New          this module, reading only those meshes and uniforms: the cone and the sheath as one drawable each
//                (sonic_shell_low, sonic_plasma_low), the rings as a small set of drawables over one ring mesh
//                (sonic_ring_low), each given a live ring's transform and alpha; per frame only while one is visible:
//                a transform and one parameter block each
// The three programs are in OUTPUTS: linked behind the loading screen by the warm-up (src/gfx/LAYERS.md; sonic.js's
// ringWarm does the same in Classic), never at the boom.
// Names: F.sonic.vapour, F.sonic.plasma, F.sonic.ringWarm (the Classic owners; the boom's rings are unnamed scene
// meshes, named sonic.ring by this port's parity spec).
import { registerLayer, ORDER, BITS } from '../layers.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'F.sonic.vapour': [{ output: 'sonic_shell_low', needs: ['air'] }],
  'F.sonic.plasma': [{ output: 'sonic_plasma_low', needs: ['air'] }],
  'F.sonic.ringWarm': [{ output: 'sonic_ring_low', needs: ['air'] }],
  'net.sonic': [{ output: 'sonic_shell_low', needs: ['online'] }, { output: 'sonic_plasma_low', needs: ['online'] }, { output: 'sonic_ring_low', needs: ['online'] }],
};

export const VAPOUR = 'F.sonic.vapour', PLASMA = 'F.sonic.plasma', RINGS = 'F.sonic.ringWarm';
const RING_MAX = 4;
const ZERO = new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]); /* (no size: hidden until used) */
const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

// a three geometry (position, normal, uv) as sonic_low's layout
function meshOf(ctx, g) {
  const A = g.attributes, n = A.position.count, f = (a) => Float32Array.from(a.array);
  const ix = g.index ? Uint16Array.from(g.index.array) : Uint16Array.from({ length: n }, (_, i) => i);
  return ctx.mesh({ vertexCount: n, indexCount: ix.length, indices: ix, aabb: { center: [0, 0.5, 0], half: [1.1, 0.6, 1.1] },
    attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'uv0', type: 'f32x2', buffer: 1, offset: 0, stride: 8 }, { slot: 'custom0', type: 'f32x3', buffer: 2, offset: 0, stride: 12 }],
    buffers: [f(A.position), f(A.uv), f(A.normal)] });
}
function put(ctx, it, sh, col) {
  const k = sh.join() + '|' + (col ? col.join() : ''); if (k === it.k) return; it.k = k;
  ctx.gfx.setParam(it.mi, 'sh', 'float4', sh); if (col) ctx.gfx.setParam(it.mi, 'col', 'float3', col);
}
function item(ctx, mat, mesh, order) {
  const mi = ctx.instance(mat), d = ctx.drawable({ mesh, mi, culling: false, transform: ZERO });
  ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: order * 2, globalBlend: true });
  ctx.gfx.setParam(mi, 'sh', 'float4', [0, 0, 0, 0]); ctx.gfx.setParam(mi, 'col', 'float3', [1, 1, 1]);
  return { mi, d, vis: true, k: '', m: null };
}
function pose(ctx, it, o, xs, M) {
  const e = o.matrixWorld.elements; if (it.m && e.every((x, k) => x === it.m[k])) return;
  it.m = e.slice(); xs.push(it.d); M.push(...e);
}

// one layer per Classic owner: what it draws (its items) and, per frame, each item's mesh, whether it is on, its values
const part = (id, make, live) => registerLayer({
  id, views: ['flight'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const X = ctx.flight?.sonic; if (!X?.vapour) throw new Error('no sonic effects');
    ctx.S = { X, items: await make(ctx, X), frames: 0, ms: 0, live: 0 };
  },
  update(ctx) {
    const S = ctx.S, X = S.X, g = ctx.gfx, t0 = performance.now();
    if (ctx.flight?.sonic !== X) return;
    const ds = [], vs = [], xs = [], M = []; let any = false;
    live(X).forEach(([o, on, sh, col], k) => {
      const it = S.items[k], v = ctx.on && on;
      if (on && ctx.on) { pose(ctx, it, o, xs, M); put(ctx, it, sh, col); any = true; }
      if (v !== it.vis) { ds.push(it.d); vs.push(v); it.vis = v; }
    });
    if (xs.length) g.xformList(xs, new Float32Array(M));
    if (ds.length) g.visibility(ds, vs);
    if (any) S.live++;
    S.frames++; S.ms += performance.now() - t0;
  },
});
const shellSh = (m) => { const u = m.material.uniforms; return [u.uI.value, u.uT.value, u.uPlasma.value, 0]; };
const colOf = (m) => { const c = m.material.uniforms.uCol.value; return [c.r, c.g, c.b]; };
const LIVE_V = (X) => [[X.vapour, shown(X.vapour), shellSh(X.vapour), colOf(X.vapour)]], LIVE_P = (X) => [[X.plasma, shown(X.plasma), shellSh(X.plasma), colOf(X.plasma)]];
const LIVE_R = (X) => Array.from({ length: RING_MAX }, (_, k) => { const r = X.rings[k]; return [r?.m, !!r && r.t >= 0, r ? [0, 0, 0, r.m.material.uniforms.uA.value] : null, null]; });
part(VAPOUR, async (ctx, X) => [item(ctx, await ctx.material('sonic_shell_low'), meshOf(ctx, X.vapour.geometry), X.vapour.renderOrder)], LIVE_V);
part(PLASMA, async (ctx, X) => [item(ctx, await ctx.material('sonic_plasma_low'), meshOf(ctx, X.plasma.geometry), X.plasma.renderOrder)], LIVE_P);
part(RINGS, async (ctx, X) => { const mat = await ctx.material('sonic_ring_low'), rm = meshOf(ctx, X.ringWarm.geometry); return Array.from({ length: RING_MAX }, () => item(ctx, mat, rm, 2)); }, LIVE_R);

/* (#642 readiness 2) the other players' supersonic effects in multiplayer: remote.js gives each RemotePlane a SonicFX of its
   own (its cone, sheath and booms from the peer's speed), drawn here as the player's above, a set of items per peer made
   when it appears and destroyed when it goes; per frame, as above, only what is visible */
export const PEER_SONIC = 'net.sonic';
const rmOwn = (list, id) => { const i = list.indexOf(id); if (i >= 0) list.splice(i, 1); };
function peerItems(ctx, X) {
  const [mV, mP, mR] = ctx.M, meshes = [meshOf(ctx, X.vapour.geometry), meshOf(ctx, X.plasma.geometry), meshOf(ctx, X.ringWarm.geometry)];
  return { meshes, groups: [[LIVE_V, [item(ctx, mV, meshes[0], X.vapour.renderOrder)]], [LIVE_P, [item(ctx, mP, meshes[1], X.plasma.renderOrder)]], [LIVE_R, Array.from({ length: RING_MAX }, () => item(ctx, mR, meshes[2], 2))]] };
}
function dropItems(ctx, e) {
  const g = ctx.gfx, own = ctx.own;
  for (const [, items] of e.groups) for (const it of items) { g.destroyDrawable(it.d); rmOwn(own.drawable, it.d); g.destroyInstance(it.mi); rmOwn(own.mi, it.mi); }
  for (const m of e.meshes) { g.destroyMesh(m); rmOwn(own.mesh, m); }
}
registerLayer({
  id: PEER_SONIC, views: ['flight'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) { ctx.M = await Promise.all(['sonic_shell_low', 'sonic_plasma_low', 'sonic_ring_low'].map((n) => ctx.material(n))); ctx.P = new Map(); },
  update(ctx) {
    const g = ctx.gfx, now = new Set(); for (const p of ctx.flight?.net?.players?.values() || []) { const X = p.remote?.sonic; if (X?.vapour) now.add(X); }
    for (const [X, e] of ctx.P) if (!now.has(X)) { dropItems(ctx, e); ctx.P.delete(X); }
    const ds = [], vs = [], xs = [], M = [];
    for (const X of now) {
      let e = ctx.P.get(X); if (!e) ctx.P.set(X, (e = peerItems(ctx, X)));
      for (const [live, items] of e.groups) live(X).forEach(([o, on, sh, col], k) => {
        const it = items[k], v = ctx.on && on;
        if (v) { pose(ctx, it, o, xs, M); put(ctx, it, sh, col); }
        if (v !== it.vis) { ds.push(it.d); vs.push(v); it.vis = v; }
      });
    }
    if (xs.length) g.xformList(xs, new Float32Array(M));
    if (ds.length) g.visibility(ds, vs);
  },
  dispose(ctx) { ctx.P?.clear(); /* (all made through ctx: destroyed for it) */ },
});
