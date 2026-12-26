// Node suite: New York's new ground (kern/squares.h): a packed square opened, and what is stood on, under and against in it.
//   a square made here, packed by the plainest way the format allows (pack below): a street with a hump, a bridge over it, a tunnel under it, a
//   wall, a pond; its heights, kinds, normals, walls and roofs are known sums. And what must not pass: files cut short, a corner or a kind that
//   isn't, a square the index doesn't have
//   the baked squares, where they are linked in (assets/real/nyc/squares: not in git): every one opened, and the height answered over its triangles
//   against the triangles as they lie in the packed file, read here by another reader (no code shared with the game's)
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const nodeSuite = { files: ['kern/squares.h', 'kern/meshopt.h', 'kern/ground.cpp', 'src/squareWork.js', 'src/squares.js', 'kern/squareStream.h', 'src/gunzip.js'], headless: true };
const DIR = fileURLToPath(new URL('../../assets/real/nyc/squares/', import.meta.url));
export const linked = () => existsSync(DIR + 'n');
export function cases() { return [{ id: 'opened and asked' }, { id: 'broken files' }, { id: 'streamed' }, { id: 'index' }, ...(linked() ? [{ id: 'baked, near', lv: 'n', cost: 20 }, { id: 'baked, far', lv: 'f', cost: 8 }] : [])]; }

