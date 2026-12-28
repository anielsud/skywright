// Node suite: a place that has let go of its old roads (kern/roadside.h; made by tools/bake/roadside.mjs: Bora Bora's) is the place it was with them.
//   file       a record that is cut short, damaged, of another format or another place's is refused, by name
//   nyc low .. the same of New York, of whose old roads only the land round the city was left something: its open ground's levels too; its people on foot, with no layout to walk on
//   lauterbrunnen low .. the same of the Jungfrau, with its railways (at Low its start may be up to 5 m along the same street: the bake keeps the finer qualities')
//   canyon low .. the same of the Grand Canyon, with the stunt park's track
//   low ..     at every quality, the World as the game makes it beside one made of the old files: not one of those is asked for; the same terrain grids to the bit, the same houses, launch pad, plazas and
//              start on the road; on its squares the same trees; and its lamps on their ground (where each stands, the bake takes from the old roads)
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const nodeSuite = { files: ['kern/roadside.h', 'kern/placeFiles.h', 'kern/placeOpen.h', 'kern/placeStand.h', 'kern/placeTowns.h', 'kern/village.h', 'src/world.js', 'src/landStart.js', 'tools/bake/roadside.mjs'], headless: true };
const OLD = /\/(net\.bin\.gz|roads\.bin\.gz|lanes\.bin\.gz|setbacks\.bin\.gz|layout\/)/, OF = { islands: { town: [5699, -3909], squares: 'squares/' }, lauterbrunnen: { town: [260, 1830], squares: 'squares/' }, canyon: { town: [-5600, -10400], squares: 'squares/' }, nyc: { town: [-10200, 7800], squares: 'round/' } }, dirOf = (p) => fileURLToPath(new URL(`../../assets/real/${p}/`, import.meta.url));
let PLACE = 'islands', DIR = dirOf(PLACE), TOWN = OF[PLACE].town; // (the place in hand)
const at4 = (f) => ['low', 'medium', 'high', 'ultra'].map(f);
export const cases = () => [...(existsSync(dirOf('islands') + 'roadside.bin.gz') ? [{ id: 'file', cost: 2 }, ...at4((id) => ({ id, cost: 8 }))] : []), ...['lauterbrunnen', 'canyon', 'nyc'].flatMap((p) => (existsSync(`${dirOf(p)}roadside.bin.gz`) ? at4((q) => ({ id: `${p} ${q}`, cost: 12 })) : []))];

export async function runCase(c) {
  const { nodeWorld, squaresAt } = await import('./node/world.mjs'), { WorldK } = await import('../../src/worldK.js'), { roadStart } = await import('../../src/landStart.js'), { realData } = await import('../../src/realworld.js'), { LOCATIONS } = await import('../../src/world.js'), out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: good ? '' : String(why) });
  const [Q_, P_] = c.id.split(' ').reverse(); PLACE = P_ || 'islands'; DIR = dirOf(PLACE); TOWN = OF[PLACE].town; const city = PLACE === 'nyc';
  if (c.id === 'file') return file(ok, out);
  const asked = [], get = globalThis.fetch; let A, B; globalThis.fetch = (u, o) => { const p = String(u?.url ?? u); if (p.includes(`real/${PLACE}/`)) asked.push(p); return get(u, o); };
  // what stands there, by number; then, the squares round the town in, the trees over them
  const seen = async (w) => {
    const S = w.building.is, b = w.building, f = (p, n) => b.view(Float32Array, p, n).slice(), V = w.towns.grid, s = roadStart(w), W = WorldK.of(w).E; if (!city) V.all(); const n = city ? 0 : W.vlCount(V.v, 0), o = { squares: !!w.squares, H: f(S._H, (S.N + 1) ** 2), Hh: f(S._Hh, (S.R + 1) ** 2), houses: city ? null : new Float32Array(W.memory.buffer, W.vlRecs(V.v) >>> 0, n * 40).slice(), ...(city ? { open: f(S._cityL, (S.dR + 1) ** 2), street: f(S._cityT, (S.dR + 1) ** 2) } : {}), start: [s.pos.x, s.pos.z, s.heading, s.lane, s.dist], pad: [w.pad.x, w.pad.z, w.pad.yaw, w.pad.top], plazas: w.net.areas.map((a) => [a.cls, a.surf, ...a.ring]) };
    const Q = await squaresAt(w, ...TOWN), at = W.halloc(64) >>> 0; o.held = Q.state(2); o.trees = []; for (let j = -2; j < 3; j++) for (let i = -2; i < 3; i++) { const m = W.woodsMake(Math.floor(TOWN[0] / 275) + i, Math.floor(TOWN[1] / 275) + j, 0, 1, 0, 0, 0, 0, 0, at); o.trees.push(m); if (m > 0) { const [p] = new Uint32Array(W.memory.buffer, at, 1); o.trees.push(...new Float32Array(W.memory.buffer, p, Math.min(m, 4000))); } } W.hfree(at);
    if (w.aside) { let n = 0, off = 0; for (const h of Q.held.values()) if (h.far === 3 && Q.held.has(`0 ${h.a} ${h.c}`) && existsSync(`${DIR}${OF[PLACE].squares}p/${h.a}_${h.c}.gz`)) for (const [x, y, z] of posts(h)) { const up = y + 0.2 - Q.height(x, z); n++; if (Math.abs(up) > 0.01 && !(PLACE !== 'islands' && up > 0 && y + 0.2 - w.groundAt(x, z, y + 1).h < 1.6)) off++; } /* (or at the railing of a bridge) */ ok('its street lamps stand on the ground of its squares', n > 20 && off <= (PLACE === 'lauterbrunnen' ? 1 : 0), [n, off]); /* (one by a bridge there has always stood 3 m over it) */ }
    return o;
  };
  try {
    { const had = realData(LOCATIONS[PLACE]); if (had) had.key = ''; /* (whatever the case before left: loaded anew) */ const { world: w } = await nodeWorld(PLACE, Q_, { squares: true }); try { ok('made without its old roads', w.aside && !w.layout && !w.net.roads.length && !w.roadGroup, [w.aside, !!w.layout, w.net.roads.length]); A = await seen(w);
      const old = asked.filter((p) => OLD.test(p)); ok('none of them asked for', asked.some((p) => p.includes('roadside.bin.gz')) && !old.length, old);
      asked.length = 0; const { world: v } = await nodeWorld(PLACE, Q_, { squares: true, old: true }); try { B = await seen(v); ok('and the other of them', !v.aside && v.net.roads.length > 0 && asked.some((p) => OLD.test(p))); } finally { v.dispose(); } } finally { w.dispose(); } }
    const same = (k) => { const a = A[k], b = B[k]; let n = 0, first = -1; if (a.length !== b.length) return ok(`the same ${k}`, false, `${a.length}, not ${b.length}`); for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i]) && JSON.stringify(a[i]) !== JSON.stringify(b[i])) { n++; if (first < 0) first = i; } ok(`the same ${k}`, a.length && !n, `${n} of ${a.length}, the first ${first}: ${a[first]}, not ${b[first]}`); };
    for (const k of ['H', 'Hh', ...(city ? ['open', 'street'] : ['houses']), 'start', 'pad', 'plazas', 'trees']) if (k === 'start' && c.id === 'lauterbrunnen low') { const [a, b] = [A, B].map((q) => q.start.flat(9).filter(Number.isFinite)); ok('a start on the same street, within 5 m', Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 5, [a, b]); } else if (k === 'plazas' && PLACE === 'canyon') ok('no plazas, as before', !A.plazas.length && !B.plazas.length, [A.plazas.length, B.plazas.length]); else same(k); ok('squares under both', A.held > 0 && (PLACE === 'lauterbrunnen' ? B.held > 0 : A.held === B.held), [A.held, B.held]); /* (there more are on their way as this is asked) */
  } finally { globalThis.fetch = get; }
  return out;
}

