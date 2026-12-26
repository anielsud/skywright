// What the bakes build of a city with the JavaScript builder (src/cityBuild.js; the game's own is C++: kern/cityStream.h): a writer's arrays as a geometry (the bridges: bridgeLow.mjs,
// bridgeDetail.mjs), and a city's tall buildings built once with every road-dependent answer taped (setbacks.mjs)
import * as THREE from 'three';
import { FACADE_CUT, CityBuilder, MeshW as Writer } from '../../src/cityBuild.js';
import { indexList, cutCells } from '../../src/tallAssemble.js';
import { dmgAttr } from '../../src/buildings.js';
import { toLocal } from '../../src/realworld.js';
import { SolidsK } from '../../src/solidsK.js';

// three's BufferGeometry.computeBoundingSphere for positions P (n points, not normalised)
function sphereOf(P, n) {
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(), v = new THREE.Vector3(); for (let i = 0; i < n * 3; i += 3) { v.set(P[i], P[i + 1], P[i + 2]); lo.min(v); hi.max(v); }
  const c = n ? new THREE.Vector3((lo.x + hi.x) * 0.5, (lo.y + hi.y) * 0.5, (lo.z + hi.z) * 0.5) : new THREE.Vector3(); let m = 0; for (let i = 0; i < n * 3; i += 3) m = Math.max(m, c.distanceToSquared(v.set(P[i], P[i + 1], P[i + 2]))); return new THREE.Sphere(c, Math.sqrt(m));
}
// a writer whose arrays become a mesh: positions int16 about (cx, cz) (PQ a metre)
export class MeshW extends Writer {
  geometry() {
    const I = indexList(this), g = new THREE.BufferGeometry(), n = this.n, put = (k, A, w, norm) => g.setAttribute(k, new THREE.BufferAttribute(A.slice(0, n * w), w, norm));
    put('position', this.pos, 3); put('normal', this.nor, 3, true); g.setAttribute('uv', new THREE.Float16BufferAttribute(this.uv.slice(0, n * 2), 2)); put('color', this.col, 3, true); put('atl', this.atl, 4, false); g.setAttribute('dmg', dmgAttr(n, this.dmgW)); if (cutCells(g.attributes.atl.array, n)) g.attributes.dmg.cut = true;
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? I.slice() : Uint16Array.from(I), 1)); g.boundingSphere = sphereOf(g.attributes.position.array, n); this.pos = this.nor = this.uv = this.col = this.atl = this.idx = null; return (this.geo = g);
  }
}

const GROUP = 2; // (tiles to a tall group's side: kern/cityStream.h)
// the tall buildings of a place, built with the road lines given (roads: setback.js's index) on the ground given (Map: a record -> its change): tapes, a record of city.bin each; raw: the answers as they came, not as the overlay keeps them
export class CityTaped extends CityBuilder {
  constructor(W, { roads, ground, raw = false }) {
    const D = W.real, H = D.city.hdr, cfg = W.loc.city || {}, at = (o) => toLocal(D.meta, o.lat, o.lon), xz = (o) => { const [x, z] = at(o); return { ...o, x, z }; };
    super(D.city, W.qName, { masts: (cfg.masts || []).map(xz), hole: cfg.statue ? at(cfg.statue) : null, helipads: (cfg.helipads || []).map((h) => { const L = h.look && at(h.look); return { ...xz(h), look: L ? { x: L[0], z: L[1] } : null, roof: null }; }), water: D.meta.water ?? null });
    this.w = W; this.coreCut = false; FACADE_CUT.lean = false; this.roads = roads; this.tapes = []; this.density(); this.stats = { tall: 0 }; CityTaped.bake = { ground, raw };
    try { for (const [k, recs] of this.groups()) { const [gi, gj] = k.split(',').map(Number); this.stats.tall += this.tallRecords(this.cellWriter(H.x0 + (gi + 0.5) * GROUP * H.tile, H.z0 + (gj + 0.5) * GROUP * H.tile, 16384), recs).n; } } finally { CityTaped.bake = null; }
  }
  // each group's tall records, tallest first
  groups() {
    const { u: U, s: S } = this.city, L = new Map();
    for (const t of this.tiles.values()) {
      if (!t.nTall) continue; const k = Math.floor(t.i / GROUP) + ',' + Math.floor(t.j / GROUP), recs = L.get(k) || L.set(k, []).get(k), [cx, cz] = this.tileCentre(t.i, t.j); let o = t.off; this.city.need(o, o + 1);
      for (let r = 0; r < t.nTall; r++) { const w0 = U[o]; let p = o + 10 + (w0 & 4095) * 2; for (let h = w0 >> 12; h > 0; h--) p += 1 + U[p] * 2; recs.push({ o, cx, cz, top: S[o + 2] / 4, t, ord: t.ord0 + r }); o = p; }
    }
    for (const recs of L.values()) recs.sort((a, b) => b.top - a.top); return L;
  }
  layoutOn() { const L = this.w.layout; return !!(L?.on && L.place); }
  layoutY(x, z) { return this.w.layout.heightAt(x, z); }
  worldY(x, z) { return this.w.heightAt(x, z); }
  solids() { return new SolidsK({ parts() {}, restore() {}, damaged: () => [] }); }
  free() { this.grid.free(); }
}
CityTaped.bake = null; // (cityBuild.js building: this.constructor.bake)
