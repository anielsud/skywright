// The plants (assets/models/plants.bin.gz, src/plantModels.js): trees, bushes, logs and stones of each real place, and the grass round the camera.
// They are made here, not in the game; bake.mjs writes them as the renderer takes them (pack below), so the game does nothing but send them on.
//   Which plants a place has: src/floraBiome.js (its groups: sp a builder in SPECIES, opts what it's asked with, variants). Seeds: the place's own.
//   A plant's forms: plain (Low's, and the far one), lean (a far one with less, LEAN_SP), 1-3 (near the camera at Medium, High, Ultra: the same tree with more on it), mid (between those and the
//   pictures, #878: a third of its cards, made larger: midOf), twigs (WHOLE's, right by the camera: every twig a shape of its own, in the places the near forms' branches have them painted)
//   One made in a 3D tool stands in for its builder's: ./made/README.md "Plants".
import * as THREE from 'three';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mulberry32, smoothstep } from '../../src/noise.js';
import { UV, biome } from '../../src/floraBiome.js';
import { LOCATIONS } from '../../src/world.js';
import { readGlb, writeGlb } from './glb.mjs';

const V3 = THREE.Vector3;
const LEAN_SP = new Set(['pine']), OWN_MID = (g) => g.sp === 'palm' || (g.sp === 'decid' && !!WHOLE[g.opts.form]); // (OWN_MID: whose builder makes its middle form itself: opts.mid; LEAN_SP: species with a lean far-ring form from Medium up: SPECIES[sp](r, { lean }))

// ---------------------------------------------------------------- geometry building
class GB {
  constructor() { this.p = []; this.n = []; this.t = []; this.c = []; this.w = []; this.i = []; this.parts = []; } // (parts: what each piece is, its first corner and index)
  part(t) { this.parts.push([t, this.p.length / 3, this.i.length]); }
  v(p, n, u, v, c, w = 0) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.t.push(u, v); this.c.push(c.r, c.g, c.b); this.w.push(w); return this.p.length / 3 - 1; }
  // a three.js geometry, vertex coloured; uv: a REG name to map its own uvs into (bark), or the solid white texel
  geo(g, colFn, uv = null, vRep = 1, wind = 0) {
    this.part('solid'); const base = this.p.length / 3, P = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv, c = new THREE.Color();
    for (let k = 0; k < P.count; k++) {
      this.p.push(P.getX(k), P.getY(k), P.getZ(k)); this.n.push(N.getX(k), N.getY(k), N.getZ(k));
      if (uv && T) { const R = UV[uv]; this.t.push(R[0] + (R[2] - R[0]) * T.getX(k), R[1] + (R[3] - R[1]) * ((T.getY(k) * vRep) % 1.0001)); } else this.t.push(UV.whiteP[0], UV.whiteP[1]);
      colFn(c, P.getX(k), P.getY(k), P.getZ(k)); this.c.push(c.r, c.g, c.b); this.w.push(wind);
    }
    if (g.index) for (const k of g.index.array) this.i.push(base + k); else for (let k = 0; k < P.count; k++) this.i.push(base + k);
  }
  // a strip card along a spine: u runs along the spine, v across (left -> right)
  card(pts, side, widths, uv, colFn, nrmFn, windFn) {
    this.part('strip'); const c = new THREE.Color(), q = new V3(); let prev = null;
    pts.forEach((p, k) => {
      const t = k / (pts.length - 1), u = uv[0] + (uv[2] - uv[0]) * t, w = widths[k] / 2, wd = windFn ? windFn(t) : t;
      const L = q.copy(p).addScaledVector(side, -w), a = this.v(L, nrmFn(L), u, uv[1], colFn(c, L, t), wd);
      const R = q.copy(p).addScaledVector(side, w), b = this.v(R, nrmFn(R), u, uv[3], colFn(c, R, t), wd);
      if (prev) this.i.push(prev[0], a, prev[1], prev[1], a, b);
      prev = [a, b];
    });
  }
  // a free quad centred at p with axes ax/ay (half extents included)
  quad(p, ax, ay, uv, col, nrmFn, wind = 0.5) { // -ay edge maps to the bottom of the atlas region
    this.part('quad'); const q = new V3();
    const k = [[-1, -1, uv[0], uv[3]], [1, -1, uv[2], uv[3]], [1, 1, uv[2], uv[1]], [-1, 1, uv[0], uv[1]]]
      .map(([sx, sy, u, v]) => { q.copy(p).addScaledVector(ax, sx).addScaledVector(ay, sy); return this.v(q, nrmFn(q), u, v, col, wind * (0.6 + 0.4 * (sy + 1) / 2)); });
    this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('wind', new THREE.Float32BufferAttribute(this.w, 1));
    g.setIndex(this.i); g.computeBoundingBox(); g.computeBoundingSphere(); g.userData.parts = this.parts; return g;
  }
}
function limb(a, b, r0, r1, seg = 5) {
  const len = a.distanceTo(b), g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), new V3().subVectors(b, a).normalize())); g.translate(a.x, a.y, a.z); return g;
}
const randUnit = (r, v = new V3()) => { const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z); return v.set(s * Math.cos(a), z, s * Math.sin(a)); };
const perp = (n) => { const a = Math.abs(n.y) < 0.9 ? new V3(0, 1, 0) : new V3(1, 0, 0); return new V3().crossVectors(n, a).normalize(); };
const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b);
const barkCol = (col) => (c, x, y) => c.copy(col).multiplyScalar(0.55 + 0.45 * Math.min(1, y / 3)); // darker at the root (soil, moss)
// a cluster of leaf cards facing every way (broadleaf crowns, junipers, shrubs). ao(p) -> 0..1 how exposed the spot is
function cluster(b, r, c0, s, n, uv, tint, ao, nrm, wind = 0.7, floor = -Infinity) {
  const col = new THREE.Color(), p = new V3(), nn = new V3();
  for (let q = 0; q < n; q++) {
    p.copy(c0).addScaledVector(randUnit(r), s * 0.45);
    randUnit(r, nn); nn.y = Math.abs(nn.y) * 0.7 + 0.25; nn.normalize();
    const ax = perp(nn), ay = new V3().crossVectors(nn, ax), sz = s * (0.6 + r() * 0.25), rot = r() * Math.PI;
    const ax2 = ax.clone().multiplyScalar(Math.cos(rot)).addScaledVector(ay, Math.sin(rot)).multiplyScalar(sz), ay2 = new V3().crossVectors(nn, ax2);
    p.y = Math.max(p.y, floor + Math.abs(ax2.y) + Math.abs(ay2.y)); // (a card's lowest corner no lower than floor: a street tree's clearance)
    col.copy(tint).multiplyScalar(0.18 + 0.95 * ao(p) * (0.9 + r() * 0.2));
    b.quad(p, ax2, ay2, uv, col, nrm, wind);
  }
}

