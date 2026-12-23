// The marinas' docks (src/marina.js), kept in assets/models/places.bin.gz (bake.mjs): the harbour (a sea or a lake: one, the same at every place) and
// the river landing, each in its own frame: x along the shore, y above the water, z out over the water. Drawn, solid, lamps, where the boats lie.
// What follows the ground stays in the game: the ramps down from the land. The boathouse and a mooring buoy are shapes of their own, put where they stand.
import * as THREE from 'three';
import { Builder, C } from '../../src/buildings.js';
import { CollisionMesh } from '../../src/collide.js';
import { shapeOf } from './airport.mjs';

const DECK = 0.9; // pier decks above the water (fixed piers on pilings)
const BED = -12, RIVER_BED = -3.5; // how far down the piles go: into the bed at every place (Interlaken's falls to 9 m under the outer ones)
const LEN = 58, CHANNEL = 450; // the pier's length and the clear water ahead of it (what the pinned sites have: src/marina.js PINNED)
const RIVER_W = 35; // the Colorado's half width there
// the Colorado's surface along the landing, above the site's own level: x, m (the suite partmodels holds it to the real river's)
export const RIVER = [[-90, -0.1], [-39, -0.1], [-19, 0], [19, 0], [39, 0.1], [45, 0.1], [90, 0.153]];
const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);

class Dock {
  constructor(river) { this.river = river; this.A = new Builder(); this.cm = new CollisionMesh(); this.solids = []; this.lamps = []; this.lampCol = []; }
  water(lx) { if (!this.river) return 0; const k = Math.max(1, RIVER.findIndex(([x]) => x >= lx)), [a, u] = RIVER[k - 1], [b, v] = RIVER[k]; return u + ((v - u) * (lx - a)) / (b - a); }
  // a deck: a box from (x0, z0) to (x1, z1), top at y, drawn and solid
  deck(x0, x1, z0, z1, y, { th = 0.35, cell = C.TRIM, col = 0xc4a27a, side = 0x7a6450 } = {}) {
    const A = this.A;
    A.plainQuad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], cell, col);
    for (const [a, b] of [[[x0, z1], [x1, z1]], [[x1, z1], [x1, z0]], [[x1, z0], [x0, z0]], [[x0, z0], [x0, z1]]]) A.plainQuad([a[0], y - th, a[1]], [b[0], y - th, b[1]], [b[0], y, b[1]], [a[0], y, a[1]], C.DARKWOOD, side);
    this.box(x0, x1, z0, z1, y - th, y);
  }
  // a solid box in the collision mesh: faces outward, the top drives like a road
  box(x0, x1, z0, z1, y0, y1) {
    const P = (x, y, z) => V(x, y, z), c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    const face = (a, b, cc, d, out, depth) => { const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(cc, a)); if (n.dot(out) < 0) { this.cm.tri(a, cc, b, 0, depth); this.cm.tri(a, d, cc, 0, depth); } else { this.cm.tri(a, b, cc, 0, depth); this.cm.tri(a, cc, d, 0, depth); } };
    face(P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1), UP, Math.min(1.2, y1 - y0 + 0.6));
    for (let k = 0; k < 4; k++) {
      const a = c[k], b = c[(k + 1) % 4], mid = V((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2), ctr = V((x0 + x1) / 2, 0, (z0 + z1) / 2), out = mid.sub(ctr).setY(0).normalize();
      face(P(a[0], y0, a[1]), P(b[0], y0, b[1]), P(b[0], y1, b[1]), P(a[0], y1, a[1]), out, Math.min(1.5, Math.abs(k % 2 ? x1 - x0 : z1 - z0) / 2));
    }
  }
  pile(lx, lz, top) { this.A.cyl(lx, lz, this.river ? this.water(lx) + RIVER_BED : BED, top + 0.15, 0.17, 0.15, 6, C.DARKWOOD, 0x5a4634, { cap: true }); }
  lamp(lx, lz, y, col = [1, 0.85, 0.6]) {
    const A = this.A; A.cyl(lx, lz, y - 0.05, y + 3.6, 0.07, 0.06, 6, C.METAL, 0x30343a); A.box(lx, y + 3.6, lz + 0.25, 0.22, 0.12, 0.6, C.METAL, 0x30343a, { bottom: true });
    this.lamps.push(lx, y + 3.55, lz); this.lampCol.push(...col);
  }
  buoy(lx, lz, kind) {
    const A = this.A, y = this.water(lx), col = { red: 0xc8261e, green: 0x2a8a3a, yellow: 0xf2c20a, white: 0xf2f2ee }[kind];
    A.setFrame(lx, 0, lz, 0);
    if (kind === 'white') { A.dome(0, 0, y - 0.25, 0.55, 12, 4, C.PLAIN, col); A.cyl(0, 0, y - 0.6, y - 0.24, 0.5, 0.55, 12, C.PLAIN, col); A.setFrame(0, 0, 0, 0); return; }
    A.cyl(0, 0, y - 0.6, y + 0.5, 0.55, 0.5, 12, C.PLAIN, col, { cap: true }); // float
    if (kind === 'red') A.cyl(0, 0, y + 0.5, y + 1.7, 0.42, 0.04, 12, C.PLAIN, col); else A.cyl(0, 0, y + 0.5, y + 1.5, 0.36, 0.36, 12, C.PLAIN, col, { cap: true }); // nun / can
    A.cyl(0, 0, y + 0.25, y + 0.4, 0.57, 0.57, 12, C.PLAIN, 0xf2f2ee);
    if (kind !== 'yellow') { this.lamps.push(lx, y + 1.9, lz); this.lampCol.push(...(kind === 'red' ? [1, 0.1, 0.08] : [0.1, 1, 0.2])); }
    A.setFrame(0, 0, 0, 0);
  }
  model(rest) { return { shape: shapeOf(this.A), coll: Float64Array.from(this.cm.raw), lamps: { p: this.lamps, c: this.lampCol }, solids: this.solids, ...rest }; }
}
// a boathouse, w along the shore, d deep, its big door facing the water; its floor at 0
function boathouse(lx, lz, w, d, h) {
  const A = new Builder();
  A.plinth(w, d, 0.5);
  A.walls(w, d, 0, h, C.CLAP, 0xd8d0c0, { front: C.HANGAR_DOOR, door: C.HANGAR_DOOR, side: C.CLAP_WIN });
  A.gable(w, d, h, w * 0.32, 0.5, C.SEAM, 0x2e5a7a, C.CLAP, 0xd8d0c0);
  return { at: [lx, lz], w, d, shape: shapeOf(A), solid: { lx, lz, hx: w / 2 + 0.3, hz: d / 2 + 0.3, y0: -1, y1: h + w * 0.32 } };
}
const mooring = () => { const D = new Dock(false); D.buoy(0, 0, 'white'); return shapeOf(D.A); };

