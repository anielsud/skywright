// Scenery for real-world locations from OpenStreetMap (© OpenStreetMap contributors, ODbL), baked by
// tools/realworld/bake.py: every mapped building extruded from its real footprint (walls from the facade atlas in
// buildings.js, gabled / hipped / flat roofs, Swiss chalet style up in the villages), railways, cable car lines,
// mountain lakes and rivers above the World's water level. (Generated towns, towns.js, went with the generated valley.)
import * as THREE from 'three';
import { Place } from './place.js';
import { FB } from './frameBudget.js';
import { buildingMaterial, updateBuildingLights, useSolid, wallPx } from './buildings.js';
import { CityScenery } from './realCity.js';
import { Landmarks } from './realLandmarks.js';
import { Villages } from './villageK.js';
import { pinnedMarina } from './sites.js';
import { TracksK } from './tracksK.js';
import { WorldK } from './worldK.js';

// m: the towns are built and drawn a CHUNK square at a time, hidden beyond VIEW. 2 km from Medium up: half the draws (#434); at Low 1 km: there the
// draws saved were few and the tablet's frame the tightest.
const VIEW = { low: 4500, medium: 8000, high: 14000, ultra: 15000 }; // (Ultra: as far as High at least: without it Ultra fell back to 8000 m, and its rail ballast reach with it, #564)
export class RealScenery {
  constructor(world) {
    const W = (this.w = world), D = world.real;
    this.group = new Place('towns'); world.group.add(this.group);
    
    this.view = VIEW[W.qName] ?? 8000;
    const t0 = performance.now();
    // a place's pinned marina site (marina.js, #381), before the towns: they leave its patch clear
    if (W.loc.marina && W.marinaSite === undefined) W.marinaSite = pinnedMarina(W.loc.id);
    if (D.city) { const p = WorldK.of(W).E.skOwn() >>> 0; if (p) this.city = new CityScenery(world, D, this.group, p); } // a city: baked footprints, built as tiled meshes
    else { this.buildBuildings(); W.layout?.onActive((b) => this.grid.relayout(b)); }
    this.landmarks = new Landmarks(world, D); // bridge structures, the Statue of Liberty, bridge decks to land on
    this.tall = !!D.city || this.landmarks.boxes.length > 0; // obstacles far above the ground: main.js tests hits at any height
    (world.later ??= []).push(() => { this.rails = TracksK.of(WorldK.of(world).E); }); // (the railways, after the start: World.later, #371; update takes them in as they come)
    this.drape(world.building);
    this.ms = performance.now() - t0;
  }

  // ---------------- buildings ----------------
  // every mapped building of a place with no city, and its piers (villageK.js, kern/village.h): a chunk made when the camera comes within
  // reach of it or something first asks what's solid there. The walls from the facade atlas, the ground floors by what faces a street
  // (facades.js programs), each place in its own style, each building its own random sequence from where it stands (so its looks are the same
  // whichever others are left out, and in whatever order they're made):
  //  - the Alps: chalets (dark timber over a whitewashed masonry ground floor, or a stone plinth) up in the villages, plaster in the valley
  //    towns, plain white churches. Over half on Lauterbrunnen's floor are chalets, as its photos (#566). Their roofs, traced from the
  //    Grindelwald, Wengen and Lauterbrunnen photos: about 23 degrees, over wide eaves, wider still at the gable, which faces the valley (on
  //    the level: the street); weathered shingles, stones on poles on the barns and the old huts up high. A mix of grey and brown roofs in
  //    the valley towns, few red tiles. Flat roofs on industrial buildings only; shops in the ground floors of hotels and commercial blocks
  //  - 'tropical' (Bora Bora): painted plaster and light timber under corrugated metal in island colours, one storey, with verandas; pandanus
  //    thatch on the resorts; overwater bungalows on stilts with their decks, wide on the side facing the open lagoon
  //  - 'rustic' (the Grand Canyon): log cabins and stuccoed houses under low green or brown metal roofs, the park's lodges stone below
  //    and logs above (loc.lodges), the motels two storeys of rooms off an outdoor walkway
  //  - a gable or a hip spans the footprint's oriented rectangle, so it goes only on footprints that nearly fill one; on any other shape a
  //    gable cut to the footprint, nothing hanging over an empty corner
  //  - set back from the roads (setback.js), or left out where one runs through; a box roof's house trimmed as its rectangle
  // what stands near where the flight starts (World.startAt) is made with the World (kern/placeTowns.h); the rest as the camera comes near it (update). Without a start (tests, bakes): all
  buildBuildings() {
    const W = this.w, V = (this.grid = new Villages(W)), { ms, load } = V.parts; this.roadsMs = ms;
    const [index, tests, cells, verts] = load; this.loadWork = { index, tests, cells, verts, irr: 0, n: V.stats.n }; // (tools/test/setbacks.js)
    this.mat = buildingMaterial({ cellPx: wallPx(W.qName), interiors: W.qName !== 'low', lean: W.qName === 'low' }); // the towns' atlas
    (W.windowMats ||= []).push(this.mat);
  }
  get chunkList() { return this.grid?.built; }
  // the chunks within reach of the camera, nearest first (kern/placeTowns.h near), a frame's share of World.later at a time
  villages(cam) { const V = this.grid, L = (this.w.later ||= []), job = () => { if (V.more(FB.later)) L.push(job); }; if (V.near(cam.x, cam.z)) L.push(job); }
  get footStats() { return this.grid.footStats; }
  get count() { return this.grid?.stats?.n ?? 0; }
  get stats() { return this.grid.stats; }
  get setbacks() { return { ...this.grid.stats, ms: this.roadsMs }; }

  // ---------------- what else of the map lies on the ground, as the World's build made it (kern/placeWaters.h), each drawn from where it lies there ----------------
  // The cable cars', gondolas' and chair lifts' lines, sagging between the stations (kern/sited.h: src/gfx/layers/sites.js LANDMARKS). The lakes above the World's water level, flat, at their own (the valley lakes at the World's
  // level are its water), drawn with the World's water (#600: Central Park's Lake, Pond, Turtle Pond and Harlem Meer were a flat MeshStandardMaterial, a mirror of a blank environment: opaque blue beside the rivers' ripples
  // and sky): the baked layout's water's program (water_low_vdepth: the depth under each vertex given, no depth map, so any level works); a city's ponds have colours of their own (kern/waters.h; gfx/layers/water.js). And the river
  // far above the World's water (the Colorado): a ribbon on the baked downhill surface (its colour, its ripples and their drift: kern/townFrames.h river)
  drape({ laid }) { this.cableLines = laid.cables; this.lakes = laid.lakes; this.river = laid.river && { p: laid.river.p, visible: true }; }

  update(dt, t, fx, cam) {
    this.rails?.step(); // (a square's meshes as its worker has them)
    updateBuildingLights(this.w, t || 0); // (the windows lit at this hour, the place's habits)
    if (this.w.qName === 'low') useSolid(this.group, this.solidS ||= { ver: -1, n: 0 }); // (#480: walls without discard)
    if (this.city) { this.city.update(dt, cam); return; }
    WorldK.of(this.w).E.fnStep(1, 1e9); // (a huge footprint's boxes, a millisecond a frame)
    if (cam) this.villages(cam);
  }
}
