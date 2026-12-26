// Paint schemes for the stock vehicles (see liveries.js for the layer types). Coordinates are vehicle-space metres
// of the preset as built in design.js: forward -Z, up +Y, right +X. Side decals are drawn nose-LEFT.
// art: each drawing's size in its livery's picture; the drawings themselves: tools/bake/pictures/liveries.js.
import { LIVERIES } from './liveries.js';

const L = (id, def) => { LIVERIES[id] = def; };
const BIG = 1e3, pad = (a, d) => [0, 1, 2].map((k) => a[k] ?? d);
const box = (min, max) => ({ min: pad(min, -BIG), max: pad(max, BIG) }); // [x, y, z]; missing / null = unbounded

// ---------- the liveries ----------
// Kestrel: white trainer with a red and blue swoosh rising to the tail, red tips, race number on the fin
L('kestrel', {
  name: 'Swoosh',
  art: { num: [260, 160], title: [600, 130] },
  layers: [
    { type: 'band', on: ['body'], color: 0xc8102e, dir: [0, 1, -0.13], lo: -0.3, hi: -0.1 },
    { type: 'band', on: ['body'], color: 0x1d4e89, dir: [0, 1, -0.13], lo: -0.43, hi: -0.34 },
    { type: 'band', on: ['wing'], color: 0xc8102e, dir: [1, 0, 0], absx: true, lo: 4.35 },
    { type: 'band', on: ['wing'], color: 0x1d4e89, dir: [1, 0, 0], absx: true, lo: 4.1, hi: 4.25 },
    { type: 'band', on: ['t_hstab'], color: 0xc8102e, dir: [1, 0, 0], absx: true, lo: 1.25 },
    { type: 'decal', on: ['t_vfin'], art: 'num', at: [3.95, 1.0], size: [0.7, 0.42], text: true },
    { type: 'decal', on: ['fus_light'], art: 'title', at: [1.6, 0.5], size: [1.5, 0.32], text: true },
  ],
});

// Viper: gunmetal aggressor with a sharkmouth, lightning-bolt fin and a light belly
L('viper', {
  name: 'Shark',
  art: { shark: [640, 300], bolt: [512, 200], num: [256, 160] },
  finish: [{ on: ['body', 'wing', 'tail', 'x_tank'], kind: 'satin' }],
  layers: [
    { type: 'band', on: ['body', 'x_tank'], color: 0xaab2bb, dir: [0, 1, 0], hi: -0.34 },
    { type: 'decal', on: ['fus_fighter'], art: 'shark', at: [-4.1, -0.05], size: [3.7, 1.45] },
    { type: 'decal', on: ['fus_fighter'], art: 'num', at: [-0.7, -0.12], size: [0.75, 0.46], text: true, box: box([0.6], []) },
    { type: 'decal', on: ['t_jet_vfin'], art: 'bolt', at: [4.4, 1.85], size: [2.5, 1.0] },
    { type: 'band', on: ['t_jet_vfin'], color: 0x15161a, dir: [0, 1, 0], lo: 3.05 },
    { type: 'band', on: ['x_tank'], color: 0xc8102e, dir: [0, 0, 1], hi: 0.85 },
    { type: 'band', on: ['wing'], color: 0x15161a, dir: [1, 0, 0], absx: true, lo: 5.4 },
  ],
});

// Tempest: olive warbird, invasion stripes, yellow-and-black checkerboard cowling
L('tempest', {
  name: 'Invasion',
  art: { title: [600, 140] },
  finish: [{ on: ['fus_sport', 'wing', 'tail', 'ck_bubble', 'g_main'], kind: 'matte' }],
  layers: [
    { type: 'band', on: ['fus_sport'], color: 0x98a1a3, dir: [0, 1, 0], hi: -0.2 },
    { type: 'band', on: ['wing'], color: 0xf2f2ee, dir: [1, 0, 0], absx: true, lo: 2.0, hi: 4.25 },
    { type: 'band', on: ['wing'], color: 0x111111, dir: [1, 0, 0], absx: true, off: -2.45, period: 0.9, lo: 0, hi: 0.45, box: box([2.44], [3.81]) },
    { type: 'band', on: ['fus_sport'], color: 0xf2f2ee, dir: [0, 0, 1], lo: 0.73, hi: 2.08 },
    { type: 'band', on: ['fus_sport'], color: 0x111111, dir: [0, 0, 1], off: -1.0, period: 0.54, lo: 0, hi: 0.27, box: box([null, null, 0.99], [null, null, 1.82]) },
    { type: 'checker', on: ['e_radial'], proj: 'around', color: 0xf2b705, color2: 0x111111, cell: 0.32, radius: 0.75, axisY: 0.05 },
    { type: 'band', on: ['t_vfin'], color: 0xf2b705, dir: [0, 1, 0], lo: 1.35 },
    { type: 'decal', on: ['fus_sport'], art: 'title', at: [-1.55, 0.02], size: [1.6, 0.36], text: true },
  ],
});

