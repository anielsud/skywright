// Per-place looks of the aerial-photo ground (shaders.js realGround), kept out of realworld.js's place table: that file
// is in the road network's bake key (netBake.js NET_CODE), so an edit there would stale every place's net bake.
//   grade: { sat, gain, tint }: the photo's saturation, brightness and colour after its white balance (World.groundWB),
//   by day. The tone curve (ACES) greys bright warm colours and turns orange to yellow: the Grand Canyon's red rock came
//   out cream. Matched looking straight down from 3 km against the imagery itself (#565): hue 32 / saturation 0.40 /
//   value 0.74 (the photo 33 / 0.37 / 0.63; aerial photos of the canyon 21 / 0.44 / 0.73; before 43 / 0.11 / 0.74).
//   rock: the rock layers on steep faces (shaders.js rockBands), which the photo seen from above can't show.
//     bands: [bottom altitude m, sRGB colour as a photo would show it], lowest first (at most ROCK_N); at: the point
//     where those altitudes hold; rise: how much the layers climb per metre to the north; amount: how much of the
//     band colour on a steep face (the rest the photo).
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
    // photos' ~205,145,110). The layers rise to the north: the North Rim's Kaibab is ~330 m higher, 16 km away (the
    // game's own heights: 2,100 vs 2,430 m).
    rock: {
      at: [-6975, -9273], rise: 0.02, amount: 0.8,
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
};
const NONE = {};
export function placeLook(id) { return LOOKS[id] || NONE; }

// shaders.js rockBands' uniforms for place loc (rockK.w 0: none)
export function rockUniforms(loc) {
  const r = placeLook(loc.id).rock, band = Array.from({ length: ROCK_N }, () => new THREE.Vector4(0, 0, 0, 1e5)), k = new THREE.Vector4(0, 0, 0, 0), rim = new THREE.Vector4(1, 1, 1, 0);
  if (r) {
    r.bands.slice(0, ROCK_N).forEach(([h, hex], i) => { const c = new THREE.Color(hex); band[i].set(c.r, c.g, c.b, h); }); // (THREE.Color from hex: linear, as the photo's colour in the shader)
    const th = THREE.MathUtils.degToRad(loc.north || 0), nx = -Math.sin(th) * r.rise, nz = -Math.cos(th) * r.rise; // (north in the game's frame: realworld.js captureSun)
    k.set(nx, nz, -(nx * r.at[0] + nz * r.at[1]), r.amount);
    if (r.rim) { const c = new THREE.Color(r.rim.colour), l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; const d = (r.rim.dim ?? 1) / l; rim.set(c.r * d, c.g * d, c.b * d, r.rim.mix); }
  }
  return { rockBand: { value: band }, rockK: { value: k }, rockSun: { value: new THREE.Vector4(0, 1, 0, 0) }, rockRim: { value: rim } }; // (rockSun: World.groundWB)
}
