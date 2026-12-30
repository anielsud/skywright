// The Unisphere in Flushing Meadows (1964): the earth in steel, 37 m across and 43 m to its top: a grid of its meridians and parallels every ten degrees, the lands on it as plates, three rings for the first flights round it, on three legs in a round
// pool 94 m across. Its axis leans 23.5 degrees to the north, the Atlantic looks east (as photographed with the museum behind it). The coasts are Natural Earth's (public domain, 1:110m: land.json, longitudes and latitudes in turn).
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Part, V, solid } from './kit.mjs';
const LAND = JSON.parse(readFileSync(new URL('./land.json', import.meta.url))), R = 18.3, MID = 24.6, NORTH = (32 * Math.PI) / 180, LEAN = (23.5 * Math.PI) / 180, FACES = -25;
const east = V(Math.cos(NORTH), 0, -Math.sin(NORTH)), north = V(-Math.sin(NORTH), 0, -Math.cos(NORTH)), axis = V(0, Math.cos(LEAN), 0).addScaledVector(north, Math.sin(LEAN)), side = axis.clone().cross(east);
const rad = Math.PI / 180, on = (lon, lat, r = R) => { const a = (lon - FACES) * rad, b = lat * rad; return V(0, MID, 0).addScaledVector(axis, Math.sin(b) * r).addScaledVector(east, Math.cos(b) * Math.cos(a) * r).addScaledVector(side, Math.cos(b) * Math.sin(a) * r); };
const STEEL = 0x8f9aa2, PLATE = [0xc3cad0, 0xb7bfc6, 0xced4d9, 0xbcc4ca];
// the part of a polygon on one side of a line (axis k, at v; s: 1 what is over it)
const cut = (P, k, v, s) => { const o = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], ia = (a[k] - v) * s >= 0, ib = (b[k] - v) * s >= 0; if (ia) o.push(a); if (ia !== ib) { const t = (v - a[k]) / (b[k] - a[k]); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } return o; };
// (thin: a corner this many degrees or less from the one before is left out)
function lands(step, near, far, thin = 0) {
  const P = new Part('BRIGHT', near, far), lift = R + 0.16; let n = 0;
  for (const flat of LAND) {
    const L = []; for (let k = 0; k < flat.length; k += 2) { const q = L[L.length - 1]; if (!thin || !q || Math.hypot(flat[k] - q[0], flat[k + 1] - q[1]) > thin) L.push([flat[k], flat[k + 1]]); } if (L.length < 4) continue; const lo = (k) => Math.floor(Math.min(...L.map((p) => p[k])) / step) * step, hi = (k) => Math.max(...L.map((p) => p[k]));
    for (let x = lo(0); x < hi(0); x += step) { const strip = cut(cut(L, 0, x, 1), 0, x + step, -1); if (strip.length < 3) continue; for (let y = Math.max(-88, lo(1)); y < hi(1); y += step) {
      const C = cut(cut(strip, 1, y, 1), 1, y + step, -1); if (C.length < 3) continue; const c = PLATE[(Math.imul(++n, 2654435761) >>> 8) & 3];
      for (const T of THREE.ShapeUtils.triangulateShape(C.map((p) => new THREE.Vector2(...p)), [])) { const [a, b, d] = T.map((k) => C[k]); if (Math.abs((b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1])) < 0.05) continue; const q = [a, b, d].map((p) => on(p[0], p[1], lift)), m = q.map((p) => p.clone().sub(V(0, MID, 0)).normalize()), out = q[1].clone().sub(q[0]).cross(q[2].clone().sub(q[0])).dot(m[0]) > 0; if (out) P.tri(...q, c, ...m, true); else P.tri(q[0], q[2], q[1], c, m[0], m[2], m[1], true); } } }
  } return P;
}
function grid(deg, w, near, far) {
  const P = new Part('BRIGHT', near, far), turn = Math.max(deg, 10); for (let lon = 0; lon < 360; lon += deg) for (let lat = -80; lat < 80; lat += 10) P.rod(on(lon, lat), on(lon, lat + 10), w, STEEL, w); for (let lat = -80; lat <= 80; lat += deg) for (let lon = 0; lon < 360; lon += turn) P.rod(on(lon, lat), on(lon + turn, lat), w, STEEL, w); return P;
}
// the rings: how each leans (about which way, how far), and the wires that hold them
function rings(w, n, wires, near, far) {
  const P = new Part('BRIGHT', near, far); for (const [lon, lean, r] of [[20, 12, 22.4], [100, 50, 22], [215, 28, 22.8]]) {
    const N = axis.clone().applyAxisAngle(east.clone().applyAxisAngle(axis, lon * rad), lean * rad), a = N.clone().cross(east).normalize(), b = N.clone().cross(a), at = (t, q) => V(0, MID, 0).addScaledVector(a, Math.cos(t) * q).addScaledVector(b, Math.sin(t) * q);
    P.line(Array.from({ length: n }, (_, i) => at((i / n) * Math.PI * 2, r)), w, 0xdfe5ea, w, true); for (let i = 0; i < wires; i++) { const t = ((i + 0.5) / wires) * Math.PI * 2; P.rod(at(t, R), at(t, r), 0.05, STEEL); }
  } return P;
}
function base() {
  const P = new Part('PAINT'), DARK = 0x3a4046; for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + 0.4, at = (r, y) => V(Math.cos(a) * r, y, Math.sin(a) * r); const L = [[1, 0], [2.6, 2.2], [5.2, 4.8], [8.4, 7.6]]; for (let i = 0; i < 3; i++) P.rod(at(...L[i]), at(...L[i + 1]), 2 - i * 0.35, DARK, 2 - i * 0.35); }
  P.lathe(0, 0, [[4.4, -0.5], [3.6, 0.9], [0, 1.1]], 24, DARK); P.lathe(0, 0, [[9.2, 7.3], [8.8, 7.9]], 32, DARK);
  /* the pool: its rim, the water, the ring of fountain heads */
  P.lathe(0, 0, [[48.4, -1.5], [48.4, 1.15], [47.2, 1.15], [47.2, 0.6]], 72, 0xb9b4a8); P.lathe(0, 0, [[47.2, 0.7], [0, 0.7]], 72, 0x2f6d86); for (let k = 0; k < 48; k++) { const a = (k / 48) * Math.PI * 2; P.rod(V(Math.cos(a) * 34, 0.5, Math.sin(a) * 34), V(Math.cos(a) * 34, 1.3, Math.sin(a) * 34), 0.45, 0x5a6268); } return P;
}
export default function globe() {
  const solids = []; for (let k = 0; k < 7; k++) { const y0 = -R + (k * 2 * R) / 7, y1 = y0 + (2 * R) / 7, m = y0 <= 0 && y1 >= 0 ? 0 : Math.min(Math.abs(y0), Math.abs(y1)), r = Math.sqrt(R * R - m * m) * 0.9; for (const t of [0, Math.PI / 4]) solids.push(solid(0, 0, Math.cos(t), Math.sin(t), r, r * (t ? 0.9 : 1), MID + y0, MID + y1)); } solids.push(solid(0, 0, 1, 0, 4.5, 4.5, -1, MID - R + 1));
  return { parts: [lands(10, 0, 1500), lands(20, 1500, 0, 5), grid(10, 0.24, 0, 350), grid(20, 0.55, 350, 1500), grid(30, 1.4, 1500, 0), rings(0.2, 72, 10, 0, 350), rings(0.5, 40, 0, 350, 1500), rings(1.2, 24, 0, 1500, 0), base()].map((p) => p.model()), solids };
}
