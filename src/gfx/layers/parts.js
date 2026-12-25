// New York's placed parts (src/squares.js, kern/parts.h): elevated railways, piers, railings, lamps, signals, signs, hydrants, benches, tree pits, drawn by
// C++ (kern/partsDraw.h: all of them in one draw, those that throw a shadow in one more; gfx/materials/parts_low.mat: how they look), and the lamps' glow at
// night, as the old roads' lamps have it; and what is written on the signs (kern/boards.h), from one small picture. Here: the camera, the clock the signals go by and the tier's reach, told each frame.
import { registerLayer, registerFacts, ORDER, BITS } from '../layers.js';
import { kitFor, samplerOf } from './groundKit.js';
import { noWorld } from '../../worldK.js';
import { clockOf } from '../../trafficK.js';
import { ROAD_U } from '../../roadSurface.js';
import { Pen } from '../pen.js';
import { PTS } from '../quality.js';
import { canvasOf, pixelRatio } from '../canvasSize.js';
import { pictureOnce } from '../../pictures.js';
import { letters } from '../../signText.js';
export const OUTPUTS = { 'world.parts': [{ output: 'parts_low', maps: ['nyc'] }, { output: 'lamp_pts_low', maps: ['nyc'], needs: ['lamps'] }, { output: 'sign_low', maps: ['nyc'], needs: ['signs'] }] };
export const ID = 'world.parts';
// how much farther than Low a tier sees each part, how far off a part still throws a shadow (m), how far lamps are seen lit (m), how far a big sign is lettered (m)
export const SEE = { low: [1, 0, 1500, 350], medium: [1.3, 160, 2000, 450], high: [1.7, 260, 2600, 600], ultra: [2.3, 400, 3200, 800] };
registerFacts((g, add) => { if (g.flight?.world) add('signs', g.flight.world.squares?.index.signs); });

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world; if (!W?.squares?.index.p?.length) return; ctx.kit = kitFor(ctx).acquire(); const signs = W.squares.index.signs > 0, names = ['parts_low', 'lamp_pts_low', ...(signs ? ['sign_low'] : [])], ids = await Promise.all(names.map((n) => ctx.material(n)));
    const E = (ctx.E = noWorld().E), p = (ctx.p = E.pdNew() >>> 0); ctx.pen = new Pen(ctx, E, p); ctx.pen.mats(Object.fromEntries(names.map((n, i) => [n, ids[i]]))); ctx.see = SEE[W.qName] || SEE.medium;
    if (signs) { const L = letters(), q = E.halloc(L.byteLength) >>> 0; new Float32Array(E.memory.buffer, q, L.length).set(L); E.pdLetters(p, q); E.hfree(q); const im = await pictureOnce('signs-text'), t = ctx.texture({ width: im.width, height: im.height, format: 'rgba8', levels: Math.floor(Math.log2(im.width)) + 1, webUpload: true }); ctx.gfx.flush(); ctx.gfx.uploadImage(t, im); im.close?.(); ctx.gfx.generateMipmaps(t); ctx.text = t; }
    W.squares.drawn = (what, m = null) => { const q = m ? E.halloc(128) >>> 0 : 0; if (q) new Float64Array(E.memory.buffer, q, 16).set(m); const v = E.pdCount(p, what, q); if (q) E.hfree(q); return v; }; /* (tools and tests: kern/partsDraw.h pdCount) */
  },
  update(ctx, { camera }) {
    if (!ctx.p) return; const { E, p, kit } = ctx, W = ctx.flight.world, at = E.pdFeed(p) >>> 0, [see, shade, glow, read] = ctx.see, c = camera.position, g = W.roadGroup?.userData.lampMat, t = g?.map, id = t ? kit.tex(t) || 0 : 0, map = id ? [id, samplerOf(t, 0)] : [0, 0];
    new Float64Array(E.memory.buffer, at, 8).set([c.x, c.y, c.z, clockOf(W), ROAD_U.rLamp.value, see, ctx.casts ? shade : 0, glow]);
    new Float32Array(E.memory.buffer, at + 64, 12).set([(g?.size ?? 3) * PTS.k, 1, g?.opacity ?? 0, 1, (canvasOf()?.height || 2) / 2, pixelRatio(), 0, 0, ...(g ? [g.color.r, g.color.g, g.color.b] : [0, 0, 0]), 0]); new Uint32Array(E.memory.buffer, at + 112, 4).set([...map, ctx.on ? 1 : 0, ctx.text || 0]); new Float64Array(E.memory.buffer, at + 128, 1)[0] = read; E.pdFrame(p); ctx.pen.send();
  },
  dispose(ctx) { if (ctx.p) ctx.E.pdFree(ctx.p); ctx.p = 0; ctx.kit?.release(); },
});
