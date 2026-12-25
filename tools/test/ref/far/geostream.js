// As src/geostream.js was before its running went into C++ (tools/test/farportk.js flies both): only its imports changed, the module’s clock given it, and where its answers lie.
// Real geodata streamed at runtime, for the land past the edge of a real place's baked squares (src/realworld.js).
// The bake stops at its coarse square (120-240 km); an SR-71 crosses that in a couple of minutes (#151). Past it the same two sources the
// bake reads are fetched as web-mercator tiles while flying: heights from AWS Terrain Tiles (Terrarium PNG) and Sentinel-2 cloudless 2016 by
// EOX (CC BY 4.0) for the colour. Which tiles, in what order, which are kept, what is read from them and what ground is made again when
// one comes: kern/geo.h, in the memory of the place's own compiled ground (fieldK.js). Here: the network, a worker that fetches and has
// the browser decode (the Cache API keeps the files for repeat flights and a briefly-offline tablet), the files shipped with the place, and
// who is told. Nothing here throws: offline, a sample falls back to the nearest coarser level, then to the baked square's mean edge
// colour and height.
import { now as clock } from '../../../../src/stepClock.js';
import { WASM } from '../../../../vendor/kern/field.js';
import { always, compiled, putIn } from '../../../../src/kernMod.js';
import { CLOCK } from '../../../../src/fieldK.js';

