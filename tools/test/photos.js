// Node suite: the aerial photographs stored as the graphics chip holds them (src/photos.js, tools/bake/photos.py): every file there, of today's photos, of its source's
// size with every level down to one texel, and no other; opened by the page's own code for each kind of chip (ASTC, BC7, ETC2; their colours on a
// chip: gfx/test/c2.html); what each tier asks for; the JPEGs where the device
// has no format; and an error, never the JPEG, where a stored file is missing, damaged or of another size. `node ... tools/test/photos.js key`:
// each place's sizes, key and whether its files are stale, for the bake.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { PHOTOS, filesOf, startsAt, joined, photosOf, SMALL } from '../../src/photos.js';
import { made } from '../../src/photoWorker.js';
import { storedTexture } from '../../src/gfx/stored.js';
import { TEXFMT } from '../../src/gfx/gfx.js';
import { GROUND_MAPS, groundMapped } from '../../src/groundMap.js';
import { paintInfieldImagery, LEVEL_PARTS } from '../../src/airportGround.js';
import { PLAN } from '../../src/placeK.js';
import { LOCATIONS } from '../../src/world.js';
export const nodeSuite = { files: ['src/photos.js', 'src/photoWorker.js', 'src/gfx/stored.js', 'src/groundMap.js', 'src/airportGround.js', 'src/squares.js', 'gfx/photo/*', 'vendor/gfx/photo.wasm', 'tools/bake/photos.py', 'tools/test/photos.js', 'assets/real/*/*.jpg', 'assets/real/*/*.ktx2', 'assets/real/nyc/groundmap.png', 'assets/real/nyc/far.bin.gz', 'assets/real/nyc/squares.json'] };
const at = (f) => new URL('../../' + f, import.meta.url), read = (f) => readFileSync(at(f)), IDS = Object.keys(PHOTOS), TIERS = ['low', 'medium', 'high', 'ultra'];
// what a place's files are made of
function key(id) {
  const h = createHash('sha256'), d = `assets/real/${id}/`; for (const f of ['hi.jpg', 'far.jpg', ...(GROUND_MAPS.has(id) ? ['groundmap.png'] : [])]) h.update(read(d + f));
  if (GROUND_MAPS.has(id) && existsSync(at(d + 'squares.json'))) { const { n, land = [] } = JSON.parse(read(d + 'squares.json')), L = new Set(land.map((v, i) => (i & 1 ? '' : v + ',' + land[i + 1])).filter(Boolean)); h.update(JSON.stringify(n.filter((_, i) => !L.has(n[i & ~1] + ',' + n[i | 1])))); } /* (the map is left out over them: a place without one has the same photographs, squares or not) */
  h.update(JSON.stringify([PHOTOS[id], LOCATIONS[id].satGain, LEVEL_PARTS, { x0: PLAN.INX0, x1: PLAN.INX1, z: LEVEL_PARTS[0][3] }]) + groundMapped + String(paintInfieldImagery).replaceAll('PLAN.INX', 'INFIELD.x')); /* (the infield's box by the name it had when the files were made: the same numbers and the same painting) */ h.update(read('gfx/photo/encode.cpp')); return h.digest('hex').slice(0, 16);
}
// a .ktx2's head: { w, h, levels, from }
function head(b) {
  if (b.toString('latin1', 1, 7) !== 'KTX 20') return null; const u = (k) => b.readUInt32LE(k), o = { w: u(20), h: u(24), levels: u(40), from: '' }, end = u(56) + u(60);
  for (let p = u(56); p < end;) { const n = u(p), t = b.toString('latin1', p + 4, p + 4 + n).split('\0'); if (t[0] === 'from') o.from = t[1]; p += 4 + ((n + 3) & ~3); } return o;
}
const jpegSize = (b) => { for (let p = 2; p < b.length;) { const m = b[p + 1], n = b.readUInt16BE(p + 2); if (m >= 0xc0 && m <= 0xc3) return b.readUInt16BE(p + 7); p += 2 + n; } return 0; };
const all = (id) => ['hi', 'far'].flatMap((w) => filesOf(id, w, 'ultra'));
const stale = (id) => { const k = key(id); return all(id).some((f) => !existsSync(at(f)) || head(read(f))?.from !== k); };

