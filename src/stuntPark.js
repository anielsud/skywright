// Stunt parks: a stunt-driving arena on a levelled pad, at every real location (loc.stunts): kicker ramps, a
// loop-the-loop, a banked turn, a wall-ride bowl or half-pipe, a jump across a gap between two mesas (rock, shipping
// containers, timber or lava), whoops, berms, boost pads, a start arch, barriers, flags, grandstands with a crowd and
// floodlights. Cars (and bikes) start at the arch.
//
// Data-driven: a park is a layout (where everything goes along the track: LAYOUTS) plus a placement (loc.stunts: a
// fixed spot, or a search area the site is found in from the real terrain, water and building data, stuntSite.js)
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
import { clamp, smoothstep, mulberry32 } from './noise.js';
import { Site, THEMES, V, Y, col, stuntMaterials } from './stuntKit.js';
import { findSite } from './stuntSite.js';
import { EvelJump, planEvel } from './evelJump.js';
import { COMMIT } from './version.js';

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

// The searched site (findSite) is the same every time at a place (a fixed seed and the place's own data), but the search
// takes 0.1-0.3 s of every flight's start. So: the deploy works it out for every place (tools/bake/boot.py ->
// assets/boot/stunts.json, used only for that same build, COMMIT), and a site found here is kept for the visit.
const SITES = new Map(), siteStats = { baked: 0, kept: 0, found: 0 }; // (siteStats: for tools/test/startbakes.js)
let bakedSites = null;
if (COMMIT !== 'dev') fetch(new URL('../assets/boot/stunts.json', import.meta.url)).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.key === COMMIT) bakedSites = j.sites; }).catch(() => {});
const copySite = (r) => r && { ...r, why: r.why && { ...r.why } };
function siteFor(w, cfg, L) {
  const id = w.loc.id;
  if (!SITES.has(id)) {
    const b = bakedSites?.[id];
    if (b !== undefined) { SITES.set(id, b); siteStats.baked++; } else { SITES.set(id, findSite(w, cfg, L)); siteStats.found++; return copySite(SITES.get(id)); }
  } else siteStats.kept++;
  return copySite(SITES.get(id));
}
export { siteStats };
// Every place's searched site, for the bake (and tools/test/startbakes.js): the real data loaded as the World would
// (at Low: the search reads heights, the landcover map and the 2048 px imagery copy, the same on every tier).
export async function bakeStuntSites(locs) {
  const { loadReal } = await import('./realworld.js'), out = {};
  for (const loc of Object.values(locs)) {
    const cfg = loc?.stunts; if (!cfg || cfg.atJump || cfg.x != null) continue;
    const D = await loadReal(loc, 'low');
    out[loc.id] = findSite({ loc, real: D, height: (x, z) => loc.height(null, x, z), size: loc.core || 22000, waterLevel: loc.water }, cfg, layoutOf(cfg));
  }
  return out;
}

