// What New York's landmarks are made of (tools/models/landmarks/): rods between two points, flat pieces, letters written with rods, and what is solid. A model's axes are the World's own (x, y up, z), its middle where kern/places.h
// puts it, so nothing is turned as it is stood. A part is what is drawn alike: { look, near, far (m off, 0: however far), move, rods, mesh }.
//   look     PAINT: floodlit at night a little; BRIGHT: a lot; NEON: colours that glow after dark
//   move     '': stands; 'wheel': turns about its hub; 'car': one each place on the wheel; 'train': one each car of the train
//   rods     made into prisms of three sides (thin ones, rounded by their light) or four as they are loaded (kern/sited.h rods), seven numbers each and a colour's
import * as THREE from 'three';
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const lerp = (a, b, t) => a + (b - a) * t;

export class Part {
  constructor(look, near = 0, far = 0, move = '') { this.look = look; this.near = near; this.far = far; this.move = move; this.rodP = []; this.rodC = []; this.paints = []; this.pos = []; this.nor = []; this.col = []; }
  paint(c) { let k = this.paints.indexOf(c); if (k < 0) k = this.paints.push(c) - 1; return k; }
  // from a to b, w across; h: how tall if it isn't square (its up as near y as it can be)
  rod(a, b, w, c, h = w) { if (a.distanceToSquared(b) < 1e-4) return this; this.rodP.push(a.x, a.y, a.z, b.x, b.y, b.z, w, h); this.rodC.push(this.paint(c)); return this; }
  line(L, w, c, h = w, shut = false) { for (let k = 0; k + 1 < L.length + (shut ? 1 : 0); k++) this.rod(L[k], L[(k + 1) % L.length], w, c, h); return this; }
  tri(a, b, c, color, na, nb, nc, both = false) {
    const n = na ? null : b.clone().sub(a).cross(c.clone().sub(a)), q = new THREE.Color(color); if (n && n.lengthSq() < 1e-9) return; n?.normalize();
    const put = (L) => { for (const [p, m, s] of L) { this.pos.push(p.x, p.y, p.z); this.nor.push(m.x * s, m.y * s, m.z * s); this.col.push(q.r, q.g, q.b); } };
    put([[a, na || n, 1], [b, nb || n, 1], [c, nc || n, 1]]); if (both) put([[a, na || n, -1], [c, nc || n, -1], [b, nb || n, -1]]);
  }
  quad(a, b, c, d, color, both = false) { this.tri(a, b, c, color, null, null, null, both); this.tri(a, c, d, color, null, null, null, both); }
  // a box: its middle's foot, along (ux, uz) hl and across it hw, from y0 to y1
  box(x, z, ux, uz, hl, hw, y0, y1, side, top = side, bottom = false) {
    const P = (a, b, y) => V(x + ux * a * hl - uz * b * hw, y, z + uz * a * hl + ux * b * hw), c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) { const p = c[k], q = c[(k + 1) % 4]; this.quad(P(...q, y0), P(...p, y0), P(...p, y1), P(...q, y1), side); }
    this.quad(P(-1, 1, y1), P(1, 1, y1), P(1, -1, y1), P(-1, -1, y1), top); if (bottom) this.quad(P(-1, -1, y0), P(1, -1, y0), P(1, 1, y0), P(-1, 1, y0), side);
  }
  // a flat outline (x, z) stood up from y0 to y1, its roof
  slab(L, y0, y1, side, top = side, bottom = null) {
    let A = 0; for (let k = 0; k < L.length; k++) { const p = L[k], q = L[(k + 1) % L.length]; A += p[0] * q[1] - q[0] * p[1]; } if (A > 0) L = L.slice().reverse();
    for (let k = 0; k < L.length; k++) { const p = L[k], q = L[(k + 1) % L.length]; this.quad(V(p[0], y0, p[1]), V(q[0], y0, q[1]), V(q[0], y1, q[1]), V(p[0], y1, p[1]), side); }
    const P = L.map((p) => new THREE.Vector2(...p)); for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(P, [])) for (const [y, paint] of [[y1, top], [y0, bottom]]) { if (paint === null) continue; const T = [a, b, c].map((k) => V(L[k][0], y, L[k][1])), up = T[1].clone().sub(T[0]).cross(T[2].clone().sub(T[0])).y > 0; if (up === (y === y1)) this.tri(...T, paint); else this.tri(T[0], T[2], T[1], paint); }
  }
  // turned about the upright line at (x, z): rings of [radius, y], smooth round, flat between rings
  lathe(x, z, R, n, color, from = 0, to = Math.PI * 2) {
    for (let k = 0; k + 1 < R.length; k++) for (let i = 0; i < n; i++) {
      const [r0, y0] = R[k], [r1, y1] = R[k + 1], a = lerp(from, to, i / n), b = lerp(from, to, (i + 1) / n), P = (r, y, t) => V(x + Math.cos(t) * r, y, z + Math.sin(t) * r), l = Math.hypot(r1 - r0, y1 - y0) || 1, N = (t) => V((Math.cos(t) * (y1 - y0)) / l, (r0 - r1) / l, (Math.sin(t) * (y1 - y0)) / l), c = Array.isArray(color) ? color[k] : color;
      if (r0 > 1e-6) this.tri(P(r0, y0, a), P(r1, y1, b), P(r0, y0, b), c, N(a), N(b), N(b)); if (r1 > 1e-6) this.tri(P(r0, y0, a), P(r1, y1, a), P(r1, y1, b), c, N(a), N(a), N(b));
    }
  }
  model() {
    const o = { look: this.look, near: this.near, far: this.far }; if (this.move) o.move = this.move;
    if (this.rodC.length) { o.rods = Float32Array.from(this.rodP); o.paint = Uint8Array.from(this.rodC); o.paints = this.paints; }
    if (this.pos.length) o.mesh = { pos: Float32Array.from(this.pos), nor: Float32Array.from(this.nor), col: Float32Array.from(this.col) }; return o;
  }
}

