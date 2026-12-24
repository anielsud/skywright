// Landmarks of real places that OpenStreetMap can't draw by itself:
//  - the underside of high bridge decks is solid (the decks themselves are ground: roads.js RoadSurface);
//  - the big bridges' structure (towers, cables, trusses): models (bridges.js), what is solid of them, which of their levels is drawn;
//  - the Statue of Liberty (loc.city.statue): TT3D's photogrammetry scan of the statue and the top of her pedestal
//    (Sketchfab, CC BY 4.0; tools/liberty/statue.mjs: assets/landmarks/liberty.glb, three levels of detail), the torch 93 m up,
//    the flame lit at night. What the scan stands on is with the bridges' models.
import { colsOf } from './netCols.js';
import * as THREE from 'three';
import { buildingMaterial } from './buildings.js';
import { toLocal } from './realworld.js';
import { setLook } from './matLook.js';
import { FOG } from './shaders.js';

// where the statue stands and which way she faces ((fx, fz): game frame), the ground there, her feet
export function scanAt(world, cfg) {
  const meta = world.real.meta, [x, z] = toLocal(meta, cfg.lat, cfg.lon), g = world.sampleGrid(x, z), th = THREE.MathUtils.degToRad(meta.north || 0), br = THREE.MathUtils.degToRad(cfg.facing), E = Math.sin(br), N = Math.cos(br);
  return { x, z, g, fx: E * Math.cos(th) - N * Math.sin(th), fz: -(E * Math.sin(th) + N * Math.cos(th)), y0: g + 46.9 };
}
const LM_CELL = 200, NO_BOXES = []; // (Landmarks.hit's grid)
const deckCell = (i, j) => (i + 32768) * 65536 + (j + 32768); // (a 30 m cell's key in Landmarks.decks)
export class Landmarks {
  constructor(world, D, group) {
    this.w = world; this.D = D; this.group = group;
    this.boxes = []; // collision: [cx, y0, cz, h, r, ux, uz, hl, hw]
    this.buildDecks();
    this.bridges = D.bridges || null; if (this.bridges) this.boxes.push(...this.bridges.boxes); // (drawn by gfx/layers/landmarkBridges.js)
    const statue = world.loc.city?.statue;
    if (this.bridges || statue) this.mat = buildingMaterial({ cellPx: 128, interiors: false, lean: world.qName === 'low' });
    if (statue) this.statue(statue);
  }

