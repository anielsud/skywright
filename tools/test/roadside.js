// Node suite: a place that has let go of its old roads (kern/roadside.h: Bora Bora's).
// (That it is the same place as with them was checked against them as long as the game had both: tag old-roads.)
//   file       a record that is cut short, damaged, of another format or another place's is refused, by name
//   nyc low .. the same of New York's land outside the city (its lamps are the city's kinds)
//   lauterbrunnen low .., canyon low .. the same of the Jungfrau and the Grand Canyon
//   low ..     at every quality: none of the old roads' files is asked for; its street lamps stand on the ground of its squares (where each stands, the bake took from the old roads)
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const nodeSuite = { files: ['kern/roadside.h', 'kern/placeFiles.h', 'kern/placeOpen.h', 'kern/placeStand.h', 'kern/placeTowns.h', 'kern/village.h', 'src/world.js', 'assets/real/*/roadside.bin.gz'], headless: true };
const OLD = /\/(net\.bin\.gz|roads\.bin\.gz|lanes\.bin\.gz|setbacks\.bin\.gz|layout\/)/, OF = { islands: { town: [5699, -3909], squares: 'squares/' }, lauterbrunnen: { town: [260, 1830], squares: 'squares/' }, canyon: { town: [-5600, -10400], squares: 'squares/' }, nyc: { town: [-10200, 7800], squares: 'squares/' } }, dirOf = (p) => fileURLToPath(new URL(`../../assets/real/${p}/`, import.meta.url));
let PLACE = 'islands', DIR = dirOf(PLACE), TOWN = OF[PLACE].town; // (the place in hand)
const at4 = (f) => ['low', 'medium', 'high', 'ultra'].map(f);
export const cases = () => [...(existsSync(dirOf('islands') + 'roadside.bin.gz') ? [{ id: 'file', cost: 2 }, ...at4((id) => ({ id, cost: 8 }))] : []), ...['lauterbrunnen', 'canyon', 'nyc'].flatMap((p) => (existsSync(`${dirOf(p)}roadside.bin.gz`) ? at4((q) => ({ id: `${p} ${q}`, cost: 12 })) : []))];

export async function runCase(c) {
  const { nodeWorld, squaresAt } = await import('./node/world.mjs'), { realData } = await import('../../src/realworld.js'), { LOCATIONS } = await import('../../src/world.js'), out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: good ? '' : String(why) });
  const [Q_, P_] = c.id.split(' ').reverse(); PLACE = P_ || 'islands'; DIR = dirOf(PLACE); TOWN = OF[PLACE].town;
  if (c.id === 'file') return file(ok, out);
  const asked = [], get = globalThis.fetch; globalThis.fetch = (u, o) => { const p = String(u?.url ?? u); if (p.includes(`real/${PLACE}/`)) asked.push(p); return get(u, o); };
  try {
    const had = realData(LOCATIONS[PLACE]); if (had) had.key = ''; /* (whatever the case before left: loaded anew) */ const { world: w } = await nodeWorld(PLACE, Q_); try {
      const old = asked.filter((p) => OLD.test(p)); ok('none of the old roads\' files asked for', asked.some((p) => p.includes('roadside.bin.gz')) && !old.length, old);
      const Q = await squaresAt(w, ...TOWN); ok('squares under it', Q.state(2) > 0, Q.state(2)); let n = 0, off = 0; for (const h of Q.held.values()) if (h.far === 3 && Q.held.has(`0 ${h.a} ${h.c}`) && existsSync(`${DIR}${OF[PLACE].squares}p/${h.a}_${h.c}.gz`)) for (const [x, y, z] of posts(h)) { const up = y + 0.2 - Q.height(x, z); n++; if (Math.abs(up) > 0.01 && !(PLACE !== 'islands' && up > 0 && y + 0.2 - w.groundAt(x, z, y + 1).h < 1.6)) off++; } /* (or at the railing of a bridge) */
      ok('its street lamps stand on the ground of its squares', n > 20 && off <= (PLACE === 'lauterbrunnen' ? 1 : 0), [n, off]); /* (one by a bridge there has always stood 3 m over it) */
    } finally { w.dispose(); }
  } finally { globalThis.fetch = get; }
  return out;
}

// the street lamps in a file of parts (tools/bake/parts.cpp squaresOf): x, y, z
function posts({ a, c }) {
  const P = `${DIR}${OF[PLACE].squares}p/`, N = readFileSync(P + 'names.txt', 'utf8').split('\n'), lamp = (i) => /^(road_lamp|lamp_(cobra|straight|davit))$/.test(N[i]), b = gunzipSync(readFileSync(`${P}${a}_${c}.gz`)), ns = b.readUInt32LE(16), n = b.readUInt32LE(20), at = 28 + ns * 8, is = []; for (let s = 0; s < ns; s++) for (let k = b.readUInt32LE(32 + s * 8); k > 0; k--) is.push(lamp(b.readUInt16LE(28 + s * 8)));
  const col = (q) => { let v = 0; return Array.from({ length: n }, (_, i) => { const w = b[at + q * 2 * n + i] | (b[at + q * 2 * n + n + i] << 8); return (v = (v + ((w >> 1) ^ -(w & 1))) & 65535); }); }, [x, y, z] = [0, 1, 2].map(col);
  return x.map((v, i) => [a * 400 + v / 160, b.readFloatLE(12) + y[i] / 160, c * 400 + z[i] / 160]).filter((_, i) => is[i]);
}

async function file(ok, out) {
  const { loadReal } = await import('../../src/realworld.js'), { LOCATIONS } = await import('../../src/world.js'), whole = readFileSync(DIR + 'roadside.bin.gz'), raw = gunzipSync(whole), n = raw.readUInt32LE(0), head = raw.subarray(4, 4 + n).toString(), body = raw.subarray(4 + n);
  const headed = (f) => { let t = f(head).trimEnd(); while (t.length % 4) t += ' '; const l = Buffer.alloc(4); l.writeUInt32LE(t.length); return gzipSync(Buffer.concat([l, Buffer.from(t), body])); }, get = globalThis.fetch;
  const load = async (b, q) => { globalThis.fetch = (u, o) => (String(u?.url ?? u).includes('roadside.bin.gz') ? Promise.resolve(b ? new Response(b) : new Response('', { status: 404 })) : get(u, o)); try { const D = await loadReal({ ...LOCATIONS[PLACE] }, q, null, { at: null }); return D ? '' : 'none'; } catch (e) { return e.message; } finally { globalThis.fetch = get; } };
  { const D = await loadReal(LOCATIONS[PLACE], 'low'); D.key = ''; } /* (whatever the case before left: loaded anew) */
  for (const [name, b, why] of [['not there', null, /roadside\.bin\.gz: 404/], ['cut short', gzipSync(raw.subarray(0, raw.length - 8)), /cut short/], ['not a file of ours', Buffer.from('nothing'), /damaged/], ['of another format', headed((t) => t.replace('"v":1', '"v":2')), /another format/],
    ['of other roads', headed((t) => t.replace(/"key":"./, '"key":"!')), /made for other data/], ['a count that is not so', headed((t) => t.replace(/"roads":\d/, '"roads":9')), /cut short|damaged/]]) { const s = await load(b, 'low'); ok(`${name}: refused, by name`, why.test(s) && s.includes('roadside.bin.gz'), s); }
  ok('as it is: opened', !(await load(whole, 'low'))); return out;
}