// ---- letters, a stroke at a time, in a square 0..1 (y up)
const o = [[0.3, 0], [0.7, 0], [1, 0.3], [1, 0.7], [0.7, 1], [0.3, 1], [0, 0.7], [0, 0.3], [0.3, 0]];
const LETTERS = {
  C: [[[1, 0.75], [0.7, 1], [0.3, 1], [0, 0.7], [0, 0.3], [0.3, 0], [0.7, 0], [1, 0.25]]], D: [[[0, 0], [0, 1], [0.6, 1], [1, 0.7], [1, 0.3], [0.6, 0], [0, 0]]], E: [[[1, 1], [0, 1], [0, 0], [1, 0]], [[0, 0.5], [0.8, 0.5]]],
  G: [[[1, 0.75], [0.7, 1], [0.3, 1], [0, 0.7], [0, 0.3], [0.3, 0], [0.7, 0], [1, 0.25], [1, 0.45], [0.6, 0.45]]], H: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 0.5], [1, 0.5]]], I: [[[0.5, 0], [0.5, 1]]], L: [[[0, 1], [0, 0], [0.9, 0]]],
  M: [[[0, 0], [0, 1], [0.5, 0.35], [1, 1], [1, 0]]], N: [[[0, 0], [0, 1], [1, 0], [1, 1]]], O: [o], R: [[[0, 0], [0, 1], [0.7, 1], [1, 0.85], [1, 0.62], [0.7, 0.48], [0, 0.48]], [[0.5, 0.48], [1, 0]]],
  S: [[[1, 0.85], [0.7, 1], [0.3, 1], [0, 0.82], [0.1, 0.6], [0.9, 0.4], [1, 0.18], [0.7, 0], [0.3, 0], [0, 0.15]]], T: [[[0, 1], [1, 1]], [[0.5, 1], [0.5, 0]]], U: [[[0, 1], [0, 0.3], [0.3, 0], [0.7, 0], [1, 0.3], [1, 1]]],
  W: [[[0, 1], [0.25, 0], [0.5, 0.7], [0.75, 0], [1, 1]]], Y: [[[0, 1], [0.5, 0.5], [1, 1]], [[0.5, 0.5], [0.5, 0]]],
};
// a word, its middle's foot at `at`, along u (as it is read), h tall; wide: a letter's width by its height
export function write(P, word, at, u, h, w, color, { wide = 0.7, gap = 0.35 } = {}) {
  const step = h * (wide + gap), x0 = -(step * word.length - h * gap) / 2; [...word].forEach((c, k) => { for (const L of LETTERS[c] || []) P.line(L.map(([x, y]) => at.clone().addScaledVector(u, x0 + k * step + x * h * wide).add(V(0, y * h, 0))), w, color); });
}
// what is solid: a box as above
export const solid = (x, z, ux, uz, hl, hw, y0, y1) => ({ x, z, ux, uz, hl, hw, y0, y1 });
