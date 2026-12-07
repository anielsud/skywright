// Per-place looks of the aerial-photo ground (shaders.js realGround), kept out of realworld.js's place table: that file
// is in the road network's bake key (netBake.js NET_CODE), so an edit there would stale every place's net bake.
//   grade: { sat, gain, tint }: the photo's saturation, brightness and colour after its white balance (World.groundWB),
//   by day. The tone curve (ACES) greys bright warm colours and turns orange to yellow: the Grand Canyon's red rock came
//   out cream. Matched looking straight down from 3 km against the imagery itself (#565): hue 32 / saturation 0.40 /
//   value 0.74 (the photo 33 / 0.37 / 0.63; aerial photos of the canyon 21 / 0.44 / 0.73; before 43 / 0.11 / 0.74).
//   rock: the rock layers on steep faces (shaders.js rockBands), which the photo seen from above can't show.
//     bands: [bottom altitude m, sRGB colour as a photo would show it], lowest first (at most ROCK_N); tilt: points
//     [x, z, dy] where the layers sit dy m above the table (a plane is fitted through them: least squares); amount: how
//     much of the band colour on a steep face (the rest the photo).
//     cliff: the close-range rock on steep faces (shaders.js rockBands; it fades out as a pixel grows past its scale):
//     { cycle: m from one ledge to the next, ledge: how dark the shade under a ledge and how pale its lip, joint: how
//     dark the vertical cracks, bed: the thin beds' and the cycles' tone }
//     face (#566 v2; none: the canyon's look): { shade / lit: a wall's colour factor turned from the sun / in it (rgb),
//     streak: how dark the water streaks down the faces, veg: [colour, amount] of the grass on the ledges, beds: the
//     limestone's beds' tone, rust: the rust stains between the streaks, irregular: 0..1 how far the thin beds wander and
//     break up (#597) }; with it the close-range terms fade by each
//     pixel's footprint (distance, smooth normal), not fwidth (constant over each 20 m triangle: a brick grid)
//     relief (shaders.js rockRelief; none: no relief): { tile: the relief texture's height on the wall (m), strength: its
//     tilt of the normal, far: the distance (m) it's gone by, stone: 0 the canyon's ledges, 1 the limestone's beds }
import * as THREE from 'three';
import { ROCK_N } from './shaders.js';

