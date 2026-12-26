// Node suite: a real place's data opened in C++ (kern/placeData.h, places.h, json.h, packed.h; src/realworld.js its face), against the JavaScript that was (tools/test/ref/place), number for
// number, at each place and with the photographs of each tier: the table of the places, every grid, the tables, what is asked at points, the plazas, towns and roads. And broken files: cut short,
// scrambled, scrambled inside a packing that is right, left out: an error that names the file, never a trap, never read past.
import { roadList } from './ref/setting/landStart.js';
import { gunzipSync, gzipSync } from 'node:zlib';
import { REAL_LOCATIONS, RealData, loadReal, realData } from '../../src/realworld.js';
import { REAL_LOCATIONS as WAS } from './ref/place/realworld.js';
import { rawHeight as rawWas } from './ref/place/netWork.js';
import { openNet } from '../../src/netCols.js';
import { landE } from '../../src/worldK.js';
import { STAMPS, wanted } from '../../src/stamps.js';
import { putIn } from '../../src/kernMod.js';
import { mulberry32 } from '../../src/noise.js';
import { Color } from 'three';
import { openAnew, was, photo, fileOf, putPhoto } from './node/place.mjs';
import { geoKey } from '../../src/geostream.js';

export const nodeSuite = { files: ['kern/placeData.h', 'kern/placeOpen.h', 'kern/placeNet.h', 'src/storedK.js', 'kern/places.h', 'kern/airportPlan.h', 'kern/json.h', 'kern/packed.h', 'kern/png.h', 'kern/decimal.h', 'kern/deflate.h', 'kern/seafloor.h', 'kern/field.cpp', 'kern/net.cpp', 'kern/netOpen.h', 'vendor/kern/game.js', 'vendor/kern/game.js', 'src/realworld.js', 'src/placeK.js', 'src/fieldK.js', 'src/netCols.js', 'src/netK.js', 'src/stamps.js', 'tools/test/placek.js', 'tools/test/node/place.mjs'] };
const PLACES = ['islands', 'lauterbrunnen', 'canyon', 'nyc'];
export function cases() { return [{ id: 'the table', cost: 1 }, ...PLACES.map((id) => ({ id: `${id} data`, place: id, world: id, cost: id === 'nyc' ? 12 : 6 })), ...['islands', 'canyon', 'nyc'].map((id) => ({ id: `${id} broken files`, broken: id, cost: 8 })), { id: 'broken roads', net: 'islands', cost: 4 }, { id: 'stamps and missing files', stamps: true, alone: true, cost: 6 }]; }
const apart = (A, B) => { if (A?.length !== B?.length) return `${A?.length} numbers, not ${B?.length}`; for (let k = 0; k < A.length; k++) if (!Object.is(A[k], B[k])) return `number ${k} of ${A.length}: ${A[k]}, not ${B[k]}`; return ''; };
const text = (o) => JSON.stringify(o, (k, v) => (typeof v === 'function' ? undefined : v));

export async function runCase(c) {
  const out = [], ok = (name, bad, note = '') => out.push({ name: `${c.id}: ${name}`, ok: !bad, why: String(bad || note) });
  if (c.id === 'the table') {
    ok('every place as it was, its settings in their order', text(REAL_LOCATIONS) === text(WAS) ? '' : 'differs', `${text(WAS).length} letters`);
    for (const id of PLACES) { const N = REAL_LOCATIONS[id], O = WAS[id]; let bad = Object.keys(N).join() === Object.keys(O).join() ? '' : `${Object.keys(N)} / ${Object.keys(O)}`; if (!!N.flora !== !!O.flora) bad ||= 'flora'; if (O.flora) { if (Object.keys(N.flora).join() !== Object.keys(O.flora).join()) bad ||= 'flora names'; for (const h of [0, 3.7, 561, 1234.56, 2999.9, -4]) if (!Object.is(N.flora.h(h), O.flora.h(h))) bad ||= `flora.h(${h})`; } ok(`${id}'s names, and heights as its plants have them`, bad); }
  } else if (c.place) await data(c.place, ok); else if (c.broken) broken(c.broken, ok); else if (c.net) brokenNet(c.net, ok); else await stamps(ok);
  return out;
}

