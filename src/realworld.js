// Real-world locations, built from geodata baked offline by tools/realworld/bake.py into assets/real/<id>/:
// heights (AWS Terrain Tiles), imagery (Sentinel-2 cloudless by EOX, CC BY 4.0; in the US, USDA NAIP aerial photos,
// public domain) and OpenStreetMap data (ODbL).
// Two nested squares: a detailed one (~20 m heights, ~5-10 m imagery) around the airport, and a coarse one
// (~230 m heights, ~120 m imagery) out to the haze, so the real mountains carry on to the horizon. Past the coarse
// square the same sources are streamed while flying (src/geostream.js), so a fast jet never reaches an edge.
// Everything is loaded before the World is built (loadReal). The game frame: metres, origin at the runway centre,
// -z along the runway, which points to the compass bearing loc.north.
//
// A place's files are opened, checked and kept by C++ (kern/placeData.h, in the module its ground is read in: fieldK.js), and what is asked of them is answered
// there. The page's part, here: fetching a file's bytes when C++ asks for it, having the browser decode the two photographs, and giving them out to the
// JavaScript that still reads them (RealData, a face over it).
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/addons/meshopt_decoder.module.js';
import { GeoStream } from './geostream.js';
import { netBakeWanted } from './netBake.js';
import { layoutWanted } from './layout/format.js';
import { Field } from './fieldK.js';
import { textAt, TABLE } from './placeK.js';
import { landE, ASK } from './worldK.js';
import { putIn } from './kernMod.js';
import { siteBytes } from './packs.js';
import { CityFile, SetbacksFile, BridgesFile, Net, FarFile, CliffFile, squaresOf, headOf } from './storedK.js';
import { STAMPS } from './stamps.js';

const BASE = 'assets/real/', DESHADE = 0.3; // (how much of the imagery's baked-in shading to remove, shaders.js)
const cache = new Map(); // id -> loaded data (kept for the session: flying here again needs no reload)

// the places' settings (kern/places.h). height: its ground's, once its data is in; flora.h: a real height as the plants' palette has it
export const REAL_LOCATIONS = TABLE;
for (const L of Object.values(TABLE)) {
  L.height = function (n, x, z) { const D = cache.get(this.id); return D ? D.height(x, z) : this.rwyH; };
  if (L.flora) { const { from, k, biome, snowline, ...rest } = L.flora; L.flora = { biome, snowline, h: (h) => (h - from) * k, ...rest }; }
}

// a lat / lon in the game frame (the same equirectangular projection as tools/realworld/bake.py to_local)
export function toLocal(meta, lat, lon) {
  const th = THREE.MathUtils.degToRad(meta.north || 0), d = Math.PI / 180, R = 6371008.8;
  const E = (lon - meta.lon0) * d * R * Math.cos(meta.lat0 * d), N = (lat - meta.lat0) * d * R;
  return [E * Math.cos(th) - N * Math.sin(th), -(E * Math.sin(th) + N * Math.cos(th))];
}

// ---- the photographs: the browser's part. hiB, farB: their files, for a World of this tier (the largest texture there; a place with loc.img has a ready-made hi file per
// tier, no resize). Sets D.hiBmp and D.farBmp, what is drawn (uniforms), and gives C++ their pixels, for the ground's, the grass's and the roofs' colours (2048 px is plenty)
// px: the same pixels as the stored photos' worker gives them (photos.js pixels; { d, n } each): then neither file is fetched, and what is drawn comes after (photos.js into)
async function decodePhotos(D, hiB, farB, quality, px) {
  if (px) { const P = await px; if (!D.p) return; [D.hiBmp, D.farBmp] = [P.hi, P.far].map(({ n }) => ({ width: n, height: n })); D.photo(0, P.hi.d, P.hi.n); D.photo(1, P.far.d, P.far.n); return; }
  const texSize = quality === 'high' || quality === 'ultra' ? 4096 : 2048, fit = texSize < 4096 ? { resizeWidth: texSize, resizeHeight: texSize, resizeQuality: 'high' } : {};
  [D.hiBmp, D.farBmp] = await Promise.all([createImageBitmap(hiB, D.loc.img ? {} : fit), createImageBitmap(farB, fit)]); if (!D.p) return; /* (given up meanwhile) */
  { const n = Math.min(2048, D.farBmp.width); D.photo(0, pixels(D.hiBmp, 2048), 2048); D.photo(1, pixels(D.farBmp, n), n); }
}
function pixels(bmp, size) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true, alpha: false }); g.drawImage(bmp, 0, 0, size, size); // (photos: nothing in them see-through, and read back twice as fast said so)
  return g.getImageData(0, 0, size, size).data;
}