// Age classes (biome groups' ages): height, crown width, trunk thickness, number of limbs, crown base; s: a sapling
const AGE = { s: { h: 0.32, w: 0.7, k: 0.45, n: 0.45, cb: 0.5 }, y: { h: 0.55, w: 0.78, k: 0.6, n: 0.7, cb: 0.8 }, m: { h: 1, w: 1, k: 1, n: 1, cb: 1 }, o: { h: 1.15, w: 1.1, k: 1.6, n: 1.25, cb: 0.9 } };
// crown outlines: half-width (share of the widest) at crown height t (0 the crown's base, 1 the top)
const ENV = {
  round: (t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * 0.9 + 0.1,
  egg: (t) => Math.sin(Math.PI * Math.min(1, Math.pow(t, 0.75))) * 0.92 + 0.08, // widest low down, a pointed top (pear)
  pyramid: (t) => Math.min(1, 0.65 + 1.4 * t) * Math.min(1, (1.04 - t) / 0.75), // widest a quarter of the way up (pin oak, linden)
  vase: (t) => Math.min(1, Math.sqrt(t) * Math.sqrt(Math.max(0, 1 - t ** 3)) / 0.72) * 0.9 + 0.1, // narrow at the fork, spreading (locust)
  umbrella: (t) => (t < 0.5 ? 0.62 + 0.76 * t : Math.sqrt(Math.max(0, 1 - ((t - 0.5) / 0.5) ** 2))) * 0.95 + 0.05, // flat-topped and wide (rain tree)
  cone: (t) => Math.max(0.04, 1 - t),
  rcone: (t) => Math.min(1, (1.02 - t) * 1.5) * Math.min(1, 0.55 + 2 * t), // a rounded cone (mature pine)
};
const plBark = (c, x, y, z) => { // London plane: flaking bark, cream and olive patches over grey-brown
  const m = Math.sin(x * 9.1 + y * 2.3) * Math.sin(z * 8.3 - y * 3.1) + 0.4 * Math.sin(y * 5.7 + x * 3);
  c.setRGB(0.46, 0.44, 0.36).lerp(lin(0.95, 0.92, 0.74), smoothstep(0.1, 0.5, m)).multiplyScalar(0.6 + 0.4 * Math.min(1, y / 3));
};
// Deciduous crowns per species, from reference photos (habit shots: crown width / height, crown base, branching):
// h + hv: mature height (m, to the crown's top: fitH; NYC street trees mostly 8-20 m, park giants 20-30 m), cb: crown base (share of the height), wr: crown half-width / height, env: outline,
// leader: a trunk through the crown (else a fork low in it), nl: main limbs, up: how far each limb climbs (crown
// share), droop: lower limbs bend down, nc: leaf clusters (Low), cs: cluster size, nq: cards a cluster
const FORMS = {
  beech: { h: 20, hv: 8, cb: 0.2, wr: 0.36, env: 'round', leader: true, nl: 8, up: 0.22, nc: 20, cs: 1.0, nq: 6, tint: [0.4, 0.48, 0.27], barkC: [0.82, 0.82, 0.8] },
  raintree: { h: 12, hv: 5, cb: 0.35, wr: 0.62, env: 'umbrella', nl: 6, endLo: 0.35, endHi: 0.75, bow: 0.06, nc: 22, cs: 0.95, nq: 6, tint: [0.42, 0.55, 0.36], uv: 'tropic' },
  almond: { h: 11, hv: 5, cb: 0.25, wr: 0.45, env: 'pyramid', leader: true, tiers: 4, nl: 16, nc: 20, cs: 0.8, nq: 5, tint: [0.44, 0.56, 0.34], uv: 'tropic' },
};
const seedOf = (r) => (r() * 4294967296) >>> 0;
// A tree's H is its height (m) to the top of its crown. The broadleaf builders hang their leaf clusters on the limbs'
// ends and the crown's shell, so the cards stood out past H by 10-37% (an old plane 28 m for an H of 23, an old beech
// 45 m for 33; NYC parks had 30-40 m trees beside 8-storey buildings, #600): the plain model's top is fitted to H, and
// the detailed and lean forms (the same tree) scaled with it, so every tier's tree is as tall. Conifers and palms were
// within 3% already; shrubs, rocks and logs keep their sizes.
const FIT_SP = new Set(['decid', 'broadleaf', 'pine', 'spruce', 'juniper', 'palm', 'pandanus', 'saguaro', 'dead']);
function fitH(sp, m0, ...ms) {
  if (!FIT_SP.has(sp) || m0.rock || !(m0.H > 0)) return 1;
  m0.geo.computeBoundingBox(); const top = m0.geo.boundingBox.max.y; if (!(top > m0.H * 1.03)) return 1;
  const f = m0.H / top;
  for (const m of new Set([m0, ...ms])) { m.geo.scale(f, f, f); m.R *= f; }
  return f;
}

// ---------------------------------------------------------------- the middle form
// A tree from about 100 m off to where its picture takes over (kern/flora.h TIERS mid, lo): some of its own leaf cards, spread evenly over the crown, each larger by as much as there are fewer, so that
// the crown is as full and as bright; drawn in towards the middle until it is as wide and as tall as it was; the trunk and what else is large, no limbs. null: nothing to gain
const MID = { from: 120, quads: 2, strips: 1.8, fill: 0.95, solid: 0.35, least: 26, tip: 2, core: 0.75 }; // (tip: the last strips, a spruce's leader, kept as they are; core: a spruce's dark inside, narrower: fewer branches hide it; from: triangles worth it; one card kept of so many; fill: the area kept; solid: of the tree's size; least: cards)
export function midOf(g) {
  const parts = g.userData.parts, A = g.attributes, I = g.index.array; if (!parts || I.length / 3 < MID.from) return null;
  const P = A.position.array, all = parts.map(([t, v, i], k) => ({ t, v, i, vn: (parts[k + 1]?.[1] ?? A.position.count) - v, in: (parts[k + 1]?.[2] ?? I.length) - i })), b = new GB(), box = new THREE.Box3(), at = (v) => new V3(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
  g.computeBoundingBox(); const big = g.boundingBox.getSize(new V3()).length() * MID.solid;
  const corner = (v, p) => { b.p.push(p.x, p.y, p.z); for (const [to, a, z] of [[b.n, A.normal, 3], [b.t, A.uv, 2], [b.c, A.color, 3], [b.w, A.wind, 1]]) for (let q = 0; q < z; q++) to.push(a.array[v * z + q]); return b.p.length / 3 - 1; };
  for (const q of all) if (q.t === 'solid') { box.makeEmpty(); for (let k = 0; k < q.vn; k++) box.expandByPoint(at(q.v + k)); if (box.getSize(new V3()).length() < big) continue; const to = b.p.length / 3; const core = q.i > 0 && all.some((e) => e.t === 'strip') ? MID.core : 1; for (let k = 0; k < q.vn; k++) { const p = at(q.v + k); p.x *= core; p.z *= core; corner(q.v + k, p); } for (let k = 0; k < q.in; k++) b.i.push(to + I[q.i + k] - q.v); }
  const pick = mulberry32(parts.length), /* (any one of its share: evenly spaced ones wound up one side of a spruce) */ cards = []; for (const [t, of] of [['quad', MID.quads], ['strip', MID.strips]]) {
    const S = all.filter((q) => q.t === t), L = t === 'strip' ? S.slice(0, -MID.tip) : S, tip = S.slice(L.length), n = Math.min(L.length, Math.max(MID.least, Math.round(L.length / of))), k = L.length ? L.length / n * MID.fill : 1, [long, wide] = t === 'quad' ? [Math.sqrt(k), Math.sqrt(k)] : [Math.min(k, 1.12), Math.max(1, k / 1.12)];
    for (let i = 0; i < n + tip.length; i++) { const kept = i >= n, q = kept ? tip[i - n] : L[Math.floor((i + (t === 'strip' ? pick() : 0.5)) * L.length / n)], v = t === 'quad' ? [0, 1, 2, 3] : [0, 1, q.vn - 1, q.vn - 2], c = v.map((e) => at(q.v + e)), m = c.reduce((a, e) => a.add(e), new V3()).multiplyScalar(0.25); // (a strip: its ends, across then back)
      const along = c[2].clone().add(c[3]).sub(c[0]).sub(c[1]).multiplyScalar(0.25), across = [c[0].clone().sub(c[1]).multiplyScalar(0.5), c[3].clone().sub(c[2]).multiplyScalar(0.5)];
      cards.push({ kept, strip: t === 'strip', v: v.map((e) => q.v + e), m, c: [[-1, 0, 1], [-1, 0, -1], [1, 1, -1], [1, 1, 1]].map(([u, e, w]) => along.clone().multiplyScalar(u * (kept ? 1 : long)).addScaledVector(across[e], w * (kept ? 1 : wide))) }); }
  }
  // as wide and as tall as its leaves were: the middles of the cards drawn in, each way on its own
  const was = new THREE.Box3(), now = new THREE.Box3(); for (const q of all) if (q.t !== 'solid') for (let k = 0; k < q.vn; k++) was.expandByPoint(at(q.v + k)); if (!cards.length) return null;
  for (let turn = 0; turn < 12; turn++) { now.makeEmpty(); for (const q of cards) for (const e of q.c) now.expandByPoint(e.clone().add(q.m)); for (const a of ['x', 'y', 'z']) { const m = (was.min[a] + was.max[a]) / 2, to = was.max[a] - was.min[a], is = now.max[a] - now.min[a], off = m - (now.min[a] + now.max[a]) / 2, k = Math.max(0.5, 1 + (to - is) / to * 0.7); for (const q of cards) if (!q.kept && !(q.strip && a !== 'y')) q.m[a] = m + (q.m[a] + off - m) * k; } }
  for (const q of cards) { const [a, c, d, e] = q.v.map((v, k) => corner(v, q.c[k].clone().add(q.m))); b.i.push(a, c, d, a, d, e); }
  return b.i.length < I.length * 0.6 ? b.build() : null;
}

// ---------------------------------------------------------------- trees of whole branches (#1013)
// A bough is a painted branch (tools/flora/boughs.py) at its true size, bent along its length and no wider than what is painted on it. A crown is limbs that part and part again, with boughs along
// them and sky between them; how much light each gets is worked out from how much leaf stands over and round it (shaded), so every branch has its own lit top and dark underside.
const BOUGH = { // (m, as painted; half: how far out it is painted, a share of its width, at how far along)
  locust: { long: 2.7, wide: 2.36, half: [[0.04, 0.16], [0.36, 0.44], [0.74, 0.5], [1, 0.4]] }, lobed: { long: 2.6, wide: 2.6, half: [[0.04, 0.1], [0.34, 0.48], [0.72, 0.5], [1, 0.42]] },
  oval: { long: 2.2, wide: 2.2, half: [[0.04, 0.12], [0.36, 0.46], [0.74, 0.5], [1, 0.46]] }, oak: { long: 2.4, wide: 2.4, half: [[0.04, 0.12], [0.36, 0.46], [0.74, 0.5], [1, 0.4]] },
};
// The trees made of them, by form: h + hv: height (m); cb: where the crown starts, wr: its half width, shares of the height; nl: limbs; leader: a trunk to the top with limbs all the way up it (else it parts low into limbs), env: their reach by height;
// rise: how much a limb climbs, a share of its reach; sag: how far the lowest ones hang instead; steep: limbs stand up; many: boughs a branch; thick: how much light a layer of leaf stops; tk: a stouter trunk
const WHOLE = {
  locust: { kind: 'locust', h: 13, hv: 5, cb: 0.26, wr: 0.42, nl: 5.5, many: 3, tint: [0.37, 0.48, 0.47], thick: 0.55 },
  plane: { kind: 'lobed', h: 16, hv: 6, cb: 0.3, wr: 0.38, nl: 6, many: 3.4, tint: [0.53, 0.59, 0.55], thick: 0.6, tk: 1.35, bark: plBark },
  maple: { kind: 'lobed', h: 12, hv: 4, cb: 0.25, wr: 0.38, nl: 6.5, many: 3.6, tint: [0.40, 0.48, 0.45], thick: 0.7, round: 1, tk: 1.1 },
  oak: { kind: 'oak', h: 15, hv: 6, cb: 0.2, wr: 0.3, nl: 18, leader: 1, env: 'pyramid', rise: 0.22, sag: 0.35, many: 3.2, tint: [0.45, 0.54, 0.50], thick: 0.6 },
  linden: { kind: 'oval', h: 12, hv: 5, cb: 0.2, wr: 0.3, nl: 19, leader: 1, env: 'egg', rise: 0.5, sag: 0.1, many: 3.6, tint: [0.48, 0.55, 0.53], thick: 0.6 },
  pear: { kind: 'oval', h: 9, hv: 3, cb: 0.22, wr: 0.32, nl: 8, many: 3.2, steep: 1, tint: [0.45, 0.58, 0.50], thick: 0.65 },
};
const quad3 = (a, c, d, t) => a.clone().multiplyScalar((1 - t) * (1 - t)).addScaledVector(c, 2 * t * (1 - t)).addScaledVector(d, t * t);
// fold (the near forms): how far its two halves are folded up or down along its middle, another angle at every step along it, so that a branch seen from close by is not one flat sheet: the same leaf area, more corners
function bough(b, L, kind, at, dir, roll, k, droop, wind, floor, fold = null, few = false) { // from `at` along dir, k of its true size, rolled about its length, its tip hanging by `droop` of its length
  const B = BOUGH[kind], [u0, v0, u1, v1] = UV[kind], len = B.long * k, wid = B.wide * k, side = new V3().crossVectors(dir, new V3(0, 1, 0)).normalize().applyAxisAngle(dir, roll), up = new V3().crossVectors(side, dir).normalize(), p = new V3(); b.part('strip'); let prev = null;
  const half = fold && fold.fine ? B.half.flatMap(([t, h], n) => { const z = B.half[n + 1]; return n && z ? [[t, h], [(t + z[0]) / 2, (h + z[1]) / 2]] : [[t, h]]; }) : few ? [B.half[0], [0.52, 0.5], B.half[3]] : B.half, turn = fold ? [fold() * 0.9 - 0.3, fold() * 0.9 - 0.3] : null;
  for (const [t, h] of half) {
    p.copy(at).addScaledVector(dir, len * t); p.y -= droop * len * t * t; const row = []; if (fold) for (const e of [0, 1]) turn[e] = Math.max(-0.75, Math.min(0.85, turn[e] + (fold() - 0.5) * 0.9));
    for (const e of fold ? [-1, 0, 1] : [-1, 1]) {
      const a = fold && e ? turn[e > 0 ? 1 : 0] : 0, q = p.clone().addScaledVector(side, e * h * wid * Math.cos(a)).addScaledVector(up, h * wid * Math.sin(a)), n = up.clone().multiplyScalar(Math.cos(a)).addScaledVector(side, -e * Math.sin(a)); q.y = Math.max(q.y, floor);
      L.push([b.p.length / 3, t, n]); row.push(b.v(q, n, u0 + (u1 - u0) * t, v0 + (v1 - v0) * (0.5 + e * h), WHITE, Math.min(1, wind + 0.25 * t)));
    }
    if (prev) for (let c = 0; c + 1 < row.length; c++) { b.i.push(prev[c], row[c], prev[c + 1], prev[c + 1], row[c], row[c + 1]); L.quads.push([prev[c], prev[c + 1], row[c], row[c + 1]].map((v) => b.p.slice(v * 3, v * 3 + 3))); } prev = row;
  }
}
const WHITE = new THREE.Color(1, 1, 1);
// the same bough by the camera: no sheet, but the twigs that are painted on it, each a small picture of its own folded along its stem (two triangles), tipped its own way, where it is on the sheet; and the wood they hang on
const TWIGS = JSON.parse(readFileSync(new URL('../flora/twigs.json', import.meta.url), 'utf8')), TWIG_M = 0.68; // (m: a little over the 0.5 they are painted at, as fewer stand for all there are)
// a limb by the camera: bark at its true size (1 m of it a picture: as many of them round it as there is room for), pieces no longer than that
function rindOn(b, p, q, r0, r1, wood, wind) {
  const len = p.distanceTo(q), ax = q.clone().sub(p).normalize(), x = perp(ax), y = new V3().crossVectors(ax, x), n = Math.max(1, Math.round(len)), tiles = Math.max(1, Math.round(Math.PI * (r0 + r1) / 1.1)), seg = Math.max(tiles > 1 ? 4 : 6, Math.ceil(9 / tiles)), [u0, v0, u1, v1] = UV.rind, c = new THREE.Color(), share = Math.min(1, Math.PI * (r0 + r1) / 0.8); b.part('bark');
  for (let k = 0; k < n; k++) for (let t = 0; t < tiles; t++) { const base = b.p.length / 3; for (let e = 0; e < 2; e++) for (let s = 0; s <= seg; s++) { const a = (t + s / seg) / tiles * Math.PI * 2, h = (k + e) / n, r = r0 + (r1 - r0) * h, m = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)), v = p.clone().lerp(q, h).addScaledVector(m, r); wood(c, v.x, v.y, v.z); b.v(v, m, u0 + (u1 - u0) * s / seg * share, v1 + (v0 - v1) * e * Math.min(1, len / n), c, wind); }
    for (let s = 0; s < seg; s++) { const i = base + s, j = i + seg + 1; b.i.push(i, i + 1, j, j, i + 1, j + 1); } }
}
function twigs(b, L, kind, at, dir, roll, k, droop, wind, floor, R, wood) { // wood: its colour at a place (c, x, y, z)
  const brown = new THREE.Color();
  const B = BOUGH[kind], T = TWIGS[kind], [u0, v0, u1, v1] = UV[kind + 'Twig'], len = B.long * k, wid = B.wide * k, side = new V3().crossVectors(dir, new V3(0, 1, 0)).normalize().applyAxisAngle(dir, roll), up = new V3().crossVectors(side, dir).normalize();
  const on = (t, e) => { const p = at.clone().addScaledVector(dir, len * t).addScaledVector(side, e * wid); p.y -= droop * len * t * t; return p; }, arr = (p) => [p.x, p.y, p.z];
  for (let n = 0; n + 1 < B.half.length; n++) { const [s, h] = B.half[n], [t, g] = B.half[n + 1]; L.quads.push([on(s, -h), on(s, h), on(t, -g), on(t, g)].map(arr)); } // (its shade: as the sheet's)
  b.part('bark'); for (const [s, e, t, f, r0, r1] of T.wood) { const p = on(s, e), q = on(t, f); p.y = Math.max(p.y, floor); q.y = Math.max(q.y, floor); if (r0 > 0.0085 && t < 0.9 && r1 > 0.0085 || s < 0.02) b.geo(limb(p, q, r0 * k, r1 * k, 3), wood, 'rind', 1, wind); else { const w = q.clone().sub(p).cross(up).normalize(), i = b.p.length / 3; wood(brown, p.x, p.y, p.z); brown.multiplyScalar(0.45); for (const [v, x] of [[p, r0 * k], [p, -r0 * k], [q, 0]]) b.v(v.clone().addScaledVector(w, x), up, UV.rind[0] + 0.05, UV.rind[1] + 0.05, brown, Math.min(1, wind + 0.25 * t)); b.i.push(i, i + 1, i + 2); } }
  b.part('strip'); for (const [t, e, a, z] of T.twigs) {
    const c = on(t, e), s = TWIG_M * k, n = up.clone().applyAxisAngle(dir, (R() - 0.5) * 1.5), x = dir.clone().addScaledVector(side, Math.tan(Math.max(-1.3, Math.min(1.3, a)))).multiplyScalar(Math.cos(a) < 0 ? -1 : 1); x.addScaledVector(n, -x.dot(n)).normalize(); x.applyAxisAngle(new V3().crossVectors(x, n).normalize(), (R() - 0.35) * 0.9);
    const y = new V3().crossVectors(n, x).normalize(), h = new V3().crossVectors(x, y).normalize(), from = c.addScaledVector(x, -0.3 * s).addScaledVector(h, (R() - 0.5) * 0.12 * k), f = 0.15 + R() * 0.55, j = R() < 0.5 ? 0 : 0.5, va = v0 + (v1 - v0) * j, vb = va + (v1 - v0) * 0.5, lit = 0.62 + 0.72 * z, D = s * Math.SQRT1_2, i = b.p.length / 3;
    const C = [[from.clone(), u0, vb, h], [from.clone().addScaledVector(x, D).addScaledVector(y, D * Math.cos(f)).addScaledVector(h, D * Math.sin(f)), u0, va, h.clone().multiplyScalar(Math.cos(f)).addScaledVector(y, -Math.sin(f))], [from.clone().addScaledVector(x, 2 * D), u1, va, h], [from.clone().addScaledVector(x, D).addScaledVector(y, -D * Math.cos(f)).addScaledVector(h, D * Math.sin(f)), u1, vb, h.clone().multiplyScalar(Math.cos(f)).addScaledVector(y, Math.sin(f))]];
    for (const [p, u, v, m] of C) { p.y = Math.max(p.y, floor); L.push([b.p.length / 3, t, m, lit]); b.v(p, m, u, v, WHITE, Math.min(1, wind + 0.3 * t)); } b.i.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }
}
// the light on every corner of the boughs L: the sky it sees through the leaves of the others (a grid of how much leaf is where, looked through in 14 directions), and which way it faces: out of its own part of the crown, and up
function shaded(b, L, tint, cen, thick) {
  const G = 0.8, M = new Map(), key = (x, y, z) => `${Math.floor(x / G)},${Math.floor(y / G)},${Math.floor(z / G)}`, P = b.p, c = new THREE.Color(), n = new V3(), o = new V3(), dirs = [[0, 1, 0, 3]];
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; dirs.push([Math.cos(a) * 0.62, 0.78, Math.sin(a) * 0.62, 2], [Math.cos(a + 0.5) * 0.95, 0.3, Math.sin(a + 0.5) * 0.95, 1]); } dirs.push([0, -1, 0, 0.6]);
  for (const [p0, p1, q0, q1] of L.quads) { for (let s = 0; s < 4; s++) for (let e = 0; e < 4; e++) { const f = (s + 0.5) / 4, g = (e + 0.5) / 4, at = [0, 1, 2].map((i) => (p0[i] * (1 - g) + p1[i] * g) * (1 - f) + (q0[i] * (1 - g) + q1[i] * g) * f), h = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) * 0.8 / 16; const K = key(...at); M.set(K, (M.get(K) || 0) + h); } }
  const sees = (x, y, z) => { let got = 0, all = 0; for (const [dx, dy, dz, w] of dirs) { let d = 0; for (let s = 1.1; s < 6; s += G) d += M.get(key(x + dx * s, y + dy * s, z + dz * s)) || 0; got += w * Math.exp(-d * thick); all += w; } return got / all; };
  for (const [i, t, up, lit = 1] of L) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], s = sees(x, y, z); o.set(x - cen.x, (y - cen.y) * 0.8, z - cen.z).normalize(); n.copy(up).multiplyScalar(up.y < 0 ? -0.7 : 0.7).addScaledVector(o, 0.75); n.y += 0.15; n.normalize(); b.n.splice(i * 3, 3, n.x, n.y, n.z);
    c.copy(tint).multiplyScalar((0.12 + 1.3 * s ** 1.4) * (0.78 + 0.3 * t) * lit); b.c.splice(i * 3, 3, c.r, c.g, c.b);
  }
}

