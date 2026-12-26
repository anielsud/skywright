/* What stands about in the hangar as the game keeps it (kern/props.h reads it): assets/hangar/props.bin.gz, every shape with what it wears, where each one of it stands and, for Low, its
   corners fewer; and props_256.bin, props_512.bin, the pictures of it, a size each (src/roomProps.js: how many, how long each is, then they themselves). From the scans models.mjs put in one
   file a size (props_256.glb, props_512.glb, here).
     node --import ./tools/test/node/setup.mjs tools/hangar/props.mjs   (then tools/models/bake.mjs hangar: what darkens the floor under them is in the room's file) */
import { readFileSync, writeFileSync } from 'node:fs'; import { gzipSync } from 'node:zlib';
import * as THREE from 'three';
import { GLTFLoader } from '../../vendor/addons/GLTFLoader.js';
import { MeshoptDecoder } from '../../vendor/addons/meshopt_decoder.module.js';
import { simplifyGeometry } from '../../src/meshSimplify.js';
import { FIRE_L, FIRE_R, HD, HW } from '../../src/hangarEnv.js';
import { plaited } from '../models/rooms.mjs';

const HERE = new URL('./', import.meta.url), OUT = new URL('../../assets/hangar/', import.meta.url), MAGIC = 0x504f5250, PROP_ERR = 0.015; /* (metres: how far Low's simplification may move a surface) */
/* a file of models.mjs's: { J: what it says, image(i): its bytes, scene(): as three has it, with no pictures } */
export function props(px) {
  const b = readFileSync(new URL(`props_${px}.glb`, HERE)), n = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n), of = (t) => (t ? J.textures[t.index].extensions?.EXT_texture_webp?.source ?? J.textures[t.index].source : -1);
  const wears = new Map(J.materials.map((m) => [m.name, [of(m.pbrMetallicRoughness?.baseColorTexture), of(m.pbrMetallicRoughness?.metallicRoughnessTexture)]]));
  const scene = async () => {
    const K = structuredClone(J); delete K.images; delete K.textures; for (const m of K.materials) { delete m.extensions?.KHR_materials_specular; delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture; delete m.pbrMetallicRoughness?.baseColorTexture; delete m.pbrMetallicRoughness?.metallicRoughnessTexture; } let s = Buffer.from(JSON.stringify(K)); s = Buffer.concat([s, Buffer.alloc((4 - (s.length & 3)) & 3, 32)]);
    const h = Buffer.alloc(20); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(b.length - n + s.length, 8); h.writeUInt32LE(s.length, 12); h.writeUInt32LE(0x4e4f534a, 16); const all = Uint8Array.from(Buffer.concat([h, s, b.subarray(20 + n)])), L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder); return (await L.parseAsync(all.buffer, '')).scene;
  };
  return { J, wears, scene, image: (i) => { const v = J.bufferViews[J.images[i].bufferView]; return bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); } };
}
/* [model id, x, y, z, rotY, scale?, rotX?, rotZ?]: the Poly Haven things round the hangar */
function LAYOUT() {
  const P = [], D = Math.PI / 180, add = (...a) => P.push(a), bench = 0.925;
  // workbench tops (left wall, bench centres x = -47.45)
  add('bench_vice_01', -47.15, bench, -18.9, 90 * D); add('bench_vice_01', -47.15, bench, -8.4, 90 * D);
  add('metal_toolbox', -47.55, bench, -17.3, 80 * D); add('metal_toolbox', -47.5, bench, -4.9, 95 * D);
  add('spray_paint_bottles', -47.6, bench, -14.0, 90 * D); add('spray_paint_bottles', -47.6, bench, -13.85, 70 * D);
  add('drill_press_01', -47.5, bench, -11.6, 90 * D);
  add('tire_pump', -46.6, 0, -16.2, 30 * D); add('metal_jerrycan', -47.3, 0, -15.5, 90 * D);
  add('tool_cart', -44.8, 0, -12.6, 105 * D); add('tool_cart', 27.2, 0, -8, -70 * D);
  add('metal_tool_chest', -47.4, 0, -2.0, 90 * D); add('metal_tool_chest', -47.4, 0.645, -2.0, 90 * D); add('metal_toolbox', -47.35, 1.29, -2.1, 100 * D);
  add('metal_tool_chest', -30.5, 0, 0.0, -60 * D);
  add('ladder_sectioned_01', -47.75, 0, 14.0, 90 * D, 1.4, -12 * D); add('ladder_sectioned_01', 47.75, 0, -19.5, -90 * D, 1.4, -12 * D);
  // stores corner: shelving, crates, boxes, bags
  for (let i = 0; i < 8; i++) add('steel_frame_shelves_02', -26.5 + i * 0.62, 0, 39.4, 180 * D);
  add('wooden_crate_02', -30, 0.145, 36.5, 90 * D); add('wooden_crate_02', -28.6, 0.145, 36.5, 90 * D); add('wooden_crate_01', -29.3, 0.6, 36.4, 0, 1.2);
  add('wooden_crate_01', -44.5, 0.145, 36.0, 5 * D, 1.3); add('wooden_crate_01', -44.4, 0.6, 36.1, -8 * D, 1.3); add('cardboard_box_01', -44.2, 1.05, 36.2, 20 * D, 1.4);
  add('cardboard_box_01', -38.3, 0.145, 24.8, 10 * D, 1.5); add('cardboard_box_01', -37.6, 0.145, 25.2, 60 * D, 1.5); add('cardboard_box_01', -38.0, 0.66, 25.0, 40 * D, 1.5);
  add('cement_bag', -44.2, 0.145, -33.3, 0); add('cement_bag', -44.0, 0.33, -33.2, 10 * D); add('cement_bag', -42.7, 0.145, -34.2, 90 * D);
  add('wooden_crate_02', -31.5, 0, 33.0, 0.1); add('wooden_crate_01', -31.4, 0.46, 33.0, 0.3); add('metal_toolbox', -31.3, 0.88, 33.1, 0.5);
  add('industrial_storage_cart', 12.8, 0, 30.5, 180 * D); add('hand_truck', -40.2, 0, -31.5, 140 * D);
  // compressor / welding corner (right wall)
  add('old_military_compressor', 45.8, 0, -8.5, 0); add('portable_welding_cart', 44.6, 0, -2.6, -110 * D); add('portable_generator', 45.2, 0, -14.6, -90 * D);
  add('propane_tank', 47.4, 0, -16.6, 0); add('propane_tank', 47.4, 0, -17.1, 0.4); add('propane_tank', 46.95, 0, -16.85, 1);
  // drums on a spill pallet + cans (right front)
  for (const [x, z, k] of [[46.6, -25.6, 1], [46.0, -25.6, 2], [46.6, -25.0, 2], [46.0, -25.0, 1], [46.6, -24.4, 1], [45.4, -25.4, 1]]) add(k === 1 ? 'Barrel_01' : 'Barrel_02', x, 0.15, z, x * 7);
  add('plastic_jerrycan', 45.0, 0, -23.6, 0.3); add('plastic_jerrycan', 45.25, 0, -23.3, -0.2); add('metal_jerrycan', 44.8, 0, -24.3, 1.4);
  add('Barrel_02', -33, 0, -26, 0); add('Barrel_01', -33.6, 0, -25.6, 1); add('Barrel_01', -45.8, 0, 30, 2); // a couple used as bins
  // fire extinguishers at every fire point
  for (const z of FIRE_L) add('korean_fire_extinguisher_01', -47.55, 0, z, 90 * D); for (const z of FIRE_R) add('korean_fire_extinguisher_01', 47.55, 0, z, -90 * D);
  // tyres in a rack, a wet-floor sign by the oil, the clock, a mezzanine desk, power boxes
  for (let i = 0; i < 4; i++) add('old_tyre', 44 + i * 0.2, 0, 23 - i * 0.05, 90 * D);
  add('WetFloorSign_01', 32.8, 0, -28.6, 30 * D);
  add('wall_clock', 32, 9.85, HD - 0.1, 180 * D, 2.2);
  add('metal_office_desk', 40, 4.13, 29.6, 180 * D); add('metal_office_desk', 26, 4.13, 29.6, 180 * D);
  add('power_box_01', -HW + 0.05, 1.6, -26.8, 90 * D, 1.3); add('power_box_01', HW - 0.05, 1.6, 5.5, -90 * D, 1.3);
  return P;
}
/* each shape of them: { g, few (Low's corners, or null), m: its material, at: where they stand (a matrix each) }, and what darkens the floor: [x, z, w, d, turn, how dark] */
export function stood(src) {
  src.updateMatrixWorld(true); const byId = {}; for (const c of src.children) byId[c.name] = c; const groups = {}; for (const p of LAYOUT()) (groups[p[0]] ||= []).push(p);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), T = new THREE.Vector3(), box = new THREE.Box3(), pieces = [], feet = [];
  for (const id in groups) {
    const node = byId[id], meshes = []; if (!node) throw new Error(`props: no ${id}`); node.traverse((o) => { if (o.isMesh) meshes.push(o); });
    box.makeEmpty(); for (const m of meshes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)); } const sz = box.getSize(new THREE.Vector3()), ws = Math.max(...groups[id].map((p) => p[5] ?? 1));
    for (const m of meshes) { const few = simplifyGeometry(m.geometry, PROP_ERR / (ws * m.matrixWorld.getMaxScaleOnAxis())); pieces.push({ g: m.geometry, few: few === m.geometry ? null : few.index.array, m: m.material, at: groups[id].map(([, x, y, z, ry, s = 1, rx = 0, rz = 0]) => M.compose(T.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.setScalar(s)).multiply(m.matrixWorld).toArray()) }); }
    for (const [, x, y, z, ry, s = 1] of groups[id]) if (y < 0.05) feet.push([x, z, sz.x * s, sz.z * s, ry, 0.9]);
  } return { pieces, feet };
}
/* (a webp's size, from its head) */
export function sizeOf(b) { const k = b.toString('latin1', 12, 16); if (k === 'VP8X') return [(b.readUIntLE(24, 3)) + 1, b.readUIntLE(27, 3) + 1]; if (k === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; if (k === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1]; } throw new Error('props: a picture that is no webp'); }
const kept = (a, T, w) => { const I = a.isInterleavedBufferAttribute ? a.data : null, A = I ? I.array : a.array; if (!(A instanceof T) || a.itemSize !== w) throw new Error(`props: a list of ${A.constructor.name}, ${a.itemSize} a corner`); const z = I ? I.stride : w, o = I ? a.offset : 0; return T.from({ length: a.count * w }, (_, k) => A[Math.floor(k / w) * z + o + (k % w)]); };
export async function propsFile() {
  const small = props(256), big = props(512), { pieces, feet } = stood(await small.scene()), pics = [], pic = (i, srgb) => { if (i < 0) return -1; let k = pics.findIndex((p) => p.i === i && p.srgb === srgb); if (k < 0) k = pics.push({ i, srgb }) - 1; return k; };
  const HEAD = 24, SIZE = 84, F = HEAD, Q = F + pieces.length * SIZE, rows = []; const body = []; let at = 0; const put = (u) => { const o = at; body.push(u, new Uint8Array((4 - (u.length & 3)) & 3)); at = Math.ceil((at + u.length) / 4) * 4; return o; }, bytes = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  for (const { g, few, m, at: M } of pieces) {
    const A = g.attributes, n = A.position.count, uv = A.uv, wide = uv.array instanceof Uint16Array ? 2 : 4; if (wide === 2 && !uv.normalized) throw new Error('props: a picture place in whole numbers'); const [base, rough] = small.wears.get(m.name), glass = m.transparent || m.transmission > 0, clear = m.transmission > 0 ? Math.min(m.opacity, 0.35) : m.opacity; g.computeBoundingSphere();
    rows.push([n, put(plaited(kept(A.position, Int16Array, 3), 3)), put(plaited(kept(A.normal, Int16Array, 3), 3)), put(plaited(kept(uv, wide === 2 ? Uint16Array : Float32Array, 2), 0)), wide, g.index.count, put(plaited(kept(g.index, Uint16Array, 1), 3)), few ? few.length : 0, few ? put(plaited(few, 3)) : 0, M.length, put(bytes(Float32Array.from(M.flat()))), pic(base, 1), pic(rough, 0), +glass, m.color.r, m.color.g, m.color.b, glass ? clear : 1, m.metalness, m.roughness, g.boundingSphere.radius]);
  }
  const start = Q + pics.length * 20, all = start + at, b = Buffer.alloc(all), I = (o, L) => L.forEach((v, i) => b.writeInt32LE(v, o + i * 4)); I(0, [MAGIC, all, pieces.length, F, pics.length, Q]);
  rows.forEach((r, i) => { const o = F + i * SIZE; for (const k of [1, 2, 3, 6, 8, 10]) r[k] += start; I(o, r.slice(0, 14)); r.slice(14).forEach((v, k) => b.writeFloatLE(v, o + 56 + k * 4)); });
  const same = (K) => pics.map((p) => sizeOf(K.image(p.i))), a = same(small), c = same(big); pics.forEach((p, i) => I(Q + i * 20, [p.srgb, a[i][0], c[i][0], a[i][1], c[i][1]])); let o = start; for (const u of body) { b.set(u, o); o += u.length; }
  const pack = (K) => { const L = pics.map((p) => K.image(p.i)), h = Buffer.alloc(4 + L.length * 4); h.writeUInt32LE(L.length, 0); L.forEach((x, i) => h.writeUInt32LE(x.length, 4 + i * 4)); return Buffer.concat([h, ...L]); }; return { file: b, feet, small: pack(small), big: pack(big), pieces, pics };
}
if (process.argv[1]?.endsWith('hangar/props.mjs')) {
  const { file, small, big, pieces, pics } = await propsFile(), z = gzipSync(file, { level: 9 }); z[9] = 255; writeFileSync(new URL('props.bin.gz', OUT), z); writeFileSync(new URL('props_256.bin', OUT), small); writeFileSync(new URL('props_512.bin', OUT), big); console.log(`${pieces.length} shapes, ${file.length} bytes, ${z.length} packed; ${pics.length} pictures, ${small.length} and ${big.length}`);
}