async function data(id, ok) {
  const { worldAt } = await import('./node/world.mjs'), W = (await worldAt(id)).world, loc = REAL_LOCATIONS[id], rnd = mulberry32(5);
  for (const n of [2048, 1024]) { // (the coarse photograph 2048 across at every tier the files are that large, and as small as a file might be)
    const px = { hi: photo(2048, 3), far: photo(n, 4) }, N = openAnew(loc, px), O = await was(loc, px), at = (f) => `${f}, photographs ${n}`; let bad = '';
    for (const g of ['hi', 'far']) { bad ||= apart(N[g].H, O[g].H) && `${g}: ${apart(N[g].H, O[g].H)}`; for (const k of Object.keys(O[g])) if (k !== 'H' && !Object.is(N[g][k], O[g][k])) bad ||= `${g}.${k}`; } ok(at('the heights, the sea under them'), bad, `${N.hi.H.length + N.far.H.length} numbers`);
    ok(at('the land cover, the photographs'), apart(N.cover.d, O.cover.d) || apart(N.hiPx.d, O.hiPx.d) || apart(N.farPx.d, O.farPx.d) || (N.cover.n !== O.cover.n || N.hiPx.n !== O.hiPx.n || N.farPx.n !== O.farPx.n ? 'sizes' : ''));
    ok(at('the numbers beside them'), ['gain', 'gainS', 'wl', 'zMax'].map((k) => (Object.is(N[k], O[k]) ? '' : `${k}: ${N[k]}, not ${O[k]}`)).find(Boolean) || (text(N.edgeMeans()) === text(O.edgeMeans()) ? '' : 'the edge\'s means') || (text(N.rivers) === text(O.rivers) ? '' : 'the rivers') || (text(N.waterStart()) === text(O.waterStart()) ? '' : `a seaplane's start ${text(N.waterStart())} ${text(O.waterStart())}`) || apart(N.captureSun().toArray(), O.captureSun().toArray()) || (!!N.structures === !!O.structures ? '' : 'structures'));
    // the same streamed tiles to both: made up, coarse and fine, on the coarse square's edge and past it
    const both = () => { for (const [Z, kinds] of [[6, 'ei'], [8, 'ei'], [10, 'ei']]) for (const kind of kinds) { const [mx, my] = merc(N.meta, N.far.x0 + 2000, N.far.z0 + 30000), k = geoKey(kind, Z, Math.floor(mx * 2 ** Z), Math.floor(my * 2 ** Z)); const T = kind === 'e' ? Float32Array.from({ length: 65536 }, (_, q) => (N.wl ?? 0) + 20 + 90 * Math.sin(q / 911 + Z)) : Uint8Array.from({ length: 196608 }, (_, q) => (q * 13 + (q >> 8) + Z * 40) & 255); for (const D of [N, O]) D.stream.arrive(k, putIn(D.stream.E, T)); } };
    for (const [name, first] of [['with nothing streamed', () => {}], ['with streamed land', both], ['its colour matched', () => { N.stream.matchTint(); O.matchTint(); }]]) {
      first(); const c1 = new Color(), c2 = new Color(), F = N.far, H = N.hi; let b = '', m = 0;
      for (const z of [10, 6]) { N.zMax = O.zMax = z; N.E.geoTables; for (let k = 0; k < 6000 && !b; k++) { const r = k % 3, G = r ? F : H, e = r === 2 ? 1.3 : 1.02, x = G.x0 + G.size / 2 + (rnd() - 0.5) * G.size * e, y = G.z0 + G.size / 2 + (rnd() - 0.5) * G.size * e; if (z === 6) continue; m++;
        const h1 = N.height(x, y), h2 = O.height(x, y); if (!Object.is(h1, h2)) b = `height at ${x}, ${y}: ${h1}, not ${h2}`; N.color(x, y, c1); O.color(x, y, c2); b ||= apart(c1.toArray(), c2.toArray()) && `colour at ${x}, ${y}: ${apart(c1.toArray(), c2.toArray())}`;
        if (N.bare(x, y) !== O.bare(x, y) || !Object.is(N.forest(x, y), O.forest(x, y)) || !Object.is(N.fineAt(x, y), O.fineAt(x, y)) || !Object.is(N.waterAt(x, y, k % 2 ? 16 : 0), O.waterAt(x, y, k % 2 ? 16 : 0))) b ||= `the cover, a residual or a river at ${x}, ${y}`; } } N.zMax = O.zMax = 10;
      ok(at(`heights, colours, cover and water at points, ${name}`), b, `${m} points`);
    }
    { let b = '', m = 0, on = 0; for (const P of O.rivers) for (let i = 0; i < P.length; i += 7) for (const e of [0, 16]) { const x = P[i].x + (rnd() - 0.5) * P[i].w * 3, z = P[i].z + (rnd() - 0.5) * P[i].w * 3, h = N.waterAt(x, z, e); m++; if (h != null) on++; if (!Object.is(h, O.waterAt(x, z, e))) b ||= `at ${x}, ${z}: ${h}, not ${O.waterAt(x, z, e)}`; } if (O.fine) for (let k = 0; k < 40000; k++) { const x = N.fine.x0 + Math.floor(rnd() * N.fine.n) * N.fine.sp + (k & 1 ? rnd() * 5 : 0), z = N.fine.z0 + Math.floor(rnd() * N.fine.n) * N.fine.sp; m++; if (!Object.is(N.fineAt(x, z), O.fineAt(x, z))) b ||= `a residual at ${x}, ${z}`; } ok(at('the rivers and the residuals, close'), b, `${m} points, ${on} on water`); }
    // what a World asks: its plazas, towns, and the roads' list
    const w = Object.create(W, { real: { value: N } }), ow = Object.create(W, { real: { value: O }, loc: { value: Object.create(W.loc, { height: { value: (n2, x, z) => O.height(x, z) } }) }, height: { value: (x, z) => O.height(x, z) } }); ow.rawHeight = (x, z) => rawWas(ow, x, z);
    const plain = (L) => L.map((A) => [A.cls, A.surf, ...A.bb, ...A.ring]); ok(at('the plazas'), apart(plain(N.plazaList(w)).flat(), plain(O.plazaList(ow)).flat()), `${N.plazaList(w).length}`);
    ok(at('the towns, the roads as lists'), text(N.towns(W)) !== text(O.towns(W)) ? 'the towns' : text(roadList(N.roads())) !== text(O.roadList()) ? 'the roads' : '', `${N.towns(W).length} towns, ${roadList(N.roads()).roads.length} roads`); N.dispose(); O.dispose();
  }
}
const merc = (m, x, z) => { const t = (m.north || 0) * Math.PI / 180, R = 6371008.8, d = Math.PI / 180, E = x * Math.cos(t) - z * Math.sin(t), No = -x * Math.sin(t) - z * Math.cos(t), lat = m.lat0 + No / R / d, lon = m.lon0 + E / (R * Math.cos(m.lat0 * d)) / d, s = Math.sin(lat * d); return [(lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)]; };

