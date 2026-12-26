// What a built part is, written down for assets/models/parts.bin.gz (the format: src/partModels.js). Anything the file can't say exactly is an error
// here, never left out: a function in userData, a material made on the spot, a mesh with a property three.js doesn't give it.
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { FACTORY, KIND } from '../../src/partModels.js';
import { onNamed } from '../../src/named.js';
import { LivePanel } from '../../src/liveDisplays.js';

// ---------- which named material a material is ----------
// every way a material has been asked for (its key: [factory, name, arguments]), and what a copy was copied from
const asked = new Map(), copied = new WeakMap(); let on = false;
export function listen() {
  if (on) return; on = true;
  const heard = (m, f, k, a) => { if (!asked.has(m)) asked.set(m, new Map()); asked.get(m).set(JSON.stringify([f, k, a.map((x) => (x?.isMaterial ? x.uuid : x))]), [f, k, [...a]]); };
  for (const f of ['M', 'PM']) { const O = FACTORY[f]; for (const k in O) { const make = O[k]; O[k] = function (...a) { const m = make.apply(this, a); if (m?.isMaterial) heard(m, f, k, a); return m; }; } } onNamed((m, k, a) => heard(m, 'N', k, a));
  const clone = THREE.Material.prototype.clone; THREE.Material.prototype.clone = function () { const m = clone.call(this); copied.set(m, this); return m; };
}
const plain = (m) => { const j = m.toJSON(); delete j.uuid; delete j.metadata; return JSON.stringify(j); };
// its names, the part's colour in them as '$c' (first: the one that says the most of it)
export function namesOf(m, color) {
  const from = asked.has(m) ? m : copied.get(m); if (!asked.has(from)) throw new Error(`a material with no name: ${m.type} ${m.name}, made on the spot`);
  if (from !== m && (plain(m) !== plain(from) || m.look !== from.look)) throw new Error('a copied material that was changed afterwards');
  /* (a material made of another, cabKit.js cabFinish: { m: that one }, once for each name it has) */
  const ways = (a) => a.reduce((L, x) => { const as = x === color ? ['$c'] : x?.isMaterial ? namesOf(x, color).map((s) => { const q = JSON.parse(s); if (q[3]) throw new Error('a material made of a copy'); return { m: q }; }) : [x]; return L.flatMap((l) => as.map((y) => [...l, y])); }, [[]]);
  const L = [...asked.get(from).values()].flatMap(([f, k, a]) => ways(a).map((c) => JSON.stringify(from === m ? [f, k, c] : [f, k, c, 1])));
  return [...new Set(L)].sort((a, b) => b.split('$c').length - a.split('$c').length || (a < b ? -1 : 1));
}

