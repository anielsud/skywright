// A .glb file (binary glTF 2.0) as plain meshes, out and in: just what made.mjs needs. No textures, skins, morphs or compression: a file with those is an error.
import { Buffer } from 'node:buffer';
import * as THREE from 'three';

const TYPES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }, KINDS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const TO = { position: 'POSITION', normal: 'NORMAL', uv: 'TEXCOORD_0', uv1: 'TEXCOORD_1', color: 'COLOR_0' }, FROM = Object.fromEntries(Object.entries(TO).map(([a, b]) => [b, a]));
const upside = (a) => { const o = a.slice(); for (let i = 1; i < o.length; i += 2) o[i] = 1 - o[i]; return o; }; // (a picture's rows: three.js counts them from the bottom, glTF from the top)

// nodes: [{ name, parent (its place in the list, or -1), matrix: 16 numbers, mesh: { geometry, materials: [name], many: one for each group } }]; paints: { name: { color: [r, g, b, a], metalness, roughness } }
export function writeGlb(nodes, paints) {
  const J = { asset: { version: '2.0', generator: 'skywright tools/models' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [{ byteLength: 0 }] }, bytes = [], matAt = new Map(), arrAt = new Map(), meshAt = new Map(); let len = 0;
  const put = (a, size, target, range) => {
    const key = arrAt.get(a); if (key !== undefined && !range) return key; const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - (b.length % 4)) % 4, d = { bufferView: J.bufferViews.length, componentType: +Object.keys(KINDS).find((k) => a instanceof KINDS[k]), count: a.length / size, type: Object.keys(TYPES).find((k) => TYPES[k] === size) };
    if (target === 'position') { d.min = [Infinity, Infinity, Infinity]; d.max = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < a.length; i++) { d.min[i % 3] = Math.min(d.min[i % 3], a[i]); d.max[i % 3] = Math.max(d.max[i % 3], a[i]); } }
    J.bufferViews.push({ buffer: 0, byteOffset: len, byteLength: b.length, target: target === 'index' ? 34963 : 34962 }); bytes.push(b, Buffer.alloc(pad)); len += b.length + pad; J.accessors.push(d); if (!range) arrAt.set(a, J.accessors.length - 1); return J.accessors.length - 1;
  };
  const matOf = (name) => { if (!matAt.has(name)) { const p = paints[name]; matAt.set(name, J.materials.length); J.materials.push({ name, doubleSided: !!p.double, pbrMetallicRoughness: { baseColorFactor: p.color, metallicFactor: p.metalness, roughnessFactor: p.roughness }, ...(p.color[3] < 1 ? { alphaMode: 'BLEND' } : {}) }); } return matAt.get(name); };
  const meshOf = (name, g, mats, many) => {
    const key = [g.uuid, ...mats].join('|'); if (meshAt.has(key)) return meshAt.get(key); const attributes = {};
    for (const [k, a] of Object.entries(g.attributes)) attributes[TO[k] || '_' + k.toUpperCase()] = put(k === 'uv' ? upside(a.array) : a.array, a.itemSize, k);
    const all = g.index?.array, primitives = many && g.groups.length ? g.groups.map((q) => ({ attributes, material: matOf(mats[q.materialIndex]), indices: put(all ? all.slice(q.start, q.start + q.count) : Uint32Array.from({ length: q.count }, (_, i) => q.start + i), 1, 'index', true) })) : [{ attributes, material: matOf(mats[0]), ...(all ? { indices: put(all, 1, 'index') } : {}) }];
    meshAt.set(key, J.meshes.length); J.meshes.push({ name, primitives }); return J.meshes.length - 1;
  };
  nodes.forEach((n, i) => { const d = { name: n.name }; if (!new THREE.Matrix4().equals({ elements: n.matrix })) d.matrix = n.matrix; if (n.mesh) d.mesh = meshOf(n.name, n.mesh.geometry, n.mesh.materials, n.mesh.many); J.nodes.push(d); if (n.parent < 0) J.scenes[0].nodes.push(i); else (J.nodes[n.parent].children ||= []).push(i); });
  J.buffers[0].byteLength = len; let head = JSON.stringify(J); while (Buffer.byteLength(head) % 4) head += ' '; const h = Buffer.from(head), top = Buffer.alloc(20), mid = Buffer.alloc(8); top.write('glTF'); top.writeUInt32LE(2, 4); top.writeUInt32LE(28 + h.length + len, 8); top.writeUInt32LE(h.length, 12); top.write('JSON', 16); mid.writeUInt32LE(len, 0); mid.write('BIN\0', 4);
  return Buffer.concat([top, h, mid, ...bytes]);
}