// ---- the plainest pack
const i32 = (...v) => new Uint8Array(Int32Array.from(v).buffer), cat = (L) => { const o = new Uint8Array(L.reduce((n, a) => n + a.length, 0)); let p = 0; for (const a of L) { o.set(a, p); p += a.length; } return o; };
const vint = (o, v) => { while (v > 127) { o.push((v & 127) | 128); v = Math.floor(v / 128); } o.push(v); };
function verts(V) { // (n x 4 uint16) every byte written out, as the change from the one before
  const n = V.length / 4, b = new Uint8Array(Uint16Array.from(V).buffer), o = [0xa0], last = new Uint8Array(8);
  for (let at = 0; at < n; at += 256) { const m = Math.min(256, n - at), g = Math.ceil(m / 16); for (let k = 0; k < 8; k++) { for (let i = 0; i < Math.ceil(g / 4); i++) o.push(255); for (let i = 0; i < g * 16; i++) { if (i >= m) { o.push(0); continue; } const v = b[(at + i) * 8 + k], d = ((v - last[k]) << 24) >> 24; last[k] = v; o.push(((d << 1) ^ (d >> 7)) & 255); } } }
  for (let i = 0; i < 32; i++) o.push(0); return Uint8Array.from(o);
}
function tris(I) { const c = [0xe1], d = []; let last = 0; for (let t = 0; t < I.length; t += 3) { c.push(255); d.push(255); for (let k = 0; k < 3; k++) { const e = I[t + k] - last; last = I[t + k]; vint(d, e < 0 ? -e * 2 - 1 : e * 2); } } return Uint8Array.from([...c, ...d, ...new Array(16).fill(0)]); }
const mesh = ({ V, I, yb }) => { if (!I.length) return new Uint8Array(0); const v = verts(V), i = tris(I); return cat([i32(V.length / 4, I.length, yb, v.length, i.length), v, i]); };
const bits = (L) => { const o = []; for (const v of L) vint(o, v); return cat([i32(o.length), Uint8Array.from(o)]); }, sg = (v) => (v < 0 ? -v * 2 - 1 : v * 2);
const file = (g) => cat(g.flatMap((b) => [i32(b.length), b]));
const pack = (g) => new Uint8Array(gzipSync(file(g)));
// a mesh put together from faces: corners [x, y, z] in m, the kind
const sheet = (yb) => { const M = { V: [], I: [], yb, quad(k, ...P) { const a = M.V.length / 4; for (const [x, y, z] of P) M.V.push(Math.round(x * 100), Math.round(y * 100) - yb, Math.round(z * 100), k); M.I.push(a, a + 1, a + 2, a, a + 2, a + 3); return M; } }; return M; };
const up = (x0, x1, z0, z1, h) => [[x0, h(x0), z0], [x0, h(x0), z1], [x1, h(x1), z1], [x1, h(x1), z0]]; // (a level or sloping piece facing up)
const down = (...a) => up(...a).reverse();
const G = 0, ROAD = 1, SIDE = 4, DECK = 6, UNDER = 7, TUBE = 9, FLOOR = 10, WATER = 14;
function town() {
  const A = sheet(-300), B = sheet(-900), hump = (x) => 5 + Math.max(0, 40 - Math.abs(x - 200)) * 0.05;
  A.quad(G, ...up(0, 400, 0, 100, () => 5)); for (const [a, b] of [[0, 160], [160, 200], [200, 240], [240, 400]]) A.quad(ROAD, ...up(a, b, 100, 110, hump)); A.quad(G, ...up(0, 400, 110, 300, () => 5)).quad(WATER, ...up(0, 400, 300, 340, () => 4)).quad(WATER, ...up(0, 400, 340, 360, () => 0)).quad(G, ...up(0, 400, 360, 400, () => -2));
  B.quad(DECK, ...up(50, 60, 50, 200, () => 12)).quad(UNDER, ...down(50, 60, 50, 200, () => 11)).quad(FLOOR, ...up(300, 310, 0, 250, () => -4)).quad(TUBE, ...down(300, 310, 0, 250, () => 2));
  B.quad(SIDE, [100, 5, 150], [100, 8, 150], [120, 8, 150], [120, 5, 150]); // (a wall, its face toward -z)
  const kerb = cat([bits([4]), bits([4, 5, 8, 9, 12, 13].map((v, i, L) => sg(v - (L[i - 1] ?? 0))))]), line = cat([bits([0, 10, 1, 12]), bits([1000, 4000, 500, 100].map(sg)), bits([500, 0, 500, 0].map(sg)), bits([10500, 0, 10500, 0].map(sg))]);
  return { A, B, hump, kerb, line };
}
// a level square at y with rectangles [kind, x0, x1, z0, z1] (m in it) side by side, packed (tools/test/newroads.js)
export function level(R, y) { const M = sheet(Math.round(y * 100)); for (const [k, x0, x1, z0, z1] of R) M.quad(k, ...up(x0, x1, z0, z1, () => y)); return pack([mesh(M), new Uint8Array(0), new Uint8Array(0), new Uint8Array(0)]); }
const K = async () => { const { instance } = await import('../../src/kernMod.js'), { WASM } = await import('../../vendor/kern/build.js'); return instance('build', WASM); };
const hold = (E, b, near = true) => { const h = new Uint32Array(b.buffer, b.byteOffset, 3), n = near ? h[2] : h[1], p = E.halloc(n) >>> 0; new Uint8Array(E.memory.buffer, p, n).set(b.subarray(0, n)); return E.squarePut(p); };
const index = (E, L) => { let a0 = 1e9, c0 = 1e9, a1 = -1e9, c1 = -1e9; for (const [a, c] of L) { a0 = Math.min(a0, a); c0 = Math.min(c0, c); a1 = Math.max(a1, a); c1 = Math.max(c1, c); } const w = a1 - a0 + 1, h = c1 - c0 + 1, p = E.halloc(w * h) >>> 0, u = new Uint8Array(E.memory.buffer, p, w * h).fill(0); for (const [a, c] of L) u[(c - c0) * w + a - a0] = 1; E.squareIndex(a0, c0, w, h, p); E.hfree(p); };
const ask = (E, P) => { E.areset(); const n = P.length / 3, p = E.aalloc(n * 24) >>> 0, o = E.aalloc(n * 56) >>> 0; new Float64Array(E.memory.buffer, p, n * 3).set(P); E.squareAsk(p, n, o); return new Float64Array(E.memory.buffer, o, n * 7).slice(); };
const ray = (E, v, built = 0) => { E.areset(); const p = E.aalloc(56) >>> 0, o = E.aalloc(40) >>> 0; new Float64Array(E.memory.buffer, p, 7).set(v); return E.squareRay(p, built, o) ? [...new Float64Array(E.memory.buffer, o, 5)] : null; };
const inside = (E, v, deep) => { E.areset(); const p = E.aalloc(24) >>> 0, o = E.aalloc(40) >>> 0; new Float64Array(E.memory.buffer, p, 3).set(v); return E.squareInside(p, deep, o) ? [...new Float64Array(E.memory.buffer, o, 5)] : null; };

