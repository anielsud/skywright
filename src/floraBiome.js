// Flora's atlas regions and its biomes (#404 step 5): plain data and functions, no three.js, so a stream pool worker
// (floraWork.js) evaluates the same species densities as the page (flora.js).
import { smoothstep } from './noise.js';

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
export function biome(loc, wl) {
  const sn = loc.snowline;
  if (loc.id === 'alpine') {
    // zonation: mixed broadleaf in the valley -> spruce -> larch -> krummholz -> rock and snow
    const tl = sn - 170, z = (e, a, b, c, d) => smoothstep(a, b, e.h) * (1 - smoothstep(c, d, e.h)), ok = (s, a = 0.3, b = 0.5) => 1 - smoothstep(a, b, s);
    return [
      { sp: 'spruce', kind: 'conifer', variants: 4, dens: (e) => e.F * e.C * 1.05 * z(e, -1e3, -1e3, tl - 420, tl - 180) * (0.55 + 0.45 * smoothstep(200, 450, e.h)) * ok(e.s, 0.3, 0.5) },
      { sp: 'spruce', opts: { h: 7, hv: 6, w: 0.28, base: 0.02, tint: [0.46, 0.52, 0.42] }, variants: 2, dens: (e) => (e.E * 0.55 + e.F * (1 - e.C) * 0.25) * z(e, -1e3, -1e3, tl - 250, tl - 80) * ok(e.s) },
      { sp: 'spruce', opts: { larch: true, h: 17, w: 0.17, tint: [0.62, 0.66, 0.4] }, variants: 2, dens: (e) => (e.F * 0.35 + 0.02) * z(e, tl - 520, tl - 380, tl - 120, tl) * ok(e.s, 0.45, 0.65) },
      { sp: 'spruce', opts: { krumm: true, h: 1.8, hv: 2, w: 0.5, base: 0, tint: [0.42, 0.48, 0.4] }, variants: 2, dens: (e) => (0.1 + e.F * 0.4) * z(e, tl - 240, tl - 120, tl + 20, tl + 110) * ok(e.s, 0.5, 0.7) },
      { sp: 'broadleaf', kind: 'broadleaf', opts: { tint: [0.4, 0.47, 0.3] }, variants: 3, dens: (e) => (e.F * e.C * 0.55 + e.open * 0.006 + 0.5 * e.riv) * (1 - smoothstep(380, 600, e.h)) * ok(e.s, 0.25, 0.4) },
      { sp: 'broadleaf', opts: { birch: true, h: 9, tint: [0.56, 0.6, 0.38] }, variants: 2, dens: (e) => (e.E * 0.15 + 0.015 + 0.2 * e.riv) * (1 - smoothstep(550, 800, e.h)) * ok(e.s, 0.25, 0.4) },
      { sp: 'shrub', kind: 'shrub', opts: { uv: UV.birch, tint: [0.46, 0.52, 0.34] }, variants: 2, dens: (e) => (0.03 + e.E * 0.25 + e.F * 0.06) * (1 - smoothstep(sn - 100, sn, e.h)) * ok(e.s, 0.4, 0.6) },
      { sp: 'log', variants: 2, denseOnly: true, dens: (e) => e.F * e.C * 0.02 * (1 - smoothstep(tl - 200, tl, e.h)) * ok(e.s) },
      { sp: 'dead', variants: 1, dens: (e) => (0.002 + e.F * 0.005) * z(e, 300, 500, tl - 50, tl + 50) },
      { sp: 'rock', opts: { tint: [0.34, 0.35, 0.4], moss: [0.16, 0.2, 0.08] }, variants: 3, rock: true, dens: (e) => (0.02 + 0.22 * smoothstep(0.22, 0.5, e.s) + 0.12 * smoothstep(sn - 500, sn - 200, e.h) + e.F * 0.015) * (1 - smoothstep(sn - 120, sn + 40, e.h)) },
    ];
  }
  if (loc.id === 'islands') {
    const ok = (s, a = 0.45, b = 0.65) => 1 - smoothstep(a, b, s);
    return [
      // coconut palms: groves along the beaches, scattered inland
      { sp: 'palm', kind: 'palm', variants: 5, dens: (e) => (0.75 * smoothstep(0.8, 2, e.wl) * (1 - smoothstep(14, 40, e.wl)) * (0.35 + 0.65 * e.C) + e.F * 0.1 * (1 - smoothstep(40, 90, e.wl)) + e.open * 0.01) * ok(e.s, 0.3, 0.5) },
      // rainforest canopy: big-leaved trees, dense, with smaller understorey trees at the edges
      { sp: 'broadleaf', kind: 'broadleaf', opts: { h: 14, hv: 8, spread: 1.15, uv: UV.tropic, tint: [0.42, 0.55, 0.36] }, variants: 3, dens: (e) => (e.F * (0.5 + 0.6 * e.C) + 0.02) * smoothstep(6, 16, e.wl) * ok(e.s) },
      { sp: 'broadleaf', opts: { h: 9, hv: 4, uv: UV.broad, tint: [0.44, 0.56, 0.34] }, variants: 2, dens: (e) => (e.E * 0.5 + e.F * 0.25 + 0.01) * smoothstep(4, 10, e.wl) * ok(e.s) },
      { sp: 'shrub', kind: 'shrub', opts: { uv: UV.tropic, tint: [0.44, 0.58, 0.36] }, variants: 2, dens: (e) => (0.07 + e.E * 0.3) * smoothstep(1.5, 4, e.wl) * ok(e.s, 0.5, 0.7) },
      { sp: 'rock', opts: { tint: [0.4, 0.38, 0.37], moss: [0.2, 0.26, 0.1] }, variants: 2, rock: true, dens: (e) => 0.008 + 0.25 * smoothstep(0.3, 0.55, e.s) },
    ];
  }
  if (loc.id === 'rim') {
    // the Grand Canyon (real altitudes): open ponderosa pine forest on the rims, pinyon-juniper woodland below
    // ~2150 m and on the canyon's upper terraces, then sparse desert scrub down to the river. No saguaros here.
    const z = (e, a, b, c, d) => smoothstep(a, b, e.h) * (1 - smoothstep(c, d, e.h)), ok = (s, a = 0.3, b = 0.5) => 1 - smoothstep(a, b, s);
    return [
      { sp: 'spruce', kind: 'conifer', opts: { larch: true, h: 17, hv: 13, w: 0.2, base: 0.32, tint: [0.42, 0.47, 0.3] }, variants: 3, dens: (e) => e.F * (0.3 + 0.7 * e.C) * 0.85 * z(e, 1950, 2150, 9e3, 9e3) * ok(e.s, 0.3, 0.5) },
      { sp: 'juniper', opts: { tint: [0.78, 0.82, 0.62] }, variants: 3, dens: (e) => (0.015 + e.F * 0.5 * (0.4 + 0.6 * e.C)) * z(e, 1150, 1350, 2150, 2400) * ok(e.s, 0.35, 0.55) },
      { sp: 'juniper', opts: { h: 4, tint: [0.62, 0.7, 0.48] }, variants: 2, dens: (e) => e.F * 0.3 * z(e, 1500, 1700, 2250, 2450) * ok(e.s, 0.35, 0.55) },
      { sp: 'shrub', kind: 'shrub', opts: { scrub: true, s: 0.8, tint: [0.72, 0.72, 0.56] }, variants: 2, dens: (e) => (0.06 + 0.25 * e.F) * ok(e.s, 0.35, 0.6) },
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