async function opener() { const m = await WebAssembly.instantiate(read('vendor/gfx/photo.wasm'), { env: { emscripten_notify_memory_growth() {} }, wasi_snapshot_preview1: { fd_close: () => 0, fd_write: () => 0, fd_seek: () => 0 } }); m.instance.exports._initialize(); return m.instance.exports; }
const bytesOf = { astc6: (w) => Math.ceil(w / 6) ** 2 * 16, astc8: (w) => Math.ceil(w / 8) ** 2 * 16, bc7: (w) => Math.ceil(w / 4) ** 2 * 16, etc2: (w) => Math.ceil(w / 4) ** 2 * 8 };
const ok = (name, bad, why = '') => ({ name, ok: !bad.length, why: bad.length ? bad.slice(0, 5).join('; ') : why });

export const cases = () => [...IDS.map((id) => ({ id, cost: 2 })), { id: 'devices', cost: 1 }];
export async function runCase({ id }) {
  if (id === 'devices') return devices();
  const d = `assets/real/${id}/`, bad = [], sizes = [], k = key(id), there = readdirSync(at(d)).filter((f) => f.endsWith('.ktx2')).map((f) => d + f), want = all(id);
  for (const f of there) if (!want.includes(f)) bad.push(`${f}: nothing asks for it`);
  for (const w of ['hi', 'far']) {
    const src = jpegSize(read(`${d}${w}.jpg`)); if (src !== PHOTOS[id][w] * 1024) sizes.push(`${w}.jpg is ${src}, PHOTOS says ${PHOTOS[id][w]}k`); const L = filesOf(id, w, 'ultra'); let s = src, n = 0;
    for (const f of L) { if (!there.includes(f)) { bad.push(`${f}: not there`); continue; } const h = head(read(f)), last = f === L.at(-1); if (h?.w !== s || h.h !== s || Math.max(1, h.levels) !== (last ? Math.log2(s) + 1 : 1)) sizes.push(`${f}: ${h?.w} x ${h?.h}, ${h?.levels} levels`); else n += Math.max(1, h.levels); if (h?.from !== k) bad.push(`${f}: of other photos: python3 tools/bake/photos.py ${id}`); s /= 2; }
    if (!sizes.length && n !== Math.log2(src) + 1) sizes.push(`${w}: ${n} levels of ${src}`);
  }
  if (jpegSize(read(d + SMALL)) !== 2048) sizes.push(`${SMALL}: not 2048`);
  const open = [], E = await opener(), block = PHOTOS[id].block; /* (the smallest file of each, by the worker's own code, for every kind of chip) */
  for (const f of ['astc' + block, 'bc7', 'etc2']) for (const w of ['hi', 'far']) try {
    const P = joined([made(E, read(filesOf(id, w, 'low').at(-1)), { [block]: TEXFMT[f] })]); P.levels.forEach((b, i) => { if (b.length !== bytesOf[f](Math.max(1, 2048 >> i))) open.push(`${w} ${f} level ${i}: ${b.length} bytes`); });
    let sent = 0, made_ = null; storedTexture({ createTexture: (o) => ((made_ = o), 1), textureData: (_, b, r) => { sent += b.length; if (r.width !== Math.max(1, 2048 >> r.level)) open.push('a strip not of the whole width'); if (f.startsWith('astc') && r.height !== Math.max(1, 2048 >> r.level)) open.push(`${w} ${f} level ${r.level}: sent in parts, which the tablet's chip shows as magenta`); } }, P); if (sent !== P.bytes || made_.levels !== 12) open.push(`${w} ${f}: ${sent} of ${P.bytes} bytes sent`);
  } catch (e) { open.push(`${w} ${f}: ${e.message}`); }
  const px = []; for (const w of ['hi', 'far']) { const f = filesOf(id, w, 'low').at(-1), b = read(f), as = { [block]: TEXFMT['astc' + block] }, { d } = made(E, b, as, TEXFMT.srgba8); let far = 0; /* (what the page reads: 2048 across, solid, and a picture: more than one colour) */
    if (d.length !== 2048 * 2048 * 4) { px.push(`${w}: ${d.length} bytes`); continue; } for (let i = 0; i < d.length; i += 4) { if (d[i + 3] !== 255) { px.push(`${w}: see-through at ${i / 4}`); break; } far = Math.max(far, Math.abs(d[i] - d[0])); } if (far < 32) px.push(`${w}: one colour`); if (made(E, b, as).d) px.push(`${w}: pixels nobody asked for`); }
  const edge = id === 'nyc' ? borders(id, E, block) : [];
  return [...edge, ok(`photos ${id}: every file there, of today's photos`, bad), ok(`photos ${id}: each photo's size, every level`, sizes), ok(`photos ${id}: opened as ASTC, BC7 and ETC2`, open), ok(`photos ${id}: its pixels for the page`, px)];
}
// where the detailed photograph ends and the coarse one goes on, both show the same land as light (#539: a pale square from high up; tools/bake/far_tone.py): a strip 1.5 km wide inside each border, by eighths of it, what is dry by the game's heights
function borders(id, E, block) {
  const M = JSON.parse(read(`assets/real/${id}/meta.json`)), get = (w) => made(E, read(filesOf(id, w, 'low').at(-1)), { [block]: TEXFMT['astc' + block] }, TEXFMT.srgba8).d.slice(), hi = get('hi'), far = get('far'), N = 2048, bad = [], said = [];
  const q = gunzipSync(read(`assets/real/${id}/far.bin.gz`)), k = Math.sqrt(q.length / 2), tall = new Float32Array(k * k); for (let j = 0, i = 0; j < k; j++) for (let c = 0, v = 0; c < k; c++, i++) { v = (v + q.readUInt16LE(i * 2)) & 0xffff; tall[i] = v / 8 - 200; }
  const lin = Float32Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)), spot = (R, n, x, z) => Math.floor(((z - R.z0) / R.size) * n) * n + Math.floor(((x - R.x0) / R.size) * n), at = (d, R, x, z) => { const i = spot(R, N, x, z) * 4; return lin[d[i]] * 0.2126 + lin[d[i + 1]] * 0.7152 + lin[d[i + 2]] * 0.0722; };
  const H = M.hi, W = 1500, sides = { north: (u, v) => [H.x0 + u, H.z0 + v], south: (u, v) => [H.x0 + u, H.z0 + H.size - v], west: (u, v) => [H.x0 + v, H.z0 + u], east: (u, v) => [H.x0 + H.size - v, H.z0 + u] };
  for (const [name, p] of Object.entries(sides)) for (let e = 0; e < 8; e++) {
    let a = 0, b = 0, n = 0, all = 0; for (let u = (H.size / 8) * e + 10; u < (H.size / 8) * (e + 1); u += 20) for (let v = 20; v < W; v += 20) { const [x, z] = p(u, v); all++; if (tall[spot(M.far, k, x, z)] < 0.7) continue; n++; a += at(far, M.far, x, z); b += at(hi, H, x, z); }
    if (n < all / 5) continue; const r = a / b; said.push(r); if (!(r > 0.82 && r < 1.22)) bad.push(`${name}, eighth ${e + 1}: the coarse one ${r.toFixed(2)} times as light`);
  }
  return [ok(`photos ${id}: the coarse photograph as light as the detailed one where they meet`, said.length < 20 ? [`only ${said.length} pieces of border on land`] : bad, `${said.length} pieces, ${Math.min(...said).toFixed(2)} to ${Math.max(...said).toFixed(2)}`)];
}
async function devices() {
  const bad = [], same = [], broken = []; for (const [id, w, t, n] of [['nyc', 'hi', 'low', 4], ['nyc', 'far', 'low', 2], ['canyon', 'hi', 'ultra', 8], ['canyon', 'hi', 'high', 8], ['canyon', 'hi', 'medium', 4], ['canyon', 'hi', 'low', 4], ['islands', 'hi', 'medium', 2], ['islands', 'far', 'high', 4], ['islands', 'far', 'low', 2], ['lauterbrunnen', 'hi', 'high', 4], ['lauterbrunnen', 'hi', 'low', 2]]) if (startsAt(id, w, t) !== n) bad.push(`${id} ${w} at ${t}: ${startsAt(id, w, t)}k, was ${n}k`);
  const W0 = globalThis.Worker, warn = console.warn; const none = { pictureFormat: () => null }, astc = { pictureFormat: () => 'astc8' };
  try {
    globalThis.Worker = class { postMessage() { Promise.resolve().then(() => this.onmessage({ data: { why: 'no network' } })); } terminate() {} }; console.warn = () => {}; (globalThis.document ||= {}).baseURI ||= 'http://127.0.0.1/';
    for (const id of IDS) for (const t of TIERS) {
      const loc = LOCATIONS[id], img = loc.img?.[t], had = 'img' in loc; if (photosOf(loc, t, none) || photosOf(loc, t, null) || loc.img?.[t] !== img) same.push(`${id} ${t}: a device with no format`);
      const p = photosOf(loc, t, astc); if (!p || loc.img[t] !== SMALL) same.push(`${id} ${t}: not asked for`); photosOf(loc, t, none); if (loc.img?.[t] !== img || ('img' in loc) !== had) same.push(`${id} ${t}: its JPEG not put back`);
    }
    /* the worker's own code on a thread's stand-in here, with files that aren't there, are cut short, or are another size's: an error that names the file */
    const E = await opener(), wrong = { missing: () => null, damaged: (f) => read(f).subarray(0, 5000), 'not a picture': () => read('assets/real/nyc/meta.json'), 'another size': () => read('assets/real/lauterbrunnen/hi-4k.ktx2') };
    for (const [what, file] of Object.entries(wrong)) {
      const asked = [], f0 = globalThis.fetch; globalThis.fetch = async (u) => { asked.push(String(u)); return { ok: false, status: 404 }; };
      globalThis.Worker = class { terminate() {} async postMessage({ files, as }) { await null; for (let k = 0; k < files.length; k++) { const f = files[k].replace(/^.*?assets/, 'assets'); try { const b = /hi-/.test(f) ? file(f) : read(f); if (!b) throw new Error(`${f}: 404`); this.onmessage({ data: { k, ...made(E, b, as) } }); } catch (e) { return this.onmessage({ data: { why: `${f}: ${e.message}` } }); } } } };
      const loc = LOCATIONS.lauterbrunnen, D = { hiBmp: { close() { this.shut = true; } }, farBmp: { close() {} } }; let why = null;
      try { await photosOf(loc, 'low', astc).into(D); } catch (e) { why = e.message; } finally { globalThis.fetch = f0; } photosOf(loc, 'low', none);
      if (!why || (what !== 'another size' && !/hi-2k/.test(why)) || asked.length || D.hiBmp.stored || D.hiBmp.shut) broken.push(`${what}: ${why || 'no error'}, asked for ${asked}`);
    }
  } finally { globalThis.Worker = W0; console.warn = warn; }
  const hole = []; for (const D of [[{ width: 4096, height: 4096, format: 14, levels: [1] }, { width: 1024, height: 1024, format: 14, levels: Array(11).fill(1) }], [{ width: 4096, height: 4096, format: 14, levels: [1] }]]) try { joined(D); hole.push('a missing level passed'); } catch { /* as it should */ }
  return [ok('photos: each tier starts at the size it always did', bad), ok('photos: the JPEGs where there is no format, and only there', same), ok('photos: a file missing, damaged or of another size is an error', broken), ok('photos: a missing level is an error', hole)];
}
if (process.argv[2] === 'key' && process.argv[1]?.endsWith('photos.js')) { console.log(JSON.stringify(Object.fromEntries(IDS.map((id) => [id, { ...PHOTOS[id], key: key(id), stale: stale(id) }])))); process.exit(0); }