// ---------- a harbour on a sea or lake ----------
function harbour() {
  const D = new Dock(false), { A, solids } = D, y = DECK, Lp = LEN;
  // main pier: out to the T-head (its ramp up from the land: the game's)
  D.deck(-1.6, 1.6, -4, Lp, y);
  for (let z = -2; z <= Lp; z += 4) for (const x of [-1.45, 1.45]) D.pile(x, z, y - 0.3);
  // finger piers both sides, every 11 m, with slips between them
  const fingers = []; for (let z = 10; z < Lp - 6; z += 11) fingers.push(z);
  for (const z of fingers) for (const sx of [-1, 1]) {
    D.deck(sx > 0 ? 1.6 : -13, sx > 0 ? 13 : -1.6, z - 0.6, z + 0.6, y - 0.1, { th: 0.25 });
    D.pile(sx * 12.7, z, y - 0.35); D.pile(sx * 7, z, y - 0.35);
  }
  const slips = [];
  for (let i = 0; i + 1 < fingers.length; i++) for (const sx of [-1, 1]) slips.push({ lx: sx * 7.5, lz: (fingers[i] + fingers[i + 1]) / 2, yaw: sx > 0 ? -Math.PI / 2 : Math.PI / 2 }); // bow in to the pier
  // T-head fuel dock: pumps, a kiosk, a lamp at each end
  const T0 = Lp, T1 = Lp + 4.5;
  D.deck(-15, 15, T0, T1, y, { col: 0xd0b088 });
  for (let x = -14; x <= 14; x += 4) for (const z of [T0 + 0.3, T1 - 0.3]) D.pile(x, z, y - 0.3);
  for (const x of [-5, 5]) { A.box(x, y, T0 + 2.2, 0.7, 1.5, 0.5, C.METAL, 0xc8261e); A.box(x, y + 1.5, T0 + 2.2, 0.8, 0.3, 0.6, C.PLAIN, 0xf2f2ee); solids.push({ lx: x, lz: T0 + 2.2, hx: 0.45, hz: 0.35, y0: y - 0.5, y1: y + 1.9 }); }
  A.box(11, y, T0 + 2.2, 3.2, 2.6, 2.6, C.CLAP, 0xf2f2ee); A.box(11, y + 2.6, T0 + 2.2, 3.8, 0.25, 3.2, C.SEAM, 0x1d4e89); A.box(11, y + 2.85, T0 + 2.2, 2.2, 0.6, 0.12, C.PLAIN, 0xf2b705);
  solids.push({ lx: 11, lz: T0 + 2.2, hx: 1.7, hz: 1.4, y0: y - 0.5, y1: y + 3.5 });
  for (const x of [-14.4, 14.4]) D.lamp(x, T1 - 0.4, y);
  for (let z = 6; z < Lp; z += 16) D.lamp(1.3, z, y);
  // channel buoys (red on the left going out, green on the right)
  for (let k = 0; k < 4; k++) { const z = T1 + 22 + k * 38; if (z > CHANNEL - 10) break; D.buoy(-17, z, 'red'); D.buoy(17, z, 'green'); }
  D.buoy(-24, T1 + 8, 'yellow'); D.buoy(24, T1 + 8, 'yellow');
  // where a boat starts: out past the T-head on the channel's line, pointing out; tie: the biggest boat alongside the fuel dock's outer face
  return D.model({ slips, startAt: { lx: 0, lz: T1 + 30, yaw: 0 }, tie: { lx: -9, lz: T1 + 2.3, yaw: Math.PI / 2 }, house: boathouse(-16, -12, 11, 13, 5.2), mooring: mooring(), pier: { z: -4, y, len: Lp } });
}

