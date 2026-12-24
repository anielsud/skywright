// The player's landing lights at night in New mode (#642 P9): the beams in the air in front of the landing lamps and
// the pool of light the landing light throws on the ground (src/navLights.js NavLights: F.nav), placed and drawn by C++ (kern/nightlamps.h). The lamps themselves
// (point sprites) are the vehicle layer's. Notes: src/gfx/layers/notes/effects.md.
//
// NavLights.update decides each beam's strength (the lamp on, the night, the haze) and the spot's; both are placed in the
// vehicle's frame. Each beam is one drawable (landing_beam_low, additive); the pool is ONE decal quad (landing_pool_low, added: a VISUAL TRADE,
// landing_low.mat's header). Per frame with the lights off (every day flight): nothing but one check. Both programs are in OUTPUTS:
// linked at the loading screen by the warm-up (src/gfx/LAYERS.md), not on approach.
import * as THREE from 'three';
import { beamGeometry } from '../../navLights.js';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { Pen } from '../pen.js';
import { WorldK } from '../../worldK.js';
import { matsOf, inFlight } from '../../thingsK.js';
import { put } from '../../worksK.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'F.nav': [{ output: 'landing_beam_low', needs: ['beams', 'navnight'] }, { output: 'landing_pool_low', needs: ['spot', 'navnight'] }],
};
export const ID = 'F.nav';
const LAMP = 31, RAY = 21; // (numbers each: kern/nightlamps.h Lamp, Ray)

// the module's side: the shapes in once, a frame's numbers
class Beams {
  constructor(ctx, K, N) {
    const E = (this.E = K.E), G = [beamGeometry(), new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)], all = (k) => put(E, Float32Array.from(G.flatMap((g) => [...g.attributes[k].array]))); this.ctx = ctx; this.N = N; this.lit = false; this.D = new Float64Array(LAMP + N.beams.length * RAY);
    this.p = E.beamsNew(N.beams.length) >>> 0; this.pen = new Pen(ctx, E, this.p, ctx.caster); this.pen.mats(ctx.M); E.penBegin(this.p); E.beamsMake(this.p, put(E, Int32Array.from(G.flatMap((g) => [g.attributes.position.count, g.index.count]))), all('position'), all('uv'), all('normal'), put(E, Uint16Array.from(G.flatMap((g) => [...g.index.array])))); this.pen.send();
    this.ends = K.ends; this.over = () => this.end(); this.ends.add(this.over); /* (out of the renderer before the World's module goes) */
  }
  frame(on) {
    const { E, N, D } = this, s = N.spot; on = on && (N.beams.some((b) => b.visible) || s?.intensity > 0); if (!on && !this.lit) return; this.lit = on; D[0] = on ? 1 : 0; D.set(N.root.matrixWorld.elements, 1);
    D[17] = 0; if (s) { D[17] = s.intensity; D.set([s.pos.x, s.pos.y, s.pos.z, s.at.x, s.at.y, s.at.z, s.distance, s.decay, s.angle, s.penumbra], 18); }
    const c = s?.color; if (c) D.set([c.r, c.g, c.b], 28); N.beams.forEach((b, i) => { const o = LAMP + i * RAY; D[o] = b.visible ? 1 : 0; D[o + 1] = b.col.r; D[o + 2] = b.col.g; D[o + 3] = b.col.b; D[o + 4] = b.k; D.set(b.m.elements, o + 5); });
    E.penBegin(this.p); const q = put(E, D); E.beamsFrame(this.p, q, q + LAMP * 8); this.pen.send();
  }
  end() { if (!this.p) return; this.ends.delete(this.over); this.pen.drop(); if (this.ctx.pen === this.pen) this.ctx.pen = null; this.E.beamsFree(this.p); this.p = 0; }
}

registerLayer({
  id: ID, views: ['flight'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) { const N = ctx.flight?.nav; if (!N) throw new Error('no landing lights'); ctx.N = N; ctx.M = await matsOf(ctx, OUTPUTS[ID]); ctx.T = null; },
  update(ctx) { const F = ctx.flight, W = F?.world, N = ctx.N; if (F?.nav !== N || !W) return; const K = WorldK.of(W); inFlight(ctx, W, K, N, () => new Beams(ctx, K, N))?.frame(ctx.on && shown(N.root)); },
  dispose(ctx) { ctx.T?.end(); },
});