// Load (once) everything a real location needs. quality: the World's tier (smaller imagery textures on low/medium). Any file that is missing, broken or
// made for other data or code fails it, by name; only the streamed land's backdrop, the statue's and the bridges' models can be done without.
// start: this is a start of the game's, which needs more (kern/placeFiles.h START): { at: where the flight will start, about ([x, z]; 'road': where 'On the road' does; null: not known), kept: its World is kept from
// before, map: the streets' picture wanted (groundMap.js), pixels: the photographs' as
// photos.js has them (decodePhotos px: then neither JPEG is fetched), ready: { models, pictures, cars, walls, blocks, shown }: what the page gets ready itself when it is told to (a promise each, or nothing;
// blocks(D): the photographs as the chip holds them, null: the JPEGs) }. Then start.where: where it starts, for the World
export async function loadReal(loc, quality = 'high', onProgress, start = null) {
  const id = loc.id, key = id + ':' + quality, had = cache.get(id), held = had?.key === key ? had : null;
  if (held) { held.stream.prime(1500); if (!start) return held; await new Load(held, quality, onProgress, start, true).end; return held; } // (prime: not awaited: see Load's WHOLE)
  const D = new RealData(loc); try { await new Load(D, quality, onProgress, start).end; } catch (e) { D.free(); throw e; }
  D.key = key;
  cache.get(id)?.dispose();
  cache.set(id, D);
  return D;
}

