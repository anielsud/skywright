// Real geodata streamed at runtime, for the land past the edge of a real place's baked squares (src/realworld.js).
// The bake stops at its coarse square (120-240 km); an SR-71 crosses that in a couple of minutes (#151). Past it the same two sources the
// bake reads are fetched as web-mercator tiles while flying: heights from AWS Terrain Tiles (Terrarium PNG) and Sentinel-2 cloudless 2016 by
// EOX (CC BY 4.0) for the colour. Which tiles, in what order, which are kept, what is read from them and what ground is made again when
// one comes: kern/geo.h, in the memory of the place's own compiled ground (fieldK.js), which also reads the files shipped with the place and
// opens the heights out of their pictures (kern/png.h). Here: the network (the Cache API keeps the files for repeat flights and a
// briefly-offline tablet), a worker that fetches and runs that job, having the browser decode the photos, and who is told. Nothing here throws: offline, a sample falls back to the nearest coarser level, then to the baked square's mean edge
// colour and height.
import { now as clock } from './stepClock.js';
import { WASM } from '../vendor/kern/field.js';
import { always, compiled, putIn } from './kernMod.js';
import { CLOCK } from './fieldK.js';

const ELEV = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const IMG = (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${y}/${x}.jpg`;
export const geoTileUrl = (kind, z, x, y) => (kind === 'e' ? ELEV : IMG)(z, x, y); // (tools/realworld/geotiles.mjs bakes these)
export const GEO_CACHE = 'skywright-geo-v1'; // (sw.js keeps it across releases and leaves these requests to us)
const CACHE_MAX = 1500; // tiles kept in the Cache API (~70 KB each)
// a tile's one number (kern/geo.h keyOf), and back
export const geoKey = (kind, Z, tx, ty) => ((Z * 4096 + ty) * 4096 + tx) * 2 + (kind === 'i' ? 1 : 0);
export const geoTile = (k) => ({ kind: k & 1 ? 'i' : 'e', Z: k >> 25, tx: (k >> 1) & 4095, ty: (k >> 13) & 4095 });

// The worker: a tile's file (Cache API first, or the one shipped with the place) made off the main thread into what is kept, by the compiled
// ground's own code (its module, sent first): heights opened and given their sea floor there (wl: the sea's level, NaN: none), a photo decoded
// by the browser and graded there
const SRC = `
const CACHE = ${JSON.stringify(GEO_CACHE)}, MAX = ${CACHE_MAX};
let cache = null, puts = 0, E = null, cv = null;
const open = async () => { try { return cache || (cache = await caches.open(CACHE)); } catch (e) { return null; } };
async function trim() { const c = await open(); if (!c) return; try { const ks = await c.keys(); for (let k = 0; k < ks.length - MAX * 0.8 && ks.length > MAX; k++) await c.delete(ks[k]); } catch (e) {} }
setTimeout(trim, 15000);
async function fileOf(url) {
  const c = await open();
  if (c) try { const hit = await c.match(url); if (hit) return await hit.arrayBuffer(); } catch (e) {}
  const r = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  if (c) try { await c.put(url, r.clone()); if (++puts % 200 === 0) trim(); } catch (e) {}
  return r.arrayBuffer();
}
async function pixels(file) {
  const bmp = await createImageBitmap(new Blob([file]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), g = (cv ||= typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: 256, height: 256 }) : new OffscreenCanvas(256, 256)).getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, 256, 256); bmp.close?.(); return g.getImageData(0, 0, 256, 256).data;
}
// (K: the module; k: the tile's number) -> its numbers, an ArrayBuffer of their own: the file (or, a photo, its pixels) through the module's tile job
async function job(K, k, url, wl, seed) {
  const file = seed || await fileOf(url), px = k & 1 ? await pixels(file) : new Uint8Array(file), p = K.halloc(px.length || 1) >>> 0, o = K.halloc(262144) >>> 0;
  new Uint8Array(K.memory.buffer, p, px.length).set(px); const n = K.geoJob(k, p, px.length, wl, o), data = n ? K.memory.buffer.slice(o, o + n) : null; K.hfree(p); K.hfree(o); return data;
}
self.onmessage = async (e) => {
  const { M, n, k, url, wl, seed } = e.data; if (M) { E = new WebAssembly.Instance(M, { env: { clock: () => 0 } }).exports; return; }
  let data = null; try { data = await job(E, k, url, wl, seed); } catch (err) {} self.postMessage({ n, data }, data ? [data] : []);
};`;
// (the same on the main thread where a worker can't decode: no OffscreenCanvas)
let main = null; const mainThread = () => (main ||= new Function('self', SRC + '\nreturn job;')({}));

export class GeoStream {
  // meta: the place's meta.json (lat0, lon0, north); inset: [x0, z0, x1, z1], the area the baked squares cover by
  // themselves (no tile wholly inside it is fetched); fallback: { h, c: [r, g, b] 0..1 } for ground with no data at all;
  // carve: whether flat sea at the water level wl gets a floor (kern/seafloor.h, as in the place's own grid)
  // made: { E, p, wl }, one a place's data has already (kern/placeData.h pdReady), instead of all that
  constructor(meta, inset, fallback, carve, wl, made = null) {
    const E = (this.E = made?.E || always('field', WASM, CLOCK)); if (!E) throw new Error('no WebAssembly here');
    this.wl = made ? made.wl : carve ? wl : NaN; if (made) this.p = made.p; else { const d = putIn(E, Float64Array.of(meta.lat0, meta.lon0, meta.north || 0, ...inset, fallback.h, ...fallback.c, this.wl)); this.p = E.geoNew(d) >>> 0; E.hfree(d); }
    this.out = E.geoOut(this.p) >>> 0;
    this.radius = () => 130000; this.matchTint = null; this.moved = null; // (moved: the module's memory may have grown, so views of it are stale: fieldK.js)
    try {
      if (typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') throw new Error('no worker decode');
      const url = URL.createObjectURL(new Blob([SRC], { type: 'text/javascript' }));
      this.worker = new Worker(url); URL.revokeObjectURL(url); this.worker.postMessage({ M: compiled('field', WASM) });
      this.worker.onmessage = (e) => this.received(e.data.n, e.data.data);
      this.worker.onerror = () => { this.worker?.terminate(); this.worker = null; }; // (main-thread decode from here on)
    } catch (e) { this.worker = null; }
  }
  // its views of what the module answers with: numbers from the 8th, the tiles to ask for from the 2nd
  get f() { const b = this.E.memory.buffer; if (this.b !== b) { this.b = b; this.F = new Float64Array(b, this.out + 104, TELL * 4 + 3); this.I = new Int32Array(b, this.out, 26); } return this.F; }
  get i() { return this.f && this.I; }

  // ---- one point at a time (realworld.js; whole grids are read in C++). zMax: the finest zoom it may use
  height(x, z, zMax = 10) { return this.E.geoHeight(this.p, x, z, zMax); }
  // colour, sRGB 0..1 (graded like the bake, tinted to the baked imagery), times gain (RealData's gainS), into c
  color(x, z, c, gain, zMax = 10) { this.E.geoColour(this.p, x, z, gain, zMax); const f = this.f; return c.setRGB(f[TELL * 4], f[TELL * 4 + 1], f[TELL * 4 + 2]); }
  // raw (untinted) colour at one level, or null: for matching the tint to the baked imagery
  rawColor(x, z, Z) { return this.E.geoBare(this.p, x, z, Z) ? Array.from(this.f.subarray(TELL * 4)) : null; }
  set tint([r, g, b]) { this.E.geoTint(this.p, r, g, b); }
  set tintDone(on) { this.E.geoTinted(this.p, on ? 1 : 0); }
  // everything built from the stream is made again
  invalidateAll() { this.E.geoAll(this.p); this.moved?.(); }

  // ---- fetching
  // whether tiles are on their way, or ground is still to be made again
  get busy() { return !!(this.E.geoBusy(this.p) & 2); }
  // what the last plan has still to ask for, in order ({ kind, Z, tx, ty })
  get queue() { const b = this.E.memory.buffer, t = new Int32Array(b, this.E.geoTables(this.p) >>> 0, 8); return Array.from(new Int32Array(b, t[4] >>> 0, t[5]), geoTile); }
  plan(x, z) { this.E.geoPlan(this.p, x, z, clock(), this.radius()); this.moved?.(); }
  // those the module has just said to fetch, each a job with its number
  asked() {
    const n = this.i[0], J = []; for (let a = 0; a < n; a++) { const I = this.i, at = I[14 + a] >>> 0; J.push([I[2 + a], I[8 + a], at ? new Uint8Array(this.E.memory.buffer, at, I[20 + a]).slice().buffer : null]); } for (const j of J) this.request(...j);
  }
  request(k, n, seed) {
    const { kind, Z, tx, ty } = geoTile(k), url = geoTileUrl(kind, Z, tx, ty);
    if (this.worker) this.worker.postMessage({ n, k, url, wl: this.wl, seed }, seed ? [seed] : []);
    else this.here(k, url, seed).then((data) => this.received(n, data), () => this.received(n, null));
  }
  here(k, url, seed) { return mainThread()(this.E, k, url, this.wl, seed); }
  // what came of job n (null: it couldn't be had): put by, to be taken in at the next frame, in the order of the numbers
  received(n, data) { if (this.gone) return; const p = data ? putIn(this.E, new Uint8Array(data)) : 0; this.E.geoFile(this.p, n, p, clock()); this.moved?.(); }
  take() { for (let r; (r = this.E.geoTake(this.p)); ) { this.moved?.(); if (r === 2) this.matchTint?.(); } }
  // a tile's numbers at o, the module's from now on, taken in at once (the tests)
  arrive(k, o) { const { E } = this, tint = E.geoArrived(this.p, k, o); this.moved?.(); if (tint) this.matchTint?.(); E.geoEvict(this.p); }

  // Once a frame (World.update): re-planned now and then, the requests kept flowing, and the areas that better data has come for made again, a few
  // per frame, by what was made of the worse: the outer tiles and far land, and the map (tiles, map: the World's TerrainTiles and MapTiles, once
  // they are). All of it is small: decoding happens in the worker.
  update(cam, tiles, map) {
    this.take(); const n = this.E.geoFrame(this.p, cam.x, cam.z, clock(), this.radius(), tiles?.K?.p || 0, map?.p || 0); this.moved?.(); if (n) this.asked();
  }
  // the boxes the last step told of: [x0, z0, x1, z1] each
  get told() { const f = this.f; return Array.from({ length: this.i[1] }, (_, k) => Array.from(f.subarray(k * 4, k * 4 + 4))); }
  // The coarse backdrop shipped with the place (assets/real/<id>/geo.bin, tools/realworld/geotiles.mjs): the tile files
  // exactly as the hosts serve them, so the first view needs no outside fetch. Requests for these tiles hand the file
  // to the same job as a fetched one; the rest still stream. A bad file is ignored.
  seed(buf) { this.E.geoSeed(this.p, putIn(this.E, new Uint8Array(buf)), buf.byteLength); this.moved?.(); }
  get seeded() { return this.E.geoSeeded(this.p); } // (how many tiles' files it has)
  // Before the World is built: start fetching what the first view needs (the coarse backdrop, and anything near the
  // start past the baked squares), keeping requests flowing for at most `ms`; resolves then or when all are in. Never
  // rejects. Not awaited (realworld.js loadReal): the World may already be built from what it sampled when this
  // resolves, so it leaves what was missed alone (attach's reset() starts that afresh for each World).
  prime(ms = 3000) {
    this.plan(0, 0);
    return new Promise((res) => {
      const t0 = performance.now();
      const tick = () => { if (this.gone) return res(); this.take(); if (this.E.geoAsk(this.p)) this.asked(); if (!(this.E.geoBusy(this.p) & 1) || performance.now() - t0 > ms) res(); else setTimeout(tick, 50); };
      tick();
    });
  }
  // a fresh World: nothing it builds has used anything yet
  reset() { this.E.geoFresh(this.p); }
  dispose() { this.gone = true; this.worker?.terminate(); this.worker = null; this.E.geoUnseed(this.p); } // (what came stays while the place's ground is read)
}
const TELL = 4; // (kern/geo.h)
