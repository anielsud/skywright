// Stunt parks: a stunt-driving arena on a levelled pad, at every real location (loc.stunts): kicker ramps, a
// loop-the-loop, a banked turn, a wall-ride bowl or half-pipe, a jump across a gap between two mesas (rock, shipping
// containers, timber or lava), whoops, berms, boost pads, a start arch, barriers, flags, grandstands with a crowd and
// floodlights. Cars (and bikes) start at the arch.
//
// Data-driven: a park is a layout (where everything goes along the track: LAYOUTS) plus a placement (sites.js: its
// spot, pinned)
// plus a theme (its look). What stands on the pad is a stored model, built by tools/models/parks/stunt.mjs from both of those (after a
// change to a layout or a builder: tools/models/bake.mjs); the pad itself, coloured from the real ground, is made here. The materials.
// The Grand Canyon also has the daredevil canyon jump (evelJump.js); StuntParks holds a location's sites.
//
// Everything you can drive on is also a triangle in a site's CollisionMesh (collide.js): the flight model's wheel rays
// and hull points hit it (env.surfRay / env.surfPoint in main.js), so cars drive up ramps, round the loop upside down
// and along the bowl's wall, and planes land on, or crash into, the structures.
//
// Layout (park frame: metres from the pad centre, x along the park, z across it, y up from the pad; the frame is
// turned by the placement's yaw):
//   straight 1 (z = +RT, heading +x): start arch, kickers, (tabletop), boost, loop, rumble strip
//   east turn: banked (20 degrees)            straight 2 (z = -RT, heading -x): boost, mesa ramp, gap, landing, whoops
//   west turn: the bowl (wall ride)
import * as THREE from 'three';
import { smoothstep, mulberry32 } from './noise.js';
import { Site, THEMES, V, col, stuntMaterials } from './stuntKit.js';
import { STUNT_SITES } from './sites.js';
import { EvelJump, planEvel } from './evelJump.js';
import { ParksK, WAYS_IN, nums, ints } from './parksK.js';

export const RT = 30, TW = 7, LANE = 3.5; // turn radius, track half width, lane offset
const BANK = 26; // the east turn's banking (degrees)
export const LINK = 70; // where the park feeds the canyon jump: the link lane from the end of straight 1 to the run-up

// s: metres along a straight from its start. pad: the dirt pad's half size; flat: ground levelled this far beyond it,
// then blended back into the real terrain over `blend` (fill: never raised more than about this: no filling hollows)
export const LAYOUTS = {
  compact: { // fits an open lawn or a field: 190 m straights, four whoops
    XS: 95, pad: [146, 76], flat: 30, blend: 60, fill: 8, start: 30, arch: 26, archR: 17, // (the arch well clear of the bowl's exit, and wide: you come out of the bowl wide)
    kickers: [[40, 0.6, 16, 6.5], [58, 1.1, 19, 6.5]], tabletop: null, boost: 96, loop: 124, rumble: 172,
    jump: { boost: 6, mesa: 24, whoops: 122, n: 4 }, berms: [[1, 40, 120], [1, 174, 186], [2, 2, 22], [2, 112, 186]],
    flags: [-80, 80, 20], stands: [[-40, 1, 34], [62, 1, 30], [20, -1, 34]],
    towers: [[-80, 62], [85, 62], [-75, -62], [70, -62], [-140, 0], [140, 0]], // (the end ones well outside the bowl's fence and the banked turn's barrier: 45 m from the bends' centres)
  },
};

// ---- the levelled ground (World.rawHeight): one pad per site ----
export function padHeight(P, x, z, h) {
  const ex = x - P.x, ez = z - P.z, u = ex * P.c - ez * P.s, v = ex * P.s + ez * P.c;
  const dx = Math.max(0, Math.abs(u) - P.hx), dz = Math.max(0, Math.abs(v) - P.hz);
  if (dx >= P.blend || dz >= P.blend) return h;
  let k = 1 - smoothstep(0, P.blend, Math.hypot(dx, dz));
  if (P.fill) k *= 1 - smoothstep(P.fill, P.fill * 2, P.h - h); // (a canyon, a hollow or the sea below the pad is left alone)
  return h + (P.h - h) * k;
}
export function padsHeight(pads, x, z, h) { for (const P of pads) h = padHeight(P, x, z, h); return h; }
// is (x, z) inside one of the plan's closed-road rectangles?
export function inStuntCut(plan, x, z) {
  for (const R of plan?.cut || []) { const ex = x - R.x, ez = z - R.z; if (Math.abs(ex * R.c - ez * R.s) < R.hx && Math.abs(ex * R.s + ez * R.c) < R.hz) return true; }
  return false;
}

