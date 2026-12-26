// Node suite: the running of the far land and lakes, in C++, beside the JavaScript that ran it (ref/far/): which streamed tiles are asked for and in what order, what
// is taken in, kept and made again, the outer tiles, the far land, the sea floor, the trees told, the minimap (src/geostream.js, tiles.js, farfield.js, maptiles.js;
// kern/geo.h, outer.h, minimap.h), and the rivers, ripples, cables and lattices (kern/scenery.h, field.cpp). Each place flown by both, the files coming late, out of
// order, not at all, never. And the height pictures opened in C++ (kern/png.h): every value exact, a damaged file refused.
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import * as THREE from 'three';
import { GeoStream } from '../../src/geostream.js';
import { TerrainTiles } from '../../src/tiles.js';
import { MapTiles } from '../../src/maptiles.js';
import { RealScenery } from '../../src/realBuildings.js';
import { latticeK, fieldOf, hereGone } from '../../src/fieldK.js';
import { GeoStream as StreamWas } from './ref/far/geostream.js';
import { TerrainTiles as TilesWas } from './ref/far/tiles.js';
import { MapTiles as MapWas } from './ref/far/maptiles.js';
import { Was, latticeWas } from './ref/far/scenery.js';
import { farOf } from './ref/sky/waterWas.js';
import { lakesJS } from './ref/lakes.js';
import { Place } from '../../src/place.js';
import { carveFlatSea } from './ref/place/realworld.js';
import { STEP, stepping, stepTick } from '../../src/stepClock.js';
import { putIn } from '../../src/kernMod.js';
import { landE } from '../../src/worldK.js';
import { mulberry32 } from '../../src/noise.js';
import { REPO } from './node/setup.mjs';
import { openAnew } from './node/place.mjs';

export const nodeSuite = { files: ['kern/geo.h', 'kern/png.h', 'kern/deflate.h', 'kern/outer.h', 'kern/minimap.h', 'kern/scenery.h', 'kern/field.cpp', 'kern/paint.cpp', 'vendor/kern/paint.js', 'src/paintK.js', 'tools/test/ref/lakes.js', 'kern/mem.h', 'kern/fmath.h', 'kern/jsmath.h', 'vendor/kern/game.js', 'src/geostream.js', 'src/tiles.js', 'src/farfield.js', 'src/maptiles.js', 'src/fieldK.js', 'src/realBuildings.js', 'src/waves.js', 'src/kernMod.js', 'src/realworld.js', 'src/ground.js', 'src/frameBudget.js', 'src/stepClock.js', 'tools/test/ref/far/*.js', 'tools/test/farportk.js'] };
export function cases() { return ['islands', 'nyc', 'canyon', 'lauterbrunnen'].flatMap((id) => [{ id: `${id} flight`, world: id, cost: 10 }, { id: `${id} files and scenery`, world: id, cost: 4 }]); }

// every byte of an array, as one number
const sum = (A) => { if (!A) return 0; const u = new Uint8Array(A.buffer, A.byteOffset, A.byteLength); let h = 0x811c9dc5, k = 0; if (!(u.byteOffset & 3)) { const w = new Uint32Array(u.buffer, u.byteOffset, u.length >> 2); for (let i = 0; i < w.length; i++) h = Math.imul(h ^ w[i], 0x01000193) ^ (h >>> 17); k = w.length * 4; } for (; k < u.length; k++) h = Math.imul(h ^ u[k], 0x01000193); return h >>> 0; };
const apart = (A, B) => { if (A.length !== B.length) return `${A.length} numbers, not ${B.length}`; for (let k = 0; k < A.length; k++) if (!Object.is(A[k], B[k]) && A[k] !== B[k]) return `number ${k} of ${A.length}: ${A[k]}, not ${B[k]}`; return ''; };
const differ = (a, b) => { const n = Math.max(a.length, b.length); for (let k = 0; k < n; k++) if (a[k] !== b[k]) return `line ${k} of ${a.length} / ${b.length}: ${String(a[k]).slice(0, 160)}, not ${String(b[k]).slice(0, 160)}`; return ''; };

