// Stunt parks: a stunt-driving arena on a levelled pad, at every real location (loc.stunts): kicker ramps, a loop-the-loop, a banked turn, a wall-ride bowl or half-pipe, a jump across a gap between two mesas
// (rock, shipping containers, timber or lava), whoops, berms, boost pads, a start arch, barriers, flags, grandstands with a crowd and floodlights; and at the Grand Canyon the daredevil canyon jump: a rocket
// strip, a launch ramp on the rim of a real side canyon, a landing ramp on the far one, a brake parachute (or, short of the boost, a rescue parachute).
//
// Made in C++ (kern/placeBuilt.h stunts): where each stands is pinned (kern/looks.h SITES), what stands there is a stored model (tools/models/parks/), the pad under it is made for it from the real ground's
// colours, all you can drive on is triangles there (env.surfRay / env.surfPoint), and what drives a vehicle through is kern/parks.h. Drawn by kern/sited.h. Here: the ground levelled for them, as the page's
// road builder and the tools ask it; where a car starts; which feature a vehicle is at.
import { smoothstep } from './noise.js';
import { ParksK, parkAt } from './parksK.js';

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

// Where a location's stunt park goes and the ground its sites level (kern/placeSites.h, which levels it). Runs before the terrain is built (World constructor).
export function planStunts(w) {
  const { E, p } = w.real, d = new Float64Array(E.memory.buffer, E.pdSites(p) >>> 0, 52), [there, x, z, yaw, link, nPads, nCuts] = d, rows = (at, n, of) => Array.from({ length: n }, (_, k) => Object.fromEntries(of.map((f, i) => [f, d[at + k * of.length + i]])));
  if (!there) { console.warn(`[stunts] no site pinned for the stunt park at ${w.loc.id} (kern/looks.h)`); return null; }
  const pads = rows(7, nPads, ['x', 'z', 'c', 's', 'hx', 'hz', 'h', 'blend', 'fill']).map(({ h, blend, fill, ...P }) => ({ ...P, blend, h, fill })), cut = rows(34, nCuts, ['x', 'z', 'c', 's', 'hx', 'hz']); // (the pads' fields in this order: tools/bake/network.mjs stamps the roads with their text)
  return { park: { x, z, yaw, h: pads[0].h, link }, pads, cut };
}

// A location's stunt sites, as they were built (the park, and the canyon jump where there is one). board: whose signs they show (assets/pictures/stunt-<board>.webp)
export class StuntParks {
  constructor(world) {
    const park = (this.park = parkAt(world, 0)), evel = (this.evel = parkAt(world, 1)); this.K = new ParksK(world, 0); this.sites = [park, evel].filter(Boolean); this.board = park.signs;
    park.start = { id: 'park', pos: park.at, heading: park.heading(1), at: park.line((slot) => [9 * slot, slot % 2 ? -7 : 0]) }; // (at the arch, in the right-hand lane, facing the first kicker; online, the others line up behind in alternate lanes)
    if (evel) evel.start = { id: 'evel', pos: evel.at, heading: evel.heading(1), at: evel.line((slot) => [10 * slot, slot % 2 ? -4 : slot ? 4 : 0]), msg: 'DAREDEVIL CANYON JUMP! Full gas, hit the rocket strip!' };
    this.start = park.start;
  }
  // where a car starts: 'evel' at the canyon jump's run-up (where there is one), anything else at the park's arch
  startFor(start) { return (start === 'evel' && this.evel?.start) || this.start; }
  // which feature a vehicle is at, for analytics (main.js part_lost): { feature, x, z } in the site's own frame, or null
  where(ac) {
    const [kind, x, z, round] = this.K.where(ac.x), e = this.evel; if (kind) return { x, z, site: 'park', feature: ['loop', 'loop_entry', 'mesa_jump', 'bowl', 'ramp', 'track'][kind - 1], ...(kind === 1 ? { loop_progress: +round.toFixed(2) } : {}) };
    if (!e?.inside(ac.x.x, ac.x.z)) return null; const [u, v] = e.local(ac.x.x, ac.x.z); return { site: 'evel', feature: `evel_${this.K.phase}`, x: Math.round(u), z: Math.round(v) };
  }
}
