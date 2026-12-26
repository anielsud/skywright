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
import { layoutWanted, indexChunks } from './layout/format.js';
import { setbacksHeader } from './layout/setbacks.js';
import { openSetbacks } from './setbackTapes.js';
import { Field } from './fieldK.js';
import { placeE, textAt, TABLE } from './placeK.js';
import { openNet } from './netCols.js';
import { gunzip, openWords } from './gunzip.js';
import { bridgesFile, openBridges } from './bridges.js';
import { stamped } from './stamps.js';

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
async function get(url, kind) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return kind === 'json' ? r.json() : kind === 'blob' ? r.blob() : r.arrayBuffer();
}

// a fetched file opened, or an error that names it
async function opened(file, open) { try { return await open(); } catch (e) { throw new Error(`${file}: damaged or cut short (${e.message})`); } }

// a stamped file, open(bytes, file). One the browser kept from before an update may be broken or the wrong one while the server's is right: then once more, straight from there (?sky-dl: sw.js); the server's own: the error
async function fresh(file, z, open) {
  try { return await open(z, file); } catch (e) { const again = typeof location === 'undefined' ? null : await get(file + '?sky-dl=1').catch(() => null); if (!again) throw e; return open(again, file); }
}
// a place's stored roads, opened and seen to be this game's: each World takes them once and changes what it took (its layout's), so the next has them opened again
export class Net {
  constructor(id, file, z) { this.file = file; this.z = new Uint8Array(z); this.first = openNet(this.z, file); stamped(file, id, 'net', this.first.key); }
  take() { const B = this.first || openNet(this.z, this.file); this.first = null; return B; }
}

// the baked layout's chunk files within PRE_D of (x, z), fetched and unzipped: file -> bytes (layout/runtime.js Layout:
// the start's chunks in hand when the World is built, their meshing begun before the rest of it; #294)
const PRE_D = 2600;
async function prefetchLayout(index, dir, [x, z]) {
  const S = index.size, out = new Map();
  await Promise.all(indexChunks(index).filter((c) => c.file && Math.hypot((c.ix + 0.5) * S - x, (c.iz + 0.5) * S - z) <= PRE_D).map(async (c) => {
    try { out.set(c.file, (await gunzip(await get(dir + c.file))).buffer); } catch { /* (fetched again when it's wanted) */ } }));
  return out;
}

// ---- the photographs: the browser's part. hiB, farB: their files, for a World of this tier (the largest texture there; a place with loc.img has a ready-made hi file per
// tier, no resize). Sets D.hiBmp and D.farBmp, what is drawn (uniforms), and gives C++ their pixels, for the ground's, the grass's and the roofs' colours (2048 px is plenty)
async function decodePhotos(D, hiB, farB, quality) {
  const texSize = quality === 'high' || quality === 'ultra' ? 4096 : 2048, fit = texSize < 4096 ? { resizeWidth: texSize, resizeHeight: texSize, resizeQuality: 'high' } : {};
  [D.hiBmp, D.farBmp] = await Promise.all([createImageBitmap(hiB, D.loc.img ? {} : fit), createImageBitmap(farB, fit)]);
  D.photo(0, D.hiBmp, 2048); D.photo(1, D.farBmp, Math.min(2048, D.farBmp.width));
}
function pixels(bmp, size) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true, alpha: false }); g.drawImage(bmp, 0, 0, size, size); // (photos: nothing in them see-through, and read back twice as fast said so)
  return g.getImageData(0, 0, size, size).data;
}

