// The plan of the stunt parks, the canyon jump and the water parks, for what builds them (stunt.mjs, evel.mjs, water.mjs, kit.mjs), looks for a place for them (tools/sites) and paints their signs
// (tools/bake/pictures/stunts.js). The numbers the game goes by too are C++'s (kern/sitePlans.h), read here; the rest is what only a builder asks.
//
// The stunt park's frame: metres from the pad's centre, x along the park, z across it, y up from the pad; turned by the placement's yaw:
//   straight 1 (z = +RT, heading +x): start arch, kickers, (tabletop), boost, loop, rumble strip
//   east turn: banked (20 degrees)            straight 2 (z = -RT, heading -x): boost, mesa ramp, gap, landing, whoops
//   west turn: the bowl (wall ride)
// The canyon jump's: x along the jump from the launch rim's edge (x = 0), z across it, y up from the launch rim's level; the far rim's edge at x = gap.
// The water park's: from its origin on the water, x along the course, z across it: z = 0 the main lane, z = +38 the kickers, z = -38 the slalom and the waterfall
import * as THREE from 'three';
import { WASM } from '../../../vendor/kern/places.js';
import { always } from '../../../src/kernMod.js';
import { textAt } from '../../../src/placeK.js';
import { smoothstep } from '../../../src/noise.js';

const E = always('places', WASM, { env: { clock: () => 0 } }), nums = (p, n) => Array.from(new Float64Array(E.memory.buffer, p >>> 0, n));
// (kern/places.cpp pdParks, in its order)
const NAMES = ['RT', 'TW', 'LANE', 'BANK', 'LINK', 'BOWL_R', 'BOWL_DEG', 'XS', 'PAD0', 'PAD1', 'FLAT', 'BLEND', 'FILL', 'START', 'HK', 'STEEP', 'THETA', 'LIP', 'RL', 'STRIP', 'SPAWN', 'WET0', 'WET1', 'WET2', 'WET3', 'WET_START', 'WET_Z', 'SEEN', 'WET_SEEN', 'HALF', 'RAISE', 'SPILL', 'SITE', 'RAMP', 'RAMP_W'];
export const N = (() => { const d = nums(E.pdParks(), NAMES.length); return Object.fromEntries(NAMES.map((k, i) => [k, d[i]])); })();
export const { RT, TW, LANE, LINK, HK, THETA, LIP, RL, STRIP, SPAWN } = N; const { BANK } = N; // (turn radius, track half width, lane offset; the link lane's length from the end of straight 1 to the run-up; the jump's ramp: height, lip angle, lip x, landing curve radius, the rocket strip's length and the start's distance before it)
const LOOK = Object.fromEntries([0, 1, 2, 3].map((k) => [textAt(E, E.pdLook(k, 0)), k])), signs = (id) => textAt(E, E.pdLook(LOOK[id], 1)), paints = (id, chalk) => [E.pdPaint(LOOK[id], 0) >>> 0, E.pdPaint(LOOK[id], 1) >>> 0, chalk]; // (a look's signs' style; its ground's colour, the worn track's, the chalk lines')

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const Y = V(0, 1, 0);
export const PAINT = 0, DIRT = 1, ROCK = 2; // collide.js SURFACES ids: 'runway' (smooth: painted steel/concrete), 'sand' (dust), 'rock'
export const col = (h) => new THREE.Color(h);

// ---- the stunt park
// s: metres along a straight from its start. pad: the dirt pad's half size; flat: ground levelled this far beyond it,
// then blended back into the real terrain over `blend` (fill: never raised more than about this: no filling hollows)
export const LAYOUTS = {
  compact: { // fits an open lawn or a field: 190 m straights, four whoops
    XS: N.XS, pad: [N.PAD0, N.PAD1], flat: N.FLAT, blend: N.BLEND, fill: N.FILL, start: N.START, arch: 26, archR: 17, // (the arch well clear of the bowl's exit, and wide: you come out of the bowl wide)
    kickers: [[40, 0.6, 16, 6.5], [58, 1.1, 19, 6.5]], tabletop: null, boost: 96, loop: 124, rumble: 172,
    jump: { boost: 6, mesa: 24, whoops: 122, n: 4 }, berms: [[1, 40, 120], [1, 174, 186], [2, 2, 22], [2, 112, 186]],
    flags: [-80, 80, 20], stands: [[-40, 1, 34], [62, 1, 30], [20, -1, 34]],
    towers: [[-80, 62], [85, 62], [-75, -62], [70, -62], [-140, 0], [140, 0]], // (the end ones well outside the bowl's fence and the banked turn's barrier: 45 m from the bends' centres)
  },
};

