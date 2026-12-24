// The new ground's squares (src/squares.js), drawn by C++ (kern/sheets.h: a mesh a square, one draw for all that is in it; gfx/materials/squares_low.mat:
// how it looks). Which squares are drawn, near or far, is decided before (kern/squareStream.h, in the World's update), in the same frame the old
// ground there is cut away. Here: the pictures and the light as the old ground has them (the photograph, the land's cover, the tarmac's grain, the
// lots' paving above Low), told each frame.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor, samplerOf, vals } from './groundKit.js';
import { lotPaving } from './lotPaving.js';
import { groundCfg } from '../quality.js';
import { SAMPLER } from '../gfx.js';
import { noWorld, WorldK } from '../../worldK.js';
import { TODAY } from '../../groundK.js';
import { ROAD_U } from '../../roadSurface.js';
import { lookU } from '../../matLook.js';
import { wbK } from '../../airK.js';
import { Pen } from '../pen.js';
export const OUTPUTS = {
  'world.squares': [{ output: 'squares_low', maps: ['nyc'] }, { output: 'squares_pave', maps: ['nyc'], tiers: ['medium', 'high', 'ultra'] }, { output: 'squares_strip', maps: ['nyc'] }],
};
export const ID = 'world.squares';
// where the squares end: the old ground's height told along the edge, for the bank between the two (one square's a frame)
function rims(ctx) {
  const { E, p } = ctx, n = E.shRim(p), W = ctx.flight?.world; if (!n || !W?.ground) return; const Q = W.squares, k = E.shRimOf(p), a = Q.a0 + (k % Q.na), c = Q.c0 + Math.floor(k / Q.na), at = E.shRimAt(p) >>> 0, X = new Int32Array(E.memory.buffer, at, n * 5), P = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) { P[i * 2] = a * 400 + X[i * 5] / 100; P[i * 2 + 1] = c * 400 + X[i * 5 + 1] / 100; } const H = WorldK.of(W).heights(P, TODAY), F = new Float32Array(E.memory.buffer, at, n * 5); for (let i = 0; i < n; i++) F[i * 5 + 3] = H[i];
}
const NUMS = [['satSun', 3], null, ['satCliff', 4], ['satWB', 4], ['satHiR', 4], ['rockK', 4], ['rockSun', 4], ['rockRim', 4], ['rockCliff', 4], ['rockOpt', 4], ['rockShd', 4], ['rockLit', 4], ['rockVeg', 4], ['rockFace', 4], ['satFarR', 4], ['coverR', 3]]; // (kern/sheets.h Feed)

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.ground, bits: BITS.world | BITS.ground,
  async create(ctx) {
    const W = ctx.flight?.world, Q = W?.squares; if (!Q || !W.layout?.mats) return; ctx.kit = kitFor(ctx).acquire(); const paved = !!groundCfg(W.qName)?.pave, names = ['squares_low', 'squares_strip', ...(paved ? ['squares_pave'] : [])], ids = await Promise.all(names.map((n) => ctx.material(n)));
    if (paved) ctx.pave = await lotPaving(ctx).catch((e) => { console.warn('squares: no lot paving, the plain ground drawn', e); return null; });
    const E = (ctx.E = noWorld().E), p = (ctx.p = E.shNew() >>> 0); ctx.pen = new Pen(ctx, E, p); ctx.pen.mats(Object.fromEntries(names.map((n, i) => [n, ids[i]])));
    const M = W.layout.mats; ctx.U = { ...M.ground.userData.U, ...lookU(M.ground) }; ctx.grain = lookU(M.alley).tDet; ctx.reach = Q.reach;
  },
  update(ctx) {
    if (!ctx.p) return; const { E, p, U, kit } = ctx, at = E.shFeed(p) >>> 0; const pics = [U.satHi, U.satFar, U.coverTex, ctx.grain].map((h) => { const t = h?.value, id = t ? kit.tex(t) || 0 : 0; return [id, id ? samplerOf(t, kit.aniso) : 0]; });
    const F = new Float32Array(E.memory.buffer, at, 80), I = new Uint32Array(E.memory.buffer, at + 72 * 4, 10); let o = 0;
    for (const q of NUMS) { if (q) { const v = vals(U[q[0]]?.value, q[1]); if (q[0] === 'satWB') for (let i = 0; i < 3; i++) v[i] *= wbK[i]; F.set(v, o); } else F.set([U.satGain?.value ?? 1, U.satDeshade?.value ?? 0, U.satDetail?.value ?? 0, 0], o); o += 4; }
    const [near, , , far] = ctx.reach; F.set([far * 0.4, 1 / (far * 0.45), near * 0.7, 1 / (near * 0.22)], o); F[o + 4] = ROAD_U.rLamp.value;
    pics.push(ctx.pave ? [ctx.pave, SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', wrapS: 'repeat', wrapT: 'repeat', anisotropy: kit.aniso })] : [0, 0]); I.set(pics.flat()); rims(ctx); E.shFrame(p, ctx.on ? 1 : 0); ctx.pen.send();
  },
  dispose(ctx) { if (ctx.p) ctx.E.shFree(ctx.p); ctx.p = 0; ctx.kit?.release(); },
});
