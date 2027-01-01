// Flora's atlas regions and its biomes' plants: plain data, no three.js.

export const AT = 2048, AH = 3072; // foliage atlas layout size (the 1024 version is the same layout scaled)
// atlas regions in AT pixels -- mirrored in tools/flora/build_atlas.py and boughs.py (REG)
export const REG = {
  spray: [0, 0, 1024, 512], broad: [1024, 0, 512, 512], birch: [1536, 0, 512, 512],
  frond: [0, 512, 1024, 512], tropic: [1024, 512, 512, 512], fern: [1536, 512, 512, 512],
  grass: [0, 1024, 1024, 256], flower: [0, 1280, 512, 256], scrub: [512, 1280, 512, 256],
  bark: [1024, 1024, 512, 512], birchbark: [1536, 1024, 256, 512], pine: [0, 1536, 1024, 512],
  juniper: [1024, 1536, 512, 512], white: [1984, 1984, 64, 64],
  // whole branches, a leaf as large as it is (tools/flora/boughs.py, #1013)
  locust: [0, 2048, 512, 448], lobed: [512, 2048, 512, 512], oval: [1024, 2048, 512, 512], oak: [1536, 2048, 512, 512],
  rind: [1536, 1536, 448, 448], // (1 m of bark, grey: boughs.py)
  locustTwig: [1024, 2560, 256, 512], lobedTwig: [1280, 2560, 256, 512], ovalTwig: [1536, 2560, 256, 512], oakTwig: [1792, 2560, 256, 512], // (two a kind, one above the other)
  meadow: [0, 2560, 1024, 512], // (tools/flora/turf.py)
};
// [u0, v0, u1, v1]; the texture is not flipped, so v0 is the top row of the region
export const UV = Object.fromEntries(Object.entries(REG).map(([k, [x, y, w, h]]) => [k, [(x + 2) / AT, (y + 2) / AH, (x + w - 2) / AT, (y + h - 2) / AH]]));
UV.whiteP = [(1984 + 32) / AT, (1984 + 32) / AH];