// a placement's layout: the named one, with the placement's own levelling
export const layoutOf = (cfg) => ({ ...LAYOUTS[cfg.layout || 'compact'], ...(cfg.flat != null ? { flat: cfg.flat, blend: cfg.blend } : {}), ...(cfg.fill != null ? { fill: cfg.fill } : {}) });

// Where a location's stunt sites go and the ground they level. Runs before the terrain is built (World constructor).
export function planStunts(w, cfg) {
  const t0 = performance.now(), L = layoutOf(cfg);
  const evel = cfg.evel ? planEvel(w) : null;
  if (cfg.evel && !evel) console.warn('[stunts] no gap pinned for the canyon jump (sites.js)');
  let site;
  if (evel && cfg.atJump) { // one daredevil area: the park right behind the jump's run-up, its straight 1 in line with it, so the
    // track runs on through a fork at the east turn, down a link lane, onto the run-up (the park frame turned like the jump's)
    const xe = evel.runStart - LINK - L.XS, { dx, dz } = evel;
    site = { x: evel.x + xe * dx + RT * dz, z: evel.z + xe * dz - RT * dx, yaw: evel.yaw, link: LINK, atJump: true };
  } else { const P = cfg.x != null ? cfg : STUNT_SITES[w.loc.id]; site = P && { x: P.x, z: P.z, yaw: P.yaw || 0, fixed: cfg.x != null }; } // (fixed: placed by hand, not found by tools/sites)
  if (!site) { console.warn(`[stunts] no site pinned for the stunt park at ${w.loc.id} (sites.js)`); return null; }
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
  let sum = 0, n = 0;
  for (let x = -L.pad[0]; x <= L.pad[0]; x += 24) for (let z = -L.pad[1]; z <= L.pad[1]; z += 24) { sum += w.height(site.x + (x * c + z * s), site.z + (-x * s + z * c)); n++; }
  const pad = { x: site.x, z: site.z, c, s, hx: L.pad[0] + L.flat, hz: L.pad[1] + L.flat, blend: L.blend, h: Math.round((site.atJump ? evel.hA : sum / n) * 10) / 10, fill: L.fill }; // (at the jump: level with its launch rim, so the link lane onto the run-up is flat)
  const plan = { cfg, layout: L, theme: THEMES[cfg.theme || 'canyon'], site, park: { x: site.x, z: site.z, yaw: site.yaw, h: pad.h, link: site.link || 0, linkDy: evel && site.link ? evel.hA - pad.h : 0 }, pads: [pad] };
  if (evel) { plan.evel = evel; plan.pads.push(...evel.pads); }
  // where a real road crossing a site is closed (realworld.js network: no road mesh, no traffic there): the park's pad,
  // its link lane, and the jump's run-up and run-out
  const rect = (x, z, yaw, hx, hz) => ({ x, z, c: Math.cos(yaw), s: Math.sin(yaw), hx, hz });
  plan.cut = [rect(site.x, site.z, site.yaw, L.pad[0] + 10 + (site.link ? LINK / 2 : 0), L.pad[1] + 10)];
  if (site.link) { const k = plan.cut[0]; k.x += (LINK / 2) * k.c; k.z -= (LINK / 2) * k.s; }
  if (evel) for (const P of evel.pads) plan.cut.push(rect(P.x, P.z, evel.yaw, P.hx, 25));
  plan.ms = Math.round(performance.now() - t0);
  return plan;
}