// a placement's layout: the named one, with the placement's own levelling
export const layoutOf = (cfg) => ({ ...LAYOUTS[cfg.layout || 'compact'], ...(cfg.flat != null ? { flat: cfg.flat, blend: cfg.blend } : {}), ...(cfg.fill != null ? { fill: cfg.fill } : {}) });

// Where the ground turns, the same for the model (tools/models/parks/stunt.mjs) and for what keeps a car on it below:
// the east turn, s metres round it: how steeply it is banked, and how high the top of its berm is (fork: the lane to the canyon jump leaves there)
export function bankOf(fork) {
  const L = Math.PI * RT, f0 = fork ? 30 : 0; // (a fork: the banking starts after it)
  const bank = (s) => (BANK * Math.PI / 180) * smoothstep(f0, f0 + 32, s) * (1 - smoothstep(L - 40, L, s)); // (banked up and down gently: a quick twist is a kicker, or drops away under you)
  return { L, f0, bank, top: (s) => 2 * TW * Math.tan(bank(s)) };
}
// the bowl: its wall's radius, how much of its height it has s metres round (lowered at its ends), and its lip, out from the lane's middle and up
export function bowlOf() {
  const L = Math.PI * RT, Rw = N.BOWL_R, a = (N.BOWL_DEG * Math.PI) / 180;
  return { L, Rw, env: (s) => smoothstep(0, 24, s) * (1 - smoothstep(L - 24, L, s)), rimA: 1 + Rw * Math.sin(a), rimY: Rw * (1 - Math.cos(a)) };
}


// ---- the looks: a park's ground and signs (the rest: kit.mjs)
export const THEMES = {
  canyon: {
    pad: paints('canyon', 0xe8e2d4),
    signs: { style: signs('canyon'), name: 'STUNT PARK', jump: 'CANYON JUMP', wall: 'WALL RIDE' },
  },
  urban: { // New York
    pad: paints('urban', 0xf2f2ea),
    signs: { style: signs('urban'), name: 'STUNT PARK', jump: 'CONTAINER JUMP', wall: 'HALF PIPE' },
  },
  alpine: { // the Jungfrau
    pad: paints('alpine', 0xf4f1e6),
    signs: { style: signs('alpine'), name: 'STUNT PARK', jump: 'ALPINE JUMP', wall: 'WALL RIDE' },
  },
  tropical: { // Bora Bora
    pad: paints('tropical', 0xffffff),
    signs: { style: signs('tropical'), name: 'STUNT PARK', jump: 'LAVA JUMP', wall: 'WALL RIDE' },
  },
};

// a water park's signs, in its theme's style; and every board there is a picture of (assets/pictures/stunt-<name>.webp, tools/bake/pictures/stunts.js)
export const waterSigns = (base) => ({ ...base.signs, name: 'WATER PARK', jump: 'MEGA JUMP', wall: 'SLALOM', words: { loop: 'HOOP', banked: 'BOOST', tabletop: 'KICKERS', whoops: 'SPLASH!' }, board: `water-${base.signs.style}` });
export const THEME_SIGNS = Object.fromEntries([...Object.values(THEMES).map((t) => t.signs), ...['alpine', 'tropical', 'urban'].map((k) => waterSigns(THEMES[k]))].map((s) => [s.board || s.style, s]));

