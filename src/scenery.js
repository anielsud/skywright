// A vehicle that's scenery (parked, moored, flying circuits by itself): built by the works like any other (built.js), its lists copied out in one piece, a mesh
// a paint, and the vehicle let go.
import * as THREE from 'three';
import { Built, SOLO } from './built.js';
import { prism, tone } from './farLod.js';

// detail: its parts'; err: how far its surface may move to save triangles; spins: its props turn: { hub: a group a prop, turned about its own z, disc and all };
// far: its stand-in from afar too, of parts at least so many metres across (farLod.js)
// -> { group: its meshes, in its own space, hubs, box, far: faces, lamps: what lamps(built) makes of it }
export function* sceneryGen(design, { detail = 1, err = 0, spins = false, far = 0, lamps = null } = {}) {
  const B = yield* Built.slowly(design, { detail, crew: false, lit: false, full: false, quick: true, err, lump: spins ? 2 : 1 });
  try {
    const { group, hubs } = B.pieces(), out = { group, hubs, box: B.box }; yield;
    if (far) { out.far = standInOf(B, far); yield; } if (lamps) out.lamps = lamps(B); return out;
  } finally { B.end(); }
}
export const scenery = (design, how) => { const g = sceneryGen(design, how); for (;;) { const r = g.next(); if (r.done) return r.value; } };

// each part as a prism (farLod.js) in the colour of its surface
function standInOf(B, minSize) {
  const { n, p, how, node } = B.shop.soup(B.V), area = new Map(), pts = Array.from({ length: B.tops.length }, () => []), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), faces = [];
  for (let t = 0; t < n; t++) { const q = t * 9, L = pts[B.parts[node[t]]]; if (!L) continue; /* (what joins parts: no part of its own) */ for (let k = 0; k < 9; k++) L.push(p[q + k]); if (how[t] & 2) continue; a.set(p[q], p[q + 1], p[q + 2]); b.set(p[q + 3], p[q + 4], p[q + 5]).sub(a); c.set(p[q + 6], p[q + 7], p[q + 8]).sub(a); area.set(node[t], (area.get(node[t]) || 0) + b.cross(c).length() / 2); }
  const N = B.nodes(), sums = pts.map(() => [0, 0, 0, 0]); for (const [k, s] of area) { const mat = B.material(N.paint(k)); if (!mat?.color || mat.transparent) continue; const T = tone(mat), S = sums[B.parts[k]]; for (let i = 0; i < 3; i++) S[i] += T[i] * s; S[3] += s; }
  pts.forEach((L, k) => {
    const S = sums[k]; if (!L.length || !(S[3] > 0) || B.tops[k] < 0) return; const M = N.at(B.tops[k]), I = M.clone().invert(), step = Math.max(1, Math.floor(L.length / 3 / 6000)), P = []; // (in the part's own space)
    for (let i = 0; i < L.length; i += 3 * step) { a.set(L[i], L[i + 1], L[i + 2]).applyMatrix4(I); P.push(a.x, a.y, a.z); } prism(P, new THREE.Color(S[0] / S[3], S[1] / S[3], S[2] / S[3]).getHex(), M, minSize, faces);
  }); return faces;
}