// One load of a place: C++ has the list of its files, asks for each, opens the data's own and says when the page is to open one of the rest (kern/placeFiles.h, whose numbers these are)
const TIERS = ['low', 'medium', 'high', 'ultra'], META = 0, OSM = 4, PHOTO = 8, PHOTO_FAR = 9, CITY = 10, STATUE = 11, BRIDGES = 15, STAMPED = 16, FITS = 18, FARCITY = 19, MAP = 21, MODELS = 24, WHOLE = 31, NEAR = 64, LOAD = 4096, [OPEN, SHARE, DONE] = [0, 1, 2], loads = new Map();
const WITHOUT = { [STATUE]: '[landmarks] statue model', [BRIDGES]: '[landmarks] bridges', [MAP]: '[groundmap]' }, PARTS = ['models', 'pictures', 'cars', 'walls', 'blocks', 'shown']; // (the page's own, from MODELS on) // (said when it can't be had)
const PACKED = new Set([FITS, FARCITY]); // (on the site in a pack only: packs.js)
const OURS = new Set([PHOTO, PHOTO_FAR, STATUE, MAP]), KEEP = new Set([META, OSM, ...OURS]); // (opened by the page; and those it reads too)
const json = (b) => JSON.parse(new TextDecoder().decode(b));
class Load {
  constructor(D, quality, onProgress, start, held = false) {
    const { E, loc } = D, lay = layoutWanted(), t = (s) => putIn(E, new TextEncoder().encode(s + '\0')); Object.assign(this, { D, E, quality, onProgress, start, dir: BASE + loc.id + '/', files: [], over: false }); this.end = new Promise((yes, no) => { this.yes = yes; this.no = no; });
    const dir = t(this.dir), photo = t(loc.img?.[quality] || 'hi.jpg'); this.n = E.ldOpen(D.p, dir, photo, TIERS.indexOf(quality), (lay && netBakeWanted() ? 4 : 0) | (lay ? 8 : 0) | (lay && setbacksWanted() ? 16 : 0) | (typeof location === 'undefined' ? 0 : 64) | (start ? 128 | (start.map && typeof createImageBitmap !== 'undefined' && !D.mapBmp ? 256 : 0) | (start.ready?.blocks ? 512 : 0) | (start.kept ? 2048 : 0) : 0) | (held ? 1024 : 0)) >>> 0; E.hfree(dir); E.hfree(photo);
    loads.set(this.n, this); if (start?.at) E.ldFrom(this.n, ...(start.at === 'road' ? [0, 0, 1] : [...start.at, 0])); E.ldGo(this.n);
  }
  // C++ asks for file k of it. What the page opens itself stays here (files), the rest's bytes go in. (The table of stamps this page has already, as it runs)
  ask(id, k, path) {
    if (this.start?.pixels && (k === PHOTO || k === PHOTO_FAR)) { this.files[k] = null; Promise.resolve().then(() => this.came(id, k)); return; }
    const p = (async () => { if (k === STAMPED) return new TextEncoder().encode(JSON.stringify(STAMPS)).buffer; if (PACKED.has(k)) return siteBytes(path).catch((e) => { throw new Error(`${path}: ${e?.message || e}`); }); const r = await fetch(path); if (!r.ok) throw new Error(`${path}: ${r.status}`); return k === PHOTO || k === PHOTO_FAR || k === MAP ? r.blob() : r.arrayBuffer(); })(); if (k < NEAR) this.files[k] = p;
    p.then((b) => this.came(id, k, path, b), (e) => { if (WITHOUT[k]) console.warn(WITHOUT[k], e); this.lost(id, e); });
  }
  came(id, k, path, b) {
    if (this.over) return; const { E } = this; if (OURS.has(k)) { E.ldFile(id, 0, 0, 0); return; } if (k < NEAR && !KEEP.has(k)) this.files[k] = null; const u = new Uint8Array(b), p = E.fileRoom(u.length) >>> 0; if (!p) { this.lost(id, new Error(`${path}: no memory left for it`)); return; }
    new Uint8Array(E.memory.buffer, p, u.length).set(u); const n = u.length; if (!KEEP.has(k)) b.transfer?.(0); /* (the page's copy let go of now, not when it is next swept: 60 MB of New York's) */ E.ldFile(id, 0, p, n);
  }
  lost(id, e) { if (this.over) return; const u = new TextEncoder().encode(e?.message ?? String(e)), p = putIn(this.E, u); this.E.ldFile(id, 2, p, u.length); }
  // what C++ says of it, in the middle of a call: answered after it
  does(what, k, x) {
    if (what === SHARE) { this.onProgress?.(x); return; }
    if (what === OPEN) { Promise.resolve().then(() => this.open(k)).then(() => this.opened(k), (e) => this.opened(k, e)); return; }
    this.over = true; const why = what === DONE ? null : textAt(this.E, this.E.ldWhy(this.n)); Promise.resolve().then(() => { const { E, start } = this, at = start && why === null ? E.ldAt(this.n) >>> 0 : 0; if (at) start.where = [...new Float64Array(E.memory.buffer, at, 2)]; E.ldShut(this.n); loads.delete(this.n); if (why !== null) { this.no(new Error(why)); return; } this.D.stored(this.dir, this.quality, !!start); this.yes(this.D); });
  }
  opened(k, e = null) { if (this.over) return; const { E } = this, p = e ? putIn(E, new TextEncoder().encode((e.message ?? String(e)) + '\0')) : 0; E.ldOpened(this.n, k, p); if (p) E.hfree(p); }
  async open(k) {
    const { D, dir, quality } = this; if (k >= MODELS && k !== WHOLE) { await this.start.ready?.[PARTS[k - MODELS]]?.(D); return; } const z = await this.files[k]; if (this.over) return;
    switch (k) {
      // (all of the data is in by now: the JavaScript that reads more of meta.json and osm.json than C++ does has them parsed)
      case PHOTO: D.meta = json(await this.files[META]); D.osm = json(await this.files[OSM]); await decodePhotos(D, z, await this.files[PHOTO_FAR], quality, this.start?.pixels); return;
      // the streamed land the first view reaches past the coarse square: requested now, not waited for (up to 3 s on a cold
      // cache). Ground built before a tile arrives samples a coarser level or the edge means, and is rebuilt when it does
      // (geostream.js miss/rects -> World.invalidateArea; World's attach starts that bookkeeping afresh). Never fails.
      case WHOLE: D.ready(dir); D.stream.prime(); return;
      case MAP: try { D.mapBmp = await createImageBitmap(z, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); } catch (e) { console.warn(WITHOUT[MAP], e?.message || e); } return; // (the layout's ground map, painted into the imagery: groundMap.js)
      case STATUE: try { D.statue = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(z, '')).scene; } catch (e) { console.warn(WITHOUT[STATUE], e); } return; // the Statue of Liberty scan (realLandmarks.js; tools/liberty)
    }
  }
}
ASK.files = { ask: (id, path) => loads.get(Math.floor(id / LOAD))?.ask(id, id % LOAD, path), does: (n, what, k, x) => loads.get(n)?.does(what, k, x) };
// the baked setbacks wanted (with the layout; ?setbacks=0 or SKY_SETBACKS=0: worked out at load, for comparisons)
const setbacksWanted = () => globalThis.SKY_SETBACKS ?? !((typeof process !== 'undefined' && process.env?.SKY_SETBACKS === '0') || (typeof location !== 'undefined' && /[?&]setbacks=0\b/.test(location.search || '')));
// a place's data, once it is loaded; null before
export function realData(loc) { return cache.get(loc.id) || null; }