// Twin Pod: blue racing pods with yellow lightning bolts, numbers 1 and 2, checkerboard centre wing
L('twinpod', {
  name: 'Thunder Twins',
  art: { bolt: [700, 180], one: [200, 200], two: [200, 200] },
  layers: [
    { type: 'decal', on: ['fus_sport'], art: 'bolt', at: [-0.3, -0.02], size: [3.6, 0.8] },
    { type: 'decal', on: ['fus_sport'], art: 'one', at: [1.75, 0.04], size: [0.5, 0.5], text: true, box: box([], [0]) },
    { type: 'decal', on: ['fus_sport'], art: 'two', at: [1.75, 0.04], size: [0.5, 0.5], text: true, box: box([0], []) },
    { type: 'checker', on: ['w_stub'], proj: 'top', color: 0x1d4e89, color2: 0xf2f2ee, cell: 0.42 },
    { type: 'band', on: ['w_taper'], color: 0x1d4e89, dir: [1, 0, 0], absx: true, lo: 7.4 },
    { type: 'band', on: ['w_taper'], color: 0xf2b705, dir: [1, 0, 0], absx: true, lo: 7.15, hi: 7.32 },
  ],
});

// Albatross: sunshine-yellow island seaplane riding on a teal wave
L('albatross', {
  name: 'Island Hopper',
  art: { title: [700, 130] },
  layers: [
    { type: 'band', on: ['body'], color: 0x0f6f7c, dir: [0, 1, 0], hi: -0.2, wave: 0.09, waveLen: 1.7 },
    { type: 'band', on: ['body'], color: 0xf4f4f0, dir: [0, 1, 0], lo: -0.2, hi: -0.11, wave: 0.09, waveLen: 1.7 },
    { type: 'band', on: ['g_float'], color: 0x0f6f7c, dir: [0, 1, 0], hi: -1.5, wave: 0.05, waveLen: 1.3 },
    { type: 'band', on: ['wing'], color: 0x0f6f7c, dir: [1, 0, 0], absx: true, lo: 4.5 },
    { type: 'decal', on: ['fus_light'], art: 'title', at: [1.55, 0.36], size: [2.1, 0.36], text: true },
  ],
});

// Jumbo: Skywright Airlines (white top, navy belly with a gold pinstripe, navy tail with a paper-plane logo)
L('airline', {
  name: 'Skywright Airlines',
  art: { title: [1000, 150], logo: [512, 512] },
  layers: [
    { type: 'band', on: ['body'], color: 0x16306e, dir: [0, 1, 0], hi: -0.82 },
    { type: 'band', on: ['body'], color: 0xe8b400, dir: [0, 1, 0], lo: -0.8, hi: -0.68 },
    { type: 'decal', on: ['fus_airliner'], art: 'title', at: [-3.2, 1.0], size: [10.5, 1.55], text: true },
    { type: 'decal', on: ['t_big_vfin'], art: 'logo', at: [9.7, 4.9], size: [3.3, 3.3] },
    { type: 'band', on: ['t_big_vfin'], color: 0xe8b400, dir: [0, 1, 0], lo: 1.9, hi: 2.15 },
  ],
});

// Centipede: purple party bus with googly eyes, a grin, yellow wavy belly and a checkerboard tail
L('centipede', {
  name: 'Party Bug',
  art: { face: [640, 420], title: [1000, 150] },
  layers: [
    { type: 'band', on: ['body'], color: 0xf2b705, dir: [0, 1, 0], hi: -0.7, wave: 0.25, waveLen: 3 },
    { type: 'band', on: ['body'], color: 0x7bc142, dir: [0, 1, 0], lo: -0.7, hi: -0.45, wave: 0.25, waveLen: 3 },
    { type: 'decal', on: ['ck_airliner'], art: 'face', at: [-13.1, -0.5], size: [4.2, 2.3] }, // (the eye under the 737-style window band, not behind it)
    { type: 'decal', on: ['fus_airliner'], art: 'title', at: [-1.5, 1.05], size: [11, 1.6], text: true },
    { type: 'checker', on: ['t_big_vfin'], proj: 'side', color: 0x6a2c91, color2: 0xf2b705, cell: 0.9 },
  ],
});

