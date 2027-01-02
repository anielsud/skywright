// The thread that fetches the stored pictures (.ktx2: photos.js) and makes the blocks this device's graphics chip samples of them (gfx/photo/photo.h,
// vendor/gfx/photo.wasm), one file after another: nothing of it on the page's thread. No import map in a worker: nothing here needs one.
//   in   { wasm, files: [address, ...], as: { block: SG_TEX_* number } }: the format asked for by the size of the file's own blocks
//        px: { file's number: number }: these files' largest level as plain pixels too (that SG_TEX_* number), for what the page reads of a photo
//        from: the first level wanted of each, 0 if not said
//   out  { k, width, height, format, levels: [Uint8Array, ...], ms: [fetch, made], d: its pixels, RGBA, rows from the top, or none } a file, or { why } and nothing after it
const none = () => 0;
// (after an update sw.js may still answer with the last release's module, which doesn't know layers: then once more, straight from the network: #828)
export async function opened(url, get = fetch) {
  const I = { env: { emscripten_notify_memory_growth: none }, wasi_snapshot_preview1: { fd_close: none, fd_write: none, fd_seek: none } };
  for (const again of ['', '?sky-dl=1']) {
    const r = await get(url + again, again ? { cache: 'reload' } : undefined); if (!r.ok) throw new Error(`${url}: ${r.status}`);
    const E = (await WebAssembly.instantiate(await r.arrayBuffer(), I)).instance.exports; if (!E.photo_layers) continue; E._initialize(); return E;
  }
  throw new Error(`${url}: another release's`);
}
// a file's bytes -> its picture. as: see above; from: its first level wanted. A file of layers: each level has all of them, one after the other
export function made(E, bytes, as, px = 0, from = 0) {
  const p = E.photo_room(bytes.length) >>> 0; if (!p) throw new Error('no memory'); let q = 0;
  try {
    new Uint8Array(E.memory.buffer, p, bytes.length).set(bytes); if (!E.photo_open(p, bytes.length)) throw new Error('not a stored picture');
    const format = as[E.photo_block_width()], n = E.photo_levels(), layers = E.photo_layers(), levels = []; if (!format) throw new Error('no format for it here');
    q = E.photo_room(E.photo_bytes(from, format) * layers) >>> 0; if (!q) throw new Error('no memory');
    for (let k = from; k < n; k++) { const z = E.photo_bytes(k, format); for (let l = 0; l < layers; l++) if (!z || !E.photo_make(k, format, q + l * z, l)) throw new Error(`level ${k} not made`); levels.push(new Uint8Array(E.memory.buffer, q, z * layers).slice()); }
    const o = { width: Math.max(1, E.photo_width() >> from), height: Math.max(1, E.photo_height() >> from), layers, format, levels }; if (!px) return o;
    E.photo_free(q); const z = E.photo_bytes(0, px); q = E.photo_room(z) >>> 0; if (!q) throw new Error('no memory'); if (!E.photo_make(0, px, q)) throw new Error('its pixels not made');
    o.d = new Uint8Array(E.memory.buffer, q, z).slice(); return o;
  } finally { E.photo_free(p); if (q) E.photo_free(q); }
}
const named = (f, go) => { try { return go(); } catch (e) { throw new Error(`${f}: ${e.message}`); } };
if (typeof self !== 'undefined' && typeof document === 'undefined' && typeof WorkerGlobalScope !== 'undefined') self.onmessage = async ({ data: { wasm, files, as, px = {}, from = 0 } }) => {
  try {
    const E = opened(wasm), B = files.map(async (f) => { const t = performance.now(), r = await fetch(f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return [new Uint8Array(await r.arrayBuffer()), performance.now() - t]; }); E.catch(none); for (const b of B) b.catch(none);
    for (let k = 0; k < files.length; k++) { const [b, got] = await B[k], e = await E, t = performance.now(), o = named(files[k], () => made(e, b, as, px[k], from)); self.postMessage({ k, ...o, ms: [got, performance.now() - t] }, [...o.levels, ...(o.d ? [o.d] : [])].map((l) => l.buffer)); }
  } catch (e) { self.postMessage({ why: String(e?.message || e) }); }
};