// the place's data again, with a stream and a module of its own; was: the old stream over them
const copy = (D) => openAnew(D.loc, { hi: D.hiPx.d.slice(), far: D.farPx.d.slice() });
function streamWas(D) { const S = new StreamWas(D.meta, inset(D.far), D.edgeMeans(), true, D.meta.water ?? D.loc.water); S.E = D.E; S.p = D.stream.p; S.out = D.stream.out; return S; }
const inset = (F, B = 5000) => [F.x0 + B, F.z0 + B, F.x0 + F.size - B, F.z0 + F.size - B];

// ---- one flight, by the new (was: false) or the old: what each did, a line a thing
function fly(W, was, seen) {
  const log = [], D = copy(W.real), S = was ? (D.stream = streamWas(D)) : D.stream;
  const F = (n) => ({ value: n, writable: true, configurable: true }), U = () => ({ value: { set() {} } });
  const W2 = Object.create(W, { real: F(D), group: F(new Place('w')), waterU: F({ farMask: { value: null }, farMaskOrigin: { value: new THREE.Vector2() }, farMaskSize: { value: 0 }, farCell: { value: 0 }, outerTex: { value: null }, outerOrigin: { value: new THREE.Vector2() }, outerSize: { value: 0 } }), flora: F({ tilesChanged: (t) => log.push(`trees ${t.size}`) }), fogEnd: F(0), tiles: F(null) });
  const T = new (was ? TilesWas : TerrainTiles)(W2), M = new (was ? MapWas : MapTiles)(W2, W.runways, 1800); W2.tiles = T;
  S.radius = () => T.far.viewDist(); if (was) S.onInvalidate = (...b) => { log.push(`better ${b}`); T.invalidate(...b); M.invalidate(...b); }; // (the new one tells the tiles and the map itself, in C++: what it told is read after)
  let tints = 0; S.matchTint = () => { log.push('match the tint'); if (++tints === 2) { S.tint = [0.8, 1.2, 1.1]; S.tintDone = true; S.invalidateAll(); } };
  const asked = []; S.request = was ? (k) => { asked.push({ n: asked.length, k }); log.push(`ask ${k}`); } : (k, n) => { asked.push({ n: asked.length, k, job: n }); log.push(`ask ${k}`); };
  T.onTile((t, on) => log.push(on ? `tile ${t.i},${t.j} at ${t.lod}: ${t.segs} ${t.n} ${t.land} at ${t.x0} ${t.z0} ${t.st} H ${sum(t.H)} maps ${t.draw ? `${sum(t.draw.alb)} ${sum(t.draw.nor)} ${t.draw.TW} ${t.draw.orig} ${t.draw.span}` : 'none'}` : `gone ${t.i},${t.j}`));
  const rnd = mulberry32(31), wait = []; let taken = 0, mask = 0, sea = 0, map = '', far = 0; const n = { came: 0, lost: 0, never: 0, late: 0 };
  // what a file holds: made up, the same for a tile whoever asks
  const data = (k) => (k & 1 ? Uint8Array.from({ length: 196608 }, (_, q) => (q * 13 + (q >> 8) + k) & 255) : Float32Array.from({ length: 65536 }, (_, q) => (W.real.wl ?? 0) + 40 + 260 * Math.sin((q % 256) / 19 + (k % 97)) * Math.cos((q >> 8) / 23)));
  // (the game's clock from a whole number, the same for both: waits that end exactly on a frame, 1.5 s and 10 s, round the same way)
  const clock = performance.now, skew = STEP.skew; performance.now = () => 1000; STEP.skew = 0;
  try { stepping(() => {
    const G = D.far; let x = G.x0 + G.size - 45000, z = G.z0 + G.size / 2, a = 0.25, y = 2000;
    for (let f = 0; f < 420; f++) {
      stepTick(f === 250 ? 20 : 0.5); const v = f < 30 ? 0 : f < 250 ? 950 : f < 330 ? 120 : 600; a += f > 180 && f < 230 ? 0.04 : 0; x += Math.cos(a) * v * 0.5; z += Math.sin(a) * v * 0.5; if (f === 330) { x = 100; z = -200; } if (f === 380) { x -= 150000; z += 60000; } if (f === 200) { S.reset(); log.push('a fresh World'); } if (f === 150) { T.far.setPerfLevel(2); } if (f === 290) T.far.setPerfLevel(0);
      for (; taken < asked.length; taken++) { const r = rnd(), e = asked[taken]; e.fate = e.n === 7 || e.n === 41 ? 'never' : f > 300 && f < 360 && r < 0.5 ? 'lost' : r < 0.1 ? 'lost' : 'came'; const slow = rnd() < 0.15; if (slow) n.late++; e.due = f + 1 + Math.floor(rnd() * (slow ? 25 : 3)); if (e.fate === 'never') n.never++; else wait.push(e); }
      const due = wait.filter((e) => e.due <= f).sort((p, q) => p.n - q.n); for (const e of due) { wait.splice(wait.indexOf(e), 1); n[e.fate]++; }
      if (was) for (const e of due) S.received(e.k, e.fate === 'came' ? data(e.k).buffer : null); else for (const e of due.reverse()) S.received(e.job, e.fate === 'came' ? data(e.k).buffer : null); /* (the new one is handed them backwards: it takes them in by their numbers) */
      const cam = new THREE.Vector3(x, y, z); if (was) S.update(cam); else { S.update(cam, T, M); for (const b of S.told) log.push(`better ${b}`); } T.update(cam); const V = M.update(x, z, Math.cos(a) * v, Math.sin(a) * v);
      log.push(`frame ${f}: busy ${S.busy} ${T.busy} at ${T.sample(x, z)} ${T.far.viewDist()} ${W2.fogEnd}`);
      if (T.far.fresh) { const m = T.far.take(); far++; log.push(`far ${m.n} ${sum(m.pos)} ${sum(m.nrm)} ${sum(m.col)} ${sum(m.cell)} ${sum(m.idx)} ${sum(m.sec)} about ${m.centre}`); T.far.taken(); }
      if (was) { const O = W2.waterU.farMaskOrigin.value; if (T.far.mask.version !== mask) { mask = T.far.mask.version; if (mask > 1) log.push(`mask ${sum(T.far.maskData)} at ${O.x},${O.y}`); } if (T.depthTex && T.depthTex.version !== sea) { sea = T.depthTex.version; const C = W2.waterU.outerOrigin.value; log.push(`sea ${sum(T.depthData)} at ${C.x},${C.y} ${W2.waterU.outerSize.value}`); } }
      else { const a = farOf(T.water), b = landE().memory.buffer; if (a.maskVer !== mask) { mask = a.maskVer; log.push(`mask ${sum(new Uint8Array(b, a.mask, a.M ** 2).slice())} at ${a.i},${a.j}`); } if (a.seaVer !== sea) { sea = a.seaVer; log.push(`sea ${sum(new Uint16Array(b, a.sea, a.side ** 2).slice())} at ${a.x},${a.z} ${a.span}`); } }
      const at = `map ${V.ver} ${V.x0} ${V.z0} ${V.span}`; if (at !== map) { map = at; log.push(`${at} ${sum(M.px.data)}`); }
    }
    // (what's left of the queue)
    log.push(`kept ${[...T.tiles.keys()].join(' ')}`);
  }); } finally { performance.now = clock; STEP.skew = skew; }
  M.dispose(); T.dispose(); S.dispose(); hereGone(W2);
  Object.assign(seen, n, { asked: asked.length, tiles: log.filter((l) => l.startsWith('tile ')).length, gone: log.filter((l) => l.startsWith('gone ')).length, better: log.filter((l) => l.startsWith('better ')).length, far, maps: log.filter((l) => l.startsWith('map ')).length, trees: log.filter((l) => l.startsWith('trees ')).length });
  return log;
}