// Kite: white sailplane with a red nose and tips, a blue cheatline and a candy-striped fin
L('kite', {
  name: 'Candy Stripe',
  layers: [
    { type: 'band', on: ['fus_glider'], color: 0xc8102e, dir: [0, 0, 1], hi: -1.45 },
    { type: 'band', on: ['fus_glider'], color: 0x1d4e89, dir: [0, 1, 0.02], lo: -0.07, hi: 0.03 },
    { type: 'band', on: ['w_glider'], color: 0xc8102e, dir: [1, 0, 0], absx: true, lo: 8.1 },
    { type: 'band', on: ['t_hstab'], color: 0xc8102e, dir: [1, 0, 0], absx: true, lo: 1.3 },
    { type: 'band', on: ['t_vfin'], color: 0xc8102e, dir: [0, 1, 0], period: 0.34, lo: 0, hi: 0.17 },
  ],
});

// Firecracker: white jet in red-hot flames, candy-striped boosters, a shower of stars on the delta
L('firecracker', {
  name: 'Fireworks',
  art: { stars: [512, 512], title: [900, 140] },
  layers: [
    { type: 'flames', on: ['fus_fighter', 'ck_fighter'], color: 0x7a0a05, z0: -6.5, len: 6.4, yc: -0.08, h: 0.8, n: 5, seed: 11 },
    { type: 'band', on: ['e_rocket'], color: 0xc8102e, dir: [0, 0.8, 0.6], period: 0.7, lo: 0, hi: 0.33 },
    { type: 'decal', on: ['w_delta'], art: 'stars', proj: 'top', at: [2.9, 5.6], size: [3.2, 3.2], absx: true, glow: 0.5 },
    { type: 'band', on: ['w_delta'], color: 0xf2b705, dir: [1, 0, 0], absx: true, lo: 4.6 },
    { type: 'decal', on: ['t_jet_vfin'], art: 'title', at: [4.45, 1.75], size: [2.7, 0.42], text: true },
  ],
});

// Dragonfly: air-rescue red and white
L('rescue', {
  name: 'Air Rescue',
  art: { rescue: [700, 150], cross: [256, 256], num: [300, 120] },
  layers: [
    { type: 'band', on: ['body'], color: 0xf4f4f0, dir: [0, 1, 0], lo: -0.52, hi: -0.08 },
    { type: 'band', on: ['body'], color: 0x1b1b1f, dir: [0, 1, 0], hi: -0.86 },
    { type: 'decal', on: ['fus_heli'], art: 'rescue', at: [0.45, -0.3], size: [1.75, 0.36], text: true },
    { type: 'decal', on: ['fus_heli'], art: 'cross', at: [1.35, 0.32], size: [0.55, 0.55] },
    { type: 'checker', on: ['fus_boom'], proj: 'around', color: 0xf2b705, color2: 0x1b1b1f, cell: 0.13, radius: 0.15, axisY: 0.38, box: box([null, null, 6.0], [null, null, 6.78]) },
    { type: 'decal', on: ['fus_boom'], art: 'num', at: [4.4, 0.38], size: [0.75, 0.3], text: true },
    { type: 'band', on: ['t_vfin'], color: 0xf4f4f0, dir: [0, 1, 0], lo: 1.1, hi: 1.35 },
  ],
});

// Dune Buggy: black with hot-rod flames, a big racing 8, sponsor stickers on the wing
L('buggy', {
  name: 'Desert Flame',
  art: { num: [256, 256], nitro: [400, 140], wing: [900, 120] },
  layers: [
    { type: 'flames', on: ['fus_buggy'], color: 0x7a0a05, z0: -2.2, len: 2.7, yc: -0.04, h: 0.3, n: 4, seed: 3 },
    { type: 'band', on: ['fus_buggy'], color: 0xe8601c, dir: [0, 1, 0], lo: 0.205, hi: 0.235, box: box([null, null, 0.6], []) },
    { type: 'decal', on: ['fus_buggy'], art: 'num', at: [0.25, -0.05], size: [0.58, 0.58], text: true },
    { type: 'decal', on: ['fus_buggy'], art: 'num', proj: 'top', at: [0, -0.85], size: [0.42, 0.42], box: box([null, 0.15, null], [null, null, -0.6]) },
    { type: 'decal', on: ['c_rearwing'], art: 'nitro', at: [1.92, 0.84], size: [0.55, 0.2], text: true },
    { type: 'decal', on: ['c_rearwing'], art: 'wing', proj: 'top', at: [0, 1.95], size: [-1.4, -0.19] },
  ],
});