// A location's stunt sites (the park, and the canyon jump where there is one), with one set of materials.
export class StuntParks {
  constructor(world, plan) {
    const t0 = performance.now();
    this.plan = plan; this.mats = stuntMaterials(plan.theme); this.K = new ParksK(world);
    this.park = new StuntPark(world, plan, this.mats);
    this.evel = plan.evel ? new EvelJump(world, plan.evel, this.mats) : null;
    this.sites = [this.park, this.evel].filter(Boolean);
    for (const s of this.sites) this.K.site(s, (...a) => s.put(...a));
    this.start = this.park.start;
    this.stats = { tris: 0, collTris: 0, draws: 0 };
    for (const s of this.sites) for (const k of Object.keys(this.stats)) this.stats[k] += s.stats[k];
    this.stats.buildMs = Math.round(performance.now() - t0); this.stats.planMs = plan.ms;
  }
  // where a car starts: 'evel' at the canyon jump's run-up (where there is one), anything else at the park's arch
  startFor(start) { return (start === 'evel' && this.evel?.start) || this.park.start; }
  // (collision: each site's CollisionMesh is in World.surfs, which the flight model's wheel rays and hull points query)
  bare(x, z) { for (const s of this.sites) if (s.bare(x, z)) return true; return false; }
  update(dt, world, cam) {
    const night = world.night || (world.W?.dark ?? 0) > 0.55;
    if (night !== this.night) { this.night = night; this.mats.lamp.emissiveIntensity = night ? 7 : 0.4; this.mats.sign.emissiveIntensity = night ? 0.9 : 0.25; }
    for (const s of this.sites) s.update(night, cam, dt);
  }
  // a vehicle, dt on, through them (kern/parks.h): what's said of it, or null
  drive(ac, dt) { return this.K.drive(ac, dt, WAYS_IN.stunts); }
  // which feature a vehicle is at, for analytics (main.js part_lost): { feature, x, z } in the site's own frame, or null
  where(ac) { for (const s of this.sites) { const w = s.where?.(ac); if (w) return w; } return null; }
  dispose() {
    this.K.end(); for (const s of this.sites) s.dispose();
    for (const m of Object.values(this.mats)) { if (m.map && m.map !== this.mats.pool.map) m.map.dispose(); m.dispose(); }
  }
}

// Where the ground turns, the same for the model (tools/models/parks/stunt.mjs) and for what keeps a car on it below:
// the east turn, s metres round it: how steeply it is banked, and how high the top of its berm is (fork: the lane to the canyon jump leaves there)
export function bankOf(fork) {
  const L = Math.PI * RT, f0 = fork ? 30 : 0; // (a fork: the banking starts after it)
  const bank = (s) => (BANK * Math.PI / 180) * smoothstep(f0, f0 + 32, s) * (1 - smoothstep(L - 40, L, s)); // (banked up and down gently: a quick twist is a kicker, or drops away under you)
  return { L, f0, bank, top: (s) => 2 * TW * Math.tan(bank(s)) };
}
// the bowl: its wall's radius, how much of its height it has s metres round (lowered at its ends), and its lip, out from the lane's middle and up
export function bowlOf() {
  const L = Math.PI * RT, Rw = 9, a = (78 * Math.PI) / 180;
  return { L, Rw, env: (s) => smoothstep(0, 24, s) * (1 - smoothstep(L - 24, L, s)), rimA: 1 + Rw * Math.sin(a), rimY: Rw * (1 - Math.cos(a)) };
}

export class StuntPark extends Site {
  constructor(world, plan, mats) {
    const t0 = performance.now(), P = plan.park, M = `stunt.${plan.cfg.theme || 'canyon'}`;
    super(world, V(P.x, P.h, P.z), P.yaw, M);
    this.L = plan.layout; this.XS = this.L.XS; this.link = P.link; this.bankInfo = bankOf(!!P.link); this.bowlInfo = bowlOf();
    const { loop, guide, gapAt, jumpAim, trees } = this.model, at = (i) => V(guide[i], guide[i + 1], guide[i + 2]), F = Array.from({ length: guide.length / 12 }, (_, i) => ({ p: at(i * 12), t: at(i * 12 + 3), b: at(i * 12 + 6), n: at(i * 12 + 9) }));
    this.loopInfo = { ...loop, guide: F, frames: F.slice(loop.lead) }; this.gapAt = gapAt; this.jumpAim = jumpAim;
    this.buildMeshes(world, mats, 'stuntPark', this.pad(plan.theme));
    // the island's own palms (flora.js: textured fronds, ringed trunks, wind sway, LODs, impostors far away), placed as
    // fixed trees round the park: they match the forest behind and cost one instance each instead of park geometry
    if (world.flora?.kinds?.palm) world.flora.addTrees(trees.map(([x, z, h]) => { const p = this.W(V(x, 0, z)); return { x: p.x, z: p.z, kind: 'palm', scale: h / 12 }; }));
    // start: at the arch, in the right-hand lane, facing the first kicker; online, the others line up behind in alternate lanes
    const back = this.Wd(V(-1, 0, 0)), side = this.Wd(V(0, 0, 1)), pos = this.W(V(-this.XS + this.L.start, 0, RT + LANE));
    this.start = { id: 'park', pos, heading: this.heading(1), lane: LANE, at: (slot) => pos.clone().addScaledVector(back, 9 * slot).addScaledVector(side, slot % 2 ? -2 * LANE : 0) };
    this.stats.buildMs = Math.round(performance.now() - t0);
  }
  // what drives a car through it (kern/parks.h Stunt), its numbers in that struct's order
  put(E, P, O, B, nb, put) {
    const { XS, L, bankInfo: b, bowlInfo: w, jumpAim: J, loopInfo: g } = this;
    E.pkStunt(P, O, B, nb, put(nums(XS, L.pad[0], L.pad[1], (BANK * Math.PI) / 180, b.f0, w.rimA, w.rimY, J ? [J.x0, J.x1, J.x, J.y] : [0, 0, 0, 0], g.guide.map((f) => [f.p.toArray(), f.t.toArray(), f.b.toArray(), f.n.toArray()]))), put(ints(+!!this.link, +!!J, g.guide.length, g.lead, g.topI)));
  }
  inside(x, z, m = 0) { const [lx, lz] = this.local(x, z); return Math.abs(lx) < this.L.pad[0] + m && Math.abs(lz) < this.L.pad[1] + m; }
  bare(x, z) { return this.inside(x, z, 12); } // no trees or grass tufts on the pad