// One of WHOLE, from photographs: limbs, branches off them, boughs along those: one sees the limbs and the sky through it. q as decid's; o.mid: the middle form, the same tree: trunk and limbs as sticks, two boughs of three, larger
function whole(r, o, q) {
  const F = WHOLE[o.form], A = AGE[o.sapling ? 's' : o.age || 'm'], b = new GB(), H = (F.h + r() * F.hv) * A.h, Rw = H * F.wr * A.w * (0.94 + r() * 0.12), clr = (o.clear || 0) * H, y0 = Math.max(H * F.cb, clr * 0.95), fl = clr || -Infinity, R0 = (H * 0.014 + 0.05) * (A.k > 1 ? 1.3 : 1) * (F.tk || 1), up = new V3(0, 1, 0), L = Object.assign([], { quads: [] }), bend0 = q > 0 ? Object.assign(mulberry32(seedOf(r)), { fine: q > 2 }) : (r(), null), wood0 = F.bark || barkCol(lin(0.46, 0.43, 0.39)), size = Math.min(1, 0.45 + H / 18);
  const pipe = (pts, a, z, seg, wind) => { for (let k = 0; k + 1 < pts.length; k++) { const u = k / (pts.length - 1), v = (k + 1) / (pts.length - 1); if (o.close && a > 0.03) { rindOn(b, pts[k], pts[k + 1], a + (z - a) * u, a + (z - a) * v, wood0, wind * u); continue; } b.geo(limb(pts[k], pts[k + 1], a + (z - a) * u, a + (z - a) * v, seg), wood0, 'rind', 1, wind * u); } };
  const lean = new V3((r() - 0.5) * 0.5, F.leader ? H * 0.9 : y0, (r() - 0.5) * 0.5), foot = new V3(lean.x * 0.1, 0.35, lean.z * 0.1); pipe(o.mid ? [new V3(), lean] : F.leader ? [new V3(), foot, foot.clone().lerp(lean, 0.5), lean] : [new V3(), foot, foot.clone().lerp(lean, 0.35), foot.clone().lerp(lean, 0.7), lean], R0 * 1.25, F.leader ? 0.03 : R0 * 0.78, o.mid ? 4 : q > 1 ? 9 : 7, 0);
  const nl = Math.max(3, Math.round(F.nl * A.n + r() * 0.8)), hang = [], turn = r() * 6.28;
  for (let i = 0; i < nl; i++) {
    let s0, bend, end, rr;
    if (F.leader) {
      const t = (i + r() * 0.6) / nl, a = turn + i * 2.4 + (r() - 0.5) * 0.5, y = y0 + (H * 0.88 - y0) * t, w = Math.max(0.5, ENV[F.env](Math.min(0.96, t * 0.94 + 0.03)) * Rw * (0.7 + r() * 0.22)), low = 1 - smoothstep(0, 0.4, t);
      s0 = lean.clone().multiplyScalar(y / lean.y); end = new V3(s0.x + Math.cos(a) * w, Math.min(H * 0.96, Math.max(fl + 0.5, y + w * (F.rise - (F.sag + F.rise * 0.6) * low))), s0.z + Math.sin(a) * w); bend = s0.clone().lerp(end, 0.5); bend.y += w * 0.12; rr = R0 * 0.42 * (1 - t * 0.55);
    } else {
      const a = turn + (i / nl) * Math.PI * 2 + r() * 0.6, first = i === 0, top = i % 2 === 0, high = first ? 0.97 : top ? 0.84 + r() * 0.12 : (F.round ? 0.36 : F.steep ? 0.42 : 0.5) + r() * 0.25, w = first ? Rw * 0.12 : Rw * (F.steep ? (top ? 0.2 + r() * 0.25 : 0.6 + r() * 0.2) : top ? 0.3 + r() * 0.25 : 0.74 + r() * 0.18);
      end = new V3(Math.cos(a) * w, y0 + (H - y0) * high, Math.sin(a) * w); s0 = lean.clone().multiplyScalar(1 - r() * 0.9 / y0); bend = new V3(end.x * (F.steep ? 0.6 : 0.28), y0 + (end.y - y0) * (F.steep ? 0.5 : 0.72), end.z * (F.steep ? 0.6 : 0.28)); rr = R0 * (first ? 0.8 : 0.62 - 0.05 * (i % 2));
    }
    const pts = [0, 0.25, 0.5, 0.75, 1].map((t) => quad3(s0, bend, end, t)), far = s0.distanceTo(end); pipe(o.mid && F.leader ? [pts[0], pts[4]] : o.mid ? [pts[0], pts[2], pts[4]] : F.leader ? [pts[0], pts[2], pts[4]] : pts, rr, 0.03, o.mid ? 3 : q > 0 ? 6 : F.leader ? 4 : 5, 0.3);
    const ns = F.leader ? Math.max(1, Math.round(far * 0.55)) : Math.max(3, Math.round(6 * A.n));
    for (let j = 0; j < ns; j++) {
      const t = 0.3 + 0.62 * (j + r() * 0.5) / ns, p = quad3(s0, bend, end, t), d = quad3(s0, bend, end, Math.min(1, t + 0.05)).sub(p).setY(0).normalize(), h = ((i + j) % 2 ? 1 : -1) * (0.75 + r() * 0.5), out = d.applyAxisAngle(up, h), room = F.leader ? Math.max(0.9, far * (1 - t) * 0.9 + 0.5) : Math.max(1.4 * size, (Rw - Math.hypot(p.x, p.z)) * (0.75 + r() * 0.25)), e = p.clone().addScaledVector(out, Math.min(room, Rw * 0.55)); e.y = Math.min(H * 0.97, Math.max(fl + 0.6, p.y + room * ((F.steep ? 0.5 : 0.1) + r() * 0.35)));
      const m = p.clone().lerp(e, 0.5); m.y += room * 0.1; if (!o.mid) pipe(q > 0 ? [p, m, e] : [p, e], Math.max(0.016, rr * 0.34), 0.015, 3, 0.5); hang.push([p, m, e, F.many * (room > 2.6 ? 1.25 : F.leader ? 0.8 : 1)]);
    }
    hang.push([pts[3], pts[3].clone().lerp(end, 0.5), end, F.many]); if (F.leader && far > 2.5) hang.push([pts[1], pts[2], pts[3], 1.6]);
  }
  if (F.leader) { const p = lean.clone().multiplyScalar(0.86); hang.push([p, p.clone().lerp(lean, 0.5), lean, F.many + 1]); }
  // (every form has the same boughs in the same places, each branch's drawn from a seed of its own: the near forms fold them and add a few, the middle one leaves some out; so nothing moves where one form takes over from another)
  const own = seedOf(r); let nth = 0;
  hang.forEach(([p, m, e, many], at0) => {
    const R = mulberry32(own + at0 * 7919), z = Math.max(1, Math.round(many)), all = z + (q ? Math.round(z * (q - 0.5) * 0.2) : 0);
    for (let k = 0; k < all; k++) {
      const u = R(), more = k >= z, t = more ? 0.35 + 0.6 * u : 0.25 + 0.75 * (k + 0.5) / z, at = quad3(p, m, e, t), d = e.clone().sub(p).setY(0); if (d.length() < 0.3) d.set(Math.cos(k * 2.4 + turn), 0, Math.sin(k * 2.4 + turn)); d.normalize().applyAxisAngle(up, k === z - 1 ? (R() - 0.5) * 0.5 : (k % 2 ? 1 : -1) * (0.5 + R() * 0.6)); d.y = R() * 0.55 - 0.12 + (F.steep ? 0.35 : 0); d.normalize();
      const roll = (R() - 0.5) * 2, big = (0.75 + R() * 0.4) * size * (more ? 0.85 : 1), droop = 0.08 + R() * 0.34; if (o.close) { if (!more) twigs(b, L, F.kind, at, d, roll, big, droop, 0.55, fl, mulberry32(own + at0 * 7919 + k * 131 + 7), wood0); } else if (!o.mid || nth++ % 3 !== 1) bough(b, L, F.kind, at, d, roll, big * (o.mid ? 1.18 : 1), droop, 0.55, fl, bend0, o.mid);
    }
  });
  shaded(b, L, lin(...(o.tint || F.tint)), new V3(0, y0 + (H - y0) * 0.35, 0), F.thick);
  return { geo: b.build(), H, R: Rw, sway: 0.28, small: !!o.sapling };
}

