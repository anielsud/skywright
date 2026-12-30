// The stunt parks (src/stuntPark.js): one course, a lap of about 1.1 km, for its place's look (kit.mjs THEMES):
//   the start tower: down its ramp onto lane A       A: a boost, the loop, room to brake        the first dirt berm
//   B: doubles, a triple, a tabletop                 the wall ride                               C: the car crush, a step-up, whoops
//   the second berm                                  D: a boost, the jump over the buses, through the ring of fire             the sweeper, back round to A
// and inside it a freestyle yard: two quarter pipes with a spine between them. Nothing steers a vehicle or holds it on: the turns are banked for their speeds, the loop leads you across by its own shape (loop()),
// and off the track is open ground. (The pad itself, whose colours are the real ground's, is made in the game.)
import { smoothstep } from '../../../src/noise.js';
import { TW, N, COURSE_LINE as WAY, ON, THETA } from './plan.mjs';
import { Site, THEMES, V, Y, PAINT, DIRT, col, kicker, descent, loopCurve, ATLAS } from './kit.mjs';

const RAIL = 7; // collide.js SURFACES: 'rail'
const lerp = (a, b, t) => a + (b - a) * t, shade = (c, k) => c.clone().multiplyScalar(k);
// a height that goes through [[s, h], ...], straight from each to the next
const profile = (P) => (s) => { if (s <= P[0][0]) return P[0][1]; for (let i = 1; i < P.length; i++) if (s <= P[i][0]) return lerp(P[i - 1][1], P[i][1], (s - P[i - 1][0]) / (P[i][0] - P[i - 1][0])); return P.at(-1)[1]; };

// theme: its look; link: how far up the lane to the canyon jump goes (null: there is none)
export class StuntPark extends Site {
  constructor(theme, link = null) {
    super(THEMES[theme], 911); this.link = link !== null; this.linkDy = link ?? 0; this.trees = [];
    this.ground(); this.tower0(); this.laneA(); this.laneB(); this.laneC(); this.laneD(); this.turns(); this.yard(); if (this.link) this.strip(); this.dressing();
  }
  model() {
    const { frames, ...loop } = this.loopInfo, g = new Float64Array(frames.length * 12); frames.forEach((f, i) => { ['p', 't', 'b', 'n'].forEach((k, j) => f[k].toArray(g, i * 12 + j * 3)); });
    return { ...super.model(), loop, guide: g, bus: this.busInfo, ring: this.ringAt, trees: this.trees };
  }

  // the track: groomed darker ground with chalk edges (on the pad: the terrain is what you drive on)
  ground() {
    const T = this.T, dirt = col(T.pad[1]), chalk = col(T.pad[2]), X = [[-TW, 0.06], [-TW + 0.4, 0.06], [TW - 0.4, 0.06], [TW, 0.06]];
    const color = (s, k) => (k === 1 ? shade(dirt, 0.94 + 0.12 * Math.sin(s * 1.7) ** 2) : chalk);
    for (const k in WAY) { const w = WAY[k]; if (!w.at || !w.L || k === 'at') continue; this.sweep(this.G.earth, { s0: 0, s1: w.L, n: Math.ceil(w.L / (w.side ? 2.5 : 5)), path: w.at, cross: () => X, color, walls: false, flat: true }); }
  }
  // a mound of dirt across a lane: h(s) its height at s; its sides slope down to the ground; paint: colours for its painted top, a stripe each
  dirt(way, s0, s1, h, { w = 6.2, step = 0.8, paint = null, edge = true } = {}) {
    const T = this.T, a = col(T.bank[2]), b = col(T.bank[3]), P = paint?.map(col);
    this.sweep(this.G.earth, { s0, s1, n: Math.max(4, Math.round((s1 - s0) / step)), path: way.at, cross: (s) => { const y = Math.max(0.01, h(s)), o = y * 0.75 + 0.1; return [[-w - o, 0], [-w, y], [-w + 0.6, y], [0, y], [w - 0.6, y], [w, y], [w + o, 0]]; },
      color: (s, k) => (k === 0 || k === 5 ? b : k === 1 || k === 4 ? (P ? P[1 % P.length] : edge ? col(T.pad[2]) : b) : P ? P[Math.floor((s - s0) / 1.6) % P.length] : shade(a, 0.93 + 0.1 * Math.sin(s * 2.3) ** 2)), type: () => DIRT, depth: 1.2, walls: false });
  }
  // up a ramp of so many degrees, along a flat top, down a landing: how long it is, and its height s metres along
  table(H, up, flat, down) { const k = kicker(H, up), d = descent(H, down, 2, 5); return { L: k.L + flat + d.L, lip: k.L, h: (s) => (s < k.L ? k.h(s) : s < k.L + flat ? H : d.h(s - k.L - flat)) }; }
  // a take-off mound: up to a lip, then down its back
  peak(H, up) { const k = kicker(H, up); return { L: k.L + H * 1.1, lip: k.L, h: (s) => (s < k.L ? k.h(s) : Math.max(0, H - (s - k.L) / 1.1)) }; }

  // a jump over a gap: up to a lip, over `gap` metres of lower ground (humps in it, `n` of them), down a landing. The ground between is filled to `fill` of its height: too slow, and you roll through it
  gapped(H, up, gap, fill, down, n = 0) {
    const k = kicker(H, up), d = descent(H, down, 3, 6), low = H * fill, L = k.L + gap + 1 + d.L, b = k.L + gap;
    return { L, lip: k.L, h: (s) => {
      if (s < k.L) return k.h(s); if (s >= b) return s < b + 1 ? H : d.h(s - b - 1); const u = s - k.L, back = Math.max(low, H - u / 1.5), up2 = low + (H - low) * smoothstep(gap - 6, gap, u);
      return Math.max(back, up2, n ? low + (H - low) * 0.55 * Math.max(0, -Math.cos((2 * Math.PI * n * u) / gap)) * (u > 2 && u < gap - 2 ? 1 : 0) : 0); } };
  }

  // ---- the start: a deck on scaffolding beside lane A, its ramp down onto it
  tower0() {
    const Pn = this.G.paint, T = this.T, H = N.START_Y, z = N.START_Z + 4, w = 6, x0 = N.START_X - 30, x1 = N.START_X + 8, d = descent(H, 25, 16, 14), path = (s) => ({ p: V(x0 + s, 0, z), t: V(1, 0, 0), r: V(0, 0, 1) }), top = x1 - x0;
    const h = (s) => (s < top ? H : d.h(s - top)), a = col(T.kicker[0]), b = col(T.kicker[1]), deck = col(0x4a4e55), kerb = col(T.loop[2]);
    this.sweep(Pn, { s0: 0, s1: top + d.L, n: 60, path, cross: (s) => { const y = h(s), up = y + (y > 0.6 ? 0.45 : y * 0.7); return [[-w - 0.4, up], [-w - 0.1, up], [-w, y], [-2, y], [2, y], [w, y], [w + 0.1, up], [w + 0.4, up]]; }, color: (s, k) => (k < 2 || k > 4 ? kerb : s < top ? deck : k === 3 ? (Math.floor(s / 2) % 2 ? a : b) : deck), type: () => PAINT, depth: 1.5, walls: false });
    this.startRamp = { x0, x1, end: x1 + d.L };
    const steel = col(0x9aa2ab), foot = (x, zz) => { const y = h(x - x0) - 0.1; if (y > 0.8) this.box(Pn, x, 0, zz, 0.22, y, 0.22, 0, steel); return y; };
    for (let x = x0 + 0.3; x < x1 + d.L - 5; x += 5) for (const sd of [-1, 1]) { const zz = z + sd * (w + 0.1), y = foot(x, zz), y2 = Math.max(0, h(x + 5 - x0) - 0.1); if (y > 1.5 && y2 > 1.5) { this.tube(Pn, V(x, 0.2, zz), V(x + 5, y2, zz), 0.07, 0.07, 4, steel, false); this.tube(Pn, V(x, y, zz), V(x + 5, 0.2, zz), 0.07, 0.07, 4, steel, false); for (let q = 2.4; q < Math.min(y, y2) - 0.6; q += 2.4) this.box(Pn, x + 2.5, q, zz, 5, 0.12, 0.12, 0, steel); } }
    for (const sd of [-1, 1]) this.solid(x0, x1 + 8, z + sd * (w + 0.1) - 0.2, z + sd * (w + 0.1) + 0.2, H - 1.5); // (its sides: scaffolding stops you)
    this.solid(x0 - 0.2, x0 + 0.2, z - w, z + w, H + 1.15);
    // railings round its flat top: nobody who gets out steps off the edge
    for (const sd of [-1, 1]) this.solid(x0, x1 - 1, z + sd * (w + 0.3) - 0.1, z + sd * (w + 0.3) + 0.1, H + 1.15);
    { const R = (A, B) => { const n = Math.round(A.distanceTo(B) / 2.5), Yh = (p, y) => p.clone().setY(y); for (const y of [H + 0.6, H + 1.12]) this.tube(Pn, Yh(A, y), Yh(B, y), 0.05, 0.05, 4, steel, false); for (let i = 0; i <= n; i++) { const p = A.clone().lerp(B, i / n); this.cyl(Pn, p.x, H, p.z, 0.05, 0.05, 1.12, 4, steel, false); } }, e = w + 0.3;
      R(V(x0, 0, z - e), V(x1 - 1, 0, z - e)); R(V(x0, 0, z + e), V(x1 - 1, 0, z + e)); R(V(x0, 0, z - e), V(x0, 0, z + e)); }
    this.box(Pn, x0 + 0.1, H, z, 0.3, 1.3, w * 2 + 0.6, 0, col(T.kicker[1]), [PAINT, 0.6]); // a wall behind the grid
  }