// ---------- a part, as plain data ----------
const NUM = (x) => (Object.is(x, -0) ? { $: 'num', v: 'z' } : Number.isFinite(x) ? x : { $: 'num', v: Number.isNaN(x) ? 'n' : x > 0 ? 'i' : 'j' });
const FRESH = Object.fromEntries([['Mesh', new THREE.Mesh()], ['Object3D', new THREE.Object3D()], ['Group', new THREE.Group()]]);
const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]), say = (t) => t.toArray().map((x) => { if (Object.is(x, -0) || !Number.isFinite(x)) return x === 0 ? 0 : (() => { throw new Error('a place that is no number'); })(); return x; });
// root in the file's terms: { nodes, geos, mats: a list of each material's names }; put(array, numbers a row, what it is) gives an array's number. color: what it was built in
export function describe(root, color, put) {
  const panels = [], list = [], at = new Map(), geos = [], geoAt = new Map(), mats = [], matAt = new Map(); const all = (r) => r.traverse((o) => { at.set(o, list.length); list.push(o); }); all(root);
  /* what userData alone holds (the wheel a bike's fork stands in for): kept too, hung on nothing */
  for (let i = 0; i < list.length; i++) for (const v of Object.values(list[i].userData)) if (v?.isObject3D && !at.has(v) && !v.parent) all(v);
  const mat = (m) => { if (!matAt.has(m)) { matAt.set(m, mats.length); mats.push(namesOf(m, color)); } return matAt.get(m); };
  const times = new Map(), named = new Map(), count = (v) => { if (!v || typeof v !== 'object' || v.isObject3D || v.isMaterial || v.isBufferGeometry) return; times.set(v, (times.get(v) || 0) + 1); if (times.get(v) > 1 || ArrayBuffer.isView(v)) return; for (const k in v) if (typeof v[k] === 'object') count(v[k]); };
  for (const o of list) for (const k in o.userData) count(o.userData[k]);
  const tell = (v, where) => {
    if (v === undefined) return { $: 'num', v: 'u' }; if (typeof v === 'number') return v === color ? { $: 'color' } : NUM(v); if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
    if (typeof v === 'function') throw new Error(`a function in userData: ${where}`); if (named.has(v)) return { $: 'same', v: named.get(v) };
    if (v.isObject3D) { if (!at.has(v)) throw new Error(`userData names an object outside the part: ${where}`); return { $: 'node', v: at.get(v) }; } if (v.isMaterial) return { $: 'mat', v: mat(v) }; if (v.isBufferGeometry) return { $: 'geo', v: geo(v) };
    let r; const P = Object.getPrototypeOf(v), key = times.get(v) > 1 ? named.size : -1; if (key >= 0) named.set(v, key);
    if (Array.isArray(v)) r = Array.from(v, (x, i) => tell(x, `${where}.${i}`)); else if (v.isVector2) r = { $: 'v2', v: v.toArray() }; else if (v.isVector3) r = { $: 'v3', v: v.toArray() }; else if (v.isQuaternion) r = { $: 'quat', v: v.toArray() }; else if (v.isMatrix4) r = { $: 'mat4', v: v.toArray() };
    else if (ArrayBuffer.isView(v)) r = { $: 'array', v: put(v) }; else if (P === Object.prototype || P === null) { if ('$' in v) throw new Error(`userData with a $: ${where}`); r = {}; for (const k of Object.keys(v)) r[k] = tell(v[k], `${where}.${k}`); } else throw new Error(`userData can't hold a ${v.constructor?.name}: ${where}`);
    return key >= 0 ? { $: 'is', k: key, v: r } : r;
  };
  const geo = (g) => {
    if (geoAt.has(g)) return geoAt.get(g); const d = { a: [] }; geoAt.set(g, geos.length); geos.push(d); if (Object.keys(g.morphAttributes).length || g.drawRange.start || g.drawRange.count !== Infinity) throw new Error('a geometry with morphs or a draw range');
    const flat = (a, n) => { if (a.isInterleavedBufferAttribute || a.normalized || a.isInstancedBufferAttribute || a.count * a.itemSize !== a.array.length) throw new Error(`${n}: not a plain attribute`); return put(a.array.slice(), a.itemSize, n); }; /* (a copy: a part's own may lie in the works' memory, src/worksK.js) */
    for (const [n, a] of Object.entries(g.attributes)) d.a.push([n, a.itemSize, flat(a, n)]); if (g.index) d.i = put(g.index.array.slice(), 3, 'index'); if (g.groups.length) d.gr = g.groups.map((q) => [q.start, q.count, q.materialIndex]);
    if (g.type !== 'BufferGeometry') { d.k = g.type; const q = g.parameters; if (q && Object.values(q).every((x) => x === undefined || typeof x !== 'object')) d.q = Object.fromEntries(Object.entries(q).filter(([, x]) => x !== undefined)); } /* (a shape or a path it was drawn from: not kept) */
    if (Object.keys(g.userData).length) { for (const v of Object.values(g.userData)) if (v && typeof v === 'object') times.delete(v); d.u = tell(g.userData, 'geometry'); } return geos.indexOf(d);
  };
  /* a live panel's mesh (liveDisplays.js): made again from the panel, which its first mesh carries */
  const liveNode = (o) => {
    const lp = o.userData.live, what = o === lp.mesh ? 0 : o === lp.screenMesh ? 1 : o === lp.hud?.mesh ? 2 : -1, d = { t: 3, h: at.get(o.parent), l: [panels.indexOf(lp), what] }, odd = Object.keys(o.userData).filter((k) => !['live', 'near', 'keepShape'].includes(k));
    if (what < 0 || !o.parent || odd.length || o.name || o.children.length || !o.matrix.equals(new THREE.Matrix4()) || o.position.lengthSq() || o.rotation.x || o.rotation.y || o.rotation.z || !o.visible) throw new Error(`a live panel's mesh that was changed afterwards: ${odd}`); if (Object.values(lp).some((v) => typeof v === 'function')) throw new Error('a live panel with a function of its own');
    if (d.l[0] < 0) { d.l[0] = panels.length; panels.push(lp); d.L = { m: lp.base ? mat(lp.base) : null, ...lp.record(put) }; } if (what === 2) { d.g = geo(o.geometry); d.u = lp.hud.opts; } return d;
  };
  const nodes = list.map((o, i) => {
    if (o.userData.live instanceof LivePanel) return liveNode(o);
    const kind = o.isMesh ? 'Mesh' : o.type, was = FRESH[kind], d = {}; if (!was || (o.isMesh && o.constructor !== THREE.Mesh)) throw new Error(`a ${o.constructor?.name} can't be kept`);
    for (const k of Object.keys(o)) { if (!(k in was)) throw new Error(`${kind}.${k}: a property of its own`); if (['matrixAutoUpdate', 'matrixWorldAutoUpdate', 'frustumCulled', 'renderOrder'].includes(k) ? k !== 'renderOrder' && o[k] !== was[k] : typeof o[k] === 'function' && o[k] !== was[k]) throw new Error(`${kind}.${k} is not as three.js makes it`); }
    if (o.layers.mask !== 1) throw new Error('a layer of its own'); if (kind === 'Mesh') d.t = 1; else if (kind === 'Object3D') d.t = 2; if (o.parent) d.h = at.get(o.parent); if (o.name) d.n = o.name;
    const p = say(o.position), s = say(o.scale), e = o.rotation, q = o.quaternion; if (p.some(Boolean)) d.p = p; if (s.some((x) => x !== 1)) d.s = s;
    if (q.x || q.y || q.z || q.w !== 1 || e.x || e.y || e.z || e.order !== 'XYZ') {
      const E = [e.x, e.y, e.z, e.order], byE = new THREE.Object3D(), byQ = new THREE.Object3D(); byE.rotation.set(...E); byQ.quaternion.copy(q);
      if (eq(byE.quaternion.toArray(), q.toArray())) d.r = E.slice(0, e.order === 'XYZ' ? 3 : 4); else if (eq(byQ.rotation.toArray(), e.toArray())) d.q = q.toArray(); else throw new Error('a rotation that is neither its Euler angles nor its quaternion');
    }
    const I = new THREE.Matrix4(), c = new THREE.Matrix4().compose(o.position, q, o.scale); if (!o.matrix.equals(I)) { if (!o.matrix.equals(c)) throw new Error('a matrix out of step with its place'); d.x = 1; }
    if (o.castShadow !== was.castShadow || o.receiveShadow !== was.receiveShadow || !o.visible) d.f = [+o.castShadow, +o.receiveShadow, +o.visible]; if (o.renderOrder) d.o = o.renderOrder;
    if (o.isMesh) { d.g = geo(o.geometry); d.m = Array.isArray(o.material) ? o.material.map(mat) : mat(o.material); } if (Object.keys(o.userData).length) d.u = tell(o.userData, 'userData'); return d;
  });
  return { nodes, geos, mats, objects: [...matAt.keys()] };
}
export const digest = (a) => createHash('sha1').update(KIND.findIndex((T) => a instanceof T) + ':').update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)).digest('base64');