// Stardust: X-15-style black rocket plane, satin finish, white titles and a scatter of stars
L('stardust', {
  name: 'Black Rocket',
  art: { title: [900, 150], x: [300, 150], stars: [512, 512] },
  finish: [{ on: 'all', kind: 'deep' }],
  layers: [
    { type: 'band', on: 'all', color: 0x06070c }, // deep space black-blue under everything: the stars show up against it
    { type: 'decal', on: ['fus_fighter'], art: 'title', at: [0.4, -0.15], size: [3.0, 0.42], text: true, box: box([0.6], []) },
    { type: 'decal', on: ['t_jet_vfin'], art: 'x', at: [4.45, 1.8], size: [1.2, 0.6], text: true },
    { type: 'decal', on: ['w_swept'], art: 'stars', proj: 'top', at: [3.3, 2.6], size: [3.6, 3.6], absx: true, glow: 0.6 },
    { type: 'band', on: ['fus_fighter', 'ck_fighter'], color: 0x8a9099, dir: [0, 0, 1], lo: -6.6, hi: -6.0 },
  ],
});

// Chomper: blue monster truck with a shark grin and yellow flames (real glass in the cab now)
L('chomper', {
  name: 'Chomper',
  art: { grin: [900, 360], title: [700, 160] },
  layers: [
    { type: 'band', on: ['fus_truck'], color: 0x0b2a5c, dir: [0, 1, 0], hi: 0.12 },
    { type: 'flames', on: ['fus_truck'], color: 0x7a0a05, z0: -2.42, len: 2.6, yc: 0.4, h: 0.28, n: 4, seed: 5 },
    { type: 'decal', on: ['fus_truck'], art: 'grin', proj: 'front', at: [0, 0.36], size: [1.8, 0.72], box: box([], [null, 0.74, -1.9]) },
    { type: 'decal', on: ['fus_truck'], art: 'title', at: [1.55, 0.42], size: [1.35, 0.32], text: true },
  ],
});

// Hornet: yellow air racer, checkerboard cowl and fin, black anti-glare panel, race number 88
L('racer', {
  name: 'Checkmate',
  art: { num: [256, 256], bolt: [700, 180] },
  layers: [
    { type: 'checker', on: ['e_piston'], proj: 'around', color: 0x15161a, color2: 0xf4f4f0, cell: 0.26, radius: 0.5 },
    { type: 'checker', on: ['t_vfin'], proj: 'side', color: 0x15161a, color2: 0xf2b705, cell: 0.26 },
    { type: 'band', on: ['fus_sport'], color: 0x15161a, dir: [0, 1, 0], lo: 0.32, box: box([], [null, null, 0]) },
    { type: 'decal', on: ['fus_sport'], art: 'num', at: [1.3, 0.0], size: [0.6, 0.6], text: true },
    { type: 'decal', on: ['fus_sport'], art: 'bolt', at: [-0.9, -0.1], size: [2.4, 0.55] },
    { type: 'checker', on: ['w_taper'], proj: 'top', color: 0x15161a, color2: 0xf4f4f0, cell: 0.28, box: box([3.6], []), absx: true },
  ],
});

// Rocket: white with a black-and-white roll pattern, red nose and fins, its name down the side (Saturn V style)
L('rocket', {
  name: 'Moonshot',
  art: { title: [1000, 150] },
  layers: [
    { type: 'band', on: ['fus_rocket', 'x_rcs'], color: 0xc8102e, dir: [0, 0, 1], hi: -5.4 },
    { type: 'checker', on: ['fus_rocket'], proj: 'around', color: 0x15161a, color2: 0xf4f4f0, cell: Math.PI * 0.9 / 2, radius: 0.9, origin: [2.2, 0.0001], box: box([null, null, 2.2], [null, null, 3.95]) },
    { type: 'checker', on: ['fus_rocket'], proj: 'around', color: 0x15161a, color2: 0xf4f4f0, cell: Math.PI * 0.9 / 2, radius: 0.9, origin: [-4.4, 0.0001], box: box([null, null, -4.4], [null, null, -3.0]) },
    { type: 'decal', on: ['fus_rocket'], art: 'title', at: [-0.4, 0], size: [4.6, 0.62], text: true, box: box([0.3], []) },
    { type: 'band', on: ['e_rocket'], color: 0xc8102e, dir: [0, 0, 1], hi: 0.3 },
  ],
});