// => { nodes: [{ name, parent, matrix, mesh: { geometry, materials: [name] } }], paints }, a parent always before its children
// (pictures: a file with some is read, without them)
export function readGlb(b, { pictures = false } = {}) {
  if (b.toString('latin1', 0, 4) !== 'glTF' || b.readUInt32LE(4) !== 2) throw new Error('not a .glb file (binary glTF 2.0)'); const n = b.readUInt32LE(12), J = JSON.parse(b.toString('utf8', 20, 20 + n)), base = 28 + n;
  const no = (J.extensionsRequired || []).filter((x) => x !== 'KHR_materials_unlit'); if (no.length) throw new Error(`the file needs ${no.join(', ')}: export it without compression`); if (!pictures && (J.images?.length || J.textures?.length)) throw new Error('the file has pictures in it: only plain colours, or the game\'s own materials by name, are read'); if (J.skins?.length || J.animations?.length) throw new Error('the file has bones or animation in it');
  const arrays = new Map(), array = (k) => {
    if (arrays.has(k)) return arrays.get(k); const A = J.accessors[k], T = KINDS[A.componentType], size = TYPES[A.type], V = J.bufferViews[A.bufferView]; if (A.sparse || !V) throw new Error('a sparse array'); const step = V.byteStride || size * T.BYTES_PER_ELEMENT, at = base + (V.byteOffset || 0) + (A.byteOffset || 0), out = new T(A.count * size), v = new DataView(b.buffer, b.byteOffset), get = { Int8Array: 'getInt8', Uint8Array: 'getUint8', Int16Array: 'getInt16', Uint16Array: 'getUint16', Uint32Array: 'getUint32', Float32Array: 'getFloat32' }[T.name];
    for (let i = 0; i < A.count; i++) for (let c = 0; c < size; c++) out[i * size + c] = v[get](at + i * step + c * T.BYTES_PER_ELEMENT, true); const top = { Uint8Array: 255, Uint16Array: 65535, Int8Array: 127, Int16Array: 32767 }[T.name], r = A.normalized ? Float32Array.from(out, (x) => Math.max(-1, x / top)) : out; r.size = size; arrays.set(k, r); return r;
  };
  const name = (k) => (k === undefined ? 'none' : J.materials[k].name || `material ${k}`), paints = { none: { color: [0.8, 0.8, 0.8, 1], metalness: 0, roughness: 0.6 } };
  (J.materials || []).forEach((m, k) => { const p = m.pbrMetallicRoughness || {}; paints[name(k)] = { color: p.baseColorFactor || [1, 1, 1, 1], metalness: p.metallicFactor ?? 1, roughness: p.roughnessFactor ?? 1, double: !!m.doubleSided }; });
  const meshes = (J.meshes || []).map((m) => {
    if (m.primitives.some((p) => (p.mode ?? 4) !== 4 || p.targets)) throw new Error(`${m.name}: lines, points or morphs`); const g = new THREE.BufferGeometry(), P = m.primitives, one = P.every((p) => JSON.stringify(p.attributes) === JSON.stringify(P[0].attributes)), sets = one ? [P[0]] : P, names = Object.keys(P[0].attributes).filter((k) => P.every((p) => k in p.attributes));
    for (const k of names) { const L = sets.map((p) => array(p.attributes[k])), size = L[0].size, a = L.length === 1 ? L[0].slice() : Float32Array.from(L.flatMap((x) => [...x])); g.setAttribute(FROM[k] || k.slice(1).toLowerCase(), new THREE.BufferAttribute(k === 'TEXCOORD_0' ? upside(a) : a, size)); }
    if (P.length > 1 || P[0].indices !== undefined) { let v0 = 0, at = 0; const idx = []; P.forEach((p, i) => { const count = J.accessors[p.attributes.POSITION].count, I = p.indices !== undefined ? array(p.indices) : Uint32Array.from({ length: count }, (_, q) => q); for (const q of I) idx.push(q + v0); if (P.length > 1) g.addGroup(at, I.length, i); at += I.length; if (!one) v0 += count; }); g.setIndex(new THREE.BufferAttribute(new (g.attributes.position.count > 65535 ? Uint32Array : Uint16Array)(idx), 1)); }
    if (!g.attributes.normal) g.computeVertexNormals(); return { geometry: g, materials: P.map((p) => name(p.material)), many: P.length > 1 };
  });
  const nodes = [], add = (k, parent) => { const d = J.nodes[k], M = new THREE.Matrix4(); if (d.matrix) M.fromArray(d.matrix); else M.compose(new THREE.Vector3(...(d.translation || [0, 0, 0])), new THREE.Quaternion(...(d.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(d.scale || [1, 1, 1]))); const at = nodes.length; nodes.push({ name: d.name || `node ${k}`, parent, matrix: M.toArray(), mesh: d.mesh === undefined ? null : meshes[d.mesh] }); for (const c of d.children || []) add(c, at); };
  for (const k of J.scenes[J.scene || 0].nodes) add(k, -1); return { nodes, paints };
}
