// The airfield's moving things, the page's side of kern/airfield.h: the radar, the windsock, the beacon, the PAPI, the rabbit, and which
// form of the terminal area is drawn. Each call is one thing's frame: nothing, or the core's finished records handed on.
import * as THREE from 'three';
import { noWorld } from './worldK.js';
import { putIn } from './kernMod.js';
import { ALS } from './airportKit.js';

export const NEAR = 1, PARKED = 2, MID = 4, FAR = 8, NEVER = 0; // (kern/airfield.h AS_*)
export const RADAR = 0, SOCK = 1, BEACON = 2, PAPI = 3, RABBIT = 4, AREA = 5; // (again)
const BLINK = [0xffffff, 0x40ff80].flatMap((h) => [...new THREE.Color(h).multiplyScalar(5).toArray(), 1]), STILL = 6000; // (the radar's 5 m arm and the 4 m sock, this far off: their turning is under a pixel)
const zoomOf = (c) => (c.isPerspectiveCamera ? c.fov / 60 / (c.zoom || 1) : 1), v3 = (v) => [v.x, v.y, v.z];
const all = new WeakMap(); // World -> its field

export class AirfieldK {
  static of(W) { let f = all.get(W); if (!f) all.set(W, (f = new AirfieldK(W))); f.users++; return f; }
  // the World's own things as world.js placed them
  constructor(W) {
    const E = (this.E = noWorld().E), L = W.airportLOD; this.W = W; this.users = 0;
    E.areset(); this.p = E.fieldNew(putIn(E, Float64Array.from([...v3(W.radar.position), ...v3(W.sock.position), ...v3(W.papiAt), ...BLINK, STILL, ...v3(L.centre), L.dist]), E.aalloc), ALS.rows, W.rabbit.geometry.attributes.position.count / ALS.rows) >>> 0; this.O = E.answer() >>> 0;
  }
  park(lod) { this.E.fieldPark(this.p, lod.centre.x, lod.centre.y, lod.centre.z, lod.dist); }
  add(id, form) { this.E.fieldAdd(this.p, id, form); }
  again(k) { this.E.fieldAgain(this.p, k); }
  // a frame of each; again: the layer was hidden or shown at once, so what is drawn is said again
  area(g, cam, on, again) { const p = cam.position; if (this.E.fieldForms(this.p, p.x, p.y, p.z, zoomOf(cam), on ? 1 : 0, again ? 1 : 0)) this.send(g); }
  radar(g, d, cam) { const p = cam.position; if (this.E.fieldRadar(this.p, d, this.W.t, p.x, p.y, p.z, zoomOf(cam))) this.send(g); }
  sock(g, d, cam) { const p = cam.position, a = this.W.windBase, b = this.W.gust; if (this.E.fieldSock(this.p, d, a.x + b.x, a.y + b.y, a.z + b.z, p.x, p.y, p.z, zoomOf(cam))) this.send(g); }
  beacon(g, mi, pid) { if (this.E.fieldBeacon(this.p, mi, pid, this.W.t)) this.send(g); }
  papi(g, d, cam) { const p = cam.position; if (this.E.fieldPapi(this.p, d, p.x, p.y, p.z)) this.send(g); }
  rabbit(g, d, on, again) { if (this.E.fieldRabbit(this.p, d, this.W.t, on ? 1 : 0, again ? 1 : 0)) this.send(g); }
  send(g) {
    const E = this.E, q = E.fieldTape(this.p) >>> 0, [w, n, s] = new Float64Array(E.memory.buffer, this.O, 3); if (n) g.records(E.memory.buffer, q, w, n);
    if (s) g.visibilityRaw(new Uint32Array(E.memory.buffer, E.fieldShow(this.p) >>> 0, s));
  }
  // which forms are drawn (tools)
  get forms() { this.E.fieldTape(this.p); return new Float64Array(this.E.memory.buffer, this.O, 4)[3]; }
  release() { if (--this.users > 0) return; this.E.fieldFree(this.p); this.p = 0; all.delete(this.W); }
}