function flightCase(W, ok) {
  const a = {}, b = {}, N = fly(W, false, a), O = fly(W, true, b), bad = differ(N, O);
  ok('a flight with files late, out of order, lost and never: the same asked for in order, every tile, far mesh, mask, sea floor, map and word to the trees', bad, `${N.length} lines; ${a.asked} asked, ${a.came} came, ${a.lost} lost, ${a.never} never, ${a.late} late; ${a.tiles} tiles, ${a.gone} gone, ${a.better} better, ${a.far} far meshes, ${a.maps} maps, ${a.trees} to the trees`);
  ok('enough happened', a.asked < 60 || a.lost < 5 || a.never < 2 || a.late < 5 || a.tiles < 40 || a.gone < 20 || a.better < 10 || a.far < 5 || a.maps < 20 || a.trees < 5 ? JSON.stringify(a) : '');
}

// a PNG of px (256 x 256, ch a pixel), its rows filtered by each way in turn (the shipped ones don't use them all)
function png(px, ch, level) {
  const stride = 256 * ch, raw = Buffer.alloc((stride + 1) * 256), crc = (b) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  for (let y = 0; y < 256; y++) { const f = y % 5; raw[y * (stride + 1)] = f; for (let i = 0; i < stride; i++) { const at = y * stride + i, a = i >= ch ? px[at - ch] : 0, b = y ? px[at - stride] : 0, c = y && i >= ch ? px[at - stride - ch] : 0, q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); raw[y * (stride + 1) + 1 + i] = px[at] - [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]; } }
  const chunk = (type, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(type, 4); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b; }, head = Buffer.alloc(13); head.writeUInt32BE(256, 0); head.writeUInt32BE(256, 4); head[8] = 8; head[9] = [0, 0, 4, 2, 6][ch];
  const z = deflateSync(raw, { level }); return Uint8Array.from(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', z.subarray(0, 1000)), chunk('IDAT', z.subarray(1000)), chunk('IEND', Buffer.alloc(0))]));
}

