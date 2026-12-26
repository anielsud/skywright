/* The hangar and the wind tunnel as they are drawn (kern/rooms.h reads it, assets/models/rooms.bin.gz): each one's shapes, one a material (hangar.mjs, tunnel.mjs, which bake.mjs has make
   it), and where things darken the hangar's floor and its lamps hang. Every number four or eight bytes; what one points at is so many bytes from the file's start. */
import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';

const MAGIC = 0x4d4f4f52, KIND = [Float32Array, Uint16Array];
// what they wear, by number (kern/rooms.h HANGAR_, TUNNEL_), and which of the tunnel's shapes hang together
export const HANGAR = ['paint', 'metal', 'clad', 'block', 'door', 'plate', 'wood', 'rubber', 'tarp', 'sign', 'lit', 'glow', 'sky', 'ground', 'apron', 'marks'];
export const TUNNEL = ['floor', 'dark', 'wall', 'steel', 'frame', 'yellow', 'stripe', 'duct', 'blade', 'desk', 'lamp', 'screen', 'led', 'red', 'dial', 'needle'], SETS = ['hangar', 'hall', 'fan', 'dial', 'needle'];
const LISTS = [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]];
// a list's numbers with all their first bytes first, then all their second...; corners: each the step from the one three before (kern/plait.h undoes it: it packs better)
export function plaited(a, step = a instanceof Uint16Array ? 3 : 0) {
  const n = a.length, b = a.BYTES_PER_ELEMENT, s = step ? Uint16Array.from(a, (x, i) => (i < 3 ? x : x - a[i - 3])) : a, u = new Uint8Array(s.buffer, s.byteOffset, s.byteLength), o = new Uint8Array(n * b); for (let k = 0; k < b; k++) for (let i = 0; i < n; i++) o[k * n + i] = u[i * b + k]; return o;
}
const loose = (u, n, kind) => { const T = KIND[kind], b = T.BYTES_PER_ELEMENT, w = new Uint8Array(n * b); for (let k = 0; k < b; k++) for (let i = 0; i < n; i++) w[i * b + k] = u[k * n + i]; const o = new T(w.buffer); if (kind) for (let i = 3; i < n; i++) o[i] += o[i - 3]; return o; };
// L: [set, its shapes by material] each; feet, lamps: the hangar's (hangar.mjs)
export function roomsFile(L, feet, lamps) {
  const arrs = [], forms = [], body = []; const put = (a) => { if (!a) return 0; const kind = KIND.indexOf(a.constructor); if (kind < 0) throw new Error(`rooms: a list of ${a.constructor.name}`); arrs.push([0, a.length, kind]); body.push(plaited(a)); return arrs.length; };
  for (const [set, shapes] of L) for (const [mat, g] of Object.entries(shapes)) { const A = g.attributes, m = (set === 'hangar' ? HANGAR : TUNNEL).indexOf(mat); if (m < 0 || !g.index) throw new Error(`rooms: ${set} ${mat}`); forms.push([SETS.indexOf(set), m, ...LISTS.map(([n]) => put(A[n]?.array)), put(g.index.array), A.position.count, g.index.count]); }
  const HEAD = 40; let at = HEAD; const F = at; at += forms.length * 36; const A = at; at = Math.ceil((at + arrs.length * 12) / 8) * 8; const foot = at; at += feet.length * 48; const lamp = at; at += lamps.length * 16; arrs.forEach((a, i) => { a[0] = at; at += body[i].length; });
  const n = Math.ceil(at / 4) * 4, b = Buffer.alloc(n), put4 = (o, L4) => b.set(new Uint8Array(Int32Array.from(L4).buffer), o), put8 = (o, L8) => b.set(new Uint8Array(Float64Array.from(L8).buffer), o);
  put4(0, [MAGIC, n, arrs.length, A, forms.length, F, feet.length, foot, lamps.length, lamp]); put4(F, forms.flat()); put4(A, arrs.flat()); put8(foot, feet.flat()); put8(lamp, lamps.flat()); body.forEach((d, i) => b.set(d, arrs[i][0])); return b;
}
// the file read back (tests, and what three draws of them there): { mesh: the hangar's by material, tunnel: { hall, fan, dial, needle }, feet, lamps }
export function roomsRead(b = gunzipSync(readFileSync(new URL('../../assets/models/rooms.bin.gz', import.meta.url)))) {
  const u = Uint8Array.from(b), I = new Int32Array(u.buffer, 0, u.length >> 2), [, , , A, nf, F, nFoot, foot, nLamp, lamp] = I, list = (k) => { const [at, n, kind] = I.subarray(A / 4 + (k - 1) * 3); return loose(u.subarray(at), n, kind); }, D = (at, n, w) => Array.from({ length: n }, (_, i) => [...new Float64Array(u.buffer, at + i * w * 8, w)]), sets = Object.fromEntries(SETS.map((s) => [s, {}]));
  for (let k = 0; k < nf; k++) { const f = I.subarray(F / 4 + k * 9), g = new THREE.BufferGeometry(); LISTS.forEach(([n, w], i) => { if (f[2 + i]) g.setAttribute(n, new THREE.BufferAttribute(list(f[2 + i]), w)); }); g.setIndex(new THREE.BufferAttribute(list(f[6]), 1)); sets[SETS[f[0]]][(f[0] ? TUNNEL : HANGAR)[f[1]]] = g; }
  const { hangar, ...tunnel } = sets; return { mesh: hangar, tunnel, feet: D(foot, nFoot, 6), lamps: D(lamp, nLamp, 2) };
}