// Where a location's stunt sites go and the ground they level. Runs before the terrain is built (World constructor).
export function planStunts(w, cfg) {
  const t0 = performance.now(), L = layoutOf(cfg);
  const evel = cfg.evel ? planEvel(w, cfg.evel) : null;
  if (cfg.evel && !evel) console.warn('[stunts] no gap found for the canyon jump');
  let site;
  if (evel && cfg.atJump) { // one daredevil area: the park right behind the jump's run-up, its straight 1 in line with it, so the
    // track runs on through a fork at the east turn, down a link lane, onto the run-up (the park frame turned like the jump's)
    const xe = evel.runStart - LINK - L.XS, { dx, dz } = evel;
    site = { x: evel.x + xe * dx + RT * dz, z: evel.z + xe * dz - RT * dx, yaw: evel.yaw, link: LINK, atJump: true };
  } else site = cfg.x != null ? { x: cfg.x, z: cfg.z, yaw: cfg.yaw || 0, fixed: true } : siteFor(w, cfg, L);
  if (!site) { console.warn(`[stunts] no flat, clear site for the stunt park at ${w.loc.id}`); return null; }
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
    this.plan = plan; this.mats = stuntMaterials(plan.theme);
    this.park = new StuntPark(world, plan, this.mats);
    this.evel = plan.evel ? new EvelJump(world, plan.evel, this.mats) : null;
    this.sites = [this.park, this.evel].filter(Boolean);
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
  drive(ac, dt) { let out = null; for (const s of this.sites) { const m = s.drive(ac, dt); if (m) out = out ? out.concat(m) : m; } return out; }
  // which feature a vehicle is at, for analytics (main.js part_lost): { feature, x, z } in the site's own frame, or null
  where(ac) { for (const s of this.sites) { const w = s.where?.(ac); if (w) return w; } return null; }
  dispose() {
    for (const s of this.sites) s.dispose();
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
    this.loopInfo = { ...loop, guide: F, frames: F.slice(loop.lead), i: null }; this.gapAt = gapAt; this.jumpAim = jumpAim;
    this.buildMeshes(world, mats, 'stuntPark', this.pad(plan.theme));
    // the island's own palms (flora.js: textured fronds, ringed trunks, wind sway, LODs, impostors far away), placed as
    // fixed trees round the park: they match the forest behind and cost one instance each instead of park geometry
    if (world.flora?.kinds?.palm) world.flora.addTrees(trees.map(([x, z, h]) => { const p = this.W(V(x, 0, z)); return { x: p.x, z: p.z, kind: 'palm', scale: h / 12 }; }));
    // start: at the arch, in the right-hand lane, facing the first kicker; online, the others line up behind in alternate lanes
    const back = this.Wd(V(-1, 0, 0)), side = this.Wd(V(0, 0, 1)), pos = this.W(V(-this.XS + this.L.start, 0, RT + LANE));
    this.start = { id: 'park', pos, heading: this.heading(1), lane: LANE, at: (slot) => pos.clone().addScaledVector(back, 9 * slot).addScaledVector(side, slot % 2 ? -2 * LANE : 0) };
    this.st = { air: 0, upside: false };
    this.stats.buildMs = Math.round(performance.now() - t0);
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
  drive(ac, dt) {
    if (!ac.isCar || ac.dead || !this.inside(ac.x.x, ac.x.z, 20)) { this.st.air = 0; return null; }
    const st = this.st, msgs = [], up = ac.up || Y;
    const fwd = V(0, 0, -1).applyQuaternion(ac.q);
    this.rimCatch(ac, dt); this.bankCatch(ac, dt);
    if (ac.onGround) {
      this.boostPads(ac, dt, fwd, msgs);
      this.guide(ac, dt); this.bowlGuide(ac, dt); this.bankGuide(ac, dt);
      if (st.air > 1.0) msgs.push({ toast: `BIG AIR! ${st.air.toFixed(1)} s`, good: true });
      st.air = 0;
      if (up.y < -0.6 && ac.stuntUp) st.upside = true; // on the wheels, upside down: in the loop
      if (st.upside && up.y > 0.8) { st.upside = false; msgs.push({ center: 'LOOP THE LOOP!' }); }
    } else { st.air += dt; if (st.air > 3) st.upside = false; this.jumpGuide(ac, dt); if (ac.isBike) this.bikeAir(ac, dt); }
    this.loopTrack(ac, dt, msgs);
    return msgs.length ? msgs : null;
  }
  // ---- analytics ----
  // One loop_attempt per go at the loop (main.js sends { track } messages to PostHog): how far round it got (progress
  // 0-1 along the deck), the speeds in, over the top and at the slowest, the g, time off the deck, and how it ended:
  // made (reached the exit), fell_off (wheels off the deck for 0.5 s: too slow over the top, or bounced off), rolled_back,
  // left_deck (off the side), destroyed, timeout
  loopTrack(ac, dt, msgs) {
    const L = this.loopInfo, n = L.guide.length, on = ac.onGround && L.i != null && L.i >= L.lead, spd = ac.v.length();
    let A = this.la;
    if (!A) {
      if (on && L.i < L.topI - 30 && this.Ld(ac.v).dot(L.guide[L.i].t) > 2) this.la = { t: 0, entry: spd, maxI: L.i, top: null, min: spd, maxG: Math.abs(ac.g), air: 0, airT: 0, lost: ac.stats.partsLost, pen: ac.diag.deepPens, ups: 0 };
      return;
    }
    A.t += dt; A.maxG = Math.max(A.maxG, Math.abs(ac.g));
    if (on) { A.maxI = Math.max(A.maxI, L.i); A.min = Math.min(A.min, spd); if (A.top == null && L.i >= L.topI) A.top = spd; }
    if (!ac.onGround) { A.air += dt; A.airT += dt; } else A.air = 0;
    const out = ac.dead ? 'destroyed' : A.maxI >= n - 4 ? 'made' : A.air > 0.5 ? 'fell_off' : on && L.i < A.maxI - 10 ? 'rolled_back'
      : ac.onGround && L.i == null ? 'left_deck' : A.t > 12 ? 'timeout' : null;
    if (!out) return;
    this.la = null;
    const kmh = (v) => (v == null ? null : Math.round(v * 3.6));
    msgs.push({ track: { event: 'loop_attempt', props: {
      outcome: out, progress: +((A.maxI - L.lead) / (n - 1 - L.lead)).toFixed(2), entry_kmh: kmh(A.entry), top_kmh: kmh(A.top), min_kmh: kmh(A.min), exit_kmh: kmh(spd),
      max_g: +A.maxG.toFixed(1), air_s: +A.airT.toFixed(2), seconds: +A.t.toFixed(1), parts_lost: ac.stats.partsLost - A.lost, deep_pens: ac.diag.deepPens - A.pen,
      up_y: +(ac.up?.y ?? 1).toFixed(2),
    } } });
  }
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
  // Over the mesa jump's gap: the flight is nudged (a little: 6 m/s^2) to come down on the middle of the landing ramp,
  // whatever came off the lip (a light, quick bike flies higher and further than a buggy)
  jumpGuide(ac, dt) {
    const J = this.jumpAim, lp = this.Lp(ac.x), vl = this.Ld(ac.v);
    if (lp.x > J.x0 || lp.x < J.x1 || Math.abs(lp.z + RT) > 12 || vl.x > -5) return;
    const D = vl.y * vl.y + 2 * 9.81 * (lp.y - J.y); if (D <= 0) return;
    const t = (vl.y + Math.sqrt(D)) / 9.81; if (t < 0.12) return;
    const dvx = (J.x - lp.x) / t - vl.x, dvz = (-RT - lp.z) / t - vl.z, m = Math.hypot(dvx, dvz), k = Math.min(1, (6 * dt) / (m || 1));
    ac.v.add(this.Wd(V(dvx * k, 0, dvz * k)));
  }
  // A bike off a kicker or the mesa: held level and pointed a touch above its flight path (back wheel first), so it
  // doesn't flip over the bars when the front leaves the lip before the back (bike.js levels it too, more gently)
  bikeAir(ac, dt) {
    const vh = Math.hypot(ac.v.x, ac.v.z); if (vh < 4 || ac.up.y < 0) return;
    const pitch = Math.max(-0.5, Math.min(0.5, Math.atan2(ac.v.y, vh) * 0.5)) + 0.05, f = V(ac.v.x / vh * Math.cos(pitch), Math.sin(pitch), ac.v.z / vh * Math.cos(pitch));
    const up = Y.clone().addScaledVector(f, -f.y).normalize(), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.clone().cross(up), up, f.clone().negate()));
    ac.q.slerp(q, Math.min(1, 5 * dt)).normalize(); ac.w.multiplyScalar(Math.max(0, 1 - 8 * dt));
  }
  // The loop's side rails steer you: on its deck the car is held to the middle and pointed along it (a kid can't steer
  // upside down, and the loop steps a lane sideways). Only sideways and yaw: whether you make it over the top is up to
  // your speed.
  guide(ac, dt) {
    const L = this.loopInfo, F = L.guide, lp = this.Lp(ac.x), x = lp.x, y = lp.y, z = lp.z;
    let bi = -1, bd = 49; // (within 7 m: the lead-in catches you anywhere across the track)
    const i0 = L.i == null ? 0 : Math.max(0, L.i - 8), i1 = L.i == null ? F.length : Math.min(F.length, L.i + 9);
    for (let i = i0; i < i1; i++) { const p = F[i].p, d = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    L.i = bi < 0 ? null : bi;
    if (bi < 2 || bi > F.length - 3 || (!ac.stuntUp && bi >= L.lead)) return; // (on the deck: only with the wheels on it)
    if (bi < L.lead && ac.v.dot(this.Wd(F[bi].t)) < 8) return; // the lead-in only pulls you in when you're going for it
    // like a slot car: turn the car and its velocity together about the deck's normal towards the deck's direction, and
    // ease it back to the middle (no tyre slip, so the tyres don't fight it)
    const f = F[bi], e = (x - f.p.x) * f.b.x + (y - f.p.y) * f.b.y + (z - f.p.z) * f.b.z;
    const fwd = this.Ld(V(0, 0, -1).applyQuaternion(ac.q)), err = Math.asin(clamp(fwd.clone().cross(f.t).dot(f.n), -1, 1));
    const turn = new THREE.Quaternion().setFromAxisAngle(this.Wd(f.n), err * Math.min(1, 10 * dt));
    ac.q.premultiply(turn).normalize(); ac.v.applyQuaternion(turn);
    ac.x.addScaledVector(this.Wd(f.b), -e * Math.min(1, 5 * dt));
  }
  // The catch fence along the bowl's lip: whatever comes up the wall too fast (a motorbike flat out rides right up to
  // the lip, and the wall is lowered under you at the exit) loses its speed outwards and upwards there instead of
  // flying over the top. Every mode: it's a fence. Only for what came in from the bowl's side of it.
  rimCatch(ac, dt) {
    const B = this.bowlInfo, lp = this.Lp(ac.x), x = lp.x + this.XS, z = lp.z, r = Math.hypot(x, z), d = r - RT; // (d: out from the lane's middle)
    if (x > 1 || d < -TW - 2) { ac.bowlIn = false; return; }
    if (d < B.rimA - 3) ac.bowlIn = true;
    if (!ac.bowlIn) return;
    const psi = Math.atan2(z, x), s = clamp((psi < 0 ? -Math.PI / 2 - psi : 1.5 * Math.PI - psi) * RT, 0, B.L), lip = B.env(s) * B.rimY;
    // Arcade and Pilot: no faster than the banking here can carry you round (the wall is lowered towards the exit, and
    // what's left of it can't hold a motorbike flat out): eased off like a rider braking for the bend
    if (ac.R.assist > 0 && ac.onGround && d > -TW) {
      const e = B.env(s), vmax = Math.sqrt((RT + 5) * 9.81 * (e * 1.73 + 1)), v = ac.v.length(); // (banked at 60 degrees, half way up: plus the tyres' grip)
      if (v > vmax) ac.v.multiplyScalar(Math.max(vmax, v - 14 * dt) / v);
    }
    if (lp.y > lip + 5) return; // (over the fence)
    const k = smoothstep(B.rimA - 1, B.rimA, d); if (k <= 0) return; // (riding the wall below the lip: left alone)
    const rad = this.Wd(V(x / r, 0, z / r)), vr = ac.v.dot(rad), f = k >= 1 ? 1 : Math.min(1, k * 12 * dt);
    const back = lp.y > lip + 0.3 && d > B.rimA - 0.6 ? -3 : 0; // (up on the rim's top: back in over the lip, not along it)
    if (vr > back) ac.v.addScaledVector(rad, (back - vr) * f);
    if (ac.v.y > 0 && lp.y > lip + 0.5 && d > B.rimA - 0.4) ac.v.y *= 1 - f; // (no climbing up the barrier, or on over the lowered lip)
    if (d > B.rimA) ac.x.addScaledVector(rad, B.rimA - d); // (held at the fence)
  }
  // Where a car is on the east turn (park x, z): along it (s, from the end of straight 1), out from the lane's middle (d),
  // the outward and the forward directions (site frame)
  bankAt(x, z) {
    const cx = x - this.XS, r = Math.hypot(cx, z), psi = Math.atan2(z, cx);
    return { cx, r, d: r - RT, s: (Math.PI / 2 - psi) * RT, rad: V(cx / r, 0, z / r), t: V(z / r, 0, -cx / r) };
  }
  // The barrier on top of the east turn's berm, as a catch fence (every mode): what comes up the bank too fast loses its
  // speed outwards and upwards at the top instead of flying over it. Only for what is riding the turn (not the link lane
  // to the canyon jump, which runs on straight from its start).
  bankCatch(ac, dt) {
    const B = this.bankInfo, lp = this.Lp(ac.x), k0 = this.bankAt(lp.x, lp.z), { d, s } = k0;
    if (k0.cx < -1 || s > B.L + 2 || d < -TW - 3 || d > TW + 6) { ac.bankIn = false; return; }
    if (s >= B.f0 && d < TW - 2) ac.bankIn = true;
    if (!ac.bankIn || s < B.f0) return;
    const top = B.top(clamp(s, 0, B.L)), edge = TW - 0.3; // (the vehicle's middle stops short of the barrier)
    if (lp.y > top + 5) return; // (over it: too late)
    const k = smoothstep(edge - 1.5, edge, d); if (k <= 0) return;
    const rad = this.Wd(k0.rad), vr = ac.v.dot(rad), f = k >= 1 ? 1 : Math.min(1, k * 12 * dt);
    if (vr > 0) ac.v.addScaledVector(rad, -vr * f);
    if (ac.v.y > 0 && lp.y > top - 0.5) ac.v.y *= 1 - f; // (no riding up off the top)
    if (d > edge) ac.x.addScaledVector(rad, edge - d);
  }
  // Arcade and Pilot: round the east turn for you. Off the loop flat out with little steering, nothing gets round a 30 m
  // bend by steering alone (the tyres' grip, the steering's speed limit), so like the bowl: the car is turned to run
  // round it, at a line up the bank that suits its speed, no faster than the bank and the tyres could carry it (eased off
  // like a rider braking for the bend). Where the track forks to the canyon jump, holding the steering towards the jump
  // (right) takes the link lane instead.
  bankGuide(ac, dt) {
    if (!(ac.R.assist > 0)) return;
    const B = this.bankInfo, lp = this.Lp(ac.x), k0 = this.bankAt(lp.x, lp.z), { d, s, r } = k0;
    const fwd = this.Ld(V(0, 0, -1).applyQuaternion(ac.q));
    if (this.link) { // the fork: a held steer towards the jump (from the end of the straight on) picks the link lane
      const fork = k0.cx > -12 && s < B.f0 && Math.abs(lp.z - RT) < TW + 2 && fwd.x > 0.5;
      if (!fork) { if (k0.cx < -12 || s >= B.f0 + 8) ac.forkJump = false; ac.forkHold = 0; }
      else { ac.forkHold = ac.ctl.roll > 0.3 ? (ac.forkHold || 0) + dt : 0; if (ac.forkHold > 0.2) ac.forkJump = true; }
      if (ac.forkJump) return;
    }
    if (k0.cx < 0 || s > B.L || d < -TW - 2 || d > TW + 2) return;
    const nW = ac.stuntUp || Y, n = this.Ld(nW), t = k0.t.clone();
    if (fwd.dot(t) < 0.3) return; // (not going round it, or the wrong way)
    const v = ac.v.length(), bank = B.bank(s), mu = 1.0;
    // no faster than the bank and the tyres can carry you round
    const tb = Math.tan(bank), vmax = Math.sqrt(r * 9.81 * (tb + mu) / Math.max(0.2, 1 - mu * tb));
    if (v > vmax) ac.v.multiplyScalar(Math.max(vmax, v - 14 * dt) / v);
    // aim along the bend, towards a line up the bank that suits the speed (slow: low down, fast: higher up), and come
    // back down to the middle for the exit
    // (the bend goes on to the very end: easing off the turn early sends you straight up the bank as it flattens out)
    const late = smoothstep(B.L - 50, B.L - 30, s), dT = clamp((v - 14) / 4, -2, 3) * (1 - late), end = 1 - smoothstep(B.L - 3, B.L, s);
    t.addScaledVector(k0.rad, -clamp((d - dT) * 0.12, -0.3, 0.3));
    t.addScaledVector(n, -t.dot(n)).normalize();
    // (a bike also gets the bend's own turn rate here: bike.js keeps its yaw rate to its steering, and nobody steers)
    const ff = ac.isBike ? (v / r) * end * dt : 0;
    const err = Math.asin(clamp(fwd.clone().cross(t).dot(n), -1, 1)), turn = new THREE.Quaternion().setFromAxisAngle(nW, err * Math.min(1, 4 * dt * ac.R.assist / 0.45) + ff);
    ac.q.premultiply(turn).normalize(); ac.v.applyQuaternion(turn);
    // held on the bank as it rises under you (no taking off from it like a kicker)
    const vn = ac.v.dot(nW); if (vn > 0) ac.v.addScaledVector(nW, -vn * Math.min(1, 10 * dt));
    // the velocity too: turned to run along the car (no sliding wide off the bank)
    const fw = V(0, 0, -1).applyQuaternion(ac.q), vf = ac.v.dot(fw), side = ac.v.clone().addScaledVector(fw, -vf).addScaledVector(nW, -ac.v.dot(nW));
    ac.v.addScaledVector(side, -Math.min(1, 6 * dt));
    // and turning at the rate the bend needs (cars: bike.js keeps its own yaw rate)
    if (!ac.isBike) {
      const qi = ac.q.clone().invert(), wn = ac.w.clone().applyQuaternion(ac.q).dot(nW), want = (vf / r) * end; ac.w.add(nW.clone().multiplyScalar((want - wn) * Math.min(1, 6 * dt)).applyQuaternion(qi));
      // and kept flat on the bank (no rolling over sideways, tall trucks!)
      const up = V(0, 1, 0).applyQuaternion(ac.q), rollErr = Math.asin(clamp(up.clone().cross(nW).dot(fw), -1, 1));
      ac.q.premultiply(new THREE.Quaternion().setFromAxisAngle(fw, rollErr * Math.min(1, 5 * dt))).normalize();
      ac.w.z *= Math.max(0, 1 - 5 * dt);
    }
  }
  // Arcade and Pilot: on the bowl's wall the car is turned to run round it (the bowl is a 180-degree turn you'd have
  // to steer hard into at full speed; kids hit it flat out). How high you ride is still your speed.
  bowlGuide(ac, dt) {
    if (!(ac.R.assist > 0) || !ac.stuntUp || ac.stuntUp.y > 0.97) return;
    const lp = this.Lp(ac.x), x = lp.x + this.XS, z = lp.z, r = Math.hypot(x, z);
    if (x > 0 || r < RT || r > RT + 16) return;
    const nW = ac.stuntUp, n = this.Ld(nW), t = V(z / r, 0, -x / r), psi = Math.atan2(z, x); // (round from psi = -pi/2 via pi to pi/2)
    const out = z > 0 && psi < Math.PI ? smoothstep(1.4, 0.3, psi - Math.PI / 2) : 0; // coming up to the exit: back down off the wall
    // ride the wall where the banking suits your speed (slow: low down, flat out: high up), and come down for the exit
    const bank = Math.acos(clamp(n.y, -1, 1)), eq = Math.atan(ac.v.lengthSq() / (r * 9.81));
    t.addScaledVector(V(-x / r, 0, -z / r), clamp((bank - eq) * 0.8, -0.3, 0.4) * (1 - out) + 0.6 * out * clamp((r - RT - 1) / 6, 0, 1));
    t.addScaledVector(n, -t.dot(n)).normalize();
    const fwd = this.Ld(V(0, 0, -1).applyQuaternion(ac.q));
    if (fwd.dot(t) < 0.3) return; // (not going round it)
    const err = Math.asin(clamp(fwd.clone().cross(t).dot(n), -1, 1)), turn = new THREE.Quaternion().setFromAxisAngle(nW, err * Math.min(1, 4 * dt * ac.R.assist / 0.45));
    ac.q.premultiply(turn).normalize(); ac.v.applyQuaternion(turn);
    // turning at the rate the bend needs (and not at all as you leave it: no slide off sideways at the exit)
    // (the bend goes on to the end of the bowl: easing off the turn early sends a fast car straight up the lowered wall
    // and over its lip, so only let go in the last few degrees)
    const late = z > 0 && psi < Math.PI ? smoothstep(0.3, 0.05, psi - Math.PI / 2) : 0;
    const qi = ac.q.clone().invert(), wn = ac.w.clone().applyQuaternion(ac.q).dot(nW), want = (ac.v.length() / r) * (1 - late);
    ac.w.add(nW.clone().multiplyScalar((want - wn) * Math.min(1, 6 * dt)).applyQuaternion(qi));
    // and it keeps you flat on the wall (no tipping over sideways, tall trucks!), coming level with it as it flattens out
    const up = V(0, 1, 0).applyQuaternion(ac.q), f2 = V(0, 0, -1).applyQuaternion(ac.q), rollErr = Math.asin(clamp(up.clone().cross(nW).dot(f2), -1, 1));
    ac.q.premultiply(new THREE.Quaternion().setFromAxisAngle(f2, rollErr * Math.min(1, 5 * dt))).normalize();
    ac.w.z *= Math.max(0, 1 - 5 * dt);
  }
}