export async function runCase(c) {
  const { openSquare } = await import('../../src/squareWork.js'), out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: good ? '' : String(why) });
  if (c.id === 'opened and asked') {
    const { A, B, hump, kerb, line } = town(), z = pack([mesh(A), kerb, line, mesh(B)]), b = openSquare(z, -3, 7, 0, 0), h = new Int32Array(b.buffer, 0, 30), E = await K(), ox = -1200, oz = 2800, close = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
    index(E, [[-3, 7], [-1, 7]]); ok('put where the index has it', hold(E, b));
    const at = (x, z, y = NaN) => ask(E, [x + ox, y, z + oz]), eq = (name, r, y, kind) => ok(name, close(r[0], y) && r[1] === kind, `height ${r[0]} (${y}), kind ${r[1]} (${kind})`);
    eq('bare ground', at(20, 20), 5, G); eq('the road, up its hump', at(190.5, 105), hump(190.5), ROAD); eq('no height: the land under a bridge', at(55, 80), 5, G); eq('on the bridge', at(55, 80, 12.4), 12, DECK); eq('a wheel sunk into the deck is on it', at(55, 80, 11.5), 12, DECK); eq('close under its underside is under it', at(55, 80, 10.8), 5, G); eq('under the bridge', at(55, 80, 6), 5, G); eq('high over it', at(55, 80, 500), 12, DECK);
    eq('over a tunnel', at(305, 50, 5.5), 5, G); eq('down in it', at(305, 50, -3), -4, FLOOR); eq('fallen under everything: the lowest there', at(305, 50, -50), -4, FLOOR); eq('a pond', at(50, 320), 4, WATER);
    { const n = at(190.5, 105), l = Math.hypot(0.05, 1); ok("the hump's slope", close(n[2], -0.05 / l, 1e-6) && close(n[3], 1 / l, 1e-6) && close(n[4], 0), n.slice(2, 5)); }
    ok('roofs: the tunnel’s, the bridge’s, the sky', at(305, 50, -3)[5] === 2 && at(55, 80, 6)[5] === 11 && at(20, 20, 6)[5] === Infinity, [at(305, 50, -3)[5], at(55, 80, 6)[5], at(20, 20, 6)[5]]);
    ok('in a tunnel, and not over it, under a bridge or in the open', E.squareTunnel(305 + ox, 50 + oz, -3) && !E.squareTunnel(305 + ox, 50 + oz, 6) && !E.squareTunnel(55 + ox, 80 + oz, 6) && !E.squareTunnel(20 + ox, 20 + oz, 6));
    ok('the highest thing near', close(at(55, 80)[6], 12), at(55, 80)[6]); ok('off the edge: nothing', at(-5, 20)[1] === -1 && at(20, -5)[1] === -1 && at(410, 20)[1] === -1);
    ok('a square in the index but not in yet: nothing, and still known', at(850, 20)[1] === -1 && E.squareCovers(-1200, 2800, -800, 3200) === 1 && E.squareCovers(-1200, 2800, -799, 3200) === 0 && E.squareTouches(-790, 2800, -401, 3200) === 0 && E.squareTouches(-790, 2800, -399, 3200) === 1);
    { const r = ray(E, [110 + ox, 6, 145 + oz, 0, 0, 1, 20], 1), q = ray(E, [110 + ox, 6, 155 + oz, 0, 0, -1, 20], 1), d = ray(E, [55 + ox, 8, 80 + oz, 0, 1, 0, 20], 1), g = ray(E, [20 + ox, 9, 20 + oz, 0, -1, 0, 20], 0), s = ray(E, [20 + ox, 9, 20 + oz, 0, -1, 0, 20], 1);
      ok('a wall met from its front', r && close(r[0], 5) && close(r[3], -1) && r[4] === SIDE, r); ok('and not from behind', !q, q); ok('a deck met from below', d && close(d[0], 3) && close(d[2], -1) && d[4] === UNDER, d); ok('the ground met from above', g && close(g[0], 4), g); ok('structures only: not the ground', !s, s); }
    { const r = inside(E, [110 + ox, 6, 150.2 + oz], 0.6), q = inside(E, [110 + ox, 6, 149.8 + oz], 0.6), d = inside(E, [55 + ox, 11.3, 80 + oz], 0.6); ok('just behind a wall: pushed out of it', r && close(r[0], 0.2) && close(r[3], -1), r); ok('just in front: not', !q, q); ok('in a deck: pushed out by the nearer face', d && close(d[0], 0.3) && close(d[2], -1), d); }
    const part = [...h.subarray(12, 17)]; ok('drawn in order: soft ground, hard, built; last the water', h[7] === (A.I.length + B.I.length) / 3 && part[1] === 6 && part[2] - part[1] === 8 && part[3] - part[2] === 10 && part[4] - part[3] === 4, part);
    { const P = new DataView(b.buffer), n = h[19], sp = h[28], v = (i, k) => P.getFloat32(sp + i * 16 + k * 4, true); ok('strips: a kerb of 6 corners, two lines of 2', n === 2 * (6 + 2 + 2) && h[20] === 6 * (5 + 1 + 1), [n, h[20]]); const i = 12; ok('a line 10 cm wide, 2 cm over the road', close(Math.abs(v(i, 2) - v(i + 1, 2)), 10) && close(v(i, 1) + h[9], 502) && close(v(i, 0), 1000), [v(i, 0), v(i, 1) + h[9], v(i, 2), v(i + 1, 2)]); }
    { const lowG = openSquare(pack([mesh(sheet(-300).quad(G, ...up(0, 400, 0, 400, () => 0.2))), new Uint8Array(0), new Uint8Array(0), new Uint8Array(0)]), 0, 0, 1, 1), q = new Int32Array(lowG.buffer, 0, 30); ok('a bake with no water: ground at the sea is the sea', q[15] === 0 && q[16] === 2, [...q.subarray(12, 17)]); }
    E.squareOut(-3, 7, 0); ok('out: nothing there', at(20, 20)[1] === -1);
    return out;
  }
  if (c.id === 'index') {
    const { checkIndex, loadSquares } = await import('../../src/squares.js'), good = { v: 2, id: 'x', water: false, dir: 'squares/', n: [0, 0, 1, 0], f: [1, 0, 0, 0], t: [1, 0] }, no = (name, ix) => { let e = null; try { checkIndex(ix); } catch (x) { e = x; } ok(name + ' is refused', e, 'let through'); };
    ok('a good one passes', checkIndex(good) === good); no('another format', { ...good, v: 1 }); no('half a square', { ...good, n: [0, 0, 1] }); no('a word for a number', { ...good, n: [0, 0, 1, 'a'] }); no('a near square with no far one', { ...good, f: [0, 0] }); no('no list', { ...good, f: null }); no('ways where there is no ground', { ...good, t: [2, 0] }); no('no word of ways', { ...good, t: undefined }); no('nothing', null);
    const was = globalThis.fetch, loc = { real: true, id: 'nyc' }, tried = async (f) => { globalThis.fetch = f; try { return await loadSquares(loc); } catch (e) { return e; } finally { globalThis.fetch = was; } }; const G = globalThis.SKY_LAYOUT; globalThis.SKY_LAYOUT = true;
    try {
      ok('one that is missing fails the place', await tried(async () => ({ ok: false, status: 404 })) instanceof Error); ok('one that is no JSON fails the place', await tried(async () => ({ ok: true, json: async () => JSON.parse('<html>') })) instanceof Error);
      const g = await tried(async () => ({ ok: true, json: async () => good })); ok('a good one is loaded', g.index === good && g.dir === 'assets/real/nyc/squares/', g); ok('a place without squares asks for none', await loadSquares({ real: true, id: 'canyon' }) === null);
    } finally { if (G === undefined) delete globalThis.SKY_LAYOUT; else globalThis.SKY_LAYOUT = G; }
    ok('the one in the game', checkIndex(JSON.parse(readFileSync(new URL('../../assets/real/nyc/squares.json', import.meta.url)))).dir === 'squares/'); return out;
  }
  if (c.id === 'streamed') {
    // a strip of 31 x 3 squares of level ground, each at a height of its own; one near file missing, one far file broken, one square lost both ways, one that comes at the second try
    const { Squares } = await import('../../src/squares.js'), { noWorld } = await import('../../src/worldK.js'), L = []; for (let q = -1; q <= 1; q++) for (let a = -15; a <= 15; a++) L.push(a, q);
    const E = noWorld().E, high = (a, q) => 10 + a * 0.5 + q, tried = {}, asked = [], said = [], flat = (a, q, k = G) => { const A = sheet(-300), h = high(a, q); A.quad(k, ...up(0, 400, 0, 400, () => h)); return pack([mesh(A), new Uint8Array(0), new Uint8Array(0), new Uint8Array(0)]); };
    const read = async (url) => { const [, lv, a, q] = /\/([nf])\/(-?\d+)_(-?\d+)\.gz\?v=t$/.exec(url), k = `${lv} ${a} ${q}`; asked.push(k); tried[k] = (tried[k] || 0) + 1; if (k === 'n 1 0' || k === 'n -1 1' || k === 'f -1 1') { const e = new Error('404'); e.gone = true; throw e; } if (k === 'n 0 1' && tried[k] === 1) throw new Error('the line dropped'); if (k === 'f 2 0') return flat(+a, +q).slice(0, 60).buffer; if (k === 'f 3 0') return flat(+a, +q, 23).buffer; return flat(+a, +q).buffer; };
    const err = console.error; console.error = (...m) => said.push(m.join(' '));
    const w = { qName: 'low', ground: null }, Q = new Squares(w, { index: { v: 2, id: 't', water: true, n: L, f: L.slice(), t: [] }, dir: 'x/', read }); w.squares = Q; const st = (a, q) => E.squareState(a, q), bump = [];
    try {
      Q.subs.push((b) => bump.push(b.k)); Q.update(200, 20, 200); ok('not ready before anything came', !Q.ready() && Q.progress() < 1, Q.progress()); await Q.prime(200, 20, 200); await new Promise((r) => setTimeout(r, 1600)); await Q.prime(200, 20, 200); ok('ready once all is in or lost', Q.ready());
      ok('near ones about the camera drawn near', [[0, 0], [-1, 0], [0, -1], [0, 1]].every(([a, q]) => st(a, q) & 8), [st(0, 0), st(-1, 0), st(0, -1), st(0, 1)]); ok('one that failed once is tried again', tried['n 0 1'] === 2 && !Q.lost.some((l) => l.a === 0), tried['n 0 1']);
      ok('far ones beyond drawn far', st(6, 0) & 4 && !(st(6, 0) & 1), st(6, 0)); ok('a missing near file: its far one drawn, and said', st(1, 0) & 4 && st(1, 0) & 16 && said.some((m) => /n\/1_0\.gz/.test(m)), [st(1, 0), said]); ok('it is asked for once', tried['n 1 0'] === 1, tried['n 1 0']);
      ok('broken files are said', said.some((m) => /f\/2_0\.gz/.test(m)) && said.some((m) => /f\/3_0\.gz.*23/.test(m)), said); ok('a square with neither is not drawn', !(st(-1, 1) & 12) && (st(-1, 1) & 48) === 48, st(-1, 1)); ok('as many said as lost', Q.lost.length === said.length && said.length === 5, `${Q.lost.length}, ${said.length}`);
      ok('nothing past the reach asked for', asked.every((k) => Math.abs(+k.split(' ')[1]) <= 9), asked.join()); ok('heights are the squares’', Math.abs(Q.height(300, 300) - high(0, 0)) < 1e-6 && Math.abs(Q.height(2500, 100) - high(6, 0)) < 1e-6 && Q.height(-300, 500) !== Q.height(-300, 500) && Q.height(0, 5000) !== Q.height(0, 5000), [Q.height(300, 300), Q.height(2500, 100), Q.height(-300, 500)]); ok('who listens is told of each', bump.includes('s0,0') && bump.includes('s6,0'));
      // flown along the strip: at no step is what is under it, or within the near reach, without ground; what is far behind is let go
      let bare = [], held = 0; for (let x = 200; x <= 5000; x += 100) { await Q.prime(x, 100, 200); held = Math.max(held, Q.held.size); for (let a = Math.floor((x - 650) / 400); a <= Math.floor((x + 650) / 400); a++) for (let q = -1; q <= 1; q++) if (Math.abs(a) <= 15 && !(a === -1 && q === 1) && !(st(a, q) & 12)) bare.push([x, a, q]); }
      ok('flown along: never bare ground near', !bare.length, bare.slice(0, 5).join(' ')); ok('what is behind is let go', !(st(-8, 0) & 3) && st(12, 0) & 8, [st(-8, 0), st(12, 0)]); ok('no more held than its reach', held <= 19 * 3 + 7 * 3, held) /* (its reach: 3300 m each way far, 1250 near) */;
      const n0 = asked.length; await Q.prime(5000, 100, 200); ok('standing still asks for nothing', asked.length === n0, asked.slice(n0)); { const l0 = E.squareLooked(); for (let k = 0; k < 600; k++) Q.update(5000 + k * 0.01, 100, 200); ok('and looks at no square', E.squareLooked() === l0, E.squareLooked() - l0);
        /* let go, it looks again, and finds what it was */ Q.update(5011, 100, 200); ok('gone on 10 m: it looks, only round itself', E.squareLooked() > l0 && E.squareLooked() - l0 < 31 * 3, E.squareLooked() - l0); } /* what the terrain is cut by, as one number (kern/stream.h print): it tells of every square that comes or goes */ { const { StreamK } = await import('../../src/streamK.js'), sk = new StreamK(500, [{ ix: 40, iz: 40 }], { fine: 900, load: 2500, drop: 4000, ahead: 4 }), print = (a0, a1) => sk.E.stPrint(sk.p, a0 * 400 + 1, 1, a1 * 400 - 1, 399); const all = print(0, 13), here = print(12, 13), none = print(20, 21); ok('the terrain is cut under what is drawn, not elsewhere', here !== 0 && none === 0, [here, none]); await Q.prime(200, 100, 200); const then = print(0, 13); ok('and again when a square comes or goes', print(12, 13) === 0 && print(0, 1) !== 0 && then !== 0 && then !== all, [all, then]); sk.E.stFree(sk.p); }
      await Q.prime(5000, 20000, 200); ok('from high up nothing near is kept', [...Q.held.values()].every((h) => h.far), Q.held.size);
      ok('covers, touches', Q.covers(0, 0, 800, 400) && !Q.covers(0, 0, 800, 900) && Q.touches(0, 0, 800, 900) && !Q.touches(0, 900, 800, 1000));
      Q.dispose(); ok('let go of whole', st(0, 0) === -1 && Q.held.size === 0);
    } finally { console.error = err; if (!Q.gone) Q.dispose(); } return out;
  }
  if (c.id === 'broken files') {
    const { A, B, kerb, line } = town(), g = [mesh(A), kerb, line, mesh(B)], whole = file(g), gz = (b) => new Uint8Array(gzipSync(b)), no = (name, z, want) => { try { openSquare(z, 0, 0, 0, 0); ok(name, false, 'opened'); } catch (e) { ok(name, want.test(e.message), e.message); } };
    { let bad = 0; for (let n = 0; n < whole.length; n += Math.max(1, Math.floor(whole.length / 200))) { try { openSquare(gz(whole.subarray(0, n)), 0, 0, 0, 0); bad++; } catch { /* as it should */ } } ok('cut short anywhere: an error', !bad, `${bad} opened`); }
    no('the packing itself broken', pack(g).subarray(0, 300), /packed file/); no('not a packed file at all (a page saying 404)', new TextEncoder().encode('<!doctype html><p>not here, nor anywhere</p>'), /packed file/);
    { const M = sheet(-300).quad(23, ...up(0, 400, 0, 400, () => 5)); no('a kind there is no line for', pack([mesh(M), new Uint8Array(0), new Uint8Array(0), new Uint8Array(0)]), /does not know \(23\)/); }
    { const M = sheet(-300).quad(G, ...up(0, 400, 0, 400, () => 5)); M.I[4] = 9; no('a corner that is not there', pack([mesh(M), new Uint8Array(0), new Uint8Array(0), new Uint8Array(0)]), /triangles/); }
    no('a kerb along corners that are not there', pack([g[0], cat([bits([0]), bits([sg(5000), 2])]), line, g[3]]), /kerbs or lines/); no('lines without their heights', pack([g[0], kerb, cat([bits([0, 10]), bits([2, 2])]), g[3]]), /kerbs or lines/);
    { const E = await K(), b = openSquare(pack(g), 5, 5, 0, 0); index(E, [[4, 5]]); ok('a square the index has not: not taken', !hold(E, b)); }
    { let threw = 0; let s = 7; const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2654435761) + 12345) >>> 0) / 4294967296); for (let k = 0; k < 400; k++) { const w = whole.slice(); for (let q = 0; q < 3; q++) w[Math.floor(rnd() * w.length)] = Math.floor(rnd() * 256); try { openSquare(gz(w), 0, 0, 0, 0); } catch (e) { threw++; if (/unreachable|out of bounds/.test(e.message)) { ok('spoilt bytes', false, e.message); return out; } } } ok('bytes spoilt at random: opened or refused, never a crash', threw > 50, threw); }
    return out;
  }
  // the baked ones, against another reader: three's meshopt decoder
  const { MeshoptDecoder: M } = await import('../../vendor/addons/meshopt_decoder.module.js'); await M.ready; const E = await K(), F = readdirSync(DIR + c.lv).filter((f) => f.endsWith('.gz')), ix = JSON.parse(readFileSync(existsSync(DIR + 'index.json') ? DIR + 'index.json' : DIR + '../squares.json', 'utf8')); index(E, F.map((f) => f.slice(0, -3).split('_').map(Number)));
  let n = 0, worst = 0, off = 0, kinds = 0, ms = 0, msAsk = 0, bytes = 0, stand = 0; const why = [], hist = {}; let s = 99; const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2654435761) + 12345) >>> 0) / 4294967296);
  for (const f of F) {
    const [a, q] = f.slice(0, -3).split('_').map(Number), z = new Uint8Array(readFileSync(DIR + c.lv + '/' + f)), t0 = performance.now(), b = openSquare(z, a, q, c.lv === 'f', !ix.water); ms += performance.now() - t0; const h = new Uint32Array(b.buffer, 0, 3); bytes += h[1]; stand += h[2]; hold(E, b);
    const u = new Uint8Array(gunzipSync(z)), g = []; for (let o = 0, k = 0; k < 4; k++) { const m = new DataView(u.buffer, u.byteOffset + o).getInt32(0, true); g.push(u.slice(o + 4, o + 4 + m)); o += 4 + m; }
    const P = [], T = []; for (const w of [0, 3]) { if (g[w].length < 20) continue; const [nv, ni, yb, vb, ib] = new Int32Array(g[w].buffer, 0, 5), v = new Uint8Array(nv * 8), i = new Uint8Array(ni * 4); M.decodeVertexBuffer(v, nv, 8, g[w].subarray(20, 20 + vb)); M.decodeIndexBuffer(i, ni, 4, g[w].subarray(20 + vb, 20 + vb + ib)); const V = new Uint16Array(v.buffer), I = new Uint32Array(i.buffer);
      for (let k = 0; k < 60; k++) { const t = Math.floor(rnd() * (ni / 3)) * 3, p = [0, 1, 2].map((e) => { const j = I[t + e] * 4; return [V[j], V[j + 1] + yb, V[j + 2], V[j + 3]]; }), [A, B, C] = p, d = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]); if (d < 200 || A[3] === 11) continue; let r1 = 0.1 + rnd() * 0.4, r2 = 0.1 + rnd() * 0.3; const y = (A[1] * (1 - r1 - r2) + B[1] * r1 + C[1] * r2) / 100; P.push((A[0] * (1 - r1 - r2) + B[0] * r1 + C[0] * r2) / 100 + a * 400, y + 1e-6, (A[2] * (1 - r1 - r2) + B[2] * r1 + C[2] * r2) / 100 + q * 400); T.push(y, A[3]); } }
    const t1 = performance.now(), R = ask(E, P); msAsk += performance.now() - t1; /* (asked from just over the triangle, so nothing over it by more than the step a wheel takes is meant: such a thing answers instead, and is counted) */
    for (let k = 0; k < T.length / 2; k++) { const e = R[k * 7] - T[k * 2]; n++; if (Math.abs(e) > 1e-4) { if (e > 0 && e <= 2.001) off++; else { worst = Math.max(worst, Math.abs(e)); why.push(`${f} at ${P[k * 3].toFixed(2)}, ${P[k * 3 + 2].toFixed(2)}: ${R[k * 7]}, the file ${T[k * 2]} (kind ${T[k * 2 + 1]})`); } } else { if (R[k * 7 + 1] !== T[k * 2 + 1]) kinds++; hist[T[k * 2 + 1]] = (hist[T[k * 2 + 1]] || 0) + 1; } }
    E.squareOut(a, q, c.lv === 'f' ? 1 : 0);
  }
  ok(`${F.length} squares: heights as in the files`, F.length && n && !why.length && off < n * 0.05, `${why.length} of ${n} wrong, worst ${worst} m; ${off} under something else: ${why.slice(0, 3).join('; ')}`); ok('and the kinds', kinds < n / 500, `${kinds} of ${n}`);
  out[0].name += ` (${n} asked, ${off} under a step, by kind ${JSON.stringify(hist)}; opened in ${(ms / F.length).toFixed(2)} ms each, a question ${(msAsk / n * 1000).toFixed(2)} us; ${(bytes / F.length / 1024).toFixed(0)} KB each, ${(stand / F.length / 1024).toFixed(0)} KB to stand on)`;
  return out;
}
