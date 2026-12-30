// The daredevil canyon jump (plan.mjs evelFlight): its run-up, launch ramp, landing ramp and run-out, the signs, flags,
// grandstands, TV towers and floodlights, and the parachute. Built for the gap the game found (planEvel: P).
import { evelFlight, landing, LIP, STRIP, SPAWN, SW, OVER } from './plan.mjs';
import { Site, Geo, THEMES, V, Y, PAINT, col, ATLAS } from './kit.mjs';

export class EvelJump extends Site {
  constructor(gap) { super(THEMES.canyon, 1776); this.gap = { gap: gap.gap, hA: gap.hA, hB: gap.hB }; this.P = evelFlight(this.gap); this.build(); this.G.chute = this.chute(); }
  model() { return { ...super.model(), gap: this.gap }; }

  build() {
    const P = this.P, Pn = this.G.paint, red = col(0xc8102e), wht = col(0xf4f4f4), blue = col(0x0a2a6c), asph = col(0x2c3038), steel = col(0x6c7178);
    const path = (s) => ({ p: V(s, 0, 0), t: V(1, 0, 0), r: V(0, 0, 1) });
    // run-up and run-out: asphalt decks with red and white edges (on the levelled rims; a deck keeps it smooth at any
    // terrain resolution)
    const deckX = (y) => [[-9, y], [-8.4, y], [-6.6, y], [6.6, y], [8.4, y], [9, y]];
    const deckC = (s, k) => (k === 0 || k === 4 ? wht : k === 1 || k === 3 ? (Math.floor(s / 4) % 2 ? red : wht) : asph);
    this.sweep(Pn, { s0: P.runStart, s1: P.ramp0, n: Math.ceil((P.ramp0 - P.runStart) / 6), path, cross: () => deckX(0.05), color: deckC, type: () => PAINT, depth: 1, wallColor: () => steel, wallType: PAINT, floor: -3, flat: true });
    const W = 15; // (half the width of the far side: with nobody steering you, room to come down askew; a low wall along it, as along the ramps)
    const outEnd = P.runEnd, { y: yl, end: landEnd } = landing(P);
    this.sweep(Pn, { s0: landEnd, s1: outEnd, n: Math.ceil((outEnd - landEnd) / 6), path, cross: () => [[-W, P.yB + 1.3], [-W + 1.2, P.yB + 0.05], [-W + 1.6, P.yB], [-W + 3.2, P.yB], [W - 3.2, P.yB], [W - 1.6, P.yB], [W - 1.2, P.yB + 0.05], [W, P.yB + 1.3]], color: (s, k) => (k === 0 || k === 6 ? blue : k === 1 || k === 5 ? wht : k === 2 || k === 4 ? (Math.floor(s / 4) % 2 ? red : wht) : asph), type: () => PAINT, depth: 1, wallColor: () => steel, wallType: PAINT, floor: P.yB - 3, flat: true });
    // stars down the middle of the run-up, the rocket strip, the start line
    for (let s = P.runStart + 4; s < P.ramp0 - STRIP - 8; s += 6) this.signQuad([V(s, 0.07, -2.5), V(s, 0.07, 2.5), V(s + 5, 0.07, 2.5), V(s + 5, 0.07, -2.5)].map((v) => V(v.x, v.y, -v.z)), ATLAS.stars);
    this.boost(path, P.ramp0 - STRIP - 3, STRIP, P.v0 * OVER, 0.05, false, SW, false, { tex: 'rocket', tile: 6, add: P.add, msg: 'ROCKET BOOST!' }); // (on top of your speed: come in faster, jump further)
    { const x = P.ramp0 - STRIP - SPAWN + 4; this.signQuad([V(x - 1.5, 0.09, -6.6), V(x - 1.5, 0.09, 6.6), V(x + 1.5, 0.09, 6.6), V(x + 1.5, 0.09, -6.6)], ATLAS.check); }
    // the launch ramp: red and white stripes down a 16 m kicker, blue parapets with stars, held in the lane
    const k = P.k, deck = (h, rim) => [[-7.6, h + rim], [-6.4, h + 0.05], [-6, h], [-4, h], [-2, h], [0, h], [2, h], [4, h], [6, h], [6.4, h + 0.05], [7.6, h + rim]];
    const stripes = (s, kk) => (kk === 0 || kk === 9 ? blue : kk === 1 || kk === 8 ? wht : kk % 2 ? red : wht);
    this.sweep(Pn, { s0: P.ramp0, s1: LIP, n: 40, path, cross: (s) => deck(k.h(s - P.ramp0), 1.3), color: stripes, type: () => PAINT, depth: 2, wallColor: () => blue, wallType: PAINT, floor: -14 });
    // its sides: DAREDEVIL CANYON JUMP in big letters, stars above the run-up end
    for (const sd of [-1, 1]) { const z = sd * 7.63, x0 = P.ramp0 + 14, x1 = LIP - 6, hgt = (x1 - x0) / 4, y0 = Math.max(0.4, k.h(x1 - P.ramp0) - hgt - 1.6); const q = [V(x0, y0, z), V(x1, y0, z), V(x1, y0 + hgt, z), V(x0, y0 + hgt, z)]; this.signQuad(sd > 0 ? q : [q[1], q[0], q[3], q[2]], ATLAS.daredevil); }
    // the landing ramp: its top follows the flight path (just under it) from 3 m past the far rim to the touchdown
    // point, then curves down to the run-out; parapets either side, the front face down into the canyon
    const xc0 = P.gap + 3;
    const ldeck = (h) => [[-W, h + 1.4], [-W + 1.2, h + 0.05], [-W + 1.6, h], [-9, h], [-4.5, h], [0, h], [4.5, h], [9, h], [W - 1.6, h], [W - 1.2, h + 0.05], [W, h + 1.4]];
    const lstripes = (s, kk) => (kk === 0 || kk === 9 ? blue : kk === 1 || kk === 8 ? wht : kk % 2 ? red : wht);
    this.sweep(Pn, { s0: xc0, s1: landEnd, n: 70, path, cross: (s) => ldeck(yl(s)), color: lstripes, type: () => PAINT, depth: 2, wallColor: () => blue, wallType: PAINT, floor: P.yB - 16 });
    for (const sd of [-1, 1]) for (let x = xc0 + 4; x < landEnd - 8; x += 7) { const h = yl(x + 3) - 3.2; if (h < P.yB + 0.6) continue; const z = sd * (W + 0.03), q = [V(x, h, z), V(x + 5, h, z), V(x + 5, h + 2.4, z), V(x, h + 2.4, z)]; this.signQuad(sd > 0 ? q : [q[1], q[0], q[3], q[2]], ATLAS.stars); }
    // the end of the run-out: a sand trap and a wall of tyres
    for (let z = 1 - W; z <= W - 1; z += 0.9) this.tyres(V(outEnd + 3, P.yB, z), 3);
    { const wl = (s) => ({ p: V(outEnd + 3, P.yB, s), t: V(0, 0, 1), r: V(-1, 0, 0) }); this.wallLine(wl, -W, W, 0.4, 1.4, P.yB); }
    // a sign gantry over the run-up (facing the cars), flags along both decks, grandstands, the TV towers, floodlights
    this.gantry(P.ramp0 - STRIP + 30);
    for (let x = P.runStart + 10; x < P.ramp0 - 4; x += 26) for (const sd of [-1, 1]) this.usFlag(V(x + (sd > 0 ? 13 : 0), 0, sd * 12.5));
    for (let x = landEnd + 6; x < outEnd - 10; x += 26) for (const sd of [-1, 1]) this.usFlag(V(x + (sd > 0 ? 13 : 0), P.yB, sd * (W + 1.6)));
    this.stand(P.ramp0 - 45, 19, 40, 1, false); this.stand(P.ramp0 - 105, -19, 40, -1, false); /* (open bleachers, as in 1974) */
    this.standAt(landEnd + 40, P.yB, W + 4, 40, 1);
    this.tvTower(LIP - 30, -26, 0, 15); this.tvTower(P.gap + 50, 30, P.yB, 9);
    for (const [x, z] of [[P.ramp0 - 30, -24], [P.ramp0 - 140, 24]]) this.tower(x, z, V(x + 40, 0, 0));
  }
  // a grandstand standing on a deck at height y
  standAt(x, y, z, len, f) { const O = this.O.y, Pn = this.G.paint, i0 = Pn.p.length; this.O.y += y; this.stand(x, z, len, f, false); this.O.y = O; for (let i = i0 + 1; i < Pn.p.length; i += 3) Pn.p[i] += y; }
  // a flag with red and white stripes and a blue corner of stars, on a pole
  usFlag(p) {
    const Pn = this.G.paint, h = 7, fw = 2.4, fh = 1.4, y = p.y + h - fh;
    this.cyl(Pn, p.x, p.y, p.z, 0.06, 0.05, h, 4, col(0xdddddd), false);
    const two = (a, b, c, d, k) => { this.quad(Pn, a, b, c, d, k, null, V(0, 0, 1)); this.quad(Pn, a, b, c, d, k, null, V(0, 0, -1)); };
    for (let i = 0; i < 7; i++) { const y0 = y + (i * fh) / 7, y1 = y + ((i + 1) * fh) / 7; two(V(p.x + 0.06, y0, p.z), V(p.x + 0.06 + fw, y0, p.z), V(p.x + 0.06 + fw, y1, p.z), V(p.x + 0.06, y1, p.z), col(i % 2 ? 0xf4f4f4 : 0xc8102e)); }
    for (const sd of [-1, 1]) { const z = p.z + sd * 0.02, x0 = p.x + 0.06, x1 = x0 + fw * 0.42, y0 = y + fh * 0.46, y1 = y + fh; const q = [V(x0, y0, z), V(x1, y0, z), V(x1, y1, z), V(x0, y1, z)]; this.signQuad(sd > 0 ? q : [q[1], q[0], q[3], q[2]], ATLAS.stars); }
  }
  // a steel gantry over the run-up with the big sign on both faces
  gantry(x) {
    const Pn = this.G.paint, steel = col(0x3a3e44);
    for (const sd of [-1, 1]) { this.box(Pn, x, 0, sd * 11, 0.6, 14.5, 0.6, 0, steel, [PAINT, 0.5]); this.box(Pn, x, 0, sd * 11, 1.6, 0.6, 1.6, 0, col(0x8a8a86)); }
    this.box(Pn, x, 8.6, 0, 0.8, 6, 22.6, 0, col(0x0a2a6c));
    const w = 20, h = 5, y0 = 9.1;
    this.signQuad([V(x - 0.42, y0, w / 2), V(x - 0.42, y0, -w / 2), V(x - 0.42, y0 + h, -w / 2), V(x - 0.42, y0 + h, w / 2)], ATLAS.daredevil);
    this.signQuad([V(x + 0.42, y0, -w / 2), V(x + 0.42, y0, w / 2), V(x + 0.42, y0 + h, w / 2), V(x + 0.42, y0 + h, -w / 2)], ATLAS.daredevil);
  }
  // a scaffold tower with a TV camera, its operator and a LIVE board, at (x, z) on ground at height y, h tall
  tvTower(x, z, y, h) {
    const Pn = this.G.paint, sc = col(0x8a9096), dk = col(0x26282c);
    for (const [dx, dz] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]) this.box(Pn, x + dx, y, z + dz, 0.18, h, 0.18, 0, sc);
    for (let yy = y + 2; yy < y + h; yy += 2.5) { this.box(Pn, x, yy, z - 1.5, 3.1, 0.1, 0.1, 0, sc); this.box(Pn, x, yy, z + 1.5, 3.1, 0.1, 0.1, 0, sc); this.box(Pn, x - 1.5, yy + 1.2, z, 0.1, 0.1, 3.1, 0, sc); this.box(Pn, x + 1.5, yy + 1.2, z, 0.1, 0.1, 3.1, 0, sc); }
    this.box(Pn, x, y + h, z, 3.6, 0.25, 3.6, 0, col(0x5a4a3a)); // the platform
    for (const sd of [-1, 1]) { this.box(Pn, x, y + h + 1.0, z + sd * 1.75, 3.6, 0.08, 0.08, 0, sc); this.box(Pn, x + sd * 1.75, y + h + 1.0, z, 0.08, 0.08, 3.6, 0, sc); }
    const top = y + h + 0.25, aim = this.P ? V(this.P.gap / 2 - x, 0, -z).normalize() : V(1, 0, 0); // the camera looks out over the gap
    this.box(Pn, x, top, z, 0.08, 1.3, 0.08, 0, dk); // tripod head
    const cam = V(x, top + 1.5, z);
    this.box(Pn, x, top + 1.3, z, 0.5, 0.45, 0.5, Math.atan2(aim.x, aim.z), dk);
    this.tube(Pn, cam.clone().addScaledVector(aim, 0.25), cam.clone().addScaledVector(aim, 0.85), 0.16, 0.2, 8, col(0x111111));
    // the operator, and the LIVE board on the rail facing the run-up
    const op = cam.clone().addScaledVector(aim, -0.7);
    this.box(Pn, op.x, top, op.z, 0.42, 1.3, 0.3, 0, col(0x1f3a6a)); this.box(Pn, op.x, top + 1.32, op.z, 0.24, 0.26, 0.24, 0, col(0xd8a070), col(0x111111));
    const bx = x - 1.82, q = [V(bx, y + h + 0.3, z + 1.2), V(bx, y + h + 0.3, z - 1.2), V(bx, y + h + 1.5, z - 1.2), V(bx, y + h + 1.5, z + 1.2)];
    this.signQuad(q, ATLAS.tv);
  }
  // the parachute: a red, white and blue canopy on lines from the hitch at the origin, opening along +z
  chute() {
    const geo = new Geo(), seg = 12, R = 3.2, Z0 = 7.5, D = 2.2, cs = [col(0xc8102e), col(0xf4f4f4), col(0x1f4fa8)], save = this.G;
    this.G = { paint: geo };
    const P = (i, j) => { const a = (i / seg) * Math.PI * 2, t = j / 4, r = R * Math.sin(((1 - t) * Math.PI) / 2 + 0.0001) , z = Z0 + D * Math.sin((t * Math.PI) / 2); return V(Math.cos(a) * r, Math.sin(a) * r, z); };
    for (let i = 0; i < seg; i++) for (let j = 0; j < 4; j++) {
      const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1), k = cs[i % 3];
      this.quad(geo, a, b, c, d, k, null, a.clone().add(c).normalize()); this.quad(geo, a, b, c, d, k, null, a.clone().add(c).normalize().negate());
    }
    for (let i = 0; i < seg; i += 2) { const e = P(i, 0); this.tube(geo, V(0, 0, 0.2), e, 0.02, 0.02, 3, col(0x222222), false); }
    this.G = save;
    return geo;
  }
}
