// The World's final road network, baked (#371): with the layout on, every load used to work the network out from
// roads.bin: twin carriageways narrowed (layout/twins.js), every road graded (roads.js gradeReal), road decks over
// railways (layout/rails.js), tunnels dived under the ground and the decks and headwalls about them (layout/tubes.js).
// That was ~16 s of New York's 33 s World in Node. tools/bake/all.mjs (with the layout's bake, from the same World) writes
// the result to assets/real/<id>/net.bin.gz, committed, keyed by the data and code that make it (netKey); the World
// loads it when the key matches and works it out as before when it doesn't (a stale bake: slower, never wrong).
//
// One code path: a network the World works out goes through encodeNet and decodeNet too (World.buildTerrain), so what a
// load gets from the bake and what it works out are the very same roads (points and the natural ground under them to the
// centimetre, heights to the millimetre): the layout's bake, made from a worked-out World, meets the roads the game loads.
//
// Layout (little-endian): uint32 header length, JSON header { key, v, R, P, J, props, extra, stats }, padded to 4 bytes;
// then (each array padded to 4 bytes)
//   per road: point count, jn count uint32; props index uint32 (header.props: the road's plain values, each distinct set
//     once); flags uint8 (HAS_*: which arrays it has)
//   per point, a column each: x, y, z and terr (the natural ground under it; 0 on a road without) in steps of Q, as
//     each road's second differences (its first point absolute, its second the step from it, the rest the change in
//     step: a road resampled along straight runs is mostly 0s), zigzagged, each int32 column as its 4 byte planes (low
//     bytes first); flags uint8 (1 bridge, 2 span, 4 tube); wet uint8
//   jn: point index, node int32 pairs
//   header.extra: road index -> its other values (gate, to, cutEnds, skew, mouthG, approach)
import * as THREE from 'three';
import { hashBytes } from '../../../../src/layout/setbacks.js';
import { idBytes } from './gunzip.js';

export const NET_V = 1; // (bump with any change to the format)
// what works the network out: its text is part of the key (fetched at load, as the setbacks' code is: layout/setbacks.js)
export const NET_CODE = ['src/netBake.js', 'src/netWork.js', 'src/realworld.js', 'src/roadnet.js', 'src/netGrade.js', 'src/roadgrade.js', 'src/junctions.js', 'src/noise.js', 'src/airportGround.js', 'src/airportKit.js',
  'src/layout/tubes.js', 'src/layout/rails.js', 'src/layout/twins.js', 'src/layout/rules.js', 'src/layout/format.js', 'src/fineGround.js'];
const ARR = ['pts', 'bridge', 'span', 'tube', 'terr', 'wet', 'jn'], EXTRA = ['gate', 'to', 'cutEnds', 'skew', 'mouthG', 'approach'];
const HAS_BRIDGE = 1, HAS_SPAN = 2, HAS_TUBE = 4, HAS_TERR = 8, HAS_WET = 16, HAS_JN = 32;
const Q = [100, 1000, 100, 100]; // (each column's steps per metre: x, z and the natural ground under a point to the centimetre, its height to the millimetre)

// the key: the place's data (dataHash: realworld.js netData), the code's text (NET_CODE's, in order), the stunt sites
// (their cut and pads: found from the data at load, cut out of the network) and the core's size
export const netCode = (texts) => hashBytes(new TextEncoder().encode(texts.join('\u0000')));
export function netKey(dataHash, texts, w) {
  const sp = w.stuntPlan ? JSON.stringify({ cut: w.stuntPlan.cut, pads: w.stuntPlan.pads }) : '';
  return dataHash + '-' + netCode(texts) + '-' + hashBytes(new TextEncoder().encode(sp + '|' + w.half + '|' + NET_V));
}
// the data's part of the key: roads.bin and hi.bin's bytes (gzipped, as fetched; and fine.bin's, the measured ground's
// fine residuals, where meta names it: fineGround.js), meta, the OSM data the network reads (and the mapped structures,
// where meta names them: tools/roads/structures.py)
// and the place's settings (LOCATIONS': as they were when the place was first loaded, locJSON)
const LOC0 = new Map();
export const locJSON = (loc) => LOC0.get(loc.id) ?? (LOC0.set(loc.id, JSON.stringify({ ...loc, img: undefined })), LOC0.get(loc.id));
export function netData(roadsZ, hiZ, meta, osm, loc, fineZ = null, structs = null) { /* (structs: the mapped structures, where meta names them: realworld.js) */
  const t = JSON.stringify([meta, osm?.rails, osm?.bridges]) + locJSON(loc) + (structs ? JSON.stringify(structs) : '');
  return [idBytes(roadsZ), new Uint8Array(hiZ), new TextEncoder().encode(t), ...(fineZ ? [new Uint8Array(fineZ)] : [])].map(hashWide).join('');
}
// a hash of bytes, four of hashBytes' side by side (each of every fourth word: megabytes at each load), then of those
function hashWide(u8) {
  const n = u8.byteLength >> 4, w = (u8.byteOffset & 3) === 0 ? new Int32Array(u8.buffer, u8.byteOffset, n * 4) : new Int32Array(u8.slice(0, n * 16).buffer), P = 0x01000193; let a = 0x811c9dc5 | 0, b = a ^ 1, c = a ^ 2, d = a ^ 3;
  for (let i = 0; i < n * 4; i += 4) { a = Math.imul(a ^ w[i], P); b = Math.imul(b ^ w[i + 1], P); c = Math.imul(c ^ w[i + 2], P); d = Math.imul(d ^ w[i + 3], P); a ^= a >>> 15; b ^= b >>> 15; c ^= c >>> 15; d ^= d >>> 15; }
  return hashBytes(u8.subarray(n * 16), hashBytes32(Int32Array.of(a, b, c, d, u8.byteLength)));
}
const hashBytes32 = (A) => parseInt(hashBytes(new Uint8Array(A.buffer)), 16);
// the bake wanted (with the layout; ?netbake=0 or SKY_NETBAKE=0: worked out at load, for comparisons; the bakes never load it)
export const netBakeWanted = () => globalThis.SKY_NETBAKE ?? !((typeof process !== 'undefined' && process.env?.SKY_NETBAKE === '0') || (typeof location !== 'undefined' && /[?&]netbake=0\b/.test(location.search || '')));