// Dirt Bike: factory-orange motocross graphics: race number 21 on the side plates, lightning on the shrouds
L('dirtbike', {
  name: 'Factory Orange',
  art: { num: [256, 256], bolt: [600, 200], title: [700, 140] },
  layers: [
    { type: 'decal', on: ['b_dirt'], art: 'num', at: [0.42, 0.11], size: [0.26, 0.22], text: true, box: box([0.12, null, 0.2], []), absx: true },
    { type: 'decal', on: ['b_dirt'], art: 'bolt', at: [-0.2, 0.12], size: [0.36, 0.14], box: box([0.17], []), absx: true },
    { type: 'band', on: ['b_dirt'], color: 0x15161a, dir: [0, 1, 0], hi: 0.0, box: box([0.17], []), absx: true },
    { type: 'decal', on: ['b_dirt'], art: 'title', at: [0.75, 0.29], size: [0.3, 0.06], text: true, box: box([null, 0.25, 0.6], [null, null, 0.95]) },
  ],
});

// Sport Bike: race blue over white with a red pinstripe, number 7, titles down the fairing
L('sportbike', {
  name: 'Blue Thunder',
  art: { num: [256, 256], title: [900, 150] },
  layers: [
    { type: 'band', on: ['b_sport'], color: 0xf4f4f0, dir: [0, 1, 0], hi: -0.2 },
    { type: 'band', on: ['b_sport'], color: 0xc8102e, dir: [0, 1, 0], lo: -0.2, hi: -0.165 },
    { type: 'band', on: ['b_sport'], color: 0xf4f4f0, dir: [1, 0, 0], lo: -0.04, hi: 0.04, box: box([null, 0.2, null], [null, null, 0.3]) },
    { type: 'decal', on: ['b_sport'], art: 'num', at: [-0.12, -0.05], size: [0.26, 0.26], text: true, box: box([0.24], []), absx: true },
    { type: 'decal', on: ['b_sport'], art: 'num', at: [0.62, 0.23], size: [0.15, 0.15], text: true, box: box([0.06, null, 0.4], []), absx: true },
    { type: 'decal', on: ['b_sport'], art: 'title', at: [-0.62, 0.28], size: [0.36, 0.06], text: true, box: box([0.15, 0.2], [null, null, -0.45]), absx: true },
  ],
});

// SR-71 Blackbird: very dark blue-black all over (soft, not glossy), red tail numbers and "no step" lines on the wings,
// small white titles on the nose and a white star on each nacelle
L('blackbird', {
  name: 'Blackbird',
  art: { num: [300, 160], title: [900, 120], star: [256, 256] },
  finish: [{ on: 'all', kind: 'deep' }], roundels: false,
  layers: [
    { type: 'band', on: 'all', color: 0x0c0e15 },
    { type: 'decal', on: ['t_allmove'], art: 'num', at: [11.2, 3.0], size: [1.2, 0.64], text: true },
    { type: 'decal', on: ['fus_chine'], art: 'title', at: [-13.4, 0.1], size: [1.5, 0.2], text: true },
    { type: 'decal', on: ['e_ramjet'], art: 'star', at: [7.6, 0.1], size: [0.6, 0.6] },
    // red "no step" outlines on top of the inner wing (along the span and along the chord)
    { type: 'band', on: ['w_delta'], color: 0xb3141e, dir: [1, 0, 0], absx: true, lo: 2.86, hi: 2.92, box: box([null, 0], [null, null, 10.2]) },
    { type: 'band', on: ['w_delta'], color: 0xb3141e, dir: [0, 0, 1], lo: 10.0, hi: 10.06, box: box([null, 0], []), absx: true },
    { type: 'band', on: ['w_delta'], color: 0xb3141e, dir: [1, 0, 0], absx: true, lo: 5.3, hi: 5.36, box: box([null, 0], [null, null, 10.2]) },
  ],
});
