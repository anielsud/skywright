// The parts kept as models (assets/models/parts.bin.gz): every shape, how they hang together, and what each is painted with, by
// name; tools/models/ makes the file (bake.mjs) and says how to add a part or change one. The game only reads it: a part
// asked for is a new tree with arrays of its own (partDetail.js has what cuts and joins them), its colour put in where
// the model says "the part's colour". Opened a part at a time, when one is first asked for (gunzip.js Pieces).
//
// The file: 'SKP2', uint32 header length, the header (JSON, padded to 4 bytes), then the arrays. Header:
//   parts: { id: [a tree for detail 0, 1, 2] }, cabins: { id: a tree, the inside of a part a crew rides in }, trees: lists of nodes, each after its parent:
//     { t: 1 a mesh, 2 an Object3D, 3 a live panel's mesh (else a Group), h: its parent's place in the list, n: name, p: position, r: rotation (Euler) or q: quaternion,
//       s: scale, x: its matrix is already worked out, f: [castShadow, receiveShadow, visible] where not three's own, o: renderOrder, g: geometry, m: material (or a list), u: userData }
//     a live panel's (liveDisplays.js LivePanel): { l: [which of the tree's panels, its 0 needles, 1 screens or 2 head-up display (g: its quad, u: its options)], L: the panel (record(), m: its base material), on the first of its meshes }
//   geos: { a: [[name, numbers a point, array]], i: index array, gr: groups, u: userData, k, q: the three.js primitive it was and its sizes (kern/fit.h, sonic.js read them) }
//   mats: [factory (M: materials.js, PM: planeMaterials.js, N: named.js), name, what it is asked with ('$c': the part's colour, { m }: another of these)], and a 1 after those: a copy of its own for each build (a flame's glow is its engine's)
//   arrays: [byte offset, numbers, kind (KIND), bytes], packed as modelPack.js has it
//   userData: plain, but for { $: what, v }: see tell().
//   table, words: all but the arrays again, as the compiled code reads it (shop.js; tools/models/table.mjs): which array, and the names in it by number
//   measures: { id: its box, the middle of its volume, points round it, its lifting surfaces; a crew capsule's profile, seat, eye and cabin ends }: parts.js partInfo
import * as THREE from 'three';
import { M } from './materials.js';
import { PM } from './planeMaterials.js';
import { NAMED } from './named.js';
import './partMaterials.js'; // (every name there known; and what cabs and cockpits are painted with)
import './cabKit.js';
import './jetCockpit.js';
import './bubbleCockpit.js';
import { LivePanel } from './liveDisplays.js';
import { collimatedHud } from './liveHud.js';
import { gunzip, Pieces } from './gunzip.js';
import { KIND, unpacked } from './modelPack.js';
import { put, room, works } from './worksK.js';
import { PARTS_IN } from './partsIn.js';

export { KIND };
export const FACTORY = { M, PM, N: NAMED };

const HEAD = 8, tag = (B) => String.fromCharCode(...B.subarray(0, 4));
// a file's bytes, opened: { H: its header, array(k): array k, new }
export async function openModels(z) {
  const u = new Uint8Array(z), P = Pieces.of(u), B = P ? P.out : await gunzip(u); P?.need(0, HEAD); if (tag(B) !== 'SKP2') throw new Error(`not a file of part models (SKP2), but ${JSON.stringify(tag(B))}: tools/models/bake.mjs makes them`);
  const base = HEAD + new DataView(B.buffer, B.byteOffset).getUint32(4, true); P?.need(0, base); const H = JSON.parse(new TextDecoder().decode(B.subarray(HEAD, base)));
  // (lie: the same array in the vehicle works, as an attribute of `size` numbers a point: src/worksK.js)
  return { H, base, size: B.length, bytes(at, n) { const o = n === B.length ? 0 : base + at; P?.need(o, o + n); return B.subarray(o, o + n); }, lie(E, k, size) {
    const [at, n, kind, len] = H.arrays[k], o = base + at; P?.need(o, o + len); const a = room(E, KIND[kind], n, size), s = put(E, B.subarray(o, o + len)); if (!E.unpack(s, len, n, kind, a.at.p)) throw new Error(`array ${k} of the part models is broken`); return a;
  }, array(k) {
    const [at, n, kind, len] = H.arrays[k], o = base + at; P?.need(o, o + len); return unpacked(B, o, n, kind, len);
  } };
}

// assets/models/<name>.bin.gz, opened. One that fails, or that isn't what this code reads, is asked for again, twice, straight from the network (?sky-dl=1: sw.js answers all else from the
// device's copy, which after a release is the one before's until the launch's download has been, and this is asked for before it): without the parts no vehicle can be made
// (open: what is made of its bytes)
export async function loadModels(name, waits = [300, 1500], open = openModels) {
  const url = new URL(`../assets/models/${name}.bin.gz`, import.meta.url);
  for (let k = 0; ; k++) {
    try { const r = await (k ? fetch(url.href + '?sky-dl=1', { cache: 'reload' }) : fetch(url)); if (!r.ok) throw new Error(`${r.status}`); return await open(await r.arrayBuffer()); }
    catch (e) { if (k >= waits.length) throw new Error(`assets/models/${name}.bin.gz: ${e?.message || e}`); await new Promise((f) => setTimeout(f, waits[k])); }
  }
}