  // ---- lane A: a boost, the loop, room to brake
  laneA() {
    const w = WAY.A; this.loop(w, ON.loop); const x0 = this.loopInfo.inZ - N.LA; this.boost((s) => { const f = w.at(s); f.p.addScaledVector(f.r, x0); return f; }, ON.boostA, 18, 31, 0, false, 5, false, { cap: false });
  }
  // A loop-the-loop: a teardrop (7 m round at the top, 13 m at the bottom) on a slant. Its deck is a strip, flat in the middle with its sides curled up, wound round at a steady angle, the way a wheel left alone rolls round the inside of a drum: go in straight and
  // you come out going the same way, beside where you went in, without steering. Needs about 22 m/s at the bottom
  loop(way, s0) {
    const Pn = this.G.paint, T = this.T, pts = loopCurve(7, 13, 0.42), n = pts.length, base = way.at(s0), cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const len = cum[n - 1], SIDE = 18.6, psi = Math.atan2(SIDE, len), end = pts[n - 1].x, lat = SIDE * Math.cos(psi) - end * Math.sin(psi), w = 4.7, x0 = N.START_Z - N.LA; // (lat: how far beside the way in the way out is; it goes in x0 to the right of the lane's middle, in line with the start: gas on and the wheel straight, and you're round it)
    // the drum's own ways: fwd round it, side along it: together, at the start, the lane's
    const c = Math.cos(psi), sn = Math.sin(psi), fwd = base.t.clone().multiplyScalar(c).addScaledVector(base.r, sn), side = base.r.clone().multiplyScalar(-c).addScaledVector(base.t, sn);
    const frames = pts.map((q, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y), tx = (b.x - a.x) / l, ty = (b.y - a.y) / l, p = base.p.clone().addScaledVector(base.r, x0).addScaledVector(fwd, q.x).addScaledVector(Y, q.y).addScaledVector(side, (SIDE * cum[i]) / len);
      const round = fwd.clone().multiplyScalar(tx).addScaledVector(Y, ty), nn = fwd.clone().multiplyScalar(-ty).addScaledVector(Y, tx), t = round.clone().multiplyScalar(c).addScaledVector(side, sn);
      return { p, t, b: side.clone().multiplyScalar(1 / c), n: nn }; // (across: along the drum's own axis, so that the deck is a strip of it and nowhere tilted; 1 / c: as wide as it's meant to be, across the way it goes)
    });
    const th = 0.3, rh = 1.1, rt = 0.18, D = 14, POW = 4, DISH = 1.6, wi = w - rt, poly = []; for (let j = 0; j <= D; j++) poly.push([-w + (2 * w * j) / D, -th]); poly.push([w, rh], [wi, rh]); for (let j = 0; j <= D; j++) poly.push([wi - (2 * wi * j) / D, 0]); poly.push([-wi, rh], [-w, rh]);
    frames.forEach((f, i) => { const u = cum[i] / len, k = DISH * smoothstep(0.08, 0.2, u) * (1 - smoothstep(0.88, 0.98, u)); f.curl = (a) => k * Math.abs(a / w) ** POW; f.rise = smoothstep(0, 0.06, u) * (1 - smoothstep(0.94, 1, u)); }); // (like a bobsleigh run: flat in its middle, its sides curl up and turn you back; flat right across at both ends)
    const kind = (e) => (e < D ? 0 : e < D + 3 ? e - D + 1 : e < 2 * D + 3 ? 4 : e - 2 * D + 2); // (0 its underside, 1 a kerb's outside, 2 its top, 3 its inside, 4 the deck, 5 to 7 the other kerb)
    const blue = col(T.loop[0]), blue2 = col(T.loop[1]), yel = col(T.loop[2]), steel = col(0x5d636b), wht = col(T.loop[3]);
    this.extrude(Pn, frames, poly, (i, e) => ((e = kind(e)), e === 0 ? steel : e === 4 ? (i % 6 < 3 ? blue : blue2) : e === 2 || e === 6 ? wht : yel), (e) => (kind(e) ? RAIL : PAINT), (e) => (kind(e) === 4 ? 0.45 : 0.3));
    const top = Math.max(...pts.map((p) => p.y)), mid = pts.reduce((a, p, i) => (p.y > pts[a].y ? i : a), 0), inX = base.p.x, out = frames.at(-1).p;
    this.loopInfo = { s0, len, top, topI: mid, lead: 0, entryX: inX, exitXpark: out.x, inZ: frames[0].p.z, outZ: out.z, half: w, frames };
    // the frame: a lattice tower either side, a beam over the top
    const cx = frames[mid].p.x, cz = frames[mid].p.z, dir = Math.atan2(fwd.z, fwd.x);
    for (const sd of [-1, 1]) {
      const P = (u, v) => V(cx, 0, cz).addScaledVector(fwd, u).addScaledVector(side, v), z = sd * (w + 8.2); /* (clear of the deck, which goes by either side of its top on its slant: the way in's edge is 5.8 m out from here) */
      for (const dx of [-1.6, 1.6]) { const q = P(dx, z); this.box(Pn, q.x, 0, q.z, 0.4, top + 2, 0.4, -dir, steel, [PAINT, 0.4]); }
      for (let y = 1.5; y < top; y += 2.4) { const q = P(0, z); this.box(Pn, q.x, y, q.z, 3.4, 0.2, 0.2, -dir, steel); this.tube(Pn, P(-1.6, z).setY(y), P(1.6, z).setY(y + 2.4), 0.08, 0.08, 4, steel, false); }
      const q = P(0, z); this.box(Pn, q.x, 0, q.z, 4.2, 0.5, 1.4, -dir, col(0x8a8a86));
    }
    this.box(Pn, cx, top + 1.4, cz, 3.2, 0.6, (w + 8.4) * 2, -dir, col(T.loop[4])); this.box(Pn, cx, top + 0.3, cz, 0.24, 1.2, 0.24, 0, steel);
    this.sign(V(cx, top + 2.4, cz), 'loop', 7, 0, true);
  }

  // ---- lane B, motocross: two doubles, a triple, a tabletop
  laneB() {
    const w = WAY.B, T = this.T, put = (s, m, o) => this.dirt(w, s, s + m.L, (q) => m.h(q - s), o);
    put(ON.doubles, this.gapped(1.5, 18, 10, 0.6, 14)); put(ON.triple, this.gapped(2.4, 22, 18, 0.65, 15, 1), { paint: [T.kicker[0], T.kicker[1]] });
    const t = this.table(1.3, 15, 4, 13); put(ON.stepB, t);
  }

  // ---- lane C, monster trucks: over a row of old cars, a step up and off, whoops
  laneC() {
    const w = WAY.C, T = this.T, E = [], cars = 7, wide = 2.15, up = 7, s0 = ON.crush, at = s0 + up, end = at + cars * wide;
    this.dirt(w, s0, at, (s) => kicker(1.1, 16).h(((s - s0) / up) * kicker(1.1, 16).L)); this.dirt(w, end, end + 9, (s) => 1.1 * (1 - smoothstep(end, end + 9, s)));
    // what you drive on over them: their bonnets and roofs, a bump each
    for (let k = 0; k < cars; k++) for (const [a, h] of [[0, 1.05], [0.35, 1.32], [1.8, 1.32]]) E.push([at + k * wide + a, h]); E.push([end, 1.05]);
    this.over(w, at, end, profile(E), 5.6); for (let k = 0; k < cars; k++) for (const sd of [-1, 1]) this.wreck(w.at(at + (k + 0.5) * wide), sd * 2.65, sd);
    const t = this.table(3.2, 21, 8, 19); this.dirt(w, ON.table, ON.table + t.L, (s) => t.h(s - ON.table), { paint: [T.kicker[0], T.kicker[1]] });
    const W0 = ON.whoops, nb = 4, wl = 8; this.dirt(w, W0, W0 + nb * wl, (s) => 0.6 * Math.sin((Math.PI * (s - W0)) / wl) ** 2, { step: 1, edge: false });
  }
  // something you can drive over, not drawn: h(s) high, w either side
  over(way, s0, s1, h, w) { const G = this.G.paint, keep = {}; for (const k of ['p', 'n', 'c', 'u']) keep[k] = G[k].length; this.sweep(G, { s0, s1, n: Math.round((s1 - s0) / 0.36), path: way.at, cross: (s) => [[-w, h(s)], [0, h(s)], [w, h(s)]], color: () => Y, type: () => PAINT, depth: 1, wallType: PAINT }); for (const k in keep) G[k].length = keep[k]; }
  // an old car, painted, dented, side on to the lane: at a point of its middle line, so far to the right of it; way: which way its bonnet is
  wreck(f, a, way) {
    const Pn = this.G.paint, r = this.rnd, T = this.T, c = col(T.crush[Math.floor(r() * T.crush.length)]), dark = shade(c, 0.6), glass = col(0x23282e), rub = col(0x17181a), at = f.p.clone().addScaledVector(f.r, a), yaw = Math.atan2(-f.t.z, f.t.x), B = (u, y0, v, su, sy, sv, k, t = k) => { const p = at.clone().addScaledVector(f.t, u).addScaledVector(f.r, v * way); this.box(Pn, p.x, y0, p.z, su, sy, sv, yaw, k, null, t); };
    const sag = r() * 0.12; B(0, 0.3, 0, 1.85, 0.62, 4.9, c, shade(c, 1.1)); B(0, 0.9, -0.35, 1.6, 0.38 - sag, 2.3, glass, shade(c, 0.95)); B(0, 0.42, 2.5, 1.7, 0.2, 0.12, col(0xb8bcc0)); B(0, 0.42, -2.5, 1.7, 0.2, 0.12, col(0xb8bcc0)); B(0, 0.94, 1.65, 1.3, 0.06, 1.1, dark);
    for (const u of [-0.8, 0.8]) { for (const v of [-1.5, 1.5]) B(u, 0, v, 0.26, 0.6, 0.62, rub); B(u * 0.85, 0.62, 2.47, 0.3, 0.16, 0.06, col(0xf4f0d8)); }
  }

  // ---- lane D: a boost, a steel ramp, over the buses and through the ring of fire, down a long landing
  laneD() {
    const w = WAY.D, T = this.T, Pn = this.G.paint, a = col(T.kicker[0]), b = col(T.kicker[1]), steel = col(T.kicker[2]), H = 4.4, k = kicker(H, 24), s0 = ON.bus, lip = s0 + k.L, gap = 26, land = lip + gap, d = descent(H, 19, 5, 9);
    this.boost(w.at, ON.boostD, 20, 23, 0, false, TW, false, { cap: false });
    this.sweep(Pn, { s0, s1: lip, n: 24, path: w.at, cross: (s) => { const y = k.h(s - s0); return [[-6.3, y], [-3, y], [3, y], [6.3, y]]; }, color: (s, q) => (q === 1 ? (Math.floor((s - s0) / 2) % 2 ? a : b) : shade(a, 0.9)), type: () => PAINT, depth: 1.5, wallColor: () => steel, wallType: PAINT });
    const n = 9, pitch = (gap - 3) / n; for (let i = 0; i < n; i++) this.coach(w.at(lip + 1.5 + (i + 0.5) * pitch), pitch - 0.35, i);
    this.dirt(w, land, land + d.L, (s) => d.h(s - land), { w: 7.5, paint: [T.pad[1], T.pad[1], T.kicker[0]] });
    { const f = w.at(land), y = H - 0.02, A = f.p.clone().addScaledVector(f.r, -7.5), B = f.p.clone().addScaledVector(f.r, 7.5), out = f.t.clone().negate(); this.quad(Pn, A, B, B.clone().setY(y), A.clone().setY(y), steel, [PAINT, 1.2], out); } // (the landing's front)
    this.ring(w.at(lip + gap * 0.46), 8.6, 5.4);
    const p0 = w.at(lip).p, p1 = w.at(land + d.L).p; this.busInfo = { lip: p0.x, land: w.at(land).p.x, end: p1.x, H, z: p0.z, n };
  }
  // a bus parked across the lane, wide metres of it along the lane: solid
  coach(f, wide, i) {
    const Pn = this.G.paint, T = this.T, c = col(T.bus[i % T.bus.length]), yaw = Math.atan2(-f.t.z, f.t.x), w = Math.min(2.4, wide), B = (u, y0, v, su, sy, sv, k, coll = null, t = k) => { const p = f.p.clone().addScaledVector(f.t, u).addScaledVector(f.r, v); this.box(Pn, p.x, y0, p.z, su, sy, sv, yaw, k, coll, t); };
    B(0, 0.45, 0, w, 2.45, 11, c, null, col(0xe8e8e4)); B(0, 1.55, 0.2, w + 0.04, 0.75, 9.6, col(0x1c2228)); B(0, 1.4, 5.5, w - 0.3, 1.1, 0.06, col(0x1c2228)); B(0, 0.5, 5.6, w - 0.1, 0.3, 0.12, col(0x2a2c30)); B(0, 1.02, 0, w + 0.05, 0.12, 10.9, col(0x1a1a1a));
    for (let v = -4.2; v < 5; v += 1.2) B(0, 1.55, v, w + 0.08, 0.75, 0.14, c); for (const v of [-3.6, 3.4]) B(0, 0, v, w - 0.06, 0.95, 0.95, col(0x141516));
    const x0 = f.p.x - wide / 2, x1 = f.p.x + wide / 2; this.solid(x0, x1, f.p.z - 5.5, f.p.z + 5.5, 2.9, 1.2);
  }
  // a hoop in flames across the lane, its middle at height y, R round
  ring(f, y, R) {
    const Pn = this.G.paint, L = this.G.lamp, dark = col(0x2a2c30), n = 28, P = (a, r, u = 0) => f.p.clone().addScaledVector(f.r, Math.cos(a) * r).add(V(0, y + Math.sin(a) * r, 0)).addScaledVector(f.t, u), hot = [0xff5a12, 0xff8a1c, 0xffc02e, 0xff3a0a].map(col);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2; this.tube(Pn, P(a, R), P(b, R), 0.16, 0.16, 6, dark, false);
      for (let q = 0; q < 3; q++) { const m = lerp(a, b, (q + this.rnd()) / 3), l = 0.6 + this.rnd() * 1.1, up = V(0, l * 0.75, 0), o = P(m, R + l * 0.35).add(up), wd = 0.05, c = hot[Math.floor(this.rnd() * 4)]; for (const u of [-0.14, 0.14]) { const A = P(m - wd, R, u), B = P(m + wd, R, u); this.tri(L, A, B, o, c); this.tri(L, B, A, o, c); } }
    }
    for (const sd of [-1, 1]) { const q = f.p.clone().addScaledVector(f.r, sd * (R + 2.6)); this.box(Pn, q.x, 0, q.z, 0.5, y + 1, 0.5, 0, dark, [PAINT, 0.5]); this.box(Pn, q.x, 0, q.z, 1.8, 0.6, 1.8, 0, col(0x8a8a86)); this.tube(Pn, V(q.x, y, q.z), P(sd > 0 ? 0 : Math.PI, R), 0.12, 0.12, 6, dark, false); this.tube(Pn, V(q.x, y - 4, q.z), P(sd > 0 ? -0.7 : Math.PI + 0.7, R), 0.1, 0.1, 6, dark, false); }
    this.ringAt = { x: f.p.x, y, z: f.p.z, R };
  }

  // ---- the turns: flat inside, curving up to a wall: the faster you go, the higher you ride
  // a: the way out from the lane's middle where the curve starts; Rw: its radius; deg: how far round it goes; e(s): how much of its height it has
  curved(w, { a0, Rw, deg, ease, geo, color, type, back, n, lipW = 1.2 }) {
    const K = 12, D = (deg * Math.PI) / 180, L = w.L, e = (s) => smoothstep(0, ease, s) * (1 - smoothstep(L - ease, L, s)), lip = [a0 + Rw * Math.sin(D), Rw * (1 - Math.cos(D))];
    const cross = (s) => { const q = e(s), o = [[-TW, 0.02], [a0, 0.02]]; for (let k = 1; k <= K; k++) { const a = (D * k) / K; o.push([a0 + Rw * Math.sin(a), 0.02 + q * Rw * (1 - Math.cos(a))]); } o.push([lip[0] + lipW, 0.02 + q * lip[1]]); if (back) o.push([lip[0] + lipW + q * lip[1] * back + 0.1, 0]); return w.side > 0 ? o : o.map(([a, y]) => [-a, y]).reverse(); };
    const m = K + 2 + (back ? 1 : 0), side = (k) => (w.side > 0 ? k : m - 1 - k); // (k: 0 the flat, 1 to K the wall, K + 1 its top, K + 2 its back)
    this.sweep(geo, { s0: 0, s1: L, n, path: w.at, cross, color: (s, k, y) => color(s, side(k), y), type: () => type, depth: 1.5, walls: !back, wallColor: () => col(0x8a8c90), wallType: PAINT }); return { e, lip };
  }
  turns() {
    const T = this.T, E = this.G.earth, B = T.bank.map(col), dirt = (s, k) => (k === 0 ? shade(B[2], 0.95) : k === 13 ? B[3] : k > 13 ? B[4] : k % 6 === 5 ? shade(B[2], 1.18) : shade(B[2], 0.94 + 0.08 * Math.sin(s * 0.9 + k)));
    for (const w of [WAY.berm1, WAY.berm2]) this.edge(w, this.curved(w, { a0: 0, Rw: 12, deg: 56, ease: 13, geo: E, color: dirt, type: DIRT, back: 0.8, n: 34 }), 2);
    const conc = T.bowl.map(col), str = T.stripes.map(col), wall = this.curved(WAY.wall, { a0: 1, Rw: N.BOWL_R, deg: N.BOWL_DEG, ease: 16, geo: this.G.paint, color: (s, k) => (k === 0 ? conc[1] : k === 13 ? conc[2] : k % 4 === 3 ? str[Math.floor(k / 4) % 3] : shade(conc[0], 0.95 + 0.05 * Math.sin(s))), type: PAINT, n: 40 }); this.bowl = wall;
    this.edge(WAY.wall, wall, 1.6);
    const sw = this.curved(WAY.sweep, { a0: -4, Rw: 22, deg: 42, ease: 34, geo: E, color: (s, k) => (k >= 13 ? (k === 13 ? (Math.floor(s / 3) % 2 ? B[0] : B[1]) : B[4]) : k > 0 && k % 5 === 0 ? shade(B[2], 1.15) : shade(B[2], 0.94 + 0.07 * Math.sin(s * 0.5 + k))), type: DIRT, back: 0.8, n: 70 }); this.edge(WAY.sweep, sw, 1.5);
  }
  // a wall along a turn's lip, there to be seen and hit: tyres or bales, boards behind them
  edge(w, { e, lip }, step) {
    const T = this.T, ads = T.ads.map(col); let s0 = null, s1 = 0; for (let s = 3; s < w.L - 3; s += step) { if (e(s) < 0.75) continue; const f = w.at(s); this.tyres(f.p.clone().addScaledVector(f.r, w.side * (lip[0] + 0.6)).setY(e(s) * lip[1]), 2); s0 ??= s; s1 = s; }
    const P = (s, a, y) => { const f = w.at(s); return f.p.addScaledVector(f.r, w.side * (lip[0] + a)).setY(e(s) * lip[1] + y); };
    for (let s = s0, i = 0; s < s1 - 0.1; s += 3, i++) { const b = Math.min(s1, s + 3), o = w.at(s).r.multiplyScalar(-w.side), q = [P(s, 1.15, 0), P(b, 1.15, 0), P(b, 1.15, 1.25), P(s, 1.15, 1.25)]; this.quad(this.G.paint, ...q, ads[Math.floor(i / 3) % ads.length], [PAINT, 0.6], o); const k = [P(s, 1.25, 0), P(b, 1.25, 0), P(b, 1.25, 1.25), P(s, 1.25, 1.25)]; this.quad(this.G.paint, ...k, col(0x2a2c30), [PAINT, 0.4], o.clone().negate()); }
  }

  // ---- the freestyle yard inside the course: a quarter pipe at each end, a spine between them
  yard() {
    const Pn = this.G.paint, T = this.T, R = 6.5, D = (70 * Math.PI) / 180, w = 9, L = R * Math.sin(D), top = R * (1 - Math.cos(D)), c = T.bowl.map(col), str = T.stripes.map(col);
    const face = (x, dir) => { const path = (s) => ({ p: V(x + dir * s, 0, 0), t: V(dir, 0, 0), r: V(0, 0, dir) }), h = (s) => (s >= L ? top : R - Math.sqrt(R * R - s * s)); return { path, h }; };
    for (const [x, dir] of [[this.link ? 66 : 78, 1], [-30, -1]]) { const { path, h } = face(x, dir); this.sweep(Pn, { s0: 0, s1: L + 4, n: 26, path, cross: (s) => [[-w, h(s)], [-w + 1, h(s)], [w - 1, h(s)], [w, h(s)]], color: (s, k) => (s > L ? c[2] : k !== 1 ? str[0] : Math.floor(s / 1.6) % 2 ? c[0] : c[1]), type: () => PAINT, depth: 1.4, wallColor: () => str[1], wallType: PAINT }); }
    const { path } = face(24 - L, 1), sp = (s) => { const u = s < L ? s : 2 * L - s; return R - Math.sqrt(Math.max(0, R * R - u * u)); }; this.sweep(Pn, { s0: 0, s1: 2 * L, n: 40, path, cross: (s) => [[-w, sp(s)], [-w + 1, sp(s)], [w - 1, sp(s)], [w, sp(s)]], color: (s, k) => (k !== 1 ? str[0] : Math.floor(s / 1.6) % 2 ? c[0] : c[1]), type: () => PAINT, depth: 1.4, wallColor: () => str[2 % str.length], wallType: PAINT });
  }

  // ---- at the canyon: a lane out between the two berms, bending over to the jump's run-up (a deck: smooth at any terrain resolution), red and white kerbs
  strip() {
    const Pn = this.G.paint, X0 = 88, X1 = N.JUMP_X + 4, L = X1 - X0, zAt = (x) => N.JUMP_Z * smoothstep(X0 + 8, N.JUMP_X - 4, x), dz = (x) => (zAt(x + 0.5) - zAt(x - 0.5)), red = col(0xc8102e), wht = col(0xf4f4f4), asph = col(0x3a3e46), dy = this.linkDy, w = 6;
    const path = (s) => { const x = X0 + s, k = Math.hypot(1, dz(x)); return { p: V(x, 0, zAt(x)), t: V(1 / k, 0, dz(x) / k), r: V(-dz(x) / k, 0, 1 / k) }; }, y = (s) => 0.05 + dy * smoothstep(30, L - 6, s);
    this.sweep(Pn, { s0: 0, s1: L, n: Math.ceil(L / 2.5), path, cross: (s) => [[-w, y(s)], [-w + 0.6, y(s)], [w - 0.6, y(s)], [w, y(s)]], color: (s, k) => (k === 1 ? asph : Math.floor(s / 5) % 2 ? red : wht), type: () => PAINT, depth: 1, wallColor: () => col(0x6c7178), wallType: PAINT, floor: Math.min(0, dy) - 6, flat: true });
    for (let s = 6; s < L - 6; s += 8) { const a = path(s), b = path(s + 4), q = (f, v, t) => f.p.clone().addScaledVector(f.r, v).setY(y(t) + 0.02); this.signQuad([q(a, -2, s), q(a, 2, s), q(b, 2, s + 4), q(b, -2, s + 4)], ATLAS.chev); }
    this.arch(path(3), 'daredevil');
  }

  // ---- a show round it: arches, crowds behind their boards, screens, flags, the teams' trucks, floodlights
  dressing() {
    const T = this.T, D = [WAY.A, WAY.B, WAY.C, WAY.D], fly = [T.flags.find((c) => c !== 0xffffff && c !== 0xf4f4f4) ?? 0xe0262a, 0xffc61a, 0x1f6fe0, 0xff6a13, 0x1fa84a];
    this.arch(WAY.A.at(7), 'finish'); this.arch(WAY.B.at(5), 'tabletop'); this.arch(WAY.C.at(6), 'crush'); this.arch(WAY.D.at(5), 'bus'); this.sign(V(24, 0, -12.5), 'yard', 11, 1);
    // the crowd: boards you can hit in front of them
    for (const [x, z, len, f, z1] of [[64, 78, 66, 1, 71], [26, -78, 74, -1, -70.5], [22, -38, 56, 1, -46.5]]) { this.stand(x, z, len, f); this.behind(x, z + f * 6.27, len, f); this.boards(x - len / 2 - 2, x + len / 2 + 2, z1, f); }
    // screens, at the ends of the infield and between the two dirt berms
    this.screen(V(-34, 0, 39), V(1, 0, 0.35), 0); if (!this.link) this.screen(V(139, 0, 0), V(-1, 0, 0), 2); this.screen(V(-34, 0, -39), V(1, 0, -0.35), 4);
    this.sign(V(N.XW - N.RW - 9.8, 9.2, 0), 'wall', 12, 0, true, V(-1, 0, 0)); this.sign(V(N.XW - N.RW - 10.1, 9.2, 0), 'wall', 12, 0, true, V(1, 0, 0));
    // the paddock, between the loop's lane and the motocross one
    for (let i = 0; i < 4; i++) this.team(2 + i * 24, 39.5, i);
    // feather flags along the lanes, pennants round the outside
    D.forEach((w, k) => { for (let s = 16, i = 0; s < w.L - 8; s += 15, i++) for (const sd of [-1, 1]) { const f = w.at(s), p = f.p.addScaledVector(f.r, sd * (TW + 2.4)); if (this.taken(p)) continue; this.feather(p, f.t, col(fly[(i + k) % fly.length])); } });
    for (let s = 14; s < WAY.sweep.L - 12; s += 9) { const f = WAY.sweep.at(s); this.feather(f.p.addScaledVector(f.r, -WAY.sweep.side * (TW + 2)), f.t, col(fly[Math.floor(s / 9) % fly.length])); }
    // pots of flame either side of the big jumps' lips and of the ring
    const B = this.busInfo, d = WAY.D, q = N.XE - B.lip; for (const s of [q - 5, q + 1, q + 12]) for (const sd of [-1, 1]) { const f = d.at(s); this.flames(f.p.addScaledVector(f.r, sd * 9)); }
    { const w = WAY.B; for (const sd of [-1, 1]) { const f = w.at(ON.triple + 10); this.flames(f.p.addScaledVector(f.r, sd * 8.6)); } }
    for (const [x, z] of [[-128, 74], [-20, 80], [108, 80], [-128, -74], [-26, -80], [84, -80], [-8, 32], [102, -32]]) this.tower(x, z, 1);
    this.corners();
  }
  // nothing to be stood here: the loop and what holds it, the start ramp, the crushed cars, the buses
  taken(p) { const L = this.loopInfo, B = this.busInfo; return (p.z > 47 && ((p.x > L.entryX - 4 && p.x < L.exitXpark + 2) || p.x < this.startRamp.end + 3)) || (p.z < -45 && p.x < B.lip + 14 && p.x > B.end) || (Math.abs(p.z + 20) < 12 && p.x > -45 && p.x < -14); }
  // an inflated arch over the lane, a board across its top
  arch(f, key) {
    const Pn = this.G.paint, T = this.T, C = T.archC.map(col), R = 0.95, W = TW + 1.7, H = 7.2, rows = 26, k = 9, P = (u) => { const a = Math.PI * u, c = Math.cos(a), n = Math.sin(a), e = (v) => Math.sign(v) * Math.abs(v) ** 0.55; return f.p.clone().addScaledVector(f.r, W * e(c)).add(V(0, H * e(n), 0)); };
    const ring = (i) => { const u = i / rows, p = P(u), t = P(Math.min(1, u + 0.01)).sub(P(Math.max(0, u - 0.01))).normalize(), s = f.t, n = t.clone().cross(s); return Array.from({ length: k + 1 }, (_, j) => { const a = (j / k) * Math.PI * 2, o = s.clone().multiplyScalar(Math.cos(a)).addScaledVector(n, Math.sin(a)); return { p: p.clone().addScaledVector(o, R), n: o }; }); };
    let a = ring(0); for (let i = 0; i < rows; i++) { const b = ring(i + 1), c = C[Math.floor(i / 2) % C.length]; for (let j = 0; j < k; j++) this.quad(Pn, a[j].p, a[j + 1].p, b[j + 1].p, b[j].p, c, null, a[j].n.clone().add(b[j + 1].n), [a[j].n, a[j + 1].n, b[j + 1].n, b[j].n]); a = b; }
    for (const sd of [1, -1]) this.sign(f.p.clone().addScaledVector(f.t, -sd * 1.05).setY(H - 1.05), key, 9.5, 0, true, f.t.clone().multiplyScalar(sd));
  }
  // sponsors' boards along x0..x1 at z, facing the track (f: which way the crowd is): a low wall, there to be hit
  boards(x0, x1, z, f) {
    const Pn = this.G.paint, n = Math.round((x1 - x0) / 6), w = (x1 - x0) / n, h = 1.15; this.box(Pn, (x0 + x1) / 2, 0, z + f * 0.2, x1 - x0, h, 0.3, 0, col(0x24272c), [PAINT, 0.3]);
    for (let i = 0; i < n; i++) { const a = V(x0 + i * w + 0.05, 0.04, z + f * 0.04), b = V(x0 + (i + 1) * w - 0.05, 0.04, z + f * 0.04), up = V(0, h - 0.06, 0), q = f > 0 ? [b, a] : [a, b]; this.signQuad([q[0], q[1], q[1].clone().add(up), q[0].clone().add(up)], ATLAS[`ad${(i * 5 + (f > 0 ? 0 : 2)) % 6}`]); }
  }
  // banners along a stand's back wall
  behind(x, z, len, f) { const n = Math.floor(len / 13); for (let i = 0; i < n; i++) { const c = x + (i - (n - 1) / 2) * 13, a = V(c - 6, 2.2, z), b = V(c + 6, 2.2, z), q = f > 0 ? [a, b] : [b, a], up = V(0, 2.4, 0); this.signQuad([q[0], q[1], q[1].clone().add(up), q[0].clone().add(up)], ATLAS[`ad${(i * 5 + (f > 0 ? 3 : 1)) % 6}`]); } }
  // a big screen on its truss, facing `to`: the park's name, and who pays for it
  screen(p, to, k) {
    const Pn = this.G.paint, d = to.clone().setY(0).normalize(), a = V(d.z, 0, -d.x), w = 13, h = 7.6, y0 = 4.6, st = col(0x8a9096), at = (u, y, o = 0) => p.clone().addScaledVector(a, u).addScaledVector(d, o).setY(y), yaw = Math.atan2(-a.z, a.x);
    { const c = at(0, 0, -0.35); this.box(Pn, c.x, y0 - 0.3, c.z, w + 0.6, h + 0.6, 0.5, yaw, col(0x14161a)); }
    for (const u of [-w / 2 - 0.7, w / 2 + 0.7]) { for (const [du, o] of [[-0.35, -0.7], [0.35, -0.7], [0, 0]]) { const c = at(u + du, 0, o - 0.2); this.box(Pn, c.x, 0, c.z, 0.12, y0 + h + 1.2, 0.12, yaw, st); } for (let y = 0.6; y < y0 + h; y += 1.5) this.tube(Pn, at(u - 0.35, y, -0.9), at(u + 0.35, y + 1.5, -0.9), 0.04, 0.04, 3, st, false); }
    this.tube(Pn, at(-w / 2 - 0.7, y0 + h + 0.9, -0.5), at(w / 2 + 0.7, y0 + h + 0.9, -0.5), 0.16, 0.16, 5, st);
    const Q = (u0, u1, v0, v1, key) => this.signQuad([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], ATLAS[key]); Q(-w / 2, w / 2, y0 + h - 3.3, y0 + h, 'name'); Q(-w / 2, 0, y0 + 2.1, y0 + h - 3.3, `ad${k}`); Q(0, w / 2, y0 + 2.1, y0 + h - 3.3, `ad${k + 1}`); Q(-w / 2, w / 2 - 2.2, y0, y0 + 2.1, 'daredevil'); Q(w / 2 - 2.2, w / 2, y0, y0 + 2.1, 'tv');
    const back = (v0, v1, key) => this.signQuad([at(w / 2, v0, -0.68), at(-w / 2, v0, -0.68), at(-w / 2, v1, -0.68), at(w / 2, v1, -0.68)], ATLAS[key]); back(y0 + h - 3.3, y0 + h, 'name'); back(y0 + 1.1, y0 + 3.6, `ad${(k + 3) % 6}`);
  }
  // a feather flag, as tall as a truck, along the lane: a pole that bends over at its top, on a cross base; its sail, full by the pole and hollow at its free edge, with a pale band and a dark foot
  feather(p, t, c) {
    const Pn = this.G.paint, h = 4.7, dir = t.clone().multiplyScalar(-1), a0 = this.rnd() * 6, pole = (v) => { const k = Math.max(0, (v - 0.62) / 0.38); return [0.62 * k ** 2.2, 0.12 + v * h - 0.22 * k ** 3]; }, side = V(-dir.z, 0, dir.x), at = (u, y, w = 0) => p.clone().addScaledVector(dir, u).addScaledVector(side, w).add(V(0, y, 0));
    const N = 9, grey = col(0x9a9ea4); for (let i = 0; i < N; i++) { const [u0, y0] = pole(i / N), [u1, y1] = pole((i + 1) / N); this.tube(Pn, at(u0, y0), at(u1, y1), 0.028, 0.026, 4, grey, false); } for (const s of [-1, 1]) this.tube(Pn, at(-0.45, 0.05, -0.45 * s), at(0.45, 0.05, 0.45 * s), 0.035, 0.035, 4, col(0x2a2c30), false);
    const pale = col(0xf4f4f4), low = shade(c, 0.55), M = 11, wide = (v) => 0.92 * Math.min(1, (v - 0.12) / 0.05 + 0.55) * (v < 0.86 ? 1 : Math.sqrt(Math.max(0, 1 - ((v - 0.86) / 0.14) ** 2)) * 0.7 + 0.3), sail = (i, k) => { const v = 0.14 + (0.86 * i) / M, [u, y] = pole(Math.min(1, v)), w = wide(v) * (k / 2) * (v > 0.99 ? 0.12 : 1); return at(u + w, y - 0.05 * k, 0.13 * (k / 2) * Math.sin(a0 + v * 9 + k)); };
    for (let i = 0; i < M; i++) for (let k = 0; k < 2; k++) { const v = i / M, C = v < 0.13 ? low : v > 0.3 && v < 0.62 ? (v > 0.39 && v < 0.54 ? pale : low) : c, I = [[i, k], [i, k + 1], [i + 1, k + 1], [i + 1, k]], q = I.map(([a, b]) => sail(a, b)), n = I.map(([a, b]) => { const m = sail(Math.min(M, a + 0.5), b).sub(sail(Math.max(0, a - 0.5), b)).cross(sail(a, b + 0.5).sub(sail(a, b - 0.5))).normalize(); return m.dot(side) < 0 ? m.negate() : m; }); this.quad(Pn, ...q, C, null, side, n); this.quad(Pn, ...q, C, null, side.clone().negate(), n.map((m) => m.clone().negate())); }
  }
  // A team in the paddock: its transporter (a tractor, pitstock.json, and a race trailer), an awning out from the trailer's side over a printed floor, a work bench, tyres and two bikes on their stands, or a buggy.
  // Close by all of it is there (G.near); from further off boxes stand for the finer things (G.far)
  team(x, z, i) {
    const Pn = this.G.paint, N = this.G.near, F = this.G.far, T = this.T, c = col(T.crush[i % T.crush.length]), wht = col(0xf2f2ee), dark = col(0x17181a), alu = col(0xb8bcc0), grey = col(0x4a4e55), deep = shade(c, 0.6), P = (u, y, v) => V(x + u, y, z + v), B = (g, u, y, v, su, sy, sv, k, t = k) => this.box(g, x + u, y, z + v, su, sy, sv, 0, k, null, t), rod = (a, b, r, k = alu, n = 6) => this.tube(N, a, b, r, r, n, k, false);
    const Z = 4, U0 = -8.5, U1 = 4.7, W = 2.55, TOP = 4;
    // the trailer: its box, a colour below and white above, thin aluminium along its edges, a low belly of lockers between the legs and the axles
    B(Pn, (U0 + U1) / 2, 1.2, Z, U1 - U0, 0.85, W, c); B(Pn, (U0 + U1) / 2, 2.05, Z, U1 - U0, TOP - 2.05, W, wht, col(0xd8dadc)); B(Pn, -1.3, 0.42, Z, 4.6, 0.78, W - 0.1, deep);
    for (const s of [-1, 1]) { const v = Z + s * (W / 2 + 0.012); for (const [y, t] of [[1.2, 0.09], [2.02, 0.05], [TOP - 0.1, 0.1]]) B(N, (U0 + U1) / 2, y, v, U1 - U0, t, 0.05, alu); for (const u of [U0 + 0.03, U1 - 0.03]) B(N, u, 1.2, v, 0.09, TOP - 1.2, 0.06, alu); for (let k = 0; k < 4; k++) { B(N, -3.02 + k * 1.15, 0.5, v - s * 0.05, 1.08, 0.62, 0.04, shade(c, 0.72)); B(N, -3.02 + k * 1.15, 0.86, v - s * 0.02, 0.16, 0.05, 0.03, alu); } for (let u = U0 + 0.5; u < U1; u += 2.1) B(N, u, 1.13, v, 0.12, 0.05, 0.03, col(0xff9a1c)); }
    for (const u of [U0 - 0.01, U1 + 0.01]) for (const y of [1.2, TOP - 0.1]) B(N, u, y, Z, 0.05, 0.1, W, alu); for (const s of [-1, 1]) { B(N, U0 - 0.03, 1.3, Z + s * 0.62, 0.05, 2.5, 1.18, wht); for (const k of [0.25, 0.42]) rod(P(U0 - 0.08, 1.35, Z + s * k), P(U0 - 0.08, 3.75, Z + s * k), 0.02); B(N, U0 - 0.03, 0.85, Z + s * 1, 0.08, 0.16, 0.42, col(0xc01818)); } B(N, U0 - 0.02, 0.6, Z, 0.1, 0.14, 2.3, dark);
    this.put(N, 'tractor', P(-0.2, 0, Z), -Math.PI / 2, c); for (const [u, s, name] of [[5.9, -1, 'front'], [5.9, 1, 'front'], [2.33, -1, 'twin'], [2.33, 1, 'twin'], ...[-7.35, -6.15, -4.95].flatMap((u) => [[u, -1, 'twin'], [u, 1, 'twin']])]) this.put(N, name, P(u, 0.54, Z + s * (name === 'front' ? 1.02 : 0.95)), s > 0 ? Math.PI / 2 * 0 + Math.PI * 1.5 + Math.PI / 2 : Math.PI, c);
    B(N, -6.15, 1.12, Z, 4, 0.08, W - 0.1, dark); for (const s of [-1, 1]) { rod(P(1.4, 0.1, Z + s * 0.8), P(1.4, 1.2, Z + s * 0.8), 0.06, grey); B(N, 1.4, 0, Z + s * 0.8, 0.35, 0.1, 0.3, grey); }
    B(F, 6.2, 0.55, Z, 2, 2.35, 2.4, c, wht); B(F, 6.85, 1.6, Z, 0.8, 0.9, 2.42, col(0x101316)); B(F, 2.6, 0.6, Z, 5, 0.4, 1.2, dark); for (const u of [5.9, 2.33, -6.15]) for (const s of [-1, 1]) B(F, u, 0, Z + s * 0.98, u < 0 ? 3.4 : 1.05, 1.05, 0.5, dark);
    // what its sides say; on the pit's side a door with steps, and a window
    for (const sd of [-1, 1]) { const v = z + Z + sd * (W / 2 + 0.03), a = sd > 0 ? -7.9 : -7.9, b = sd > 0 ? 4.1 : 1.2, q = [V(x + a, 2.12, v), V(x + b, 2.12, v), V(x + b, 3.82, v), V(x + a, 3.82, v)]; this.signQuad(sd > 0 ? q : [q[1], q[0], q[3], q[2]], ATLAS[`ad${i % 6}`]); }
    { const v = Z - W / 2 - 0.03; B(N, 2.1, 1.25, v, 0.95, 2.2, 0.05, shade(wht, 0.8)); B(N, 2.1, 2.45, v - 0.02, 0.6, 0.7, 0.03, dark); B(N, 3.7, 2.4, v, 1.1, 0.8, 0.05, dark); for (let k = 0; k < 4; k++) B(N, 2.1, 0.2 + k * 0.28, v - 1.1 + k * 0.28, 0.95, 0.05, 0.28, alu); for (const s of [-0.47, 0.47]) { rod(P(2.1 + s, 0.1, v - 1.2), P(2.1 + s, 1.25, v - 0.05), 0.03); rod(P(2.1 + s, 1.05, v - 1.2), P(2.1 + s, 2.2, v - 0.05), 0.02); rod(P(2.1 + s, 0.1, v - 1.2), P(2.1 + s, 1.05, v - 1.2), 0.02); } }
    this.solid(x - 8.6, x + 7.4, z + 2.7, z + 5.3, TOP, 1.2);
    // the awning: a roof on arched ribs from the trailer's top to a row of legs, white down its middle; a scalloped edge; walls at its two ends
    const a0 = -8.2, a1 = 1.4, n = 6, R = 6, V0 = Z - W / 2, V1 = -2.9, arc = (k) => { const w = k / R; return [3.85 - 1.05 * w + 0.28 * Math.sin(Math.PI * w), V0 + (V1 - V0) * w]; };
    for (let j = 0; j < n; j++) { const u0 = a0 + ((a1 - a0) * j) / n, u1 = a0 + ((a1 - a0) * (j + 1)) / n, k0 = j === 2 || j === 3 ? wht : c, und = shade(k0, 0.6); for (let k = 0; k < R; k++) { const [y0, v0] = arc(k), [y1, v1] = arc(k + 1), sag = (u) => (u === 0.5 ? 0.05 : 0), um = (u0 + u1) / 2; for (const [p0, p1, s0, s1] of [[u0, um, 0, 0.5], [um, u1, 0.5, 0]]) { const o = V(0, v0 - v1, y1 - y0); this.quad(Pn, P(p0, y0 - sag(s0), v0), P(p1, y0 - sag(s1), v0), P(p1, y1 - sag(s1), v1), P(p0, y1 - sag(s0), v1), k0, null, o); this.quad(Pn, P(p0, y0 - sag(s0) - 0.03, v0), P(p1, y0 - sag(s1) - 0.03, v0), P(p1, y1 - sag(s1) - 0.03, v1), P(p0, y1 - sag(s0) - 0.03, v1), und, null, o.clone().negate()); } } }
    { const [y, v] = arc(R), m = 24, w = (a1 - a0) / m; for (let k = 0; k < m; k++) { const u = a0 + k * w, K = Math.floor(k / 4) % 6 === 2 || Math.floor(k / 4) % 6 === 3 ? c : wht, q = [P(u, y - 0.3, v), P(u + w / 2, y - 0.4, v), P(u + w, y - 0.3, v), P(u + w, y, v), P(u, y, v)]; for (const s of [1, -1]) { const L = s > 0 ? q : q.slice().reverse(); for (let e = 1; e < 4; e++) this.tri(N, L[0], L[e], L[e + 1], K); } } }
    for (let j = 0; j <= n; j += 2) { const u = a0 + ((a1 - a0) * j) / n; for (let k = 0; k < R; k++) rod(P(u, arc(k)[0] - 0.06, arc(k)[1]), P(u, arc(k + 1)[0] - 0.06, arc(k + 1)[1]), 0.035); rod(P(u, 0, V1), P(u, arc(R)[0], V1), 0.045); B(N, u, 0, V1, 0.32, 0.04, 0.32, grey); this.cyl(N, x + u + 0.32, 0, z + V1, 0.16, 0.16, 0.3, 10, dark); }
    for (const [u, o] of [[a0, -1], [a1, 1]]) { const L = [P(u, 0.12, V0 - 0.1), P(u, 0.12, V1 + 0.1)], M = [P(u, arc(0)[0] - 0.1, V0 - 0.1), P(u, arc(R)[0] - 0.1, V1 + 0.1)]; if (o > 0) { L[1] = P(u, 0.12, 1.2); M[1] = P(u, 3.35, 1.2); if (i % 2) continue; L[1] = P(u, 0.12, 0.9); M[1] = P(u, 3.3, 0.9); } for (const s of [1, -1]) this.quad(Pn, L[0], L[1], M[1], M[0], shade(s === o ? c : deep, 1), null, V(s, 0, 0)); }
    // the floor: rubber tiles, a border in the team's colour
    { const t = 0.96, nu = 10, nv = 5, L = [col(0x54585e), col(0x494d53)]; for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) { const e = a === 0 || a === nu - 1 || b === 0 || b === nv - 1; this.quad(Pn, P(a0 + a * t, 0.06, V1 + 0.2 + b * t), P(a0 + (a + 1) * t, 0.06, V1 + 0.2 + b * t), P(a0 + (a + 1) * t, 0.06, V1 + 0.2 + (b + 1) * t), P(a0 + a * t, 0.06, V1 + 0.2 + (b + 1) * t), e ? c : L[(a + b) % 2], null, Y); } }
    // along the trailer: tool chests, a bench with a vice, fuel cans, a stack of tyres; a fan and two folding chairs by the legs
    const chest = (u, k, w = 1.1) => { B(N, u, 0.16, 2.2, w, 0.86, 0.55, k); B(N, u, 1.02, 2.2, w + 0.04, 0.05, 0.59, col(0x2a2c30)); for (let q = 0; q < 5; q++) { B(N, u, 0.22 + q * 0.155, 1.92, w - 0.08, 0.13, 0.02, shade(k, 0.85)); B(N, u, 0.305 + q * 0.155, 1.9, w - 0.25, 0.022, 0.03, alu); } for (const s of [-1, 1]) this.cyl(N, x + u + s * (w / 2 - 0.1), 0.06, z + 2.05, 0.05, 0.05, 0.1, 8, dark); };
    chest(-7.2, col(0xc8201c)); chest(-6, col(0xc8201c)); B(N, -4.2, 0.86, 2.2, 1.9, 0.06, 0.62, alu); for (const s of [-0.88, 0.88]) for (const v of [1.94, 2.46]) B(N, -4.2 + s, 0.06, v, 0.05, 0.8, 0.05, grey); B(N, -4.2, 0.3, 2.2, 1.8, 0.04, 0.55, grey); B(N, -4.7, 0.92, 2.1, 0.2, 0.18, 0.16, col(0x2c5c9a)); B(N, -3.8, 0.92, 2.25, 0.4, 0.16, 0.25, dark); B(N, -4.35, 0.34, 2.2, 0.5, 0.3, 0.35, col(0xf2c21e));
    for (const [u, k] of [[-2.85, 0xd02a22], [-2.5, 0xd02a22], [-2.15, 0xf4f4f4]]) { B(N, u, 0.06, 2.3, 0.26, 0.42, 0.34, col(k)); this.cyl(N, x + u, 0.48, z + 2.3, 0.05, 0.05, 0.09, 8, dark); }
    const tyre = (u, y, v, r = 0.33, w = 0.13) => { const m = 14, S = [[r - 0.13, 0], [r - 0.02, 0], [r, 0.03], [r, w - 0.03], [r - 0.02, w], [r - 0.13, w]]; for (let a = 0; a < m; a++) for (let q = 0; q < S.length; q++) { const [p0, h0] = S[q], [p1, h1] = S[(q + 1) % S.length], A = (e) => (e / m) * Math.PI * 2, g = (e, p, h) => P(u + Math.cos(A(e)) * p, y + h, v + Math.sin(A(e)) * p), mid = A(a + 0.5), o = V(Math.cos(mid) * (h1 - h0), p0 - p1, Math.sin(mid) * (h1 - h0)); this.quad(N, g(a, p0, h0), g(a + 1, p0, h0), g(a + 1, p1, h1), g(a, p1, h1), dark, null, o); } }; for (const [u, v, k] of [[-1.35, 2.2, 5], [-0.6, 2.25, 4]]) for (let q = 0; q < k; q++) tyre(u + 0.02 * (q % 2), 0.07 + q * 0.135, v);
    for (const u of [-0.2, 0.6]) { const v = -1.9; for (const s of [-0.24, 0.24]) { rod(P(u + s, 0.06, v - 0.22), P(u + s, 0.86, v + 0.22), 0.016); rod(P(u + s, 0.06, v + 0.22), P(u + s, 0.48, v - 0.22), 0.016); } this.quad(N, P(u - 0.24, 0.46, v - 0.2), P(u + 0.24, 0.46, v - 0.2), P(u + 0.24, 0.44, v + 0.18), P(u - 0.24, 0.44, v + 0.18), c, null, Y); for (const s of [1, -1]) this.quad(N, P(u - 0.24, 0.5, v + 0.12), P(u + 0.24, 0.5, v + 0.12), P(u + 0.24, 0.92, v + 0.24), P(u - 0.24, 0.92, v + 0.24), c, null, V(0, 0, s)); }
    B(F, -6.6, 0.06, 2.2, 2.3, 1, 0.55, col(0xc8201c)); B(F, -4.2, 0.1, 2.2, 1.9, 0.82, 0.6, alu); for (const u of [-1.35, -0.6]) this.cyl(F, x + u, 0, z + 2.2, 0.33, 0.33, 0.62, 8, dark);
    // two race bikes on their stands, or the buggy up on its jacks
    if (i % 2) for (const [u, turn] of [[-6.1, 0.35], [-3.3, 0.35]]) { this.put(N, 'bike', P(u, 0.34, -0.5), turn, c); B(N, u, 0.06, -0.5, 0.42, 0.34, 0.46, alu); B(N, u, 0.4, -0.5, 0.36, 0.04, 0.4, dark); B(F, u, 0.4, -0.5, 0.35, 0.9, 1.9, c); }
    else { this.put(N, 'buggy', P(-4.2, 0.2, -0.2), -Math.PI / 2 + 0.16, c); B(F, -4.2, 0.5, -0.2, 3.6, 0.5, 1.2, c); B(F, -4.5, 1, -0.2, 1.5, 0.8, 1, dark); for (const a of [-1.4, 1.4]) for (const v of [-1.1, 1.1]) B(F, -4.2 + a, 0.2, -0.2 + v, 0.85, 0.85, 0.35, dark); }
    // a rope on posts along its front, and a board with who they are
    { const v = V1 - 0.9, L = [a0, a0 + 2.4, a0 + 4.8, a0 + 7.2, a1]; for (const u of L) { rod(P(u, 0, v), P(u, 0.95, v), 0.03); this.cyl(N, x + u, 0, z + v, 0.17, 0.14, 0.05, 10, grey); } for (let k = 0; k + 1 < L.length; k++) for (let q = 0; q < 4; q++) { const y = (w) => 0.9 - 0.22 * Math.sin(Math.PI * w); rod(P(L[k] + (L[k + 1] - L[k]) * (q / 4), y(q / 4), v), P(L[k] + (L[k + 1] - L[k]) * ((q + 1) / 4), y((q + 1) / 4), v), 0.018, c, 4); } }
  }
  // a steel pot with a tongue of flame
  flames(p) {
    const L = this.G.lamp, r = this.rnd, hot = [0xffd25a, 0xff9a1c, 0xff5a12].map(col); this.box(this.G.paint, p.x, 0, p.z, 0.9, 0.9, 0.9, 0, col(0x2a2c30));
    for (let k = 0; k < 3; k++) { const n = 6, R = 0.42 - k * 0.09, h = 2.9 - k * 0.7 + r() * 0.5, tip = V(p.x + (r() - 0.5) * 0.5, 0.9 + h, p.z + (r() - 0.5) * 0.5); for (let j = 0; j < n; j++) { const a = (j / n) * Math.PI * 2, b = ((j + 1) / n) * Math.PI * 2, A = V(p.x + Math.cos(a) * R, 1.3, p.z + Math.sin(a) * R), B = V(p.x + Math.cos(b) * R, 1.3, p.z + Math.sin(b) * R), foot = V(p.x, 0.85, p.z); this.tri(L, B, A, tip, hot[2 - k]); this.tri(L, A, B, foot, hot[0]); } }
  }
  // what fills the pad's corners: the place's own
  corners() {
    const T = this.T, r = this.rnd, spots = [[-138, 60], [-140, -62], [142, 74], [142, -74]];
    if (T.containers) { const C = [0xc0392b, 0x1f5fa8, 0x2e8b57, 0xe67e22, 0xf1c40f, 0x8e44ad].map(col); for (const [x, z] of spots) for (let k = 0; k < 5; k++) { const c = C[Math.floor(r() * 6)], lev = k < 3 ? 0 : 1, X = x + (r() - 0.5) * 2, Z = z + ((k % 3) - 1) * 2.7; this.box(this.G.paint, X, lev * 2.6, Z, 12.2, 2.6, 2.44, 0, c, null, shade(c, 0.85)); for (let u = -5.4; u < 6; u += 1.2) for (const sd of [-1, 1]) this.box(this.G.paint, X + u, lev * 2.6 + 0.2, Z + sd * 1.23, 0.5, 2.2, 0.06, 0, shade(c, 0.8)); if (!lev) this.solid(X - 6.1, X + 6.1, Z - 1.22, Z + 1.22, 2.6, 1.2); } }
    else if (T.flag === 'cowbell') for (const [x, z] of spots) for (let k = 0; k < 9; k++) { const a = k * 2.4, d = 1.6 + (k % 4) * 1.5; this.cyl(this.G.paint, x + Math.cos(a) * d, k > 6 ? 1.25 : 0, z + Math.sin(a) * d, 0.75, 0.75, 1.25, 10, col([0xd8b45a, 0xcaa44c, 0xe0be66][k % 3])); }
    else if (T.palms ?? T.arch === 'tiki') for (const [x, z] of spots) for (let k = 0; k < 6; k++) this.palm(V(x + (r() - 0.5) * 14, 0, z + (r() - 0.5) * 12), 7 + r() * 4);
    else for (const [x, z] of spots) for (let k = 0; k < 6; k++) this.rock(V(x + (r() - 0.5) * 13, 0, z + (r() - 0.5) * 11), 0.9 + r() * 2.2);
  }
}
