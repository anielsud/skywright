// A vehicle, built in compiled code (shop.js) and ready to draw: its numbers stay in the works, and this is what the page holds of it.
//  - root: a group that goes where the vehicle is. In it: its people (crew.js), and its head-up display
//  - solos: what's drawn by itself (flames, prop discs, nav bulbs, a live panel's needles and screens): where each is, whether it shows, its colour and how clear
//  - craft (craftV.js): the table of places all the rest is posed by, written as it flies, or once for one that stands still (Still)
//  - all of it is drawn from the works' own lists (kern/build/show.h, gfx/layers/vehicleShow.js); as three's meshes only one that's scenery is (pieces), and for tests (batch)
import * as THREE from 'three';
import { Shop } from '../../../../src/shop.js';
import { FILE_ } from '../../../../src/partModels.js';
import { Craft } from './craftV.js';
import { put } from '../../../../src/worksK.js';
// (what shop.js had of the knocks)
let dice = 0; const seed = () => { dice ^= dice << 13; dice ^= dice >>> 17; dice ^= dice << 5; return (dice >>>= 0); }; // (chance: as the compiled one has it: vessel.h toss, begun as each vehicle is)
const dent = (V, E, part, at, way, amount) => { E.areset(); return E.vehicleDent(V, part, put(E, Float64Array.of(at.x, at.y, at.z, way.x, way.y, way.z)), amount, seed()) > 0; };
import { F } from '../../../../src/paints.js';
import { Lent, dropWorks, holdWorks } from '../../../../src/worksK.js';
import { CABIN } from '../../../../src/cabinLight.js';
import { LIVERIES, compile } from '../../../../src/liveries.js';
import { copyLook, setLook } from '../../../../src/matLook.js';
import { heatMaterial } from './sonic.js';
import { collimatedHud } from '../../../../src/liveHud.js';
import { Aboard } from './aboard.js';
import { SOLO } from '../../../../src/solo.js';

export const shop = () => Shop.of(() => { const f = FILE_(), H = f.H; return { table: f.array(H.table), words: H.words, bytes: f.bytes, has: (id) => !!H.parts[id] }; });