// The plants of a biome, in the order kern/woods.h has where each grows (its city, alpine, islands, rim, desert: add or move one
// here and there together; NGROW). kind: what addTrees({kind}) maps to.
// Each group: sp (flora.js SPECIES builder), opts, variants; ages: each variant's age class in turn ('y' young, 'm'
// mature, 'o' old: flora.js AGE), the size mix; street: a city's street trees are drawn from these groups' variants
// (streetTrees.js, by trunk size); align: turned along the forest's edge (hedges); minQ: only from this
// quality up (loc.q: 0 Low .. 3 Ultra). Shapes traced from reference photos (habit: crown width / height, crown base,
// branching), see flora.js SPECIES.
export function biome(loc) {
  const q = loc.q ?? 0;
  return biomeAll(loc).map((g, at) => Object.assign(g, { at })).filter((g) => !(g.minQ > q)); // (at: its place in the biome's list)
}
export function biomeAll(loc) {
  if (loc.id === 'city') {
    // New York (#564 T1, the owner: species right for the place, many sizes, bushes; not the census layout): the
    // street trees' common species (London plane, honey locust, pin oak, Norway maple, callery pear, littleleaf linden)
    // in the parks too, shrubs and clipped hedges along the parks' edges, saplings under the canopy from Medium up
    // street trees limbed up (flora.js decid o.clear): no leaves under 0.3 of the tree's height, ~4-6 m on a grown one
    // as planted (streetTrees.js scales), over the roadway's 4.3 m; a young one's 1.5-2.5 m over the pavement
    const CLEAR = 0.3;
    return [
      { sp: 'decid', kind: 'broadleaf', street: true, opts: { form: 'plane', clear: CLEAR }, variants: 3, ages: ['m', 'y', 'o'] },
      { sp: 'decid', street: true, opts: { form: 'oak', clear: CLEAR }, variants: 2, ages: ['m', 'o'] },
      { sp: 'decid', street: true, opts: { form: 'maple', clear: CLEAR }, variants: 2, ages: ['m', 'y'] },
      { sp: 'decid', street: true, opts: { form: 'linden', clear: CLEAR }, variants: 2, ages: ['m', 'o'] },
      { sp: 'decid', street: true, opts: { form: 'locust', clear: CLEAR }, variants: 2, ages: ['m', 'y'] },
      { sp: 'decid', street: true, opts: { form: 'pear', clear: CLEAR }, variants: 2, ages: ['m', 'y'] },
      { sp: 'shrub', kind: 'shrub', opts: { s: 0.9, uv: UV.broad, tint: [0.42, 0.5, 0.3] }, variants: 2 }, // privet, yew, boxwood
      { sp: 'shrub', opts: { s: 0.7, uv: UV.broad, tint: [0.4, 0.48, 0.3], bloom: [1.25, 0.55, 0.75], bp: 0.35 }, variants: 1 }, // azalea
      { sp: 'shrub', opts: { hedge: true, s: 0.8, uv: UV.broad, tint: [0.38, 0.47, 0.28] }, variants: 2, align: true },
      { sp: 'decid', opts: { form: 'maple', age: 'y', sapling: true }, variants: 2, denseOnly: true, minQ: 1 }, // saplings under the canopy
    ];
  }
  if (loc.id === 'alpine') {
    // zonation: mixed broadleaf in the valley -> spruce -> larch -> krummholz -> rock and snow
    return [
      { sp: 'spruce', kind: 'conifer', variants: 3, ages: ['m', 'y', 'o'] },
      { sp: 'spruce', opts: { fir: true, h: 22, hv: 10, w: 0.17, tint: [0.34, 0.42, 0.36] }, variants: 2, ages: ['m', 'o'] }, // silver fir, lower down
      { sp: 'spruce', opts: { h: 7, hv: 6, w: 0.28, base: 0.02, tint: [0.46, 0.52, 0.42] }, variants: 2 },
      { sp: 'spruce', opts: { larch: true, h: 17, w: 0.17, tint: [0.62, 0.66, 0.4] }, variants: 2 },
      { sp: 'spruce', opts: { krumm: true, h: 1.8, hv: 2, w: 0.5, base: 0, tint: [0.42, 0.48, 0.4] }, variants: 2 },
      { sp: 'decid', kind: 'broadleaf', opts: { form: 'beech' }, variants: 3, ages: ['m', 'y', 'o'] },
      { sp: 'broadleaf', opts: { birch: true, h: 9, tint: [0.56, 0.6, 0.38] }, variants: 2 },
      { sp: 'shrub', kind: 'shrub', opts: { s: 1.4, uv: UV.birch, tint: [0.46, 0.52, 0.34] }, variants: 2 }, // green alder, hazel
      { sp: 'shrub', opts: { s: 0.45, uv: UV.juniper, tint: [0.36, 0.44, 0.3], bloom: [1.3, 0.5, 0.6], bp: 0.3 }, variants: 2 }, // alpenrose, by the tree line
      { sp: 'log', variants: 1, denseOnly: true },
      { sp: 'dead', variants: 1 },
      { sp: 'rock', opts: { tint: loc.real ? [0.6, 0.61, 0.64] : [0.34, 0.35, 0.4], moss: [0.16, 0.2, 0.08] }, variants: 3, rock: true },
    ];
  }
  if (loc.id === 'islands') {
    return [
      // coconut palms: groves along the beaches, scattered inland; and (#567) the motus, the reef islets a metre or two above
      // the water, solid palm groves wherever the photo is green (e.F), from 0.4 m up
      { sp: 'palm', kind: 'palm', variants: 5 },
      // rainforest canopy: big-leaved trees, dense, with smaller understorey trees at the edges
      { sp: 'decid', kind: 'broadleaf', opts: { form: 'raintree' }, variants: 2, ages: ['m', 'o'] },
      { sp: 'decid', opts: { form: 'almond' }, variants: 2, ages: ['m', 'y'] }, // tropical almond (Terminalia): tiered
      { sp: 'pandanus', variants: 2 },
      { sp: 'broadleaf', opts: { h: 9, hv: 4, uv: UV.broad, tint: [0.44, 0.56, 0.34] }, variants: 2 },
      { sp: 'shrub', kind: 'shrub', opts: { s: 1.3, uv: UV.tropic, tint: [0.44, 0.58, 0.36] }, variants: 2 },
      { sp: 'shrub', opts: { s: 1.0, uv: UV.broad, tint: [0.4, 0.55, 0.32], bloom: [1.5, 0.45, 0.4], bp: 0.25 }, variants: 1 }, // hibiscus
      { sp: 'rock', opts: { tint: [0.4, 0.38, 0.37], moss: [0.2, 0.26, 0.1] }, variants: 2, rock: true },
    ];
  }
  if (loc.id === 'rim') {
    // the Grand Canyon (real altitudes): open ponderosa pine forest on the rims, pinyon-juniper woodland below
    // ~2150 m and on the canyon's upper terraces, then sparse desert scrub down to the river. No saguaros here.
    return [
      { sp: 'pine', kind: 'conifer', variants: 3, ages: ['m', 'y', 'o'] },
      { sp: 'juniper', opts: { tint: [0.78, 0.82, 0.62] }, variants: 3 },
      { sp: 'pine', opts: { pinyon: true }, variants: 2, ages: ['m', 'y'] },
      { sp: 'juniper', opts: { h: 4, tint: [0.62, 0.7, 0.48] }, variants: 2 },
      { sp: 'shrub', kind: 'shrub', opts: { sage: true, s: 0.8, uv: UV.juniper, tint: [0.92, 0.98, 0.86] }, variants: 2 }, // big sagebrush
      { sp: 'shrub', opts: { scrub: true, s: 0.8, tint: [0.72, 0.72, 0.56] }, variants: 2 },
      { sp: 'dead', variants: 1 },
      { sp: 'rock', opts: { tint: [0.95, 0.8, 0.68] }, variants: 4, rock: true }, // pale Kaibab limestone / sandstone
    ];
  }
  // desert: pinyon-juniper woodland on the mesas, saguaro and scrub on the flats, cottonwoods along the river
  return [
    { sp: 'saguaro', variants: 3 },
    { sp: 'juniper', kind: 'conifer', opts: { tint: [0.95, 0.9, 0.66] }, variants: 3 },
    { sp: 'juniper', opts: { h: 5, tint: [0.85, 0.85, 0.6] }, variants: 2 },
    { sp: 'shrub', kind: 'shrub', opts: { scrub: true, s: 1.2, tint: [0.72, 0.72, 0.58] }, variants: 2 },
    { sp: 'dead', variants: 1 },
    { sp: 'broadleaf', kind: 'broadleaf', opts: { h: 13, spread: 1.2, tint: [0.56, 0.6, 0.34] }, variants: 3 },
    { sp: 'rock', opts: { tint: [0.85, 0.7, 0.62] }, variants: 4, rock: true },
  ];
}
