// Node suite: the minimap (kern/minimap.h, src/maptiles.js) and the streamed ground's planner (kern/geo.h, src/geostream.js), at each place: the map is coarse at once and fine soon
// after, with the runways on it, draws nothing while nothing changes; the stream notes no more than so many it went without, takes what the first view needs before the World is
// there, leaves out what can't be had, and its worker makes of a file what the page does. (The flight and what is asked for on the way: farportk.) Node decodes no photos.
import { readFileSync } from 'node:fs';
import { REPO } from './node/setup.mjs';
import { MapTiles } from '../../src/maptiles.js';
import { GeoStream } from '../../src/geostream.js';
import { putIn } from '../../src/kernMod.js';
import { tilesOf, missOf, dropAll, give, geoKey, geoTile } from './node/geo.mjs';

export const nodeSuite = { files: ['kern/minimap.h', 'kern/geo.h', 'kern/seafloor.h', 'kern/runs.h', 'kern/outer.h', 'kern/field.cpp', 'kern/mem.h', 'kern/fmath.h', 'kern/jsmath.h', 'vendor/kern/game.js', 'src/maptiles.js', 'src/geostream.js', 'src/fieldK.js', 'src/ground.js', 'src/groundK.js', 'src/realworld.js', 'src/airportGround.js', 'src/world.js', 'tools/test/node/geo.mjs', 'tools/test/mapsk.js'] };
export function cases() { return ['islands', 'nyc', 'canyon', 'lauterbrunnen'].flatMap((id) => [{ id: `${id} map`, world: id, cost: 2 }, { id: `${id} stream`, world: id, cost: 2 }]); }

// ---- a canvas that holds what is drawn on it: pictures put, copied, or made twice the size smoothly; rectangles by how much of a pixel they cover
function canvas() {
  const cv = { width: 1, height: 1, get px() { return (this.a ||= new Uint8ClampedArray(this.width * this.height * 4)); }, getContext: () => g }; let m = [1, 1, 0, 0]; const keep = [];
  const g = { fillStyle: '#000', createImageData: (w, h) => new ImageData(w, h), save() { keep.push(m); }, restore() { m = keep.pop(); }, setTransform(a, b, c, d, e, f) { m = [a, d, e, f]; },
    putImageData(I, X, Y, x0 = 0, y0 = 0, w = I.width, h = I.height) { for (let y = y0; y < y0 + h; y++) cv.px.set(I.data.subarray((y * I.width + x0) * 4, (y * I.width + x0 + w) * 4), ((Y + y) * cv.width + X + x0) * 4); },
    drawImage(s, X, Y, w = s.width, h = s.height) { const a = s.px, d = cv.px, S = s.width, at = (x, y, o) => a[(Math.min(S - 1, Math.max(0, y)) * S + Math.min(S - 1, Math.max(0, x))) * 4 + o]; if (w === S) { for (let y = 0; y < h; y++) cv.px.set(a.subarray(y * S * 4, (y + 1) * S * 4), ((Y + y) * cv.width + X) * 4); return; }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const fx = ((x + 0.5) * S) / w - 0.5, fy = ((y + 0.5) * S) / h - 0.5, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j; for (let o = 0; o < 4; o++) d[(y * cv.width + x) * 4 + o] = Math.floor((at(i, j, o) * (1 - u) + at(i + 1, j, o) * u) * (1 - v) + (at(i, j + 1, o) * (1 - u) + at(i + 1, j + 1, o) * u) * v + 0.5); } },
    fillRect(x, y, w, h) { const s = this.fillStyle, n = parseInt(s.length === 4 ? [...s.slice(1)].map((c) => c + c).join('') : s.slice(1), 16), C = [n >> 16, (n >> 8) & 255, n & 255], x0 = x * m[0] + m[2], y0 = y * m[1] + m[3], x1 = x0 + w * m[0], y1 = y0 + h * m[1], d = cv.px, W = cv.width;
      if (!x0 && !y0 && x1 === W && y1 === cv.height) { new Uint32Array(d.buffer).fill((0xff000000 | (C[2] << 16) | (C[1] << 8) | C[0]) >>> 0); return; }
      for (let j = Math.max(0, Math.floor(y0)); j < Math.min(cv.height, y1); j++) for (let i = Math.max(0, Math.floor(x0)); i < Math.min(W, x1); i++) { const c = (Math.min(i + 1, x1) - Math.max(i, x0)) * (Math.min(j + 1, y1) - Math.max(j, y0)), k = (j * W + i) * 4; for (let o = 0; o < 3; o++) d[k + o] = Math.floor(d[k + o] + (C[o] - d[k + o]) * c + 0.5); d[k + 3] = 255; } } };
  return cv;
}
const drawn = (f) => { const was = document.createElement; document.createElement = (k) => (k === 'canvas' ? canvas() : was.call(document, k)); try { return f(); } finally { document.createElement = was; } };
const apart = (A, B) => { if (A.length !== B.length) return `${A.length} numbers, not ${B.length}`; for (let k = 0; k < A.length; k++) if (A[k] !== B[k]) return `number ${k} of ${A.length}: ${A[k]}, not ${B[k]}`; return ''; };
const same = (a, b, what) => { const n = Math.max(a.length, b.length); for (let k = 0; k < n; k++) if (String(a[k]) !== String(b[k])) return `${what} ${k}: ${a[k]}, not ${b[k]}`; return ''; };