export const SPECIES = {
  // A deciduous tree of one of FORMS, at one of AGE, with detail q (0 Low .. 3 Ultra). The skeleton and the first leaf
  // clusters come from r and rd at every q, so a detailed model (Flora's near trees) is the same tree as the plain
  // one (farther, and the impostor's source) with more on it: twigs, an outer leaf layer and an inner one (rx)
  decid(r, o = {}, q = 0) {
    if (WHOLE[o.form]) return whole(r, o, q);
    const F = FORMS[o.form], A = AGE[o.sapling ? 's' : o.age || 'm'], rd = mulberry32(seedOf(r)), rx = mulberry32(seedOf(r));
    // o.clear: a street tree's clearance (share of H): crown base and every leaf at least that high, as the city prunes
    // them (NYC: 14 ft over the roadway, 8 over the pavement; the forms' own crown bases, and leaf clusters hanging a few m
    // under them, had foliage on the road and oaks' even under it: cars drove through the crowns)
    const b = new GB(), H = (F.h + r() * F.hv) * A.h, clr = (o.clear || 0) * H, y0 = Math.max(H * F.cb * A.cb, clr), ch = H - y0, fl = clr || -Infinity, Rw = H * F.wr * A.w * (0.9 + r() * 0.2), env = ENV[F.env];
    const bark = F.bark || barkCol(lin(...(F.barkC || [0.55, 0.48, 0.42]))), trunkR = (H * 0.028 + 0.1) * A.k * (F.tk || 1), seg = q >= 2 ? 9 : 7;
    const at = (t, a, f) => { const w = env(Math.min(1, Math.max(0, t))) * Rw * f; return new V3(Math.cos(a) * w, y0 + t * ch, Math.sin(a) * w); };
    const lean = new V3((r() - 0.5) * H * 0.05, 0, (r() - 0.5) * H * 0.05), base = new V3();
    const topY = F.leader ? H * 0.88 : y0 + ch * 0.1, top = lean.clone().setY(topY);
    b.geo(limb(base, top, trunkR, F.leader ? trunkR * 0.2 : trunkR * 0.72, seg), bark, 'bark', F.leader ? 3 : 2);
    const nl = Math.max(2, Math.round(F.nl * A.n)), ends = [], limbs = [];
    for (let i = 0; i < nl; i++) {
      const a = (i / nl) * Math.PI * 2 * (F.tiers ? F.tiers : 1) + r() * 0.9;
      let ts, te;
      if (F.tiers) { const k = Math.floor(i * F.tiers / nl); ts = (k + 0.35) / F.tiers * 0.9; te = ts + 0.03; } // whorls of level limbs (Terminalia)
      else if (F.leader) { ts = 0.02 + (i / nl) * 0.72 + r() * 0.06; te = Math.min(0.97, ts + (F.up ?? 0.18) + (r() - 0.5) * 0.08 - (F.droop || 0) * (1 - smoothstep(0.1, 0.45, ts)) * 1.6); if (clr) te = Math.max(te, 0.04); }
      else { ts = 0.1; te = F.endLo + r() * (F.endHi - F.endLo); }
      const start = F.leader || F.tiers ? base.clone().lerp(top, (y0 + ts * ch) / topY) : top.clone();
      const end = at(te, a, (F.steep ? 0.55 : 0.75) + r() * 0.2), mid = start.clone().lerp(end, 0.5);
      mid.y += start.distanceTo(end) * (F.bow ?? 0.12) * (F.steep ? 0.4 : 1);
      if (F.tiers) mid.y = Math.max(start.y, end.y) + 0.1;
      const r0 = trunkR * (F.leader || F.tiers ? 0.42 : 0.62) * (1 - ts * 0.5);
      b.geo(limb(start, mid, r0, r0 * 0.68, 5), bark, 'bark', 1, 0.15); b.geo(limb(mid, end, r0 * 0.68, r0 * 0.25, 4), bark, 'bark', 1, 0.35);
      ends.push(end); limbs.push([mid, end, a, te, r0]);
    }
    if (F.leader) ends.push(lean.clone().setY(H * 0.93));
    // foliage: an ellipsoid's normals (the crown lit as one mass) and its ambient occlusion (dark inside and under)
    const cen = new V3(lean.x, y0 + ch * 0.5, lean.z), hy = ch * 0.5, tmp = new V3(), tint = lin(...F.tint), uv = UV[F.uv || 'broad'];
    const nrm = (p) => tmp.set((p.x - cen.x) / Rw, (p.y - cen.y) / hy + 0.45, (p.z - cen.z) / Rw).normalize();
    const ao = (p) => { const d = Math.hypot((p.x - cen.x) / Rw, (p.y - cen.y) / hy); return Math.min(1, 0.25 + 0.55 * Math.min(1, d) + 0.45 * Math.max(0, (p.y - cen.y) / hy + 0.3)); };
    const s0 = (Rw * 0.5 + ch * 0.12) * F.cs, nc = Math.max(4, Math.round(F.nc * Math.sqrt(A.n)));
    const shell = (R, f0, f1) => { const t = F.tiers ? (Math.floor(R() * F.tiers) + 0.4) / F.tiers * 0.92 : 0.06 + R() * 0.9; return at(t, R() * Math.PI * 2, f0 + R() * (f1 - f0)); };
    for (let k = 0; k < nc; k++) cluster(b, rd, k % 2 === 0 ? ends[(k >> 1) % ends.length] : shell(rd, 0.5, 0.92), s0 * (0.9 + rd() * 0.3), F.nq, uv, tint, ao, nrm, 0.7, fl);
    if (q > 0) {
      for (const [mid, end, a, te, r0] of limbs) for (let k = 0; k < (F.twig || 1) + (q >= 2 ? 1 : 0); k++) { // twigs off each limb, out to the crown's edge
        const p = mid.clone().lerp(end, 0.3 + rx() * 0.6), e = at(te + (rx() - 0.5) * 0.35, a + (rx() - 0.5) * 1.3, 0.85 + rx() * 0.15);
        b.geo(limb(p, p.clone().lerp(e, 0.6), r0 * 0.2, 0.015, 3), bark, 'bark', 1, 0.6);
      }
      for (let k = 0, n = Math.round(nc * 0.45 * q); k < n; k++) cluster(b, rx, shell(rx, 0.84, 1.02), s0 * 0.7, Math.max(3, F.nq - 2), uv, tint, ao, nrm, 0.7, fl); // the outer leaf layer
      for (let k = 0, n = Math.round(nc * 0.22 * q); k < n; k++) cluster(b, rx, shell(rx, 0.25, 0.6), s0 * 0.8, 3, uv, tint, ao, nrm, 0.7, fl); // and the inner one
    }
    return { geo: b.build(), H, R: Rw, sway: F.tiers ? 0.2 : 0.28, small: !!o.sapling };
  },
  // Ponderosa (Grand Canyon rims): a straight orange-plated bole, clear of branches for half its height when grown,
  // an open crown of level branches ending in clumps of long needles, a rounded top (flat when old). o.pinyon: the
  // small round pinyon pine, crowned to the ground, often on two or three stems. o.lean (the far ring from Medium up,
  // 190-380 m, where the near model is the detailed one): no branch limbs and two needle clumps a branch, not three
  pine(r, o = {}, q = 0) {
    const A = AGE[o.age || 'm'], pin = !!o.pinyon, rd = mulberry32(seedOf(r)), rx = mulberry32(seedOf(r)), b = new GB(), lb = o.lean ? new GB() : null;
    const H = (pin ? 4.5 + r() * 3 : 21 + r() * 12) * A.h, cb = pin ? 0.08 : ({ y: 0.18, m: 0.42, o: 0.55 }[o.age || 'm']) + r() * 0.08;
    const Rw = H * (pin ? 0.46 : o.age === 'y' ? 0.25 : 0.23) * A.w, y0 = H * cb, ch = H * 0.98 - y0;
    const env = pin ? ENV.round : o.age === 'y' ? ENV.cone : o.age === 'o' ? ENV.umbrella : ENV.rcone;
    const bark = barkCol(pin ? lin(0.52, 0.45, 0.4) : lin(0.82, 0.52, 0.36)), tint = lin(...(pin ? [0.4, 0.48, 0.34] : [0.5, 0.58, 0.36]));
    const stems = pin ? 1 + Math.floor(r() * 3) : 1, tops = [];
    for (let k = 0; k < stems; k++) {
      const a = r() * 6.28, top = new V3(stems > 1 ? Math.cos(a) * Rw * 0.3 : (r() - 0.5) * 0.6, pin ? H * 0.7 : H * 0.97, stems > 1 ? Math.sin(a) * Rw * 0.3 : (r() - 0.5) * 0.6);
      b.geo(limb(new V3(), top, (H * (pin ? 0.035 : 0.021) + 0.1) * A.k / Math.sqrt(stems), 0.05, q >= 2 ? 8 : 6), bark, 'bark', 3); tops.push(top);
    }
    const cen = new V3(0, y0 + ch * 0.5, 0), hy = ch * 0.5, tmp = new V3();
    const nrm = (p) => tmp.set(p.x / Rw, (p.y - cen.y) / hy + 0.5, p.z / Rw).normalize();
    const ao = (p) => Math.min(1, 0.3 + 0.5 * Math.min(1, Math.hypot(p.x / Rw, (p.y - cen.y) / hy)) + 0.35 * Math.max(0, (p.y - cen.y) / hy + 0.3));
    const nW = Math.max(3, Math.round((pin ? 6 : 8) * Math.sqrt(A.n))), ts = [];
    for (let w = 0; w < nW; w++) {
      const t = (w + 0.5) / nW, y = y0 + t * ch, nb = pin ? 5 : 3 + (r() < 0.5 ? 1 : 0);
      for (let k = 0; k < nb; k++) {
        const a = (k / nb) * 6.283 + w * 2.4 + r() * 0.7, L = Math.max(0.6, env(t) * Rw * (0.85 + r() * 0.3)), dir = new V3(Math.cos(a), 0, Math.sin(a));
        const st = tops[k % stems].clone().multiplyScalar(Math.min(1, y / tops[0].y)), end = st.clone().addScaledVector(dir, L); end.y = y + L * ((t - 0.45) * 0.45 + (r() - 0.5) * 0.15);
        if (!o.lean) b.geo(limb(st, end, 0.04 + 0.06 * (1 - t) * H / 25, 0.02, 3), bark, 'bark', 1, 0.3);
        const s = (pin ? 0.9 : 1.1) * A.w * (0.85 + rd() * 0.3);
        cluster(b, rd, end, s, pin ? 4 : 4, UV.pine, tint, ao, nrm, 0.5); // the needle clumps: at the tip, and along the branch
        cluster(b, rd, st.clone().lerp(end, 0.7).add(new V3(0, s * 0.3, 0)), s * 0.8, 3, UV.pine, tint, ao, nrm, 0.4);
        cluster(o.lean ? lb : b, rd, st.clone().lerp(end, 0.42), s * 0.7, 2, UV.pine, tint, ao, nrm, 0.4); // (o.lean: drawn into nothing, the same random draws)
        ts.push([st, end, s]);
      }
    }
    cluster(b, rd, tops[0].clone().setY(H * 0.97), (pin ? 1.0 : 1.4) * A.w, 4, UV.pine, tint, ao, nrm, 0.5); // the top
    if (q > 0) for (const [st, end, s] of ts) for (let k = 0; k < Math.min(q, 2); k++) cluster(b, rx, st.clone().lerp(end, 0.35 + rx() * 0.65).add(new V3((rx() - 0.5) * s, (rx() - 0.3) * s * 0.6, (rx() - 0.5) * s)), s * 0.6, 3, UV.pine, tint, ao, nrm, 0.5);
    return { geo: b.build(), H, R: Rw, sway: pin ? 0.12 : 0.18 };
  },
  // Pandanus (screw pine, Polynesian shores): a leaning trunk on stilt roots, forking into a few branches, each ending
  // in a spiral rosette of long strap leaves hanging at their tips
  pandanus(r, o = {}, q = 0) {
    const b = new GB(), H = 4.5 + r() * 3, rx = mulberry32(seedOf(r)), bark = barkCol(lin(0.62, 0.56, 0.46)), lean = new V3((r() - 0.5) * 1.6, 0, (r() - 0.5) * 1.6);
    const top = lean.clone().setY(H * 0.55);
    b.geo(limb(new V3(0, 0.8, 0), top, 0.17, 0.12, 7), bark, 'bark', 2);
    for (let k = 0; k < 5; k++) { const a = k * 1.26 + r() * 0.5; b.geo(limb(new V3(0, 0.9 + r() * 0.6, 0).addScaledVector(lean, 0.12), new V3(Math.cos(a) * (0.7 + r() * 0.5), -0.1, Math.sin(a) * (0.7 + r() * 0.5)), 0.05, 0.035, 4), bark, 'bark', 1); } // stilt roots
    const nB = 3 + Math.floor(r() * 3), tint = lin(0.5, 0.6, 0.36), col = new THREE.Color(), up = new V3(0, 1, 0);
    for (let i = 0; i < nB; i++) {
      const a = (i / nB) * 6.283 + r(), e = top.clone().add(new V3(Math.cos(a) * (0.6 + r() * 0.8), H * (0.14 + r() * 0.12), Math.sin(a) * (0.6 + r() * 0.8)));
      b.geo(limb(top, e, 0.1, 0.07, 5), bark, 'bark', 1, 0.3);
      const nL = 12 + (q >= 2 ? 6 : q ? 3 : 0);
      for (let k = 0; k < nL; k++) { // the rosette
        const R = k < 12 ? r : rx, az = k * 2.4 + R(), el = -0.2 + R() * 1.1, len = 1.9 + R() * 0.9, dir = new V3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
        const pts = [0, 0.5, 1].map((t) => e.clone().addScaledVector(dir, len * t).addScaledVector(up, -len * 0.55 * t * t));
        const side = new V3(-dir.z, 0, dir.x).normalize();
        b.card(pts, side, [0.2, 0.3, 0.08], UV.frond, (c, p, t) => c.copy(tint).multiplyScalar(0.55 + 0.45 * t), () => up, (t) => t * 0.8);
      }
    }
    return { geo: b.build(), H: H * 0.95, R: 3, sway: 0.3 };
  },
  // Norway spruce / fir: whorls of drooping branch sprays around a dark inner cone. o.young: dense small cone,
  // o.krumm: wind-stunted treeline shrub, o.larch: open crown of light-green pine sprays
  spruce(r, o = {}, q = 0) {
    const A = AGE[o.age || 'm'], rx = mulberry32(seedOf(r));
    const b = new GB(), H = ((o.h || 19) + r() * (o.hv ?? 11)) * A.h, Rm = H * (o.w || 0.2) * (0.85 + r() * 0.3) * A.w, base = H * (o.base ?? (0.04 + r() * 0.12)) * A.cb;
    const tint = lin(...(o.tint || [0.4, 0.46, 0.42])), cy = H * 0.4, tmp = new V3(), uvS = o.larch ? UV.pine : UV.spray;
    const nrm = (p) => tmp.set(p.x, (p.y - cy) * 0.3 + Rm * 0.5, p.z).normalize();
    b.geo(limb(new V3(), new V3(0, H * 0.97, 0), H * 0.017 + 0.12, 0.05, 7), barkCol(lin(0.62, 0.52, 0.46)), 'bark', 3);
    if (!o.larch) b.geo(new THREE.ConeGeometry(Rm * 0.55, H * 0.86 - base, 8, 1, true).translate(0, base + (H * 0.86 - base) / 2 + 0.5, 0), (c) => c.setRGB(0.05, 0.075, 0.045));
    const nW = (o.larch ? 10 : 13) + Math.floor(r() * 4);
    for (let w = 0; w < nW; w++) {
      const t = w / (nW - 1), y = base + 0.8 + (H * 0.95 - base - 0.8) * Math.pow(t, 0.95);
      // (a silver fir: level branches, its top flattened when old, the 'stork's nest')
      const L = Rm * Math.pow(1 - t, o.krumm ? 0.5 : 0.95) * (0.8 + r() * 0.4) * (o.fir && o.age === 'o' ? 1 - 0.55 * smoothstep(0.8, 1, t) : 1) + 0.7 * (o.fir && o.age === 'o' ? 1 + 1.5 * smoothstep(0.8, 1, t) : 1), nb = t > 0.85 ? 3 : (o.larch ? 5 : 7) + (r() < 0.5 ? 1 : 0);
      const droop = o.fir ? 0.03 + 0.12 * (1 - t) : (o.larch ? 0.05 : 0.12) + 0.35 * (1 - t);
      for (let k = 0; k < nb; k++) {
        const a = (k / nb) * Math.PI * 2 + w * 2.4 + r() * 0.6, dir = new V3(Math.cos(a), 0, Math.sin(a)), Lk = L * (0.8 + r() * 0.35);
        const p0 = dir.clone().multiplyScalar(0.15).setY(y), p1 = dir.clone().multiplyScalar(Lk * 0.5).setY(y + Lk * (0.05 - droop * 0.25)), p2 = dir.clone().multiplyScalar(Lk).setY(y - Lk * droop + Lk * 0.04);
        // alternate flat and steeply rolled (hanging) sprays, so the crown reads as solid from the side as well as from above
        const roll = (k % 2 ? (r() < 0.5 ? -1 : 1) * (0.9 + r() * 0.4) : (r() - 0.5) * 0.8), side = new V3(-dir.z, 0, dir.x).multiplyScalar(Math.cos(roll)).add(new V3(0, Math.sin(roll), 0));
        const wd = Lk * (o.larch ? 0.75 : 0.95);
        // crown AO: lower whorls and the inner part of each spray are shaded by the rest of the tree
        const ao = 0.4 + 0.6 * Math.pow(t, 0.7), tf = 0.85 + r() * 0.3;
        b.card([p0, p1, p2], side, [wd * 0.7, wd, wd * 0.8], uvS, (c, p, s) => c.copy(tint).multiplyScalar(tf * (0.32 + 0.68 * ao * (0.45 + 0.55 * s))), nrm, (s) => s * (0.4 + 0.6 * (1 - t)));
        // (detail: side sprays off each branch, the crown filled in between the whorls)
        for (let j = 0; j < (q >= 2 ? 2 : q); j++) {
          const u = 0.45 + rx() * 0.4, pa = p0.clone().lerp(p2, u), ang = a + (j ? 0.9 : -0.9), d2 = new V3(Math.cos(ang), 0, Math.sin(ang)), l2 = Lk * 0.38;
          const pb = pa.clone().addScaledVector(d2, l2).setY(pa.y - l2 * droop * 0.8), s2 = new V3(-d2.z, 0, d2.x);
          b.card([pa, pb], s2, [wd * 0.45, wd * 0.35], uvS, (c, p, s) => c.copy(tint).multiplyScalar(tf * (0.3 + 0.6 * ao * (0.5 + 0.5 * s))), nrm, (s) => (0.5 + 0.5 * s) * (0.4 + 0.6 * (1 - t)));
        }
      }
    }
    for (let k = 0; k < 2; k++) { // leader
      const a = k * Math.PI / 2, side = new V3(Math.cos(a), 0, Math.sin(a));
      b.card([new V3(0, H * 0.84, 0), new V3(0, H * 1.03, 0)], side, [H * 0.07, H * 0.05], uvS, (c) => c.copy(tint).multiplyScalar(1.05), nrm, () => 0.5);
    }
    return { geo: b.build(), H, R: Rm, sway: o.krumm ? 0.1 : 0.22, small: !!o.krumm };
  },
  // deciduous tree: trunk + limbs carrying leaf clusters; o.birch: slender white trunk, small light leaves
  broadleaf(r, o = {}) {
    const b = new GB(), H = (o.h || 12) + r() * (o.hv ?? 6), top = new V3((r() - 0.5), H * (o.birch ? 0.45 : 0.42), (r() - 0.5));
    const birch = !!o.birch, bark = birch ? barkCol(lin(1, 1, 1)) : barkCol(lin(0.55, 0.48, 0.42)), bUV = birch ? 'birchbark' : 'bark';
    b.geo(limb(new V3(), top, H * 0.035 + 0.15, H * 0.02, 7), bark, bUV, 2);
    const nb = 5 + Math.floor(r() * 3), ends = [];
    for (let i = 0; i < nb; i++) {
      const a = (i / nb) * Math.PI * 2 + r(), el = 0.45 + r() * 0.65, L = H * (0.27 + r() * 0.17) * (o.spread || 1);
      const start = top.clone().setY(top.y * (0.8 + r() * 0.2)), end = top.clone().add(new V3(Math.cos(a) * Math.cos(el) * L, Math.sin(el) * L, Math.sin(a) * Math.cos(el) * L));
      b.geo(limb(start, end, H * 0.02, H * 0.008, 5), bark, bUV, 1, 0.2); ends.push(end);
      // secondary branches spread the foliage through the whole crown volume
      const mid = start.clone().lerp(end, 0.55 + r() * 0.2), a2 = a + (r() - 0.5) * 1.6, L2 = L * 0.5;
      const e2 = mid.clone().add(new V3(Math.cos(a2) * L2, (0.1 + r() * 0.4) * L2, Math.sin(a2) * L2));
      b.geo(limb(mid, e2, H * 0.009, H * 0.004, 4), bark, bUV, 1, 0.4); ends.push(e2);
    }
    ends.push(top.clone().setY(H * 0.86), top.clone().add(new V3((r() - 0.5) * H * 0.3, H * 0.2, (r() - 0.5) * H * 0.3)));
    const cen = new V3(0, H * 0.66, 0), Rc = H * 0.36 * (o.spread || 1), tint = lin(...(o.tint || [0.48, 0.52, 0.36])), tmp = new V3();
    const nrm = (p) => tmp.subVectors(p, cen).setY((p.y - cen.y) + Rc * 0.45).normalize();
    const ao = (p) => Math.min(1, 0.25 + 0.55 * Math.min(1, tmp.subVectors(p, cen).length() / Rc) + 0.45 * Math.max(0, (p.y - cen.y) / Rc + 0.3));
    const uv = o.uv || (birch ? UV.birch : UV.broad);
    for (const c0 of ends) { const s = H * (0.22 + r() * 0.08) * (birch ? 0.8 : 1); cluster(b, r, c0, s * 1.5, birch ? 5 : 6, uv, tint, ao, nrm); }
    return { geo: b.build(), H, R: Rc, sway: birch ? 0.35 : 0.28 };
  },
  juniper(r, o = {}, q = 0) { // small gnarled desert conifer: short twisted stems, blue-green spray clumps
    const rx = mulberry32(seedOf(r)), b = new GB(), H = (o.h || 3) + r() * 4, tint = lin(...(o.tint || [0.62, 0.66, 0.6])), cen = new V3(0, H * 0.55, 0), Rc = H * 0.45, tmp = new V3();
    const nrm = (p) => tmp.subVectors(p, cen).setY(p.y - cen.y + Rc * 0.5).normalize();
    const ao = (p) => Math.min(1, 0.3 + 0.6 * Math.min(1, tmp.subVectors(p, cen).length() / Rc) + 0.3 * Math.max(0, (p.y - cen.y) / Rc));
    for (let k = 0; k < 2; k++) b.geo(limb(new V3(), new V3((r() - 0.5) * H * 0.4, H * 0.5, (r() - 0.5) * H * 0.4), 0.18, 0.08, 5), barkCol(lin(0.6, 0.5, 0.42)), 'bark', 1);
    const n = 6 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) { const c0 = randUnit(r).multiply(new V3(Rc * 0.7, Rc * 0.55, Rc * 0.7)).add(cen); cluster(b, r, c0, H * 0.38, 4, UV.juniper, tint, ao, nrm, 0.4); }
    for (let k = 0; k < q * 3; k++) { const c0 = randUnit(rx).multiply(new V3(Rc * 0.85, Rc * 0.65, Rc * 0.85)).add(cen); cluster(b, rx, c0, H * 0.26, 3, UV.juniper, tint, ao, nrm, 0.4); }
    return { geo: b.build(), H, R: Rc, sway: 0.12 };
  },
  palm(r, o = {}, q = 0) {
    // ringed trunk (leaf scars every ~35 cm, a flared base, slightly curved), 18 drooping fronds with a darker rachis,
    // frond boots and a coconut cluster where they meet
    const b = new GB(), H = 8 + r() * 9, bend = (r() - 0.5) * 4, segs = o.mid ? 5 : Math.round(H / 0.36); // (o.mid: the middle form: a plain trunk, fronds of three pieces, no coconuts)
    let prev = new V3();
    const trunkCol = (c, x, y) => c.setRGB(0.92, 0.85, 0.74).multiplyScalar(0.72 + 0.22 * Math.sin(y * 5.3) ** 2 + 0.12 * Math.min(1, y / 2));
    for (let k = 1; k <= segs; k++) {
      const t = k / segs, p = new V3(bend * t * t, H * t, bend * 0.3 * t * t), rad = 0.3 - 0.09 * t + 0.18 * Math.max(0, 1 - t * 9) ** 2;
      b.geo(limb(prev, p, rad + 0.025, rad - 0.01, o.mid ? 5 : 10), trunkCol, 'bark', 1, t * 0.3); prev = p; // each segment wider at its foot: a ring
    }
    const crown = prev, tint = lin(0.66, 0.74, 0.46), col = new THREE.Color(), up = new V3(0, 1, 0);
    if (!o.mid) for (let k = 0; k < 6; k++) { const a = k * 1.05; b.geo(new THREE.SphereGeometry(0.17, 7, 5).scale(0.8, 1.7, 0.8).translate(crown.x + Math.cos(a) * 0.2, crown.y - 0.35 - k * 0.05, crown.z + Math.sin(a) * 0.2), (c) => c.setRGB(0.24, 0.2, 0.12)); } // frond boots (dark, tucked under the crown)
    const nF = 18 + (q >= 2 ? 6 : 0), r0 = r, rx = mulberry32(seedOf(r));
    for (let f = 0; f < nF; f++) {
      r = f < 18 ? r0 : rx; // (detail: more fronds, the first 18 as at Low)
      const old = f >= 15, a = (f / nF) * Math.PI * 2 * 1.618 + r() * 0.3, len = (old ? 3.8 : 4.8) + r() * 2.2, dk = old ? 1.3 + r() * 0.5 : 0.4 + r() * 0.5, rise = old ? 0 : 0.35 + r() * 0.35;
      const dir = new V3(Math.cos(a), 0, Math.sin(a)), side = new V3(-dir.z, 0, dir.x), uv = UV.frond, n = o.mid ? 3 : 10, twist = (r() - 0.5) * 0.5;
      let row = null;
      for (let k = 0; k <= n; k++) {
        const t = k / n, c = crown.clone().addScaledVector(dir, len * t).addScaledVector(up, len * (rise * t - dk * t * t)), w = 1.45 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)) + 0.1;
        const sd = side.clone().applyAxisAngle(dir, twist * t), nr = dir.clone().multiplyScalar(0.4).add(up).normalize(), u = uv[0] + (uv[2] - uv[0]) * t;
        col.copy(tint).multiplyScalar((old ? 0.45 : 0.6) + 0.42 * t); if (old) col.lerp(lin(0.52, 0.42, 0.24), 0.55); // the lowest fronds are dying back
        const fold = 0.22 * w; // the leaflets hang down a little either side of the rachis (a shallow V)
        const L = c.clone().addScaledVector(sd, -w).addScaledVector(up, -fold), M = c.clone().addScaledVector(up, 0.05), R = c.clone().addScaledVector(sd, w).addScaledVector(up, -fold);
        const ids = [b.v(L, nr, u, uv[1], col, t), b.v(M, nr, u, (uv[1] + uv[3]) / 2, col.clone().multiplyScalar(0.8), t * 0.8), b.v(R, nr, u, uv[3], col, t)];
        if (row) b.i.push(row[0], ids[0], row[1], row[1], ids[0], ids[1], row[1], ids[1], row[2], row[2], ids[1], ids[2]);
        row = ids;
      }
    }
    r = r0;
    if (!o.mid) for (let k = 0; k < 6; k++) b.geo(new THREE.SphereGeometry(0.17, 8, 6).translate(crown.x + (r() - 0.5) * 0.55, crown.y - 0.42 - r() * 0.2, crown.z + (r() - 0.5) * 0.55), (c) => c.setRGB(0.3 + r() * 0.15, 0.24, 0.08)); // coconuts
    return { geo: b.build(), H: H + 1.5, R: 4.8, sway: 0.5 };
  },
  saguaro(r) {
    const b = new GB(), H = 6 + r() * 6, col = (c, x, y, z) => c.setRGB(0.085, 0.11, 0.07).multiplyScalar(0.85 + 0.3 * Math.cos(Math.atan2(z, x) * 12));
    b.geo(new THREE.CapsuleGeometry(0.42, H - 0.8, 2, 10).translate(0, H / 2, 0), col);
    const arms = 1 + Math.floor(r() * 3);
    for (let k = 0; k < arms; k++) {
      const a = r() * Math.PI * 2, y0 = H * (0.35 + r() * 0.3), out = 1.1 + r() * 0.5, up = 1.5 + r() * 2;
      b.geo(new THREE.CapsuleGeometry(0.3, out, 2, 6).rotateZ(Math.PI / 2).translate(out / 2, 0, 0).rotateY(a).translate(0, y0, 0), col);
      b.geo(new THREE.CapsuleGeometry(0.3, up, 2, 6).translate(Math.cos(a) * out, y0 + up / 2, -Math.sin(a) * out), col);
    }
    return { geo: b.build(), H, R: 1.2, sway: 0 };
  },
  // a bush. o.scrub: crossed twiggy cards (desert); o.sage: sagebrush, grey-silver on many thin stems; o.hedge: a
  // clipped hedge 2.5-5 m long along x (kern/woods.h turns it along the forest's edge); o.bloom: some clusters in flower
  shrub(r, o = {}, q = 0) {
    const rx = mulberry32(seedOf(r)), b = new GB(), s = (o.s || 1.2) + r() * (o.s || 1.2) * 0.8, tint = lin(...(o.tint || [0.7, 0.72, 0.5])), cen = new V3(0, s * 0.4, 0), tmp = new V3();
    const nrm = (p) => tmp.subVectors(p, cen).setY(p.y - cen.y + s * 0.6).normalize(), col = new THREE.Color(), uv = o.uv || UV.broad;
    const ao = (p) => Math.min(1, 0.3 + 0.5 * Math.min(1, tmp.subVectors(p, cen).length() / s) + 0.4 * Math.max(0, (p.y - cen.y) / s));
    if (o.scrub) { // crossed vertical cards with the twiggy scrub texture
      for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI + r() * 0.3, ax = new V3(Math.cos(a) * s, 0, Math.sin(a) * s); b.quad(new V3(0, s * 0.6, 0), ax, new V3(0, s * 0.6, 0), UV.scrub, col.copy(tint), nrm, 0.4); }
      return { geo: b.build(), H: s * 1.2, R: s, sway: 0.15, small: true };
    }
    if (o.hedge) {
      const L = 2.5 + r() * 2.5, h = s * (1.2 + r() * 0.5), w = s * 0.55, hn = (p) => tmp.set(0, 0.6, Math.sign(p.z) || 1).normalize();
      const hao = (p) => Math.min(1, 0.35 + 0.65 * Math.min(1, p.y / h) * (0.6 + 0.4 * Math.min(1, Math.abs(p.z) / w)));
      for (let x = -L / 2 + 0.45; x < L / 2; x += 0.9) for (const z of [-w * 0.45, w * 0.45]) cluster(b, r, new V3(x, h * 0.55, z), h * 0.75, 3 + q, uv, tint, hao, hn, 0.3);
      return { geo: b.build(), H: h, R: L / 2, sway: 0.08, small: true };
    }
    if (o.sage) for (let k = 0; k < 4; k++) { const a = k * 1.57 + r(), e = new V3(Math.cos(a) * s * 0.45, s * (0.55 + r() * 0.2), Math.sin(a) * s * 0.45); b.geo(limb(new V3(), e, 0.035, 0.015, 3), barkCol(lin(0.6, 0.55, 0.48)), 'bark', 1, 0.3); }
    const n = o.sage ? 6 : 4;
    for (let k = 0; k < n; k++) cluster(b, r, new V3((r() - 0.5) * s, s * (0.35 + r() * 0.2), (r() - 0.5) * s), s * (o.sage ? 0.8 : 1.1), 4, uv, tint, ao, nrm);
    for (let k = 0; k < q * 2; k++) cluster(b, rx, new V3((rx() - 0.5) * s * 1.2, s * (0.3 + rx() * 0.35), (rx() - 0.5) * s * 1.2), s * 0.7, 3, uv, tint, ao, nrm); // (detail: a fuller outline)
    if (o.bloom) { const bt = tint.clone().multiply(lin(...o.bloom)); for (let k = 0; k < 3 + q; k++) cluster(b, rx, randUnit(rx).multiplyScalar(s * 0.5).add(cen).setY(s * (0.55 + rx() * 0.3)), s * 0.55, 2, uv, bt.clone().multiplyScalar(1.6), () => 1, nrm); } // flowers on the outside
    return { geo: b.build(), H: s * 1.2, R: s * (o.sage ? 0.8 : 1), sway: 0.15, small: true };
  },
  dead(r) {
    const b = new GB(), H = 6 + r() * 7, top = new V3(0, H * 0.6, 0), bark = barkCol(lin(0.75, 0.7, 0.66));
    b.geo(limb(new V3(), top, 0.25, 0.12, 6), bark, 'bark', 1);
    for (let k = 0; k < 6; k++) { const a = r() * 6.28, e = top.clone().add(new V3(Math.cos(a) * 2.5, 1 + r() * 3, Math.sin(a) * 2.5)); b.geo(limb(top.clone().setY(top.y * (0.5 + r() * 0.5)), e, 0.1, 0.03, 4), bark, 'bark', 1); }
    return { geo: b.build(), H, R: 2.5, sway: 0 };
  },
  log(r) { // fallen trunk with a few snapped branch stubs, half sunk into the forest floor
    const b = new GB(), L = 6 + r() * 8, R0 = 0.22 + r() * 0.2, bark = (c, x) => c.setRGB(0.55, 0.5, 0.42).multiplyScalar(0.7 + 0.3 * Math.sin(x * 1.3));
    b.geo(limb(new V3(-L / 2, R0 * 0.6, 0), new V3(L / 2, R0 * 0.5, 0), R0, R0 * 0.6, 7), bark, 'bark', 2);
    for (let k = 0; k < 4; k++) { const x = (r() - 0.5) * L * 0.8, a = r() * 6.28; b.geo(limb(new V3(x, R0, 0), new V3(x + 0.3, R0 + Math.cos(a) * 1.2, Math.sin(a) * 1.2), 0.06, 0.03, 4), bark, 'bark', 1); }
    return { geo: b.build(), H: R0 * 2, R: L / 2, sway: 0, small: true, noHit: true };
  },
  rock(r, o = {}) {
    const g = new THREE.IcosahedronGeometry(1, 2), P = g.attributes.position, d = new V3();
    const ph = [r() * 6, r() * 6, r() * 6, r() * 6], sx = 1.1 + r() * 0.5, sy = 0.55 + r() * 0.35;
    for (let i = 0; i < P.count; i++) { // smooth function of direction so shared corners stay welded
      d.set(P.getX(i), P.getY(i), P.getZ(i)).normalize();
      const k = 1 + 0.22 * Math.sin(d.x * 3.1 + ph[0]) * Math.cos(d.z * 2.7 + ph[1]) + 0.14 * Math.sin(d.y * 5.3 + d.x * 4 + ph[2]) + 0.08 * Math.sin(d.z * 9 + ph[3]);
      P.setXYZ(i, d.x * k * sx, Math.max(-0.3, d.y * k * sy), d.z * k);
    }
    g.translate(0, 0.15, 0); g.computeVertexNormals(); // non-indexed: faceted
    const uv = new Float32Array(P.count * 2), col = new Float32Array(P.count * 3), N = g.attributes.normal, tint = lin(...(o.tint || [1, 1, 1])), c = new THREE.Color();
    const moss = o.moss ? lin(...o.moss) : null;
    for (let i = 0; i < P.count; i += 3) { // box mapping per face
      const nx = Math.abs(N.getX(i)), ny = Math.abs(N.getY(i)), nz = Math.abs(N.getZ(i));
      for (let j = i; j < i + 3; j++) {
        const x = P.getX(j), y = P.getY(j), z = P.getZ(j);
        const [u, v] = ny > nx && ny > nz ? [x, z] : nx > nz ? [z, y] : [x, y];
        uv[j * 2] = u * 0.18 + ph[0]; uv[j * 2 + 1] = v * 0.18 + ph[1];
        c.copy(tint).multiplyScalar(0.75 + 0.3 * N.getY(i)); // dark crevices underneath
        if (moss) c.lerp(moss, smoothstep(0.35, 0.8, N.getY(i)) * (0.55 + 0.4 * Math.sin(x * 3 + ph[2]) * Math.sin(z * 2.6 + ph[3])));
        col[j * 3] = c.r; col[j * 3 + 1] = c.g; col[j * 3 + 2] = c.b;
      }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('wind', new THREE.BufferAttribute(new Float32Array(P.count), 1)); g.computeBoundingBox(); g.computeBoundingSphere();
    return { geo: g, H: 0.9 * sy + 0.15, R: sx, rock: true, sway: 0 };
  },
};

