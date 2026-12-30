// Readouts, the game's side (kern/readouts.h; the page: hud.js, gvision.js): what's shown is gathered and written into the border by the flight's step (kern/step.h). Here: who else is flying, the
// minimap built a little more as often as it's drawn, and its sheet lent to the page or sent in pieces.
import { here } from './linkWasm.js';
import { across } from './kernMod.js';

const SLOW = 1, HIDDEN = 4; // (readouts.h RoState)
const MAPS = new WeakMap(); let maps = 0; // (which map a sheet is of: a number each)

export class ReadoutsK {
  // way: the link's way over (linkWasm.js), where its border and memory are
  constructor(way = here) {
    const E = (this.E = way.E); this.way = way; this.p = E.roNew(way.p) >>> 0; this.map = null;
    const s = new Uint8Array(E.memory.buffer, E.roNames() >>> 0), names = String.fromCharCode(...s.subarray(0, s.indexOf(0))).trim().split(' ');
    let at = 0; this.at = {}; for (const n of names) { const [k, len] = n.split(':'); this.at[k] = at; at += +len || 1; } this.n = at;
    way.shelf.sheet = () => this.map?.px ?? null;
  }
  // the others flying: their name tags as the camera sees them; markers: them on the map (net.js); the rest of what is shown C++ gathers itself (kern/step.h readouts)
  others(camera, players, markers) {
    const { at: A } = this, b = this.E.memory.buffer; if (b !== this.b) { this.b = b; this.in = new Float64Array(b, this.E.roAt(this.p) >>> 0, this.n); } const I = this.in; I.set(camera.projectionMatrix.elements, A.proj);
    let n = 0; for (const p of players?.values() || []) { const r = p.remote?.ac; if (r && n < 5) I.set([p.id, +(r.root.visible && !r.dead), r.x.x, r.x.y, r.x.z, r.radius], A.tags + n++ * 6); } I[A.nTags] = n;
    n = 0; for (const o of markers || []) if (n < 5) I.set([o.x, o.z, o.hdg, parseInt(o.color.slice(1), 16)], A.others + n++ * 4); I[A.nOthers] = n;
  }
  // a little more of the map round it built (maptiles.js)
  near({ ac, world, onFoot, walker }) { const a = onFoot && walker ? walker : ac; this.map = world.mapTiles; this.V = this.map.update(a.x.x, a.x.z, a.v.x, a.v.z); }
  // what's new of the map's sheet: lent, right as it was built; sent (pieces), a piece a frame till it's all over
  sheet(due, pieces) {
    const M = this.map; if (!M?.p || due & HIDDEN || !(pieces || due & SLOW)) return;
    const { E, way } = this, F = M.F.E, V = this.V, news = M.news, at = E.halloc(16) >>> 0; if (!MAPS.has(M)) MAPS.set(M, ++maps);
    new Int32Array(E.memory.buffer, at, 4).set(news); if (news[2] > news[0]) M.taken();
    let px = 0; if (pieces) { E.areset(); px = across(E, F, M.at, V.n * V.n * 4); }
    E.roSheet(way.p, this.p, px, MAPS.get(M), V.n, V.x0, V.z0, V.span, at); E.hfree(at);
  }
  leave() { this.map = this.V = null; } // (a flight over: its map, and the World that has it, let go of)
  end() { if (this.p) this.E.roEnd(this.p); this.p = 0; }
}
