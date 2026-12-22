// Flora's atlas regions and its biomes (#404 step 5): plain data and functions, no three.js, so a stream pool worker
// (floraWork.js) evaluates the same species densities as the page (flora.js).
import { smoothstep } from '../../../src/noise.js';

export const AT = 2048; // foliage atlas layout size (the 1024 version is the same layout scaled)
// atlas regions in AT pixels -- mirrored in tools/flora/build_atlas.py (REG)
export const REG = {
  spray: [0, 0, 1024, 512], broad: [1024, 0, 512, 512], birch: [1536, 0, 512, 512],
  frond: [0, 512, 1024, 512], tropic: [1024, 512, 512, 512], fern: [1536, 512, 512, 512],
  grass: [0, 1024, 1024, 256], flower: [0, 1280, 512, 256], scrub: [512, 1280, 512, 256],
  bark: [1024, 1024, 512, 512], birchbark: [1536, 1024, 256, 512], pine: [0, 1536, 1024, 512],
  juniper: [1024, 1536, 512, 512], white: [1984, 1984, 64, 64],
};
// [u0, v0, u1, v1]; the texture is not flipped, so v0 is the top row of the region
export const UV = Object.fromEntries(Object.entries(REG).map(([k, [x, y, w, h]]) => [k, [(x + 2) / AT, (y + 2) / AT, (x + w - 2) / AT, (y + h - 2) / AT]]));
UV.whiteP = [(1984 + 32) / AT, (1984 + 32) / AT];