// which parts a file has, in a word: partsIn.js (tools/models/bake.mjs writes it) says which it is that this code was made with. A device's copy from before a new part came is not it, and is asked for again
export const partsIn = (H) => { const ids = Object.keys(H.measures).sort(); let h = 2166136261; for (const c of ids.join()) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return `${ids.length}-${(h >>> 0).toString(36)}`; };
let FILE = null, asked = 0;
// (the third time it is taken as it is: what it lacks may not be needed, and the bake itself starts from the file before)
try { FILE = await loadModels('parts', undefined, async (b) => { const f = await openModels(b), is = partsIn(f.H); if (is !== PARTS_IN && ++asked < 3) throw new Error(`other parts than this code's (${is}, not ${PARTS_IN})`); return f; }); }
catch (e) { console.error('part models unavailable', e); }
export const FILE_ = () => FILE; // (the file itself: shop.js reads it as a table)
export const hasModel = (id) => !!FILE?.H.parts[id];
export const measuresOf = (id) => { const d = FILE?.H.measures[id]; if (!d) throw new Error(`part ${id} was never measured (tools/models/bake.mjs)`); return d; }; // (parts.js partInfo)
export const modelIds = () => Object.keys(FILE?.H.parts || {});

// geometry k; E: made in the vehicle works (else in arrays of its own)
export function geometry(F, k, E = null) {
  E?.areset(); const of = (a, z) => (E ? F.lie(E, a, z) : new THREE.BufferAttribute(F.array(a), z));
  const d = F.H.geos[k], g = new THREE.BufferGeometry();
  for (const [name, size, a] of d.a) g.setAttribute(name, of(a, size)); if (d.i !== undefined) g.setIndex(of(d.i, 1));
  for (const [s, n, m] of d.gr || []) g.addGroup(s, n, m); if (d.k) { g.type = d.k; if (d.q) g.parameters = { ...d.q }; }
  return g;
}
// part id's model in a colour (0xrrggbb), at a detail (0-2)
export function modelOf(id, color, detail = 0, F = FILE) {
  const t = F?.H.parts[id]; if (!t) throw new Error(`no model of part ${id} in assets/models/parts.bin.gz (tools/models/bake.mjs)`);
  return treeOf(F, t[detail], id, color, works());
}
// the first-person cabin of a part a crew rides inside (src/capsule.js), in arrays of its own
export function cabinOf(id, F = FILE) {
  const t = F?.H.cabins?.[id]; if (t === undefined) throw new Error(`no cabin of part ${id} in assets/models/parts.bin.gz (tools/models/bake.mjs)`);
  return treeOf(F, t, id, 0, null);
}
function treeOf(F, t, id, color, E) {
  const N = F.H.trees[t], obj = [], geo = new Map(), mats = new Map(), same = [], panels = [];
  const geoOf = (k) => { let g = geo.get(k); if (!g) geo.set(k, (g = geometry(F, k, E))); return g; };
  const matOf = (k) => {
    let m = mats.get(k); if (m) return m; m = made(F.H.mats[k]); if (F.H.mats[k][3]) m = m.clone(); mats.set(k, m); return m;
  };
  const made = ([f, name, args]) => { if (!FACTORY[f][name]) throw new Error(`part ${id}: no material named ${name}`); return FACTORY[f][name](...args.map((a) => (a === '$c' ? color : a?.m ? made(a.m) : a ?? undefined))); };
  const live = ({ h, l: [k, what], L, g, u }) => {
    const lp = panels[k] ||= LivePanel.from(L.m === null ? null : matOf(L.m), L, F.array), on = obj[h];
    if (what === 2) return collimatedHud(lp, on, geoOf(g), u); if (what) { lp.buildScreens(on); return lp.screenMesh; } lp.buildItems(on); return lp.mesh;
  };
  const tell = (v) => {
    if (v === null || typeof v !== 'object') return v; if (Array.isArray(v)) return v.map(tell); const w = v.v;
    switch (v.$) {
      case undefined: { const o = {}; for (const k in v) o[k] = tell(v[k]); return o; }
      case 'color': return color; case 'node': return obj[w]; case 'mat': return matOf(w); case 'geo': return geoOf(w); case 'array': return F.array(w);
      case 'v2': return new THREE.Vector2(...w); case 'v3': return new THREE.Vector3(...w); case 'quat': return new THREE.Quaternion(...w); case 'mat4': return new THREE.Matrix4().fromArray(w);
      case 'num': return { u: undefined, z: -0, i: Infinity, j: -Infinity, n: NaN }[w];
      case 'is': return (same[v.k] = tell(w)); case 'same': return same[w]; /* (one thing said in two places) */
      default: throw new Error(`part ${id}: userData says ${v.$}`);
    }
  };
  for (const d of N) {
    if (d.t === 3) { obj.push(live(d)); continue; }
    const o = d.t === 1 ? new THREE.Mesh(geoOf(d.g), Array.isArray(d.m) ? d.m.map(matOf) : matOf(d.m)) : d.t === 2 ? new THREE.Object3D() : new THREE.Group();
    if (d.n) o.name = d.n; if (d.p) o.position.set(...d.p); if (d.r) o.rotation.set(...d.r); else if (d.q) o.quaternion.set(...d.q); if (d.s) o.scale.set(...d.s); if (d.x) o.updateMatrix();
    if (d.f) [o.castShadow, o.receiveShadow, o.visible] = d.f.map(Boolean); if (d.o) o.renderOrder = d.o; obj.push(o); if (d.h !== undefined) obj[d.h].add(o); /* (none: the part itself, or something userData alone holds, as the wheel a bike's fork stands in for) */
  }
  N.forEach((d, i) => { if (d.u && d.t !== 3) obj[i].userData = tell(d.u); }); for (const [k, g] of geo) if (F.H.geos[k].u) g.userData = tell(F.H.geos[k].u);
  return obj[0];
}
