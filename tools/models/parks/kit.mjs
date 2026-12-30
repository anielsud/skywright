// The stunt builders' kit, for every stunt park (stunt.mjs), the Grand Canyon's daredevil jump (evel.mjs) and the water parks (water.mjs):
// a Site gathers a park's shapes in the park's own frame (Site, below), one list of triangles for each of the
// five shared materials (earth, paint, signs, lamps, night light pools), and the triangles you can drive on; with the primitives
// (ramps swept along a path, extrusions, boxes, tubes, signs, flags, tyre stacks, grandstands, floodlights, boost pads).
// Themes give a park its look (colours, which arch, what the barriers are made of); the shape comes from the layout.
import * as THREE from 'three';
import { CollisionMesh } from '../../../src/collide.js';
import { mulberry32, clamp, smoothstep } from '../../../src/noise.js';
import { V, Y, PAINT, DIRT, ROCK, col, ATLAS, TALL, THEMES as LOOKS } from './plan.mjs';
import { weld } from '../weld.mjs';
import { stock } from './pitstock.mjs';
export { V, Y, PAINT, DIRT, ROCK, col, ATLAS };
export { kicker } from './plan.mjs';

// ---- themes: a park's look (the pad's colours and the signs' lettering are the game's: plan.mjs) ----
// jump: what the jump's two mesas are made of (strata: rock bands; containers: stacked shipping containers; timber:
// a wooden stack; lava: black rock). barrier: what lines the turns (tyres, hay bales). arch: the start arch.
export const THEMES = {
  canyon: {
    kicker: [0xffc81e, 0x1c1c1c, 0x6c7178], // stripes, stripes, steel sides
    loop: [0x1f6fd8, 0x2a86f0, 0xffd21e, 0xf4f4f4, 0xe0262a], // deck, deck, rails, rail tops, top beam
    jump: { kind: 'strata', bands: [0xcf9c74, 0xb4553a, 0xa84a34, 0xc0603e, 0xd8b088, 0xb86a48, 0x9c4a30], band: 1.15, top: 0xb48256, type: ROCK, topType: DIRT },
    whoops: 0x9e7048, berm: [0x9a6a40, 0x8e6038], bank: [0xe0262a, 0xf2f2f2, 0xa47650, 0x9a6a42, 0x8e6038],
    bowl: [0xc9c4ba, 0xbdb6aa, 0xe8e4dc, 0xa8a298], stripes: [0xe0262a, 0xffd21e, 0x2a86f0],
    barrier: 'tyres', tyres: [0xe0262a, 0xf2f2f2, 0x1a1a1a, 0x1a1a1a],
    flags: [0xe0262a, 0xffd21e, 0x2a86f0, 0x22b04a, 0xff7a1a, 0xffffff], flag: 'pennant',
    arch: 'inflatable', archC: [0xe0262a, 0xf4f4f4], seats: [0x3c6fb4, 0x4a7cc4], canopy: [0xf4f4f4, 0xe0262a],
    crush: [0xc8281e, 0xe8b81c, 0x6a3a9a, 0x2a6ab8, 0xd8d4c8, 0x3a8a4a], bus: [0xf2b01e, 0xf2b01e, 0xe8a512], ads: [0xe0262a, 0x12357a, 0xffd21e, 0x101418, 0xf4f4f4],
    ...LOOKS.canyon,
    rocks: 0xa85a3a,
  },
  urban: { // New York: concrete and asphalt, shipping containers, graffiti colours
    kicker: [0xff2d95, 0x18e0e0, 0x3a3d42], // hot pink and cyan graffiti stripes
    loop: [0x7a2cff, 0xff2d95, 0xc6ff1a, 0xf4f4f4, 0x18e0e0],
    jump: { kind: 'containers', bands: [0xc0392b, 0x1f5fa8, 0x2e8b57, 0xe67e22, 0x7f8c8d, 0xf1c40f, 0x8e44ad], band: 2.6, top: 0x5a5e64, type: PAINT, topType: PAINT },
    whoops: 0x9a9894, berm: [0x7a7874, 0x6a6864], bank: [0xff2d95, 0xf2f2f2, 0x8a8884, 0x7a7874, 0x6a6864],
    bowl: [0xb4b2ac, 0xa6a49e, 0x9aa0a8, 0x8e8c86], stripes: [0xff2d95, 0xc6ff1a, 0x18e0e0], coping: true,
    barrier: 'tyres', tyres: [0xff2d95, 0x18e0e0, 0xc6ff1a, 0x1a1a1a],
    flags: [0xff2d95, 0x18e0e0, 0xc6ff1a, 0x7a2cff, 0xff7a1a, 0xffffff], flag: 'pennant',
    arch: 'scaffold', archC: [0x2a2d33, 0xff2d95], seats: [0x5a5e66, 0x6a6e76], canopy: [0x1a1a1a, 0xff2d95],
    crush: [0xff2d95, 0xc6ff1a, 0x7a2cff, 0xf2c21e, 0x18b8c8, 0xd8d8d4], bus: [0xf2b01e, 0xf2b01e, 0xe8a512], ads: [0x101418, 0xff2d95, 0x18e0e0, 0x101418, 0xc6ff1a],
    ...LOOKS.urban,
    rocks: 0x6a6866, containers: true,
  },
  alpine: { // the Jungfrau: a meadow with wooden ramps, hay bales and cowbell flags
    kicker: [0xb07a44, 0x8a5a30, 0x6a4a2a], // planks
    loop: [0xd52b1e, 0xf4f4f4, 0x8a5a30, 0xf4f4f4, 0xd52b1e], // Swiss red and white
    jump: { kind: 'timber', bands: [0xa0703e, 0x8e6234, 0xb07a44, 0x7c5228], band: 0.35, top: 0x9a6a3a, type: PAINT, topType: DIRT },
    whoops: 0x6f5a3c, berm: [0x6a7a3a, 0x5e6c34], bank: [0xd52b1e, 0xf4f4f4, 0x7a6444, 0x6f5a3c, 0x5e6c34],
    bowl: [0xb8b0a0, 0xaaa292, 0xd8d0c0, 0x9a9282], stripes: [0xd52b1e, 0xf4f4f4, 0xd52b1e],
    barrier: 'hay', tyres: [0xd8b45a, 0xcaa44c, 0xe0be66, 0xd0ac54],
    flags: [0xd52b1e, 0xf4f4f4], flag: 'cowbell',
    arch: 'wood', archC: [0x7a4e2a, 0xb03a2e], seats: [0x8a5a30, 0x9a6a3a], canopy: [0xf4f4f4, 0xd52b1e],
    crush: [0xd52b1e, 0xe8c030, 0x3a6ab0, 0xe8e4da, 0x4a8a4a, 0xc86a20], bus: [0xf2c21e, 0xf2c21e, 0xe8b414], ads: [0xd52b1e, 0xf4f4f4, 0x12357a, 0xd52b1e, 0xffd21e],
    ...LOOKS.alpine,
    rocks: 0x8a8680,
  },
  tropical: { // Bora Bora: a sand track lined with palms, bamboo and lava rock, a tiki arch
    kicker: [0x22c7b8, 0xff6f61, 0x8a6a40], // lagoon turquoise and coral
    loop: [0x12a5c8, 0x22c7b8, 0xffd23a, 0xf4f4f4, 0xff6f61],
    jump: { kind: 'lava', bands: [0x3a3533, 0x4a4240, 0x2e2a28, 0x564c46], band: 0.9, top: 0xd8c08a, type: ROCK, topType: DIRT },
    whoops: 0xd0b884, berm: [0xd8c490, 0xccb680], bank: [0xff6f61, 0xf4f4f4, 0xd8c08a, 0xccb27c, 0xc4aa76],
    bowl: [0xd8cdb6, 0xccc0a8, 0xf0e8d8, 0xb8ae98], stripes: [0xff6f61, 0x22c7b8, 0xffd23a],
    barrier: 'tyres', tyres: [0xff6f61, 0x22c7b8, 0xffd23a, 0x1a1a1a],
    flags: [0xff6f61, 0x22c7b8, 0xffd23a, 0x3fbf5a, 0xff9f1c, 0xffffff], flag: 'pennant',
    arch: 'tiki', archC: [0x6a4424, 0xd8b45a], seats: [0x22a7b8, 0x2ab7c8], canopy: [0xffd23a, 0xff6f61],
    crush: [0xff6f61, 0x22c7b8, 0xffd23a, 0xf4f4f0, 0x8a4ad8, 0x3fbf5a], bus: [0xff6f61, 0x22c7b8, 0xffd23a], ads: [0x0a5a78, 0xff6f61, 0xffd23a, 0x22c7b8, 0xf4f4f4],
    ...LOOKS.tropical,
    rocks: 0x3a3533, palms: true,
  },
};