// Which species grow where. dens(e) = chance per candidate (summed over species); e: { h, s (slope), F (forest 0..1),
// C (canopy clumping 0..1), E (forest edge 0..1), wl (height above water), open (1 - F) }.
// kind: what addTrees({kind}) maps to.
// Each group: sp (flora.js SPECIES builder), opts, variants; ages: each variant's age class in turn ('y' young, 'm'
// mature, 'o' old: flora.js AGE), the size mix; street: a city's street trees are drawn from these groups' variants
// (streetTrees.js, by trunk size); align: turned along the forest's edge (hedges, floraGen.js); minQ: only from this
// quality up (loc.q: 0 Low .. 3 Ultra). Shapes traced from reference photos (habit: crown width / height, crown base,
// branching), see flora.js SPECIES.
export function biome(loc, wl) {
  const q = loc.q ?? 0;
  return biomeAll(loc, wl).filter((g) => !(g.minQ > q));
}
function biomeAll(loc, wl) {
  const sn = loc.snowline;
  if (loc.id === 'city') {
    // New York (#564 T1, the owner: species right for the place, many sizes, bushes; not the census layout): the
    // street trees' common species (London plane, honey locust, pin oak, Norway maple, callery pear, littleleaf linden)
    // in the parks too, shrubs and clipped hedges along the parks' edges, saplings under the canopy from Medium up
    const ok = (s) => 1 - smoothstep(0.35, 0.55, s);
    // street trees limbed up (flora.js decid o.clear): no leaves under 0.3 of the tree's height, ~4-6 m on a grown one
    // as planted (streetTrees.js scales), over the roadway's 4.3 m; a young one's 1.5-2.5 m over the pavement
    const CLEAR = 0.3;
    return [
      { sp: 'decid', kind: 'broadleaf', street: true, opts: { form: 'plane', clear: CLEAR }, variants: 3, ages: ['m', 'y', 'o'], dens: (e) => (e.F * e.C * 0.35 + e.E * 0.06) * ok(e.s) },
      { sp: 'decid', street: true, opts: { form: 'oak', clear: CLEAR }, variants: 2, ages: ['m', 'o'], dens: (e) => e.F * (0.12 + e.C * 0.25) * ok(e.s) },
      { sp: 'decid', street: true, opts: { form: 'maple', clear: CLEAR }, variants: 2, ages: ['m', 'y'], dens: (e) => (e.F * e.C * 0.3 + e.E * 0.05) * ok(e.s) },
      { sp: 'decid', street: true, opts: { form: 'linden', clear: CLEAR }, variants: 2, ages: ['m', 'o'], dens: (e) => e.F * 0.15 * ok(e.s) },
      { sp: 'decid', street: true, opts: { form: 'locust', clear: CLEAR }, variants: 2, ages: ['m', 'y'], dens: (e) => (e.E * 0.15 + e.F * 0.06 + e.open * 0.002) * ok(e.s) },
      { sp: 'decid', street: true, opts: { form: 'pear', clear: CLEAR }, variants: 2, ages: ['m', 'y'], dens: (e) => (e.E * 0.1 + e.F * 0.02 + e.open * 0.002) * ok(e.s) },
      { sp: 'shrub', kind: 'shrub', opts: { s: 0.9, uv: UV.broad, tint: [0.42, 0.5, 0.3] }, variants: 2, dens: (e) => (0.03 + e.E * 0.4 + e.F * 0.08) * ok(e.s) }, // privet, yew, boxwood
      { sp: 'shrub', opts: { s: 0.7, uv: UV.broad, tint: [0.4, 0.48, 0.3], bloom: [1.25, 0.55, 0.75], bp: 0.35 }, variants: 1, dens: (e) => e.E * 0.12 * ok(e.s) }, // azalea
      { sp: 'shrub', opts: { hedge: true, s: 0.8, uv: UV.broad, tint: [0.38, 0.47, 0.28] }, variants: 2, align: true, dens: (e) => e.E * 0.22 * ok(e.s) },
      { sp: 'decid', opts: { form: 'maple', age: 'y', sapling: true }, variants: 2, denseOnly: true, minQ: 1, dens: (e) => e.F * e.C * 0.25 * ok(e.s) }, // saplings under the canopy
    ];
  }
  if (loc.id === 'alpine') {
    // zonation: mixed broadleaf in the valley -> spruce -> larch -> krummholz -> rock and snow
    const tl = sn - 170, z = (e, a, b, c, d) => smoothstep(a, b, e.h) * (1 - smoothstep(c, d, e.h)), ok = (s, a = 0.3, b = 0.5) => 1 - smoothstep(a, b, s);
    return [
      { sp: 'spruce', kind: 'conifer', variants: 3, ages: ['m', 'y', 'o'], dens: (e) => e.F * e.C * 0.75 * z(e, -1e3, -1e3, tl - 420, tl - 180) * (0.55 + 0.45 * smoothstep(200, 450, e.h)) * ok(e.s, 0.3, 0.5) },
      { sp: 'spruce', opts: { fir: true, h: 22, hv: 10, w: 0.17, tint: [0.34, 0.42, 0.36] }, variants: 2, ages: ['m', 'o'], dens: (e) => e.F * e.C * 0.35 * z(e, -1e3, -1e3, tl - 520, tl - 300) * (0.4 + 0.6 * smoothstep(200, 450, e.h)) * ok(e.s, 0.3, 0.5) }, // silver fir, lower down
      { sp: 'spruce', opts: { h: 7, hv: 6, w: 0.28, base: 0.02, tint: [0.46, 0.52, 0.42] }, variants: 2, dens: (e) => (e.E * 0.55 + e.F * (1 - e.C) * 0.25) * z(e, -1e3, -1e3, tl - 250, tl - 80) * ok(e.s) },
      { sp: 'spruce', opts: { larch: true, h: 17, w: 0.17, tint: [0.62, 0.66, 0.4] }, variants: 2, dens: (e) => (e.F * 0.35 + 0.02) * z(e, tl - 520, tl - 380, tl - 120, tl) * ok(e.s, 0.45, 0.65) },
      { sp: 'spruce', opts: { krumm: true, h: 1.8, hv: 2, w: 0.5, base: 0, tint: [0.42, 0.48, 0.4] }, variants: 2, dens: (e) => (0.1 + e.F * 0.4) * z(e, tl - 240, tl - 120, tl + 20, tl + 110) * ok(e.s, 0.5, 0.7) },
      { sp: 'decid', kind: 'broadleaf', opts: { form: 'beech' }, variants: 3, ages: ['m', 'y', 'o'], dens: (e) => (e.F * e.C * 0.55 + e.open * 0.006 + 0.5 * e.riv) * (1 - smoothstep(380, 600, e.h)) * ok(e.s, 0.25, 0.4) },
      { sp: 'broadleaf', opts: { birch: true, h: 9, tint: [0.56, 0.6, 0.38] }, variants: 2, dens: (e) => (e.E * 0.15 + 0.015 + 0.2 * e.riv) * (1 - smoothstep(550, 800, e.h)) * ok(e.s, 0.25, 0.4) },
      { sp: 'shrub', kind: 'shrub', opts: { s: 1.4, uv: UV.birch, tint: [0.46, 0.52, 0.34] }, variants: 2, dens: (e) => (0.02 + e.E * 0.2 + e.F * 0.05 + 0.2 * e.riv) * (1 - smoothstep(sn - 100, sn, e.h)) * ok(e.s, 0.4, 0.6) }, // green alder, hazel
      { sp: 'shrub', opts: { s: 0.45, uv: UV.juniper, tint: [0.36, 0.44, 0.3], bloom: [1.3, 0.5, 0.6], bp: 0.3 }, variants: 2, dens: (e) => (0.015 + e.E * 0.12 + 0.12 * z(e, tl - 500, tl - 300, tl + 60, tl + 160)) * (1 - smoothstep(sn - 100, sn, e.h)) * ok(e.s, 0.45, 0.65) }, // alpenrose, by the tree line
      { sp: 'log', variants: 1, denseOnly: true, dens: (e) => e.F * e.C * 0.02 * (1 - smoothstep(tl - 200, tl, e.h)) * ok(e.s) },
      { sp: 'dead', variants: 1, dens: (e) => (0.002 + e.F * 0.005) * z(e, 300, 500, tl - 50, tl + 50) },
      { sp: 'rock', opts: { tint: loc.real ? [0.6, 0.61, 0.64] : [0.34, 0.35, 0.4], moss: [0.16, 0.2, 0.08] }, variants: 3, rock: true, dens: (e) => (0.02 + 0.22 * smoothstep(0.22, 0.5, e.s) + 0.12 * smoothstep(sn - 500, sn - 200, e.h) + e.F * 0.015) * (1 - smoothstep(sn - 120, sn + 40, e.h)) },
    ];
  }
  if (loc.id === 'islands') {
    const ok = (s, a = 0.45, b = 0.65) => 1 - smoothstep(a, b, s);
    return [
      // coconut palms: groves along the beaches, scattered inland; and (#567) the motus, the reef islets a metre or two above
      // the water, solid palm groves wherever the photo is green (e.F), from 0.4 m up
      { sp: 'palm', kind: 'palm', variants: 5, dens: (e) => (0.75 * smoothstep(0.4, 1.5, e.wl) * (1 - smoothstep(14, 40, e.wl)) * (0.35 + 0.65 * e.C) + e.F * 0.6 * smoothstep(0.4, 1.2, e.wl) * (1 - smoothstep(8, 20, e.wl)) + e.F * 0.1 * (1 - smoothstep(40, 90, e.wl)) + e.open * 0.01) * ok(e.s, 0.3, 0.5) },
      // rainforest canopy: big-leaved trees, dense, with smaller understorey trees at the edges
      { sp: 'decid', kind: 'broadleaf', opts: { form: 'raintree' }, variants: 2, ages: ['m', 'o'], dens: (e) => (e.F * (0.3 + 0.35 * e.C) + 0.01) * smoothstep(6, 16, e.wl) * ok(e.s) },
      { sp: 'decid', opts: { form: 'almond' }, variants: 2, ages: ['m', 'y'], dens: (e) => (e.F * (0.2 + 0.25 * e.C) + 0.01) * smoothstep(3, 10, e.wl) * ok(e.s) }, // tropical almond (Terminalia): tiered
      { sp: 'pandanus', variants: 2, dens: (e) => (0.22 * smoothstep(0.8, 2, e.wl) * (1 - smoothstep(10, 30, e.wl)) + e.F * 0.04) * ok(e.s, 0.35, 0.55) },
      { sp: 'broadleaf', opts: { h: 9, hv: 4, uv: UV.broad, tint: [0.44, 0.56, 0.34] }, variants: 2, dens: (e) => (e.E * 0.5 + e.F * 0.25 + 0.01) * smoothstep(4, 10, e.wl) * ok(e.s) },
      { sp: 'shrub', kind: 'shrub', opts: { s: 1.3, uv: UV.tropic, tint: [0.44, 0.58, 0.36] }, variants: 2, dens: (e) => (0.1 + e.E * 0.45 + e.F * 0.1) * smoothstep(1.5, 4, e.wl) * ok(e.s, 0.5, 0.7) },
      { sp: 'shrub', opts: { s: 1.0, uv: UV.broad, tint: [0.4, 0.55, 0.32], bloom: [1.5, 0.45, 0.4], bp: 0.25 }, variants: 1, dens: (e) => (0.02 + e.E * 0.15) * smoothstep(1.5, 4, e.wl) * ok(e.s, 0.5, 0.7) }, // hibiscus
      { sp: 'rock', opts: { tint: [0.4, 0.38, 0.37], moss: [0.2, 0.26, 0.1] }, variants: 2, rock: true, dens: (e) => 0.008 + 0.25 * smoothstep(0.3, 0.55, e.s) },
    ];
  }
  if (loc.id === 'rim') {
    // the Grand Canyon (real altitudes): open ponderosa pine forest on the rims, pinyon-juniper woodland below
    // ~2150 m and on the canyon's upper terraces, then sparse desert scrub down to the river. No saguaros here.
    const z = (e, a, b, c, d) => smoothstep(a, b, e.h) * (1 - smoothstep(c, d, e.h)), ok = (s, a = 0.3, b = 0.5) => 1 - smoothstep(a, b, s);
    return [
      { sp: 'pine', kind: 'conifer', variants: 3, ages: ['m', 'y', 'o'], dens: (e) => e.F * (0.3 + 0.7 * e.C) * 0.85 * z(e, 1950, 2150, 9e3, 9e3) * ok(e.s, 0.3, 0.5) },
      { sp: 'juniper', opts: { tint: [0.78, 0.82, 0.62] }, variants: 3, dens: (e) => (0.01 + e.F * 0.28 * (0.4 + 0.6 * e.C)) * z(e, 1150, 1350, 2150, 2400) * ok(e.s, 0.35, 0.55) },
      { sp: 'pine', opts: { pinyon: true }, variants: 2, ages: ['m', 'y'], dens: (e) => (0.005 + e.F * 0.22 * (0.4 + 0.6 * e.C)) * z(e, 1500, 1700, 2150, 2400) * ok(e.s, 0.35, 0.55) },
      { sp: 'juniper', opts: { h: 4, tint: [0.62, 0.7, 0.48] }, variants: 2, dens: (e) => e.F * 0.3 * z(e, 1500, 1700, 2250, 2450) * ok(e.s, 0.35, 0.55) },
      { sp: 'shrub', kind: 'shrub', opts: { sage: true, s: 0.8, uv: UV.juniper, tint: [0.92, 0.98, 0.86] }, variants: 2, dens: (e) => (0.04 + 0.15 * e.F) * ok(e.s, 0.35, 0.6) }, // big sagebrush
      { sp: 'shrub', opts: { scrub: true, s: 0.8, tint: [0.72, 0.72, 0.56] }, variants: 2, dens: (e) => (0.03 + 0.1 * e.F) * ok(e.s, 0.35, 0.6) },
      { sp: 'dead', variants: 1, dens: (e) => 0.003 * z(e, 1900, 2100, 9e3, 9e3) },
      { sp: 'rock', opts: { tint: [0.95, 0.8, 0.68] }, variants: 4, rock: true, dens: (e) => 0.003 + 0.05 * smoothstep(0.3, 0.6, e.s) }, // pale Kaibab limestone / sandstone
    ];
  }
  // desert: pinyon-juniper woodland on the mesas, saguaro and scrub on the flats, cottonwoods along the river
  const flat =(s, a = 0.22, b = 0.38) => 1 - smoothstep(a, b, s);
  return [
    { sp: 'saguaro', variants: 3, dens: (e) => 0.05 * flat(e.s) * (1 - e.riv) },
    { sp: 'juniper', kind: 'conifer', opts: { tint: [0.95, 0.9, 0.66] }, variants: 3, dens: (e) => (0.03 + e.F * 0.3 * (0.4 + 0.6 * e.C)) * flat(e.s, 0.3, 0.45) },
    { sp: 'juniper', opts: { h: 5, tint: [0.85, 0.85, 0.6] }, variants: 2, dens: (e) => e.F * 0.12 * flat(e.s, 0.3, 0.45) },
    { sp: 'shrub', kind: 'shrub', opts: { scrub: true, s: 1.2, tint: [0.72, 0.72, 0.58] }, variants: 2, dens: (e) => 0.4 * flat(e.s, 0.25, 0.4) },
    { sp: 'dead', variants: 1, dens: (e) => 0.006 * flat(e.s) },
    { sp: 'broadleaf', kind: 'broadleaf', opts: { h: 13, spread: 1.2, tint: [0.56, 0.6, 0.34] }, variants: 3, dens: (e) => (0.9 * e.riv + 0.004 * e.open) * flat(e.s, 0.25, 0.4) },
    { sp: 'rock', opts: { tint: [0.85, 0.7, 0.62] }, variants: 4, rock: true, dens: (e) => 0.05 + 0.3 * smoothstep(0.2, 0.5, e.s) },
  ];
}
