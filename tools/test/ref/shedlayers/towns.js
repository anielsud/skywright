// The railways and the river of src/gfx/layers/towns.js as they were in JavaScript, for tools/test/shedk.js.
import { ORDER, BITS } from '../../../../src/gfx/layers.js';
import { def } from '../airlayers/defs.js';
import { SAMPLER } from '../../../../src/gfx/gfx.js';
import { LOW_ANISO } from '../../../../src/aniso.js';
export const RAILS = 'world.towns.rails', RIVER = 'world.towns.river';
const REACH = 1000;
// ---------------- the railways ----------------
const colOf = (c) => [c.r, c.g, c.b];
def({
  id: RAILS, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world, T = W?.towns; if (!T?.railMats) return;
    const g = ctx.gfx, [mS] = await Promise.all(['struct_low'].map((n) => ctx.material(n)));
    const R = (ctx.R = { W, T, items: [], at: null, sig: '', shown: null, ms: 0, tris: 0, bytes: 0, made: 0 });
    R.mi = new Map();
    for (const [k, m, po] of [['ballast', T.railMats.ballast, [-1, -4]], ['steel', T.railMats.steelM, [-1, -6]]]) {
      const mi = ctx.instance(mS); g.setParam(mi, 'albedo', 'float4', [...colOf(m.color), m.metalness ?? 0]); g.setParam(mi, 'emis', 'float4', [0, 0, 0, m.roughness ?? 1]);
      g.setState(mi, { polygonOffset: po }); R.mi.set(m, mi);
    }
  },
  stream(ctx, { camera }) {
    const R = ctx.R; if (!R || !camera) return;
    const t0 = performance.now(), L = R.T.railChunks || [], e = camera.matrixWorld.elements, cx = e[12], cz = e[14], V = R.T.railView || { steel: 600, ballast: 4000 };
    let added = false; for (let i = R.items.length; i < L.length; i++) { R.items.push({ c: L[i], d: 0, n: 0, v: false, sig: -1 }); added = true; }
    /* (uploaded once within its distance + REACH, as Classic uploads a square the first time it draws it: looked at again when
       squares were added or the camera moved 50 m) */
    if (added || !R.upAt || (cx - R.upAt[0]) ** 2 + (cz - R.upAt[1]) ** 2 > 2500) { R.upAt = [cx, cz]; for (const it of R.items) if (!it.d && Math.hypot(it.c.x - cx, it.c.z - cz) - it.c.r < (it.c.steel ? V.steel : V.ballast) + REACH) railItem(ctx, it); }
    clip(ctx);
    R.ms += performance.now() - t0;
  },
  update(ctx, { camera }) {
    const R = ctx.R; if (!R || !camera) return;
    const t0 = performance.now(), g = ctx.gfx, T = R.T, W = R.W, e = camera.matrixWorld.elements, cx = e[12], cz = e[14];
    const on = ctx.on && T.group.visible !== false && W.group?.visible !== false && !W.high;
    const moved = !R.at || (cx - R.at[0]) ** 2 + (cz - R.at[1]) ** 2 >= 400, all = on !== R.shown;
    if (moved || all || R.fresh) {
      if (moved) R.at = [cx, cz]; R.shown = on; R.fresh = false;
      const ids = [], vs = [], V = T.railView || { steel: 600, ballast: 4000 };
      for (const it of R.items) {
        if (!it.d) continue;
        const c = it.c, d = Math.hypot(c.x - cx, c.z - cz) - c.r, v = on && it.n > 0 && d < (c.steel ? V.steel : V.ballast) && (!c.coarse || (c.coarse > 0) === d >= RAIL_COARSE_D);
        if (v !== it.v || all) { it.v = v; ids.push(it.d); vs.push(v); }
      }
      if (ids.length) g.visibility(ids, vs);
    }
    R.ms += performance.now() - t0;
  },
});
const RAIL_COARSE_D = 1500; /* (realBuildings.js: the coarse ballast past it, the fine one within) */
const RATTR = [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }];
function railItem(ctx, it) {
  const R = ctx.R, g = ctx.gfx, c = it.c, geo = c.m.geometry, P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index.array, nv = P.length / 3, nt = I.length / 3;
  geo.boundingBox || geo.computeBoundingBox(); const bb = geo.boundingBox, b = [bb.min.x - 1, bb.min.y - 1, bb.min.z - 1, bb.max.x + 1, bb.max.y + 1, bb.max.z + 1];
  const mesh = ctx.mesh({ vertexCount: nv, indexCount: I.length, indexType: I.BYTES_PER_ELEMENT === 4 ? 'u32' : 'u16', attributes: RATTR, buffers: [P, N], indices: I,
    aabb: { center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2] } });
  /* (each triangle's middle, for the layout's window: clip) */
  const mid = new Float32Array(nt * 2); for (let t = 0; t < nt; t++) { let x = 0, z = 0; for (let j = 0; j < 3; j++) { const v = I[t * 3 + j]; x += P[v * 3]; z += P[v * 3 + 2]; } mid[t * 2] = x / 3; mid[t * 2 + 1] = z / 3; }
  const d = ctx.drawable({ mesh, mi: R.mi.get(c.m.material), transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], order: ORDER.world, layers: BITS.world, hidden: true, offset: 0, count: I.length });
  g.drawBox(d, b, { cull: true }); R.tris += nt; R.bytes += P.byteLength + N.byteLength + I.byteLength; R.fresh = true;
  Object.assign(it, { mesh, d, I, mid, n: I.length, v: false, sig: '' }); R.made = (R.made || 0) + 1;
  ctx.letGo(geo); /* (#642 keep meshes: kept for the World; the chunk's arrays let go (gpuFree.js coreSent): its index stays here, it.I, for clip) */
}
/* the layout window's bits (layout/runtime.js U: layBits, layWin): a rail triangle whose middle is in a chunk it has on is left out
   (Classic discards those pixels: layout.clip); the index written again where that changes */
