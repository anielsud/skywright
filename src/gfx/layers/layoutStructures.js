// The baked layout's structures in New mode (#642 P3, road structures): what src/layout/runtime.js adds to the layout's
// group beside the ground the layout layer draws (layout.js: its sink), still as three meshes in New mode. Notes:
// src/gfx/layers/notes/road-structures.md.
//
//   world.layout.structures
//     'layout walls <chunk>', 'layout block <k> walls'   the retaining walls (walls.js; a block's merged when it has more
//                          than one chunk's, the chunks' own then hidden): mats.wall, MeshStandardMaterial with the paving
//                          texture -> struct_low_tex (light per vertex, one read)
//     'layout rails <chunk> near'   the rails and sleepers of a fine chunk (railPair: colour and metalness per vertex)
//                          -> struct_low_vcol
//     'layout rails <block> ballast' the railway's bed (roadMat gravel_d, no markings) -> struct_low_det
//     'layout rails <block> deck'    rail bridges' decks and their piers (MeshStandardMaterial) -> struct_low
//     'layout rails <block> tube'    rail tunnels' tubes (DoubleSide, lit from within) -> struct_low
// Which meshes: the layout group's own 'childadded' / 'childremoved' events (three's Object3D), filtered by the names
// above: each is uploaded once when it is added and goes when it is removed (runtime.js makes a block's again when one of
// its chunks comes or goes). Per frame only the visibility runtime.js gives them (a chunk's walls hidden while its
// block's merged ones are drawn), sent when it changed; the core culls each by its box (DRAW_BOX).
// Not here: the layout's water (water.js), the cliff chunks' ground (layout.js).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { pieces, CULL2 } from './pieces.js';
/* (#642 cull2) a chunk's retaining walls, rails and portals as cull pieces of PIECES.size m squares (pieces.js): the core draws
   the squares in view (and, the rails, within RAILS.far) only */
export const PIECES = { on: CULL2.on, size: 125 };
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.layout.structures': ['struct_low', 'struct_low_tex', 'struct_low_vcol', 'struct_low_det'],
};

export const ID = 'world.layout.structures';
/* (#642 vertex cost: a fine chunk's rails and sleepers past far m (horizontally, to the mesh's box: the core's DRAW_BOX far)
   are not drawn. From the diagnostics' street pose (B, 35 m over Sixth Avenue) the rail yard west of Penn Station, one
   mesh of 247k triangles and 529k vertices ~700 m off, was a fifth of the frame's vertex work (tools/gfx/vertcount.py)
   and drew no pixel: behind the towers, every triangle of it in the frustum under a pixel's area. A sleeper (0.25 m) is
   half a pixel wide at 400 m on a 934-pixel-high 60-degree view, a rail a seventh. Pictures at A, B and the route's 2 s
   with the rails hidden: no pixel changed past the frames' own noise (strobes, traffic, wind). 0: no limit */
export const RAILS = { far: 400 };
const KIND = [[/^layout (walls \S+|block \S+ walls)$/, 'wall'], [/^layout rails \S+ near$/, 'rails'], [/^layout rails \S+ ballast$/, 'ballast'], [/^layout rails \S+ deck$/, 'deck'], [/^layout rails \S+ tube$/, 'tube']];
const kindOf = (o) => { if (!o.isMesh || !o.geometry?.attributes.position) return null; for (const [re, k] of KIND) if (re.test(o.name || '')) return k; return null; };
const OUT = { wall: 'struct_low_tex', rails: 'struct_low_vcol', ballast: 'struct_low_det', deck: 'struct_low', tube: 'struct_low' };
const f32 = (a, k) => (a.array instanceof Float32Array && a.itemSize === k && !a.isInterleavedBufferAttribute ? a.array.subarray(0, a.count * k) : Float32Array.from({ length: a.count * k }, (_, i) => a.getComponent((i / k) | 0, i % k)));
const P = (slot, type, buffer, stride) => ({ slot, type, buffer, offset: 0, stride });
const shown = (o, root) => { for (; o && o !== root.parent; o = o.parent) if (!o.visible) return false; return true; };
/* (a roadMat's detail texture: set inside its onBeforeCompile hook (runtime.js roadMat), read by calling the hook on an
   empty shader once, as layout.js uniOf) */