// A place's data as the page's JavaScript reads it: kern/placeData.h PlaceData at p, in the game's own memory (E: landE)
const left = new FinalizationRegistry(({ E, p }) => E.pdShut(p)); // (a place's data at another tier: once no World reads it)
const NONE = [], V3 = (o) => new THREE.Vector3(o[0], o[1], o[2]);
export class RealData {
  constructor(loc, E = landE()) {
    this.E = E; const s = new TextEncoder().encode(loc.id + '\0'), t = E.halloc(s.length) >>> 0; new Uint8Array(E.memory.buffer, t, s.length).set(s);
    this.loc = loc; this.p = E.pdOpen(t) >>> 0; E.hfree(t); left.register(this, { E, p: this.p }, this); this.zMax = 10; // (zMax: the finest streamed zoom a sample may use)
  }
  // the files C++ asks for: [its number, its name, whether the place can't do without it] each
  wanted() { const { E } = this, L = []; for (let k = 0, s; (s = E.pdWant(this.p, k)); k++) L.push([k, textAt(E, s), !!E.pdMust(k)]); return L; }
  why() { return textAt(this.E, this.E.pdWhy(this.p)); }
  // file k's bytes in; the JavaScript that reads more of meta.json and osm.json than C++ does has them parsed
  take(k, file, dir = '') {
    const { E } = this, u = new Uint8Array(file), b = E.fileRoom(u.length) >>> 0; if (!b) throw new Error(`${dir}${textAt(E, E.pdWant(this.p, k))}: no memory left for it`); new Uint8Array(E.memory.buffer, b, u.length).set(u);
    if (!E.pdTake(this.p, k, b, u.length) && E.pdMust(k)) throw new Error(dir + this.why());
    if (k === 0) this.meta = JSON.parse(new TextDecoder().decode(u)); else if (k === 4) this.osm = JSON.parse(new TextDecoder().decode(u));
  }
  // photograph q (0 the detailed square's, 1 the coarse): its pixels, n x n, RGBA
  photo(q, d, n) { const { E } = this, p = E.pdPhoto(this.p, q, n) >>> 0; if (!p) throw new Error('no memory left for a photograph'); new Uint8Array(E.memory.buffer, p, d.length).set(d); }
  // all of it in
  ready(dir = '') {
    const { E, meta } = this, g = E.pdReady(this.p) >>> 0; if (!g) throw new Error(dir + this.why()); const wl = this.loc.water;
    this.stream = new GeoStream(meta, null, null, null, 0, { E, p: g, wl: meta.water ?? wl }); this.stream.matchTint = () => E.pdTint(this.p);
    this.wl = wl; this.gain = this.loc.satGain ?? 1.35; this.gainS = E.pdGain(this.p); this.structures = !!this.tables[9]; // (gain: imagery brightness, linear; per place: aerial photos come brighter than Sentinel-2. structures: whether the place's roads are the measured ones, #603)
    const T = this.tables, side = (S) => S.size / (S.n - 1); this.hi = { ...meta.hi, sp: side(meta.hi) }; this.far = { ...meta.far, sp: side(meta.far) }; this.hiPx = { ...meta.hi, n: 2048 }; this.farPx = { ...meta.far, n: Math.min(2048, this.farBmp.width) };
    this.cover = { ...meta.hi, n: T[5] }; if (T[7]) this.fine = { f: T[6], B: T[8], n: T[7], x0: meta.hi.x0, z0: meta.hi.z0, sp: this.hi.sp / T[6] };
    const F32 = Float32Array, U8 = Uint8Array, sq = (G) => G.n * G.n; this.view(this.hi, 'H', F32, 0, sq(this.hi)); this.view(this.far, 'H', F32, 1, sq(this.far));
    this.view(this.hiPx, 'd', U8, 2, sq(this.hiPx) * 4); this.view(this.farPx, 'd', U8, 3, sq(this.farPx) * 4); this.view(this.cover, 'd', U8, 4, sq(this.cover));
    this.rivers = this.riversOut(T); this.F = new Field(this); return this;
  }
  // the rest of its files, opened by C++ (kern/placeOpen.h), for the JavaScript that reads them (storedK.js): what there is none of stays unset. start: with what a start needs besides
  stored(dir, quality, start) {
    const { E, p } = this, at = (f) => dir + f; if (start) { this.squares = squaresOf(E, p, dir); this.farCity = FarFile.of(E, p); this.cliffs ||= CliffFile.of(E, p); } if (this.net) return; this.city = CityFile.of(E, p, at('city.bin.gz')); this.setbacks = SetbacksFile.of(E, p); this.bridges = BridgesFile.of(E, p, quality, at); this.net = Net.of(E, p, at('net.bin.gz'));
    const t = headOf(E, p, 3); if (t) this.layout = { index: JSON.parse(t), dir: dir + 'layout/' };
  }
  get tables() { return new Uint32Array(this.E.memory.buffer, this.E.pdTables(this.p) >>> 0, 16).slice(); } // (a copy: the memory may grow while they are in hand)
  get out() { return new Float64Array(this.E.memory.buffer, this.E.pdOut(this.p) >>> 0, 16); }
  coverAt() { return this.tables[4]; } // (the land cover, where it lies: worldK.js)
  // o[f]: table q's n numbers where they lie, seen afresh when the module's memory has grown, whoever made it grow (every place's data is in the one module). Set to something else (the
  // plants' copy of the cover, shared with their workers: flora.js), it's that
  view(o, f, T, q, n) {
    let v, own; Object.defineProperty(o, f, { enumerable: true, configurable: true, set: (x) => { own = x; }, get: () => { if (own) return own; const b = this.E.memory.buffer; return v?.buffer === b ? v : (v = new T(b, this.tables[q], n)); } });
  }
  // the real rivers far above the World's water: each its points { x, z, h, w }
  riversOut(T) { const b = this.E.memory.buffer, n = T[12]; if (!n) return []; const end = new Int32Array(b, T[11], n), d = new Float64Array(b, T[10], end[n - 1] * 4), L = []; for (let q = 0, i = 0; q < n; q++) { const P = []; for (; i < end[q]; i++) P.push({ x: d[i * 4], z: d[i * 4 + 1], h: d[i * 4 + 2], w: d[i * 4 + 3] }); L.push(P); } return L; }
  // the coarse square's mean height and colour along its edge: what ground with no data at all looks like (offline)
  edgeMeans() { this.E.pdMeans(this.p); const o = this.out; return { h: o[0], c: [o[1], o[2], o[3]] }; }
  // the World this data is building (one at a time): streamed tiles that arrive rebuild its ground
  attach(w) { this.stream.reset(); this.stream.onInvalidate = (x0, z0, x1, z1) => w.invalidateArea(x0, z0, x1, z1); this.stream.radius = () => w.tiles?.far.viewDist() ?? 130000; }
  detach() { this.stream.onInvalidate = null; if (this.F) this.F.of = this.F.plan = null; } // (F: the ground's field, fieldK.js: it stays with this data, which stays for the session, and would keep the World it last lay for)
  // water surface height of a real river at (x,z), or null when not on one (m: metres of bank to count as well)
  waterAt(x, z, m = 0) { if (!this.rivers.length) return null; const h = this.E.pdWater(this.p, x, z, m); return h === h ? h : null; }
  // where a seaplane starts on the river (a long straight reach, from the bake), or null
  waterStart() { if (!this.E.pdStart(this.p)) return null; const o = this.out; return { pos: new THREE.Vector3(o[0], 0, o[1]), heading: o[2] }; }
  // where a start on the road is, about (the place's roadStart: kern/placeData.h roadHint)
  roadHint() { this.E.pdHint(this.p); return [this.out[0], this.out[1]]; }
  // distance (m) inside the detailed square (negative outside)
  inHi(x, z) { const G = this.hi; return Math.min(x - G.x0, G.x0 + G.size - x, z - G.z0, G.z0 + G.size - z); }
  // the measured ground's fine residuals (#603; 0 without them, and at the hi grid's points)
  fineAt(x, z) { return this.fine ? this.E.pdFine(this.p, x, z) : 0; }
  // the ground as it lies: heights, and the imagery's colour (sRGB 0..1, like the baked albedo)
  height(x, z) { return this.E.pdHeight(this.p, x, z); }
  color(x, z, c) { this.E.pdColour(this.p, x, z); const o = this.out; return c.setRGB(o[0], o[1], o[2]); }
  // nothing grows here (buildings, roads, water; in a city everything but the parks): Flora's bare mask
  bare(x, z) { return this.E.pdCover(this.p, x, z) === 0; }
  // forest density 0..1 from the mapped forests (OSM), for Flora.setForestMask; 0 on houses, roads, water and
  // glaciers; null outside the data (Flora falls back to its own forest noise there)
  forest(x, z) { const v = this.E.pdCover(this.p, x, z); return v < 0 ? null : v <= 1 ? 0 : (v - 1) / 254; }
  // shader uniforms for the satellite imagery (merged into the terrain material's detail uniforms)
  uniforms() {
    if (!this.tex) {
      const mk = (bmp) => { const t = new THREE.Texture(bmp); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t; };
      this.tex = { hi: mk((this.paintHi && this.paintHi(this.hiBmp, this.meta.hi, this.gainS)) || this.hiBmp), far: mk(this.farBmp) }; // (paintHi: World's airport infield, airportGround.js)
    }
    const h = this.meta.hi, f = this.meta.far;
    return {
      satHi: { value: this.tex.hi }, satFar: { value: this.tex.far },
      satHiR: { value: new THREE.Vector4(h.x0, h.z0, 1 / h.size, 0) }, satFarR: { value: new THREE.Vector4(f.x0, f.z0, 1 / f.size, 5000 / f.size) }, // (w: the fading band into the streamed land, shaders.js satColor; kern/placeData.h BAND)
      satSun: { value: this.captureSun() }, satGain: { value: this.gain }, satDeshade: { value: this.loc.sat?.deshade ?? DESHADE }, satDetail: { value: this.loc.sat?.detail ?? 1 },
      satCliff: { value: new THREE.Vector4(...(this.loc.cliff || [0.15, 0.14, 0.125, 0.75])) }, // colour of steep rock the photo can't see, and how much
    };
  }
  // where the sun was for the imagery, in the game frame
  captureSun() { this.E.pdSun(this.p); return V3(this.out); }
  // the plazas (pedestrian areas and squares) inside the core, off the airport and the stunt sites, on dry land: [{ cls, surf, ring, bb }]
  plazaList(w) {
    const { E, F } = this, cut = w.stuntPlan?.cut || NONE; F.place(w); const c = cut.length ? E.halloc(cut.length * 48) >>> 0 : 0; if (c) new Float64Array(E.memory.buffer, c, cut.length * 6).set(cut.flatMap((R) => [R.x, R.z, R.c, R.s, R.hx, R.hz]));
    const n = E.pdPlazas(this.p, w.half, w.waterLevel, c, cut.length); if (c) E.hfree(c); if (n < 0) throw new Error(BASE + this.loc.id + '/' + this.why());
    const T = this.tables, d = new Float64Array(E.memory.buffer, T[13], n * 8), r = new Float32Array(E.memory.buffer, T[14], n ? (d[n * 8 - 2] + d[n * 8 - 1]) * 2 : 0);
    return Array.from({ length: n }, (_, k) => { const [cls, surf, x0, z0, x1, z1, at, m] = d.subarray(k * 8, k * 8 + 8); return { cls, surf, ring: r.slice(at * 2, (at + m) * 2), bb: [x0, z0, x1, z1] }; });
  }
  // the mapped roads' lists as they stand in the place's module (landStart.js: where 'On the road' starts): good till it is asked for anything else
  roads() {
    const { E } = this, t = E.pdRoads(this.p) >>> 0; if (!t) throw new Error(BASE + this.loc.id + '/' + this.why()); const b = E.memory.buffer, T = new Uint32Array(b, t, 14), W = T[12], P = T[13];
    return { ways: W, x: new Float32Array(b, T[0], P), z: new Float32Array(b, T[1], P), y: new Float32Array(b, T[3], P), start: new Uint32Array(b, T[4], W), count: new Uint16Array(b, T[5], W), cls: new Uint8Array(b, T[6], W), width: new Uint8Array(b, T[7], W), flags: new Uint8Array(b, T[8], W) };
  }
  // villages and towns as World town sites (ambience, parked cars, the shuttle helicopter): set after the terrain
  // is flattened, so they don't level the real ground around them
  towns(w) {
    const { E } = this, n = E.pdTowns(this.p, w.half); const T = this.tables, d = new Float64Array(E.memory.buffer, T[13], n * 5).slice();
    return Array.from({ length: n }, (_, k) => { const [x, z, size, at, len] = d.subarray(k * 5, k * 5 + 5), name = textAt(E, T[15] + at, len), h = w.sampleGrid(x, z); return { name, c: new THREE.Vector3(x, h, z), dir: new THREE.Vector3(1, 0, 0), size, h }; });
  }
  // given back now, when nothing reads it: a load that failed
  free() { this.dispose(); if (this.p) { left.unregister(this); this.E.pdShut(this.p); this.p = 0; } }
  dispose() { this.tex?.hi.dispose(); this.tex?.far.dispose(); this.tex = null; this.stream?.dispose(); }
}