  // ---- the pad ----
  // a cleared lot (packed dirt, concrete, meadow or sand) with a ragged edge (a rounded rectangle, its rim
  // wobbled by noise), patchy, with darker worn ground along the track and the real ground's colour creeping in at the rim
  pad(T) {
    const XS = this.XS, [PX, PZ] = this.L.pad, dirt = col(T.pad[0]), dirtD = col(T.pad[1]), r = mulberry32(911), nz2 = this.w.noise, real = this.w.real, cc = new THREE.Color(), c = new THREE.Color();
    const step = 6, nx = Math.round((PX * 2) / step) + 1, nz = Math.round((PZ * 2) / step) + 1, n = nx * nz, at = new Int32Array(n).fill(-1), inn = new Uint8Array(n);
    const rim = (x, z) => (Math.abs(x) / PX) ** 5 + (Math.abs(z) / PZ) ** 5 - 0.12 * nz2.fbm(x / 40 + 3, z / 40, 3); // < 1 inside
    const pos = [], color = [], uv = [], idx = [];
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
      const x = -PX + i * step, z = -PZ + j * step, q = rim(x, z), grit = r(); if (q >= 1) continue; /* (none of its triangles is drawn) */
      const f = nz2.fbm(x / 70, z / 70 + 11, 4), worn = Math.max(1 - Math.abs(Math.abs(z) - RT) / 16, 0) * (Math.abs(x) < XS + 10 ? 1 : 0);
      if (real) { const p = this.W(V(x, 0, z)); real.color(p.x, p.z, cc); cc.convertSRGBToLinear(); } else cc.copy(dirtD);
      c.copy(dirt).multiplyScalar(0.9 + 0.22 * f + 0.05 * grit).lerp(dirtD, 0.35 * worn); cc.lerp(c, smoothstep(1, 0.55, q));
      inn[k] = 1; at[k] = pos.length / 3; pos.push(x, 0.03, z); color.push(cc.r, cc.g, cc.b); uv.push(x * 0.11, z * 0.11);
    }
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1; if (!inn[a] || !inn[e]) continue;
      if (inn[b]) idx.push(at[a], at[e], at[b]); if (inn[d]) idx.push(at[a], at[d], at[e]);
    }
    const g = new THREE.BufferGeometry(), nrm = new Float32Array(pos.length); for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    return g;
  }

  // ---- per frame ----
  // A car in the park: boost pads push it to their speed; tells about big air and loops. Returns messages for the HUD.
  where(ac) {
    if (!this.inside(ac.x.x, ac.x.z, 20)) return null;
    const lp = this.Lp(ac.x), L = this.loopInfo, at = { x: Math.round(lp.x), z: Math.round(lp.z), site: 'park' };
    let bi = -1, bd = 64; for (let i = 0; i < L.guide.length; i++) { const p = L.guide[i].p, d = (p.x - lp.x) ** 2 + (p.y - lp.y) ** 2 + (p.z - lp.z) ** 2; if (d < bd) { bd = d; bi = i; } }
    if (bi >= L.lead) return { ...at, feature: 'loop', loop_progress: +((bi - L.lead) / (L.guide.length - 1 - L.lead)).toFixed(2) };
    if (bi >= 0) return { ...at, feature: 'loop_entry' };
    const J = this.jumpAim; if (J && lp.x <= J.x0 + 10 && lp.x >= J.x1 - 10 && Math.abs(lp.z + RT) < 14) return { ...at, feature: 'mesa_jump' };
    const bx = lp.x + this.XS, r = Math.hypot(bx, lp.z); if (bx < 0 && r > RT - 2 && r < RT + 18) return { ...at, feature: 'bowl' };
    return { ...at, feature: lp.y > 0.6 ? 'ramp' : 'track' };
  }

}
