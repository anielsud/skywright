// The roads that are drawn today's way (outside the baked layout, and its bridges and tubes everywhere), the page's side of kern/roadTiles.h, which has them by tile: what is made
// and when, left out or placed again, and the jobs' arrays. Here: the network handed over once; the messages to a worker, the frame's share of time; the materials, which
// the layers (gfx/layers/roads.js, roadStructures.js) read their numbers from. World.roadGroup is the Place they are shown by, its userData this.
//   update(cam, ms, within)   the tiles in reach made nearest first for up to ms milliseconds (null: the frame's share, frameBudget.js; under the test stepper ms tiles, whole);
//                             those within `within` m now, on the page. true once every one of those is there
//   fresh(who), took(who)     what a layer hasn't had yet, and that it has
// Jobs run in the stream pool's workers (roadJobs.js); under the test stepper, in Node and with ?roadworker=0 in the World's own module, where the ground is.
import * as THREE from 'three';
import { Place } from '../../../../src/place.js';
import { STEP } from '../../../../src/stepClock.js';
import { grant, spent } from '../../../../src/frameBudget.js';
import { RoadJobs, WAIT } from './roadJobs.js';
import { WorldK } from '../../../../src/worldK.js';
import { putIn, outOf, blockOut } from '../../../../src/kernMod.js';
import { glowTexture as glow } from '../../../../src/materials.js';
import { mergeGeometries } from '../../../../vendor/addons/BufferGeometryUtils.js';
import { REGION, roadStyle, tarmacMaterial, shoulderMaterial, sidewalkMaterial, pathMaterial } from '../../../../src/roadSurface.js';
import { colsOf } from '../../../../src/netCols.js';
import { PAVE } from '../../../../src/roadgrade.js';
import { TARMAC_LIFT } from '../../../../src/junctions.js';
import { copyLook } from '../../../../src/matLook.js';
import { skirtWidth } from '../../../../src/roads.js';
import { findJunctions } from '../findJunctions.js';

export const RIBBONS = 1, STRUCTURES = 2; // (the layers that draw them: kern/roadTiles.h)
export const STRUCT_PIECE = 250; // (m: the squares a tile's bridges and tubes are drawn by)
const RW_ON = !(typeof location !== 'undefined' && /[?&]roadworker=0\b/.test(location.search || ''));
const ROAD_D = { low: 4000, medium: 6000, high: 9000, ultra: 12000 }; // (road tiles drawn out to: past it the ground photo shows the roads)
// A tile's sub-pixel detail is left out past this (m): a city pavement's kerb face (15 cm); past twice this, the street lamps' posts (their glow stays); past three times, the
// pavements (a few pixels wide there: the ground photo shows them)
const DETAIL_D = { low: 500, medium: 600, high: 1200, ultra: 1500 };
const F = { minor: 4, real: 8, closed: 16, baked: 32, rail: 128, highway: 256, street: 512, lane: 1024, mountain: 2048, tunnel: 4096 }, KINDS = ['', 'main', 'street', 'highway']; // (kern/roads.h R_*, roadTiles.h RD_*)
const T = { city: 1, walk: 2, deck: 4, skirts: 8, mapped: 16, layout: 32, measured: 64, rs: 128 }; // (kern/roads.h T_*)
const flagsOf = (rd) => (rd.minor ? F.minor : 0) | (rd.real ? F.real : 0) | (rd.closed ? F.closed : 0) | (rd.baked ? F.baked : 0) | (rd.lane ? F.lane : 0) | (rd.mountain ? F.mountain : 0) | (rd.tunnel ? F.tunnel : 0) | (rd.kind === 'rail' ? F.rail : rd.kind === 'highway' ? F.highway : rd.kind === 'street' ? F.street : 0);
const f64 = (a) => Float64Array.from(a), i32 = (a) => Int32Array.from(a);
// a network without junction nodes (roads.js findJunctions' lists): each road's junctions, as the job has them
function flatJunctions(L) {
  const start = new Int32Array(L.length + 1), J = [], code = (j, r) => Math.round((r ?? j.r) * 16) * 32 + (j.stop ? 1 : 0) + (j.walk ? 2 : 0) + (j.side >= 0 ? 4 : 0) + (j.side <= 0 ? 8 : 0) + (j.box ? 16 : 0);
  L.forEach((a, k) => { for (const j of a) J.push(j.s, j.r, code(j, j.rA), code(j, j.rB)); start[k + 1] = J.length / 4; }); return [start, f64(J)];
}