// ---- profiles along a ramp: height h(s) for s in [0, L] (kicker(): plan.mjs) ----
// down from H to 0 at slope `deg`, rounded over r0 m at the top and r1 m at the bottom (a landing)
export function descent(H, deg, r0, r1) {
  const k = Math.tan((deg * Math.PI) / 180), L = H / k + (r0 + r1) / 2, n = 400, tab = new Float32Array(n + 1);
  let y = 0; tab[0] = 0;
  for (let i = 1; i <= n; i++) { const s = (L * (i - 0.5)) / n; y += k * smoothstep(0, r0, s) * (1 - smoothstep(L - r1, L, s)) * (L / n); tab[i] = y; }
  const sc = H / y;
  return { L, H, h: (s) => { const f = clamp(s / L, 0, 1) * n, i = Math.min(n - 1, f | 0), t = f - i; return H - (tab[i] * (1 - t) + tab[i + 1] * t) * sc; } };
}
// the loop: curvature grows smoothly into a teardrop (wide at the bottom, tight at the top), no sudden g at the entry
export function loopCurve(Rtop, Rbot, thc) {
  const rho = (th) => { const e = Math.min(th, 2 * Math.PI - th); let r = Rtop + (Rbot - Rtop) * Math.cos(th / 2) ** 2; if (e < thc) r *= thc / Math.max(e, 0.012); return r; };
  const pts = [V(0, 0, 0)]; let x = 0, y = 0, th = 0.006, acc = 0; const d = 0.0005;
  while (th < 2 * Math.PI - 0.006) { const ds = rho(th + d / 2) * d; x += Math.cos(th + d / 2) * ds; y += Math.sin(th + d / 2) * ds; th += d; acc += ds; if (acc >= 0.7) { pts.push(V(x, y, 0)); acc = 0; } }
  pts.push(V(x, Math.max(0, y), 0));
  return pts;
}

// ---- a geometry accumulator: non-indexed triangles with normals, vertex colours and planar uvs ----
export class Geo {
  constructor(uvScale = 0.2) { this.p = []; this.n = []; this.c = []; this.u = []; this.k = uvScale; }
  vert(p, n, c) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.c.push(c.r, c.g, c.b);
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z), k = this.k;
    if (ay >= ax && ay >= az) this.u.push(p.x * k, p.z * k); else if (ax >= az) this.u.push(p.z * k, p.y * k); else this.u.push(p.x * k, p.y * k);
  }
  get tris() { return this.p.length / 9; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    return g;
  }
}
const _a = V(), _b = V();
export const faceN = (a, b, c) => _a.subVectors(b, a).cross(_b.subVectors(c, a)).normalize().clone();

