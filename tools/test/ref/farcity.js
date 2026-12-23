// The far city (#493): every building of a real city drawn past the reach of its detailed buildings (realCity.js), so
// the whole city stands to the horizon on every tier, from a baked file (tools/bake/farcity.mjs: farcity.bin.gz):
//  - boxes: each building a box (its footprint's min-area rectangle, ground to top), merged per city.bin tile (1 km),
//    in classes by height (low | tall < 35 | 35-70 | 70-150 | >= 150 m), so what a tile draws is one draw range: from
//    after its low buildings once its low tile is built (CityScenery's t.low), up to the height level its tall group
//    already draws (realCity.js update: tallFrom). Nothing is drawn twice, nothing left out.
//  - relief: past RELIEF_D, a group of G x G tiles' low buildings drawn as the city's 2.5D relief (cells of RES m: the
//    highest building's top in each, tops of one height merged into rectangles, walls between), coarser past MID_D,
//    once none of its tiles has its low buildings built (otherwise its tiles draw their boxes, made before the relief
//    gives way); its tall buildings then boxes per tall group, the classes below what that group draws (one range).
//    Levels with the tall buildings below 35, 70 and 150 m in them too (FAR_CITY.C), each drawn where the tall group
//    draws only what's above (boxes then only for the classes between, if any: #498, mid-rise boxes were most of the
//    layer's triangles).
// One flat-shaded program (Lambert, normals from the screen derivatives, vertex colours, the fog as every material has it:
// shaders.js installFog), no shadows. Meshes made a few at a time, nearest first, within the frame's share; freed again far away.
import * as THREE from 'three';
import { FOG, LEAN_U } from './shaders.js';
import { freeze } from './freeze.js';
import { cityMatrix, posBox, boxToWorld } from './cityDraw.js';
import { openWords } from './gunzip.js';

// (bake: tools/bake/farcity.mjs) G: tiles a relief group a side; RES: its cells (m) at each level; HQ: heights rounded to (m);
// FILL: a footprint filling less of its rectangle than this has the rectangle shrunk to its area
export const FAR_CITY = { G: 2, RES: [31.25, 62.5, 62.5, 31.25, 62.5], HQ: [3, 6, 6, 3, 6], C: [1, 1, 4, 2, 3], FILL: 0.75 }; // (levels: the classes below C in cells of RES m: 0 fine and 1 coarse, the low buildings; 2 coarse, all below 150 m; 3 fine below 35 m; 4 coarse below 70 m)
// (m) relief past this from a group's square (else boxes); its coarser levels past MID_D; boxes made ahead within
// RELIEF_D + AHEAD, freed past RELIEF_D + FREE; the fine levels' meshes freed past MID_D + FREE
const RELIEF_D = { low: 1600, medium: 1900, high: 3200, ultra: 3600 }, MID_D = { low: 3000, medium: 3300, high: 5000, ultra: 5500 };
const C = FAR_CITY.C, FINE = [0, 3], COARSE = [1, 4, 2], SB = 4; // (the relief levels by fineness; SB: relief groups a block a side)
const AHEAD = 1500, FREE = 3000, FAR_MOVE = 20, BLOCK_LATER = 1e5; // (BLOCK_LATER: a block's mesh made after every group's own: FarCity.update)
// the colours: walls the style's tint times the facade photos' mean (the near buildings' map), roofs the aerial image's
export const FAR_K = { wall: 0.25, roof: 0.45 };
// Settings > Whole city to the horizon (main.js): off, none of it drawn or made
export const FAR_ON = { on: true };
const BOX_I = 30, Q = 8; // (indices a box; position units a metre)

