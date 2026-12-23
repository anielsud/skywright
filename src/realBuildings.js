// Scenery for real-world locations from OpenStreetMap (© OpenStreetMap contributors, ODbL), baked by
// tools/realworld/bake.py: every mapped building extruded from its real footprint (walls from the facade atlas in
// buildings.js, gabled / hipped / flat roofs, Swiss chalet style up in the villages), railways, cable car lines,
// mountain lakes and rivers above the World's water level. (Generated towns, towns.js, went with the generated valley.)
import * as THREE from 'three';
import { FB } from './frameBudget.js';
import { buildingMaterial, updateBuildingLights, useSolid } from './buildings.js';
import { toLocal } from './realworld.js';
import { CityScenery } from './realCity.js';
import { Landmarks } from './realLandmarks.js';
import { mulberry32 } from './noise.js';
import { roadIndex, WORK, workSince } from './setback.js';
import { Villages } from './villageK.js';
import { pinnedMarina } from './marina.js';
import { FACADE_CUT } from './cityBuild.js';
import { waterMaterial } from './shaders.js';
import { drawLate, WATER_ORDER } from './drawOrder.js';
import { freeOnUpload } from './gpuFree.js';
import { waveNormals } from './waves.js';
import { RoadJobs, geoOf } from './roadJobs.js';
import { lakesK } from './paintK.js';

// lakes above the World's water level (buildLakes): interior depth points at least LAKE_STEP m apart, at most ~LAKE_PTS
// a lake; LAKE_MURK: the depth the water shader is given per metre of real depth (a city pond is silty: its bed gone
// within a metre or two of the shore); POND: a city's pond water (sRGB hex; foam: the shore's foam, no surf on a pond)
const LAKE_STEP = 12, LAKE_PTS = 1500, LAKE_MURK = 3;
const POND = { deep: 0x1b3329, shallow: 0x3a5440, sand: 0x3b3526, foam: 0.12 };
const inPoly = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a.y > z) !== (b.y > z) && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
/* whether (x, z) is more than r from every edge */
const clearOf = (P, x, z, r) => { for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[j], b = P[i], ax = a.x - x, az = a.y - z, bx = b.x - x, bz = b.y - z; if ((ax > r && bx > r) || (ax < -r && bx < -r) || (az > r && bz > r) || (az < -r && bz < -r)) continue; const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, -(ax * dx + az * dz) / (dx * dx + dz * dz || 1))), u = ax + dx * t, v = az + dz * t; if (u * u + v * v <= r * r) return false; } return true; };

// RealScenery.buildLakes's points and triangles (kern/paint.cpp makes the same): { P: x, z, index, at: where each lake's points start }
export function lakesJS(rings, step, most) {
  const pts = [], index = [], at = [];
  for (const flat of rings) {
    const P = [], o = pts.length / 2; at.push(o); for (let k = 0; k < flat.length; k += 2) P.push(new THREE.Vector2(flat[k], flat[k + 1]));
    if (P.length > 2 && P[0].equals(P[P.length - 1])) P.pop();
    if (P.length < 3) continue;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const p of P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.y); z1 = Math.max(z1, p.y); }
    const st = Math.max(step, Math.sqrt((x1 - x0) * (z1 - z0) / most)), S = [];
    for (let z = z0 + st / 2; z < z1; z += st) for (let x = x0 + st / 2; x < x1; x += st) if (inPoly(P, x, z) && clearOf(P, x, z, st * 0.35)) S.push([new THREE.Vector2(x, z)]);
    const all = P.concat(S.map((h) => h[0])); for (const p of all) pts.push(p.x, p.y);
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(P, S)) { const up = (all[b].y - all[a].y) * (all[c].x - all[a].x) - (all[b].x - all[a].x) * (all[c].y - all[a].y) > 0; index.push(o + a, o + (up ? b : c), o + (up ? c : b)); }
  }
  at.push(pts.length / 2); return { P: Float64Array.from(pts), index: Uint32Array.from(index), at: Int32Array.from(at) };
}

