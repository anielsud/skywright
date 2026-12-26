// What is being put on the vehicle in the hangar, see-through where the pointer has it: a part built on the page (hangar.js placeGhost), whose meshes are handed to the room C++ draws
// (kern/shed.h), over whatever stands there. When there's none, nothing is asked.
import { put } from './worksK.js';
import { floatsOf } from './threeFast.js';
import { shown } from './place.js';
import { indexOf, boxOf } from './gfx/layers/threeKit.js';

const FLAT = 5, OVER = 6, ROW = 31; // (kern/shed.h: its kinds, its Line)

export class GhostK {
  // C: the room's, set up (stageK.js drawn)
  constructor(C) { this.C = C; this.of = new Map(); this.n = 0; }
  // the group it is, or none
  now(root) {
    const { C, of } = this, { E, p, pen } = C; if (!root && !of.size) return; this.n++; let sent = false; const say = (f) => { E.penBegin(p); f(); pen.send(); sent = true; }; /* (each sent by itself: what it reads lies in the arena, the next one's in the same place) */
    root?.traverse((o) => { if (!o.isMesh || !o.geometry?.attributes.position?.count || of.has(o)) return; say(() => of.set(o, { i: this.piece(o), at: 0 })); });
    for (const [o, q] of of) { let r = o; while (r && r !== root) r = r.parent; if (r) { q.at = this.n; continue; } say(() => E.shedGone(p, q.i)); of.delete(o); }
    if (sent) E.atrim(); if (!of.size) return;
    const bank = E.shedRows(p) >>> 0, F = new Float32Array(E.memory.buffer); for (const [o, { i }] of of) { const a = bank / 4 + i * ROW, m = o.material, c = m.color; F[a] = shown(o) ? 1 : 0; F.set(o.matrixWorld.elements, a + 1); F[a + 17] = c.r; F[a + 18] = c.g; F[a + 19] = c.b; F[a + 20] = m.transparent ? m.opacity : 1; }
  }
  piece(o) {
    const { E, p } = this.C, g = o.geometry, m = o.material, P = g.attributes.position, ix = indexOf(g), b = boxOf(g); E.areset();
    return E.shedPiece(p, m.depthTest === false ? OVER : FLAT, put(E, Int32Array.of(P.count, ix.length, ix.BYTES_PER_ELEMENT, m.side, m.depthWrite === false ? 0 : 1, o.renderOrder | 0, 0)), put(E, floatsOf(P, 3)), 0, 0, 0, 0, put(E, ix), put(E, Float32Array.of(...b.center, ...b.half, 0, 0)), put(E, Float32Array.from(o.matrixWorld.elements)));
  }
}