  // ---------------- bridge decks as ground ----------------
  buildDecks() {
    this.decks = new Map(); /* (30 m cell -> the deck segments over it) */
    if (!this.w.net?.roads) return; /* (from the network's columns, netCols.js; the ground under every deck's points in one call) */
    const net = this.w.net, { R, start, any, pf, x: X, y: Y, z: Z } = colsOf(net), wl = this.w.waterLevel, at = [], hs = [], P = []; let last = -1; /* (at: a segment's first point; hs: its half width; last: the point P ends with) */
    for (let k = 0; k < R; k++) {
      if (!(any[k] & 1) || !net.roads[k].real) continue; const hw = net.roads[k].width / 2 + 1.2;
      for (let i = start[k] + 1, e = start[k + 1]; i < e; i++) { if (!(pf[i] & pf[i - 1] & 1) || Math.min(Y[i - 1], Y[i]) - wl < 2) continue; if (last !== i - 1) P.push(X[i - 1], Z[i - 1]); at.push(i - 1, P.length / 2 - 1); hs.push(hw); P.push(X[i], Z[i]); last = i; }
    }
    const G = this.w.ground, had = G.kern, H = G.many(P); if (!had) G.kern?.free(); /* (its copy of the grids let go: nothing else here asks for many) */
    hs.forEach((hw, q) => {
      const a = at[q * 2], b = a + 1, h = at[q * 2 + 1], ax = X[a], az = Z[a], bx = X[b], bz = Z[b]; if (Math.min(Y[a], Y[b]) - Math.max(H[h], H[h + 1], wl) < 2) return; /* at ground level: the ground does */
      const seg = [ax, Y[a], az, bx, Y[b], bz, hw];
      const k0 = Math.floor((Math.min(ax, bx) - hw) / 30), k1 = Math.floor((Math.max(ax, bx) + hw) / 30), j0 = Math.floor((Math.min(az, bz) - hw) / 30), j1 = Math.floor((Math.max(az, bz) + hw) / 30);
      for (let x = k0; x <= k1; x++) for (let z = j0; z <= j1; z++) { const k = deckCell(x, z), arr = this.decks.get(k); if (arr) arr.push(seg); else this.decks.set(k, [seg]); }
    });
  }
  // the deck height under (x, z) if it is at or below y + 4 (y: the aircraft's height), else null
  // (none where the new ground is, squares.js: its bridges are in it, and the old roads' aren't there)
  deckAt(x, z, y = Infinity) {
    if (this.w.squares?.here(x, z)) return null; const arr = this.decks.get(deckCell(Math.floor(x / 30), Math.floor(z / 30))); if (!arr) return null;
    let best = null;
    for (const s of arr) {
      const dx = s[3] - s[0], dz = s[5] - s[2], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[2]) * dz) / L2));
      const px = s[0] + dx * t - x, pz = s[2] + dz * t - z; if (px * px + pz * pz > s[6] * s[6]) continue;
      const h = s[1] + (s[4] - s[1]) * t;
      if (h <= y + 4 && (best === null || h > best)) best = h;
    }
    return best;
  }

  obox(cx, cz, ux, uz, hl, hw, y0, y1) { return [cx, y0, cz, y1 - y0, Math.hypot(hl, hw), ux, uz, hl, hw]; }

  // ---------------- the Statue of Liberty ----------------
  // the scan on its pedestal (the statue's base 46.9 m up: the real figures)
  statue(cfg) {
    const W = this.w, { x, z, g, fx, fz, y0 } = scanAt(W, cfg), model = this.D.statue, cut = model?.userData?.cut || { y: -20.87, half: 12.2 }, h = cut.half + 0.35;
    this.boxes.push(this.obox(x, z, fx, fz, 17, 17, g, g + 19.8), this.obox(x, z, fx, fz, h, h, g + 19.8, y0 - 1), this.obox(x, z, fx, fz, 6.5, 6.5, y0, y0 + 47));
    this.statuePos = new THREE.Vector3(x, y0 + 46, z); if (!model) return; /* (it failed to load) */
    // the scan, nearest level of detail first; facing -Z in the model
    // (at night floodlit: an emissive glow in the scan's own colours, so the copper stays green and the granite pale)
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.66, metalness: 0.06, emissive: 0xffffff, emissiveIntensity: 0 }), lod = new THREE.LOD();
    setLook(mat, 'liberty-flood', [FOG]);
    this.flood = mat;
    [0, 450, 1600].forEach((d, i) => { const src = model.getObjectByName('lod' + i); if (!src) return; const m = src.clone(); m.material = mat; m.castShadow = i < 2 && W.qBase === 'high'; m.receiveShadow = true; lod.addLevel(m, d); });
    lod.position.set(x, y0, z); lod.rotation.y = Math.atan2(-fx, -fz); lod.name = 'liberty'; lod.updateMatrixWorld(true);
    this.group.add(lod);
    // the torch's gold flame (the scan's own): lit at night
    const fsrc = model.getObjectByName('flame');
    this.flame = new THREE.MeshStandardMaterial({ color: 0xd8a640, metalness: 0.85, roughness: 0.28, emissive: 0xffb040, emissiveIntensity: 0 });
    if (fsrc) { const f = fsrc.clone(); f.material = this.flame; lod.add(f); } // (rides with the nearest level: it's small)
  }

  hit(p) {
    // (the boxes by LM_CELL m cell, made the first time: a part looks through the few round it, not every box, #469)
    if (!this.boxGrid || this.boxGridN !== this.boxes.length) { const G = (this.boxGrid = new Map()); this.boxGridN = this.boxes.length; for (const t of this.boxes) { const r = t[4] + 2; for (let i = Math.floor((t[0] - r) / LM_CELL); i <= Math.floor((t[0] + r) / LM_CELL); i++) for (let j = Math.floor((t[2] - r) / LM_CELL); j <= Math.floor((t[2] + r) / LM_CELL); j++) { const k = i + ',' + j; let a = G.get(k); if (!a) G.set(k, (a = [])); a.push(t); } } }
    for (const t of this.boxGrid.get(Math.floor(p.x / LM_CELL) + ',' + Math.floor(p.z / LM_CELL)) || NO_BOXES) {
      if (p.y > t[1] + t[3] || p.y < t[1]) continue;
      const dx = p.x - t[0], dz = p.z - t[2]; if (dx * dx + dz * dz > (t[4] + 2) ** 2) continue;
      if (Math.abs(dx * t[5] + dz * t[6]) < t[7] && Math.abs(-dx * t[6] + dz * t[5]) < t[8]) { t.solid = true; return t; }
    }
    // the underside of a bridge deck
    const d = this.deckAt(p.x, p.z, Infinity);
    if (d !== null && p.y < d - 0.4 && p.y > d - 3) return Object.assign([p.x, d - 3, p.z, 3, 1], { solid: true });
    return null;
  }
  update() {
    const k = this.w.lightsK ?? (this.w.night ? 1 : 0), night = Math.min(1, Math.max(0, (k - 0.3) / 0.35)); // (floodlights on in the last of the dusk, with the towers' crowns: buildings.js)
    if (this.flame) this.flame.emissiveIntensity = 0.15 + 2.85 * night;
    if (this.flood) this.flood.emissiveIntensity = 0.9 * night;
  }
}