// roads (the World's net.roads) -> Uint8Array. Throws on anything it can't keep exactly (a new kind of value on a road:
// add it here, and bump NET_V)
export function encodeNet(roads, key, stats = {}) {
  const R = roads.length; let P = 0, J = 0;
  const props = [], propIx = new Map(), rp = new Uint32Array(R), extra = {};
  roads.forEach((rd, k) => {
    P += rd.pts.length; J += rd.jn?.length || 0; const o = {};
    for (const [f, v] of Object.entries(rd)) {
      if (ARR.includes(f)) continue;
      if (EXTRA.includes(f)) { if (v == null) continue; (extra[k] ??= {})[f] = v instanceof Map || v instanceof Set ? [...v] : v instanceof THREE.Vector3 ? [v.x, v.y, v.z] : v; continue; }
      if (v === undefined) continue;
      if (!(v === null || typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)))) throw new Error(`netBake: road ${k}'s ${f} isn't a plain value (${v?.constructor?.name ?? typeof v})`);
      o[f] = v;
    }
    const s = JSON.stringify(o); let i = propIx.get(s); if (i === undefined) { i = props.length; props.push(o); propIx.set(s, i); } rp[k] = i;
  });
  const hdr = new TextEncoder().encode(JSON.stringify({ key, v: NET_V, R, P, J, props, extra, stats }));
  const pad = (n) => (4 - (n % 4)) % 4, hl = hdr.length + pad(hdr.length + 4);
  const sizes = [R * 12, R, P * 16, P, P, J * 8], total = 4 + hl + sizes.reduce((a, n) => a + n + pad(n), 0), buf = new ArrayBuffer(total), u8 = new Uint8Array(buf);
  new DataView(buf).setUint32(0, hl, true); u8.set(hdr, 4); u8.fill(32, 4 + hdr.length, 4 + hl);
  let o = 4 + hl; const at = (T, n) => { const a = new T(buf, o, n); o += n * T.BYTES_PER_ELEMENT; o += pad(o); return a; };
  const rs = at(Uint32Array, R * 3), rf = at(Uint8Array, R), planes = at(Uint8Array, P * 16), pf = at(Uint8Array, P), we = at(Uint8Array, P), jj = at(Int32Array, J * 2);
  const col = [new Int32Array(P), new Int32Array(P), new Int32Array(P), new Int32Array(P)];
  let p = 0, j = 0;
  roads.forEach((rd, k) => {
    const n = rd.pts.length; rs[k * 3] = n; rs[k * 3 + 1] = rd.jn?.length || 0; rs[k * 3 + 2] = rp[k];
    rf[k] = (rd.bridge ? HAS_BRIDGE : 0) | (rd.span ? HAS_SPAN : 0) | (rd.tube ? HAS_TUBE : 0) | (rd.terr ? HAS_TERR : 0) | (rd.wet ? HAS_WET : 0) | (rd.jn ? HAS_JN : 0);
    // (an array shorter than the points reads false (0) past its end, as it does today: a baked bridge's span isn't
    // lengthened when a junction's mouth is inserted, roads.js insertMouths; longer can't be kept)
    for (const f of ['bridge', 'span', 'tube', 'terr', 'wet']) if (rd[f] && rd[f].length > n) throw new Error(`netBake: road ${k}'s ${f} has ${rd[f].length} entries for ${n} points`);
    for (let i = 0; i < n; i++) { const q = rd.pts[i]; col[0][p + i] = Math.round(q.x * Q[0]); col[1][p + i] = Math.round(q.y * Q[1]); col[2][p + i] = Math.round(q.z * Q[2]); col[3][p + i] = rd.terr ? Math.round((rd.terr[i] ?? 0) * Q[3]) : 0;
      pf[p + i] = (rd.bridge?.[i] ? 1 : 0) | (rd.span?.[i] ? 2 : 0) | (rd.tube?.[i] ? 4 : 0); if (rd.wet) we[p + i] = rd.wet[i] ?? 0; }
    for (const C of col) for (let r = 0; r < 2; r++) for (let i = n - 1; i > r; i--) C[p + i] -= C[p + i - 1]; // (second differences, in place: from the end)
    p += n;
    for (const [i, nd] of rd.jn || []) { jj[j * 2] = i; jj[j * 2 + 1] = nd; j++; }
  });
  col.forEach((C, c) => { for (let i = 0; i < P; i++) { const z = ((C[i] << 1) ^ (C[i] >> 31)) >>> 0, b = c * 4 * P; planes[b + i] = z & 255; planes[b + P + i] = (z >>> 8) & 255; planes[b + 2 * P + i] = (z >>> 16) & 255; planes[b + 3 * P + i] = z >>> 24; } });
  return u8;
}