// ---------- a paint's record as a material ----------
const KIND = [THREE.MeshBasicMaterial, THREE.MeshStandardMaterial, THREE.MeshPhysicalMaterial], MAPS = ['map', 'roughnessMap', 'metalnessMap', 'bumpMap', 'emissiveMap', 'alphaMap', 'aoMap', 'normalMap'];
const DID = { TINT: 1, CABIN: 2, LAMP: 4, LIVERY: 16, COLOUR: 32, PBR: 64, RELIEF: 128 };
function made(P, k, scheme) {
  const E = P.E, p = E.paintAt(k) >>> 0, b = E.memory.buffer, d = new Float64Array(b, p, 24).slice(), i = new Int32Array(b, p + 192, 32).slice(), did = i[24], base = P.paints.mats[i[25]] || null; if (i[25] === k && base) return base; // (as the page made it)
  const m = new KIND[i[0]](), f = i[2], on = (q) => (f & q) !== 0, lit = i[0] > 0; m.name = base?.name || ''; m.color.setRGB(d[0], d[1], d[2]); m.opacity = d[16]; m.alphaTest = d[19]; m.side = i[1]; m.blending = i[3]; m.blendSrc = i[4]; m.blendDst = i[5];
  m.transparent = on(F.CLEAR); m.depthWrite = on(F.WRITES); m.depthTest = on(F.TESTS); m.vertexColors = on(F.TINTED); m.fog = on(F.FOG); m.forceSinglePass = on(F.ONEPASS); m.toneMapped = on(F.TONED); m.polygonOffset = on(F.OFFSET); m.polygonOffsetFactor = d[20]; m.polygonOffsetUnits = d[21]; m.aoMapIntensity = d[22];
  if (lit) { m.emissive.setRGB(d[3], d[4], d[5]); m.emissiveIntensity = d[6]; m.roughness = d[7]; m.metalness = d[8]; m.envMapIntensity = d[17]; m.bumpScale = d[18]; m.flatShading = on(F.FLAT); } if (i[0] === 2) { m.clearcoat = d[9]; m.clearcoatRoughness = d[10]; m.sheen = d[11]; m.sheenColor.setRGB(d[12], d[13], d[14]); m.sheenRoughness = d[15]; }
  MAPS.forEach((n, q) => { const t = P.paints.pics[i[6 + q]]; if (t && n in m) m[n] = t; }); if (base?.userData.grime !== undefined) m.userData.grime = d[23];
  if (i[14] && base) copyLook(m, base); /* (what it was before anything was laid over it) */
  if (m.look?.finish) setLook(m, 'fin', [], { finK: i[17] }, m.look);
  if (did & DID.LIVERY) { const L = compile(scheme); setLook(m, 'livery', [{ livData: { value: L.data }, livArt: { value: L.art }, livMask: { value: i[29] }, livN: { value: L.n } }], { livery: true }, m.look); }
  if (did & (DID.PBR | DID.RELIEF)) setLook(m, 'own', [], { pv: true }, m.look); if (did & DID.TINT && lit) setLook(m, 'tint', [], { tint: true }, m.look); if (did & DID.CABIN) setLook(m, 'cabin', [CABIN], { cabin: true, lamp: (did & DID.LAMP) !== 0 }, m.look); return m;
}
const SHAPE = [['position', 3, 0], ['normal', 3, 0], ['uv', 2, 0], ['uv1', 2, 0], ['color', 3, 0], ['cabinLight', 4, 1], ['cabinSun', 4, 2]]; // (tree.h S_*)
const LOT = [['position', 3, 0], ['normal', 3, 0], ['uv', 2, 0], ['uv1', 2, 0], ['color', 3, 0], ['pvRM', 2, 0], ['livMaskA', 1, 0], ['livMaskA', 1, 0], ['cabinLight', 4, 1], ['cabinSun', 4, 2], ['cabinLamp', 2, 1]], TYPES = [Float32Array, Uint16Array, Int8Array]; // (A_*; a relief's kind goes where a scheme's layers do: the renderer reads one or the other)
const coneOf = ({ radius, height }) => ({ radius, height });
const ACROSS = 256; // (the layer's rows to a line of the table: PER_ROW)
export { SOLO };
const gone = new FinalizationRegistry(({ S, V }) => { S.end(V); dropWorks(S.E); }), _m = new THREE.Matrix4();
const flagsOf = (E, k) => { const p = E.paintAt(k) >>> 0; return new Int32Array(E.memory.buffer, p + 192, 32)[24]; }; /* (what was done to a paint) */
const rowsOf = ({ n, z, b }) => { const I = new Int32Array(b); return { n, w: z / 4, I, row: (k) => I.subarray((k * z) / 4, ((k + 1) * z) / 4) }; }, list = (S, V, what) => rowsOf(S.see(V, what));

// the table of one that stands still (Craft's own is the same to whoever draws it)
class Still {
  constructor(S, V, n) { this.S = S; this.V = V; this.across = Math.max(1, Math.min(ACROSS, n)); this.floats = this.across * 16 * Math.ceil(Math.max(1, n) / this.across); this.write(); }
  write(far = false) { const E = this.S.E; E.areset(); const p = E.vehicleStill(this.V, this.across, this.floats, far ? 1 : 0) >>> 0; this.T = new Float32Array(E.memory.buffer, p, this.floats).slice(); this.changed = 1; }
  table() { this.changed = 0; return this.T; }
  put() {} row() {} again() {}
  near(on) { this.write(!on); } step() {} settle() {} end() {}
  at(k, m) { const E = this.S.E; E.areset(); const n = E.aalloc(8) >>> 0, N = E.vehicleSee(this.V, 0, n) >>> 0, at = N + k * E.vehicleSizes(0) + 80; m.fromArray(new Float64Array(E.memory.buffer, at, 16)); return true; }
}

