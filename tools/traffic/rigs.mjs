#!/usr/bin/env node
/* The two that go about in the air, stored as they are drawn (kern/rigs.h reads it, assets/traffic/rigs.bin.gz): the helicopter that shuttles between town and airport, and the plane in the
   circuit, a Kestrel in blue. Of each its pieces near and far (one a material; what spins by itself), what each wears, where it is on it, and its lamps.
     node --import ./tools/test/node/setup.mjs tools/traffic/rigs.mjs      again whenever a Kestrel's parts, paints or lamps change (the suite rigfile says so)
   Its registration and its scheme's drawing are stored pictures too (tools/bake/pictures/liveries.js). */
import { readFileSync, writeFileSync } from 'node:fs'; import { gzipSync, gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { PARTS } from '../../src/parts.js';
import { M } from '../../src/materials.js';
import { makePresets } from '../../src/design.js';
import { mergeByMaterial } from '../../src/traffic.js';
import { scenery } from '../../src/scenery.js';
import { lightLayout } from '../../src/navLights.js';
import { averages, standIn, standInMesh } from '../../src/farLod.js';
import { Paints } from '../../src/paints.js';
import { floatsOf } from '../../src/threeFast.js';
import { boxOf } from '../../src/gfx/layers/threeKit.js';
import { howOf, layOf, flipped } from '../../src/gfx/wornPicture.js';
import { lookOf, lookU } from '../../src/matLook.js';
import { noWorld } from '../../src/worldK.js';

const FAR = 800; // m: from here on a stand-in of a few hundred triangles, one draw (the Kestrel's 11 m are ~8 px across at 720p, its error well under one; the helicopter's rotor as wide). The lamps stay
const NEAR_ = 1, FAR_ = 2, ERR = 0.02; // (kern/movers.h; m: the second level's, drawn while that is under half a pixel)
const LISTS = ['position', 'normal', 'uv', 'uv1', 'color', 'pvRM', 'livMaskA', 'livPos', 'cabinLight', 'cabinSun', 'cabinLamp']; // (kern/vehicle.cpp)
export const FACADE = new THREE.MeshBasicMaterial(); export const group = (...L) => { const g = new THREE.Group(); if (L.length) g.add(...L); return g; };

// the helicopter's lamps: position lights on the cabin sides (side: half-width), red beacons on top and underneath, a white tail light and a searchlight under the nose, in its own frame
const RED = [1, 0.035, 0.02], GREEN = [0.05, 1, 0.32], WHITE = [1, 0.97, 0.92], LAMP = [1, 0.93, 0.8]; // (navLights.js)
export function heliLamps({ side, top, belly, tail, nose }) {
  const l = (mode, pos, dir, color, size, power, phase = 0) => ({ mode, pos: new THREE.Vector3(...pos), dir: new THREE.Vector3(...dir).normalize(), color, size, power, part: -1, phase });
  return [l(0, [side, 0, -0.3], [1, 0, -1.2], GREEN, 0.9, 4.5), l(0, [-side, 0, -0.3], [-1, 0, -1.2], RED, 0.9, 4.5),
    l(2, top, [0, 1, 0], RED, 1.4, 6), l(2, belly, [0, -1, 0], RED, 1.4, 6, 0.56), l(0, tail, [0, 0.1, 1], WHITE, 0.45, 1.6),
    l(3, nose, [0, -0.6, -1], LAMP, 1.3, 7)];
}
export const dials = () => {averages['bubble-colour'] = new THREE.Color().setRGB(60 / 255, 64 / 255, 63 / 255, THREE.SRGBColorSpace); }; // (the dial panel seen from far off: the mean of assets/pictures/bubble-colour.webp)
// a high-wing trainer going round the field: its propeller turns
export function plane() {
  dials();   const design = structuredClone(makePresets().find((p) => p.name === 'Kestrel')); for (const p of design.parts) if (p.id === 'fus_light') p.color = 0x1d4e89;
  const S = scenery(design, { spins: true, far: 0.4, lamps: (B) => lightLayout(B, 'plane') });
  return { near: S.group, far: group(standInMesh(S.far, FACADE)), spins: S.hubs.slice(0, 1).map((o) => ({ o, axis: 2 })), lamps: S.lamps, phase: 0.5 };
}
export function helicopter() {
  const g = new THREE.Group(), paint = M.paint(0xc8102e), dark = M.darkMetal(), mesh = (q, m) => { const o = new THREE.Mesh(q, m); g.add(o); return o; };
  mesh(new THREE.SphereGeometry(1.4, 16, 12), paint).scale.set(1, 1, 1.6);
  const glass = mesh(new THREE.SphereGeometry(1.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2.2), M.glass()); glass.rotation.x = -Math.PI / 2.4; glass.position.set(0, 0.2, -1.2);
  const boom = mesh(new THREE.CylinderGeometry(0.18, 0.35, 6, 8), paint); boom.rotation.x = Math.PI / 2; boom.position.set(0, 0.3, 4.4);
  mesh(new THREE.BoxGeometry(0.12, 1.6, 0.9), paint).position.set(0, 1, 7.2);
  for (const s of [-0.9, 0.9]) { const skid = mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.6, 6), dark); skid.rotation.x = Math.PI / 2; skid.position.set(s, -1.6, 0); }
  const near = group(mergeByMaterial(g)), blades = new THREE.Group(); for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 11), dark); b.rotation.y = k * Math.PI / 2; blades.add(b); }
  const rotor = mergeByMaterial(blades); rotor.position.y = 1.7; near.add(rotor); const disc = new THREE.Mesh(new THREE.CircleGeometry(5.5, 32), M.propDisc()); disc.rotation.x = -Math.PI / 2; disc.position.y = 1.72; near.add(disc);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2, 0.2), dark); tail.position.set(0.3, 1, 7.3); near.add(tail);
  return { near, far: group(standInMesh(standIn(g.children, g, 0.4), FACADE)), spins: [{ o: rotor, axis: 1 }, { o: tail, axis: 0 }], lamps: heliLamps({ side: 1.45, top: [0, 1.25, 1.2], belly: [0, -1.45, 0.2], tail: [0, 1.05, 7.7], nose: [0, -1.1, -1.9] }), phase: 0.9 };
}

