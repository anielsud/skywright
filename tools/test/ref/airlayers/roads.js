// (tools/test/roadtilesk.js: the layer as it was when the road tiles were three.js meshes: src/gfx/layers/roads.js of 774c0fcfb, over ref/roads/page.js's)
import { def } from './defs.js';
import { ORDER, BITS } from '../../../../src/gfx/layers.js';
import { kitFor } from '../../../../src/gfx/layers/groundKit.js';
import { LandK, KIND, LADDER } from '../../../../src/landK.js';
import { floatsOf } from '../../../../src/threeFast.js';

const ID = 'world.roadGroup.ribbons';
const LAY = BITS.world | BITS.ground;
const OUT = { tarmac: ['street_low_tarmac_vl', 'street_low_tarmac_vl_lamp'], deck: ['street_low_tarmac_vl', 'street_low_tarmac_vl_lamp'], walk: ['street_low_walk_lean_cut', 'street_low_walk_lean_lamp_cut'], shoulder: ['street_low_shoulder_vl'], path: ['path_low_vl'] };
const KINDS = Object.keys(OUT);
const materials = async (ctx, names) => Object.fromEntries(await Promise.all([...new Set(names)].map(async (n) => [n, await ctx.material(n)])));

// a kind's skin from its three material (roadSurface.js: userData.U). The shoulder's gravel is its surfTex, its tint its rTint. rough.x is the light's
// roughness per vertex: the tarmac's per-pixel one is 0.96 off the wheel tracks, 0.84 on them
function skinOf(K, kind, m, cut = true) {
  const U = m.userData?.U || {}, o = { em: K.own(m, 'emissive', 3), cut, slope: m.polygonOffset ? m.polygonOffsetFactor : 0, step: m.polygonOffset ? m.polygonOffsetUnits : 0 };
  if (kind === 'path') return K.path(KIND.path, U, o);
  if (kind === 'shoulder') return K.street(KIND.shoulder, U, { ...o, tint: 'gTint', surf: 'gD', rough: [1, 0] });
  if (kind === 'walk') return K.street(KIND.walkCut, U, { ...o, surf: 'sD', rough: [m.roughness ?? 0.85, 0] });
  return K.street(KIND.tarmac, U, { ...o, surf: 'rD', rough: [0.93, 0] });
}
/* (the ribbons' vertex layout, street_low.mat / path_low.mat, in kern/land.h ribbon's order) */
const SLOTS = [['position', 3], ['normal', 3], ['uv', 2], ['rinfo', 3], ['rjunc', 4]];
const idxOf = (g, n) => { const a = g.index?.array, T = n > 65535 || a instanceof Uint32Array ? Uint32Array : Uint16Array; return a ? (a instanceof T ? a : T.from(a)) : T.from({ length: n }, (_, i) => i); };
const boxOf = (g) => { if (!g.boundingBox) g.computeBoundingBox(); const { min, max } = g.boundingBox; return Float32Array.of(min.x, min.y, min.z, max.x, max.y, max.z); };
// a mesh handed over: its set's number. split: where its kerbs start; far: drawn only so far off; at: where it stands
function ribbon(K, skin, geo, { skirt = false, split = 0, far = true, at = null } = {}) {
  const n = geo.attributes.position.count, A = SLOTS.map(([k], i) => { const a = geo.attributes[k]; return a && !(skirt && i) ? K.tmp(floatsOf(a)) : 0; }), ix = idxOf(geo, n);
  return K.E.laRibbon(K.p, skin, n, K.tmp(Uint32Array.from(A)), K.tmp(ix), ix.length, ix instanceof Uint32Array ? 1 : 0, K.tmp(boxOf(geo)), split, far ? 1 : 0, at ? K.tmp(Float32Array.from(at)) : 0);
}

def({
  id: ID, views: ['flight'], life: 'world', order: ORDER.ground, bits: LAY,
  async create(ctx) {
    const W = ctx.flight?.world, G = W?.roadGroup, S = G?.userData.structs, RB = G?.userData.ribbonMats; if (!S || !RB) throw new Error('no road group ribbon materials');
    ctx.kit = kitFor(ctx).acquire(); const kinds = KINDS.filter((k) => RB[k]), skirt = RB.skirt && !W.loc.city ? RB.skirt : null, M = await materials(ctx, [...kinds.flatMap((k) => OUT[k]), ...(skirt ? LADDER.core : [])]);
    const K = (ctx.K = new LandK(ctx.kit)), skins = new Map(); for (const k of kinds) if (!skins.has(RB[k])) skins.set(RB[k], skinOf(K, k, RB[k])); /* (an alley's tarmac is the tarmac: one kind a material) */
    if (skirt) skins.set(skirt, K.terrain(KIND.core, skirt.userData.U, skirt, { slope: skirt.polygonOffsetFactor ?? -1, step: skirt.polygonOffsetUnits ?? -1 }));
    K.open(ctx, M); K.E.laReach(K.p, S.D, RB.WALK_D, RB.KERB_D, 0.21 * S.TILE); /* (from the tile's circle to its box's nearest point) */
    ctx.R = { G, skirt, skins, tiles: new Map() }; /* tiles: a road tile -> { n, sets: its meshes -> their sets } */
  },
  update(ctx) {
    const { R, K } = ctx; K.feed(); K.begin();
    for (const t of R.G.userData.tiles) { if (!t.built) continue; let r = R.tiles.get(t); if (r?.n === t.meshes.length) continue; if (!r) R.tiles.set(t, (r = { n: -1, sets: new Map() })); sync(ctx, t, r); }
    K.send(); K.frame(ctx.on && R.G.visible !== false);
  },
  dispose(ctx) { ctx.K?.free(); ctx.kit?.release(); },
});
// a tile's ribbon meshes against what is drawn of it: new ones in, gone ones out
function sync(ctx, t, r) {
  const { R, K } = ctx, walks = new Map((t.walks || []).map((k) => [k.m, k.split])), live = new Set(); r.n = t.meshes.length;
  for (const m of t.meshes) {
    const skirt = m.material === R.skirt, skin = m.isMesh && !m.isInstancedMesh ? R.skins.get(m.material) : undefined; if (skin === undefined || (skirt && (m.userData?.standIn || !m.geometry.attributes.position.count))) continue;
    live.add(m); if (r.sets.has(m)) continue; r.sets.set(m, ribbon(K, skin, m.geometry, { skirt, split: walks.get(m) ?? 0 })); ctx.letGo(m.geometry); /* (#642 keep meshes: kept for the World, its arrays let go: gpuFree.js coreSent) */
  }
  for (const [m, st] of r.sets) if (!live.has(m)) { K.E.laGone(K.p, st); r.sets.delete(m); }
}