const LOOKS = {
  canyon: {
    grade: { sat: 1.15, gain: 0.75, tint: [1, 0.82, 0.85] },
    // the far forest canopy (farCanopy.js) past the trees' reach: the photo there is crowns and bright soil together, much
    // paler than the dark pines in front of it; its colour taken this much of the way to theirs (#565: the forest seemed
    // to stop at 2.5 km)
    canopy: { tree: 0x2a3424, mix: 0.55 },
    // the streamed ground past the core's edge (tiles.js), where most of the canyon is: texels per 5.5 km tile at full
    // detail (Low's 96: a vertex every 115 m, so its walls were round hills; 192: 57 m, and the walls' light from 29 m)
    tiles: { texR: 192 },
    // The South Rim section at Grand Canyon Village (the Bright Angel Trail: rim 2,103 m, Plateau Point on the Tonto
    // Platform 1,140 m, the river at Phantom Ranch 732 m). Colours from aerial photos of the walls (Wikimedia Commons:
    // 'Grand Canyon (Arizona, USA), Luftaufnahme -- 2012', and Mather Point 2013), the reds and the gorge ~25% darker: in
    // the game they come out that much brighter (checked on the drawn walls: Supai/Redwall 194,118,81 against the
    // photos' ~205,145,110). The layers rise to the north and the east: the rim is the Kaibab's top, and the game's own
    // heights put it at 2,113 m by the Village, 2,181 m by the jump and 2,461 m on the North Rim. (#565 v3: a rise to the
    // north alone put the jump's side canyon, 2,181 down to 1,973 m, all in the Kaibab, one pale band.)
    rock: {
      tilt: [[-6975, -9273, 0], [1351, -10133, 68], [-17216, -22439, 348]], amount: 0.8,
      // traced from photos of the walls below the South Rim (Wikimedia Commons: 'Grand Canyon National Park- Trail through
      // Kaibab Limestone 0493', 'Top of Bright Angel Trail 0084', 'Cliffs of Coconino Sandstone on Bright Angel Trail'):
      // ledges every ~8-10 m, each a cliff of grey-tan limestone over a dark undercut (~0.35 of the face), a pale lip, a
      // scrubby bench; cracks every few metres down the cliffs; beds alternately grey and cream
      cliff: { cycle: 9, ledge: 1, joint: 1, bed: 1 },
      relief: { tile: 27, strength: 0.7, far: 2500, stone: 0 }, // (the ledges' relief: three 9 m cycles a tile, as cliff.cycle)
      // the rims' open ground: brown needle litter and dry grass between the pinyon, juniper and ponderosa (photos of the
      // South Rim's forest floor), not the photo's olive-yellow after the grade (#565 v2: 143,118,51 beside the run-up)
      rim: { colour: 0x6c6656, mix: 0.7, dim: 0.75 },
      bands: [
        [-1e4, 0x3c3632], // Vishnu Schist: the dark inner gorge
        [1067, 0x6e5040], // Tapeats Sandstone: a brown ledge
        [1128, 0x8a7a5c], // Bright Angel Shale: the grey-green Tonto Platform
        [1234, 0x7a6858], // Muav Limestone
        [1295, 0x8c4a36], // Redwall Limestone: the big cliff, grey stained red
        [1463, 0x804234], // Supai Group: red ledges and slopes
        [1737, 0x723c30], // Hermit Formation: deep red slope
        [1829, 0xb89472], // Coconino Sandstone: the pale cliff band
        [1935, 0xa08668], // Toroweap Formation
        [2012, 0xb8946f], // Kaibab Limestone: the cream rim
      ],
    },
  },
  // Lauterbrunnen (#566): a U-shaped glacial valley cut into limestone, its walls sheer for 300-500 m.
  lauterbrunnen: {
    // Sentinel-2's forest and shaded slopes read blue-green under the game's light, the meadows emerald: warmer and a
    // little less saturated (the valley's own photos: yellow-green meadows, dark spruce; Medium with it near them too)
    grade: { sat: 0.92, tint: [1.5, 1.05, 0.72] }, // (#566 look pass: the sunlit meadows yellow-green, as the photos; was 1.12 / 1 / 0.94, red came out 62 on the floor where the photos show ~150)
    // #566 look pass, against the valley's photos (deep blue-grey shade on the walls beside bright yellow-green sunlit
    // meadows; distant ridges blue-grey and paler, the snow crisp): light: the sun's and the sky fill's strength (by day);
    // haze: { k: the haze's density x, height: its scale height m (the default 750 m left the ridges at 2-3 km clear),
    // base: its reference altitude m, blue: how much bluer than the default it scatters }. Uniforms only, every tier.
    light: { sun: 1.1, sky: 0.8 },
    haze: { k: 1.5, height: 1500, base: 600, blue: 1.4 },
    // traced from photos of the walls (Wikimedia Commons: 'Stechelberg in Lauterbrunnen Valley ... Lauterbrunnen Wall',
    // 'DJI_0267-Lauterbrunnen Valley'): the Malm (Quinten) limestone cliffs pale grey-cream in sun (~210,210,200), blue-grey
    // in shade, with dark water streaks down them and rust stains, grassy and wooded ledges; above them the darker shales
    // and marls of the terraces (Mürren, Wengen), and the high peaks' grey limestone and gneiss
    rock: {
      // (rock on the walls only: the steep meadows stay green; a wide ramp, so the forest thins into the walls' feet and tops)
      tilt: [[0, 0, 0]], amount: 0.85, bench: 0, steep: [0.28, 0.6],
      cliff: { cycle: 30, ledge: 0.08, joint: 0, bed: 0.25 }, // (thick beds, faint ledges; the streaks and the ledges' growth: face)
      relief: { tile: 48, strength: 0.6, far: 2500, stone: 1 }, // (the limestone's beds (~5 m) and joints)
      // #566 v2, measured against the Stechelberg photo (shaded walls ~55,75,97, sunlit ~215,213,205): walls in shade
      // blue-grey (the sky light), in sun a pale neutral grey (the grade's warm tint above is taken back out by the
      // bluish band colour); dark water streaks down the faces, a little rust between them, grassy ledges
      face: { shade: [0.24, 0.38, 0.68], lit: [0.72, 0.92, 1.36], streak: 0.3, veg: [0x4a5a2a, 0.85], beds: 0.04, rust: 0.5, irregular: 1 },
      bands: [
        [-1e4, 0x969ca4], // Quinten limestone: the valley's walls
        [1450, 0x8e897e], // shales and marls above the walls
        [2100, 0xa29e94], // the high limestone (Schilthorn, the Lauterbrunnen Wall's crest)
        [3000, 0x8c8a86], // gneiss: the Jungfrau massif
      ],
    },
    // the valley's big falls (waterfalls.js), from their Wikipedia (de) coordinates, snapped to the wall there. w: the
    // stream's width at the lip (m); max: the drop drawn (Trümmelbach falls inside the rock: only its outflow shows; the others their real drop: the 2 m
    // cliff detail's walls run on above some lips, #597)
    // the rivers and streams (streams.js, osm.json streams): the glacier water's milky grey-turquoise in sun (photos of the
    // Weisse Lütschine at Lauterbrunnen and Stechelberg) and its pale gravel banks
    streams: { water: 0x5aa7a8, bank: 0xa9a79e },
    falls: [
      { name: 'Staubbach', lat: 46.58965, lon: 7.905505, w: 14, max: 300 }, // 297 m free fall over the village
      { name: 'Trümmelbach', lat: 46.5695875, lon: 7.91394444, w: 10, max: 35 },
      { name: 'Mürrenbach', lat: 46.55521667, lon: 7.89710833, w: 10, max: 420 }, // 417 m in steps down to Stechelberg
      { name: 'Mattenbach', lat: 46.546543, lon: 7.909857, w: 8 },
    ],
  },
  // Bora Bora (#567): a drowned volcano's remains. Mount Otemanu (727 m) and Pahia (661 m) are dark basalt towers and
  // ridges, sheer for 200-400 m, with jungle up to the foot of the cliffs and in green tufts on every ledge
  islands: {
    // Sentinel-2's slopes come out emerald under the game's light (#567 item 5); the island's photos are deep, slightly
    // yellow jungle greens
    grade: { sat: 0.85, tint: [1.08, 1, 0.92] },
    // the towers stand 2-6 km from most of the lagoon, on the streamed tiles: a vertex every 57 m, not Low's 115 (round
    // humps), as the canyon's walls
    tiles: { texR: 192 },
    // traced from photos of Otemanu (Wikimedia Commons: 'Mount Otemanu, Bora Bora - French Polynesia', 'Bora Bora' aerial):
    // the walls dark grey-brown basalt (sun ~120,118,110, shade ~45,52,60), stacked lava flows (thin beds a few metres
    // apart, the odd thick one), streaked dark where water runs, and green on every ledge that holds soil
    rock: {
      tilt: [[0, 0, 0]], amount: 0.9, bench: 0, steep: [0.2, 0.45],
      cliff: { cycle: 14, ledge: 0.25, joint: 0.4, bed: 0.3 },
      relief: { tile: 48, strength: 0.7, far: 2500, stone: 1 },
      face: { shade: [0.38, 0.42, 0.5], lit: [0.95, 0.95, 0.97], streak: 0.35, veg: [0x3a5a22, 0.8], beds: 0.06, rust: 0.15 },
      bands: [
        [-1e4, 0x3c3a38], // basalt flows
        [520, 0x484642], // the summit towers: a little paler, weathered
      ],
    },
  },
};
const NONE = {};
export function placeLook(id) { return LOOKS[id] || NONE; }