const detOf = (m) => { const sh = { uniforms: {}, vertexShader: '', fragmentShader: '', defines: {} }; try { m.onBeforeCompile(sh, null); } catch { /* (the hook's string replaces on empty sources) */ } return sh.uniforms.tDet?.value || null; };

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const LY = ctx.flight?.world?.layout; if (!LY?.group || !LY.mats) throw new Error('no layout');
    const g = ctx.gfx; ctx.kit = kitFor(ctx).acquire();
    const names = [...new Set(Object.values(OUT))], mats = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await ctx.material(n)])));
    const std = (mi, m, k = 1) => { const c = m.color, e = m.emissive || { r: 0, g: 0, b: 0 }; ctx.kit.set(mi, [['albedo', [c.r * k, c.g * k, c.b * k, m.metalness ?? 0]], ['emis', [e.r, e.g, e.b, m.roughness ?? 1]]]); };
    const M = {}, Lm = LY.mats;
    M.wall = { mi: ctx.instance(mats.struct_low_tex), tex: Lm.wall.map }; std(M.wall.mi, Lm.wall);
    { const t = Lm.wall.map; ctx.kit.set(M.wall.mi, [['uvT', [t?.repeat.x ?? 1, t?.repeat.y ?? 1, t?.offset.x ?? 0, t?.offset.y ?? 0]]]); }
    M.rails = { mi: ctx.instance(mats.struct_low_vcol) }; ctx.kit.set(M.rails.mi, [['albedo', [1, 1, 1, 0]], ['emis', [0, 0, 0, 0.7]]]); /* (rails 0.4, sleepers 0.95: one roughness between) */
    M.ballast = { mi: ctx.instance(mats.struct_low_det), tex: detOf(Lm.ballast) }; std(M.ballast.mi, Lm.ballast); ctx.kit.set(M.ballast.mi, [['uvT', [1, 1, 0, 0]]]);
    M.deck = { mi: ctx.instance(mats.struct_low) }; std(M.deck.mi, Lm.deck);
    M.tube = { mi: ctx.instance(mats.struct_low) }; std(M.tube.mi, Lm.tube);
    const S = ctx.S = { LY, M, items: new Map(), wasOn: null, stats: { meshes: 0, tris: 0, bytes: 0, by: {} } };
    S.add = (e) => { const o = e.child; if (kindOf(o)) S.pend.add(o); }; S.rem = (e) => { S.pend.delete(e.child); S.gone.add(e.child); };
    S.pend = new Set(LY.group.children.filter(kindOf)); S.gone = new Set();
    LY.group.addEventListener('childadded', S.add); LY.group.addEventListener('childremoved', S.rem);
  },
  update(ctx) {
    const S = ctx.S, g = ctx.gfx;
    for (const k of ['wall', 'ballast']) { const m = S.M[k]; if (m.tex && !m.bound) m.bound = ctx.kit.bind(m.mi, 'map', m.tex); } /* (the texture once its image is in) */
    for (const o of S.gone) { const it = S.items.get(o); if (it) { g.destroyDrawable(it.d); g.destroyMesh(it.mesh); S.items.delete(o); S.stats.meshes--; S.stats.tris -= it.tris; S.stats.bytes -= it.bytes; const B = S.stats.by[it.kind]; B.n--; B.tris -= it.tris; B.bytes -= it.bytes; } }
    S.gone.clear();
    for (const o of S.pend) if (o.parent === S.LY.group && !S.items.has(o)) add(ctx, o);
    S.pend.clear();
    const ready = !S.M.wall.tex || S.M.wall.bound, force = ctx.on !== S.wasOn, ds = [], vs = [];
    for (const [o, it] of S.items) { const v = ctx.on && shown(o, S.LY.group) && (it.kind !== 'wall' || ready) && (it.kind !== 'ballast' || !S.M.ballast.tex || S.M.ballast.bound); if (v !== it.sent || force) { ds.push(it.d); vs.push(v); it.sent = v; } }
    if (ds.length) g.visibility(ds, vs);
    S.wasOn = ctx.on;
  },
  dispose(ctx) {
    const S = ctx.S; if (S) { S.LY.group.removeEventListener('childadded', S.add); S.LY.group.removeEventListener('childremoved', S.rem); const g = ctx.gfx; for (const it of S.items.values()) { g.destroyDrawable(it.d); g.destroyMesh(it.mesh); } S.items.clear(); }
    ctx.kit?.release();
  },
});