// m: the towns are built and drawn a CHUNK square at a time, hidden beyond VIEW. 2 km from Medium up: half the draws (#434); at Low 1 km: there the
// draws saved were few and the tablet's frame the tightest.
const CHUNK = { low: 1000 };
const NOW_R = 3500; // m: the chunks this near the start are built at load, the rest as the camera comes near them (villages)
const VIEW = { low: 4500, medium: 8000, high: 14000, ultra: 15000 }; // (Ultra: as far as High at least: without it Ultra fell back to 8000 m, and its rail ballast reach with it, #564)
export class RealScenery {
  constructor(world) {
    const W = (this.w = world), D = world.real;
    this.group = new THREE.Group(); world.group.add(this.group);
    
    this.view = VIEW[W.qName] ?? 8000; this.chunkM = CHUNK[W.qBase] ?? 2000;
    world.flora?.setForestMask?.((x, z) => D.forest(x, z), W.loc.flora?.bare ? (x, z) => D.bare(x, z) : null); // mapped forests (OSM) instead of noise
    const t0 = performance.now();
    // a place's pinned marina site (marina.js, #381), before the towns: they leave its patch clear
    if (W.loc.marina && W.marinaSite === undefined) W.marinaSite = pinnedMarina(W.loc.id);
    if (D.city) this.city = new CityScenery(world, D, this.group); // a city: baked footprints, built as tiled meshes
    else { this.buildBuildings(D.osm.buildings); W.layout?.onActive((b) => this.grid.relayout(b)); }
    this.landmarks = new Landmarks(world, D, this.group); // bridge structures, the Statue of Liberty, bridge decks to land on
    this.tall = !!D.city || this.landmarks.boxes.length > 0; // obstacles far above the ground: main.js tests hits at any height
    this.railMats = this.railMaterials(D.osm.rails?.length); (world.later ??= []).push(() => this.buildRails(D.osm.rails)); // (after the start: World.later, #371; update shows them once built; their materials now)
    this.buildCables(D.osm.cables);
    this.buildLakes(D.osm.lakes || []);
    this.buildRivers(D.rivers);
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
  buildBuildings(list) {
    const W = this.w, w0 = { ...WORK }, t0 = performance.now(), roads = roadIndex(W), style = { tropical: 1, rustic: 2 }[W.loc.osmStyle] || 0;
    const V = (this.grid = new Villages(W, list, W.real.osm.piers || [], roads, { chunkM: this.chunkM, minA: { low: 60, medium: 25 }[W.qName] ?? 0, seed: W.loc.seed * 5 + 3, style, det: W.qBase === 'high', whole: !FACADE_CUT.on,
      lodges: (W.loc.lodges || []).map(([lat, lon, r]) => [...toLocal(W.real.meta, lat, lon), r]) })), s0 = V.work, st = W.startAt; this.chunkList = V.built; this.footStats = V.footStats; this.refiner = V.refiner;
    // now: what stands near where the flight starts (World.startAt); the rest as the camera comes near it (update). Without a start (tests, bakes): all
    if (st) V.step(st[0], st[1], NOW_R); else V.all(); const s1 = V.work, js = workSince(w0); this.loadWork = { index: js.index + s1.index - s0.index, tests: js.tests + s1.tests - s0.tests, cells: js.cells + s1.cells - s0.cells, verts: js.verts + s1.verts - s0.verts, irr: 0, n: V.stats.n }; // (tools/test/setbacks.js)
    this.roadsMs = performance.now() - t0; this.mat = buildingMaterial({ cellPx: { low: 128, medium: 192, ultra: 384 }[W.qName] ?? 256, interiors: W.qName !== 'low', lean: W.qName === 'low' }); // the towns' atlas
    (W.windowMats ||= []).push(this.mat);
  }
  // the chunks within reach of the camera, nearest first, a frame's share of World.later at a time (looked for again once it has moved 100 m)
  villages(cam) {
    const V = this.grid, W = this.w; if (this.vilJob || (this.vilAt && (cam.x - this.vilAt[0]) ** 2 + (cam.z - this.vilAt[1]) ** 2 < 1e4)) return; this.vilAt = [cam.x, cam.z]; const r = this.view + this.chunkM; if (!V.cur && !V.wanted(cam.x, cam.z, r).length) return;
    const job = () => { if (V.step(this.vilAt[0], this.vilAt[1], r, FB.later)) (W.later ||= []).push(job); else this.vilJob = false; }; this.vilJob = true; (W.later ||= []).push(job);
  }
  get count() { return this.grid?.stats?.n ?? 0; }
  get stats() { return this.grid.stats; }
  get setbacks() { return { ...this.grid.stats, ms: this.roadsMs }; }

  // ---------------- railways: ballast + rails draped on the ground, bridges straight ----------------
  // the rails' two materials
  railMaterials(any) {
    const ballast = new THREE.MeshStandardMaterial({ color: 0x4e463e, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
    const steelM = new THREE.MeshStandardMaterial({ color: 0x8b9097, metalness: 0.8, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -6 });
    this.w.layout?.clip(ballast, steelM); // (inside a baked layout chunk the layout lays the rails on its ballast, #294)
    return { ballast, steelM };
  }
  // Merged per 2 km square (a city's rail network spans the whole map: one mesh could never be culled): squares off screen are
  // culled, and update() shows the thin steel rails only near the camera (sub-pixel beyond) and the ballast out to a few km, past
  // RAIL_COARSE_D its coarse copy. A square's three meshes are one job (kern/roads.h railJob: every line laid on the ground 6 m at
  // a time, its bridges straight between their ends' ground, the rails 0.2 m over the bed), in the roads' workers (roadJobs.js)
  buildRails(list) {
    const W = this.w, CELL = 2000, cells = new Map(), { ballast, steelM } = (this.railMats ||= this.railMaterials(list.length)), jobs = (this.railJobs ||= W.roadGroup?.userData.jobs || new RoadJobs(W));
    for (const e of list) { const f = e[2]; if (e[4] || f.length < 4) continue; /* (in a tunnel: only the baked road layout draws it, #294) */ const at = new Set(); for (let k = 0; k + 3 < f.length; k += 2) for (let i = Math.floor((Math.min(f[k], f[k + 2]) - 1) / CELL); i <= Math.floor((Math.max(f[k], f[k + 2]) + 1) / CELL); i++) for (let j = Math.floor((Math.min(f[k + 1], f[k + 3]) - 1) / CELL); j <= Math.floor((Math.max(f[k + 1], f[k + 3]) + 1) / CELL); j++) at.add(i + ',' + j);
      for (const k of at) { let L = cells.get(k); if (!L) cells.set(k, (L = [])); L.push(e); } }
    this.railView = { steel: RAIL_STEEL_D[W.qName] ?? 900, ballast: Math.min(this.view, RAIL_BALLAST_D[W.qName] ?? 6000) }; this.railChunks = [];
    const add = (g) => { const mesh = new THREE.Mesh(freeOnUpload(geoOf(g)), g.key === 'steel' ? steelM : ballast); mesh.receiveShadow = true; this.group.add(mesh); const b = g.box; this.railChunks.push({ m: mesh, x: b[6], z: b[8], r: b[9], steel: g.key === 'steel', coarse: g.key === 'steel' ? 0 : g.key === 'coarse' ? 1 : -1 }); this.railAt = null; }; // (a new chunk: its distance looked at next frame, not only once the camera's moved 20 m: standing still, every chunk drew, #474)
    const arrays = (k, L) => { let n = 0; for (const e of L) n += e[2].length; const [i, j] = k.split(',').map(Number), I = new Int32Array(L.length * 2), P = new Float64Array(n); let o = 0; L.forEach((e, q) => { I[q * 2] = e[2].length >> 1; I[q * 2 + 1] = e[1] ? 1 : 0; for (let v = 0; v < (e[2].length & ~1); v++) P[o++] = e[2][v]; }); return [Float64Array.of(i, j, CELL), I, P.subarray(0, o).slice()]; };
    this.railGen = (function* () { for (const [k, L] of cells) { const r = yield* jobs.run('rail', () => arrays(k, L)); if (!r) return; for (const g of r.geos) add(g); yield; } })();
    if (RoadJobs.inline()) { while (this.railGen && !this.railGen.next().done); this.railGen = null; } // (in place: at once; else update: a step a frame)
  }

  // ---------------- cable cars / gondolas / chair lifts: sagging cables between the stations ----------------
  buildCables(list) {
    const W = this.w, pts = [];
    for (const [kind, flat] of list) {
      for (let k = 0; k + 3 < flat.length; k += 2) {
        const ax = flat[k], az = flat[k + 1], bx = flat[k + 2], bz = flat[k + 3], L = Math.hypot(bx - ax, bz - az); if (L < 5) continue;
        const ha = W.sampleGrid(ax, az) + 12, hb = W.sampleGrid(bx, bz) + 12, segs = Math.max(4, Math.ceil(L / 40));
        for (const side of kind === 2 ? [0] : [-3, 3]) {
          const nx = -(bz - az) / L * side, nz = (bx - ax) / L * side;
          let prev = null;
          for (let s = 0; s <= segs; s++) {
            const t = s / segs, x = ax + (bx - ax) * t + nx, z = az + (bz - az) * t + nz;
            let y = ha + (hb - ha) * t - Math.sin(t * Math.PI) * L * 0.035; // the sag
            y = Math.max(y, W.sampleGrid(x, z) + 3);
            if (prev) pts.push(...prev, x, y, z);
            prev = [x, y, z];
          }
        }
      }
    }
    if (!pts.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const ls = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.8 })); ls.name = 'cableCars'; /* (named: New mode's draw side, src/gfx/layers/sites.js) */ this.group.add(ls);
  }

  // ---------------- lakes above the World's water level: flat water at their own level ----------------
  // (the valley lakes at the World's level are its water.) Drawn with the World's water (#600: Central Park's Lake, Pond,
  // Turtle Pond and Harlem Meer were a flat MeshStandardMaterial, a mirror of a blank environment: opaque blue beside
  // the rivers' ripples and sky): the baked layout's water material (waterMaterial vdepth + shore: the depth under each
  // vertex given, no depth map, so any level works), the same program as the harbour's (no new one) with the sun, sky,
  // fog and time uniforms shared; Low its lite form (#480/#548) as the rivers. A city's ponds get their own colours
  // (silty olive water over a mud bed, no surf: separate uniform values, same program). Interior points every LAKE_STEP
  // m (earcut Steiner points) carry the depth: the outline alone made every pond a 0 m shallow, all sand and foam.
  buildLakes(list) {
    const W = this.w, L = lakesK(list.map((l) => l[1]), LAKE_STEP, LAKE_PTS) || lakesJS(list.map((l) => l[1]), LAKE_STEP, LAKE_PTS), n = L.P.length / 2;
    if (!L.index.length) return;
    const pos = new Float32Array(n * 3), dep = new Float32Array(n), g = new THREE.BufferGeometry();
    list.forEach(([lvl], l) => { for (let k = L.at[l]; k < L.at[l + 1]; k++) { const x = L.P[k * 2], z = L.P[k * 2 + 1]; pos[k * 3] = x; pos[k * 3 + 1] = lvl + 0.05; pos[k * 3 + 2] = z; dep[k] = Math.max(0, lvl - W.heightAt(x, z)) * LAKE_MURK; } });
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(n > 65535 ? L.index : Uint16Array.from(L.index), 1));
    const wm = W.waterMat;
    if (!wm) { g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x1f4a52, roughness: 0.06, metalness: 0.1, envMapIntensity: 1 })); m.receiveShadow = true; this.group.add(m); return; } // (no World water: as before)
    g.setAttribute('aDepth', new THREE.BufferAttribute(dep, 1)); g.computeBoundingSphere();
    const U = wm.userData.U, pal = W.loc.city ? POND : null;
    const U2 = pal ? { ...U, deepCol: { value: new THREE.Color(pal.deep) }, shallowCol: { value: new THREE.Color(pal.shallow) }, sandCol: { value: new THREE.Color(pal.sand) }, foamAmt: { value: pal.foam } } : U;
    const mat = !pal && W.layout?.mats?.water ? W.layout.mats.water : waterMaterial({ U: U2, shore: true, vdepth: true, lite: wm.userData.lite });
    const m = drawLate(new THREE.Mesh(g, mat), WATER_ORDER); m.name = 'lakes'; this.lakes = m; this.group.add(m);
  }

  // ---------------- rivers above the World's water level (the Colorado): a ribbon on the baked downhill surface ----------------
  buildRivers(list) {
    if (!list.length) return;
    const pos = [], uv = [], idx = [];
    for (const P of list) {
      const o = pos.length / 3; let v = 0;
      P.forEach((p, i) => {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
        const w = p.w + 14, nx = -dz / L * w, nz = dx / L * w; // a little wider than the bed: the edges tuck under the banks
        if (i) v += Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z);
        pos.push(p.x - nx, p.h, p.z - nz, p.x + nx, p.h, p.z + nz); uv.push(0, v / 40, w / 20, v / 40);
        if (i) { const k = o + (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    g.computeVertexNormals(); g.computeBoundingSphere();
    // ripples: a tileable normal map from a few plane waves, drifting downstream (update)
    const s = 128, c = document.createElement('canvas'); c.width = c.height = s;
    const cx = c.getContext('2d'), img = cx.createImageData(s, s), rr = mulberry32(17), wv = [];
    for (let k = 0; k < 24; k++) { const f = 1 + Math.floor(rr() ** 1.5 * 12), a = (rr() - 0.5) * 2.2; wv.push([Math.round(Math.sin(a) * f) || 1, Math.round(Math.cos(a) * f * 1.6), 1 / f, rr() * 6.28]); }
    waveNormals(img.data, s, wv, 0.05);
    cx.putImageData(img, 0, 0);
    const nt = new THREE.CanvasTexture(c); nt.wrapS = nt.wrapT = THREE.RepeatWrapping;
    const mat = new THREE.MeshStandardMaterial({ color: this.w.loc.river?.color ?? 0x3a5a50, roughness: 0.3, metalness: 0, normalMap: nt, normalScale: new THREE.Vector2(0.45, 0.45), envMapIntensity: 0.5 });
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true;
    this.river = m; this.group.add(m);
  }

  hit(p) {
    const lh = this.landmarks.hit(p); if (lh) return lh;
    if (this.city) return this.city.hit(p);
    return this.grid.hit(p);
  }
  update(dt, t, fx, cam) {
    if (this.railGen?.next().done) this.railGen = null; // (the railways: a square's meshes as its worker has them)
    updateBuildingLights(this.w, t || 0); // (the windows lit at this hour, the place's habits)
    if (this.w.qName === 'low') useSolid(this.group, this.solidS ||= { ver: -1, n: 0 }); // (#480: walls without discard)
    if (this.river) this.river.material.normalMap.offset.y = -(t || 0) * 0.06; // flowing downstream
    if (cam && this.railChunks && !(this.railAt && (cam.x - this.railAt.x) ** 2 + (cam.z - this.railAt.z) ** 2 < 400)) { this.railAt = { x: cam.x, z: cam.z }; for (const c of this.railChunks) { const d = Math.hypot(c.x - cam.x, c.z - cam.z) - c.r; c.m.visible = d < (c.steel ? this.railView.steel : this.railView.ballast) && (!c.coarse || (c.coarse > 0) === d >= RAIL_COARSE_D); } } // (again only once the camera's moved 20 m: views of hundreds of m, #469)
    if (this.city) { this.city.update(dt, cam); this.landmarks.update(dt, cam); return; }
    if (this.refiner?.jobs.length) this.refiner.step(1); // (a huge footprint's boxes, a millisecond a frame)
    if (cam) this.villages(cam);
  }
}

// railways: how far the steel rails (14 cm wide: under a pixel beyond this) and the ballast bed (3.6 m) are drawn
const RAIL_STEEL_D = { low: 600, medium: 900, high: 1500, ultra: 1500 }, RAIL_BALLAST_D = { low: 4000, medium: 6000, high: 10000, ultra: 12000 };
// (#480 round 7b) a 2 km square of ballast whose nearest point is RAIL_COARSE_D or more away draws its coarse copy: every
// RAIL_COARSE-th point of the 6 m steps (30 m chords: at 1.5 km a curve of 300 m radius is off by 0.4 m, under a pixel).
// New York's beds were ~15% of the towns' triangles in a view over Manhattan, nearly all of them km away.
const RAIL_COARSE_D = 1500; // (every fifth: kern/roads.h railJob)