// shaders.js rockBands' uniforms for place loc (rockK.w 0: none)
export function rockUniforms(loc) {
  const r = placeLook(loc.id).rock, band = Array.from({ length: ROCK_N }, () => new THREE.Vector4(0, 0, 0, 1e5)), k = new THREE.Vector4(0, 0, 0, 0), rim = new THREE.Vector4(1, 1, 1, 0), cliff = new THREE.Vector4(10, 0, 0, 0), opt = new THREE.Vector4(0.4, 0.03, 0.3, 0);
  if (r) {
    r.bands.slice(0, ROCK_N).forEach(([h, hex], i) => { const c = new THREE.Color(hex); band[i].set(c.r, c.g, c.b, h); }); // (THREE.Color from hex: linear, as the photo's colour in the shader)
    const [nx, nz, c0] = fitPlane(r.tilt); k.set(nx, nz, c0, r.amount); // (the shader: y - dot(p.xz, k.xy) - k.z)
    if (r.cliff) cliff.set(r.cliff.cycle, r.cliff.ledge, r.cliff.joint, r.cliff.bed);
    if (r.steep) opt.set(r.bench ?? 0.4, r.steep[0], r.steep[1], 0);
    if (r.rim) { const c = new THREE.Color(r.rim.colour), l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; const d = (r.rim.dim ?? 1) / l; rim.set(c.r * d, c.g * d, c.b * d, r.rim.mix); }
  }
  const F = r?.face || {}, shd = new THREE.Vector4(...(F.shade || [0.46, 0.4, 0.42]), F.shade ? 1 : 0), lit = new THREE.Vector4(...(F.lit || [1.08, 1.0, 0.94]), F.streak || 0);
  const veg = F.veg ? new THREE.Vector4(...new THREE.Color(F.veg[0]).toArray(), F.veg[1]) : new THREE.Vector4(0, 0, 0, 0), face = new THREE.Vector4(F.beds || 0, F.rust || 0, F.irregular || 0, 0);
  const rel = r?.relief ? new THREE.Vector4(1 / r.relief.tile, r.relief.strength, r.relief.far, r.relief.stone) : new THREE.Vector4(0, 0, 0, 0);
  return { rockRel: { value: rel }, rockBand: { value: band }, rockK: { value: k }, rockSun: { value: new THREE.Vector4(0, 1, 0, 0) }, rockRim: { value: rim }, rockCliff: { value: cliff }, rockOpt: { value: opt }, rockShd: { value: shd }, rockLit: { value: lit }, rockVeg: { value: veg }, rockFace: { value: face } }; // (rockSun: World.groundWB)
}

// dy = a x + b z + c through the points [x, z, dy] (least squares; one point: level, two: along the line between them)
export function fitPlane(pts) {
  const n = pts.length, mx = pts.reduce((s, q) => s + q[0], 0) / n, mz = pts.reduce((s, q) => s + q[1], 0) / n, my = pts.reduce((s, q) => s + q[2], 0) / n;
  let xx = 0, xz = 0, zz = 0, xy = 0, zy = 0;
  for (const [x, z, y] of pts) { const X = x - mx, Z = z - mz, Y = y - my; xx += X * X; xz += X * Z; zz += Z * Z; xy += X * Y; zy += Z * Y; }
  const det = xx * zz - xz * xz; let a = 0, b = 0;
  if (Math.abs(det) > 1e-6 * (xx * zz + 1)) { a = (xy * zz - zy * xz) / det; b = (zy * xx - xy * xz) / det; } else if (xx + zz > 0) { a = xy / (xx + zz); b = zy / (xx + zz); } // (in a line: the slope along it)
  return [a, b, my - a * mx - b * mz];
}