const ELEV = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const IMG = (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${y}/${x}.jpg`;
export const geoTileUrl = (kind, z, x, y) => (kind === 'e' ? ELEV : IMG)(z, x, y); // (tools/realworld/geotiles.mjs bakes these)
export const GEO_CACHE = 'skywright-geo-v1'; // (sw.js keeps it across releases and leaves these requests to us)
const CACHE_MAX = 1500; // tiles kept in the Cache API (~70 KB each)
const R_EARTH = 6371008.8, D2R = Math.PI / 180;
// a tile's one number (kern/geo.h keyOf), and back
export const geoKey = (kind, Z, tx, ty) => ((Z * 4096 + ty) * 4096 + tx) * 2 + (kind === 'i' ? 1 : 0);
export const geoTile = (k) => ({ kind: k & 1 ? 'i' : 'e', Z: k >> 25, tx: (k >> 1) & 4095, ty: (k >> 13) & 4095 });

// The worker: fetch (Cache API first), decode off the main thread, and the compiled ground's own code (its module, sent first) makes
// heights or graded colours of the picture. wl: the sea's level, NaN: no floor for a flat sea
const SRC = `
const CACHE = ${JSON.stringify(GEO_CACHE)}, MAX = ${CACHE_MAX};
let cache = null, puts = 0, E = null;
const open = async () => { try { return cache || (cache = await caches.open(CACHE)); } catch (e) { return null; } };
async function trim() { const c = await open(); if (!c) return; try { const ks = await c.keys(); for (let k = 0; k < ks.length - MAX * 0.8 && ks.length > MAX; k++) await c.delete(ks[k]); } catch (e) {} }
setTimeout(trim, 15000);
async function blobOf(url) {
  const c = await open();
  if (c) try { const hit = await c.match(url); if (hit) return await hit.blob(); } catch (e) {}
  const r = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  if (c) try { await c.put(url, r.clone()); if (++puts % 200 === 0) trim(); } catch (e) {}
  return r.blob();
}
async function pixels(blob, cv) {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, 256, 256); bmp.close?.(); return g.getImageData(0, 0, 256, 256).data;
}
self.onmessage = async (e) => {
  const { M, id, url, wl, seed } = e.data; if (M) { E = new WebAssembly.Instance(M).exports; return; } // seed: the tile's file from the place's geo.bin (no fetch, same decode)
  try {
    const px = await pixels(seed || await blobOf(url), new OffscreenCanvas(256, 256)), n = id & 1 ? 196608 : 262144, p = E.halloc(262144) >>> 0, o = E.halloc(n) >>> 0;
    new Uint8Array(E.memory.buffer, p, 262144).set(px); E.geoMake(id, p, wl, o); const data = E.memory.buffer.slice(o, o + n); E.hfree(p); E.hfree(o); self.postMessage({ id, data }, [data]);
  } catch (err) { self.postMessage({ id, data: null }); }
};`;
// (the same fetching and decoding on the main thread where a worker can't decode: no OffscreenCanvas)
let main = null; const mainThread = () => (main ||= new Function('self', SRC + '\nreturn { blobOf, pixels };')({}));

export class GeoStream {
  // meta: the place's meta.json (lat0, lon0, north); inset: [x0, z0, x1, z1], the area the baked squares cover by
  // themselves (no tile wholly inside it is fetched); fallback: { h, c: [r, g, b] 0..1 } for ground with no data at all;
  // carve: whether flat sea at the water level wl gets a floor (it does in realworld.js's own grids: carveFlatSea)
  constructor(meta, inset, fallback, carve, wl) {
    const th = (meta.north || 0) * D2R, E = (this.E = always('field', WASM, CLOCK)); if (!E) throw new Error('no WebAssembly here');
    this.wl = carve ? wl : NaN; const d = putIn(E, Float64Array.of(meta.lat0, meta.lon0, Math.cos(th), Math.sin(th), 1 / (R_EARTH * Math.cos(meta.lat0 * D2R) * D2R), 1 / (R_EARTH * D2R), ...inset, fallback.h, ...fallback.c, this.wl)); // (m -> degrees)
    this.p = E.geoNew(d) >>> 0; E.hfree(d); this.out = E.geoOut(this.p) >>> 0;
    this.onInvalidate = null; this.radius = () => 130000; this.matchTint = null; this.moved = null; // (moved: the module's memory may have grown, so views of it are stale: fieldK.js)
    this.seeded = new Map(); // key -> Blob: tile files shipped with the place (seed)
    try {
      if (typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') throw new Error('no worker decode');
      const url = URL.createObjectURL(new Blob([SRC], { type: 'text/javascript' }));
      this.worker = new Worker(url); URL.revokeObjectURL(url); this.worker.postMessage({ M: compiled('field', WASM) });
      this.worker.onmessage = (e) => this.received(e.data.id, e.data.data);
      this.worker.onerror = () => { this.worker?.terminate(); this.worker = null; }; // (main-thread decode from here on)
    } catch (e) { this.worker = null; }
  }
  // its views of what the module answers with: numbers from the 8th, the tiles to ask for from the 2nd
  get f() { const b = this.E.memory.buffer; if (this.b !== b) { this.b = b; this.F = new Float64Array(b, this.out + 104, TELL * 4 + 3); this.I = new Int32Array(b, this.out, 8); } return this.F; }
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
  // those the module has just said to fetch
  asked() { const n = this.i[0]; if (n) for (const k of this.I.slice(2, 2 + n)) this.request(k); }
  request(k) {
    const { kind, Z, tx, ty } = geoTile(k), url = geoTileUrl(kind, Z, tx, ty), seed = this.seeded.get(k);
    if (this.worker) this.worker.postMessage({ id: k, url, wl: this.wl, seed });
    else this.here(url, seed).then((px) => { if (!this.gone) this.arrive(k, this.made(k, px)); }).catch(() => this.received(k, null));
  }
  async here(url, seed) { const { blobOf, pixels } = mainThread(), cv = document.createElement('canvas'); cv.width = cv.height = 256; return pixels(seed || await blobOf(url), cv); }
  // a decoded picture made into what is kept, in the module's memory
  made(k, px) { const { E } = this, q = putIn(E, px), o = E.halloc(k & 1 ? 196608 : 262144) >>> 0; E.geoMake(k, q, this.wl, o); E.hfree(q); return o; }
  received(k, data) { if (this.gone) return; if (data) this.arrive(k, putIn(this.E, new Uint8Array(data))); else this.E.geoRefused(this.p, k, clock()); }
  // a tile's numbers at o, the module's from now on
  arrive(k, o) { const { E } = this, tint = E.geoArrived(this.p, k, o); this.moved?.(); if (tint) this.matchTint?.(); E.geoEvict(this.p); }

  // Once a frame (World.update): re-planned now and then, the requests kept flowing, and the areas that better data has come for handed to
  // the World to rebuild, a few per frame. All of it is small: decoding happens in the worker.
  update(cam) {
    const n = this.E.geoStep(this.p, cam.x, cam.z, clock(), this.radius()); this.moved?.(); if (!n) return; this.asked();
    for (let k = 0, m = this.i[1]; k < m; k++) { const f = this.f, q = k * 4; this.onInvalidate?.(f[q], f[q + 1], f[q + 2], f[q + 3]); }
  }
  // The coarse backdrop shipped with the place (assets/real/<id>/geo.bin, tools/realworld/geotiles.mjs): the tile files
  // exactly as the hosts serve them, so the first view needs no outside fetch. Requests for these tiles hand the file
  // to the same decode as a fetched one (worker, sea carve, grading, tint); the rest still stream. A bad file is ignored.
  seed(buf) {
    try {
      const b = new Uint8Array(buf), hl = new DataView(b.buffer, b.byteOffset).getUint32(4, true);
      if (String.fromCharCode(...b.subarray(0, 4)) !== 'SKG1') return;
      let o = 8 + hl;
      for (const [kind, Z, tx, ty, n] of JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + hl))).tiles) { this.seeded.set(geoKey(kind, Z, tx, ty), new Blob([b.subarray(o, o + n)], { type: kind === 'e' ? 'image/png' : 'image/jpeg' })); o += n; }
    } catch (e) { this.seeded.clear(); }
  }
  // Before the World is built: start fetching what the first view needs (the coarse backdrop, and anything near the
  // start past the baked squares), keeping requests flowing for at most `ms`; resolves then or when all are in. Never
  // rejects. Not awaited (realworld.js loadReal): the World may already be built from what it sampled when this
  // resolves, so it leaves what was missed alone (attach's reset() starts that afresh for each World).
  prime(ms = 3000) {
    this.plan(0, 0);
    return new Promise((res) => {
      const t0 = performance.now();
      const tick = () => { if (this.gone) return res(); if (this.E.geoAsk(this.p)) this.asked(); if (!(this.E.geoBusy(this.p) & 1) || performance.now() - t0 > ms) res(); else setTimeout(tick, 50); };
      tick();
    });
  }
  // a fresh World: nothing it builds has used anything yet
  reset() { this.E.geoFresh(this.p); }
  dispose() { this.gone = true; this.worker?.terminate(); this.worker = null; this.seeded.clear(); } // (what came stays while the place's ground is read)
}
const TELL = 4; // (kern/geo.h)
