// The page's side of the sky, the clouds, the water and the weather, which C++ draws (kern/skies.h, kern/waters.h; the layers: gfx/layers/sky.js, clouds.js,
// space.js, precip.js, flare.js, water.js, falls.js). Aloft: one layer's struct with its pen; a frame is the air's numbers in (airK.js, once for all of
// them; the light, the clouds and the weather they read where the World keeps them: weatherK.js), the few of its own in st, one call and one send. SkyTable: the sky's table, one a World, held by the layers that read it.
import { air } from './airK.js';
import { Pen } from './gfx/pen.js';
import { show, DRAWN } from './showK.js';
import { READ_ROWS, SKY_LUT } from './sky.js';

export class Aloft {
  // kind: which (showK.js DRAWN); make(E, the air): the struct; mats: { name: id }
  constructor(ctx, kind, make, mats) { const A = air(), E = (this.E = A.E); this.p = make(E, A.p) >>> 0; this.at = E.aloftSt(this.p) >>> 0; this.buf = null; this.pen = new Pen(ctx, E, this.p); this.pen.mats(mats); this.line = show().line(DRAWN[kind], E, this.p, this.pen, ctx.def); }
  // what the page tells it, laid out as its struct says
  get st() { const b = this.E.memory.buffer; if (b !== this.buf) { this.buf = b; this.v = new Float64Array(b, this.at, 64); } return this.v; }
  // a frame of it asked for, and of the air it is in
  frame(ctx, frame, on) { Aloft.air(ctx, frame); this.line.go(on); }
  static air(ctx, { camera, n }) { air().step(ctx.flight, ctx.scene || ctx.flight?.scene, camera, n); }
  free() { if (this.p) { this.line.end(); this.E.aloftFree(this.p); } this.p = 0; }
}
// arrays into the arena (room for all of them first: a call can grow the memory, and a view made before it is lost)
export function lay(E, ...arrays) { const at = arrays.map((a) => E.aalloc(a.length * 4) >>> 0); arrays.forEach((a, i) => new (a instanceof Float32Array ? Float32Array : Uint32Array)(E.memory.buffer, at[i], a.length).set(a)); return at; }

const TABLES = new WeakMap(); // (World -> its table)
export class SkyTable {
  // the World's, held till release()
  static of(ctx) { const W = ctx.flight.world, g = ctx.gfx.raw || ctx.gfx; let T = TABLES.get(W); if (!T || !T.users || T.gfx !== g) TABLES.set(W, (T = new SkyTable(W, g))); T.users++; return T; }
  constructor(world, gfx) { this.world = world; this.gfx = gfx; this.E = air().E; this.p = this.E.tableNew() >>> 0; this.users = 0; this.pen = null; this.gen = this.bakes = this.read = -1; this.count = { bakes: 0, reads: 0, applied: 0, groundReads: 0 }; }
  // its material is here: made and baked from the next frame on
  open(ctx, mat) { const own = ctx.pen; this.ctx = ctx; this.pen = new Pen(ctx, this.E, this.p); this.pen.mats({ sky_lut: mat }); ctx.pen = own; }
  // the frame's: baked if the light or the height has changed, and what the World wants to know of it read back (it arrives a frame or two later)
  frame() {
    const { E, world: W } = this, A = W.wx, f = (k) => A.heap[A.at(k, 1)], gen = f('gen'), bakes = f('bakes'); if (!this.pen || !A.p || (gen === this.gen && bakes === this.bakes)) return; this.gen = gen; this.bakes = bakes; const s = W.sunDir, round = Math.atan2(s.z, s.x);
    const did = E.tableFrame(this.p, air().p, A.p), km = new Float64Array(E.memory.buffer, E.answer() >>> 0, 1)[0]; this.pen.send(); this.count.bakes += (did & 1) + (km > 0 ? 1 : 0); const row = (k, y) => this.ctx.gfx.readback(E.tableTarget(this.p, k), 0, y, SKY_LUT.width, 1);
    if (did & 1) Promise.all([row(0, READ_ROWS.horizon), row(0, READ_ROWS.zenith)]).then(([h, z]) => {
      if (!this.p || !A.p || gen <= this.read) return; /* (an older one arriving late) */ this.read = gen; this.count.reads++; const at = this.room(h.data, z.data);
      if (E.tableRows(this.p, air().p, at, Math.atan2(s.z, s.x))) { const o = new Float64Array(E.memory.buffer, E.answer() >>> 0, 6).slice(); A.set({ horizon: o.subarray(0, 3), zenith: o.subarray(3) }); }
      /* the colours made from the table (the haze, so the clear colour, the reflections', the water's, the clouds' and the decks' sky): the World's lighting again, its light unchanged
         (no bake again). Only when it has settled on this bake: while it keeps changing the World's next applyLighting takes these */
      if (gen === f('gen')) { W.applyLighting(); this.count.applied++; }
    });
    if (did & 2) row(1, READ_ROWS.ground).then((g) => { if (!this.p || gen !== f('gen')) return; /* (the light has changed since: its own reading follows) */ E.tableDown(air().p, this.room(g.data), km, round); this.count.groundReads++; });
  }
  room(...rows) { const at = this.E.tableRoom() >>> 0, F = new Float32Array(this.E.memory.buffer, at, SKY_LUT.width * 8); rows.forEach((r, k) => F.set(r.subarray(0, SKY_LUT.width * 4), k * SKY_LUT.width * 4)); return at; }
  release() { if (--this.users > 0) return; this.pen?.drop(); this.E.tableFree(this.p); this.p = 0; if (TABLES.get(this.world) === this) TABLES.delete(this.world); }
}
