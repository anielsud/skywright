#!/usr/bin/env node
// The people about town (crowd.js, #625): the same human body the crew wear (MakeHuman base mesh, kern/folk/body.h), simplified
// to two levels of detail, and its walk, standing and sitting poses baked as vertex positions (a vertex animation
// texture), so hundreds of people animate on the GPU from one draw each level, with no skeleton per person.
//
//   node --import ./tools/test/node/setup.mjs tools/people/crowd.mjs [--report]   -> assets/people/crowd.json + crowd.bin
//
// The poses are the crew rig's own on foot (kern/folk/rig.h walk: the motion-capture walk; standing still; sitting),
// posed onto the body (kern/folk/body.h poseOn) exactly as a crew figure is, but the body alone: no clothes, helmets or hair
// shells. Each vertex instead gets what it's dressed in (aMat: 0 skin, 1 shirt, 2 trousers, 3 shoes, 4 hair) from where
// it is on the body, and each person's colours fill those in (crowd.js iD).
// Model frame (as crowd.js's figures were): 1 tall, feet on y = 0, facing +z.
// Per level: its own vertices (the ones its triangles use), their aMat, the index; per frame, each vertex's position
// and normal (the normal from that level's own triangles in that pose), as half floats.
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { Crew } from '../../src/crew.js';
import { simplifyGeometry } from '../../src/meshSimplify.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url)), report = process.argv.includes('--report');
// the crew's body, standing, thinned to so many triangles each of LODS: { who, posed, H (how tall), toModel (a point of a pose, in the model frame), levels: { name, verts (which of the body's), index, err }, mat (what each of the body's wears), rest }
export function figures(LODS, thin = null) {

const who = Crew.of('light', 'none', { stand: true, seed: 0, over: { head: 'bare', glasses: false } }), HEAD = 2; // (the head's bone)
const PARTS = ['hips', '', 'spine', '', 'head', '', 'uArmR', 'uArmL', 'fArmR', 'fArmL', 'handR', 'handL', 'thighR', 'thighL', 'shinR', 'shinL', 'footR', 'footL']; // (kern/folk/body.h S_)
const ANKLE = -who.floorY - (who.legs[0] + who.legs[1]) * 0.995; // (how high the ankle is over the sole: kern/folk/rig.h standUp)
const posed = (s) => { who.walk(s); return who.bare(); }, rest = posed({ phase: 0, speed: 0 }), n = rest.pos.length / 3;
// the model frame: feet on y = 0 (the floor in rig space), 1 tall, facing +z (the rig faces -z)
let top = -Infinity; for (let i = 0; i < n; i++) top = Math.max(top, rest.pos[i * 3 + 1]);
const floor = who.floorY, H = top - floor;
const toModel = (P, i, out) => out.set(-P[i * 3] / H, (P[i * 3 + 1] - floor) / H, -P[i * 3 + 2] / H);

// what each vertex wears, from where it is on the body (rest pose)
who.walk({ phase: 0, speed: 0 }); const b = who.bones, headM = new THREE.Matrix4().compose(new THREE.Vector3(...b.slice(HEAD * 3, HEAD * 3 + 3)), new THREE.Quaternion(...b.slice(54 + HEAD * 4, 58 + HEAD * 4)), new THREE.Vector3(1, 1, 1)).invert(), hc = rest.head, v = new THREE.Vector3();
const mat = new Uint8Array(n);
for (let i = 0; i < n; i++) {
  const sg = PARTS[rest.part[i]], t = rest.along[i];
  let m = 1;
  if (sg === 'head') { v.fromArray(rest.pos, i * 3).applyMatrix4(headM).sub(hc); m = v.y > 0.035 || (v.z > 0.01 && v.y > -0.03) ? 4 : 0; } // (the crown and the back of the head: hair; the face and neck: skin)
  else if (sg.startsWith('hand')) m = 0;
  else if (sg.startsWith('fArm')) m = t > 0.8 ? 0 : 1; // (long sleeves to the wrist)
  else if (sg.startsWith('uArm') || sg === 'spine') m = 1;
  else if (sg === 'hips') m = rest.pos[i * 3 + 1] < -0.02 ? 2 : 1; // (the waistband: just below the hip joints' level)
  else if (sg.startsWith('thigh')) m = 2;
  else if (sg.startsWith('shin')) m = (rest.pos[i * 3 + 1] - floor) < ANKLE + 0.03 || t > 0.96 ? 3 : 2;
  if (rest.eye[i]) m = 0;
  mat[i] = m;
}

if (thin) return { who, posed, rest, H, toModel, mat, levels: thin(rest, toModel, mat) }; // (thinned another way: fans.mjs)
// simplified levels (on the standing pose): the most error that keeps the triangle budget
const restGeo = new THREE.BufferGeometry(), RP = new Float32Array(n * 3); for (let i = 0; i < n; i++) toModel(rest.pos, i, v).toArray(RP, i * 3);
restGeo.setAttribute('position', new THREE.BufferAttribute(RP, 3)); restGeo.setIndex(new THREE.BufferAttribute(Uint32Array.from(rest.index), 1)); restGeo.computeVertexNormals();
const levels = LODS.map((L) => {
  let lo = 1e-5, hi = 0.05, best = null;
  for (let it = 0; it < 22; it++) { const e = Math.sqrt(lo * hi), g = simplifyGeometry(restGeo, e), t = g.index.count / 3; if (t > L.tris) lo = e; else { hi = e; best = g; } }
  const ix = best.index.array, used = new Map(), verts = [];
  for (let k = 0; k < ix.length; k++) if (!used.has(ix[k])) { used.set(ix[k], verts.length); verts.push(ix[k]); }
  const index = Uint16Array.from(ix, (i) => used.get(i));
  return { name: L.name, verts, index, err: hi };
});

return { who, posed, rest, H, toModel, levels, mat };
}
// the bake: { meta (crowd.json's), bin (crowd.bin's bytes) } (tools/test/crowd.js checks the committed files are this)
export function bakeCrowd() {
const WALK_FRAMES = 32, WALK_SPEED = 1.35; // (the clip's own pace: m/s for a 1.78 m person)
const { who, posed, rest, H, toModel, levels, mat } = figures([{ name: 'near', tris: 1400 }, { name: 'far', tris: 260 }]), n = rest.pos.length / 3, v = new THREE.Vector3();
// the poses: the walk's frames, standing, sitting
const poses = [];
for (let k = 0; k < WALK_FRAMES; k++) poses.push(posed({ phase: k / WALK_FRAMES, speed: WALK_SPEED }));
poses.push(posed({ phase: 0, speed: 0 }));
poses.push(posed({ phase: 0, speed: 0, sit: 1 }));
// frames: per level, per pose, position + normal per vertex
const half = (x) => THREE.DataUtils.toHalfFloat(x);
const out = [], meta = { about: 'People about town (crowd.js): the MakeHuman body (CC0) simplified, with baked poses: the walk is motion capture from the CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu). Made by tools/people/crowd.mjs.', frames: { walk: [0, WALK_FRAMES], stand: WALK_FRAMES, sit: WALK_FRAMES + 1, count: poses.length }, stride: +(who.stride(WALK_SPEED) / H).toFixed(4), speed: +(WALK_SPEED / (WALK_SPEED ? 1.78 : 1)).toFixed(4), levels: [] };
let off = 0; const push = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength); out.push(b); const o = off; off += b.length; const pad = (4 - (off % 4)) % 4; if (pad) { out.push(Buffer.alloc(pad)); off += pad; } return o; };
for (const L of levels) {
  const nv = L.verts.length, M = Uint8Array.from(L.verts, (i) => mat[i]);
  const vat = new Uint16Array(poses.length * nv * 8); // (per frame, per vertex: x y z 0 nx ny nz 0: two RGBA16F texels)
  for (let f = 0; f < poses.length; f++) {
    const g = new THREE.BufferGeometry(), P = new Float32Array(nv * 3);
    L.verts.forEach((src, j) => toModel(poses[f].pos, src, v).toArray(P, j * 3));
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(L.index, 1)); g.computeVertexNormals();
    const N = g.attributes.normal.array;
    for (let j = 0; j < nv; j++) { const b = (f * nv + j) * 8; vat[b] = half(P[j * 3]); vat[b + 1] = half(P[j * 3 + 1]); vat[b + 2] = half(P[j * 3 + 2]); vat[b + 4] = half(N[j * 3]); vat[b + 5] = half(N[j * 3 + 1]); vat[b + 6] = half(N[j * 3 + 2]); }
  }
  meta.levels.push({ name: L.name, verts: nv, tris: L.index.length / 3, index: push(L.index), mat: push(M), vat: push(vat) });
  if (report) console.log(`${L.name}: ${nv} vertices, ${L.index.length / 3} triangles (error ${(L.err * 1.78 * 1000).toFixed(1)} mm on a 1.78 m person), ${(vat.byteLength / 1024).toFixed(0)} KB of frames`);
}
return { meta, bin: Buffer.concat(out), source: { verts: n, tris: rest.index.length / 3 }, poses: poses.length };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { meta, bin, source, poses: np } = bakeCrowd(), off = bin.length;
  writeFileSync(REPO + 'assets/people/crowd.bin', bin);
  writeFileSync(REPO + 'assets/people/crowd.json', JSON.stringify(meta) + '\n');
  console.log(`wrote assets/people/crowd.json + crowd.bin (${(off / 1024).toFixed(0)} KB): ${meta.levels.map((l) => `${l.name} ${l.tris} tris`).join(', ')}; ${np} poses; source body ${source.verts} vertices, ${source.tris} triangles`);
}