export function netHeader(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), hl = dv.getUint32(0, true);
  return JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + hl)));
}

// Uint8Array -> { key, stats, roads } (the World's net.roads: each road with its plain values, then its arrays and extras)
export function decodeNet(u8) {
  const buf = u8.byteOffset ? u8.slice().buffer : u8.buffer, H = netHeader(u8), hl = new DataView(buf).getUint32(0, true), { R, P, J } = H;
  const pad = (n) => (4 - (n % 4)) % 4;
  let o = 4 + hl; const at = (T, n) => { const a = new T(buf, o, n); o += n * T.BYTES_PER_ELEMENT; o += pad(o); return a; };
  const rs = at(Uint32Array, R * 3), rf = at(Uint8Array, R), planes = at(Uint8Array, P * 16), pf = at(Uint8Array, P), we = at(Uint8Array, P), jj = at(Int32Array, J * 2);
  const col = [0, 1, 2, 3].map((c) => { const C = new Int32Array(P), b = c * 4 * P; for (let i = 0; i < P; i++) { const z = planes[b + i] | (planes[b + P + i] << 8) | (planes[b + 2 * P + i] << 16) | (planes[b + 3 * P + i] << 24); C[i] = (z >>> 1) ^ -(z & 1); } return C; });
  const roads = new Array(R); let p = 0, j = 0;
  for (let k = 0; k < R; k++) {
    const n = rs[k * 3], nj = rs[k * 3 + 1], f = rf[k], rd = { pts: new Array(n), ...H.props[rs[k * 3 + 2]] };
    for (const C of col) for (let r = 1; r >= 0; r--) for (let i = r + 1; i < n; i++) C[p + i] += C[p + i - 1]; // (the second differences summed back: from the start)
    const bridge = f & HAS_BRIDGE ? new Array(n) : null, span = f & HAS_SPAN ? new Array(n) : null, tube = f & HAS_TUBE ? new Array(n) : null, terr = f & HAS_TERR ? new Float32Array(n) : null, wet = f & HAS_WET ? new Uint8Array(n) : null;
    for (let i = 0; i < n; i++, p++) {
      rd.pts[i] = new THREE.Vector3(col[0][p] / Q[0], col[1][p] / Q[1], col[2][p] / Q[2]);
      if (bridge) bridge[i] = !!(pf[p] & 1); if (span) span[i] = !!(pf[p] & 2); if (tube) tube[i] = !!(pf[p] & 4);
      if (terr) terr[i] = col[3][p] / Q[3]; if (wet) wet[i] = we[p];
    }
    if (bridge) rd.bridge = bridge; if (span) rd.span = span; if (tube) rd.tube = tube; if (terr) rd.terr = terr; if (wet) rd.wet = wet;
    if (f & HAS_JN) { rd.jn = new Array(nj); for (let q = 0; q < nj; q++, j++) rd.jn[q] = [jj[j * 2], jj[j * 2 + 1]]; }
    const e = H.extra[k];
    if (e) for (const [f2, v] of Object.entries(e)) rd[f2] = f2 === 'skew' || f2 === 'mouthG' ? new Map(v) : f2 === 'approach' ? new Set(v) : f2 === 'to' ? new THREE.Vector3(...v) : v;
    roads[k] = rd;
  }
  return { key: H.key, v: H.v, stats: H.stats, roads };
}
