// What is worked out by eye or by search for each place and kept: the looks of its ground and its air, where its marina, stunt park, canyon jump and water park stand, and the kinds of weather there are.
// JSON with remarks, as places.h (which says what a place is): the page reads the same text (src/placeK.js), C++ what it wants of it. Colours are "#rrggbb".
#pragma once
#include "places.h"
// Per-place looks of the aerial-photo ground (src/placeLook.js makes the shaders' numbers of its rock)
//   grade: { sat, gain, tint }: the photo's saturation, brightness and colour after its white balance (weather.h balance), by day. The tone curve (ACES) greys bright warm colours and turns orange
//   to yellow: the Grand Canyon's red rock came out cream. Matched looking straight down from 3 km against the imagery itself (#565): hue 32 / saturation 0.40 / value 0.74 (the photo 33 / 0.37 /
//   0.63; aerial photos of the canyon 21 / 0.44 / 0.73; before 43 / 0.11 / 0.74).
//   rock: the rock layers on steep faces (shaders.js rockBands), which the photo seen from above can't show.
//     bands: [bottom altitude m, sRGB colour as a photo would show it], lowest first (at most ROCK_N); tilt: points [x, z, dy] where the layers sit dy m above the table (a plane is fitted through
//     them: least squares); amount: how much of the band colour on a steep face (the rest the photo).
//     cliff: the close-range rock on steep faces (rockBands; it fades out as a pixel grows past its scale): { cycle: m from one ledge to the next, ledge: how dark the shade under a ledge and how
//     pale its lip, joint: how dark the vertical cracks, bed: the thin beds' and the cycles' tone }
//     face (#566 v2; none: the canyon's look): { shade / lit: a wall's colour factor turned from the sun / in it (rgb), streak: how dark the water streaks down the faces, veg: [colour, amount] of
//     the grass on the ledges, beds: the limestone's beds' tone, rust: the rust stains between the streaks, irregular: 0..1 how far the thin beds wander and break up (#597) }; with it the
//     close-range terms fade by each pixel's footprint (distance, smooth normal), not fwidth (constant over each 20 m triangle: a brick grid)
//     relief (shaders.js rockRelief; none: no relief): { tile: the relief texture's height on the wall (m), strength: its tilt of the normal, far: the distance (m) it's gone by, stone: 0 the
//     canyon's ledges, 1 the limestone's beds }
static const char LOOKS[] = R"LOOKS({
  "canyon": {
    "grade": { "sat": 1.15, "gain": 0.75, "tint": [1, 0.82, 0.85] },
    /* the far forest canopy (farCanopy.js) past the trees' reach: the photo there is crowns and bright soil together, much */
    /* paler than the dark pines in front of it; its colour taken this much of the way to theirs (#565: the forest seemed */
    /* to stop at 2.5 km) */
    /* steep: none of it where the ground falls more than this x a cell's width: hung over the walls it hid their red rock behind big flat brown triangles */
    "canopy": { "tree": "#2a3424", "mix": 0.55, "steep": 0.35 },
    /* the streamed ground past the core's edge (tiles.js), where most of the canyon is: texels per 5.5 km tile at full */
    /* detail (Low's 96: a vertex every 115 m, so its walls were round hills; 192: 57 m, and the walls' light from 29 m) */
    "tiles": { "texR": 192 },
    /* The South Rim section at Grand Canyon Village (the Bright Angel Trail: rim 2,103 m, Plateau Point on the Tonto */
    /* Platform 1,140 m, the river at Phantom Ranch 732 m). Colours from aerial photos of the walls (Wikimedia Commons: */
    /* 'Grand Canyon (Arizona, USA), Luftaufnahme -- 2012', and Mather Point 2013), the reds and the gorge ~25% darker: in */
    /* the game they come out that much brighter (checked on the drawn walls: Supai/Redwall 194,118,81 against the */
    /* photos' ~205,145,110). The layers rise to the north and the east: the rim is the Kaibab's top, and the game's own */
    /* heights put it at 2,113 m by the Village, 2,181 m by the jump and 2,461 m on the North Rim. (#565 v3: a rise to the */
    /* north alone put the jump's side canyon, 2,181 down to 1,973 m, all in the Kaibab, one pale band.) */
    "rock": {
      "tilt": [[-6975, -9273, 0], [1351, -10133, 68], [-17216, -22439, 348]], "amount": 0.8,
      /* traced from photos of the walls below the South Rim (Wikimedia Commons: 'Grand Canyon National Park- Trail through */
      /* Kaibab Limestone 0493', 'Top of Bright Angel Trail 0084', 'Cliffs of Coconino Sandstone on Bright Angel Trail'): */
      /* ledges every ~8-10 m, each a cliff of grey-tan limestone over a dark undercut (~0.35 of the face), a pale lip, a */
      /* scrubby bench; cracks every few metres down the cliffs; beds alternately grey and cream */
      "cliff": { "cycle": 9, "ledge": 1, "joint": 1, "bed": 1 },
      "relief": { "tile": 27, "strength": 0.7, "far": 2500, "stone": 0 }, /* (the ledges' relief: three 9 m cycles a tile, as cliff.cycle) */
      /* the rims' open ground: brown needle litter and dry grass between the pinyon, juniper and ponderosa (photos of the */
      /* South Rim's forest floor), not the photo's olive-yellow after the grade (#565 v2: 143,118,51 beside the run-up) */
      "rim": { "colour": "#6c6656", "mix": 0.7, "dim": 0.75 },
      "bands": [
        [-1e4, "#3c3632"], /* Vishnu Schist: the dark inner gorge */
        [1067, "#6e5040"], /* Tapeats Sandstone: a brown ledge */
        [1128, "#8a7a5c"], /* Bright Angel Shale: the grey-green Tonto Platform */
        [1234, "#7a6858"], /* Muav Limestone */
        [1295, "#8c4a36"], /* Redwall Limestone: the big cliff, grey stained red */
        [1463, "#804234"], /* Supai Group: red ledges and slopes */
        [1737, "#723c30"], /* Hermit Formation: deep red slope */
        [1829, "#b89472"], /* Coconino Sandstone: the pale cliff band */
        [1935, "#a08668"], /* Toroweap Formation */
        [2012, "#b8946f"] /* Kaibab Limestone: the cream rim */
      ]
    }
  },
  /* Lauterbrunnen (#566): a U-shaped glacial valley cut into limestone, its walls sheer for 300-500 m. */
  "lauterbrunnen": {
    /* Sentinel-2's forest and shaded slopes read blue-green under the game's light, the meadows emerald: warmer and a */
    /* little less saturated (the valley's own photos: yellow-green meadows, dark spruce; Medium with it near them too) */
    "grade": { "sat": 0.92, "tint": [1.5, 1.05, 0.72] }, /* (#566 look pass: the sunlit meadows yellow-green, as the photos; was 1.12 / 1 / 0.94, red came out 62 on the floor where the photos show ~150) */
    /* #566 look pass, against the valley's photos (deep blue-grey shade on the walls beside bright yellow-green sunlit */
    /* meadows; distant ridges blue-grey and paler, the snow crisp): light: the sun's and the sky fill's strength (by day); */
    /* haze: { height: its scale height m (the default 750 m left the ridges at 2-3 km clear), */
    /* base: its reference altitude m, blue: how much bluer than the default it scatters }. Uniforms only, every tier. */
    "light": { "sun": 1.1, "sky": 0.8 },
    "haze": { "height": 1500, "base": 600, "blue": 1.4 },
    /* traced from photos of the walls (Wikimedia Commons: 'Stechelberg in Lauterbrunnen Valley ... Lauterbrunnen Wall', */
    /* 'DJI_0267-Lauterbrunnen Valley'): the Malm (Quinten) limestone cliffs pale grey-cream in sun (~210,210,200), blue-grey */
    /* in shade, with dark water streaks down them and rust stains, grassy and wooded ledges; above them the darker shales */
    /* and marls of the terraces (Mürren, Wengen), and the high peaks' grey limestone and gneiss */
    "rock": {
      /* (rock on the walls only: the steep meadows stay green; a wide ramp, so the forest thins into the walls' feet and tops) */
      "tilt": [[0, 0, 0]], "amount": 0.85, "bench": 0, "steep": [0.28, 0.6],
      "cliff": { "cycle": 30, "ledge": 0.08, "joint": 0, "bed": 0.25 }, /* (thick beds, faint ledges; the streaks and the ledges' growth: face) */
      "relief": { "tile": 48, "strength": 0.6, "far": 2500, "stone": 1 }, /* (the limestone's beds (~5 m) and joints) */
      /* #566 v2, measured against the Stechelberg photo (shaded walls ~55,75,97, sunlit ~215,213,205): walls in shade */
      /* blue-grey (the sky light), in sun a pale neutral grey (the grade's warm tint above is taken back out by the */
      /* bluish band colour); dark water streaks down the faces, a little rust between them, grassy ledges */
      "face": { "shade": [0.24, 0.38, 0.68], "lit": [0.72, 0.92, 1.36], "streak": 0.3, "veg": ["#4a5a2a", 0.85], "beds": 0.04, "rust": 0.5, "irregular": 1 },
      "bands": [
        [-1e4, "#969ca4"], /* Quinten limestone: the valley's walls */
        [1450, "#8e897e"], /* shales and marls above the walls */
        [2100, "#a29e94"], /* the high limestone (Schilthorn, the Lauterbrunnen Wall's crest) */
        [3000, "#8c8a86"] /* gneiss: the Jungfrau massif */
      ]
    },
    /* the valley's big falls (kern/spill.h), from their Wikipedia (de) coordinates, snapped to the wall there. w: the */
    /* stream's width at the lip (m); max: the drop drawn (Trümmelbach falls inside the rock: only its outflow shows; the others their real drop: the 2 m */
    /* cliff detail's walls run on above some lips, #597) */
    /* the rivers and streams (waterways.js, osm.json streams): the glacier water's milky grey-turquoise in sun (photos of the */
    /* Weisse Lütschine at Lauterbrunnen and Stechelberg) and its pale gravel banks */
    "streams": { "water": "#5aa7a8", "bank": "#a9a79e" },
    "falls": [
      { "name": "Staubbach", "lat": 46.58965, "lon": 7.905505, "w": 14, "max": 300 }, /* 297 m free fall over the village */
      { "name": "Trümmelbach", "lat": 46.5695875, "lon": 7.91394444, "w": 10, "max": 35 },
      { "name": "Mürrenbach", "lat": 46.55521667, "lon": 7.89710833, "w": 10, "max": 420 }, /* 417 m in steps down to Stechelberg */
      { "name": "Mattenbach", "lat": 46.546543, "lon": 7.909857, "w": 8 }
    ]
  },
  /* Bora Bora (#567): a drowned volcano's remains. Mount Otemanu (727 m) and Pahia (661 m) are dark basalt towers and */
  /* ridges, sheer for 200-400 m, with jungle up to the foot of the cliffs and in green tufts on every ledge */
  "islands": {
    /* Sentinel-2's slopes come out emerald under the game's light (#567 item 5); the island's photos are deep, slightly */
    /* yellow jungle greens */
    "grade": { "sat": 0.85, "tint": [1.08, 1, 0.92] },
    /* the towers stand 2-6 km from most of the lagoon, on the streamed tiles: a vertex every 57 m, not Low's 115 (round */
    /* humps), as the canyon's walls */
    "tiles": { "texR": 192 },
    /* traced from photos of Otemanu (Wikimedia Commons: 'Mount Otemanu, Bora Bora - French Polynesia', 'Bora Bora' aerial): */
    /* the walls dark grey-brown basalt (sun ~120,118,110, shade ~45,52,60), stacked lava flows (thin beds a few metres */
    /* apart, the odd thick one), streaked dark where water runs, and green on every ledge that holds soil */
    "rock": {
      "tilt": [[0, 0, 0]], "amount": 0.9, "bench": 0, "steep": [0.2, 0.45],
      "cliff": { "cycle": 14, "ledge": 0.25, "joint": 0.4, "bed": 0.3 },
      "relief": { "tile": 48, "strength": 0.7, "far": 2500, "stone": 1 },
      "face": { "shade": [0.38, 0.42, 0.5], "lit": [0.95, 0.95, 0.97], "streak": 0.35, "veg": ["#3a5a22", 0.8], "beds": 0.06, "rust": 0.15 },
      "bands": [
        [-1e4, "#3c3a38"], /* basalt flows */
        [520, "#484642"] /* the summit towers: a little paler, weathered */
      ]
    }
  }
})LOOKS";
// Where each place's marina, stunt park, canyon jump and water park stand: worked out once from the place's real data (heights, water, buildings, the map) by tools/sites/find.mjs, looked at, and
// pinned here, the same on every graphics tier. A new place, or one whose ground is baked again: run it, pin what it finds.
static const char SITES[] = R"SITES({
  /* each place's marina site (#381), the same on every tier. The towns leave its patch clear (src/sites.js onPatch). A place without one here has no marina: tools/sites/find.mjs finds one */
  "marinas": {
    "islands": { "score": 83.11050323545848, "x": 5730.050393577178, "z": -3630.0200493005646, "s": { "x": 0.19509032201612866, "y": 0, "z": 0.9807852804032303 }, "side": -1, "len": 58, "channel": 450, "wl": 0, "depth": 1.4108622317172979 },
    "lauterbrunnen": { "score": 48.93733274445665, "x": -1554, "z": 3820, "s": { "x": -1, "y": 0, "z": 0 }, "side": -1, "len": 58, "channel": 450, "wl": 561, "depth": 2.0196500000001834 },
    "nyc": { "score": 101.97678209724906, "x": -1489.4651226111291, "z": 252.96240514177444, "s": { "x": -0.19509032201612833, "y": 0, "z": -0.9807852804032304 }, "side": -1, "len": 58, "channel": 450, "wl": 0, "depth": 1.5494229342275985 },
    "canyon": { "score": 26.788475242354178, "x": 394.00167189275396, "z": -17275.195107662144, "s": { "x": -0.016261402506864645, "y": 0, "z": 0.9998677746524837 }, "w": 35, "wl": 753.4, "down": -1.5707963267948966, "side": -1 }
  },
  /* the stunt park's middle and the way its straights run (placeSteps.h Sites). The Grand Canyon's stands behind its jump; New York's is pinned in places.h. c, s: yaw's cosine and sine, to the last bit: the stored roads' stamp is made of them */
  "stunts": {
    "islands": { "x": 4534.1, "z": 580.6, "yaw": 1.2495738325293273, "c": 0.31572676012374445, "s": 0.9488501530493441 },
    "lauterbrunnen": { "x": -1097.6, "z": -1232.9, "yaw": 1.3920907669353395, "c": 0.17775589702486336, "s": 0.984074611537604 }
  },
  /* the canyon jump's gap: its launch rim's edge, the way across, how wide it is, how high its rims are (the jump's model is built for it: tools/models/parks/index.mjs) */
  "gaps": {
    "canyon": { "x": -6359.848077530122, "z": -10131.73648177667, "dx": 0.17364817766692997, "dz": -0.9848077530122081, "yaw": 1.396263401595464, "gap": 330, "hA": 2113.4550604715546, "hB": 2129.8599467390154 }
  },
  /* the water park's origin and the way its course runs (src/waterPark.js) */
  "water": {
    "islands": { "x": 5050.7, "z": 327.7, "yaw": 0.7190915607219805 },
    "lauterbrunnen": { "x": -989.2, "z": -1726.7, "yaw": 1.0185618576897553 },
    "nyc": { "x": -7359.7, "z": 14457.3, "yaw": 4.399152553401156 }
  },
  /* New York's rooftop helipads (src/helipad.js): the roof each stands on: its height, its middle, the way its long side runs, half its length and width */
  "roofs": {
    "55 Water Street": { "y": 211.375, "cx": -5050.25, "cz": 12890.6875, "ux": 0.9567805413616636, "uz": 0.29081092770334777, "hl": 49.677918, "hw": 25.466256 },
    "One Penn Plaza": { "y": 240.25, "cx": -6689.543024, "cz": 7586.06474, "ux": 0.9986471377580314, "uz": -0.051998983140938884, "hl": 46.875917, "hw": 12.394008 },
    "Javits Federal Building": { "y": 187.75, "cx": -5417.622904, "cz": 11488.875543, "ux": -0.008403064652344153, "uz": 0.9999646936289542, "hl": 36.939347, "hw": 22.313288 }
  }
})SITES";
// the kinds of weather, by the number they have here (weather.h WX_KIND; fog: murk)
static const char WEATHERS[] = R"WEATHERS({
  "clear": { "name": "Clear", "clouds": 0.25, "cover": 0, "fog": 0.000045, "wind": 3, "turb": 0.15, "rain": 0, "snow": 0, "storm": 0, "dark": 0, "haze": 1 },
  "cloudy": { "name": "Cumulus", "clouds": 0.85, "cover": 0, "fog": 0.00006, "wind": 6, "turb": 0.4, "rain": 0, "snow": 0, "storm": 0, "dark": 0.1, "haze": 1.6 },
  "overcast": { "name": "Overcast", "clouds": 0.25, "cover": 1, "fog": 0.0001, "wind": 7, "turb": 0.4, "rain": 0, "snow": 0, "storm": 0, "dark": 0.45, "haze": 2 },
  "rain": { "name": "Rain", "clouds": 0.3, "cover": 1, "fog": 0.00018, "wind": 9, "turb": 0.7, "rain": 1, "snow": 0, "storm": 0, "dark": 0.6, "haze": 2.5 },
  "storm": { "name": "Thunderstorm", "clouds": 0.5, "cover": 1, "fog": 0.00024, "wind": 15, "turb": 1.4, "rain": 1.6, "snow": 0, "storm": 1, "dark": 0.8, "haze": 3 },
  "snow": { "name": "Snow", "clouds": 0.2, "cover": 1, "fog": 0.0002, "wind": 5, "turb": 0.35, "rain": 0, "snow": 1, "storm": 0, "dark": 0.35, "haze": 2 },
  "fog": { "name": "Fog", "clouds": 0.1, "cover": 0, "fog": 0.0007, "wind": 1, "turb": 0.05, "rain": 0, "snow": 0, "storm": 0, "dark": 0.25, "haze": 4 }
})WEATHERS";