// Load (once) everything a real location needs. quality: the World's tier (smaller imagery textures on low/medium). Any file that is missing, broken or
// made for other data or code fails it, by name; only the streamed land's backdrop, the statue's and the bridges' models can be done without.
// startAt(meta, osm): where the flight will start, about ([x, z]; the baked layout's chunks there fetched with the rest)
export async function loadReal(loc, quality = 'high', onProgress, startAt = null) {
  const id = loc.id, key = id + ':' + quality;
  if (cache.get(id)?.key === key) { cache.get(id).stream.prime(1500); return cache.get(id); } // (not awaited: see below)
  const dir = BASE + id + '/', D = new RealData(loc), lay = layoutWanted();
  try {
    const want = D.wanted(), files = want.map(([, f, must]) => (must ? get(dir + f) : get(dir + f).catch(() => null))), photos = [get(dir + (loc.img?.[quality] || 'hi.jpg'), 'blob'), get(dir + 'far.jpg', 'blob')];
    const cityZ = loc.city ? get(dir + 'city.bin.gz') : null; // a city's buildings (realCity.js)
    const statue = loc.city?.statue ? get('assets/landmarks/liberty.glb').catch((e) => (console.warn('[landmarks] statue model', e), null)) : null; // the Statue of Liberty scan (realLandmarks.js; tools/liberty)
    const brZ = loc.city ? get(dir + bridgesFile(quality)).catch((e) => (console.warn('[landmarks] bridges', e), null)) : null; // the landmark bridges, as models (bridges.js; tools/bake/bridges.mjs)
    const sbZ = loc.city && lay && setbacksWanted() ? get(dir + 'setbacks.bin.gz') : null; // the baked setbacks (layout/setbacks.js)
    const netZ = lay && netBakeWanted() ? get(dir + 'net.bin.gz') : null; // the World's roads (netCols.js)
    const layIx = lay ? get(dir + 'layout/index.json', 'json').catch(() => null) : null; // (the baked road layout, #294: its index now, the start's chunks once meta and osm are in)
    const all = [...files, ...photos, ...[cityZ, statue].filter(Boolean)]; for (const p of [...all, sbZ, netZ]) p?.catch(() => {}); /* (each is waited for below; one that fails before its turn is told of there) */
    let done = 0; const tick = (p) => p.then((v) => { done++; onProgress?.(done / all.length); return v; }); await Promise.all(all.map(tick));
    for (let k = 0; k < want.length; k++) { const b = await files[k]; if (b) D.take(want[k][0], b, dir); }
    const layPre = layIx && startAt ? layIx.then((ix) => (ix ? prefetchLayout(ix, dir + 'layout/', startAt(D.meta, D.osm)) : null)).catch(() => null) : null;
    for (const [k, f] of D.wanted().slice(want.length)) D.take(k, await get(dir + f), dir); // (what meta.json names: the measured ground's residuals)
    await decodePhotos(D, await photos[0], await photos[1], quality);
    D.ready(dir);
    // the streamed land the first view reaches past the coarse square: requested now, not waited for (up to 3 s on a cold
    // cache). Ground built before a tile arrives samples a coarser level or the edge means, and is rebuilt when it does
    // (geostream.js miss/rects -> World.invalidateArea; World's attach starts that bookkeeping afresh). Never fails.
    D.stream.prime();
    if (netZ) D.net = await fresh(dir + 'net.bin.gz', await netZ, async (z) => new Net(id, dir + 'net.bin.gz', z));
    if (cityZ) D.city = await opened(dir + 'city.bin.gz', async () => openWords(await cityZ, 'SKC1')); // (tools/realworld/city.py: its header, then the building records; each tile's opened when it's first wanted)
    // the baked road layout's chunks (#294; on unless ?layout=0: format.js layoutWanted): their bytes, decoded by the World
    { const ix = layIx && (await layIx); if (ix) D.layout = { index: ix, dir: dir + 'layout/', pre: (await layPre) || new Map() }; } // (none baked here: null; the chunks themselves stream in: layout/runtime.js, the start's already here)
    if (sbZ) D.setbacks = await fresh(dir + 'setbacks.bin.gz', await sbZ, (z, f) => opened(f, async () => { const b = await gunzip(z); return [b, setbacksHeader(b).key]; }).then(([b, its]) => { stamped(f, id, 'setbacks', its); return opened(f, async () => openSetbacks(b)); }));
    { const z = await brZ; if (z) D.bridges = await openBridges(z, quality); }
    { const b = await statue; if (b) try { D.statue = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b, '')).scene; } catch (e) { console.warn('[landmarks] statue model', e); } }
  } catch (e) { D.free(); throw e; }
  D.key = key;
  cache.get(id)?.dispose();
  cache.set(id, D);
  return D;
}
// the baked setbacks wanted (with the layout; ?setbacks=0 or SKY_SETBACKS=0: worked out at load, for comparisons)
const setbacksWanted = () => globalThis.SKY_SETBACKS ?? !((typeof process !== 'undefined' && process.env?.SKY_SETBACKS === '0') || (typeof location !== 'undefined' && /[?&]setbacks=0\b/.test(location.search || '')));
// a place's data, once it is loaded; null before
export function realData(loc) { return cache.get(loc.id) || null; }