// ---------------------------------------------------------------- every plant of a place
// its name (a 3D tool's file is called after it): the place, what it is, which of them
const kindOf = (g) => { const o = g.opts || {}; return ['pinyon', 'fir', 'larch', 'krumm', 'birch', 'hedge', 'sage', 'scrub'].find((k) => o[k]) || (o.sapling ? 'sapling' : o.form || g.sp); };
const flat = (m) => ({ R: m.R, H: m.H, sway: m.sway || 0, rock: !!m.rock, small: !!m.small, hit: !m.rock && !m.noHit });
export function plantsOf(id, only = null) {
  const loc = LOCATIONS[id], bid = loc.city ? 'city' : loc.flora ? loc.flora.biome : loc.id, r = mulberry32(loc.seed * 3 + 11), out = [], seen = {};
  for (const gr of biome({ ...loc, id: bid, snowline: loc.flora ? loc.flora.snowline : loc.snowline, q: 3 })) for (let v = 0; v < gr.variants; v++) {
    const seed = seedOf(r), opts = gr.ages ? { ...gr.opts, age: gr.ages[v % gr.ages.length] } : gr.opts || {}, kind = kindOf(gr), name = `${id}_${kind}_${(seen[kind] = (seen[kind] || 0) + 1)}`;
    if (only && name !== only) continue;
    const make = (o, q) => SPECIES[gr.sp](mulberry32(seed), o, q), plain = make(opts, 0), more = plain.rock ? [] : [1, 2, 3].map((q) => make(opts, q)), lean = LEAN_SP.has(gr.sp) ? make({ ...opts, lean: true }, 0) : null, palm = OWN_MID(gr) ? make({ ...opts, mid: true }, 0) : null, close = gr.sp === 'decid' && WHOLE[opts.form] && !opts.sapling ? make({ ...opts, close: true }, 1) : null;
    fitH(gr.sp, plain, ...more, ...(lean ? [lean] : []), ...(palm ? [palm] : []), ...(close ? [close] : [])); const mid = plain.rock ? null : palm ? palm.geo : midOf((lean || plain).geo);
    const P = { at: gr.at, v, name, sp: gr.sp, age: opts.age || 'm', ...flat(plain), forms: { plain: plain.geo, ...(lean ? { lean: lean.geo } : {}), ...(mid ? { mid } : {}), ...Object.fromEntries(more.map((m, k) => [k + 1, m.geo])), ...(close ? { twigs: close.geo } : {}) } };
    out.push(swapped(P));
  }
  return out;
}
export const PLACES = Object.keys(LOCATIONS).filter((id) => LOCATIONS[id]?.real);
// the grass round the camera, one across and one high (kern/woods.h says how wide and tall each is): a patch of strips three ways across, so that from anywhere some are seen flat; flowers the same with fewer; a fern's fronds rise and bend over. Normals straight up: they light like the ground
const COVER_WIND = 0.12; // (how far a tuft leans in the wind, at its top)
export function cover() {
  const up = () => new V3(0, 1, 0), white = (c) => c.setRGB(1, 1, 1), done = (b) => { b.w = b.w.map((_, i) => COVER_WIND * Math.max(0, b.p[i * 3 + 1])); return b.build(); };
  const tuft = (uv, w, h, n) => { const b = new GB(), c = new THREE.Color(1, 1, 1); for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI + k * 0.4, m = w * 0.15 * (k - 1); b.quad(new V3(Math.cos(a + 1.6) * m, h / 2, Math.sin(a + 1.6) * m), new V3(Math.cos(a) * w / 2, 0, Math.sin(a) * w / 2), new V3(0, h / 2, 0), uv, c, up); } return done(b); };
  const patch = ([u0, v0, u1, v1], n) => { // (n strips every which way over it, no two alike, each leaning over so that it is seen from above too)
    const b = new GB(), c = new THREE.Color(1, 1, 1), r = mulberry32(11), uv = [u0, v0, u1, v1 - (v1 - v0) * 0.05]; // (its foot clear of what is painted below it: a small picture's edge ran into that)
    for (let k = 0; k < n; k++) {
      const a = ((k * 0.381966) % 1 + 0.06 * r()) * Math.PI, x = Math.cos(a), z = Math.sin(a), far = k ? 0.4 * Math.sqrt((k - 0.4) / n) : 0, to = k * 2.399963, l = 0.38 + 0.12 * r(), lean = (0.09 + 0.05 * r()) * (k % 2 ? 1 : -1);
      b.quad(new V3(far * Math.cos(to) - z * lean, 0.5, far * Math.sin(to) + x * lean), new V3(x * l, 0, z * l), new V3(-z * lean, 0.5, x * lean), r() < 0.5 ? [uv[2], uv[1], uv[0], uv[3]] : uv, c, up);
    }
    return done(b);
  };
  const fern = () => {
    const b = new GB(), r = mulberry32(5), [u0, v0, u1, v1] = UV.fern, half = (v1 - v0) / 2;
    for (let k = 0; k < 8; k++) {
      const a = (k + 0.3 * r()) / 8 * Math.PI * 2, l = 0.75 + 0.35 * r(), h = 0.6 + 0.3 * r(), x = Math.cos(a), z = Math.sin(a), v = v0 + (k % 2) * half, at = (t, y) => new V3(x * l * t, h * y, z * l * t);
      b.card([at(0.02, 0), at(0.3, 0.72), at(0.68, 1), at(1.02, 0.78)], new V3(-z, 0, x), [0.42 * l, 0.42 * l, 0.42 * l, 0.42 * l], [u0, v, u1, v + half], white, up);
    }
    return done(b);
  };
  /* grass as shapes, near by (veg_low.mat stalk): position: where its foot is (and how high, 1 the grass's height); uv.x: 4 + 20 x how far to the side (m), uv.y: how far it leans, in heights; the normal's level part: which way it leans; wind: how much of the colour is its own, not the ground's. A flower: uv.x 12, wind: how often there is one */
  const blades = (seed, make) => { const b = new GB(), r = mulberry32(seed); b.part('strip'); make(r, (x, z, a, rows, col, own) => { const n = new V3(Math.cos(a), 2.6, Math.sin(a)), c = new THREE.Color(); let was = null; rows.forEach(([y, lean, wide], k) => { col(c, y, k); const s = own instanceof Function ? own(y, k) : own, p = new V3(x, y, z), at = wide ? [b.v(p, n, 4 - wide * 20, lean, c, s), b.v(p, n, 4 + wide * 20, lean, c, s)] : [b.v(p, n, 4, lean, c, s)]; if (was) { if (was.length === 2 && at.length === 2) b.i.push(was[0], was[1], at[0], at[0], was[1], at[1]); else if (was.length === 2) b.i.push(was[0], was[1], at[0]); else if (at.length === 2) b.i.push(was[0], at[1], at[0]); } was = at; }); }, b); return b.build(); };
  const spot = (r, R) => { const a = r() * Math.PI * 2, l = R * Math.sqrt(r()); return [Math.cos(a) * l, Math.sin(a) * l]; };
  const STRAW = [0.46, 0.385, 0.21], lawnNear = blades(21, (r, blade) => { for (let k = 0; k < 460; k++) { const [x, z] = spot(r, 0.62), h = 0.55 + 0.6 * r(), t = 0.75 + 0.5 * r(), dry = r() < 0.07 ? 0.5 : 0; blade(x, z, r() * 6.283, [[0, 0, 0.0032 + 0.0018 * r()], [h, 0.15 + 0.75 * r(), 0]], (c, y) => { const q = (y ? 1 : 0.5) * t; if (dry) c.setRGB(STRAW[0] * (y ? 1 : 0.4), STRAW[1] * (y ? 1 : 0.4), STRAW[2] * (y ? 1 : 0.4)); else c.setRGB(q * 0.97, q * 1.03, q * 0.9); }, dry); } });
  const meadowNear = blades(22, (r, blade, b) => {
    for (let k = 0; k < 220; k++) { const [x, z] = spot(r, 0.62), h = 0.32 + 0.42 * r() * (0.6 + 0.4 * r()) + 0.1, t = 0.75 + 0.5 * r(), l = 0.06 + 0.34 * r(), w = 0.0036 + 0.003 * r(), dry = r() < 0.16 ? 0.6 : 0.04; blade(x, z, r() * 6.283, [[0, 0, w], [h * 0.62, l * 0.35, w * 0.85], [h * (0.97 - 0.2 * l), l, 0]], (c, y, i) => { const q = [0.22, 0.55, 0.85][i] * t; if (dry > 0.1) c.setRGB(STRAW[0] * q * 1.6, STRAW[1] * q * 1.6, STRAW[2] * q * 1.6); else c.setRGB(q * 0.8, q * 0.98, q * 0.62); }, dry); }
    for (let k = 0; k < 52; k++) { const [x, z] = spot(r, 0.66), h = 0.72 + 0.3 * r(), l = 0.04 + 0.16 * r(), a = r() * 6.283, t = 0.8 + 0.4 * r(), red = r() < 0.3 ? 0.8 : 1, w = 0.0032 + 0.003 * r(), nod = l + 0.03 + 0.07 * r(); /* a stem, then its head of seeds */
      blade(x, z, a, [[0, 0, 0.0013], [h * 0.84, l * 0.7, 0.0009], [h * 0.91, l * 0.85 + 0.01, w], [h, nod, 0]], (c, y, i) => { const q = [0.5, 1.3, 1.65, 1.8][i] * t; c.setRGB(STRAW[0] * q, STRAW[1] * q * red, STRAW[2] * q * (red < 1 ? 1.15 : 1)); }, (y, i) => [0.25, 0.75, 0.95, 1][i]); }
    /* flowers: yarrow and daisies (white), buttercups, clover and scabious: flat heads on a stem, some fields full of them and some without */
    for (let k = 0; k < 12; k++) { const [x, z] = spot(r, 0.6), h = 0.55 + 0.38 * r(), l = 0.03 + 0.1 * r(), a = r() * 6.283, kind = [0, 0, 1, 0, 2, 1, 0, 1, 2, 0, 0, 1][k], col = [[0.78, 0.78, 0.7], [0.75, 0.56, 0.03], [0.42, 0.2, 0.44]][kind], R = [0.017, 0.009, 0.012][kind] * (0.75 + 0.5 * r()), n = new V3(Math.cos(a), 1.6, Math.sin(a)), c = new THREE.Color(), often = 0.3 + 0.5 * r();
      blade(x, z, a, [[0, 0, 0.0014], [h * 0.98, l, 0.0009]], (c) => c.setRGB(0.34, 0.4, 0.2), 0); c.setRGB(...col.map((v) => v * 0.8)); const m = b.v(new V3(x, h + 0.012, z), n, 12, l, c, often), ring = []; c.setRGB(...col); for (let q = 0; q < 6; q++) ring.push(b.v(new V3(x + Math.cos(q * 1.047) * R, h - 0.008 - (q % 2 ? 0.008 : 0), z + Math.sin(q * 1.047) * R), n, 12, l, c, often)); for (let q = 0; q < 6; q++) b.i.push(m, ring[(q + 1) % 6], ring[q]); }
  });
  const tall = patch(UV.meadow, 7); { const w = tall.attributes.wind.array, y = tall.attributes.position.array; for (let k = 0; k < w.length; k++) { const top = y[k * 3 + 1] > 0.5; w[k] = top ? 0.42 : 0.05; } }
  const short = patch(UV.grass, 7); short.attributes.wind.array.fill(0);
  return { grass: short, flower: tall, lawnNear, meadowNear, scrub: tuft(UV.scrub, 1.6, 0.8, 3), fern: fern() };
}