let _mat = null;
export function farCityMaterial() {
  if (_mat) return _mat;
  const m = (_mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, FOG, LEAN_U); // (the fog: shaders.js installFog's chunks, per vertex at Low)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 farRoof; varying vec3 vRoof;').replace('#include <color_vertex>', '#include <color_vertex>\nvRoof = farRoof;');
    // (a face looking up takes the roof's colour: a box's corners are shared by its walls and its roof, BoxBuild)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uLeanSky; uniform vec4 uLeanK; varying vec3 vRoof;')
      .replace('#include <color_fragment>', 'vec3 fUp = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));\ndiffuseColor.rgb *= dot(fUp, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) > 0.5 ? vRoof : vColor;')
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nirradiance += uLeanK.x * uLeanSky; // (the sky light, as the lean buildings have it)');
  };
  m.customProgramCacheKey = () => 'farCity2';
  return m;
}

// farcity.bin: 'SKF1', uint32 header length, JSON header, int16 words
export async function decodeFarCity(z) { const F = await openWords(z, 'SKF1'); return { hdr: F.hdr, w: F.s, need: F.need, get W() { return F.S; } }; } // (z: the file; w: its words, those in that need(a, b) asked for; W: every one in)
// a place's far city, fetched and decoded (null: none baked, or it failed: the city as before)
export async function loadFarCity(id) {
  try {
    const r = await fetch(`assets/real/${id}/farcity.bin.gz`); if (!r.ok) return null;
    return await decodeFarCity(await r.arrayBuffer());
  } catch (e) { console.warn('[farCity]', e); return null; }
}