// ---- files: the height pictures shipped with the place, and damaged ones; the old scenery beside the new
const tilesOfBin = (bin) => { const hl = bin.readUInt32LE(4), L = []; let at = 8 + hl; for (const [kind, Z, tx, ty, n] of JSON.parse(bin.subarray(8, 8 + hl)).tiles) { L.push({ kind, Z, tx, ty, bytes: Uint8Array.from(bin.subarray(at, at + n)) }); at += n; } return L; };
async function filesCase(W, ok) {
  const id = W.loc.id, bin = readFileSync(`${REPO}assets/real/${id}/geo.bin`), L = tilesOfBin(bin), E = landE(), wl = W.waterLevel, key = (t) => ((t.Z * 4096 + t.ty) * 4096 + t.tx) * 2 + (t.kind === 'i' ? 1 : 0);
  const run = (k, bytes, f) => { const p = putIn(E, bytes), o = E.halloc(262144) >>> 0, r = f(k, p, bytes.length, o), out = r ? new Uint8Array(E.memory.buffer, o, 262144).slice() : null; E.hfree(p); E.hfree(o); return out; };
  const decode = (k, bytes) => run(k, bytes, (k, p, n, o) => E.geoJob(k, p, n, wl, o));
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d'); let bad = '', n = 0;
  for (const t of L) { if (t.kind !== 'e') continue; const bmp = await createImageBitmap(new Blob([t.bytes], { type: 'image/png' })); g.drawImage(bmp, 0, 0, 256, 256); const px = g.getImageData(0, 0, 256, 256).data, want = run(key(t), new Uint8Array(px.buffer), (k, p, len, o) => (E.geoMake(k, p, wl, o), 1)), got = decode(key(t), t.bytes); n++; bad ||= !got ? `${t.Z}/${t.tx}/${t.ty}: refused` : apart(got, want) && `${t.Z}/${t.tx}/${t.ty}: ${apart(got, want)}`; }
  ok('the height files shipped, opened in C++: every value as the pictures hold them', bad || (n < 5 ? 'too few' : ''), `${n} files`);
  { const rnd = mulberry32(21); let wrong = '';
    for (const ch of [1, 2, 3, 4]) for (const level of [0, 1, 9]) { const px = Uint8Array.from({ length: 65536 * ch }, (_, i) => (((i / ch) >> 8) * 3 + ((i / ch) & 255) * 5 + (i % ch) * 40 + (rnd() < 0.2 ? rnd() * 9 : 0)) & 255), rgba = new Uint8Array(262144);
      for (let q = 0; q < 65536; q++) { const s = q * ch; rgba.set([px[s], px[s + (ch > 2 ? 1 : 0)], px[s + (ch > 2 ? 2 : 0)], 255], q * 4); }
      const k = key(L[0]) & ~1, want = run(k, rgba, (k, p, len, o) => (E.geoMake(k, p, wl, o), 1)), got = decode(k, png(px, ch, level)); wrong ||= !got ? `${ch} channels, level ${level}: refused` : apart(got, want) && `${ch} channels, level ${level}: ${apart(got, want)}`; }
    ok('every filter, grey or colour, stored or packed: the values exact', wrong); }
  // damaged: cut short, bits turned, a chunk's length wrong, noise. Refused (or, where only what carries no data was hit, the same numbers), never a trap
  { const t = L.find((q) => q.kind === 'e'), good = decode(key(t), t.bytes), rnd = mulberry32(3); let refused = 0, same = 0, wrong = '';
    const tryIt = (b, what) => { try { const got = decode(key(t), b); if (!got) refused++; else if (!apart(got, good)) same++; else wrong ||= `${what}: other numbers taken`; } catch (e) { wrong ||= `${what}: ${e.message}`; } };
    for (let k = 0; k < 60; k++) tryIt(t.bytes.slice(0, k < 40 ? k : Math.floor(rnd() * (t.bytes.length - 12))), `cut to ${k}`);
    for (let k = 0; k < 300; k++) { const b = t.bytes.slice(), at = k < 80 ? k : Math.floor(rnd() * b.length); b[at] ^= 1 << (k & 7); tryIt(b, `a bit at ${at}`); }
    for (let k = 0; k < 100; k++) { const b = t.bytes.slice(), at = Math.floor(rnd() * b.length); for (let q = at; q < Math.min(b.length, at + 200); q++) b[q] = rnd() * 256; tryIt(b, `noise at ${at}`); }
    ok('damaged ones: refused, never a trap, never other numbers', wrong || (refused < 300 ? `only ${refused} refused` : ''), `${refused} refused, ${same} as they were`); ok('and after all that a good one still opens', apart(decode(key(t), t.bytes) || [], good)); }
  // the tile job on a photo's pixels: the same as made straight from them, its length told; pixels short or long refused
  { const rnd = mulberry32(17), px = Uint8Array.from({ length: 262144 }, () => (rnd() * rnd() * 256) | 0), k = key(L[0]) | 1, want = run(k, px, (k, p, n, o) => (E.geoMake(k, p, wl, o), 1)); let len = 0; const got = run(k, px, (k, p, n, o) => (len = E.geoJob(k, p, n, wl, o)));
    ok('the tile job, a photo: the pixels in, the tile out', !got ? 'refused' : len !== 196608 ? `${len} bytes` : apart(got.subarray(0, len), want.subarray(0, len)));
    ok('and pixels cut short or too long refused', run(k, px.subarray(0, 262140), (k, p, n, o) => E.geoJob(k, p, n, wl, o)) || run(k, new Uint8Array(262148), (k, p, n, o) => E.geoJob(k, p, n, wl, o)) ? 'taken' : ''); }
  // the lakes' surface: every point and its depth, over the place's ground as it lies
  { const rnd = mulberry32(23), R = () => (rnd() - 0.5) * W.size * 0.9, ring = () => { const x = R(), z = R(), r = 40 + rnd() * 400, n = 3 + Math.floor(rnd() * 14), f = []; for (let q = 0; q < n; q++) { const a = (q / n) * 6.283, d = r * (0.5 + rnd() * 0.5); f.push(x + Math.cos(a) * d, z + Math.sin(a) * d); } return f; };
    const list = [...(W.real.osm.lakes || []), ...Array.from({ length: 8 }, () => [20 + rnd() * 400, ring()])], self = Object.assign(Object.create(RealScenery.prototype), { w: W }); self.buildLakes(list);
    const A = lakesJS(list.map((l) => l[1]), 12, 1500), pos = new Float32Array(A.P.length / 2 * 3), dep = new Float32Array(A.P.length / 2);
    list.forEach(([lvl], l) => { for (let k = A.at[l]; k < A.at[l + 1]; k++) { const x = A.P[k * 2], z = A.P[k * 2 + 1]; pos[k * 3] = x; pos[k * 3 + 1] = lvl + 0.05; pos[k * 3 + 2] = z; dep[k] = Math.max(0, lvl - W.heightAt(x, z)) * 3; } });
    const got = self.lakes; ok('the lakes, point for point, their depths and triangles', apart(got.pos, pos) || apart(got.dep, dep) || apart(got.idx, A.index) || (dep.some((d) => d > 0) ? '' : 'none with depth'), `${list.length} lakes, ${dep.length} points`);
    ok('no lakes: none', (() => { const s = Object.assign(Object.create(RealScenery.prototype), { w: W }); s.buildLakes([]); return s.lakes; })() ? 'some' : ''); }
  // the file of them: read as it is, a damaged one ignored whole
  { const make = () => new GeoStream(W.real.meta, inset(W.real.far), W.real.edgeMeans(), carveFlatSea, W.real.meta.water ?? W.loc.water), S = make(), rnd = mulberry32(4); let wrong = '', none = 0; const all = Uint8Array.from(bin);
    S.seed(all.buffer); ok('the shipped files handed to the stream', S.seeded !== L.length ? `${S.seeded} of ${L.length}` : '', `${S.seeded}`);
    const seeds = []; S.request = (k, n, seed) => seeds.push([k, seed]); S.radius = () => 130000; S.plan(0, 0); S.E.geoAsk(S.p); S.asked(); const by = new Map(L.map((t) => [key(t), t.bytes])); ok('each asked for with its own file', seeds.map(([k, s]) => (by.has(k) === !!s && (!s || !apart(new Uint8Array(s), by.get(k))) ? '' : `${k}`)).find(Boolean) || (!seeds.some((s) => s[1]) ? 'none had one' : ''));
    for (let k = 0; k < 200; k++) { let b = all.slice(); if (k < 100) b = b.slice(0, k < 60 ? k : Math.floor(rnd() * b.length)); else { const at = Math.floor(rnd() * 1200); b[at] = rnd() * 256; } try { S.seed(b.buffer); if (!S.seeded) none++; else if (S.seeded > L.length) wrong ||= `${S.seeded} from a damaged one`; } catch (e) { wrong ||= e.message; } }
    ok('a damaged file of them: ignored, never a trap', wrong || (none < 100 ? `only ${none} ignored` : ''), `${none} of 200 ignored`); S.dispose(); }
  // the rivers, their ripples and the cables, the place's own and some made up
  { const rnd = mulberry32(8), R = () => (rnd() - 0.5) * W.size * 0.9, lists = [...(W.real.rivers || []), ...Array.from({ length: 4 }, (_, q) => { let x = R(), z = R(); return Array.from({ length: q ? 30 : 1 }, () => ({ x: (x += rnd() * 90 - 30), z: (z += rnd() * 90 - 45), h: 40 + rnd() * 30, w: 3 + rnd() * 40 })); })];
    const cables = [...(W.real.osm.cables || []), ...Array.from({ length: 12 }, (_, q) => { const x = R(), z = R(); return [q % 3, [x, z, x + rnd() * 900 - 450, z + rnd() * 900 - 450, ...(q & 1 ? [x + 2, z + 1, x + 3, z + 2, x + 700, z - 300] : [])]]; })];
    const wrap = (f) => { const made = document.createElement; const pics = []; document.createElement = (k) => { const c = made.call(document, k); if (k === 'canvas') { const g = { createImageData: (w, h) => new ImageData(w, h), putImageData: (I) => pics.push(sum(I.data)) }; c.getContext = () => g; } return c; }; try { f(); } finally { document.createElement = made; } return pics; };
    const run = (make) => { const self = make(new Place('x')), pics = wrap(() => { self.buildRivers(lists); self.buildCables(cables); }), g = self.river.geometry, c = self.group.children.find((o) => o.name === 'cableCars'); return { pics, g, c: c ? c.geometry.attributes.position.array : self.cableLines }; };
    const N = run((group) => Object.assign(Object.create(RealScenery.prototype), { w: W, group })), O = run((group) => new Was(W, group));
    let off = ''; for (const k of ['position', 'uv', 'normal']) off ||= apart(N.g.attributes[k].array, O.g.attributes[k].array) && `${k}: ${apart(N.g.attributes[k].array, O.g.attributes[k].array)}`; off ||= apart(N.g.index.array, O.g.index.array); const s = N.g.boundingSphere, t = O.g.boundingSphere; off ||= apart([s.radius, ...s.center.toArray()], [t.radius, ...t.center.toArray()]);
    ok('the rivers, vertex for vertex', off, `${lists.length} rivers, ${N.g.attributes.position.count} points`); /* (their ripples: shedk.js) */ ok('the cables, vertex for vertex', apart(N.c, O.c), `${cables.length} lines, ${N.c.length / 6} segments`);
    ok('no cables: none', (() => { const g = new Place('y'); RealScenery.prototype.buildCables.call({ w: W, group: g }, []); return g.children.length; })()); }
  // the layout's lattices, one call
  if (fieldOf(W.real)) { const rnd = mulberry32(12); let off = ''; for (let k = 0; k < 6 && !off; k++) { const f = k & 1 && W.real.fine ? 4 : 0, grid = { x0: -W.size / 2, z0: -W.size / 2, sp: 20, f }, lat = { i0: Math.floor(rnd() * 400), j0: Math.floor(rnd() * 400), ni: 2 + Math.floor(rnd() * 12), nj: 2 + Math.floor(rnd() * 12) }; off = apart(latticeK(W, grid, lat), latticeWas(W, grid, lat)) && `lattice ${k} (f ${f}): ${apart(latticeK(W, grid, lat), latticeWas(W, grid, lat))}`; } ok('the layout\'s lattices', off); }
  // out of the stepper a frame's share is the page's clock, passed in: with a clock that goes 1 ms a look, a 4 ms share is a few slices and no more
  { const D = copy(W.real), F = fieldOf(D), o = F.E.ouNew() >>> 0, now = performance.now; let looks = 0; performance.now = () => ++looks;
    try { F.E.ouBudget(o, 4, 0); const r = F.E.ouRun(o, 0, 0); ok('a frame\'s share in ms: by the page\'s clock', r !== 0 || looks < 1 || looks > 6 ? `answered ${r} after ${looks} looks` : '', `${looks} looks`); } finally { performance.now = now; F.E.ouFree(o); D.stream.dispose(); } }
}

export async function runCase(c) {
  const { worldAt } = await import('./node/world.mjs'), W = (await worldAt(c.world)).world, out = [], ok = (name, bad, note = '') => out.push({ name: `${c.id}: ${name}`, ok: !bad, why: String(bad || note) });
  if (/flight$/.test(c.id)) flightCase(W, ok); else await filesCase(W, ok);
  return out;
}
