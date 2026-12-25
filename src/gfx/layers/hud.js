// The fighter's head-up display on the combiner glass of the player's own aircraft, drawn by C++ (kern/hud.h; the glass and its canvas of numbers: src/liveHud.js). Here: the ladder's
// and the heading scale's pictures, the canvas given again where its numbers changed, and once a frame where each glass is and what the aircraft tells it. Notes: src/gfx/layers/notes/effects.md.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { Pen } from '../pen.js';
import { keep, letGo } from '../../lentK.js';
import { put } from '../../worksK.js';
import { matsOf } from '../../thingsK.js';
import { hudPicture, hudWatched } from '../../liveHud.js';
import { SOLO } from '../../solo.js';
import { shown } from '../../place.js';
import { Pictures } from './vehicleShow.js';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = { 'F.hud': [{ output: 'hud_low', needs: ['hud'] }] };
const SEEN = 22; // (kern/hud.h GlassSeen)

function pictureOf(ctx, { w, h, d }) { const g = ctx.gfx, levels = Math.floor(Math.log2(Math.max(w, h))) + 1, id = ctx.texture({ width: w, height: h, format: 'r8', levels }); g.textureData(id, d, { width: w, height: h }); if (levels > 1) g.generateMipmaps(id); return id; }
registerLayer({
  id: 'F.hud', views: ['flight'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) { const F = ctx.flight, X = F?.effects; if (!F?.ac || !X) throw new Error('no vehicle'); const M = await matsOf(ctx, ['hud_low']), E = (ctx.E = X.E); /* (the flight's module) */ keep(E); ctx.ac = F.ac; ctx.solos = null; ctx.glass = []; ctx.pics = new Pictures(ctx); ctx.p = E.hudNew(pictureOf(ctx, hudPicture('jet-ladder')), pictureOf(ctx, hudPicture('jet-tape'))) >>> 0; new Pen(ctx, E, ctx.p).mats(M); },
  update(ctx, { camera }) {
    const { E, p, pics } = ctx, B = ctx.ac.built; if (!p || ctx.flight.ac !== ctx.ac || !B) return; E.penBegin(p); if (B.solos !== ctx.solos) this.glasses(ctx, B.solos);
    const G = ctx.glass, n = G.length; if (n) {
      const V = new Float64Array(E.memory.buffer, E.hudSeen(p) >>> 0, 3 + n * SEEN), e = camera.matrixWorld.elements; V[0] = e[12]; V[1] = e[13]; V[2] = e[14];
      for (let k = 0; k < n; k++) { const g = G[k], o = 3 + k * SEEN, on = ctx.on && !!g.parent && shown(g); V[o] = on ? 1 : 0; if (!on) continue; g.updateMatrixWorld(); pics.again(g.numbers); V[o + 1] = hudWatched(g) ? 1 : 0; V.set(g.says, o + 2); V.set(g.matrixWorld.elements, o + 6); }
      E.hudFrame(p);
    }
    ctx.pen.send();
  },
  // the aircraft's glasses, new ones (it has been built again)
  glasses(ctx, solos) {
    const { E, p, pics } = ctx; ctx.solos = solos; E.hudClear(p); ctx.pen.send(); E.penBegin(p); /* (what wore a canvas goes before it) */ for (const g of ctx.glass) pics.leave(g.numbers); ctx.glass = solos.filter((q) => q.what === SOLO.HUD).map((q) => q.mesh);
    for (const g of ctx.glass) { const P = g.geometry.attributes.position, ix = g.geometry.index, t = pics.take(g.numbers), n = ix ? ix.count : P.count, a = put(E, Float32Array.from(P.array)), b = put(E, ix ? Uint16Array.from(ix.array) : Uint16Array.from({ length: n }, (_, i) => i)); E.hudGlass(p, a, P.count, b, n, put(E, g.boxes), t); } pics.sweep();
  },
  dispose(ctx) { if (ctx.p) { ctx.E.hudFree(ctx.p); letGo(ctx.E); } },
});