const un565 = (c, k, out, o) => { c &= 0xffff; out[o] = Math.min(255, Math.round((((c >> 11) & 31) / 31) * k * 255)); out[o + 1] = Math.min(255, Math.round((((c >> 5) & 63) / 63) * k * 255)); out[o + 2] = Math.min(255, Math.round(((c & 31) / 31) * k * 255)); };
// (Rf: the roofs' colours, a box's corners being its walls' and its roof's; none: the colour is the roof's too, one attribute)
// (raw, New mode #642 P2b: the arrays as they are, for a render core record: FarCity.mesh)
function geometry(P, Cl, I, nv, ni, Rf = null, raw = false) {
  if (raw) { const cut = (A) => (A.length === nv * 3 ? A : A.subarray(0, nv * 3)); return { raw: true, nv, ni, P: cut(P), Cl: cut(Cl), Rf: Rf ? cut(Rf) : cut(Cl), I: I.length === ni ? I : I.subarray(0, ni), userData: {} }; }
  const g = new THREE.BufferGeometry(), cut = (A) => (A.length === nv * 3 ? A : A.subarray(0, nv * 3)), col = new THREE.BufferAttribute(cut(Cl), 3, true);
  g.setAttribute('position', new THREE.BufferAttribute(cut(P), 3));
  g.setAttribute('color', col); g.setAttribute('farRoof', Rf ? new THREE.BufferAttribute(cut(Rf), 3, true) : col);
  g.setIndex(new THREE.BufferAttribute(I.length === ni ? I : I.subarray(0, ni), 1));
  g.computeBoundingSphere();
  for (const a of [...Object.values(g.attributes), g.index]) a.onUpload(function () { this.array = new this.array.constructor(0); }); // (static: once on the GPU)
  return g;
}
const idxArr = (nv, n) => (nv > 65535 ? new Uint32Array(n) : new Uint16Array(n));
// boxes (ranges: [word offset, count, the middle their positions are about (x, z)]), positions about (cx, cz): made a
// slice at a time (step(more): until more() says stop; true once done), a dense tile's ~5k boxes being ~5 ms
export class BoxBuild {
  constructor(W, ranges, cx, cz) {
    const n = (this.n = ranges.reduce((s, r) => s + r[1], 0));
    this.W = W; this.ranges = ranges; this.cx = cx; this.cz = cz; this.ri = 0; this.b = 0; this.nv = 0; this.ni = 0;
    this.P = new Int16Array(n * 24); this.Cl = new Uint8Array(n * 24); this.Rf = new Uint8Array(n * 24); this.I = idxArr(n * 8, n * BOX_I);
  }
  step(more) {
    const { W, P, Cl, Rf, I } = this, wc = [0, 0, 0], rc = [0, 0, 0], X = [0, 0, 0, 0], Z = [0, 0, 0, 0];
    for (; this.ri < this.ranges.length; this.ri++, this.b = 0) {
      const [o0, nr, tx, tz] = this.ranges[this.ri], ox = tx - this.cx, oz = tz - this.cz;
      for (; this.b < nr; this.b++) {
        if ((this.b & 127) === 0 && this.b && !more()) return false;
        const o = o0 + this.b * 10, x = ox + W[o] / 8, z = oz + W[o + 1] / 8, hw = W[o + 2] / 8, hl = W[o + 3] / 8, a = W[o + 4] / 10430, g = W[o + 5] / 4;
        const y0 = Math.round((g + W[o + 6] / 4) * Q), y1 = Math.round((g + W[o + 7] / 4) * Q), ux = Math.cos(a), uz = Math.sin(a), v0 = this.nv;
        const ax = ux * hw, az = uz * hw, bx = -uz * hl, bz = ux * hl; // (half the rectangle along each of its axes)
        X[0] = x + ax + bx; Z[0] = z + az + bz; X[1] = x - ax + bx; Z[1] = z - az + bz; X[2] = x - ax - bx; Z[2] = z - az - bz; X[3] = x + ax - bx; Z[3] = z + az - bz;
        un565(W[o + 8], FAR_K.wall, wc, 0); un565(W[o + 9], FAR_K.roof, rc, 0);
        // (8 corners, each with the wall's colour and the roof's: the shader takes the roof's on faces looking up, farCityMaterial)
        for (let k = 0, p = v0 * 3; k < 8; k++, p += 3) {
          const c = k & 3; P[p] = Math.round(X[c] * Q); P[p + 1] = k < 4 ? y0 : y1; P[p + 2] = Math.round(Z[c] * Q); Cl[p] = wc[0]; Cl[p + 1] = wc[1]; Cl[p + 2] = wc[2]; Rf[p] = rc[0]; Rf[p + 1] = rc[1]; Rf[p + 2] = rc[2];
        }
        // (the corners go round counter-clockwise in x, z: from above, clockwise on the screen; the faces wound to face out)
        let ni = this.ni;
        for (let k = 0; k < 4; k++) { const k1 = (k + 1) & 3, A = v0 + k, B = v0 + k1, C = v0 + 4 + k1, D = v0 + 4 + k; I[ni++] = A; I[ni++] = C; I[ni++] = B; I[ni++] = A; I[ni++] = D; I[ni++] = C; } // (bottom k, bottom k1, top k1, top k)
        const r = v0 + 4; I[ni++] = r; I[ni++] = r + 2; I[ni++] = r + 1; I[ni++] = r; I[ni++] = r + 3; I[ni++] = r + 2;
        this.ni = ni; this.nv += 8;
      }
    }
    return true;
  }
  geometry(raw = false) { return geometry(this.P, this.Cl, this.I, this.nv, this.ni, this.Rf, raw); }
}
export function boxGeometry(W, ranges, cx, cz) { const B = new BoxBuild(W, ranges, cx, cz); B.step(() => true); return B.geometry(); }
// a relief group's quads (rg: [level, gi, gj, word offset, tops, walls]), positions about the group's middle; a
// generator (a pause every 512 quads: ReliefBuild). Or several groups' in one mesh (rgs, sb: the groups of a block sb x sb
// groups a side; positions about the block's middle)
export function reliefGeometry(W, rg, r, x0, z0, gs) { const g = reliefGen(W, [rg], r, x0, z0, gs); let v; while (!(v = g.next()).done); return v.value; }
export class ReliefBuild {
  constructor(...a) { this.g = reliefGen(...a); this.out = null; } // (geometry() takes no raw: reliefGen's raw argument decides)
  step(more) { for (;;) { const v = this.g.next(); if (v.done) { this.out = v.value; return true; } if (!more()) return false; } }
  geometry() { return this.out; }
}
function* reliefGen(W, rgs, r0, x0, z0, gs, sb = 1, raw = false) { // (r0: the cells' size; null: each group's level's, FAR_CITY.RES; raw: geometry's)
  const bi = Math.floor(rgs[0][1] / sb) * sb, bj = Math.floor(rgs[0][2] / sb) * sb, h = (sb * gs) / 2;
  let nT = 0, nW = 0; for (const rg of rgs) { nT += rg[4]; nW += rg[5]; }
  const n = nT + nW, P = new Int16Array(n * 12), Cl = new Uint8Array(n * 12), I = idxArr(n * 4, n * 6); let nv = 0, ni = 0;
  // (the indices in blocks by the way they face: -x, -z, tops, +x, +z, so the walls facing away from a camera off to one
  // side of the group are left out of the draw range: FarCity.facing. at: where each block's next quad goes)
  const nf = [0, 0, 0, 0]; for (const rg of rgs) for (let q = 0, o = rg[3] + rg[4] * 6; q < rg[5]; q++, o += 7) nf[W[o]]++;
  const top0 = (nf[1] + nf[3]) * 6, at = [top0 + nT * 6, 0, 0, nf[1] * 6]; at[2] = at[0] + nf[0] * 6; let tAt = top0;
  const fo = [0, nf[1] * 6, top0, top0 + nT * 6, at[2], n * 6]; // (block starts: -x, -z, tops, +x, +z, end)
  let ox = 0, oz = 0; // (the group's corner from the block's middle)
  const vert = (x, y, z, c, k) => { const p = nv * 3; P[p] = Math.round((x + ox) * Q); P[p + 1] = Math.round(y * Q); P[p + 2] = Math.round((z + oz) * Q); un565(c, k, Cl, p); return nv++; };
  // (a quad a b c d, counter-clockwise seen from the side it faces)
  const quad = (a, b, c, d) => { I[ni++] = a; I[ni++] = b; I[ni++] = c; I[ni++] = a; I[ni++] = c; I[ni++] = d; };
  for (const rg of rgs) {
  const [lv, gi, gj, off, nT, nW] = rg, r = r0 ?? FAR_CITY.RES[lv]; ox = (gi - bi) * gs - h; oz = (gj - bj) * gs - h;
  let o = off; ni = tAt;
  for (let q = 0; q < nT; q++, o += 6) {
    if ((q & 511) === 511) yield;
    const xa = W[o] * r, za = W[o + 1] * r, xb = xa + W[o + 2] * r, zb = za + W[o + 3] * r, y = W[o + 4] / 4, c = W[o + 5];
    quad(vert(xa, y, za, c, FAR_K.roof), vert(xa, y, zb, c, FAR_K.roof), vert(xb, y, zb, c, FAR_K.roof), vert(xb, y, za, c, FAR_K.roof)); // (up: seen from above, x right and z down the screen)
  }
  tAt = ni;
  for (let q = 0; q < nW; q++, o += 7) {
    if ((q & 511) === 511) yield;
    if (q === 0 || W[o] !== W[o - 7]) { if (q) at[W[o - 7]] = ni; ni = at[W[o]]; }
    const f = W[o], i = W[o + 1], j = W[o + 2], L = W[o + 3], y0 = W[o + 4] / 4, y1 = W[o + 5] / 4, c = W[o + 6], k = FAR_K.wall;
    if (f === 0) { const x = (i + 1) * r, za = j * r, zb = (j + L) * r; quad(vert(x, y0, zb, c, k), vert(x, y0, za, c, k), vert(x, y1, za, c, k), vert(x, y1, zb, c, k)); }
    else if (f === 1) { const x = i * r, za = j * r, zb = (j + L) * r; quad(vert(x, y0, za, c, k), vert(x, y0, zb, c, k), vert(x, y1, zb, c, k), vert(x, y1, za, c, k)); }
    else if (f === 2) { const z = (j + 1) * r, xa = i * r, xb = (i + L) * r; quad(vert(xa, y0, z, c, k), vert(xb, y0, z, c, k), vert(xb, y1, z, c, k), vert(xa, y1, z, c, k)); }
    else { const z = j * r, xa = i * r, xb = (i + L) * r; quad(vert(xb, y0, z, c, k), vert(xa, y0, z, c, k), vert(xa, y1, z, c, k), vert(xb, y1, z, c, k)); }
  }
  if (nW) at[W[o - 7]] = ni;
  }
  const g = geometry(P, Cl, I, nv, n * 6, null, raw); g.userData.fo = fo;
  return g;
}
// a relief mesh's draw range for the camera at c: only the wall blocks that can face it (from x0, z0, its group's square of side s)
export function facing(m, c, x0, z0, s) {
  const fo = m.geometry.userData.fo, nx = c.x < x0 + s, nz = c.z < z0 + s, px = c.x > x0, pz = c.z > z0; // (-x walls face a camera west of the east edge...)
  const a = nx ? fo[0] : nz ? fo[1] : fo[2], b = pz ? fo[5] : px ? fo[4] : fo[3];
  m.geometry.setDrawRange(a, b - a);
}