export class RoadsK {
  constructor(w, net) {
    this.w = w; this.net = net; this.p = 0; this.gen = null; this.known = this.gone = false; const loc = w.loc, q = w.qName;
    this.jobs = new RoadJobs(w, RW_ON); this.off = w.layout?.onActive((b) => { if (this.p) this.E.rgOver(this.p, b.x0, b.z0, b.x1, b.z1, STEP.on ? 1 : 0); }); /* (a baked layout chunk's surface arrived, #294: the lamps over it placed again on it) */
    // ---- the materials
    const std = (o) => new THREE.MeshStandardMaterial(o), region = (this.region = REGION[loc.id] || 'ch'), lean = q === 'low', city = !!loc.city, C = colsOf(net);
    const skirt = std({ roughness: w.patchMat.roughness, metalness: 0 }); /* (not clone(): that JSON-copies userData, the terrain textures) */ copyLook(skirt, w.patchMat); Object.assign(skirt, { defines: w.patchMat.defines, userData: w.patchMat.userData, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); // (embankments, drawn as the terrain is where its grid is too coarse to show them)
    const used = new Set([...(C.props || net.roads).filter((r) => r.minor).map((r) => r.surf || 0), ...(net.areas || []).map((a) => a.surf || 0)]), KERB_D = DETAIL_D[q] ?? 1000, D = ROAD_D[q] ?? 10000;
    const tarmac = tarmacMaterial(region, { city, lean }), shoulder = shoulderMaterial(region, { lean }), walk = city ? sidewalkMaterial({ lean }) : null, deck = w.layout ? tarmacMaterial(region, { city, layout: true, lean }) : null, path = used.has(1) || used.has(2) ? pathMaterial(region, { lean }) : null; // (deck: decks' and tubes' carriageways, #294; path: ways off the street network and plazas, where there are any but tarmac ones)
    w.layout?.clip(tarmac, shoulder, skirt, walk, path, deck); // (inside a baked layout chunk the layout draws the roads, a deck's and a tube's carriageway too, #294, #358)
    this.ribbonMats = { tarmac, deck, shoulder, walk, path, skirt, KERB_D, WALK_D: KERB_D * 3 };
    this.lampMat = new THREE.PointsMaterial({ size: 3, color: new THREE.Color(3.2, 2.2, 1.1), map: glow(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    this.structs = { concrete: std({ color: 0x9a978f, roughness: 0.8, side: THREE.DoubleSide }), tubeMat: std({ color: 0x6e6c66, emissive: 0x2a2924, roughness: 0.9, side: THREE.DoubleSide }), tubeLight: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.9, 1.3), toneMapped: false }), poleMat: std({ color: 0x8a8e94, metalness: 0.6, roughness: 0.45 }), lampMat: this.lampMat,
      poleGeo: mergeGeometries([new THREE.CylinderGeometry(0.07, 0.12, 7.4, 6).translate(0, 3.5, 0), new THREE.BoxGeometry(0.08, 0.08, 1.5).translate(0, 7.15, 0.65), new THREE.BoxGeometry(0.28, 0.12, 0.6).translate(0, 7.05, 1.25)]), TILE: loc.roads?.chunk || 2000, D, POLE_D: KERB_D * 2 };
    this.update = (cam, ms = null, within = 0) => this.frame(cam, ms, within); // (an own one: node/world.mjs puts its own round it)
  }
  // ---- the network into the World's module, at the first frame: in once
  start() {
    if (this.p || this.gone) return !!this.p; const { w, net, region } = this, K = WorldK.of(w), E = (this.E = K.E), C = colsOf(net), { loc, layout: LY, qName: q } = w, chunk = loc.roads?.chunk, city = !!chunk, S = this.structs, R = C.R, roads = net.roads;
    E.areset(); const at = (A) => (A.length ? putIn(E, A, E.aalloc) : 0), mapped = !!w.real?.mapBmp && (q === 'low' || q === 'medium'), pave = KINDS.map((k) => PAVE[k] ?? 3.5), lift = KINDS.map((k) => TARMAC_LIFT[k] ?? 0.04); // (mapped: with the layout's ground map, #521)
    const flags = (loc.city ? T.city : T.skirts) | (this.ribbonMats.walk ? T.walk : 0) | (this.ribbonMats.deck ? T.deck : 0) | (LY && mapped ? T.mapped : 0) | (LY ? T.layout : 0) | (w.real?.structures ? T.measured : 0) | (w.roadSurf ? T.rs : 0), tier = { low: 0, medium: 1, high: 2, ultra: 2 }[q] ?? 0; // (bridges' detail, #603 step 4c: 0 Low, 1 Medium (edge girders), 2 High and Ultra (railings too))
    const p = (this.p = E.rgNew(at(f64([S.TILE, S.D, skirtWidth(w.hStep), q === 'ultra' ? 2.4 : 4, STRUCT_PIECE, chunk || 0, LY?.size || 0, city ? 1 : 0, region === 'us' ? 1 : 0, tier, flags, mapped ? 1 : 0, q === 'low' ? 1 : 0, ...pave, ...lift])), R, C.P, at(C.start), at(C.any)) >>> 0);
    [C.x, C.y, C.z].forEach((V, c) => { const n = 1 << 16; for (let i = 0; i < C.P; i += n) { E.areset(); const A = V.subarray(i, Math.min(C.P, i + n)); E.rgPoints(p, c, i, A.length, at(A)); } }); E.areset(); if (C.P) E.rgFlags(p, at(C.pf));
    const W = new Float64Array(R * 2), I = new Int32Array(R * 4), sa = [], sn = []; for (let k = 0; k < R; k++) { const rd = roads[k]; W[k * 2] = rd.width; W[k * 2 + 1] = rd.cls ?? 2; I[k * 4] = flagsOf(rd); I[k * 4 + 1] = Math.max(0, KINDS.indexOf(rd.kind)); I[k * 4 + 2] = rd.minor ? 0 : roadStyle(region, rd, city); I[k * 4 + 3] = rd.surf || 0; if (rd.skew) for (const [i, phi] of rd.skew) if (phi) { sa.push(k, i); sn.push(Math.tan(phi), Math.cos(phi), Math.sin(phi)); } }
    E.areset(); E.rgRoads(p, at(W), at(I), sa.length / 2, at(i32(sa)), at(f64(sn)));
    // (the junctions: their boxes and what they're made of, their nodes, their arms' clearances; the plazas)
    const L = net.junctions || [], bi = [], bd = [], bk = [], mi = [], md = [], mt = [], bn = [], ba = [], ar = []; L.forEach((B, b) => {
      bi.push(B.box.length / 2, B.ks.size ?? B.ks.length); for (const v of B.bb) bd.push(v); for (const v of B.box) bd.push(v); bk.push(...B.ks); mi.push(B.vtx.length / 2, B.tris.length, B.pave.length); md.push(B.x, B.z, (B.nd * 7.31) % 97); for (const A of [B.vtx, B.hy, B.lift]) for (const v of A) md.push(v); for (const v of B.tris) mt.push(v); for (const A of B.pave) { mi.push(A.length); for (const v of A) md.push(v); }
      for (const nd of B.nds) bn.push(nd, b); for (const [key, r] of B.r) if (r != null) { const [k, j, s] = key.split(':').map(Number); ba.push(b, k, j, s); ar.push(r); } });
    const put = (A, V) => [at(V(A)), A.length]; E.areset(); E.rgJunctions(p, L.length, at(i32(bi)), ...put(bd, f64), ...put(bk, i32), ...put(mi, i32), ...put(md, f64), ...put(mt, i32)); E.rgNodes(p, at(C.jStart), at(C.jj), bn.length / 2, at(i32(bn)), ar.length, at(i32(ba)), at(f64(ar)));
    const A = net.areas || [], ai = [], ad = []; for (const a of A) { const r = a.ring, s = a.surf ?? 1; ai.push(r.length / 2, a.surf || 32, s === 1 || s === 2 ? 1 : 0); ad.push(...a.bb, Math.abs(r[0] * 0.37 + r[1] * 0.11) % 97); for (const v of r) ad.push(v); } E.areset(); E.rgPlazas(p, A.length, at(i32(ai)), at(f64(ad)), ad.length);
    if (LY) { const G = w.layBaked || w.layGrid(), ks = i32([...LY.index.values()].flatMap((c) => [c.ix, c.iz])); E.areset(); E.rgLayout(p, G.i0, G.j0, G.n, G.m, at(G.b), at(ks), ks.length / 2); }
    this.n = E.rgTiles(p); E.atrim(); K.ends.add((this.over = () => { this.p = 0; this.dispose(); })); this.K = K; return true;
  }

  // ---- a frame
  frame(cam, ms, within) {
    if (!this.start()) return true; const { E, p } = this, x = cam.x, z = cam.z; if (ms == null && !within && !this.gen && E.rgStill(p, x, z)) return true;
    const t0 = performance.now(), step = STEP.on, todo = E.rgLook(p, x, z, within, step ? 1 : 0); let n = 0; if (ms == null) ms = todo ? grant('roads', 4) : 4; const over = () => (step ? n >= Math.max(1, ms) : performance.now() - t0 > ms);
    for (;;) {
      if (!this.gen) { if (!E.rgBegin(p, over() ? 1 : 0, within)) break; this.gen = this.make(); }
      /* (wanted now: built to the end, on the page; under the stepper to the end too) */
      const now = step || (within > 0 && E.rgNear(p) <= within), sig = now && !RoadJobs.inline() ? 'page' : undefined; let r; do r = this.gen.next(sig); while (!r.done && !((r.value === WAIT && !sig) || (!now && over()))); if (!r.done) break; this.gen = null; if (!this.p) return true; n++;
    }
    if (!this.gen && !over() && E.rgRest(p)) this.gen = this.make(); // (what the layout covered of a tile, now the camera has left it: from the next frame, as a tile)
    while (E.rgAgain(p) && !over()); // (the lamps over chunks arrived since: a road's at least a frame, #469)
    spent('roads'); return !!E.rgEnd(p, n, within);
  }
  // the tile in hand made, a generator: frame resumes it within its time
  *make() {
    const { E, p } = this; if (!this.known) { const r = yield* this.jobs.run('net', () => this.trim(blockOut(E, E.rgNetOut(p))), () => this.trim(E.rgNetHere(p) >>> 0)); if (!r || !this.p) return; if (!this.known) this.knows(this.held(r)); }
    let B = 0; if (E.rgHas(p)) { const r = yield* this.jobs.run('tile', () => this.trim(blockOut(E, E.rgOut(p))), () => this.trim(E.rgHere(p) >>> 0)); if (!r || !this.p) return; B = this.held(r); }
    let t0 = performance.now(); while (E.rgLamps(p)) if (performance.now() - t0 > 2) { yield; if (!this.p) return; t0 = performance.now(); }
    E.rgDone(p, B);
  }
  trim(v) { this.E.atrim(); return v; } // (a job's working room isn't kept)
  // an answer where the module has it: made there, or a worker's put there
  held(r) { return r.B ? putIn(this.E, new Uint8Array(r.B)) : r; }
  knows(B) { const { E, net } = this; E.rgNet(this.p, B); this.known = true; if (!colsOf(net).jj.length) { const [s, J] = flatJunctions(findJunctions(net.roads, this.region, !!this.w.loc.roads?.chunk)); E.areset(); E.rgFound(this.p, putIn(E, s, E.aalloc), putIn(E, J, E.aalloc)); } E.atrim(); }
  busy() { return !!this.p && !!this.E.rgBusy(this.p); } // (a tile left to build from where the camera is: tools/test/restart.js)

  // ---- to be drawn: [{ tile, at, bytes: its block in E's memory (0: its lamps), poles, heads: where, n: how many lamps }]
  fresh(who) { const { E, p } = this; if (!p) return []; const n = E.rgFresh(p, who); if (!n) return []; const V = outOf(E, Uint32Array, E.rgTold(p), n * 6); return Array.from({ length: n }, (_, k) => ({ tile: V[k * 6], at: V[k * 6 + 1], bytes: V[k * 6 + 2], poles: V[k * 6 + 3], heads: V[k * 6 + 4], n: V[k * 6 + 5] })); }
  took(who) { if (this.p) this.E.rgTook(this.p, who); }
  // (World.dispose: the jobs with the flight, their lanes given back)
  dispose() { this.gone = true; this.jobs.dispose(); this.off?.(); this.gen = null; if (this.p) { this.K.ends.delete(this.over); this.E.rgFree(this.p); } this.p = 0; }

  // ---- for tools and tests: the tiles; any roads, structures, junction boxes and plazas as a job (its block, to be sent) and made here (its answer's)
  get tiles() {
    if (!this.start()) return []; const { E, p } = this, S = this.structs.TILE; return (this.list ||= Array.from({ length: this.n }, (_, i) => {
      const at = (q) => new Float64Array(E.memory.buffer, E.rgTile(p, i) >>> 0, 8)[q], of = (c) => { const n = at(3 + c); return Array.from(new Int32Array(E.memory.buffer, E.rgOf(p, i, c) >>> 0, n)); }, x = at(0), z = at(1);
      return { i, x, z, key: Math.floor(x / S) + ',' + Math.floor(z / S), get built() { return !!at(2); }, roads: of(0), juncs: of(1), plazas: of(2), get left() { return Array.from({ length: at(6) }, (_, k) => { const v = E.rgLeft(p, i, k); return [v >> 28, v & 0xfffffff]; }); }, get posts() { const n = at(7); return n ? outOf(E, Float32Array, E.rgPosts(p, i), n * 4) : new Float32Array(0); } }; }));
  }
  ready() { this.start(); if (!this.known) { this.knows(this.E.rgNetHere(this.p) >>> 0); } return this; }
  any(L, near, here) { const { E, p } = this.ready(); E.atrim(); const l = putIn(E, i32(L.flat())), n = putIn(E, i32(L.map((a) => a.length))), r = E.rgAny(p, l, n, near, here) >>> 0; E.hfree(l); E.hfree(n); return r; }
  packed(ks, structs = [], js = [], as = [], near = -1) { const q = this.any([ks, structs, js, as], near, 0); return q ? blockOut(this.E, q) : null; }
  made(ks, structs = [], js = [], as = [], near = -1) { const { E } = this, q = this.any([ks, structs, js, as], near, 1); if (!q) return null; const B = outOf(E, Uint8Array, q, new Uint32Array(E.memory.buffer, q - 16, 1)[0]).buffer; E.hfree(q); return B; }
  junctionsOf(k) { this.ready(); const { E, p } = this, J = E.rgJunctionsAt(p, k) >>> 0, [a, b] = new Float64Array(E.memory.buffer, E.answer() >>> 0, 2); return outOf(E, Float64Array, J + a * 32, (b - a) * 4); }
}
export function roadPlace(w, net) { const G = new Place('roads'); G.userData = new RoadsK(w, net); return G; }