// ---------------------------------------------------------------- as the renderer takes it
// a corner in 32 bytes: position 3 x f32 (to half a millimetre), uv 2 x u16 of 0-1 (a stone's, which repeats: 2 x f32), normal 4 x i8, colour 4 x f16 (some are brighter than 1), wind u8 (four times: a corner's numbers start on a word); corners alike are one
const half = THREE.DataUtils.toHalfFloat, STEP = 2048;
export function pack(g) {
  const A = g.attributes, n = A.position.count, P = A.position.array, N = A.normal.array, T = A.uv.array, C = A.color.array, W = A.wind.array, I = g.index?.array || Uint32Array.from({ length: n }, (_, i) => i), at = new Map(), to = new Uint32Array(n), from = [];
  let lo = 0, hi = 0; for (const t of T) { lo = Math.min(lo, t); hi = Math.max(hi, t); } const wide = lo < 0 || hi > 1, c1 = (x) => Math.min(1, Math.max(0, x)), q = (x) => Math.round(x * STEP) / STEP;
  for (const w of W) if (w < 0 || w > 1) throw new Error(`wind ${w}: from 0 to 1`);
  const p = new Float32Array(n * 3).map((_, i) => q(P[i])), u = wide ? Float32Array.from(T, q) : Uint16Array.from(T, (t) => Math.round(c1(t) * 65535)), nn = new Int8Array(n * 4), c = new Uint16Array(n * 4), w = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { const L = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) { nn[i * 4 + k] = Math.round(N[i * 3 + k] / L * 127); c[i * 4 + k] = half(C[i * 3 + k]); } c[i * 4 + 3] = half(1); w.fill(Math.round(W[i] * 255), i * 4, i * 4 + 4); }
  const B = [[p, 3], [u, 2], [nn, 4], [c, 4], [w, 4]];
  for (let i = 0; i < n; i++) { const key = B.map(([a, z]) => a.subarray(i * z, i * z + z).join()).join('|'); let k = at.get(key); if (k === undefined) { at.set(key, (k = from.length)); from.push(i); } to[i] = k; }
  const [pos, uv, nor, col, wind] = B.map(([a, z]) => { const o = new a.constructor(from.length * z); from.forEach((i, k) => o.set(a.subarray(i * z, i * z + z), k * z)); return o; });
  if (from.length > 65535) throw new Error('more than 65,535 corners'); const idx = Uint16Array.from(I, (i) => to[i]), box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { box[i % 3] = Math.min(box[i % 3], pos[i]); box[3 + i % 3] = Math.max(box[3 + i % 3], pos[i]); }
  const m = [0, 1, 2].map((k) => (box[k] + box[k + 3]) / 2); let R = 0; for (let i = 0; i < pos.length; i += 3) R = Math.max(R, Math.hypot(pos[i] - m[0], pos[i + 1] - m[1], pos[i + 2] - m[2]));
  return { n: from.length, idx, pos, uv, nor, col, wind, box, ball: [...m, R] };
}