// ---- the file: records of 4 and 8 byte numbers one after another, as kern/rigs.h has them; what they point at is so many bytes from its start
class File {
  constructor() { this.b = Buffer.alloc(1 << 26); this.n = 0; }
  at(a = 8) { this.n = Math.ceil(this.n / a) * a; return this.n; }
  put(a) { const at = this.at(), u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); this.b.set(u, at); this.n += u.length; return at; }
}
const KIND = [Float32Array, Uint8Array, Int8Array, Uint16Array, Int16Array], SK = { STD: 0, BLEND: 2, BLD: 4 }; // (worksK.js; kern/things.h)
const rowsOf = (m, out, o) => { const e = m.elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[o + r * 4 + c] = e[c * 4 + r]; };
// which program draws a mesh: a building's, a plain one, or (null) a vehicle's
const skinOf = (m) => (m === FACADE ? SK.BLD : m.look || m.isMeshPhysicalMaterial || m.bumpMap || m.roughnessMap || m.metalnessMap || m.aoMap || m.alphaMap || (m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass) ? null : m.transparent ? SK.BLEND : SK.STD);
const numsOf = (m) => { // (a plain one's numbers: kern/things.h Wears, STATE)
  if (m.map || m.emissiveMap || m.polygonOffset || m.vertexColors) throw new Error('rigs: a plain paint with more to it than there is room for'); const F = new Float32Array(36), lit = !!m.isMeshStandardMaterial, e = m.emissive, k = m.emissiveIntensity ?? 1;
  F.set([m.color.r, m.color.g, m.color.b, m.opacity, e ? e.r * k : 0, e ? e.g * k : 0, e ? e.b * k : 0, 0, lit ? m.roughness : 1, lit ? m.metalness : 0, 0, 0, 1, 1]); F[20] = lit ? 1 : 0; F[24] = m.toneMapped ? 1 : 0; F[25] = m.fog ? 1 : 0; F[28] = m.side; F[29] = m.depthWrite ? 1 : 0; F[30] = m.depthTest ? 1 : 0; return F;
};
export const rigs = () => packed([helicopter(), plane()]);
// made: { near, far: groups of meshes, spins, lamps, phase, faces?: numbers in its lamps' place } each
// painted: all but its form from afar wears vehicles' paints
export function packed(rigsMade, painted = false) {
  const f = new File(), { E } = noWorld(), P = new Paints(E, []), pics = [], coats = [], schemes = [], num = new Map(), HEAD = 64; f.n = HEAD; const picOf = (k) => { if (!k) return 0; if (!num.has(k)) { num.set(k, pics.length + 1); pics.push(P.pics[k]); } return num.get(k); };
  const coat = new Map(), coatOf = (m) => {
    if (coat.has(m)) return coat.get(m); const L = lookOf(m), U = lookU(m), [d, w] = P.record(m); for (let i = 6; i < 14; i++) w[i] = picOf(w[i]); let s = -1; if (L.heat || L.cabin || L.lamp) throw new Error('rigs: a paint for something else');
    if (L.livery) { const t = U.livData.value; s = schemes.findIndex((x) => x.t === t); if (s < 0) { s = schemes.length; const art = U.livArt.value; schemes.push({ t, n: U.livN.value, at: f.put(t.image.data), art: art.image?.data ? 0 : picOf(P.picture(art)) }); } }
    const relief = L.finish ? U.uRelK?.value : L.relief ? U.uRelK?.value ?? 0 : -1; coats.push({ d, w, more: Int32Array.of(L.livery ? 16 : 0, L.livery ? U.livMask?.value ?? 0 : 0, relief ?? -1, s) }); coat.set(m, coats.length - 1); return coats.length - 1;
  };
  const made = rigsMade.map((R) => {
    const root = group(R.near, R.far), L = [], pieces = []; root.updateMatrixWorld(true); for (const [g, when] of [[R.near, NEAR_], [R.far, FAR_]]) g.traverse((o) => { if (o.isMesh) L.push([o, when]); });
    for (const [o, when] of L) {
      const m = o.material, g = o.geometry, A = g.attributes, skin = painted && m !== FACADE ? null : skinOf(m), n = A.position.count, I = new Int32Array(64), D = new Float64Array(25), F = new Float32Array(58), fl = (a, w) => (a ? f.put(Float32Array.from(floatsOf(a, w))) : 0), ix = g.index; D[24] = skin === null && !painted && !g.userData.joined ? ERR : 0; /* (joined: the Kestrel's wing came out with specks of what's inside it) */
      let s = -1; for (let a = o; a && s < 0; a = a.parent) s = R.spins.findIndex((x) => x.o === a); const at = s < 0 ? o.matrixWorld : R.spins[s].o.matrixWorld; rowsOf(at, D, 0); rowsOf(s < 0 ? new THREE.Matrix4() : at.clone().invert().multiply(o.matrixWorld), D, 12);
      I.set([skin ?? -1, skin === null ? coatOf(m) : 0, when, s < 0 ? -1 : R.spins[s].axis, Math.max(0, s), n, ix ? ix.count : 0, ix ? ix.array.BYTES_PER_ELEMENT : 0, ix ? f.put(ix.array) : 0]);
      if (skin === null) LISTS.forEach((k, i) => { const a = A[k]; if (!a) return; const t = KIND.indexOf(a.array.constructor); if (t < 0 || a.isInterleavedBufferAttribute) throw new Error(`rigs: a list of ${a.array.constructor.name}`); I.set([f.put(a.array), a.itemSize, t, a.normalized ? 1 : 0], 9 + i * 4); });
      else { const P4 = (i, at) => { I[9 + i * 4] = at; }; P4(0, fl(A.position, 3)); P4(2, fl(A.uv, 2)); if (skin === SK.BLD) { P4(1, f.put(A.normal.array)); P4(4, f.put(A.color.array)); P4(5, f.put(A.atl.array)); P4(6, f.put(A.dmg.array)); } else { P4(1, fl(A.normal, 3)); P4(4, fl(A.color, 3)); F.set(numsOf(m)); } }
      const b = boxOf(g); F.set(b.center, 36); F.set(b.half, 39); F.set(o.matrixWorld.elements, 42); pieces.push([I, D, F]);
    }
    const n = R.lamps.length, q = new Float64Array(n * 13); R.lamps.forEach((l, i) => q.set([l.mode, l.part, ...l.pos.toArray(), ...l.dir.toArray(), l.size, l.power, l.phase || 0, 0, 0], i * 13)); const col = Float64Array.from(R.lamps.flatMap((l) => l.color)), lamps = f.put(R.faces || q), hue = f.put(col), at = f.at(); for (const [I, D, F] of pieces) { f.put(I); f.put(D); f.put(F); }
    return [Int32Array.of(pieces.length, at, R.faces ? R.faces.length : n, lamps, hue, 0), Float64Array.of(FAR, R.phase, R.lamps.box ? R.lamps.box.min.z : NaN)];
  });
  const texel = (t) => (t.image?.data && t.image.width * t.image.height <= 64 ? t.image : null), names = pics.map((t) => t.userData.picture || (texel(t) ? '' : null)); if (names.includes(null)) throw new Error('rigs: a picture of its own');
  const Q = pics.map((t, i) => { const d = texel(t), name = new Uint8Array(24); name.set(new TextEncoder().encode(names[i])); return [Int32Array.of(d ? f.put(d.data) : 0, d?.width || 0, d?.height || 0, t.channel || 0, t.userData.neutral ? 1 : 0, t.colorSpace === THREE.SRGBColorSpace ? 1 : 0, howOf(t), flipped(t) ? 1 : 0, t.flipY ? 1 : 0, 0), name, Float64Array.from(layOf(t))]; });
  const many = (L) => { const at = f.at(); for (const q of L) for (const a of Array.isArray(q) ? q : [q]) f.put(a); return at; }, C = many(coats.map((c) => [c.d, c.w, c.more])), PI = many(Q), S = many(schemes.map((s) => Int32Array.of(s.n, s.at, s.art, 0))), G = many(made);
  const h = Int32Array.of(0x31474952, f.n, pics.length, PI, coats.length, C, schemes.length, S, made.length, G); f.b.set(new Uint8Array(h.buffer), 0); return f.b.subarray(0, f.at());
}
const at = new URL('../../assets/traffic/rigs.bin.gz', import.meta.url);
export const stored = () => gunzipSync(readFileSync(at));
if (process.argv[1]?.endsWith('rigs.mjs')) { const b = rigs(), z = gzipSync(b, { level: 9 }); z[9] = 255; /* (whichever computer packs it) */ writeFileSync(at, z); console.log(`${b.length} bytes, ${z.length} packed`); process.exit(0); }