// A park being built. Its frame: x along the site's length, z across it (z = right when you face +x), y up from the ground it stands on.
export class Site {
  constructor(theme, seed) {
    this.T = theme; this.O = V(); this.cm = new CollisionMesh();
    this.G = { earth: new Geo(0.11), paint: new Geo(), sign: new Geo(), lamp: new Geo(), pool: new Geo(), near: new Geo(), far: new Geo() }; /* (near: painted things drawn from close by only; far: what stands for them from further off, kern/sited.h PIT) */
    this.fans = []; this.boosts = []; this.rnd = mulberry32(seed);
  }
  W(p) { return p.clone().add(this.O); } // (O: moved up while something is built on a deck, evel.mjs standAt)
  Wd(d) { return d.clone(); }

  // ---- primitives (park frame; coll: [type, depth] adds the triangles to the collision mesh) ----
  tri(geo, a, b, c, color, coll, na, nb, nc) {
    const fn = faceN(a, b, c);
    geo.vert(a, na || fn, color); geo.vert(b, nb || fn, color); geo.vert(c, nc || fn, color);
    if (coll) this.cm.tri(this.W(a), this.W(b), this.W(c), coll[0], coll[1], na && this.Wd(na), nb && this.Wd(nb), nc && this.Wd(nc));
  }
  // a quad a-b-c-d; out: the side it faces (flips it to match); ns: vertex normals
  quad(geo, a, b, c, d, color, coll = null, out = null, ns = null) {
    if (out) { const n = faceN(a, b, c).add(faceN(a, c, d)); if (n.dot(out) < 0) { [b, d] = [d, b]; if (ns) ns = [ns[0], ns[3], ns[2], ns[1]]; } }
    this.tri(geo, a, b, c, color, coll, ns?.[0], ns?.[1], ns?.[2]);
    this.tri(geo, a, c, d, color, coll, ns?.[0], ns?.[2], ns?.[3]);
  }
  // box standing on y0 (no bottom), turned yaw about y
  box(geo, x, y0, z, sx, sy, sz, yaw, color, coll = null, top = color) {
    const c = Math.cos(yaw), s = Math.sin(yaw), P = (u, v, w) => V(x + u * c + w * s, y0 + v, z - u * s + w * c);
    const hx = sx / 2, hz = sz / 2, ctr = V(x, y0 + sy / 2, z);
    const faces = [[[-hx, 0, hz], [hx, 0, hz], [hx, sy, hz], [-hx, sy, hz]], [[hx, 0, -hz], [-hx, 0, -hz], [-hx, sy, -hz], [hx, sy, -hz]],
      [[hx, 0, hz], [hx, 0, -hz], [hx, sy, -hz], [hx, sy, hz]], [[-hx, 0, -hz], [-hx, 0, hz], [-hx, sy, hz], [-hx, sy, -hz]], [[-hx, sy, hz], [hx, sy, hz], [hx, sy, -hz], [-hx, sy, -hz]]];
    faces.forEach((f, i) => { const q = f.map((v) => P(...v)); const m = q.reduce((a, b) => a.add(b), V()).multiplyScalar(0.25); this.quad(geo, ...q, i === 4 ? top : color, coll, m.sub(ctr)); });
  }
  // vertical cylinder (r0 at the bottom, r1 at the top)
  cyl(geo, x, y0, z, r0, r1, h, seg, color, cap = true) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const n0 = V(c0, 0, s0), n1 = V(c1, 0, s1);
      this.quad(geo, V(x + c0 * r0, y0, z + s0 * r0), V(x + c1 * r0, y0, z + s1 * r0), V(x + c1 * r1, y0 + h, z + s1 * r1), V(x + c0 * r1, y0 + h, z + s0 * r1), color, null, n0.clone().add(n1), [n0, n1, n1, n0]);
      if (cap) this.tri(geo, V(x, y0 + h, z), V(x + c1 * r1, y0 + h, z + s1 * r1), V(x + c0 * r1, y0 + h, z + s0 * r1), color);
    }
  }
  // a tube from p0 to p1 (any direction), radius r0 to r1, with end caps
  tube(geo, p0, p1, r0, r1, seg, color, caps = true) {
    const ax = p1.clone().sub(p0).normalize(), u = Math.abs(ax.y) < 0.9 ? V(0, 1, 0).cross(ax).normalize() : V(1, 0, 0).cross(ax).normalize(), w = ax.clone().cross(u);
    const ring = (p, r, a) => p.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r);
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const n0 = u.clone().multiplyScalar(Math.cos(a0)).addScaledVector(w, Math.sin(a0)), n1 = u.clone().multiplyScalar(Math.cos(a1)).addScaledVector(w, Math.sin(a1));
      this.quad(geo, ring(p0, r0, a0), ring(p0, r0, a1), ring(p1, r1, a1), ring(p1, r1, a0), color, null, n0.clone().add(n1), [n0, n1, n1, n0]);
      if (caps) { this.tri(geo, p1, ring(p1, r1, a0), ring(p1, r1, a1), color, null); this.tri(geo, p0, ring(p0, r0, a1), ring(p0, r0, a0), color, null); }
    }
  }
  // A heightfield ribbon along a path: path(s) -> { p (ground point on the centreline), t (forward), r (right) };
  // cross(s) -> [[a, y], ...] across it (a along r, y up). Solid down to the ground (o.floor, default 0): side walls and end caps.
  sweep(geo, o) {
    const { s0, s1, n, path, cross } = o, rows = [];
    for (let i = 0; i <= n; i++) {
      const s = s0 + ((s1 - s0) * i) / n, f = path(s), cs = cross(s);
      rows.push({ s, f, pts: cs.map(([a, y]) => f.p.clone().addScaledVector(f.r, a).addScaledVector(Y, y)) });
    }
    const K = rows[0].pts.length, at = (i, k) => rows[clamp(i, 0, n)].pts[clamp(k, 0, K - 1)];
    const nrm = (i, k) => { const da = _a.subVectors(at(i, k + 1), at(i, k - 1)), ds = _b.subVectors(at(i + 1, k), at(i - 1, k)); return da.clone().cross(ds).normalize(); };
    const N = rows.map((r, i) => r.pts.map((p, k) => nrm(i, k)));
    for (let i = 0; i < n; i++) for (let k = 0; k < K - 1; k++) {
      const a = at(i, k), b = at(i, k + 1), c = at(i + 1, k + 1), d = at(i + 1, k);
      if (a.distanceTo(b) < 1e-4 && d.distanceTo(c) < 1e-4) continue;
      const t = o.type ? o.type(rows[i].s, k) : null, ns = o.flat ? null : [N[i][k], N[i][k + 1], N[i + 1][k + 1], N[i + 1][k]];
      this.quad(geo, a, b, c, d, o.color(rows[i].s, k, (a.y + c.y) / 2), t == null ? null : [t, o.depth ?? 1.2], Y, ns);
    }
    if (o.walls === false) return rows;
    const wc = o.wallColor || (() => o.color(0, 0, 0)), wt = o.wallType ?? ROCK, band = o.band || 99, fl = o.floor ?? 0;
    const wall = (p0, p1, out) => { // vertical strip from the top edge p0-p1 down to the floor, in height bands
      const top = Math.max(p0.y, p1.y); if (top < fl + 0.02) return;
      for (let y = fl; y < top; y += band) {
        const ya = y, yb = Math.min(top, y + band), cl = (p, yy) => V(p.x, Math.min(p.y, yy), p.z);
        const A = cl(p0, ya), B = cl(p1, ya), C = cl(p1, yb), D = cl(p0, yb);
        if (C.y - B.y < 0.01 && D.y - A.y < 0.01) continue;
        this.quad(geo, A, B, C, D, wc(ya, out), [wt, 1.0], out);
      }
    };
    for (let i = 0; i < n; i++) {
      wall(at(i, 0), at(i + 1, 0), rows[i].f.r.clone().negate());
      wall(at(i, K - 1), at(i + 1, K - 1), rows[i].f.r.clone());
    }
    if (o.caps !== false) for (const [i, out] of [[0, rows[0].f.t.clone().negate()], [n, rows[n].f.t.clone()]]) for (let k = 0; k < K - 1; k++) wall(at(i, k), at(i, k + 1), out);
    return rows;
  }
  // a polygon cross-section [[a, h], ...] (counter-clockwise) swept along frames [{ p, b, n }] (b: across, n: up)
  extrude(geo, frames, poly, colorOf, type, depth) {
    const E = poly.length;
    // which way a face looks at a frame: square to the way the deck runs there (which needn't be square to b), curl and all. (Off by the deck's slant, it would push whatever leans on it back, or along)
    const up = (F, a, h) => (h > 0 ? h * (F.rise ?? 1) : h) + (F.curl ? F.curl(a) : 0);
    const out = (F, a0, h0, a1, h1) => { const k = (a, h) => up(F, a, h), across = F.b.clone().multiplyScalar(a1 - a0).addScaledVector(F.n, k(a1, h1) - k(a0, h0)), o = across.cross(F.t).normalize(), flat = F.b.clone().multiplyScalar(h1 - h0).addScaledVector(F.n, a0 - a1); const s = (o.dot(flat) < 0 ? -1 : 1) * 1024; return V(Math.round(o.x * s), Math.round(o.y * s), Math.round(o.z * s)).multiplyScalar(1 / 1024); }; // (rounded: it packs)
    for (let e = 0; e < E; e++) {
      const [a0, h0] = poly[e], [a1, h1] = poly[(e + 1) % E];
      for (let i = 0; i < frames.length - 1; i++) {
        const F0 = frames[i], F1 = frames[i + 1], P = (F, a, h) => F.p.clone().addScaledVector(F.b, a).addScaledVector(F.n, up(F, a, h)); /* (curl: how much higher than its middle it is, a across; rise: how much of its rails is up yet) */
        const o0 = out(F0, a0, h0, a1, h1), o1 = out(F1, a0, h0, a1, h1);
        this.quad(geo, P(F0, a0, h0), P(F0, a1, h1), P(F1, a1, h1), P(F1, a0, h0), colorOf(i, e), type == null ? null : [type(e), depth(e)], o0.clone().add(o1), [o0, o0, o1, o1]);
      }
    }
  }
  // an invisible barrier wall (collision only) along a path at lateral offset `a`, from height y0 (or y0(s): along a
  // rising berm's top)
  wallLine(pth, s0, s1, a, h, y0 = 0) {
    const yb = typeof y0 === 'function' ? y0 : () => y0;
    for (let s = s0; s < s1; s += 2) {
      const sb = Math.min(s1, s + 2), f0 = pth(s), f1 = pth(sb), p0 = this.W(f0.p.clone().addScaledVector(f0.r, a).setY(yb(s))), p1 = this.W(f1.p.clone().addScaledVector(f1.r, a).setY(yb(sb)));
      const A = p0, B = p1, C = p1.clone().add(V(0, h, 0)), D = p0.clone().add(V(0, h, 0)), out = this.Wd(f0.r.clone().negate());
      const fn = faceN(A, B, C); if (fn.dot(out) < 0) { this.cm.tri(A, C, B, PAINT, 0.6); this.cm.tri(A, D, C, PAINT, 0.6); } else { this.cm.tri(A, B, C, PAINT, 0.6); this.cm.tri(A, C, D, PAINT, 0.6); }
    }
  }
  // a solid block (collision only): box x0..x1, z0..z1 (park frame), height h
  solid(x0, x1, z0, z1, h, depth = 1.5, y0 = 0) {
    const q = [V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1)].map((a) => this.W(a)), t = q.map((p) => p.clone().add(V(0, h, 0)));
    const fc = (a, b, cc, d, out) => { const n = faceN(a, b, cc), o = this.Wd(out); if (n.dot(o) < 0) { this.cm.tri(a, cc, b, PAINT, depth); this.cm.tri(a, d, cc, PAINT, depth); } else { this.cm.tri(a, b, cc, PAINT, depth); this.cm.tri(a, cc, d, PAINT, depth); } };
    fc(t[0], t[1], t[2], t[3], Y); fc(q[0], q[1], t[1], t[0], V(0, 0, -1)); fc(q[2], q[3], t[3], t[2], V(0, 0, 1)); fc(q[1], q[2], t[2], t[1], V(1, 0, 0)); fc(q[3], q[0], t[0], t[3], V(-1, 0, 0));
  }
  rock(p, s, c = col(this.T.rocks)) {
    const g = new THREE.IcosahedronGeometry(s, 0), pos = g.attributes.position, cc = c.clone().multiplyScalar(0.8 + this.rnd() * 0.3);
    for (let i = 0; i < pos.count; i += 3) {
      const a = V().fromBufferAttribute(pos, i), b = V().fromBufferAttribute(pos, i + 1), d = V().fromBufferAttribute(pos, i + 2);
      for (const v of [a, b, d]) { v.y *= 0.6; v.add(p).add(V(0, s * 0.3, 0)); }
      this.tri(this.G.earth, a, b, d, cc, [ROCK, s]);
    }
    g.dispose();
  }

  // ---- boost pads ----
  // glowing chevrons on the ground; drive over it and you are pushed up to `target` m/s
  // exact: sets the speed both ways (a jump that needs just the right speed); rumble: a slowing strip; push: m/s^2;
  // o.add: instead a steady push (m/s^2) on top of your own speed, up to target; o.cap = false: never holds you back
  boost(pth, s0, L, target, y = 0, exact = false, w = 2.4, rumble = false, o = {}) {
    const f0 = pth(s0), h = y + 0.08, n = Math.max(1, Math.round(L / (o.tile || 4))), q = (ss, a) => { const f = pth(ss); return f.p.addScaledVector(f.r, a).setY(h); };
    if (rumble) for (let i = 0; i < L / 1.2; i++) this.quad(this.G.paint, q(s0 + i * 1.2, -w), q(s0 + i * 1.2, w), q(s0 + i * 1.2 + 1.2, w), q(s0 + i * 1.2 + 1.2, -w), i % 2 ? col(0xf2f2f2) : col(0xe0262a), null, Y);
    else for (let i = 0; i < n; i++) { const sa = s0 + (L * i) / n, sb = s0 + (L * (i + 1)) / n; this.signQuad([q(sa, -w), q(sa, w), q(sb, w), q(sb, -w)], ATLAS[o.tex || 'chev']); }
    this.boosts.push({ a: this.W(f0.p.clone().setY(y)).toArray(), t: f0.t.toArray(), r: f0.r.toArray(), L, w: w + 0.6, target, y, exact, rumble, push: o.push || 26, msg: o.msg || 'BOOST!', add: o.add || 0, cap: o.cap !== false });
  }

  // ---- dressing: barriers, signs, flags, stands, lights ----
  // a stack of n old tyres (or a hay bale, or a bamboo post: the theme's barrier)
  tyres(p, n = 2) {
    const Pn = this.G.paint, T = this.T, c = col(T.tyres[Math.floor(this.rnd() * T.tyres.length)]);
    if (T.barrier === 'hay') this.cyl(Pn, p.x, p.y, p.z, 0.62, 0.6, 0.3 * n + 0.3, 10, c);
    else this.cyl(Pn, p.x, p.y, p.z, 0.42, 0.42, 0.34 * n, 8, c);
  }
  barrierStep() { return this.T.barrier === 'hay' ? 1.3 : 0.9; }
  signQuad(q, rect) { // q: a-b-c-d (a-b along the bottom edge, left to right as read)
    const S = this.G.sign, n = faceN(q[0], q[1], q[2]), [u0, v0, u1, v1] = rect, w = col(0xffffff);
    const uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) for (const m of [i, j, k]) { S.p.push(q[m].x, q[m].y, q[m].z); S.n.push(n.x, n.y, n.z); S.c.push(w.r, w.g, w.b); S.u.push(...uv[m]); }
  }
  // a signboard on two posts facing `face` (or the track centre); key: an atlas entry
  sign(p, key, w, side = 0, hang = false, face = null) {
    const Pn = this.G.paint, rect = ATLAS[key], h = (w * TALL * (rect[3] - rect[1])) / (rect[2] - rect[0]);
    const dir = face ? face.clone().negate().setY(0).normalize() : side ? V(0, 0, side) : V(-1, 0, 0); // the way the board faces
    const along = V(dir.z, 0, -dir.x), y0 = hang ? p.y : p.y + 2.2;
    const c = p.clone().setY(y0);
    const q = [c.clone().addScaledVector(along, -w / 2), c.clone().addScaledVector(along, w / 2), c.clone().addScaledVector(along, w / 2).add(V(0, h, 0)), c.clone().addScaledVector(along, -w / 2).add(V(0, h, 0))].map((v) => v.addScaledVector(dir, 0.08));
    this.signQuad(q, rect);
    const back = q.map((v) => v.clone().addScaledVector(dir, -0.16));
    this.quad(Pn, back[1], back[0], back[3], back[2], col(0x2c2c2c), null, dir.clone().negate());
    if (!hang) for (const s of [-1, 1]) this.box(Pn, p.x + along.x * s * w * 0.4, p.y, p.z + along.z * s * w * 0.4, 0.15, y0 + h * 0.5 - p.y, 0.15, 0, col(0x55585e));
  }
  // a flag on a pole (the theme's: a pennant, or a Swiss flag with a cowbell under it), flying: a ripple runs down it, deeper towards its end (U, R: where the cloth is cut: at the cross's edges)
  flag(p, c) {
    const Pn = this.G.paint, h = 5.5, y = p.y || 0, a0 = this.rnd() * 6; this.cyl(Pn, p.x, y, p.z, 0.05, 0.035, h, 6, col(0xdddddd), false); this.cyl(Pn, p.x, y + h, p.z, 0.07, 0.02, 0.12, 6, col(0xd8b45a));
    const cow = this.T.flag === 'cowbell', w = cow ? 1.4 : 1.9, H = cow ? 1.4 : 1.05, U = cow ? [0, 0.15, 0.275, 0.4, 0.6, 0.725, 0.85, 1] : Array.from({ length: 8 }, (_, i) => i / 7), R = cow ? [0, 0.15, 0.4, 0.6, 0.85, 1] : [0, 0.5, 1], at = (u, v) => V(p.x + 0.04 + u * w * 0.97, y + h - 0.08 - (cow ? v * H : H * (0.5 * u * 0.9 + v * (1 - u * 0.94))) - 0.1 * u * u, p.z + 0.13 * u * Math.sin(a0 + u * 5.2 + v * 0.7));
    const red = col(0xd52b1e), wht = col(0xf4f4f4), cross = (i, k) => { const u = Math.abs((U[i] + U[i + 1]) / 2 - 0.5), v = Math.abs((R[k] + R[k + 1]) / 2 - 0.5); return Math.min(u, v) < 0.1 && Math.max(u, v) < 0.35; };
    for (let i = 0; i < U.length - 1; i++) for (let k = 0; k < R.length - 1; k++) { const u0 = U[i], u1 = U[i + 1], v0 = R[k], v1 = R[k + 1], q = [at(u0, v1), at(u1, v1), at(u1, v0), at(u0, v0)], k0 = cow ? (cross(i, k) ? wht : red) : c, f = faceN(q[0], q[1], q[2]); this.quad(Pn, ...q, k0, null, f); this.quad(Pn, ...q, k0, null, f.clone().negate()); }
    // the cowbell on its strap, hanging from the pole's crossbar
    if (cow) { this.box(Pn, p.x + 0.35, y + h - H - 0.75, p.z, 0.06, 0.75, 0.06, 0, col(0x6a3a1a)); this.cyl(Pn, p.x + 0.35, y + h - H - 1.25, p.z, 0.2, 0.12, 0.5, 8, col(0xb08a3a)); }
  }
  // one of pitstock.json's pieces, its paint in colour c, turned yaw about y (its nose, -z ahead, then points along (-sin yaw, -cos yaw))
  put(geo, name, p, yaw, c) {
    const S = stock(name), C = S.pal.map((h) => (h < 0 ? c : col(h))), cs = Math.cos(yaw), sn = Math.sin(yaw), at = (A, i, k) => V(A[i * 3] * k * cs + A[i * 3 + 2] * k * sn, A[i * 3 + 1] * k, -A[i * 3] * k * sn + A[i * 3 + 2] * k * cs);
    for (let t = 0; t < S.i.length; t += 3) for (let q = 0; q < 3; q++) { const i = S.i[t + q]; geo.vert(at(S.v, i, 0.001).add(p), at(S.n, i, 1 / 127).normalize(), C[S.c[i]]); }
  }
  // a grandstand and its crowd at (x, z), len long; f: +1 the stand is south of the track (faces -z), -1 north. Six rows of benches with aisles between them, on scaffolding; rails round it; roof: a curved one, held from behind
  stand(x, z, len, f, roof = true) {
    const Pn = this.G.paint, T = this.T, tiers = 6, RISE = 0.55, steel = col(0x9aa2ab), dark = col(0x3c4148), tread = col(0x8d949c), at = (u, y, v) => V(x + u, y, z + f * v), beam = (a, b, r, c = steel, n = 5) => this.tube(Pn, a, b, r, r, n, c, false), floor = (t) => 0.5 + t * RISE;
    const nA = Math.max(1, Math.round(len / 18)), aisles = Array.from({ length: nA }, (_, i) => -len / 2 + ((i + 0.5) * len) / nA), clear = (u, w = 0.62) => aisles.every((a) => Math.abs(u - a) > w), e = len / 2;
    for (let t = 0; t < tiers; t++) {
      this.box(Pn, x, 0, z + f * (t + 0.5), len, floor(t), 1, 0, dark, null, tread); let from = -e + 0.15; for (const a of [...aisles, null]) { const to = a === null ? e - 0.15 : a - 0.62, m = (from + to) / 2; const c = col(T.seats[t % 2]); this.box(Pn, x + m, floor(t) + 0.4, z + f * (t + 0.62), to - from, 0.06, 0.36, 0, c); for (let u = from + 0.5; u < to; u += 2.4) this.box(Pn, x + u, floor(t), z + f * (t + 0.62), 0.07, 0.4, 0.26, 0, steel); if (a !== null) from = a + 0.62; }
      for (const a of aisles) { this.box(Pn, x + a, floor(t), z + f * (t + 0.86), 1.1, RISE / 2, 0.28, 0, tread); this.box(Pn, x + a, floor(t) + 0.002, z + f * (t + 0.05), 1.1, 0.03, 0.08, 0, col(0xf2c21e)); }
    }
    // rails: along the front, up both sides, round the back
    const rail = (a, b) => { const L = Math.max(1, Math.round(a.distanceTo(b) / 2)); for (const h of [0.55, 1.05]) beam(a.clone().setY(a.y + h), b.clone().setY(b.y + h), 0.03); for (let i = 0; i <= L; i++) { const p = a.clone().lerp(b, i / L); beam(p, p.clone().setY(p.y + 1.05), 0.03); } }, top = floor(tiers - 1);
    { let from = -e; for (const a of [...aisles, null]) { const to = a === null ? e : a - 0.62; rail(at(from, 0.5, 0.05), at(to, 0.5, 0.05)); if (a !== null) from = a + 0.62; } } for (const s of [-e, e]) rail(at(s, 0.5, 0.05), at(s, top, tiers - 0.95)); 
    this.box(Pn, x, 0, z + f * (tiers + 0.1), len, top + 1.75, 0.16, 0, col(0x6a7078)); // (its back wall, which the banners hang on)
    for (const s of [-e, e]) for (let t = 1; t < tiers; t += 2) { beam(at(s, 0, t + 0.5), at(s, floor(t), t + 0.5), 0.05); if (t + 2 < tiers) beam(at(s * 1.001, 0.1, t + 0.5), at(s * 1.001, floor(t + 2), t + 2.5), 0.035); }
    if (roof) { // ribs from behind it, out over the front; the sheets between them, striped, with a lip along the edge
      const n = Math.max(2, Math.round(len / 9)), R = 9, P = (k) => { const w = k / R; return [tiers + 0.9 - w * (tiers + 2.1), top + 3.1 + 1.5 * Math.sin(w * 1.9)]; };
      for (let i = 0; i <= n; i++) { const u = -e + 0.2 + (i * (len - 0.4)) / n, [v0, y0] = P(0); beam(at(u, 0, tiers + 0.55), at(u, y0, v0), 0.11, steel, 6); beam(at(u, 0, tiers + 2.2), at(u, y0 - 0.3, v0 + 0.05), 0.07); beam(at(u, top + 1, tiers + 0.62), at(u, P(4)[1] - 0.08, P(4)[0]), 0.06); for (let k = 0; k < R; k++) beam(at(u, P(k)[1] - 0.1, P(k)[0]), at(u, P(k + 1)[1] - 0.1, P(k + 1)[0]), 0.07); }
      const m = Math.round(len / 3), C = T.canopy.map(col); for (let i = 0; i < m; i++) { const a = -e + (i * len) / m, b = -e + ((i + 1) * len) / m, c = C[Math.floor(i / 2) % 2], und = c.clone().multiplyScalar(0.55); for (let k = 0; k < R; k++) { const [v0, y0] = P(k), [v1, y1] = P(k + 1), o = V(0, v0 - v1, f * (y1 - y0) * 1).normalize(); if (o.y < 0) o.negate(); this.quad(Pn, at(a, y0, v0), at(b, y0, v0), at(b, y1, v1), at(a, y1, v1), c, null, o); this.quad(Pn, at(a, y0 - 0.06, v0), at(b, y0 - 0.06, v0), at(b, y1 - 0.06, v1), at(a, y1 - 0.06, v1), und, null, o.clone().negate()); } }
      { const [v, y] = P(R); this.box(Pn, x, y - 0.32, z + f * v, len, 0.36, 0.07, 0, C[1]); }
    }
    // pennants on a line along the front
    const flagC = T.flags.slice(0, 5).map(col), nf = flagC.length, step = 0.62, hy = roof ? top + 3.7 : 2.6, n = Math.floor(len / step), hang = (u) => hy - 0.55 * Math.sin((((u + e) / 9) % 1) * Math.PI);
    if (!roof) for (let u = -e; u <= e + 0.01; u += 9) beam(at(u, 0, -0.4), at(u, hy + 0.05, -0.4), 0.04);
    for (let k = 0; k < n; k++) { const u = -e + k * step, a = at(u, hang(u), roof ? -1.24 : -0.4), b = at(u + step, hang(u + step), roof ? -1.24 : -0.4), l = a.clone().lerp(b, 0.08), r = a.clone().lerp(b, 0.92), c = l.clone().lerp(r, 0.5).add(V(0, -0.5, 0.06 * Math.sin(k * 1.7))); this.tri(Pn, l, r, c, flagC[k % nf]); this.tri(Pn, l, c, r, flagC[k % nf]); }
    this.solid(x - len / 2, x + len / 2, z + f * tiers / 2 - tiers / 2, z + f * tiers / 2 + tiers / 2, tiers * RISE); // (one solid block)
    this.seated(x, z, len, f, tiers, floor, (u) => clear(u, 0.85));
  }
  // who sits there: a row of numbers each (kern/sited.h fans): where their feet are, which way they face, how tall (m), where they are in the movement and how fast they go through it, what they wear: shirt, trousers, skin, hair
  seated(x, z, len, f, tiers, floor, clear) {
    const r = this.rnd, of = (L) => L[Math.floor(r() * L.length)], T = this.T, team = [...T.flags, 0xf4f4f4, 0x1a1a1e], plain = [0xe9e7e2, 0x1d2a44, 0x7d8188, 0x2f5c9a, 0xa3262a, 0x9fb4c9, 0x3c5a3a, 0xdfe3ea, 0x111214, 0x41657e], legs = [0x23314d, 0x1a1b1e, 0x3b3e45, 0x2e3a5a, 0x5d6268, 0x3a5070], skin = [0xf1c8a8, 0xe0ac86, 0xc68a62, 0xa36a45, 0x7d4c2e, 0x5a3520], hair = [0x16110e, 0x2c1d14, 0x4a3020, 0x8c6a3e, 0xb89a68, 0x9a9a9a];
    const n = Math.max(1, Math.round(len / 22)); for (let b = 0; b < n; b++) { const L = []; for (let t = 0; t < tiers; t++) for (let u = -len / 2 + 0.6; u < len / 2 - 0.5; u += 0.62) { if (Math.min(n - 1, Math.floor(((u + len / 2) / len) * n)) !== b || !clear(u) || r() < 0.24) continue; const p = this.W(V(x + u + (r() - 0.5) * 0.16, floor(t), z + f * (t + 0.6))); L.push(p.x, p.y, p.z, (f > 0 ? Math.PI : 0) + (r() - 0.5) * 0.5, 1.55 + r() * 0.32, r() * 40, 0.8 + r() * 0.45, r() < 0.55 ? of(team) : of(plain), of(legs), of(skin), r() < 0.3 ? of(team) : of(hair)); } this.fans.push(L); } // (hair in a team's colour: a cap)
  }
  // a floodlight tower at (x, z) aimed at `at` (park frame, default the centre), and its pool of light on the ground
  tower(x, z, f, at = V(0, 0, 0)) {
    const Pn = this.G.paint, L = this.G.lamp, h = 19, toC = V(at.x - x, 0, at.z - z).normalize(), side = V(-toC.z, 0, toC.x);
    this.cyl(Pn, x, 0, z, 0.35, 0.22, h, 8, col(0x8a9096), false);
    const c = V(x, h, z), w = 4.2, hh = 2.4, tilt = 0.35, fw = toC.clone().multiplyScalar(Math.cos(tilt)).add(V(0, -Math.sin(tilt), 0));
    const up = fw.clone().cross(side).normalize().multiplyScalar(-1); // the head's up, tilted back
    const P = (a, b, d = 0) => c.clone().addScaledVector(side, a).addScaledVector(up, b).addScaledVector(fw, d);
    this.quad(Pn, P(w / 2, -hh / 2, -0.3), P(-w / 2, -hh / 2, -0.3), P(-w / 2, hh / 2, -0.3), P(w / 2, hh / 2, -0.3), col(0x3a3e44), null, fw.clone().negate());
    for (const [a, b, d, e] of [[-w / 2, -hh / 2, w / 2, -hh / 2], [w / 2, hh / 2, -w / 2, hh / 2]]) this.quad(Pn, P(a, b, -0.3), P(d, e, -0.3), P(d, e, 0), P(a, b, 0), col(0x3a3e44), null, up.clone().multiplyScalar(b > 0 ? 1 : -1));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      const a = -w / 2 + 0.25 + i * 1.3, b = -hh / 2 + 0.2 + j * 1.1;
      this.quad(L, P(a, b, 0.02), P(a + 1.1, b, 0.02), P(a + 1.1, b + 0.95, 0.02), P(a, b + 0.95, 0.02), col(0xffffff), null, fw);
    }
    // its pool of light on the ground (night)
    const g = c.clone().addScaledVector(toC, 34).setY(0.15), R = 30, Pl = this.G.pool, wh = col(0xffffff);
    const q = [V(g.x - R, 0.15, g.z - R), V(g.x + R, 0.15, g.z - R), V(g.x + R, 0.15, g.z + R), V(g.x - R, 0.15, g.z + R)], uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const [i, j, k] of [[0, 2, 1], [0, 3, 2]]) for (const m of [i, j, k]) { Pl.p.push(q[m].x, q[m].y, q[m].z); Pl.n.push(0, 1, 0); Pl.c.push(wh.r, wh.g, wh.b); Pl.u.push(...uv[m]); }
  }
  // a palm tree (tropical parks), leaning a little
  palm(p, h = 9) {
    const Pn = this.G.paint, r = this.rnd, lean = V((r() - 0.5) * 1.6, h, (r() - 0.5) * 1.6), top = p.clone().add(lean);
    const trunk = col(0x8a6a48), leaf = [0x2f7a2a, 0x3a8c30, 0x276a24].map(col);
    const mid = p.clone().lerp(top, 0.5).add(V(lean.x * 0.15, 0, lean.z * 0.15));
    this.tube(Pn, p, mid, 0.32, 0.26, 6, trunk, false); this.tube(Pn, mid, top, 0.26, 0.2, 6, trunk, false);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + r() * 0.4, d = V(Math.cos(a), 0, Math.sin(a)), s = V(-d.z, 0, d.x), L = 3.4 + r() * 1.2;
      const tip = top.clone().addScaledVector(d, L).add(V(0, -1.6 - r(), 0)), m = top.clone().addScaledVector(d, L * 0.5).add(V(0, 0.35, 0));
      const c = leaf[i % 3];
      for (const [a0, a1] of [[top, m], [m, tip]]) { const wv = a0 === top ? 0.7 : 0.5; this.tri(Pn, a0, a1, a1.clone().addScaledVector(s, wv), c); this.tri(Pn, a0, a1.clone().addScaledVector(s, -wv), a1, c); this.tri(Pn, a0, a1.clone().addScaledVector(s, wv), a1, c); this.tri(Pn, a0, a1, a1.clone().addScaledVector(s, -wv), c); }
    }
    this.cyl(Pn, top.x, top.y - 0.6, top.z, 0.28, 0.3, 0.5, 6, col(0x6a5030)); // coconuts and frond bases
  }

  // the park as it is kept: { mesh: { material: shape }, coll: every triangle you can drive on (CollisionMesh.raw's 20 numbers each), boosts }
  model() { const mesh = {}; for (const k in this.G) if (this.G[k].tris) { const g = this.G[k].geometry(); if (!['earth', 'sign', 'pool'].includes(k)) g.deleteAttribute('uv'); /* (paint has no picture) */ mesh[k] = weld(g); } return { mesh, coll: Float32Array.from(this.cm.raw), boosts: this.boosts, ...(this.fans.length ? { fans: Float32Array.from(this.fans.flat()), blocks: this.fans.map((L) => L.length / 11) } : {}) }; }
}
