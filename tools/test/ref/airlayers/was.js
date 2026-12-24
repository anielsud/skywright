// What the layers here asked of the compiled code and of vehicle.js, as they asked it: tables of what is drawn, read from where the module has it now (kern/traffic.h Out).
import * as THREE from 'three';
import { ORDER } from '../../../../src/gfx/layers.js';
import { VEH_LOD } from '../../../../src/gfx/layers/vehicle.js';
import { ALS } from '../../../../src/airportKit.js';
import { FieldRef } from '../airfield.js';

export * from './drawn.js';

// ---- the airfield's moving things (kern/airfield.h), by the JavaScript they were first (../airfield.js), sent as they were
export const NEAR = 1, PARKED = 2, MID = 4, FAR = 8, NEVER = 0, RADAR = 0, SOCK = 1, BEACON = 2, PAPI = 3, RABBIT = 4, AREA = 5;
export class AirfieldK {
  static of(W) { return new AirfieldK(W); }
  constructor(W) { this.W = W; this.D = []; const L = W.airportLOD; this.R = new FieldRef({ radar: W.radar.position, sock: W.sock.position, papi: W.papiAt, area: L.centre, areaDist: L.dist, across: W.rabbit.geometry.attributes.position.count / ALS.rows }); this.forms = 0; }
  park(lod) { this.R.park = new this.R.area.constructor(lod.dist, lod.centre); } again() {} release() {} add(id, form) { this.D.push([id, form]); }
  now(cam) { const { R, W } = this; R.t = W.t; R.wind.copy(W.windBase).add(W.gust); R.update(cam); return R; }
  area(g, cam, on) { const R = this.now(cam), f = !on ? 0 : R.area.isFar ? FAR : NEAR | (R.park?.isFar ? MID : PARKED); this.forms = f; g.visibility(this.D.map(([d]) => d), this.D.map(([, b]) => (b & f) !== 0)); }
  put(g, d, o) { o.updateMatrix(); g.xformList([d], new Float32Array(o.matrix.elements)); }
  radar(g, d, cam) { this.put(g, d, this.now(cam).radar); } sock(g, d, cam) { this.put(g, d, this.now(cam).sock); } beacon(g, mi) { g.setParam(mi, 'diffuse', 'float4', [...this.now(FAR_OFF).beacon.toArray(), 1]); }
  papi(g, d, cam) { const w = this.now(cam).white.reduce((s, x) => s + x, 0); g.drawRange(d, w * 4, 4); } rabbit(g, d, on) { const R = this.now(FAR_OFF).rabbit, i = R.findIndex((v) => v > 0), n = R.length / ALS.rows; if (i >= 0) g.drawRange(d, i * n, n); g.visibility([d], on && i >= 0); }
}
const FAR_OFF = new THREE.PerspectiveCamera();

// ---- vehicle.js's levels
/* (#642 vehicles rest) the same test for another layer's vehicle: a level err m off, at p (or dist m away) */
export function lodOk(camera, p, err, was, dist) {
  if (!camera?.isPerspectiveCamera) return false;
  const H = globalThis.document?.getElementById('c')?.height || 0; if (!H) return false;
  const pix = 2 * Math.tan((camera.fov * Math.PI) / 360) / (camera.zoom || 1) / H, d = dist ?? camera.position.distanceTo(p);
  return err / Math.max(1e-3, d) < VEH_LOD.px * pix * (was ? 1.1 : 1 / 1.1);
}

/* a leanOther record's levels by piece: each range a piece (boxes[k]: its world box), the full lists drawn within near m
   of it and the chase-view ones beyond (SG_PARTS_WITHIN / BEYOND: a second drawable per slot); without a second level,
   cull pieces only. The new drawables join R.ps (lod: true) */
export function levelPieces(ctx, R, boxes, near) {
  const g = ctx.gfx, L = R.L, runs = L.runs;
  const partsOf = (base, counts) => { const out = []; let o = base; counts.forEach((c, k) => { if (c) out.push({ offset: o, count: c * 3, box: boxes[k] }); o += c * 3; }); return out; };
  for (const p of R.ps.slice()) {
    const fallP = p.k === 4, full = partsOf(p.full[0], fallP ? runs.full[4] : runs.full[p.k]);
    if (!R.lod || !p.lod) { if (full.length) g.drawParts(p.d, full, 0, { cull: true }); continue; }
    if (full.length) g.drawParts(p.d, full, near, { cull: true, level: 'within' });
    if (!p.full[1]) p.n = 0;
    if (!p.lod[1]) continue; /* (no chase-view triangles in this slot: none drawn beyond near; a drawable of 0 indices would draw the whole mesh) */
    const lod = partsOf(p.lod[0], fallP ? runs.lod[4] : runs.lod[p.k]), mesh = fallP ? R.fall.mesh : L.mesh;
    const d = ctx.drawable({ mesh, mi: p.I.mi, culling: false, offset: p.lod[0], count: p.lod[1] });
    if (p.I.blend || p.I.kind === 'lean_glass' || p.I.kind === 'lean_decal' || p.I.kind === 'lean_unlit') g.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
    if (lod.length) g.drawParts(d, lod, near, { cull: true, level: 'beyond' });
    R.ps.push({ d, I: p.I, full: p.lod, lod: null, n: p.lod[1], k: p.k, level: true });
  }
}
/* a leanOther record's level chosen by its layer (a moving vehicle: the boats, the traffic): the chase-view lists or the full */
export function setLod(ctx, R, want) {
  if (!R.lod || R.want === want) return; R.want = want;
  for (const p of R.ps) { const r = want && p.lod ? p.lod : p.full; p.n = r[1]; if (r[1]) ctx.gfx.drawRange(p.d, r[0], r[1]); }
}
