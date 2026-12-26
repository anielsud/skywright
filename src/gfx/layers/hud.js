// The fighter's head-up display on the combiner glass of the player's own aircraft, drawn by C++ (kern/hud.h; the glass and its numbers: src/liveHud.js). Here: the ladder's
// and the heading scale's pictures, the numbers given again where they changed, and once a frame where each glass is and what the aircraft tells it. Notes: src/gfx/layers/notes/effects.md.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { Pen } from '../pen.js';
import { show, DRAWN } from '../../showK.js';
import { keep, letGo } from '../../lentK.js';
import { put } from '../../worksK.js';
import { matsOf } from '../../thingsK.js';
import { hudPicture, hudWatched, FIGURES } from '../../liveHud.js';
import { SOLO } from '../../solo.js';
import { shown } from '../../place.js';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = { 'F.hud': [{ output: 'hud_low', needs: ['hud'] }] };
const SEEN = 22; // (kern/hud.h GlassSeen)

function pictureOf(ctx, { w, h, d }) { const g = ctx.gfx, levels = Math.floor(Math.log2(Math.max(w, h))) + 1, id = ctx.texture({ width: w, height: h, format: 'r8', levels }); g.textureData(id, d, { width: w, height: h }); if (levels > 1) g.generateMipmaps(id); return id; }
// a glass's numbers in the renderer: all of them the first time, then the parts drawn since (kern/screens.h Figures)
function figures(ctx, g) {
  const { E, p, news } = g.numbers, G = ctx.gfx; let id = ctx.told.get(g); if (id && !news.length) return id; const bytes = (at, n) => new Uint8Array(E.memory.buffer, at >>> 0, n);
  if (!id) { id = ctx.texture({ width: FIGURES, height: FIGURES, format: 'r8', levels: Math.log2(FIGURES) + 1 }); ctx.told.set(g, id); G.textureData(id, bytes(E.figuresPicture(p), FIGURES * FIGURES), { width: FIGURES, height: FIGURES }); }
  else { E.areset(); for (const [x, y, width, height] of news) G.textureData(id, bytes(E.figuresPart(p, x, y, width, height), width * height), { x, y, width, height }); } news.length = 0; G.generateMipmaps(id); return id;
}
registerLayer({
  id: 'F.hud', views: ['flight'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) { const F = ctx.flight, X = F?.effects; if (!F?.ac || !X) throw new Error('no vehicle'); const M = await matsOf(ctx, ['hud_low']), E = (ctx.E = X.E); /* (the flight's module) */ keep(E); ctx.ac = F.ac; ctx.solos = null; ctx.glass = []; ctx.told = new Map(); /* (each glass's numbers, as the renderer has them) */ ctx.p = E.hudNew(pictureOf(ctx, hudPicture('jet-ladder')), pictureOf(ctx, hudPicture('jet-tape'))) >>> 0; (ctx.pen = new Pen(ctx, E, ctx.p)).mats(M); ctx.line = show().line(DRAWN.hud, E, ctx.p, ctx.pen, ctx.def); },
  update(ctx, { camera }) {
    const { E, p } = ctx, B = ctx.ac.built; if (!p || ctx.flight.ac !== ctx.ac || !B) return; if (B.solos !== ctx.solos) this.glasses(ctx, B.solos);
    const G = ctx.glass, n = G.length; if (n) {
      const V = new Float64Array(E.memory.buffer, ctx.seen, 3 + n * SEEN), e = camera.matrixWorld.elements; V[0] = e[12]; V[1] = e[13]; V[2] = e[14];
      for (let k = 0; k < n; k++) { const g = G[k], o = 3 + k * SEEN, on = ctx.on && !!g.parent && shown(g); V[o] = on ? 1 : 0; if (!on) continue; g.updateMatrixWorld(); figures(ctx, g); V[o + 1] = hudWatched(g) ? 1 : 0; V.set(g.says, o + 2); V.set(g.matrixWorld.elements, o + 6); }
      ctx.line.go(true);
    }
  },
  // the aircraft's glasses, new ones (it has been built again)
  glasses(ctx, solos) {
    const { E, p } = ctx; ctx.solos = solos; E.penBegin(p); E.hudClear(p); ctx.pen.send(); E.penBegin(p); /* (what wore its numbers goes before them) */ for (const [, id] of ctx.told) ctx.gfx.destroyTexture(id), ctx.own.texture.splice(ctx.own.texture.indexOf(id), 1); ctx.told.clear(); ctx.glass = solos.filter((q) => q.what === SOLO.HUD).map((q) => q.mesh);
    for (const g of ctx.glass) { const P = g.geometry.attributes.position, ix = g.geometry.index, t = figures(ctx, g), n = ix ? ix.count : P.count, a = put(E, Float32Array.from(P.array)), b = put(E, ix ? Uint16Array.from(ix.array) : Uint16Array.from({ length: n }, (_, i) => i)); E.hudGlass(p, a, P.count, b, n, put(E, g.boxes), t); }
    ctx.pen.send(); ctx.seen = E.hudSeen(p) >>> 0;
  },
  dispose(ctx) { if (ctx.p) { ctx.line.end(); ctx.E.hudFree(ctx.p); letGo(ctx.E); } },
});