export async function runCase(c) {
  const { worldAt } = await import('./node/world.mjs'), W = (await worldAt(c.world)).world, out = [], ok = (name, bad, note = '') => out.push({ name: `${c.id}: ${name}`, ok: !bad, why: String(bad || note) });
  if (/map$/.test(c.id)) { const D = W.real, keep = [D.hiPx.d.slice(), D.farPx.d.slice()]; try { drawn(() => mapCase(W, ok)); } finally { D.hiPx.d.set(keep[0]); D.farPx.d.set(keep[1]); } } else await streamCase(W, ok);
  return out;
}

function mapCase(W, ok) {
  const D = W.real, S = D.stream, T = W.size / 4, ways = W.runways, was = dropAll(S); S.reset(); S.tintDone = true; S.tint = [0.9, 1.1, 1.3]; S.plan(0, 0);
  const paint = (P) => { const { d, n } = P; for (let k = 0; k < n * n; k++) { const x = k % n, y = (k / n) | 0; d[k * 4] = 70 + 60 * Math.sin(x / 9) + ((x * 7 + y * 3) & 15); d[k * 4 + 1] = 90 + 60 * Math.cos(y / 11) + ((x * 5 + y) & 15); d[k * 4 + 2] = 60 + 50 * Math.sin((x + y) / 23); d[k * 4 + 3] = 255; } }; paint(D.hiPx); paint(D.farPx);
  const N = new MapTiles(W, ways, 1800), E = S.E;
  const table = () => Array.from(new Int32Array(E.memory.buffer, E.mmTables(N.p) >>> 0, 6), (v) => v >>> 0), job = () => new Int32Array(E.memory.buffer, table()[4], 6);
  const tiles = () => { const [p, n] = table(), I = new Int32Array(E.memory.buffer, p, n * 6); return Array.from({ length: n }, (_, k) => [...I.subarray(k * 6, k * 6 + 5)]); };
  // a frame, `quota` tiles finished in it
  const step = (x, z, vx, vz, quota) => { if (!N.p) N.make(); const on = E.mmLook(N.p, x, z, vx, vz); if (on) for (let fin = 0; fin < quota;) { if (!E.mmSlice(N.p)) break; if (!job()[0]) fin++; } N.F.views?.(); return N.view(x, z); };
  try {
    { step(100, -200, 0, 0, 0); const t = tiles(); ok('at once the first time, coarse', !t.length || t.some((q) => q[2] !== 32) ? `${t.length} tiles` : '', `${t.length} tiles`); }
    for (let k = 0; k < 60; k++) step(100, -200, 0, 0, 2); { const t = tiles(); ok('then in full, and no more', t.some((q) => q[2] !== 64) || E.mmSlice(N.p) ? 'not all' : '', `${t.length} tiles`); }
    { const V = N.V, n = V.n, k = 64 / T, x = Math.round((ways[0].x - V.x0) * k), z = Math.round((0 - V.z0) * k) - 3, q = (z * n + x) * 4; ok('a runway there', V.px[q] === 0x22 && V.px[q + 1] === 0x22 ? '' : `${V.px.subarray(q, q + 3)}`); ok('a picture of the ground', new Set(V.px).size > 40 ? '' : `${new Set(V.px).size} values`); }
    { const a = Uint8ClampedArray.from(step(100, -200, 0, 0, 0).px), V = N.V, v0 = V.ver; N.view(105, -200); ok('nothing new: nothing drawn', V.ver !== v0 || apart(a, V.px) ? `version ${V.ver - v0}` : ''); }
    { let most = 0; for (let k = 0, x = 100, z = -200; k < 170; k++) { const v = 300 + 3 * k; x += Math.cos(0.7) * v * 1.6; z += Math.sin(0.7) * v * 1.6; step(x, z, Math.cos(0.7) * v, Math.sin(0.7) * v, k % 4); most = Math.max(most, tiles().length); } ok('a long way out: old ones let go of', most < 96 || tiles().length > most ? `${tiles().length} held, ${most} at the most` : '', `${most} at the most`); }
  } finally { N.dispose(); dropAll(S); S.tint = [1, 1, 1]; S.tintDone = false; S.reset(); for (const [k, d] of was) give(S, k, d); }
}

