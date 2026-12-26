// What a flight's frame draws, in one call (kern/show.h). A layer puts what it draws in the list once (line) and, a frame, writes what changed of its numbers where the C++ reads them
// and says it is up (go); then the list is walked in C++ and what all of it wrote is handed to the renderer as one tape (frame: src/gfx/layers.js, after every layer's update).
// What isn't a frame's (a mesh made, a picture come, a tile gone) a layer still sends by itself, before that: src/gfx/pen.js.
import { noWorld } from './worldK.js';
import { CABIN } from './cabinLight.js';
import { PLANE_FX } from './planeMaterials.js';
import { STEP } from './stepClock.js';
import { canvasOf } from './gfx/canvasSize.js';
import { Matrix4 } from 'three';

export const DRAWN = Object.fromEntries(['things', 'land', 'chunks', 'air', 'slots', 'dome', 'cumulus', 'decks', 'cloudSea', 'drops', 'flare', 'sea', 'ribbons', 'falls', 'farLand', 'trees', 'canopy', 'effects', 'flash', 'screen', 'shade', 'hud', 'beams', 'city', 'homes', 'tracks', 'river'].map((k, i) => [k, i])); // (kern/show.h Drawn)
const V = 2, OUT = 34, WORDS = 40, COMMON = 63, SHOW = 70, ACCOUNT = 13; // (its Shown, Common, Show, Account)
const zoomOf = (c) => (c.isPerspectiveCamera ? c.fov / 60 / (c.zoom || 1) : 1), _pv = new Matrix4();

// something drawn: v: its numbers, by its kind (kern/show.h drawLine)
class Line {
  constructor(list, E, p, at, pen, def, id) { this.list = list; this.E = E; this.p = p; this.at = at; this.pen = pen; this.def = def; this.id = id; this.buf = null; this.done = null; } // (done: what the page does once it is drawn, given what came out of it)
  get f() { const b = this.E.memory.buffer; if (b !== this.buf) { this.buf = b; this.all = new Float64Array(b, this.at, WORDS); this.nums = this.all.subarray(V, OUT); } return this.all; }
  get v() { return this.f && this.nums; }
  get out() { return this.f.subarray(OUT); }
  // drawn in the frame to come; on: to be seen
  go(on) { const f = this.f; f[0] = this.list.n; f[1] = on ? 1 : 0; this.list.asked(this); }
  end() { this.list.out(this); }
}
class ShowK {
  constructor() { this.E = noWorld().E; this.p = this.E.showNew() >>> 0; this.lines = new Map(); this.homes = new Map([[this.E, 0]]); this.n = this.ids = 1; this.up = new Set(); this.then = []; this.any = false; this.buf = null; this.air = 0; } // (homes: whose a line is; up: the Worlds' modules with one in the frame to come; then: what is to be done after it)
  // p's (a struct of the module E, a Kit first) put in where its layer comes among the rest
  line(kind, E, p, pen, def) { let home = this.homes.get(E); if (home === undefined) this.homes.set(E, (home = ++this.ids)); const id = ++this.ids, l = new Line(this, E, p, this.E.showPut(this.p, kind, p, home, def?.place ?? 0, id) >>> 0, pen, def, id); this.lines.set(id, l); return l; }
  out(l) { if (!this.lines.delete(l.id)) return; this.E.showOut(this.p, l.at); if (l.E !== this.E && ![...this.lines.values()].some((q) => q.E === l.E)) { this.homes.delete(l.E); this.up.delete(l.E); } }
  asked(l) { this.any = true; if (l.E !== this.E) this.up.add(l.E); if (l.done) this.then.push(l); }
  get heap() { const b = this.E.memory.buffer; if (b !== this.buf) { this.buf = b; this.c = new Float64Array(b, this.p, SHOW); } return this.c; }
  common(camera) {
    const c = this.heap, S = CABIN.uCabinSunDir.value; c[0] = camera ? 1 : 0; if (camera) { const e = camera.position, h = canvasOf()?.height || 0; c[1] = e.x; c[2] = e.y; c[3] = e.z; c[4] = zoomOf(camera); c[5] = camera.isPerspectiveCamera && h ? (2 * Math.tan((camera.fov * Math.PI) / 360)) / (camera.zoom || 1) / h : 0; if (camera.isCamera) { c[0] = 2; c.set(camera.projectionMatrix.elements, 6); c.set(camera.matrixWorldInverse.elements, 22); c.set(_pv.copy(camera.matrixWorld).invert().premultiply(camera.projectionMatrix).elements, 38); } }
    c[54] = S.x; c[55] = S.y; c[56] = S.z; c[57] = CABIN.uCabinSunBake.value; c[58] = CABIN.uCabinNight.value; c[59] = PLANE_FX.navTime.value; c[60] = PLANE_FX.navNight.value; c[61] = STEP.on ? 1 : 0; c[62] = this.air;
  }
  // the frame: all that said it is up, to the renderer g. failed(a layer's id, what it threw): what throws isn't drawn, the rest is
  frame(g, { camera = null } = {}, failed = (id, e) => { throw e; }) {
    if (!this.any) return; this.any = false; this.common(camera); this.heap[COMMON] = this.n; const then = this.then.splice(0), bad = new Set(), Es = this.up.size ? [...this.up] : [this.E]; this.up.clear();
    try {
      Es.forEach((E, k) => { for (let after = 0; ;) { let e = null; try { E.showFrame(this.p, this.homes.get(E), k ? 0 : 1, after); } catch (x) { e = x; } this.send(g); if (!e) break; const l = this.lines.get(this.heap[COMMON + 6]); if (!l) throw e; after = l.at; bad.add(l); failed(l.def?.id, e); } });
    } finally { this.n++; }
    for (const l of then) if (!bad.has(l) && this.lines.has(l.id)) { const P = g.packet; if (P) P.tag = l.def?.id || ''; try { l.done(l.out); } catch (e) { failed(l.def?.id, e); } finally { if (P) P.tag = ''; } }
  }
  // what was written, and the lines' accounts of it: how far on the tape each one's goes, and what the page counts (Pen.told)
  send(g) {
    const c = this.heap, at = c[COMMON + 1], n = c[COMMON + 2], [tape, words, count] = c.subarray(COMMON + 3, COMMON + 6), whose = []; if (!n) return; const T = new Float64Array(this.E.memory.buffer, at, n * ACCOUNT).slice();
    for (let k = 0; k < T.length; k += ACCOUNT) { const l = this.lines.get(T[k]); l?.pen?.told(T, k + 2); whose.push(T[k + 1], l?.def?.id || ''); } if (count) g.records(this.E.memory.buffer, tape, words, count, whose);
  }
}
let one = null; export const show = () => (one ||= new ShowK()); // (as long as the page, in the module no World is in)