// one structure mesh to the core: positions, normals and what its kind's output reads
function add(ctx, o) {
  const S = ctx.S, g = ctx.gfx, kind = kindOf(o), G = o.geometry, A = G.attributes, n = A.position.count;
  const pos = f32(A.position, 3), nor = A.normal ? f32(A.normal, 3) : new Float32Array(n * 3), attributes = [P('position', 'f32x3', 0, 12), P('custom0', 'f32x3', 1, 12)], buffers = [pos, nor];
  if (kind === 'wall') { attributes.push(P('uv0', 'f32x2', 2, 8)); buffers.push(A.uv ? f32(A.uv, 2) : new Float32Array(n * 2)); }
  /* (the rails' colour and metalness as 4 bytes a vertex, not 16: a fine chunk's rails and sleepers are the layer's biggest
     meshes, 485k triangles and 47 MB as floats round Midtown; two colours and two metalness values, exact enough in 8 bits) */
  if (kind === 'rails') { const c = A.color ? f32(A.color, 3) : null, mr = A.aMR ? f32(A.aMR, 2) : null, v4 = new Uint8Array(n * 4), q = (x) => Math.max(0, Math.min(255, Math.round(x * 255))); for (let i = 0; i < n; i++) { v4[i * 4] = c ? q(c[i * 3]) : 255; v4[i * 4 + 1] = c ? q(c[i * 3 + 1]) : 255; v4[i * 4 + 2] = c ? q(c[i * 3 + 2]) : 255; v4[i * 4 + 3] = mr ? q(mr[i * 2]) : 0; } attributes.push({ ...P('custom1', 'u8x4', 2, 4), normalized: true }); buffers.push(v4); }
  const ix = G.index ? (n > 65535 || G.index.array instanceof Uint32Array ? Uint32Array.from(G.index.array) : Uint16Array.from(G.index.array)) : (n > 65535 ? Uint32Array.from({ length: n }, (_, i) => i) : Uint16Array.from({ length: n }, (_, i) => i));
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n * 3; i += 3) { const x = pos[i], y = pos[i + 1], z = pos[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const pc = PIECES.on ? pieces(ix, pos, [0, ix.length], PIECES.size)[0] : null; /* (#642 cull2: cull pieces, as the layout's own: PIECES) */
  const mesh = g.createMesh({ vertexCount: n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes, buffers, indices: ix,
    aabb: { center: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], half: [(x1 - x0) / 2 + 0.5, (y1 - y0) / 2 + 0.5, (z1 - z0) / 2 + 0.5] } });
  const d = g.createDrawable({ mesh, mi: S.M[kind].mi, order: kind === 'tube' ? ORDER.ground + 1 : ORDER.world, layers: BITS.world, hidden: true }); /* (a tube under the ground: after it, rejected by depth where covered) */ /* (the layout's group is at the origin, never moved: freeze.js) */
  g.drawBox(d, [x0 - 0.5, y0 - 0.5, z0 - 0.5, x1 + 0.5, y1 + 0.5, z1 + 0.5], { cull: true, far: kind === 'rails' ? RAILS.far : 0 });
  if (pc?.length > 1) g.drawParts(d, pc, 0, { cull: true });
  const it0 = { kind, d, mesh, tris: ix.length / 3, sent: false, bytes: 0 }, b0 = S.stats.bytes; S.items.set(o, it0); S.stats.meshes++; S.stats.tris += ix.length / 3; S.stats.bytes += buffers.reduce((n, x) => n + x.byteLength, 0) + ix.byteLength; it0.bytes = S.stats.bytes - b0; (S.stats.by[kind] ||= { n: 0, tris: 0, bytes: 0 }).n++; S.stats.by[kind].tris += ix.length / 3; S.stats.by[kind].bytes += it0.bytes;
}

export function layoutStructStats(layers) { const S = layers?.live?.get(ID)?.ctx.S; return S ? { ...S.stats, by: JSON.parse(JSON.stringify(S.stats.by)) } : null; }