// the street lamps in a file of parts (tools/bake/parts.cpp squaresOf): x, y, z
function posts({ a, c }) {
  const P = `${DIR}${OF[PLACE].squares}p/`, lamp = readFileSync(P + 'names.txt', 'utf8').split('\n').indexOf('road_lamp'), b = gunzipSync(readFileSync(`${P}${a}_${c}.gz`)), ns = b.readUInt32LE(16), n = b.readUInt32LE(20), at = 28 + ns * 8, is = []; for (let s = 0; s < ns; s++) for (let k = b.readUInt32LE(32 + s * 8); k > 0; k--) is.push(b.readUInt16LE(28 + s * 8) === lamp);
  const col = (q) => { let v = 0; return Array.from({ length: n }, (_, i) => { const w = b[at + q * 2 * n + i] | (b[at + q * 2 * n + n + i] << 8); return (v = (v + ((w >> 1) ^ -(w & 1))) & 65535); }); }, [x, y, z] = [0, 1, 2].map(col);
  return x.map((v, i) => [a * 400 + v / 160, b.readFloatLE(12) + y[i] / 160, c * 400 + z[i] / 160]).filter((_, i) => is[i]);
}

async function file(ok, out) {
  const { loadReal } = await import('../../src/realworld.js'), { LOCATIONS } = await import('../../src/world.js'), whole = readFileSync(DIR + 'roadside.bin.gz'), raw = gunzipSync(whole), n = raw.readUInt32LE(0), head = raw.subarray(4, 4 + n).toString(), body = raw.subarray(4 + n);
  const headed = (f) => { let t = f(head).trimEnd(); while (t.length % 4) t += ' '; const l = Buffer.alloc(4); l.writeUInt32LE(t.length); return gzipSync(Buffer.concat([l, Buffer.from(t), body])); }, get = globalThis.fetch;
  const load = async (b, q) => { globalThis.fetch = (u, o) => (String(u?.url ?? u).includes('roadside.bin.gz') ? Promise.resolve(b ? new Response(b) : new Response('', { status: 404 })) : get(u, o)); try { const D = await loadReal({ ...LOCATIONS[PLACE] }, q, null, { at: null }); return D.E.poSide(D.p) ? '' : 'let through without it'; } catch (e) { return e.message; } finally { globalThis.fetch = get; } };
  { const D = await loadReal(LOCATIONS[PLACE], 'low'); D.key = ''; } /* (whatever the case before left: loaded anew) */
  for (const [name, b, why] of [['not there', null, /roadside\.bin\.gz: 404/], ['cut short', gzipSync(raw.subarray(0, raw.length - 8)), /cut short/], ['not a file of ours', Buffer.from('nothing'), /damaged/], ['of another format', headed((t) => t.replace('"v":1', '"v":2')), /another format/],
    ['of other roads', headed((t) => t.replace(/"key":"./, '"key":"!')), /made for other data/], ['a count that is not so', headed((t) => t.replace(/"roads":\d/, '"roads":9')), /cut short|damaged/]]) { const s = await load(b, 'low'); ok(`${name}: refused, by name`, why.test(s) && s.includes('roadside.bin.gz'), s); }
  ok('as it is: opened', !(await load(whole, 'low'))); return out;
}