const BW = 10; // (words a box)
export class FarCity {
  // city: the CityScenery (its tiles, tall groups, group), data: decodeFarCity's, q: the tier's name
  constructor(city, data, q) {
    const H = data.hdr; this.city = city; this.W = data.w; this.H = H; this.core = city.core || null;
    this.reliefD = RELIEF_D[q] ?? RELIEF_D.medium; this.midD = MID_D[q] ?? MID_D.medium;
    // (New mode, #642 P2b: no three material or group; its meshes are render core records in the city's, cityDraw.js,
    // drawn by src/gfx/layers/buildings.js as the layer 'farCity', shown by FAR_ON)
    if (this.core) { this.mat = null; this.group = { visible: true, position: { y: 0 }, updateMatrix() {}, updateMatrixWorld() {} }; } /* (World.highHide sinks it from high up: the layer reads its y) */
    else { this.mat = farCityMaterial(); this.group = new THREE.Group(); this.group.name = 'farCity'; (city.w?.group ?? city.group).add(this.group); freeze(this.group, true); } // (under the World's group: its own owner in gpu_bench, apart from the near buildings)
    const gs = (this.gs = FAR_CITY.G * H.tile), G = FAR_CITY.G;
    this.tiles = H.tiles.map((t) => ({ t, cx: H.x0 + (t[0] + 0.5) * H.tile, cz: H.z0 + (t[1] + 0.5) * H.tile, ct: city.tiles.get(t[0] + ',' + t[1]), m: null, from: -1, to: -1, rk: Math.floor(t[0] / G) + ',' + Math.floor(t[1] / G), gk: (t[0] >> 1) + ',' + (t[1] >> 1) }));
    // relief groups: { gi, gj, rg: per level, m: per level (undefined: not made, false: being made, null: none), rests:
    // per tall group (its key) the boxes of its tiles' buildings of 70 m and up there ({ m, n3: class 3 first, n }), tiles }
    this.relief = new Map(); const RG = (gi, gj) => ({ gi, gj, x0: H.x0 + gi * gs, z0: H.z0 + gj * gs, rg: [], m: [], rests: new Map(), tiles: [], on: false });
    for (const rg of H.relief) { const k = rg[1] + ',' + rg[2]; if (!this.relief.has(k)) this.relief.set(k, RG(rg[1], rg[2])); this.relief.get(k).rg[rg[0]] = rg; }
    for (const T of this.tiles) { if (!this.relief.has(T.rk)) { const [gi, gj] = T.rk.split(',').map(Number); this.relief.set(T.rk, RG(gi, gj)); } (T.R = this.relief.get(T.rk)).tiles.push(T); }
    // blocks of SB x SB relief groups: the relief its groups draw (each its own level), one mesh for them all, made again
    // when what they draw changes (one draw, not up to SB * SB: a far view had ~70 of these small meshes, some of a few
    // triangles; a draw is the cost on a tablet, #474). sig: what its mesh has (group: level, ...), job: what's being made
    this.blocks = new Map(); for (const R of this.relief.values()) { if (!R.rg.length) continue; const bi = Math.floor(R.gi / SB), bj = Math.floor(R.gj / SB), k = bi + ',' + bj;
      if (!this.blocks.has(k)) this.blocks.set(k, { x0: H.x0 + bi * SB * gs, z0: H.z0 + bj * SB * gs, s: SB * gs, Rs: [], m: null, sig: '', job: null }); this.blocks.get(k).Rs.push(R); }
    /* the words a mesh is made of, in: boxes ([word offset, count, ...]), relief groups ([.., .., .., word offset, tops, walls]) */
    this.boxesIn = (rs) => { for (const r of rs) data.need(r[0], r[0] + r[1] * BW); return rs; }; this.reliefIn = (rgs) => { for (const r of rgs) data.need(r[3], r[3] + r[4] * 6 + r[5] * 7); return rgs; };
    this.stats = { boxes: 0, reliefs: 0, blocks: 0, ms: 0, maxMs: 0, n: 0 }; this.job = null; this.at = null;
  }
  mesh(g, x, z) {
    if (g.raw) { // New mode: a core record (layout far), its draw range and fields as update reads them off a mesh (geometry: drawRange, index.count, userData.fo)
      const mx = cityMatrix(x, z, 1 / Q), b = posBox(g.P, g.nv), geo = this.core.geo(g.nv, { position: g.P, color: g.Cl, roof: g.Rf }, g.nv > 65535 || g.I.BYTES_PER_ELEMENT === 4 ? Uint32Array.from(g.I) : g.I, mx, b, false, 'far');
      const m = this.core.draw(geo, 0, g.ni, boxToWorld(b, mx)); m.kind = 'farcity';
      m.geometry = { drawRange: m.drawRange, index: { count: g.ni }, userData: g.userData, setDrawRange: (s, n) => m.setDrawRange(s, n) };
      return m;
    }
    const m = new THREE.Mesh(g, this.mat); m.position.set(x, 0, z); m.scale.setScalar(1 / Q); m.castShadow = m.receiveShadow = false; m.visible = false; this.group.add(m); return m; }
  // meshes are made by jobs, a slice at a time (BoxBuild, ReliefBuild), one under way at once: { B, done(geometry) }
  boxJob(T) {
    const t = T.t, n = t[3] + t[4] + t[5] + t[6] + t[7]; T.job = true; this.stats.boxes++;
    return { B: new BoxBuild(this.W, this.boxesIn([[t[2], n, T.cx, T.cz]]), T.cx, T.cz), raw: !!this.core, done: (g) => { T.job = false; T.m = this.mesh(g, T.cx, T.cz); T.from = T.to = -1; } };
  }
  reliefJob(R, lv) {
    const cx = R.x0 + this.gs / 2, cz = R.z0 + this.gs / 2; this.stats.reliefs++;
    if (typeof lv === 'string') { // (a tall group's (key lv) tall buildings' boxes in its tiles here, by class: 1 of every tile, then 2...)
      const rs = [1, 2, 3, 4].map(() => []), X = { m: false, upTo: [0, 0, 0, 0, 0, 0] }; R.rests.set(lv, X);
      for (const T of R.tiles) { if (T.gk !== lv) continue; const t = T.t; let o = t[2] + BW * t[3]; for (let c = 1; c <= 4; c++) { if (t[3 + c]) rs[c - 1].push([o, t[3 + c], T.cx, T.cz]); o += BW * t[3 + c]; } }
      for (let c = 1; c <= 4; c++) X.upTo[c + 1] = X.upTo[c] + rs[c - 1].reduce((s, r) => s + r[1], 0); // (upTo[cap]: the boxes of the classes below cap)
      if (!X.upTo[5]) { X.m = null; return null; }
      return { B: new BoxBuild(this.W, this.boxesIn(rs.flat()), cx, cz), raw: !!this.core, done: (g) => { X.m = this.mesh(g, cx, cz); } };
    }
    const rg = R.rg[lv]; if (!rg) { R.m[lv] = null; return null; }
    R.m[lv] = false; return { B: new ReliefBuild(this.W, this.reliefIn([rg]), FAR_CITY.RES[lv], this.H.x0, this.H.z0, this.gs, 1, !!this.core), done: (g) => { R.m[lv] = this.mesh(g, cx, cz); } };
  }
  blockJob(K, sig, Rs) {
    K.job = sig; this.stats.blocks++; const c = K.s / 2;
    return { B: new ReliefBuild(this.W, this.reliefIn(Rs.map((R) => R.rg[R.lv])), null, this.H.x0, this.H.z0, this.gs, SB, !!this.core), done: (g) => { K.job = null; this.free(K.m); K.m = this.mesh(g, K.x0 + c, K.z0 + c); K.sig = sig; } };
  }
  free(m) { if (!m) return; if (m.isCoreDraw) { this.core.drop(m.geo, [m]); return; } this.group.remove(m); m.geometry.dispose(); }
  // each frame (CityScenery.update, after the tall groups' levels): the job under way a slice on (budget: ms), and when
  // the camera has moved FAR_MOVE m, or the city's low tiles or tall levels changed (ver), or a job's just done: what
  // each tile and relief group draws, and the next job (the nearest wanted)
  update(cam, budget, ver) {
    this.group.visible = FAR_ON.on; if (!FAR_ON.on) return;
    const t0 = performance.now(), end = t0 + budget, more = () => performance.now() < end;
    let fresh = false;
    if (this.job) { if (this.job.B.step(more)) { this.job.done(this.job.B.geometry(this.job.raw)); this.job = null; fresh = true; } }
    const va = this.at; if (!fresh && va && va.ver === ver && (cam.x - va.x) ** 2 + (cam.z - va.z) ** 2 < FAR_MOVE * FAR_MOVE) { this.took(t0); return; }
    this.at = { x: cam.x, z: cam.z, ver };
    const tg = this.city.tallFrom, gs = this.gs, H = this.H;
    const sqD = (x0, z0, s) => Math.hypot(Math.max(x0 - cam.x, 0, cam.x - x0 - s), Math.max(z0 - cam.z, 0, cam.z - z0 - s));
    let next = null, nd = Infinity; const ask = (d, mk) => { if (d < nd) { nd = d; next = mk; } }; // (the next job: the nearest wanted)
    for (const R of this.relief.values()) {
      const d = (R.d = sqD(R.x0, R.z0, gs));
      // relief: none of its tiles' low buildings built; it has only the low buildings, and boxes per tall group (rests)
      // draw the tall ones their group doesn't (cap: the class it draws from, 1 all .. 5 not built yet: none)
      let ok = d > this.reliefD && R.rg.length > 0; const caps = new Map();
      if (ok) for (const T of R.tiles) { if (T.ct?.low) { ok = false; break; } if (T.t[4] + T.t[5] + T.t[6] + T.t[7] === 0) continue; caps.set(T.gk, tg.get(T.gk) ?? 5); }
      // (the level: fine or coarse by distance, with the most classes below what the tall groups here draw (cap): the
      // tall ones in it are then not boxes too (#498: mid-rise boxes were most of the far layer's triangles))
      const cap = caps.size ? Math.min(...caps.values()) : 1, want = d > this.midD ? COARSE : FINE;
      let lv = -1; for (const l of want) if (R.rg[l] && C[l] <= cap && (lv < 0 || C[l] > C[lv])) lv = l;
      if (lv < 0) lv = want[0];
      if (ok && R.m[lv] === undefined) ask(d, () => this.reliefJob(R, lv));
      let restsIn = true; if (ok) for (const k of caps.keys()) { const X = R.rests.get(k); if (!X) ask(d, () => this.reliefJob(R, k)); if (!X || X.m === false) restsIn = false; }
      let has = !restsIn ? -1 : R.m[lv] ? lv : -1; // (another level while this one's not made: one of the same reach or less, the most classes, this fineness first)
      if (has < 0 && restsIn) for (const l of [...want, ...(want === FINE ? COARSE : FINE)]) if (R.m[l] && C[l] <= cap && (has < 0 || C[l] > C[has])) has = l;
      if (!ok && R.on && R.tiles.some((T) => !T.m)) { ok = true; has = R.lv; caps.clear(); for (const [k, c] of R.caps) caps.set(k, c); for (const T of R.tiles) if (!T.m && !T.job) ask(-1, () => this.boxJob(T)); } // (its boxes made first, then the relief gives way)
      R.on = ok && has >= 0; if (R.on) { R.caps = caps; R.lv = has; }
      for (let l = 0; l < R.m.length; l++) if (R.m[l]) { R.m[l].visible = R.on && l === has; if (R.m[l].visible) facing(R.m[l], cam, R.x0, R.z0, gs); }
      for (const [k, X] of R.rests) if (X.m) { const a = R.on ? X.upTo[C[R.lv]] : 0, n = R.on ? Math.max(0, X.upTo[R.caps.get(k) ?? 1] - a) : 0; X.m.geometry.setDrawRange(a * BOX_I, n * BOX_I); X.m.visible = n > 0; } // (what its tall group doesn't draw)
      for (const l of FINE) if (R.m[l] && d > this.midD + FREE) { this.free(R.m[l]); R.m[l] = undefined; } // (the coarse levels kept: the whole city's ~0.2M triangles each)
      if (!R.on && d < this.reliefD + AHEAD) for (const T of R.tiles) if (!T.m && !T.job) ask(sqD(T.cx - H.tile / 2, T.cz - H.tile / 2, H.tile), () => this.boxJob(T));
      if (R.on && d > this.reliefD + FREE) for (const T of R.tiles) if (T.m) { this.free(T.m); T.m = null; }
    }
    for (const K of this.blocks.values()) {
      const Rs = K.Rs.filter((R) => R.on && R.m[R.lv]?.visible); let sig = ''; for (const R of Rs) sig += R.gi + ',' + R.gj + ':' + R.lv + ';';
      const use = Rs.length > 1 && !!K.m && K.sig === sig;
      if (Rs.length > 1 && !use && K.job !== sig) ask(BLOCK_LATER + Math.min(...Rs.map((R) => R.d)), () => this.blockJob(K, sig, Rs)); // (after the groups' own meshes: what's missing first)
      if (K.m) { K.m.visible = use; if (use) facing(K.m, cam, K.x0, K.z0, K.s); }
      if (use) for (const R of Rs) R.m[R.lv].visible = false;
    }
    if (!this.job && next) { // (done at once, or nothing to make there: looked at again next frame; under way: when it's done, fresh)
      this.job = next(); if (!this.job) this.at = null; else if (this.job.B.step(more)) { this.job.done(this.job.B.geometry(this.job.raw)); this.job = null; this.at = null; } }
    for (const T of this.tiles) {
      if (!T.m) continue;
      const t = T.t, n0 = t[3], cap = tg.get(T.gk) ?? 5; // (cap: the class its tall group draws from: 5 none drawn, 1 all)
      let from = T.ct?.low ? n0 : 0, to = n0; for (let c = 1; c < cap; c++) to += t[3 + c];
      if (T.R.on) from = to = 0;
      if (from !== T.from || to !== T.to) { T.from = from; T.to = to; T.m.geometry.setDrawRange(from * BOX_I, (to - from) * BOX_I); T.m.visible = to > from; }
    }
    this.took(t0);
  }
  took(t0) { const ms = performance.now() - t0; this.stats.ms += ms; this.stats.maxMs = Math.max(this.stats.maxMs, ms); this.stats.n++; }
  info() { let b = 0, r = 0, tris = 0; for (const T of this.tiles) if (T.m?.visible) { b++; tris += T.m.geometry.drawRange.count / 3; } for (const R of this.relief.values()) { for (const m of R.m) if (m?.visible) { r++; tris += m.geometry.index.count / 3; } for (const X of R.rests.values()) if (X.m?.visible) tris += X.m.geometry.drawRange.count / 3; } let k = 0; for (const K of this.blocks.values()) if (K.m?.visible) { k++; tris += K.m.geometry.drawRange.count / 3; } return { boxTiles: b, reliefMeshes: r, blocks: k, tris: Math.round(tris), made: this.stats }; }
}
