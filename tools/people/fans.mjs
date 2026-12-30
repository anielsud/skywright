// The spectators in the parks' stands (kern/sited.h): the same human body as the people about town (crowd.mjs), thinned to three levels, and one movement of it that goes round: sat with their hands on their
// knees, clapping, up on their feet with both arms in the air, down again. Everybody has the same one; each is somewhere else in it and at a pace of their own (tools/models/parks/kit.mjs), so a stand is never still.
// Kept with the parks in assets/models/places.bin.gz (tools/models/bake.mjs):
//   { frames, levels: [{ verts, tris, index, mat (0 skin, 1 shirt, 2 trousers, 3 shoes, 4 hair), pos (int16, 1/16384 of a person's height, kept as the uint16 of the same bits), nor (int8) }] }, each number of a corner through all the frames, then the next (it packs)
// Model frame: 1 tall, facing +z; the bench's middle is at z = 0, their feet at y = 0, in front of it.
import * as THREE from 'three';
import { figures } from './crowd.mjs';
import { MeshoptSimplifier as S } from '../../vendor/addons/meshopt_simplifier.module.js';
await S.ready; S.useExperimentalFeatures = true;

export const FRAMES = 64, SECONDS = 16; // (four frames a second, one run into the next)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, span = (a, b, c, d, t) => smooth(a, b, t) * (1 - smooth(c, d, t)), mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
// a moment of it: t seconds in. The arms in the rig's frame: x to the right, y up, -z ahead, the left's mirrored
const KNEES = [[0.12, -0.95, -0.35], [0.05, -0.25, -1]], APART = [[0.3, -0.7, -0.65], [-0.05, 0.4, -0.9]], SHUT = [[0.12, -0.72, -0.68], [-0.5, 0.4, -0.78]], UP = [[0.5, 0.8, -0.25], [0.05, 1, -0.05]];
function moment(t) {
  const up = span(7.4, 8.2, 13, 14.2, t), clap = span(2.8, 3.4, 6.8, 7.4, t) + span(12, 12.6, 14.6, 15.2, t), arms = span(7.7, 8.4, 11.6, 12.2, t), beat = 0.5 + 0.5 * Math.cos(t * Math.PI * 2), wave = Math.sin(t * Math.PI * 1.5);
  const of = (side) => { const hands = [0, 1].map((k) => mix(APART[k], SHUT[k], beat)), high = [UP[0], [UP[1][0] + 0.45 * wave * side, UP[1][1], UP[1][2]]]; return [0, 1].flatMap((k) => { const d = mix(mix(KNEES[k], hands[k], Math.min(1, clap)), high[k], arms); return [d[0] * side, d[1], d[2]]; }); };
  return { sit: 1 - up, hop: arms * 0.035 * Math.max(0, Math.sin(t * Math.PI * 3)), up, arms: [...of(1), ...of(-1)] };
}
// thinned with an eye to what is worn: where two cloths meet stays a clean line (each cloth's triangles are a surface of their own there)
const LODS = [{ name: 'near', tris: 900 }, { name: 'far', tris: 240 }, { name: 'speck', tris: 48 }];
function thin(rest, toModel, mat) {
  const n = rest.pos.length / 3, v = new THREE.Vector3(), P = new Float32Array(n * 3); for (let i = 0; i < n; i++) toModel(rest.pos, i, v).toArray(P, i * 3); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(Uint32Array.from(rest.index), 1)); g.computeVertexNormals(); const N = g.attributes.normal.array;
  const A = new Float32Array(n * 8); for (let i = 0; i < n; i++) { A.set(N.subarray(i * 3, i * 3 + 3), i * 8); A[i * 8 + 3 + mat[i]] = 1; }
  return LODS.map((L) => { const w = L.tris > 100 ? 0.12 : 0.03, [X] = S.simplifyWithAttributes(Uint32Array.from(rest.index), P, 3, A, 8, [0.01, 0.01, 0.01, w, w, w, w, w], null, L.tris * 3, 1, ['Permissive', 'Prune']), used = new Map(), verts = [], index = Uint16Array.from(X, (i) => { if (!used.has(i)) { used.set(i, verts.length); verts.push(i); } return used.get(i); }); return { name: L.name, verts, index }; });
}
export function bakeFans() {
  const { who, H, toModel, levels, mat } = figures(LODS, thin), v = new THREE.Vector3(), poses = [];
  for (let f = 0; f < FRAMES; f++) { const m = moment((f * SECONDS) / FRAMES); who.cheer(m.sit, m.arms); poses.push({ ...m, pos: who.bare().pos }); }
  return { frames: FRAMES, seconds: SECONDS, levels: levels.map((L) => {
    // (a triangle is all of one cloth, what most of its corners wear: a corner that two cloths meet at is there twice)
    const at = new Map(), from = [], wear = [], index = Uint16Array.from(L.index, (i, k) => { const t = k - (k % 3), m = [0, 1, 2].map((q) => mat[L.verts[L.index[t + q]]]), w = m[1] === m[2] ? m[1] : m[0], key = i * 8 + w; if (!at.has(key)) { at.set(key, from.length); from.push(i); wear.push(w); } return at.get(key); });
    const n = L.verts.length, nv = from.length, pos = new Int16Array(FRAMES * nv * 3), nor = new Int8Array(FRAMES * nv * 3);
    poses.forEach((p, f) => {
      const g = new THREE.BufferGeometry(), P = new Float32Array(n * 3); L.verts.forEach((src, j) => { toModel(p.pos, src, v); v.y += p.hop; v.z += 0.2 * p.up; v.toArray(P, j * 3); });
      g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(L.index, 1)); g.computeVertexNormals(); const N = g.attributes.normal.array; from.forEach((i, j) => { for (let e = 0; e < 3; e++) { pos[(j * 3 + e) * FRAMES + f] = Math.round(P[i * 3 + e] * 16384); nor[(j * 3 + e) * FRAMES + f] = Math.round(N[i * 3 + e] * 127); } });
    });
    return { verts: nv, tris: index.length / 3, index, mat: Uint8Array.from(wear), pos: new Uint16Array(pos.buffer), nor };
  }) };
}