// a decoded picture made into what is kept, in the module's memory
const made = (S, k, px) => { const E = S.E, q = putIn(E, px), o = E.halloc(k & 1 ? 196608 : 262144) >>> 0; E.geoMake(k, q, S.wl, o); E.hfree(q); return o; };

async function streamCase(W, ok) {
  const D = W.real, F = D.far, B = 5000, make = () => new GeoStream(D.meta, [F.x0 + B, F.z0 + B, F.x0 + F.size - B, F.z0 + F.size - B], D.edgeMeans(), true, D.meta.water ?? D.loc.water);
  { const S = make(); S.radius = () => 150000; for (let k = 0; k < 3600; k++) S.height(F.x0 + F.size + 4e4 + (k % 60) * 45000, F.z0 + ((k / 60) | 0) * 45000); const n = missOf(S).size; ok('no more than so many noted as gone without', n === 3001 ? '' : `${n}`, `${n}`); S.dispose(); }
  // ---- before the World: what the first view needs, the files shipped with the place handed over, one that can't be had
  { const first = make(), order = []; first.radius = () => 200000; first.here = async (k, url) => { order.push(k); return new ArrayBuffer(k & 1 ? 196608 : 262144); }; await first.prime(3000); first.dispose();
    const A = make(), log = [], [k0, k1] = order, t = geoTile(k0), head = new TextEncoder().encode(JSON.stringify({ v: 1, tiles: [[t.kind, t.Z, t.tx, t.ty, 5]] })), buf = new Uint8Array(8 + head.length + 5); A.radius = () => 200000; buf.set([83, 75, 71, 49]); new DataView(buf.buffer).setUint32(4, head.length, true); buf.set(head, 8); buf.set([1, 2, 3, 4, 5], 8 + head.length);
    A.seed(buf.buffer); A.here = async (k, url, seed) => { log.push([k, seed?.byteLength || 0, url]); if (log.length === 2) throw new Error('HTTP 404'); return new ArrayBuffer(k & 1 ? 196608 : 262144); }; await A.prime(3000);
    ok('before the World: all the first view needs, the same each time', order.length > 4 && same(log.map((l) => l[0]), order, 'asked for') === '' ? '' : `${log.length} of ${order.length}`, `${order.length} tiles`); ok('the shipped file handed over, for its own tile only', log[0]?.[1] !== 5 || log.slice(1).some((l) => l[1]) ? JSON.stringify(log.slice(0, 3)) : ''); const kept = tilesOf(A).map((q) => q.key); ok('one that can\'t be had is left out, the rest in', kept.includes(k1) || kept.length !== order.length - 1 || A.busy ? `${kept.length} of ${order.length}` : ''); A.dispose(); A.received(1, new ArrayBuffer(262144)); A.take(); ok('none taken in once it is gone', tilesOf(A).length !== kept.length ? 'one was' : ''); A.seed(new ArrayBuffer(4)); ok('a bad file ignored', A.seeded); A.seed(buf.buffer.slice(0, buf.length - 3)); ok('and one cut short', A.seeded); }
  // ---- the worker, its own text run here: a file fetched, decoded (as noise) and made there, and one that fails; then the worker gone
  { const px = Uint8ClampedArray.from({ length: 262144 }, (_, k) => (k * 11 + (k >> 9)) & 255), had = [globalThis.Worker, URL.createObjectURL], mail = [], urls = []; let text; URL.createObjectURL = (b) => { text = b.text(); return 'blob:x'; };
    // (a height file as the hosts serve them, out of the place's geo.bin)
    const bin = readFileSync(`${REPO}assets/real/${W.loc.id}/geo.bin`), hl = bin.readUInt32LE(4), head = JSON.parse(bin.subarray(8, 8 + hl)).tiles; let at = 8 + hl, png = null; for (const t of head) { if (t[0] === 'e' && !png) png = bin.subarray(at, at + t[4]); at += t[4]; }
    class OC { getContext() { return { drawImage() {}, getImageData: () => ({ data: px }) }; } } const fetched = async (u) => { urls.push(u); return urls.length === 2 ? { ok: false, status: 404 } : { ok: true, clone() {}, arrayBuffer: async () => Uint8Array.from(png).buffer }; };
    globalThis.Worker = class { constructor() { this.self = text.then((t) => { const self = { postMessage: (m, L) => mail.push([m, L]) }; new Function('self', 'OffscreenCanvas', 'createImageBitmap', 'fetch', 'caches', 'setTimeout', t)(self, OC, async () => ({}), fetched, undefined, () => {}); return self; }); this.done = Promise.resolve(); } postMessage(m) { this.done = this.done.then(() => this.self).then((s) => s.onmessage({ data: m })); } terminate() { this.off = true; } };
    let A; try { A = make(); } finally { [globalThis.Worker, URL.createObjectURL] = had; } const w = A.worker, J = new Map(); A.plan(0, 0); const [a, b, d, e] = A.queue.map((q) => geoKey(q.kind, q.Z, q.tx, q.ty)); A.E.geoAsk(A.p); { const I = A.i; for (let q = 0; q < I[0]; q++) J.set(I[2 + q], I[8 + q]); } for (const k of [a, b, d, e]) A.request(k, J.get(k), null); await w.done; for (const [m] of mail) w.onmessage({ data: m }); A.take();
    const again = (k) => { const E = A.E; if (!(k & 1)) { const p = putIn(E, Uint8Array.from(png)), o = E.halloc(262144) >>> 0; E.geoJob(k, p, png.length, A.wl, o); E.hfree(p); return o; } return made(A, k, px); }, T = tilesOf(A), bytes = (k, p) => new Uint8Array(A.E.memory.buffer, p, k & 1 ? 196608 : 262144); let off = ''; for (const k of [a, d, e]) { const o = again(k), t = T.find((q) => q.key === k); off ||= !t ? `${k} is not there` : apart(bytes(k, t.p), bytes(k, o), 0); A.E.hfree(o); }
    ok('the worker makes the same of a file, and says what it couldn\'t have', off || (T.length !== 3 || mail.some(([m, L]) => m.data && L?.[0] !== m.data) ? `${T.map((q) => q.key)} of ${[a, b, d, e]}` : ''), `${T.length} of 4`); w.onerror(); ok('a worker gone: the page does it', A.worker !== null || !w.off); }
}