export class Built {
  // design: its parts and paint scheme. crew: its people too; lit: its cabins' light worked out; full: its small pieces too, quick: a slider is being dragged;
  // err: how far its outside may be moved to save triangles; heat: sonic.js's glow, laid over all its lit paints; ac: whose numbers it flies by (none: it stands still)
  // draw: false: its tree only (tools/test/objects.js)
  constructor(design, how = {}) { dice = (Math.random() * 4294967296) >>> 0; this.design = design; this.V = 0; this.mats = new Map(); this.held = []; this.solos = []; this.crew = []; this.panels = []; this.hurt = new Map(); /* (part -> its lists) */ this.sore = new Set(); this.off = new Map(); if (!how.slowly) for (const _ of this.making(how)); }
  // the same, a stage at a time (the hangar's: a frame each); one given up on is ended like any other
  static *slowly(design, how) { const b = new Built(design, { slowly: true }); try { yield* b.making(how); b.whole = true; return b; } finally { if (!b.whole) b.end(); } }
  *making({ detail = 2, crew = true, lit = true, full = true, quick = false, err = 0, fittings = true, heat = null, ac = null, lump = 0, draw = true } = {}) {
    const design = this.design, S = (this.shop = shop()), V = (this.V = S.build(design.parts, { livery: LIVERIES[design.livery] ? design.livery : '', detail, quick, full })); holdWorks(S.E); gone.register(this, { S, V }, this); this.heat = heat;
    const root = (this.root = new THREE.Group()); root.name = 'F.ac.root'; root.userData.built = this; this.panels = S.glass(V); yield;
    if (crew && full) { this.crew = S.crew(V); yield; } if (lit) { S.light(V, this.crew); yield; }
    for (const c of this.crew) { c.root = c.who.root; c.root.matrixAutoUpdate = false; root.add(c.root); }
    if (!draw) return; S.draw(V, { err, fittings, lump }); if (lump) return; /* (scenery.js) */ this.gather(); { const b = S.box(V); this.box = b; this.radius = b.isEmpty() ? 2 : b.getSize(new THREE.Vector3()).length() / 2; } yield;
    this.aboard = full ? new Aboard(this, this.radius) : null; this.fly(ac);
  }
  // what moves it: a vehicle's numbers, or nothing
  fly(ac) { this.craft?.end(); this.craft = ac ? new Craft(this.shop, this.V, ac, { across: Math.max(1, Math.min(ACROSS, this.rows.length * 2)) }) : new Still(this.shop, this.V, this.rows.length * 2); this.aboard?.by(this.craft); this.craft.again(); if (ac?.counts) this.craft.glows(this.solos); this.place(); this.root.updateMatrixWorld(true); }
  material(k) { let m = this.mats.get(k); if (m) return m; const M = (this.shop.made ||= new Map()), E = this.shop.E, key = flagsOf(E, k) & DID.LIVERY ? `${k} ${this.design.livery}` : k; /* (a scheme's paints are its own) */ m = M.get(key); if (!m) M.set(key, (m = made(this.shop, k, this.design.livery))); if (this.heat && m.isMeshStandardMaterial && !m.transparent) this.held.push((m = heatMaterial(m, this.heat))); this.mats.set(k, m); return m; }
  geometry(a, at, nv, ni, w, ix, names) { // (a: where each list is)
    const E = this.shop.E, g = new THREE.BufferGeometry(); names.forEach(([n, z, t], k) => { const p = a[at + k] >>> 0; if (p) g.setAttribute(n, new Lent(E, TYPES[t], p, nv * z, z, t > 0, this)); });
    if (ix) g.setIndex(new Lent(E, w === 2 ? Uint16Array : Uint32Array, ix >>> 0, ni, 1, false, this)); return g;
  }
  // its tree's nodes: where each is in the vehicle, what paint
  nodes() { const N = this.shop.see(this.V, 0), D = new Float64Array(N.b), I = new Int32Array(N.b); return { n: N.n, at: (k) => new THREE.Matrix4().fromArray(D, (k * N.z) / 8 + 10), paint: (k) => I[(k * N.z) / 4 + 56], shape: (k) => I[(k * N.z) / 4 + 55], part: (k) => I[(k * N.z) / 4 + 53] }; }
  // one that's scenery (drawn with `lump`), as meshes of its own: { group: a mesh a paint, hubs: what turns, each with its prop's disc }
  pieces() {
    const S = this.shop, V = this.V, G = list(S, V, 3), W = list(S, V, 4), R = list(S, V, 5), O = list(S, V, 6), H = list(S, V, 1), N = this.nodes(), group = new THREE.Group(), hubs = [], of = new Map();
    this.box = S.box(V); this.parts = Int32Array.from({ length: N.n }, (_, k) => N.part(k)); this.tops = Array.from({ length: S.parts(V) }, () => -1); { const P = list(S, V, 2); for (let k = 0; k < P.n; k++) this.tops[k] = P.row(k)[1]; }
    const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = !m.transparent; o.receiveShadow = true; return o; };
    const hubAt = (node) => { let h = of.get(node); if (!h) { of.set(node, (h = new THREE.Group())); h.userData.part = this.parts[node]; N.at(node).decompose(h.position, h.quaternion, h.scale); hubs.push(h); group.add(h); } return h; };
    for (let k = 0; k < G.n; k++) { // (a stretch of a list with its own place: a mesh)
      const L = G.row(k), [paint, , , first, n, nv, ni, w] = L, whole = this.geometry(L, 8, nv, ni, w, L[8 + LOT.length], LOT), m = this.material(paint), liveried = (flagsOf(S.E, paint) & DID.LIVERY) !== 0, rows = new Map(); for (let i = first; i < first + n; i++) { const r = R.row(i); if (!rows.has(r[0])) rows.set(r[0], []); rows.get(r[0]).push(r); }
      for (const [row, L] of rows) { const v0 = L[0][1], v1 = L.at(-1)[1] + L.at(-1)[2], i0 = L[0][3], i1 = L.at(-1)[3] + L.at(-1)[4], g = new THREE.BufferGeometry(); for (const [a, A] of Object.entries(whole.attributes)) g.setAttribute(a, new THREE.BufferAttribute(A.array.slice(v0 * A.itemSize, v1 * A.itemSize), A.itemSize, A.normalized));
        g.setIndex(new THREE.BufferAttribute(whole.index.array.slice(i0, i1).map((v) => v - v0), 1)); const node = W.row(row)[0]; if (liveried) g.setAttribute('livPos', node < 0 ? g.attributes.position : g.attributes.position.clone().applyMatrix4(N.at(node))); (node < 0 ? group : hubAt(node)).add(mesh(g, m)); }
    }
    for (let k = 0; k < O.n && hubs.length; k++) { const [node, what, part] = O.row(k); if (what !== SOLO.DISC) continue; const h = hubs.find((x) => x.userData.part === part), s = H.row(N.shape(node)); if (h) { const o = mesh(this.geometry(s, 0, s[9], s[10], s[11], s[8], SHAPE).clone(), this.material(N.paint(node))); o.userData.isDisc = true; o.matrixAutoUpdate = false; o.matrix.copy(h.matrix.compose(h.position, h.quaternion, h.scale)).invert().multiply(N.at(node)); h.add(o); } }
    return { group, hubs };
  }
  // what moves of it and what's drawn by itself, as the page has it
  gather() {
    const S = this.shop, V = this.V, G = list(S, V, 3), W = list(S, V, 4), R = list(S, V, 5), O = list(S, V, 6), N = S.see(V, 0), NI = new Int32Array(N.b), ND = new Float64Array(N.b), H = list(S, V, 1), at = new Float64Array(W.n * 32);
    for (let r = 0; r < W.n; r++) { const [node, flip] = W.row(r), o = (node * N.z) / 8 + 10; for (let k = 0; k < 16; k++) at[r * 16 + k] = at[(r + W.n) * 16 + k] = flip && k < 3 ? -ND[o + k] : ND[o + k]; }
    this.rows = Array.from({ length: W.n }, (_, r) => NI[(W.row(r)[0] * N.z) / 4 + 53]); /* (whose each is) */
    this.at = at; const legs = new Set(); for (let k = 0; k < G.n; k++) if (G.row(k)[2]) legs.add(G.row(k)[2] - 1); this.legs = [...legs].map((part) => ({ part, plane: new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6) })); /* (legs that fold away, cut off at the skin as they do) */ this.parts = Int32Array.from({ length: N.n }, (_, i) => NI[(i * N.z) / 4 + 53]); /* (whose each node is) */ this.tops = Array.from({ length: S.parts(V) }, () => -1); { const P = list(S, V, 2); for (let k = 0; k < P.n; k++) this.tops[k] = P.row(k)[1]; }
    this.solos = Array.from({ length: O.n }, (_, k) => { const [node, what, part, live] = O.row(k), b = (node * N.z) / 4 + 52, shape = NI[b + 3], paint = NI[b + 4], s = H.row(shape), g = this.geometry(s, 0, s[9], s[10], s[11], s[8], SHAPE), q = { node, what, part, live, paint, seen: true, near: (NI[b + 6] & 8) !== 0, stored: s[14], up: NI[b], cone: () => { const g = FILE_().H.geos[s[14]]?.q; return g ? { ...coneOf(g), z: ND[(node * N.z) / 8 + 2] } : null; } };
      if (what === SOLO.HUD) { const E = S.E; E.areset(); const at = E.hudBoxes(V, node) >>> 0, B = new Float64Array(E.memory.buffer, at, 19), boxes = Array.from({ length: B[0] }, (_, i) => [...B.subarray(1 + i * 6, 7 + i * 6)]); q.mesh = collimatedHud({}, this.root, g, { occluders: boxes }); }
      else { const p = S.E.paintAt(paint) >>> 0, c = new Float64Array(S.E.memory.buffer, p, 17); q.matrix = new THREE.Matrix4(); q.visible = true; q.colour = [c[0], c[1], c[2]]; q.clear = c[16]; return q; }
      q.matrix = q.mesh.matrix; q.mesh.matrixAutoUpdate = false; q.mesh.frustumCulled = false; return q; });
  }
  // its lists as three's meshes have them (tests; pieces above): a paint's vertices, each stretch of them a row of the table's
  get batch() { return (this._batch ||= { batches: this.lots(list(this.shop, this.V, 3), list(this.shop, this.V, 5)), rows: this.rows.length * 2 }); }
  // node -> the points and corners of what's drawn by itself there (tests)
  solidOf() { const S = this.shop, N = this.nodes(), H = list(S, this.V, 1); return (k) => { const s = H.row(N.shape(k)), n = s[8] ? s[10] : s[9]; return { P: new Float32Array(S.E.memory.buffer, s[0] >>> 0, s[9] * 3).slice(), ix: s[8] ? new (s[11] === 2 ? Uint16Array : Uint32Array)(S.E.memory.buffer, s[8] >>> 0, n).slice() : null, n }; }; }
  // a knocked part's
  hurtLots(part) { const h = this.hurt.get(part); return h && this.lots(rowsOf(h.G), rowsOf(h.R), this.rows.length); }
  // lots G and their runs R as batches; up: how much further down the table their rows are
  lots(G, R, up = 0) {
    return Array.from({ length: G.n }, (_, g) => { const L = G.row(g), [paint, , fold, first, n, nv, ni, w] = L, runs = Array.from({ length: n }, (_, k) => { const [row, vs, vc, is, ic] = R.row(first + k); return { id: row + up, part: row + up, vs, vc, is, ic }; });
      return { material: this.material(paint), geometry: this.geometry(L, 8, nv, ni, w, L[8 + LOT.length], LOT), ranges: () => runs, at: this.at, fold: fold ? { part: fold - 1 } : null }; });
  }
  // ---------- hurt ----------
  // (a part knocked about or burnt is drawn from lists of its own: its rows of the table go out and the same again, further down, come on)
  // a knock at a point, which way, in the vehicle's own space -> whether it reached anything of the part's
  dent(part, at, way, amount) { if (!dent(this.V, this.shop.E, part, at, way, amount)) return false; this.sore.add(part); return true; }
  scorch(part) { this.shop.E.vehicleScorch(this.V, part); this.sore.add(part); }
  // from a seat of part: its linings L (Shop.view) out of the way and its skin seen from inside, or as it was
  open(part, L, on) { this.shop.opened(this.V, L, on); this.sore.add(part); this.again(9); }
  // a part there or not (its people, its loose pieces too)
  show(part, on) { this.craft.set(this.tops[part], { seen: on }); this.craft.again(); this.place(); }
  // the knocked ones' lists made again, `most` of them (a frame's: a crash knocks many at once, over and over)
  again(most = 2) {
    for (const k of this.sore) { if (most-- <= 0) break; this.sore.delete(k); const { G, R } = this.shop.hurt(this.V, k), n = this.rows.length, was = this.hurt.get(k); this.hurt.set(k, { G, R }); if (!was) this.rows.forEach((p, r) => { if (p === k) { this.craft.row(r, false); this.craft.row(r + n, true); } }); this.craft.again(); }
  }
  // a part as good as new, and back where it was
  mend(part) {
    const n = this.rows.length; this.sore.delete(part); this.shop.E.vehicleMend(this.V, part); if (this.hurt.delete(part)) this.rows.forEach((p, r) => { if (p === part) { this.craft.row(r, true); this.craft.row(r + n, false); } });
    this.off.delete(part); this.craft.put(this.tops[part], null); this.craft.set?.(this.tops[part], { on: true });
  }
  // parts broken off, lying in group g (Debris: a child of the scene): where each is on it, kept
  apart(parts, g) { const G = _m.copy(g.matrixWorld).invert().multiply(this.root.matrixWorld).clone(); for (const k of parts) { const m = new THREE.Matrix4(); this.craft.at(this.tops[k], m); this.off.set(k, { g, m: m.premultiply(G) }); } this.lie(); }
  // where they lie now, once the vehicle and they have moved
  lie() { if (!this.V || !this.off.size) return; if (this.sore.size) this.again(); this.root.updateMatrixWorld(true); const B = this.root.matrixWorld.clone().invert(), M = new THREE.Matrix4(); for (const [k, { g, m }] of this.off) { g.updateMatrixWorld(true); this.craft.put(this.tops[k], M.multiplyMatrices(B, g.matrixWorld).multiply(m), true); } this.craft.again(); this.place(); this.root.updateMatrixWorld(true); }
  // its loose pieces and its people put where the tree has them now
  place() {
    const C = this.craft; for (const q of this.solos) { const on = C.at(q.node, q.matrix); q.visible = on && q.seen; if (q.scale) q.matrix.scale(q.scale); if (q.mesh) { q.mesh.visible = q.visible; q.mesh.matrixWorldNeedsUpdate = true; } } for (const c of this.crew) { c.root.visible = C.at(c.node, c.root.matrix) && !c.hidden; c.root.matrixWorldNeedsUpdate = true; } if (this.hung) for (const { node, mesh } of this.hung) { if (node < 0) continue; if (!C.at(node, mesh.matrix)) mesh.matrix.makeScale(0, 0, 0); mesh.matrixWorldNeedsUpdate = true; }
  }
  // a frame on, its numbers moved (Aircraft.seen, the hangar's control check): what turns, turned; folding legs cut off at the skin
  step(dt, glow) {
    if (!this.V) return; const C = this.craft; if (this.sore.size) this.again(); C.step(dt, glow); if (C.discs) C.discs.forEach((_, i) => { const [part, clear] = C.disc(i); for (const q of this.solos) if (q.what === SOLO.DISC && q.part === part) q.clear = clear; }); this.place(); this.root.updateMatrixWorld(true);
    for (const { part, plane } of this.legs) { if (!C.ac || C.ac.gearT > 0.999 || this.off.has(part)) { plane.constant = 1e6; continue; } /* (fully down, or lying somewhere: no cut) */ C.at(this.tops[part], _m); _m.premultiply(this.root.matrixWorld); plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, -1, 0).transformDirection(_m), new THREE.Vector3(0, -0.03, 0).applyMatrix4(_m)); }
  }
  // where its folding legs are cut off now: [part, a plane in the world] each
  folds() { return (this.legs || []).map(({ part, plane: { normal: n, constant } }) => [part, n.x, n.y, n.z, constant]); }
  // what a ray in the world meets of it first, its people too: { point, normal (the world's), part }
  meets(ray) {
    const W = this.root.matrixWorld, r = ray.clone().applyMatrix4(_m.copy(W).invert()), h = this.shop.ray(this.V, r.origin.toArray(), r.direction.toArray()); let out = h && { point: h.point.applyMatrix4(W), normal: h.normal.transformDirection(W), part: h.part, d: 0 }; if (out) out.d = out.point.distanceTo(ray.origin);
    for (const q of this.crew) { if (!q.root.visible) continue; const x = q.who.ray(q.root.matrixWorld, ray.origin, ray.direction); if (x && (!out || x.t < out.d)) out = { point: ray.at(x.t, new THREE.Vector3()), normal: x.normal, part: q.part, d: x.t }; } return out;
  }
  // a mesh of the page's own, or a group of them, hung on a node of it, there for as long as that is (`visible` its owner's business); node: -1: where it already lies in the whole
  hang(node, mesh) { if (node >= 0) mesh.matrixAutoUpdate = false; (this.hung ||= []).push({ node, mesh }); this.root.add(mesh); }
  unhang(mesh) { this.hung = (this.hung || []).filter((h) => h.mesh !== mesh); mesh.parent?.remove(mesh); }
  // parts gone for good (their debris cleared away)
  lost(parts) { if (this.V) { for (const k of parts) if (this.off.delete(k)) { this.craft.put(this.tops[k], null); this.craft.set(this.tops[k], { on: false }); } this.craft.again(); this.place(); } }
  // whether it has displays that follow it, seen from its cockpit (displays.js)
  get hasLive() { return this.panels.length > 0 || this.solos.some((q) => q.what >= SOLO.LIVE && q.what <= SOLO.HUD); }
  // the loose pieces of a kind a part has
  of(part, what) { return this.solos.filter((q) => q.part === part && q.what === what); }
  // the space it takes up, its people with it, in the world
  bounds(out = new THREE.Box3()) { this.root.updateWorldMatrix(true, true); if (!this.box.isEmpty()) out.union(this.box.clone().applyMatrix4(this.root.matrixWorld)); const v = new THREE.Vector3(); for (const c of this.crew) if (c.root.visible) { const b = c.who.bones; for (let i = 0; i < 54; i += 3) { v.fromArray(b, i).applyMatrix4(c.root.matrixWorld); out.expandByPoint(v.addScalar(0.12)); out.expandByPoint(v.addScalar(-0.24)); } } return out; }
  // its triangles, where they are in the world: { n, p: 9 numbers each, how (shop.js soup) }
  shape() { this.root.updateWorldMatrix(true, false); const { n, p, how, node } = this.shop.soup(this.V), e = this.root.matrixWorld.elements, q = new Float32Array(n * 9); for (let i = 0; i < n * 9; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; q[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; q[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; q[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; } return { n, p: q, how: how.slice(), part: Int32Array.from(node, (k) => this.parts[k]) }; }
  // what a launch stand is sized by, stood as its root is: { c: its middle, Rf: the footprint of its lower third, yRest: where it rests, y0, y1: its ends, reach: a swing arm's } (kern/build/solid.h), or null
  stood() { this.root.updateWorldMatrix(true, false); const E = this.shop.E; E.areset(); const p = E.vehicleStand(this.V, this.shop.put(Float64Array.from(this.root.matrixWorld.elements))) >>> 0; if (!p) return null; const [x, y, z, Rf, yRest, y0, y1, reach] = new Float64Array(E.memory.buffer, p, 8); return { c: new THREE.Vector3(x, y, z), Rf, yRest, y0, y1, reach }; }
  near(on) { this.craft.near(on); for (const q of this.solos) if (q.near) q.seen = on; } // (as aboard.js had it)
  // done with
  end() {
    if (!this.V) return; gone.unregister(this); this.craft?.end(); this.aboard?.end(); for (const p of this.panels) { this.shop.paints.pics[p.pic] = undefined; p.end(); } for (const m of this.held) m.dispose(); for (const c of this.crew) c.who.end(); this.shop.end(this.V); dropWorks(this.shop.E); this.V = 0; this.root?.clear();
  }
}