// ---------- a landing on a river (the Colorado) ----------
function landing() {
  const D = new Dock(true), { A, solids } = D, off = 4, yAt = (lx) => D.water(lx) + 0.55; // the dock: 4 m out from the bank, along it; it floats: it rides on the river
  for (let x = -30; x < 30; x += 6) D.deck(x, x + 6.02, off, off + 3, yAt(x + 3), { th: 0.45, col: 0xb09474 });
  for (const x of [-30, -10, 10, 30]) D.pile(x, off + 3.3, yAt(x) + 1.2); // guide piles
  for (const x of [-18, 14]) D.deck(x - 0.6, x + 0.6, off + 3, off + 11, yAt(x), { th: 0.35, col: 0xb09474 }); // two fingers out into the river
  { const y = yAt(-25); A.box(-25, y, off + 1.5, 0.7, 1.4, 0.5, C.METAL, 0xc8261e); A.box(-25, y + 1.4, off + 1.5, 0.8, 0.3, 0.6, C.PLAIN, 0xf2f2ee); solids.push({ lx: -25, lz: off + 1.5, hx: 0.45, hz: 0.35, y0: y - 0.5, y1: y + 1.8 }); }
  D.lamp(-29, off + 0.4, yAt(-29)); D.lamp(29, off + 0.4, yAt(29));
  // buoys down the middle of the channel, up and down the reach
  for (const x of [-90, -45, 45, 90]) D.buoy(x, RIVER_W * 0.55, x < 0 ? 'red' : 'green');
  // a boat starts mid-channel, facing along the longer stretch of open water; ramp: how deep the boat ramp's foot goes
  return D.model({ slips: [{ lx: -6, lz: off + 3 + 1.8, yaw: Math.PI / 2 }, { lx: 6, lz: off + 3 + 1.8, yaw: -Math.PI / 2 }, { lx: -24, lz: off + 7, yaw: 0 }], startAt: { lx: 0, lz: Math.min(RIVER_W * 0.75, 26), yaw: -Math.PI / 2 }, house: boathouse(-14, -13, 9, 8, 4.2), dock: { z: off, y: yAt(0) }, rampFoot: D.water(39) - 1.6 });
}
export const marinas = () => ({ harbour: harbour(), landing: landing() });
