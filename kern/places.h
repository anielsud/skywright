// The table of the real places: what each is called, where its field lies, how its land is drawn and grown, what is built into it. JSON with remarks, so that a page reads the same
// text (src/realworld.js makes its REAL_LOCATIONS of it) and C++ takes what it wants with json.h (spotOf). Colours are "#rrggbb". flora's from and k: a real height as the plants'
// palette has it, (h - from) * k. img: a photograph for each tier, where there is more than one.
#pragma once
#include "json.h"
#include "airportPlan.h"
static const char PLACES[] = R"PLACES({
  "lauterbrunnen": {
    "id": "lauterbrunnen", "name": "Jungfrau Region", "real": true,
    "desc": "The real Swiss Alps from satellite data: Interlaken, the Lauterbrunnen valley, Eiger, Mönch and Jungfrau.",
    "credit": "Imagery: Sentinel-2 cloudless 2016 by EOX (CC BY 4.0), ©swisstopo · Buildings: ©swisstopo · Heights: AWS Terrain Tiles (EU-DEM: produced using Copernicus data and information funded by the European Union; SRTM, GMTED2010 courtesy of the U.S. Geological Survey) · Map data © OpenStreetMap contributors",
    "seed": 41, "rwyH": 568, "water": 561, "north": 50, "rails": true, "homes": true, "cloudBase": 3300, "trees": "pine", "snowline": 2900, "erosion": false,
    "sat": { "ease": 2 }, /* (ease: bright ground, its snow, taken down sooner and further than elsewhere, or it is one flat white: ground_real.glsl groundTop) */
    /* the alpine tree palette, with real altitudes mapped onto the fictional valley's (tree line ~2000 m, beech below ~1200 m) */
    /* wl: the valley floor (towns, the airport) is only a few metres above the lakes: no riverside woods across it */
    "flora": { "biome": "alpine", "snowline": 1250, "from": 540, "k": 0.68, "wl": 25 },
    /* the stunt park: wooden ramps, hay bales and cowbell flags in a meadow at the west tip of Lake Brienz (stuntSite.js), the */
    /* water park just offshore: an amphibious build can drive from one to the other */
    "sights": [["Staubbach Falls", 8443, 3988, 8719, 4746], ["Interlaken", -1636, -6, -1879, 734], ["Lake Thun", -4134, 8679, -3800, 8500], ["The long tunnel", -2831, 7002, -2700, 7300]], /* streets with something to see, for a start there: [name, x, z, what it faces: x, z]. x, z: about, the nearest lane that leads at it is taken (ways.h start). The suite sights starts at each */
    "roadStart": { "place": "Wilderswil", "maxClass": 3 }, /* 'On the road': the village street of Wilderswil, by the airfield (landStart.js) */
    "stunts": { "theme": "alpine", "layout": "compact", "near": [-1095, -1243], "r": 400, "distW": 8, "maxForest": 0.15, "seed": 117 },
    "waterColors": { "deep": "#0d4a52", "shallow": "#2f8f8a", "sand": "#6b6a55" }, /* glacial-milk turquoise lakes */
    "marina": { "at": [-1700, 3900], "r": 2600, "waves": 0.04 }, /* boats start at a marina on Lake Thun, by Interlaken (marina.js finds the spot) */
    "waterPark": { "theme": "alpine", "near": [-1095, -1243], "r": 1500 }, /* the water park (waterPark.js): off the stunt park's meadow at the west tip of Lake Brienz */
    "colors": { "grass": ["#4a6b2a", "#5f7f35", "#3f5d27"], "rock": "#6b6660", "snow": "#f4f6f8", "sand": "#9a8d6a", "dirt": "#6f5a3c" }
  },
  /* Bora Bora and the Leeward Society Islands. Keeps the Coral Islands' id (and its tropical palms, boats, reef water, */
  /* gulls and surf), so saved settings and online sessions from before land here. The airport is on Motu Mute, the */
  /* reef islet north of the main island; the lagoon and reef depths are estimated from the imagery (tools/realworld/sea.py) */
  "islands": {
    "id": "islands", "name": "Bora Bora", "real": true,
    "desc": "The real Bora Bora from satellite data: Mt Otemanu, a turquoise lagoon inside the coral reef, palm-covered motus, and Taha’a and Raiatea on the horizon.",
    "credit": "Imagery: Sentinel-2 cloudless 2016 by EOX (CC BY 4.0) · Heights: AWS Terrain Tiles (SRTM, GMTED2010 courtesy of the U.S. Geological Survey; ETOPO1: U.S. NOAA) · Lagoon depths estimated from the imagery · Map data © OpenStreetMap contributors",
    "seed": 23, "rwyH": 2.5, "water": 0, "north": 124.6, "cloudBase": 1100, "trees": "palm", "snowline": 99999, "erosion": false, "boats": true,
    "waterStart": [800, -2300], /* seaplanes start in the lagoon off the airport, facing south-east along it */
    "marina": { "at": [5300, -3900], "r": 2400, "waves": 0.05 }, /* boats: a marina in the lagoon off Vaitape */
    "waterPark": { "theme": "tropical", "near": [4540, 580], "r": 1200, "shallow": 5, "distW": 6 }, /* the water park (waterPark.js): in the turquoise lagoon off the stunt park's shore */
    "padBlend": 160, /* the airport sits on a narrow reef islet: its apron meets the sea within ~160 m */
    /* the stunt park: a palm-lined sand track with a tiki arch on the island's east shore (stuntSite.js), the water park in the lagoon beside it */
    "sights": [["Mount Otemanu", 6144, -6506, 4927, -5376], ["Matira Beach", 8137, -7692, 7921, -7635]],
    "roadStart": { "place": "Vaitape", "maxClass": 1 }, /* 'On the road': the island's ring road at Vaitape (landStart.js) */
    "stunts": { "theme": "tropical", "layout": "compact", "near": [4540, 580], "r": 400, "distW": 8, "maxForest": 1, "minAbove": 1.0, "forestW": 0, "seed": 117 },
    "townScale": 0.45, /* small villages strung along the coast road: keep the palms between the houses */
    "osmStyle": "tropical", /* realBuildings.js: painted houses under metal roofs, thatched resorts, overwater bungalows */
    "waterColors": { "deep": "#0b3474", "shallow": "#1aa6b8", "sand": "#ece4cc" }, "waterReef": 0.15, /* sapphire ocean, turquoise lagoon over pale sand */
    "colors": { "grass": ["#3f7a2c", "#56913a", "#2f6125"], "rock": "#5a524a", "snow": "#5a524a", "sand": "#e3d3a3", "dirt": "#7a6040" }
  },
  /* the Grand Canyon took the place (and the id) of the fictional Red Canyon: old settings and rooms carry over */
  "canyon": {
    "id": "canyon", "name": "Grand Canyon", "real": true,
    "desc": "The real Grand Canyon from aerial photos: the South Rim villages, Phantom Ranch, the Colorado River and the North Rim.",
    "credit": "Imagery: USDA NAIP via USGS The National Map (public domain), Sentinel-2 cloudless 2016 by EOX (CC BY 4.0) farther out · Heights: AWS Terrain Tiles (3DEP, SRTM, GMTED2010 courtesy of the U.S. Geological Survey) · Map data © OpenStreetMap contributors",
    "seed": 37, "rwyH": 2002, "water": 200, "north": 40.5, "rails": true, "cloudBase": 4300, "trees": "pine", "snowline": 99999, "erosion": false, "desert": true,
    "fogBase": 1300, /* haze settles into the canyon */
    "marina": { "river": true, "at": [2330, -17474], "r": 4000, "waves": 0.02 }, /* boats: a landing on the Colorado (flat water near Phantom Ranch) */
    /* the daredevil area on the South Rim by Grandeur Point (between the Village and Yavapai Point): the canyon jump */
    /* along the rim, across a notch in it with the main canyon's walls opening beside the flight, */
    /* found near this hint (stuntSite.js findGap: rise/level, the far rim 16 m up and the rim ground's slope; edge, its */
    /* run-out ends 250 m inside the core; the line held east of the notch's mouth, so the park clears a gully off the */
    /* rim), and the stunt park (src/stuntPark.js) right behind its run-up, its track feeding the jump (on the rim ground */
    /* between the canyon's edge and the Village, levelled as the compact layout's own; the street it crosses is closed */
    /* there, planStunts cut) */
    "sights": [["The canyon rim", -9518, -8089, -12513, -8256], ["The canyon lookout", -7530, -8865, -7907, -11841], ["Grand Canyon Village", -6563, -9331, -7224, -9426]],
    "roadStart": { "place": "Tusayan", "maxClass": 1 }, /* cars and bikes 'On the road': the main road through Tusayan, by the airport (landStart.js) */
    "stunts": { "atJump": true, "layout": "compact", "evel": { "near": [-6350, -10130], "heading": 278, "span": 10, "turn": 2, "dip": 140, "rise": 25, "level": 25, "edge": 250 } },
    "satGain": 1.05, /* NAIP is brighter than Sentinel-2 */
    "cliff": [0.36, 0.24, 0.18, 0.4], /* the walls: red-stained limestone and sandstone (the deshadowed photos see most of them) */
    "sunLat": 36.05, /* the real sun path: sunset light from the west on the canyon walls (world.js setTime) */
    /* the hi imagery file per quality tier (NAIP is sharp enough to be worth 8192 px on a laptop) */
    "img": { "ultra": "hi.jpg", "high": "hi.jpg", "medium": "hi-4k.jpg", "low": "hi-2k.jpg" },
    /* ponderosa pine on the rims, pinyon-juniper below, desert scrub in the canyon (flora.js 'rim'); real altitudes */
    "flora": { "biome": "rim", "snowline": 99999, "from": 0, "k": 1, "wl": 50 },
    "waterColors": { "deep": "#163c38", "shallow": "#3d7a68", "sand": "#9a7a52" },
    "river": { "color": "#3c4836" }, /* the Colorado: olive green (silty brown after storms) */
    /* realBuildings.js: log cabins and stucco under low green / brown metal roofs, motels with outdoor walkways (Tusayan); */
    /* in the park's lodge zones ([lat, lon, radius m]: Grand Canyon Village, Yavapai) the lodges are stone below, logs above */
    "osmStyle": "rustic", "lodges": [[36.0565, -112.1390, 750], [36.0577, -112.1185, 350]],
    "colors": { "grass": ["#8a7a55", "#9a8a60", "#7a6a48"], "rock": "#9a5a3c", "snow": "#d9b48a", "sand": "#c49a6c", "dirt": "#9a6a48" }
  },
  "nyc": {
    "id": "nyc", "name": "New York City", "real": true,
    "desc": "Take off from LaGuardia or JFK and fly the Hudson: the Statue of Liberty, the skyscrapers, Central Park and the bridges. Stunt park and water park side by side in Liberty State Park.",
    "credit": "Imagery: USGS NAIP (public domain), Sentinel-2 cloudless 2016 by EOX (CC BY 4.0) · Buildings: NYC Open Data, Microsoft (ODbL), © OpenStreetMap contributors · Heights: AWS Terrain Tiles (3DEP, SRTM, GMTED2010 courtesy of the U.S. Geological Survey; ETOPO1: U.S. NOAA)",
    "seed": 53, "airport": "lga", /* its own, LaGuardia, and with it JFK (kern/airportPlan.h REAL) */ "airports": [["LaGuardia", 0], ["JFK", 2]], /* by name, and the runway flights start on there (runwaysAt) */ "rwyH": 4, "water": 0, "north": 32, "rails": true, "cloudBase": 1800, "trees": "pine", "snowline": 99999, "erosion": false, "boats": true,
    "core": 33000, /* the detailed core reaches from LaGuardia to the Statue of Liberty (16 km) */
    "marina": { "at": [-700, 600], "r": 2600, "waves": 0.1 }, /* boats: a marina on Flushing Bay, beside LaGuardia */
    "waterPark": { "theme": "urban", "near": [-7600, 14300], "r": 1200 }, /* the water park (waterPark.js): between Liberty State Park and Ellis Island, the Statue of Liberty and Lower Manhattan round it */
    /* deciduous parks and street trees: the alpine palette's valley floor, with no rocks or shrubs on the pavement */
    "flora": { "biome": "alpine", "snowline": 99999, "from": 0, "k": 0.5, "wl": 0, "bare": true },
    "waterColors": { "deep": "#1c3a44", "shallow": "#3a6a6a", "sand": "#5a5a50" }, /* the harbour: green-grey, silty */
    "colors": { "grass": ["#4f6b35", "#5d7a3c", "#46612f"], "rock": "#6a6866", "snow": "#f4f6f8", "sand": "#8a8270", "dirt": "#6a5a48" },
    /* the stunt park: concrete, containers and graffiti on the open lawns of Liberty State Park, Jersey City (no buildings, */
    /* roads, water or tree canopy: stuntSite.js findSite), beside the water park; about lat 40.7044, lon -74.0452 */
    "sights": [["Brooklyn Bridge", -4466, 12002, -6000, 11500], ["Manhattan Bridge", -3811, 11744, -6000, 11300], ["Queensboro Bridge", -4070, 5356, -6500, 5600], ["George Washington Bridge", -9582, -3715, -11000, -3200], ["Verrazzano Bridge", -1826, 23460, -2800, 25000], ["Lincoln Tunnel", -7592, 7189, -7777, 7194], ["Times Square", -6605, 6314, -6536, 6877], ["Central Park South", -6216, 5491, -6920, 5530], ["Empire State Building", -5976, 6930, -6031, 7558], ["Wall Street", -5496, 12348, -5443, 12566], ["Coney Island", 4341, 23507, 4711, 23707], ["Guggenheim Museum", -6182, 2960, -6172, 3110]],
    "roadStart": { "near": { "lat": 40.7587, "lon": -73.9787 }, "maxClass": 1 }, /* 'On the road': a Midtown Manhattan avenue (landStart.js) */
    "stunts": { "theme": "urban", "layout": "compact", "near": [-7650, 14350], "r": 500, "distW": 8, "canopy": true, "maxCanopy": 0.2, "maxForest": 0.2, "seed": 117, "x": -7685.4, "z": 14364.7, "yaw": 1.1870929182497219 }, /* (x, z, yaw: where the search puts it in the browser, pinned: its tree-canopy rule reads the imagery, which Node can't, and the baked road layout (#294) is made in Node) */
    "satGain": 1.0, "sat": { "deshade": 0.2, "detail": 0.3 }, /* aerial photos (NAIP): little photo grass on top of them, less de-shading */
    "city": {
      /* antenna masts / spires (top above the ground, m) on the tallest building at that point */
      "masts": [{ "name": "Empire State Building", "lat": 40.748440, "lon": -73.985664, "top": 443 }, { "name": "One World Trade Center", "lat": 40.712742, "lon": -74.013382, "top": 541 }],
      /* the Statue of Liberty: a model (realLandmarks.js) instead of the footprints there; facing: compass bearing */
      "statue": { "lat": 40.689247, "lon": -74.044502, "facing": 125 },
      /* the landmarks that are models of their own (tools/models/landmarks/, by these names): their middles, how high the ground is there (as the streets' squares have it, which aren't in yet when these are stood); clear: the footprints that aren't built and the trees that don't grow, */
      /* those with their first corner within r m of a line from (x0, z0) to (x1, z1), m from the middle: x0, z0, x1, z1, r */
      "landmarks": [
        { "name": "Wonder Wheel", "lat": 40.574041, "lon": -73.979145, "y": 2.33, "clear": [-11, 5.5, 11, -5.5, 10] },
        { "name": "Cyclone", "lat": 40.574602, "lon": -73.977709, "y": 2.26, "clear": [-28, -56, 27, 50, 15] },
        { "name": "Unisphere", "lat": 40.746395, "lon": -73.845075, "y": 7.05, "clear": [0, 0, 0, 0, 48] },
        { "name": "Guggenheim Museum", "lat": 40.782913, "lon": -73.958949, "y": 32.85, "clear": [-9, -34, 0, 0, 24] }
      ],
      /* rooftop helipads (src/helipad.js) on the tallest building at each point, picked from the footprint data for a */
      /* big flat roof with nothing taller within 250 m. The first is where helicopters start: 55 Water Street (209 m, */
      /* a 51 x 99 m roof by the harbour), facing the Statue of Liberty. Their buildings can't be knocked down. */
      "helipads": [
        { "name": "55 Water Street", "lat": 40.703070, "lon": -74.009319, "look": { "lat": 40.689247, "lon": -74.044502 }, "start": true },
        { "name": "One Penn Plaza", "lat": 40.751361, "lon": -73.992603 },
        { "name": "Javits Federal Building", "lat": 40.715477, "lon": -74.004324 }
      ]
    }
  }
})PLACES";
// what the C++ here goes by of a place's entry. A city's: its masts (lat, lon, metres above the ground), its rooftop helipads (lat, lon, where they look), its statue (lat, lon, its bearing), its landmarks (lat, lon, what is cleared for them)
struct Spot {
  double rwyH = 0, water = 0, satGain = 1.35, townScale = 1; bool there = false, city = false, statue = false, rails = false, homes = false; /* (rails: trains run there, trains.h; homes: its houses are surveyed ones, realHomes.h) */ i32 real = 0; /* (its own airport: airportPlan.h REAL) */ struct Mast { double at[2], top; bool done; } mast[8] = {}; struct Pad { double at[2], look[2]; bool looks, start; char name[32]; } pad[8] = {}; struct Mark { double at[2], y, clear[5]; char name[32]; } mark[8] = {}; int masts = 0, pads = 0, marks = 0; double stands[2] = {0, 0}, facing = 0;
  // (NaN: the place hasn't one). x, z, yaw: a stunt park placed by hand; flat, blend, fill: its own levelling (placeSites.h)
  double north = 0, snowline = __builtin_nan(""), sunLat = __builtin_nan(""), cloudBase = 0, fogBase = __builtin_nan(""), seed = 0, core = 22000, padBlend = 700; bool desert = false, marina = false, waterPark = false; i32 style = 0, nLodge = 0; double lodge[8][3] = {}; /* (how its houses look: 1 tropical, 2 rustic; that one's lodges: lat, lon, radius) */ struct Stunts { bool there = false, evel = false, atJump = false; double x = __builtin_nan(""), z = 0, yaw = 0, flat = 30, blend = 60, fill = 8; char theme[12] = "canyon"; } stunts;
  struct Flora { bool there = false, bare = false; char biome[12] = {}; double snowline = 0, from = 0, k = 1, wl = 0; } flora; // (its plants: whose biome's, and its own heights as that has them; bare: they grow on the map's green only)
  void floraOf(Json& J) { Flora& F = flora; F.there = true; J.obj([&](Json::Str k) { double* o = k.is("snowline") ? &F.snowline : k.is("from") ? &F.from : k.is("k") ? &F.k : k.is("wl") ? &F.wl : 0; if (o) *o = J.num(); else if (k.is("bare")) F.bare = J.yes(); else if (k.is("biome")) { const Json::Str s = J.str(); u32 i = 0; for (; i < s.n && i < 11; i++) F.biome[i] = (char)s.p[i]; F.biome[i] = 0; } else J.skip(); }); }
  char name[40] = "Skywright", wetTheme[12] = "tropical"; bool river = false; double mooring = 77; // (what it is called; its water park's look (sitePlans.h THEMES; stunts.theme: its stunt park's); its marina: on a real river; the chance its boats are moored by)
  static void copy(Json& J, char* o, u32 most) { const Json::Str s = J.str(); u32 i = 0; for (; i < s.n && i < most - 1; i++) o[i] = (char)s.p[i]; o[i] = 0; }
  i32 wet[3] = {-1, -1, -1}; double reef = __builtin_nan(""); // (its water's own colours, 0xrrggbb: deep, shallow, over sand; how much coral)
  char roadBy[40] = {}; double roadAt[2] = {0, 0}; bool roadNear = false; // (where 'On the road' starts, about: a town by its name, or a lat, lon)
  double cliff[4] = {0.15, 0.14, 0.125, 0.75}, deshade = 0.3, detail = 1, ease = 0; // (the colour of steep rock the photo can't see, and how much; how much of the photos' baked-in shading to take out, and of the ground's own detail to put on)
  void stuntsOf(Json& J) { Stunts& S = stunts; S.there = true; J.obj([&](Json::Str k) { double* o = k.is("x") ? &S.x : k.is("z") ? &S.z : k.is("yaw") ? &S.yaw : k.is("flat") ? &S.flat : k.is("blend") ? &S.blend : k.is("fill") ? &S.fill : 0; if (o) *o = J.num(); else if (k.is("theme")) Spot::copy(J, S.theme, 12); else if (k.is("atJump")) S.atJump = J.yes(); else { S.evel |= k.is("evel"); J.skip(); } }); }
  static i32 colour(Json::Str s) { i32 v = 0; if (s.n != 7 || s.p[0] != '#') return -1; for (int k = 1; k < 7; k++) { const u8 c = s.p[k]; const int d = c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 87 : -1; if (d < 0) return -1; v = v << 4 | d; } return v; }
  static void latLon(Json& J, Json::Str k, double* o) { if (k.is("lat")) o[0] = J.num(); else if (k.is("lon")) o[1] = J.num(); else J.skip(); }
  void cityOf(Json& J) {
    city = true; J.obj([&](Json::Str a) {
      if (a.is("statue")) { statue = true; J.obj([&](Json::Str k) { if (k.is("facing")) facing = J.num(); else latLon(J, k, stands); }); }
      else if (a.is("masts")) J.arr([&] { Mast m = {}; J.obj([&](Json::Str k) { if (k.is("top")) m.top = J.num(); else if (k.is("done")) m.done = J.yes(); else latLon(J, k, m.at); }); if (masts < 8) mast[masts++] = m; else J.fail(); });
      else if (a.is("helipads")) J.arr([&] { Pad p = {}; J.obj([&](Json::Str k) { if (k.is("look")) { p.looks = true; J.obj([&](Json::Str q) { latLon(J, q, p.look); }); } else if (k.is("start")) p.start = J.yes(); else if (k.is("name")) Spot::copy(J, p.name, 32); else latLon(J, k, p.at); }); if (pads < 8) pad[pads++] = p; else J.fail(); });
      else if (a.is("landmarks")) J.arr([&] { Mark m = {}; J.obj([&](Json::Str k) { if (k.is("name")) Spot::copy(J, m.name, 32); else if (k.is("y")) m.y = J.num(); else if (k.is("clear")) { int i = 0; J.arr([&] { const double v = J.num(); if (i < 5) m.clear[i++] = v; }); } else latLon(J, k, m.at); }); if (marks < 8) mark[marks++] = m; else J.fail(); });
      else J.skip(); });
  }
};
static Spot spotOf(const char* id) {
  Spot S; Json J(PLACES); J.obj([&](Json::Str at) { if (!at.is(id)) { J.skip(); return; } S.there = true;
    J.obj([&](Json::Str k) { if (k.is("rwyH")) S.rwyH = J.num(); else if (k.is("water")) S.water = J.num(); else if (k.is("satGain")) S.satGain = J.num(); else if (k.is("townScale")) S.townScale = J.num(); else if (k.is("city")) S.cityOf(J); else if (k.is("airport")) { char id[12]; Spot::copy(J, id, 12); S.real = plan::realOf(id); } else if (k.is("flora")) S.floraOf(J); else if (k.is("desert")) S.desert = J.yes(); else if (k.is("rails")) S.rails = J.yes(); else if (k.is("homes")) S.homes = J.yes(); else if (k.is("cliff")) { int i = 0; J.arr([&] { const double v = J.num(); if (i < 4) S.cliff[i++] = v; }); } else if (k.is("sat")) J.obj([&](Json::Str a) { if (a.is("deshade")) S.deshade = J.num(); else if (a.is("detail")) S.detail = J.num(); else if (a.is("ease")) S.ease = J.num(); else J.skip(); }); else if (k.is("roadStart")) J.obj([&](Json::Str a) { if (a.is("place")) { const Json::Str s = J.str(); u32 i = 0; for (; i < s.n && i < 39; i++) S.roadBy[i] = (char)s.p[i]; S.roadBy[i] = 0; } else if (a.is("near")) { S.roadNear = true; J.obj([&](Json::Str q) { S.latLon(J, q, S.roadAt); }); } else J.skip(); }); else if (k.is("waterColors")) J.obj([&](Json::Str a) { const int q = a.is("deep") ? 0 : a.is("shallow") ? 1 : a.is("sand") ? 2 : -1; if (q >= 0) S.wet[q] = Spot::colour(J.str()); else J.skip(); }); else if (k.is("waterReef")) S.reef = J.num(); else if (k.is("stunts")) S.stuntsOf(J); else if (k.is("name")) Spot::copy(J, S.name, 40); else if (k.is("marina")) { S.marina = true; J.obj([&](Json::Str a) { if (a.is("river")) S.river = J.yes(); else if (a.is("seed")) S.mooring = J.num(); else J.skip(); }); } else if (k.is("osmStyle")) { const Json::Str s = J.str(); S.style = s.is("tropical") ? 1 : s.is("rustic") ? 2 : 0; } else if (k.is("lodges")) J.arr([&] { int i = 0; if (S.nLodge == 8) { J.fail(); return; } double* o = S.lodge[S.nLodge++]; J.arr([&] { const double v = J.num(); if (i < 3) o[i++] = v; }); }); else if (k.is("waterPark")) { S.waterPark = true; J.obj([&](Json::Str a) { if (a.is("theme")) Spot::copy(J, S.wetTheme, 12); else J.skip(); }); }
      else { double* o = k.is("north") ? &S.north : k.is("sunLat") ? &S.sunLat : k.is("snowline") ? &S.snowline : k.is("cloudBase") ? &S.cloudBase : k.is("fogBase") ? &S.fogBase : k.is("seed") ? &S.seed : k.is("core") ? &S.core : k.is("padBlend") ? &S.padBlend : 0; if (o) *o = J.num(); else J.skip(); } }); });
  if (J.bad) __builtin_trap(); return S; /* (the table is this program's own) */
}