// a ramp's height h(s) for s in [0, L]: up to H, its slope growing to `deg` at the lip
export const kicker = (H, deg) => { const a = (deg * Math.PI) / 180, R = H / (1 - Math.cos(a)), L = R * Math.sin(a); return { L, H, R, h: (s) => (s <= 0 ? 0 : s >= L ? H : R - Math.sqrt(R * R - s * s)) }; };

// the sign atlas: [u0, v0, u1, v1] per entry (v up)
export const ATLAS = {
  name: [0, 0.75, 1, 1], start: [0, 0.625, 0.5, 0.75], loop: [0.5, 0.625, 1, 0.75], jump: [0, 0.5, 1, 0.625],
  wall: [0, 0.375, 0.5, 0.5], banked: [0.5, 0.375, 1, 0.5], tabletop: [0, 0.25, 0.5, 0.375], whoops: [0.5, 0.25, 1, 0.375],
  chev: [0, 0, 0.25, 0.25], check: [0.25, 0, 0.5, 0.25],
  daredevil: [0.5, 0.125, 1, 0.25], stars: [0.5, 0, 0.625, 0.125], rocket: [0.625, 0, 0.75, 0.125], tv: [0.75, 0, 0.875, 0.125], stripes: [0.875, 0, 1, 0.125],
};

// ---- the canyon jump
export const SW = 2.8, OVER = 1.25; // the rocket strip's half-width (down the middle: ride beside it to go without), and how much faster than the plan it can send you (on top of your own speed: a long run-up's speed is kept)
const G = 9.81;
// The ramps and the flight over a gap ({ gap: its width, hA, hB: how high its rims are }), in the jump's own frame (kern/sitePlans.h Flight)
export function evelFlight(g) {
  const [yB, xT, yT, v, v0, add, phi, ramp0, runStart, runEnd] = nums(E.pdFlight(g.gap, g.hA, g.hB), 11), c2 = Math.cos(THETA) ** 2, k = kicker(HK, (THETA * 180) / Math.PI);
  const fly = { y: (x) => HK + (x - LIP) * Math.tan(THETA) - (G * (x - LIP) ** 2) / (2 * v * v * c2), slope: (x) => Math.tan(THETA) - (G * (x - LIP)) / (v * v * c2) }; // (from the lip at v: height and slope at x)
  return { ...g, yB, xT, yT, v, v0, add, phi, k, ramp0, runStart, runEnd, top: fly.y(LIP + (v * v * Math.sin(2 * THETA)) / (2 * G)), fly, jump: xT - LIP };
}
// The landing ramp: its top follows the flight path (just under it) to the touchdown point, then curves down to the run-out at x = end
export function landing(P) {
  const xcx = P.xT + RL * Math.sin(P.phi), ycc = P.yB + RL;
  return { end: xcx, y: (x) => (x <= P.xT ? P.fly.y(x) - 0.35 - 0.012 * (P.xT - x) ** 2 : ycc - Math.sqrt(Math.max(0, RL * RL - (x - xcx) ** 2))) }; // (the catch dips under the path towards its front: a low flight still lands on it)
}


// ---- the water park's course: where everything goes; x0 ... z1 the footprint (what must be open, deep water), plus the margin below
export const COURSE = {
  x0: N.WET0, x1: N.WET1, z0: N.WET2, z1: N.WET3, // the footprint (what must be open, deep water), plus the margin below
  margin: 45, depth: 2.6,
  start: N.WET_START, arch: -106,
  main: { z: N.WET_Z, boost: [-56, 0], target: 23, x: 0, H: 3.4, deg: 21, w: 6, sub: 1.2 }, // the MEGA JUMP
  kick: { z: 38, ramps: [[-62, 1.0, 14, 4], [4, 1.9, 18, 4.5]], boost: 22, target: 17, hoopDx: 17, hoopR: 6.5, hoopY: 4.2 },
  slalom: { z: -38, x0: -100, dx: 34, n: 5, off: 5, half: 4.5 },
  fall: { z: -38, x: 76, w: 7.5, h: 8 }, // the waterfall
  stands: [[16, 1, 30], [16, -1, 30]], // x, side, length (at z = side * 62)
};