// ---------------------------------------------------------------- made in a 3D tool
export const plantFile = (name, form) => fileURLToPath(new URL(`./made/${name}.${form}.glb`, import.meta.url));
const PAINT = { leaf: { color: [1, 1, 1, 1], metalness: 0, roughness: 0.8, double: true } };
export const plantGlb = (P, form) => writeGlb([{ name: P.name, parent: -1, matrix: new THREE.Matrix4().toArray(), mesh: { geometry: P.forms[form === 'near' ? 3 : 'plain'], many: false, materials: ['leaf'] } }], PAINT);
// a file's shapes as one; what it doesn't say of a corner: white, and swaying more the higher it is
export function readPlant(bytes) {
  const { nodes } = readGlb(bytes, { pictures: true }), b = { position: [], normal: [], uv: [], color: [], wind: [] }, idx = []; let bare = false;
  for (const d of nodes) {
    if (!d.mesh) continue; let M = new THREE.Matrix4().fromArray(d.matrix); for (let k = d.parent; k >= 0; k = nodes[k].parent) M = new THREE.Matrix4().fromArray(nodes[k].matrix).multiply(M);
    const g = d.mesh.geometry.applyMatrix4(M), n = g.attributes.position.count, base = b.position.length / 3; if (!g.attributes.uv) throw new Error(`${d.name}: no uv map (which leaf or bark each face shows)`); if (!g.attributes.wind) bare = true;
    for (let i = 0; i < n; i++) for (const [k, z] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3], ['wind', 1]]) { const a = g.attributes[k]; for (let c = 0; c < z; c++) b[k].push(a ? a.array[i * a.itemSize + c] : k === 'color' ? 1 : -1); }
    for (const i of g.index ? g.index.array : Array.from({ length: n }, (_, i) => i)) idx.push(base + i);
  }
  if (!idx.length) throw new Error('nothing in it'); const top = b.position.reduce((t, y, i) => (i % 3 === 1 ? Math.max(t, y) : t), 0.01);
  if (bare) b.wind.forEach((w, i) => { if (w < 0) b.wind[i] = 0.7 * Math.min(1, Math.max(0, b.position[i * 3 + 1] / top)) ** 2; }); b.wind = b.wind.map((w) => Math.min(1, Math.max(0, w)));
  const g = new THREE.BufferGeometry(); for (const [k, z] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3], ['wind', 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(b[k], z)); g.setIndex(idx); return g;
}
// (near: all three near forms; far: the plain one, and the lean. The game's tree is as tall and as wide as the plain one)
function swapped(P) {
  for (const form of ['near', 'far']) {
    const f = plantFile(P.name, form); if (!existsSync(f)) continue; let g; try { g = readPlant(readFileSync(f)); } catch (e) { e.message = `tools/models/made/${P.name}.${form}.glb: ${e.message}`; throw e; }
    for (const k of Object.keys(P.forms)) if ((form === 'near') === (+k > 0)) P.forms[k] = g; if (form === 'near') continue;
    g.computeBoundingBox(); const B = g.boundingBox; P.H = B.max.y; P.R = Math.max(-B.min.x, B.max.x, -B.min.z, B.max.z) * 0.9;
  }
  return P;
}