// ---- files that are broken
const spoil = (u, k, r) => { const b = u.slice(); if (k % 4 === 0) return b.subarray(0, k < 60 ? k >> 2 : Math.floor(r() * u.length)); if (k % 4 === 1) { for (let q = 0; q < 1 + (k % 9); q++) b[Math.floor(r() * Math.min(b.length, k % 8 === 1 ? 200 : b.length))] = r() * 256; return b; } if (k % 4 === 2) { const a = Math.floor(r() * b.length), m = Math.min(b.length - a, 1 + Math.floor(r() * 5000)); for (let q = a; q < a + m; q++) b[q] = r() * 256; return b; } const a = Math.floor(r() * b.length); const e = Math.min(b.length, a + 1 + Math.floor(r() * 64)); b.copyWithin(a, e); return b.subarray(0, b.length - (e - a)); };
function broken(id, ok) {
  const E = landE(), loc = REAL_LOCATIONS[id], px = { hi: photo(2048, 3), far: photo(256, 4) }, r = mulberry32(77), kept = new Map(), read = (i, f) => { if (!kept.has(f)) { let b; try { b = fileOf(i, f); } catch { throw new Error(`${f}: 404`); } /* (a scrambled meta.json asks for a file that isn't there: as the page's fetch says it) */ kept.set(f, b); } return kept.get(f); }, good = openAnew(loc, px, read), names = good.wanted().filter(([, , must]) => must).map(([k, f]) => [k, f]);
  /* (what a World and the page ask of it, all of it) */
  const use = (D) => { const c = new Color(); for (let q = 0; q < 300; q++) { const x = (r() - 0.5) * 3e5, z = (r() - 0.5) * 3e5; D.height(x, z); D.color(x / 10, z / 10, c); D.bare(x / 10, z / 10); D.fineAt(x / 10, z / 10); D.waterAt(x / 10, z / 10, 9); } D.waterStart(); D.captureSun(); D.edgeMeans(); D.towns({ half: 16500, sampleGrid: () => 0 }); for (const f of [() => D.plazaList({ half: 16500, waterLevel: 0, loc, stuntPlan: null }), () => roadList(D.roads())]) try { f(); } catch (e) { if (e instanceof WebAssembly.RuntimeError || !/roads\.bin\.gz: /.test(e.message)) throw e; } };
  for (const [k, f] of names) {
    const u = read(id, f), inner = f.endsWith('.gz') ? new Uint8Array(gunzipSync(u)) : null, big = u.length > 3e6; let refused = 0, taken = 0, bad = ''; const N = big ? 12 : 40;
    for (let t = 0; t < N && !bad; t++) for (const how of inner ? ['file', 'inside'] : ['file']) { // (inside: scrambled, then packed as it should be)
      const s = how === 'file' ? spoil(u, t + 1, r) : new Uint8Array(gzipSync(inner.length > 4e6 && t % 4 === 3 ? spoil(inner, t, r) : spoil(inner, t + 1, r), { level: 1 })), D = new RealData(loc, E);
      try { for (const [q, g] of D.wanted()) if (q !== 6) D.take(q, q === k ? s : read(id, g)); for (const [q, g] of D.wanted().slice(7)) D.take(q, q === k ? s : read(id, g)); D.farBmp = { width: 256 }; putPhoto(D, 0, px.hi, 2048); putPhoto(D, 1, px.far, 256); D.ready(); use(D); taken++; }
      catch (e) { refused++; if (e instanceof WebAssembly.RuntimeError || e instanceof RangeError || !new RegExp(f.replace('.', '\\.') + ': |JSON|: 404$').test(e.message)) bad = `${how} ${t}: ${e.stack?.slice(0, 300)}`; }
      if (!bad) D.free(); /* (one module for them all: what one leaves behind, the next would meet) */
    }
    ok(`${f} cut and scrambled: refused by name or read whole, never a trap`, bad || (refused < N / 4 ? `only ${refused} refused` : ''), `${refused} refused, ${taken} read`);
  }
  { const D = new RealData(loc); let bad = ''; for (const [q, g, must] of D.wanted()) if (must && q !== 1) D.take(q, read(id, g)); putPhoto(D, 0, px.hi, 2048); putPhoto(D, 1, px.far, 256); try { D.ready('here/'); bad = 'made without its heights'; } catch (e) { if (e.message !== 'here/hi.bin.gz: missing') bad = e.message; } ok('one left out: said by name', bad); }
  /* (every place's data lies in one module: another's coming, or anybody's asking for room there, makes the memory another buffer) */
  { const D = openAnew(loc, px, read), was = D.hi.H, C = D.cover, h = was[77], c = C.d[99]; D.E.memory.grow(1); ok('memory grown by somebody else: the grids are read where they are', was.length ? 'the memory never moved' : D.hi.H[77] !== h || C.d[99] !== c || !D.far.H.length || !D.hiPx.d.length || !D.farPx.d.length ? 'dead views' : ''); D.free();
    const sizes = []; for (let q = 0; q < 6; q++) { const G = openAnew(loc, px, read), { E } = G; G.free(); sizes.push(E.memory.buffer.byteLength); } ok('a place let go gives all its memory back', sizes[5] !== sizes[1] ? sizes.join(' ') : '', `${sizes[5]} bytes`); }
  { const D = openAnew(loc, px, read); ok('and after all that a good one still opens', apart(D.hi.H, good.hi.H) || apart(D.cover.d, good.cover.d)); }
}
function brokenNet(id, ok) {
  const z = fileOf(id, 'net.bin.gz'), inner = new Uint8Array(gunzipSync(z)), r = mulberry32(9); let refused = 0, taken = 0, bad = '';
  const use = (B) => { const K = B.cols.K, S = 500, n = 40; K.layout({ S, i0: -20, j0: -20, n, m: n, b: new Uint8Array(n * n).fill(1, 0, 800) }); K.junctions(false); K.hash(40, new Float64Array(2), new Float64Array(2), new Float64Array(2)); K.lanes(); K.signals(); for (const rd of B.roads) { rd.pts; rd.jn; rd.bridge; } };
  for (let t = 0; t < 400 && !bad; t++) for (const s of [spoil(z, t + 1, r), new Uint8Array(gzipSync(spoil(inner, t + 1, r), { level: 1 }))]) try { use(openNet(s, 'here/net.bin.gz')); taken++; } catch (e) { refused++; if (e instanceof WebAssembly.RuntimeError || e instanceof RangeError || !/^here\/net\.bin\.gz: |JSON/.test(e.message)) bad = `${t}: ${e.stack?.slice(0, 400)}`; }
  ok('net.bin.gz cut and scrambled: refused by name or read whole, never a trap', bad || (refused < 300 ? `only ${refused} refused` : ''), `${refused} refused, ${taken} read`);
}
// ---- a stamp that is wrong, a file that isn't there, one cut short: in loadReal, as the page and a World get it
async function stamps(ok) {
  const id = 'nyc', loc = { ...REAL_LOCATIONS[id] }, f0 = globalThis.fetch, dir = `assets/real/${id}/`, kept = STAMPS[id].net, was_ = wanted(id, 'net'), tried = async (f, again = '') => { globalThis.fetch = (u, o) => f(String(u?.url ?? u).replace('?sky-dl=1', again)) || (/^https?:|geo\.bin$/.test(String(u)) ? Promise.reject(new Error('offline')) : f0(String(u?.url ?? u).replace('?sky-dl=1', ''), o)); try { await loadReal(loc, 'medium'); return 'loaded'; } catch (e) { return e.message; } finally { globalThis.fetch = f0; } };
  const was = realData(loc), cut = (f) => (u) => (u.endsWith(f) ? Promise.resolve(new Response(fileOf(id, f).subarray(0, Math.min(5000, fileOf(id, f).length >> 1)))) : null), gone = (f) => (u) => (u.endsWith(f) ? Promise.resolve(new Response('', { status: 404 })) : null), expect = (name, got, want) => ok(name, got === want ? '' : got, want);
  STAMPS[id].net = 'other'; expect('another stamp wanted of the roads', await tried(() => null), `${dir}net.bin.gz: made for other data or code (its stamp ${was_}, this game wants other). Bake it again, or stamp it: tools/bake/stamps.mjs`); STAMPS[id].net = kept;
  const sb = STAMPS[id].setbacks, sbWas = wanted(id, 'setbacks'); STAMPS[id].setbacks = 'other'; expect('and of the setbacks', await tried(() => null), `${dir}setbacks.bin.gz: made for other data or code (its stamp ${sbWas}, this game wants other). Bake it again, or stamp it: tools/bake/stamps.mjs`); STAMPS[id].setbacks = sb;
  for (const f of ['net.bin.gz', 'setbacks.bin.gz', 'meta.json', 'hi.bin.gz', 'cover.png', 'roads.bin.gz', 'osm.json', 'fine.bin.gz', 'city.bin.gz']) { expect(`${f} not there`, await tried(gone(f)), `${dir}${f}: 404`); const m = await tried(cut(f)); ok(`${f} cut short`, m.startsWith(`${dir}${f}: `) ? '' : m, m); }
  for (const f of ['bridges.bin.gz', 'layout/index.json']) { const m = await tried(cut(f)); ok(`${f} cut short`, m.startsWith(`${dir}${f}: `) ? '' : m, m); }
  ok('the place that was loaded before is as it was', realData(loc) === was ? '' : 'another'); { const m = await tried(cut('net.bin.gz'), '?sky-dl=1'); ok('a broken copy the browser kept, the server\'s whole: it loads', m === 'loaded' ? '' : m); }
}