function clip(ctx) {
  const R = ctx.R, L = R.W.layout, U = L?.U; if (!U) return;
  const B = U.layBits.value, w = U.layWin.value, K = (R.layK ||= { B: new Uint32Array(B.length), w: [NaN, 0, 0, 0], ver: 0 });
  let same = w.x === K.w[0] && w.y === K.w[1] && w.z === K.w[2] && w.w === K.w[3]; for (let i = 0; same && i < B.length; i++) same = B[i] === K.B[i];
  if (!same) { K.B.set(B); K.w = [w.x, w.y, w.z, w.w]; K.ver++; }
  const sig = K.ver; if (sig === R.sig && !R.fresh) return; /* (the window's bits as last seen; R.fresh: a square uploaded since) */
  R.sig = sig;
  const inLay = (x, z) => { const i = Math.floor((x - w.x) / w.z), j = Math.floor((z - w.y) / w.z); if (i < 0 || j < 0 || i >= w.w || j >= w.w) return false; const b = j * w.w + i; return ((B[b >>> 5] >>> (b & 31)) & 1) !== 0; };
  const g = ctx.gfx;
  for (const it of R.items) {
    if (!it.d || it.sig === sig) continue; it.sig = sig;
    const I = it.I, nt = I.length / 3, out = new I.constructor(I.length); let n = 0;
    for (let t = 0; t < nt; t++) if (!inLay(it.mid[t * 2], it.mid[t * 2 + 1])) { out[n++] = I[t * 3]; out[n++] = I[t * 3 + 1]; out[n++] = I[t * 3 + 2]; }
    if (n === it.n && n === I.length) continue;
    g.meshData(it.mesh, 'index', out.subarray(0, Math.max(n, 3)), 0); g.drawRange(it.d, 0, n); it.n = n; R.fresh = true;
  }
}

// ---------------- the river ----------------
/* the Colorado's ribbon (realBuildings.js buildRivers: a place's rivers above the World's water level; MeshStandardMaterial,
   its colour, roughness 0.3, a drifting normal map of ripples, envMapIntensity 0.5) -> river_low: the diffuse light per
   vertex, the ripples from one read of the same normal map (uploaded once, mipmapped: flat far off as Classic's), the sky's
   reflection and the sun's glint on them per pixel; the drift (realBuildings.js update: the map's offset) sent while shown */
const RVATTR = [...RATTR, { slot: 'uv0', type: 'f32x2', buffer: 2, offset: 0, stride: 8 }];
def({
  id: RIVER, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world, T = W?.towns, o = T?.river; if (!o?.geometry) return;
    const g = ctx.gfx, [mS] = await Promise.all(['river_low'].map((n) => ctx.material(n))), geo = o.geometry, m = o.material, nm = m.normalMap;
    const P = geo.attributes.position.array, N = geo.attributes.normal.array, UV = geo.attributes.uv.array, I0 = geo.index.array, I = I0.length > 0 && P.length / 3 <= 65535 ? Uint16Array.from(I0) : Uint32Array.from(I0);
    geo.boundingBox || geo.computeBoundingBox(); const bb = geo.boundingBox, b = [bb.min.x - 1, bb.min.y - 1, bb.min.z - 1, bb.max.x + 1, bb.max.y + 1, bb.max.z + 1];
    const mesh = ctx.mesh({ vertexCount: P.length / 3, indexCount: I.length, indexType: I.BYTES_PER_ELEMENT === 4 ? 'u32' : 'u16', attributes: RVATTR, buffers: [Float32Array.from(P), Float32Array.from(N), Float32Array.from(UV)], indices: I,
      aabb: { center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2] } });
    const mi = ctx.instance(mS); g.setParam(mi, 'albedo', 'float4', [...colOf(m.color), m.metalness ?? 0]); g.setParam(mi, 'emis', 'float4', [0, 0, 0, m.roughness ?? 1]);
    const c = nm.image, tex = ctx.texture({ width: c.width, height: c.height, format: 'rgba8', levels: Math.floor(Math.log2(c.width)) + 1, webUpload: true });
    g.uploadImage(tex, c); g.generateMipmaps(tex);
    g.setTexture(mi, 'map', tex, SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', wrapS: 'repeat', wrapT: 'repeat', anisotropy: LOW_ANISO }));
    o.updateMatrixWorld(); ctx.V = { W, T, o, nm, mi, d: ctx.drawable({ mesh, mi, transform: o.matrixWorld.elements, order: ORDER.world, layers: BITS.world, hidden: true }), shown: null, tris: I.length / 3, off: NaN };
    g.drawBox(ctx.V.d, b, { cull: true });
  },
  update(ctx) {
    const V = ctx.V; if (!V) return;
    const on = ctx.on && V.o.visible !== false && V.T.group.visible !== false && V.W.group?.visible !== false && !V.W.high;
    if (on !== V.shown) { V.shown = on; ctx.gfx.visibility([V.d], on); }
    if (on && V.nm.offset.y !== V.off) { /* (the drift: v flipped, as the canvas's rows are the core's) */
      V.off = V.nm.offset.y; ctx.gfx.setParam(V.mi, 'uvT', 'float4', [V.nm.repeat.x, -V.nm.repeat.y, V.nm.offset.x, -V.off]); }
  },
});