// A place's data as the page's JavaScript reads it: kern/placeData.h PlaceData at p, in a module of its own (E)
const left = new FinalizationRegistry(({ E, p }) => E.pdFree(p)); // (a place's data at another tier: once no World reads it)
const NONE = [], V3 = (o) => new THREE.Vector3(o[0], o[1], o[2]);
export class RealData {
  constructor(loc, E = placeE()) {
    this.E = E; const s = new TextEncoder().encode(loc.id + '\0'), t = E.halloc(s.length) >>> 0; new Uint8Array(E.memory.buffer, t, s.length).set(s);
    this.loc = loc; this.p = E.pdNew(t) >>> 0; E.hfree(t); left.register(this, { E, p: this.p }, this); this.zMax = 10; // (zMax: the finest streamed zoom a sample may use)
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
  // photograph q (0 the detailed square's, 1 the coarse): its pixels, n x n
  photo(q, bmp, n) { const { E } = this, d = pixels(bmp, n), p = E.pdPhoto(this.p, q, n) >>> 0; if (!p) throw new Error('no memory left for a photograph'); new Uint8Array(E.memory.buffer, p, d.length).set(d); }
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
  get tables() { return new Uint32Array(this.E.memory.buffer, this.E.pdTables(this.p) >>> 0, 16); }
  get out() { return new Float64Array(this.E.memory.buffer, this.E.pdOut(this.p) >>> 0, 16); }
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
  detach() { this.stream.onInvalidate = null; }
  // water surface height of a real river at (x,z), or null when not on one (m: metres of bank to count as well)
  waterAt(x, z, m = 0) { if (!this.rivers.length) return null; const h = this.E.pdWater(this.p, x, z, m); return h === h ? h : null; }
  // where a seaplane starts on the river (a long straight reach, from the bake), or null
  waterStart() { if (!this.E.pdStart(this.p)) return null; const o = this.out; return { pos: new THREE.Vector3(o[0], 0, o[1]), heading: o[2] }; }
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
  // the mapped roads as plain lists (landStart: where 'On the road' starts): [{ cls, width, bridge, baked, pts: [[x, z]] }],
  // and the road tunnels' centre lines ([[x, z]] each)
  roadList() {
    const { E, F } = this, t = E.pdRoads(this.p) >>> 0; if (!t) throw new Error(BASE + this.loc.id + '/' + this.why()); const b = E.memory.buffer, T = new Uint32Array(b, t, 14), W = T[12], P = T[13];
    const X = new Float32Array(b, T[0], P), Z = new Float32Array(b, T[1], P), Y = new Float32Array(b, T[3], P), start = new Uint32Array(b, T[4], W), count = new Uint16Array(b, T[5], W), cls = new Uint8Array(b, T[6], W), width = new Uint8Array(b, T[7], W), fl = new Uint8Array(b, T[8], W), roads = [], tunnels = [];
    for (let k = 0; k < W; k++) {
      const s = start[k], pts = []; for (let i = 0; i < count[k]; i++) pts.push([X[s + i], Z[s + i]]);
      if (fl[k] & 2) tunnels.push({ pts, width: width[k] / 4 }); else roads.push({ cls: cls[k], width: width[k] / 4, bridge: !!(fl[k] & 1), baked: Y[s] === Y[s], pts });
    }
    return { roads, tunnels };
  }
  // villages and towns as World town sites (ambience, parked cars, the shuttle helicopter): set after the terrain
  // is flattened, so they don't level the real ground around them
  towns(w) {
    const { E } = this, n = E.pdTowns(this.p, w.half); const T = this.tables, d = new Float64Array(E.memory.buffer, T[13], n * 5).slice();
    return Array.from({ length: n }, (_, k) => { const [x, z, size, at, len] = d.subarray(k * 5, k * 5 + 5), name = textAt(E, T[15] + at, len), h = w.sampleGrid(x, z); return { name, c: new THREE.Vector3(x, h, z), dir: new THREE.Vector3(1, 0, 0), size, h }; });
  }
  // given back now, when nothing reads it: a load that failed
  free() { this.dispose(); if (this.p) { left.unregister(this); this.E.pdFree(this.p); this.p = 0; } }
  dispose() { this.tex?.hi.dispose(); this.tex?.far.dispose(); this.tex = null; this.stream?.dispose(); }
}
