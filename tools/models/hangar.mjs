// The hangar building, what is built into it (the office, the crane, workbenches, an engine on its stand, the tug) and the ground outside its door, merged into a
// mesh for each material: written to assets/models/hangar.bin.gz by bake.mjs, read by src/hangarEnv.js, which has the materials, the light, the sky and the
// props. The suite partmodels fails while the file is not what this makes.
import { Buffer } from 'node:buffer';
import * as THREE from 'three';
import { mergeGeometries } from '../../vendor/addons/BufferGeometryUtils.js';
import { DOOR, EAVE, FIRE_L, FIRE_R, HD, HW, RIDGE, makeAtlas, rng, roofY } from '../../src/hangarEnv.js';

const col = (c) => (c instanceof THREE.Color ? c : new THREE.Color(c));
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
function place(geo, x, y, z, rx = 0, ry = 0, rz = 0) { _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')); return geo.applyMatrix4(_m.compose(_v.set(x, y, z), _q, _s)); }

// Collects world-space geometry for one material; colours go into vertex colours, UVs are world-space (metres / tile)
// unless the geometry brings its own (signs).
class Batch {
  constructor(tile = 1) { this.tile = tile; this.geos = []; }
  add(geo, color = 0xffffff, keepUV = false) {
    if (geo.index) geo = geo.toNonIndexed();
    const n = geo.attributes.position.count, c = col(color), ca = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { ca[i * 3] = c.r; ca[i * 3 + 1] = c.g; ca[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(ca, 3));
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!keepUV || !geo.attributes.uv) {
      const p = geo.attributes.position, nr = geo.attributes.normal, uv = new Float32Array(n * 2), t = 1 / this.tile;
      for (let i = 0; i < n; i++) {
        const ax = Math.abs(nr.getX(i)), ay = Math.abs(nr.getY(i)), az = Math.abs(nr.getZ(i));
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        if (ay >= ax && ay >= az) { uv[i * 2] = x * t; uv[i * 2 + 1] = z * t; } else if (ax >= az) { uv[i * 2] = z * t; uv[i * 2 + 1] = y * t; } else { uv[i * 2] = x * t; uv[i * 2 + 1] = y * t; }
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) geo.deleteAttribute(k);
    this.geos.push(geo); return geo;
  }
  box(w, h, d, x, y, z, color, ry = 0, rx = 0, rz = 0) { return this.add(place(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz), color); }
  // a box from a to b (its long axis), w x h in cross-section
  beam(a, b, w, h, color) {
    const len = a.distanceTo(b), g = new THREE.BoxGeometry(w, h, len);
    const up = Math.abs(b.y - a.y) > len * 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    _m.lookAt(b, a, up); g.applyMatrix4(_m); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    return this.add(g, color);
  }
  cyl(rt, rb, h, x, y, z, color, seg = 12, rx = 0, ry = 0, rz = 0, open = false) { return this.add(place(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), x, y, z, rx, ry, rz), color); }
  rod(a, b, r, color, seg = 6) {
    const len = a.distanceTo(b), g = new THREE.CylinderGeometry(r, r, len, seg, 1, true); g.rotateX(Math.PI / 2);
    const up = Math.abs(b.y - a.y) > len * 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    _m.lookAt(b, a, up); g.applyMatrix4(_m); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    return this.add(g, color);
  }
  // an I-section from a to b (web vertical in the plane of 'up')
  ibeam(a, b, depth, width, color) {
    const d = b.clone().sub(a).normalize(), side = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const n = side.clone().cross(d).normalize(), up = d.clone().cross(n).normalize(), off = up.clone().multiplyScalar(depth / 2 - 0.02);
    this.beam(a.clone().add(off), b.clone().add(off), width, 0.04, color, up);
    this.beam(a.clone().sub(off), b.clone().sub(off), width, 0.04, color, up);
    this.beam(a, b, 0.025, depth, color);
  }
  merged() { return this.geos.length ? weld(mergeGeometries(this.geos)) : null; }
}

// a quad with its UVs on an atlas region, facing +z before rotation
function signQuad(R, name, w, h) {
  const g = new THREE.PlaneGeometry(w, h), [u, v, du, dv] = R[name], uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * du, v + uv.getY(i) * dv);
  return g;
}

const TILES = { clad: 1.6, block: 2.4, door: 1.2, plate: 1.0, wood: 1.2, rubber: 1.0, apron: 6 }; // (metres a texture covers; 1 for the rest)
class Hangar {
  constructor() {
    this.B = {}; for (const k of ['paint', 'metal', 'clad', 'block', 'door', 'plate', 'wood', 'rubber', 'tarp', 'sign', 'lit', 'glow', 'sky', 'ground', 'apron', 'marks']) this.B[k] = new Batch(TILES[k] || 1);
    this.footprints = []; this.lamps = []; this.atlas = makeAtlas();
    this.buildShell(); this.buildInterior(); this.buildOutside();
  }
  foot(x, z, w, d, rot = 0, k = 1) { this.footprints.push([x, z, w, d, rot, k]); }

  // ---------- the building ----------
  buildShell() {
    const { paint, clad, block, door, sky, metal, sign, lit, glow } = this.B;
    const STEEL = 0x56636f, GIRT = 0x6b7884, V = (x, y, z) => new THREE.Vector3(x, y, z);
    const frames = []; for (let z = -HD; z <= HD + 0.01; z += 10) frames.push(z);
    // portal frames: I-section columns, a pitched Pratt truss across the span
    for (const z of frames) {
      for (const sx of [-1, 1]) paint.ibeam(V(sx * (HW - 0.25), 0, z), V(sx * (HW - 0.25), EAVE, z), 0.5, 0.3, STEEL);
      const bottom = EAVE - 0.4, n = 24;
      for (const sx of [-1, 1]) {
        paint.beam(V(sx * (HW - 0.25), roofY(HW) - 0.3, z), V(0, roofY(0) - 0.3, z), 0.25, 0.3, STEEL); // top chord
      }
      paint.beam(V(-HW + 0.25, bottom, z), V(HW - 0.25, bottom, z), 0.22, 0.25, STEEL); // bottom chord
      for (let i = 1; i < n; i++) {
        const x = -HW + (i * 2 * HW) / n, top = roofY(x) - 0.35;
        paint.beam(V(x, bottom, z), V(x, top, z), 0.1, 0.1, STEEL);
        const x2 = -HW + ((i + (x < 0 ? -1 : 1)) * 2 * HW) / n;
        if (i !== n / 2) paint.beam(V(x, bottom, z), V(x2, roofY(x2) - 0.35, z), 0.08, 0.08, STEEL);
      }
    }
    // purlins on the roof slope, sprinkler mains, heating ducts
    for (let x = -HW + 2; x < HW - 1; x += 3.2) paint.beam(V(x, roofY(x) - 0.12, -HD), V(x, roofY(x) - 0.12, HD), 0.08, 0.2, GIRT);
    for (const x of [-26, -6, 6, 26]) { metal.rod(V(x, roofY(x) - 0.9, -HD), V(x, roofY(x) - 0.9, HD), 0.07, 0xb3261e, 8); }
    for (const x of [-18, 18]) {
      metal.rod(V(x, roofY(x) - 2.2, -HD + 6), V(x, roofY(x) - 2.2, HD - 2), 0.45, 0xa9b0b6, 16);
      for (let z = -HD + 8; z < HD - 2; z += 6) { metal.rod(V(x, roofY(x) - 2.2, z), V(x, roofY(x) - 0.2, z), 0.015, 0x777777, 4); metal.cyl(0.47, 0.47, 0.06, x, roofY(x) - 2.2, z, 0x8d949a, 16, Math.PI / 2); }
    }
    // roof cladding (underside) with four skylight strips
    const sky1 = [[-34, -30], [-14, -10], [10, 14], [30, 34]], segs = [];
    let x0 = -HW; for (const [a, b] of sky1) { segs.push([x0, a, false]); segs.push([a, b, true]); x0 = b; } segs.push([x0, HW, false]);
    const roofPanel = (xa, xb, batch, color, y0 = 0) => {
      const g = new THREE.BufferGeometry(), ya = roofY(xa) + y0, yb = roofY(xb) + y0;
      // split at the ridge
      if (xa < 0 && xb > 0) { roofPanel(xa, 0, batch, color, y0); roofPanel(0, xb, batch, color, y0); return; }
      const p = [xa, ya, -HD, xb, yb, -HD, xb, yb, HD, xa, ya, -HD, xb, yb, HD, xa, ya, HD];
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); batch.add(g, color);
    };
    for (const [a, b, isSky] of segs) roofPanel(a, b, isSky ? sky : clad, isSky ? 0xffffff : 0xd8dde2);
    for (const [a, b] of sky1) for (const z of [-HD, HD]) { /* nothing: the frames cover the ends */ }
    // walls: concrete plinth, cladding, clerestory windows (side walls) and girts
    const CL = 12.5, CH = 15.2; // clerestory band
    for (const sx of [-1, 1]) {
      const x = sx * HW;
      block.box(0.3, 1.2, 2 * HD, x + sx * 0.15, 0.6, 0, 0xc9c6bf);
      clad.box(0.05, CL - 1.2, 2 * HD, x + sx * 0.05, 1.2 + (CL - 1.2) / 2, 0, 0xf3f5f7);
      clad.box(0.05, EAVE + 0.4 - CH, 2 * HD, x + sx * 0.05, CH + (EAVE + 0.4 - CH) / 2, 0, 0xf3f5f7);
      sky.box(0.04, CH - CL, 2 * HD, x + sx * 0.1, (CL + CH) / 2, 0, 0xffffff);
      paint.box(0.12, 0.12, 2 * HD, x - sx * 0.06, CL, 0, GIRT); paint.box(0.12, 0.12, 2 * HD, x - sx * 0.06, CH, 0, GIRT);
      for (let z = -HD + 2.5; z < HD; z += 2.5) paint.box(0.08, CH - CL, 0.08, x - sx * 0.05, (CL + CH) / 2, z, GIRT);
      for (const y of [4, 8]) paint.box(0.15, 0.22, 2 * HD, x - sx * 0.12, y, 0, GIRT);
    }
    // back wall (z = +HD) with its gable
    block.box(2 * HW, 1.2, 0.3, 0, 0.6, HD + 0.15, 0xc9c6bf);
    clad.box(2 * HW, EAVE - 1.2, 0.05, 0, 1.2 + (EAVE - 1.2) / 2, HD + 0.05, 0xf3f5f7);
    const gable = (z, color, batch) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-HW, EAVE, z, HW, EAVE, z, 0, RIDGE, z], 3)); g.computeVertexNormals(); batch.add(g, color); };
    gable(HD + 0.05, 0xf3f5f7, clad); gable(-HD - 0.05, 0xf3f5f7, clad);
    for (const y of [4, 8, 12]) paint.box(2 * HW, 0.22, 0.15, 0, y, HD - 0.1, GIRT);
    // personnel door + EXIT sign in the back wall
    door.box(1.1, 2.2, 0.08, -20, 1.1, HD - 0.04, 0x3d6e9e); paint.box(1.3, 0.08, 0.12, -20, 2.24, HD - 0.06, 0x2b3a48); metal.box(0.18, 0.04, 0.06, -19.7, 1.05, HD - 0.12, 0xcccccc);
    lit.add(place(signQuad(this.atlas.R, 'exit', 0.6, 0.22), -20, 2.6, HD - 0.15, 0, Math.PI), 0xffffff, true);
    // the big logo on the back wall gable
    sign.add(place(signQuad(this.atlas.R, 'logo', 18, 3), 0, 13.4, HD - 0.22, 0, Math.PI), 0xffffff, true);
    // door wall (z = -HD): header girder over the opening, gable above, door leaves on three tracks
    const zD = -HD;
    paint.box(2 * HW, 1.6, 0.6, 0, DOOR.h + 0.8, zD, 0x4b5763);
    clad.box(2 * HW, EAVE + 0.4 - DOOR.h - 1.6, 0.05, 0, DOOR.h + 1.6 + (EAVE + 0.4 - DOOR.h - 1.6) / 2, zD - 0.3, 0xf3f5f7);
    metal.box(2 * HW, 0.12, 0.9, 0, 0.03, zD - 0.3, 0x6d757c); // bottom track
    const leafW = 9.5, leaves = [[-HW + leafW / 2, 0], [-HW + leafW * 1.5 - 0.3, 1], [DOOR.x0 - leafW / 2 + 0.2, 2], [HW - leafW / 2, 0], [DOOR.x1 + leafW / 2 - 0.2, 1]];
    for (const [cx, track] of leaves) {
      const z = zD - 0.25 - track * 0.42;
      door.box(leafW, DOOR.h, 0.12, cx, DOOR.h / 2, z, 0xc4d0dc);
      paint.box(leafW, 0.25, 0.2, cx, DOOR.h - 0.2, z + 0.05, 0x7d8d9c); paint.box(leafW, 0.3, 0.2, cx, 0.3, z + 0.05, 0x5b6a78);
      for (let i = 0; i < 4; i++) sky.box(leafW / 4 - 0.4, 0.9, 0.05, cx - leafW / 2 + leafW / 8 + i * leafW / 4, 6.2, z + 0.07, 0xffffff);
      paint.box(leafW, 0.12, 0.16, cx, 5.7, z + 0.08, 0x7d8d9c); paint.box(leafW, 0.12, 0.16, cx, 6.7, z + 0.08, 0x7d8d9c);
      for (const ex of [-leafW / 2 + 0.1, leafW / 2 - 0.1]) paint.box(0.18, DOOR.h, 0.18, cx + ex, DOOR.h / 2, z + 0.06, 0x7d8d9c);
    }
    sign.add(place(signQuad(this.atlas.R, 'hangar1', 4.2, 4.2), -HW + leafW / 2, 10, zD - 0.17), 0xffffff, true);
    sign.add(place(signQuad(this.atlas.R, 'hangar1', 4.2, 4.2), HW - leafW / 2, 10, zD - 0.17), 0xffffff, true);
    // high-bay lamps (housings in paint, lenses glow) and wall-mounted floodlights
    for (const z of [-30, -20, -10, 0, 10, 20, 30]) for (const x of [-32, -16, 0, 16, 32]) {
      const y = EAVE - 1.2;
      metal.rod(V(x, y + 0.5, z), V(x, EAVE - 0.4, z), 0.012, 0x555555, 4);
      paint.cyl(0.18, 0.62, 0.55, x, y + 0.2, z, 0xc5ccd2, 16, 0, 0, 0, true);
      paint.cyl(0.2, 0.2, 0.25, x, y + 0.55, z, 0x4b5763, 10);
      glow.cyl(0.58, 0.58, 0.02, x, y - 0.08, z, new THREE.Color(1, 0.96, 0.88).multiplyScalar(10), 16);
      this.lamps.push([x, z]);
    }
    // overhead crane: runway beams on brackets, a bridge girder, a hoist with its hook
    const CR = 12.6;
    for (const sx of [-1, 1]) {
      paint.ibeam(V(sx * (HW - 1.0), CR, -HD), V(sx * (HW - 1.0), CR, HD), 0.7, 0.35, 0xe3a51c);
      for (const z of frames) paint.box(0.8, 0.5, 0.35, sx * (HW - 0.75), CR - 0.6, z, STEEL);
    }
    const cz = 24;
    paint.box(2 * HW - 2, 1.1, 0.5, 0, CR + 0.95, cz - 0.5, 0xf2b01e); paint.box(2 * HW - 2, 1.1, 0.5, 0, CR + 0.95, cz + 0.5, 0xf2b01e);
    for (const sx of [-1, 1]) paint.box(0.8, 0.7, 3, sx * (HW - 1.0), CR + 0.6, cz, 0xd99a12);
    sign.add(place(signQuad(this.atlas.R, 'crane', 3.2, 0.6), -6, CR + 0.95, cz - 0.76, 0, Math.PI), 0xffffff, true);
    sign.add(place(signQuad(this.atlas.R, 'crane', 3.2, 0.6), 6, CR + 0.95, cz + 0.76), 0xffffff, true);
    const hx = 30; paint.box(1.6, 0.9, 1.8, hx, CR + 0.2, cz, 0x3c4650);
    metal.rod(V(hx - 0.1, CR - 0.3, cz), V(hx - 0.1, 7.5, cz), 0.02, 0x333333); metal.rod(V(hx + 0.1, CR - 0.3, cz), V(hx + 0.1, 7.5, cz), 0.02, 0x333333);
    paint.box(0.5, 0.6, 0.3, hx, 7.3, cz, 0xf2b01e); metal.add(place(new THREE.TorusGeometry(0.22, 0.06, 6, 12, Math.PI * 1.4), hx, 6.8, cz, 0, 0, 2.1), 0x444444);
    // cable trays along the side walls, with cables
    for (const sx of [-1, 1]) {
      const x = sx * (HW - 0.9), y = 10;
      metal.box(0.05, 0.1, 2 * HD - 1, x - 0.25, y, 0, 0x8d949a); metal.box(0.05, 0.1, 2 * HD - 1, x + 0.25, y, 0, 0x8d949a);
      for (let z = -HD + 0.6; z < HD - 0.5; z += 0.4) metal.box(0.5, 0.02, 0.03, x, y - 0.04, z, 0x8d949a);
      for (const [dx, c] of [[-0.12, 0x222222], [0, 0x1d3f7a], [0.12, 0x333333]]) metal.rod(V(x + dx, y, -HD + 0.6), V(x + dx, y, HD - 0.6), 0.03, c, 5);
      for (const z of frames) metal.rod(V(x, y, z), V(sx * (HW - 0.2), y, z), 0.03, 0x666666, 4);
    }
    // electrical panel and conduits on the left wall
    for (const [z, h] of [[-24, 1.8], [-22.6, 1.2]]) { paint.box(0.3, h, 0.9, -HW + 0.2, 1.4 + h / 2, z, 0x9aa4ad); }
    metal.rod(V(-HW + 0.15, 3.2, -24), V(-HW + 0.15, 10, -24), 0.05, 0x777777); metal.rod(V(-HW + 0.15, 2.6, -22.6), V(-HW + 0.15, 10, -22.6), 0.04, 0x777777);
  }

  buildInterior() {
    const { paint, metal, wood, rubber, plate, sign, tarp, block, clad, lit, door } = this.B;
    const V = (x, y, z) => new THREE.Vector3(x, y, z), R = this.atlas.R, r = rng(7);
    // --- workbenches with pegboards, posters and blueprints above (left wall)
    const benchX = -HW + 0.55;
    for (const z of [-18.3, -15.1, -11.9, -8.3, -5.1]) {
      wood.box(0.85, 0.05, 3.1, benchX, 0.9, z, 0xc8a46e);
      for (const dz of [-1.45, 1.45]) for (const dx of [-0.36, 0.36]) paint.box(0.06, 0.88, 0.06, benchX + dx, 0.44, z + dz, 0x2f5d8a);
      paint.box(0.8, 0.04, 3.0, benchX, 0.2, z, 0x2f5d8a); paint.box(0.05, 0.1, 3.0, benchX + 0.4, 0.82, z, 0x2f5d8a);
      paint.box(0.5, 0.25, 0.9, benchX + 0.1, 0.72, z + 0.9, 0x234a70); // drawer unit
      sign.add(place(signQuad(R, 'pegboard', 3.0, 1.3), -HW + 0.13, 1.8, z, 0, Math.PI / 2), 0xffffff, true);
      paint.box(0.06, 0.06, 3.0, -HW + 0.14, 2.5, z, 0x9aa4ad); // lamp bar
      this.foot(benchX, z, 0.95, 3.2, 0, 0.8);
    }
    rubber.box(1.1, 0.012, 16.4, -HW + 1.6, 0.006, -11.7, 0x202326);
    const wall = (name, w, h, y, z, x = -HW + 0.1, ry = Math.PI / 2) => sign.add(place(signQuad(R, name, w, h), x, y, z, 0, ry), 0xffffff, true);
    wall('bp1', 2.2, 1.5, 3.6, -17.6); wall('bp2', 2.2, 1.5, 3.6, -15.0); wall('p_safety', 1.0, 1.4, 3.6, -12.9); wall('bp3', 2.2, 1.5, 3.6, -11.0); wall('p_fod', 1.0, 1.4, 3.6, -8.4); wall('p_props', 1.0, 1.4, 3.6, -6.9); wall('bp2', 2.2, 1.5, 3.6, -4.7);
    wall('chart', 2.4, 1.65, 3.3, 9, HW - 0.1, -Math.PI / 2);
    for (const z of FIRE_L) wall('fire', 0.5, 0.5, 2.0, z); for (const z of FIRE_R) wall('fire', 0.5, 0.5, 2.0, z, HW - 0.1, -Math.PI / 2);
    wall('nosmoke', 0.6, 0.6, 3.0, -26, -HW + 0.1); wall('nosmoke', 0.6, 0.6, 3.0, -26, HW - 0.1, -Math.PI / 2);
    // --- parts shelving with labelled bins (back-left corner)
    for (let i = 0; i < 2; i++) {
      const z0 = 30 + i * 4;
      for (let x = -46.5; x < -33; x += 2.4) {
        for (const dx of [-1.15, 1.15]) for (const dz of [-0.28, 0.28]) paint.box(0.06, 2.6, 0.06, x + dx, 1.3, z0 + dz, 0x2f5d8a);
        for (const y of [0.15, 0.75, 1.35, 1.95, 2.55]) {
          paint.box(2.36, 0.04, 0.62, x, y, z0, 0xf28c28);
          if (y > 2.4) continue;
          for (let k = 0; k < 6; k++) {
            if (r() < 0.12) continue;
            const bc = [0x1f5fbf, 0x1f5fbf, 0xd1342f, 0xf2b01e, 0x2e7d32][Math.floor(r() * 5)];
            paint.box(0.34, 0.22 + (k % 2) * 0.06, 0.5, x - 0.95 + k * 0.38, y + 0.14, z0, bc);
            for (const s of [-1, 1]) sign.add(place(signQuad(R, 'bins', 0.2, 0.05), x - 0.95 + k * 0.38, y + 0.18, z0 + s * 0.255, 0, s > 0 ? 0 : Math.PI), 0xffffff, true);
          }
        }
        this.foot(x, z0, 2.4, 0.7, 0, 0.7);
      }
    }
    // --- pallets with stock
    const pallet = (x, z, ry = 0) => {
      const c = Math.cos(ry), s = Math.sin(ry), P = (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
      for (const dz of [-0.45, 0, 0.45]) { const [px, pz] = P(0, dz); wood.box(1.2, 0.1, 0.1, px, 0.05, pz, 0xb08a5a, ry); }
      for (let i = 0; i < 5; i++) { const [px, pz] = P(-0.5 + i * 0.25, 0); wood.box(0.14, 0.03, 1.0, px, 0.115, pz, 0xc49a66, ry); }
      this.foot(x, z, 1.3, 1.1, ry, 0.6);
    };
    for (const [x, z, ry] of [[-30, 36.5, 0], [-28.6, 36.5, 0], [-38, 25, 0.3], [-44.5, 36, 0], [40.5, -33, 0.2], [-44, -33, 0], [-42.6, -34.2, 1.5]]) pallet(x, z, ry);
    // --- engine stand with a radial engine
    this.radialEngine(-34, 1.35, 1.5, Math.PI / 2 + 0.4);
    // --- wing jig with a primed wing panel
    {
      const x = -34, z = 17;
      for (const dz of [-3.4, 3.4]) {
        paint.box(1.6, 0.12, 0.2, x, 0.06, z + dz, 0xf2b01e); paint.box(0.16, 2.6, 0.16, x - 0.5, 1.3, z + dz, 0xf2b01e); paint.box(0.16, 2.6, 0.16, x + 0.5, 1.3, z + dz, 0xf2b01e);
        paint.box(1.16, 0.14, 0.18, x, 2.6, z + dz, 0xf2b01e); paint.box(1.16, 0.14, 0.18, x, 0.65, z + dz, 0xf2b01e);
      }
      paint.box(0.14, 0.14, 7.0, x - 0.5, 2.6, z, 0xf2b01e);
      const sh = new THREE.Shape(); const c = 1.7, t = 0.2; sh.moveTo(0, 0);
      for (let i = 0; i <= 20; i++) { const u = i / 20; sh.lineTo(u * c, 5 * t * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4) * c); }
      for (let i = 20; i >= 0; i--) { const u = i / 20; sh.lineTo(u * c, -5 * t * 0.6 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4) * c); }
      const wg = new THREE.ExtrudeGeometry(sh, { depth: 6.4, bevelEnabled: false, curveSegments: 4 });
      wg.translate(0, 0, -3.2); wg.rotateZ(Math.PI / 2); paint.add(place(wg, x, 0.75, z), 0xa9b54d);
      for (let i = -3; i <= 3; i++) paint.box(0.03, 1.7, 0.02, x, 1.6, z + i * 0.9 + 0.45, 0x8a9640);
      this.foot(x, z, 1.8, 7.5, 0, 0.7);
    }
    // --- the plane being built: fuselage frames and stringers on trestles, a tarp-covered wing on stands
    {
      const x0 = 33, z0 = 12, L = 9, prof = (t) => 0.95 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.95)) ** 0.7 * (1 - 0.55 * t) + 0.08;
      const yc = (t) => 2.0 + t * 0.55, n = 13;
      for (let i = 0; i <= n; i++) {
        const t = i / n, rr = prof(t), z = z0 - L / 2 + t * L;
        metal.add(place(new THREE.TorusGeometry(rr, 0.035, 5, 24), x0, yc(t), z), 0xc0c6cc);
      }
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        for (let i = 0; i < n; i++) {
          const t0 = i / n, t1 = (i + 1) / n;
          metal.beam(V(x0 + Math.cos(a) * prof(t0), yc(t0) + Math.sin(a) * prof(t0), z0 - L / 2 + t0 * L), V(x0 + Math.cos(a) * prof(t1), yc(t1) + Math.sin(a) * prof(t1), z0 - L / 2 + t1 * L), 0.03, 0.03, 0xaeb6bd);
        }
      }
      // skin panels on the front third (riveted, primed)
      const skin = new THREE.CylinderGeometry(1, 1, 1, 24, 6, true, 0, Math.PI * 1.3);
      { const p = skin.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 0.5) * 0.32, rr = prof(t) + 0.02; p.setXYZ(i, p.getX(i) * rr, yc(t) - 2.0 + p.getZ(i) * rr, z0 - L / 2 + t * L); } skin.computeVertexNormals(); }
      paint.add(place(skin, x0, 2.0, 0, 0, 0, 0), 0xb7c25a);
      // fin skeleton
      const zt = z0 + L / 2 - 0.2;
      metal.beam(V(x0, yc(1) + 0.1, zt - 1.6), V(x0, yc(1) + 2.0, zt - 0.2), 0.05, 0.05, 0xaeb6bd); metal.beam(V(x0, yc(1) + 2.0, zt - 0.2), V(x0, yc(1) + 2.0, zt + 0.5), 0.05, 0.05, 0xaeb6bd); metal.beam(V(x0, yc(1) + 2.0, zt + 0.5), V(x0, yc(1) + 0.1, zt + 0.6), 0.05, 0.05, 0xaeb6bd);
      // trestles
      for (const z of [z0 - 2.5, z0 + 2.6]) {
        const t = (z - (z0 - L / 2)) / L, top = yc(t) - prof(t) - 0.05;
        paint.box(1.6, 0.12, 0.3, x0, top, z, 0x2f5d8a);
        for (const dx of [-0.7, 0.7]) paint.beam(V(x0 + dx * 0.6, top, z), V(x0 + dx * 1.2, 0, z), 0.08, 0.08, 0x2f5d8a);
        this.foot(x0, z, 2.6, 0.6, 0, 0.6);
      }
      this.foot(x0, z0, 2.2, L, 0, 0.35);
      // tarp-covered wing on two stands
      const wx = 42.6, wz = 14, wl = 7.5, ww = 2.0;
      for (const dz of [-2.5, 2.5]) { paint.box(1.8, 0.9, 0.16, wx, 0.45, wz + dz, 0x5b6a78); this.foot(wx, wz + dz, 2, 0.4, 0, 0.5); }
      const tg = new THREE.PlaneGeometry(ww + 1.2, wl + 0.8, 16, 30); tg.rotateX(-Math.PI / 2);
      { const p = tg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), ex = Math.max(0, Math.abs(x) - ww / 2), ez = Math.max(0, Math.abs(z) - wl / 2); let y = 0.92 + 0.12 * Math.cos((x / ww) * Math.PI) - ex * 1.4 - ez * 1.2 + Math.sin(z * 2.3 + x * 3) * 0.02; p.setY(i, Math.max(0.25, y)); } tg.computeVertexNormals(); }
      tarp.add(place(tg, wx, 0, wz), 0x2a5fa8);
      this.foot(wx, wz, ww + 1, wl + 0.5, 0, 0.8);
    }
    // --- maintenance work platforms (yellow steps + deck + handrails)
    const platform = (x, z, ry) => {
      const c = Math.cos(ry), s = Math.sin(ry), P = (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
      for (let i = 0; i < 6; i++) { const [px, pz] = P(0, -1.2 + i * 0.3); plate.box(1.0, 0.04, 0.28, px, 0.3 + i * 0.3, pz, 0xc8ccd0, ry); }
      { const [px, pz] = P(0, 0.9); plate.box(1.0, 0.06, 1.0, px, 1.85, pz, 0xc8ccd0, ry); }
      for (const dx of [-0.52, 0.52]) {
        paint.beam(V(...xz3(P(dx, -1.45), 0)), V(...xz3(P(dx, 0.5), 1.85)), 0.06, 0.12, 0xf2b01e);
        for (const dz of [0.45, 1.35]) { const [px, pz] = P(dx, dz); paint.box(0.07, 1.85, 0.07, px, 0.925, pz, 0xf2b01e, ry); }
        paint.beam(V(...xz3(P(dx, -1.3), 1.1)), V(...xz3(P(dx, 0.4), 2.9)), 0.04, 0.04, 0xf2b01e);
        { const [ax, az] = P(dx, 0.4), [bx, bz] = P(dx, 1.4); paint.beam(V(ax, 2.9, az), V(bx, 2.9, bz), 0.04, 0.04, 0xf2b01e); }
        { const [px, pz] = P(dx, 1.4); paint.box(0.05, 1.1, 0.05, px, 2.4, pz, 0xf2b01e, ry); }
      }
      for (const dz of [-1.45, 1.35]) for (const dx of [-0.45, 0.45]) { const [px, pz] = P(dx, dz); rubber.cyl(0.07, 0.07, 0.05, px, 0.07, pz, 0x111111, 10, Math.PI / 2, ry); }
      this.foot(x, z, 1.3, 3.0, ry, 0.6);
    };
    const xz3 = ([a, b], y) => [a, y, b];
    platform(-27, -17, 0.4); platform(27.5, 3, -1.2);
    // --- tow tractor (tug) by the door, with its tow bar
    this.tug(35, -32, -0.5);
    // --- traffic cones and a chock pair by the door
    for (const [x, z] of [[-17.5, -36.5], [-17.5, -33.5], [26, -36.5], [26, -33.5]]) { paint.cyl(0.03, 0.17, 0.7, x, 0.37, z, 0xff5a14, 12); paint.cyl(0.115, 0.135, 0.12, x, 0.42, z, 0xf2f2f2, 12); paint.box(0.4, 0.03, 0.4, x, 0.015, z, 0x222222); }
    for (const z of [-37, -36.6]) rubber.box(0.5, 0.15, 0.18, -12, 0.075, z, 0xd9a31a);
    // --- office block with a mezzanine walkway, stairs and railings (back-right corner)
    {
      const X0 = 18, X1 = HW, Z0 = 31, MEZ = 4, YEL = 0xf2b01e;
      block.box(X1 - X0, MEZ, 0.25, (X0 + X1) / 2, MEZ / 2, Z0, 0xd8d4cc); block.box(0.25, MEZ, HD - Z0, X0, MEZ / 2, (Z0 + HD) / 2, 0xd8d4cc);
      for (let i = 0; i < 5; i++) { const x = 21 + i * 5.2; lit.add(place(signQuad(R, 'office', 3.0, 1.2), x, 1.75, Z0 - 0.14, 0, Math.PI), 0xffffff, true); paint.box(3.2, 0.1, 0.2, x, 1.1, Z0 - 0.15, 0x3d4a55); paint.box(3.2, 0.1, 0.12, x, 2.4, Z0 - 0.15, 0x3d4a55); }
      door.box(1.0, 2.1, 0.06, 45.2, 1.05, Z0 - 0.15, 0x3d6e9e);
      // mezzanine slab and its posts
      plate.box(X1 - X0 + 0.3, 0.25, HD - 26.5, (X0 + X1) / 2, MEZ, (26.5 + HD) / 2, 0xaab0b6);
      paint.box(X1 - X0, 0.35, 0.2, (X0 + X1) / 2, MEZ - 0.3, 26.6, 0x4b5763);
      for (let x = X0 + 0.2; x < X1; x += 5.9) { paint.box(0.2, MEZ, 0.2, x, MEZ / 2, 26.7, 0x4b5763); this.foot(x, 26.7, 0.4, 0.4, 0, 0.5); }
      // upper office
      clad.box(X1 - X0, 3.2, 0.1, (X0 + X1) / 2, MEZ + 1.73, Z0 + 0.2, 0xf3f5f7);
      for (let i = 0; i < 4; i++) { const x = 22 + i * 6.5; lit.add(place(signQuad(R, 'office', 4.2, 1.6), x, MEZ + 1.95, Z0 + 0.12, 0, Math.PI), 0xffffff, true); paint.box(4.4, 0.12, 0.25, x, MEZ + 1.1, Z0 + 0.1, 0x3d4a55); }
      paint.box(X1 - X0, 0.25, HD - Z0, (X0 + X1) / 2, MEZ + 3.35, (Z0 + HD) / 2, 0xbfc5ca);
      // railings: along the walkway edge and the open end
      const rail = (a, b) => {
        paint.beam(V(a.x, MEZ + 1.1, a.z), V(b.x, MEZ + 1.1, b.z), 0.05, 0.05, YEL); paint.beam(V(a.x, MEZ + 0.55, a.z), V(b.x, MEZ + 0.55, b.z), 0.04, 0.04, YEL); paint.beam(V(a.x, MEZ + 0.2, a.z), V(b.x, MEZ + 0.2, b.z), 0.02, 0.15, YEL);
        const n = Math.ceil(a.distanceTo(b) / 1.5); for (let i = 0; i <= n; i++) { const p = a.clone().lerp(b, i / n); paint.box(0.05, 1.1, 0.05, p.x, MEZ + 0.68, p.z, YEL); }
      };
      rail(V(X0, 0, 26.5), V(X1 - 0.1, 0, 26.5)); rail(V(X0 - 0.15, 0, 28.5), V(X0 - 0.15, 0, Z0));
      // stairs up to the walkway (rising along +x)
      const S0 = 9.6, N = 22, run = (X0 - S0) / N, rise = MEZ / N, zA = 26.6, zB = 28.4;
      for (let i = 0; i < N; i++) plate.box(run + 0.02, 0.04, zB - zA, S0 + (i + 0.5) * run, (i + 1) * rise, (zA + zB) / 2, 0xb8bec4);
      for (const z of [zA - 0.05, zB + 0.05]) {
        paint.beam(V(S0, 0.1, z), V(X0, MEZ, z), 0.08, 0.3, 0x4b5763);
        paint.beam(V(S0 + 0.2, 1.05, z), V(X0, MEZ + 1.05, z), 0.05, 0.05, YEL);
        for (let i = 1; i < N; i += 4) paint.box(0.045, 1.0, 0.045, S0 + i * run, i * rise + 0.55, z, YEL);
      }
      this.foot(S0 + 4, 27.5, 9, 2.4, 0, 0.35);
      this.foot((X0 + X1) / 2, 28.8, X1 - X0, 5, 0, 0.55);
    }
    // --- wall clock panel above the office
    paint.box(0.9, 0.9, 0.06, 32, 10.2, HD - 0.05, 0x2b3a48);
  }

  radialEngine(x, y, z, ry) {
    const { paint, metal, rubber } = this.B, V = (a, b, c) => new THREE.Vector3(a, b, c);
    const g = new THREE.Group(); // build in local space, then bake through a matrix
    const parts = [];
    const add = (batch, geo, color) => parts.push([batch, geo, color]);
    add(metal, new THREE.CylinderGeometry(0.34, 0.34, 0.42, 20).rotateX(Math.PI / 2), 0x6f7880); // crankcase
    add(metal, new THREE.CylinderGeometry(0.22, 0.34, 0.3, 20).rotateX(Math.PI / 2).translate(0, 0, -0.36), 0x8d969e); // nose case
    add(metal, new THREE.CylinderGeometry(0.06, 0.06, 0.3, 10).rotateX(Math.PI / 2).translate(0, 0, -0.6), 0xb0b6bb); // shaft
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const cyl = new THREE.CylinderGeometry(0.1, 0.1, 0.36, 12); cyl.translate(0, 0.5, 0); cyl.rotateZ(a); add(metal, cyl, 0x3a3f44);
      for (let f = 0; f < 6; f++) { const fin = new THREE.CylinderGeometry(0.14, 0.14, 0.012, 12); fin.translate(0, 0.37 + f * 0.05, 0); fin.rotateZ(a); add(metal, fin, 0x4a5056); }
      const head = new THREE.BoxGeometry(0.2, 0.14, 0.24); head.translate(0, 0.72, 0); head.rotateZ(a); add(metal, head, 0x8d969e);
      const push = new THREE.CylinderGeometry(0.015, 0.015, 0.42, 5); push.translate(0.07, 0.45, -0.12); push.rotateZ(a); add(metal, push, 0xb0b6bb);
      const ex = new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6); ex.rotateX(Math.PI / 2); ex.translate(0, 0.62, 0.22); ex.rotateZ(a); add(metal, ex, 0x6b4a32);
      void c; void s;
    }
    add(metal, new THREE.TorusGeometry(0.58, 0.05, 6, 30).translate(0, 0, 0.36), 0x6b4a32); // collector ring
    const M = new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V(1, 1, 1));
    for (const [b, geo, c] of parts) b.add(geo.applyMatrix4(M), c);
    // the stand: yellow base frame on casters, a post and a mounting ring
    const c = Math.cos(ry), s = Math.sin(ry), P = (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
    for (const dz of [-0.7, 0.7]) { const [px, pz] = P(0, dz); paint.box(1.6, 0.1, 0.1, px, 0.2, pz, 0xf2b01e, ry); }
    for (const dx of [-0.75, 0.75]) { const [px, pz] = P(dx, 0); paint.box(0.1, 0.1, 1.5, px, 0.2, pz, 0xf2b01e, ry); }
    for (const dx of [-0.75, 0.75]) for (const dz of [-0.7, 0.7]) { const [px, pz] = P(dx, dz); rubber.cyl(0.08, 0.08, 0.06, px, 0.08, pz, 0x1a1a1a, 10, Math.PI / 2, ry); }
    { const [px, pz] = P(0, 0.55); paint.box(0.16, y - 0.2, 0.16, px, (y + 0.2) / 2, pz, 0xf2b01e, ry); }
    { const [px, pz] = P(0, 0.45); paint.add(place(new THREE.TorusGeometry(0.4, 0.04, 6, 24), px, y, pz, 0, ry), 0xf2b01e); }
    // a two-blade prop leaning against the stand
    const [bx, bz] = P(0.95, -0.3);
    paint.add(place(new THREE.BoxGeometry(0.14, 2.2, 0.03), bx, 1.1, bz, 0, ry, 0.12), 0x6b4a32); paint.box(0.14, 0.18, 0.031, bx + 0.13, 2.1, bz, 0xf2b01e, ry, 0, 0.12);
    this.foot(x, z, 1.8, 1.8, ry, 0.9);
  }

  tug(x, z, ry) {
    const { paint, metal, rubber, plate, glow } = this.B;
    const c = Math.cos(ry), s = Math.sin(ry), P = (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
    const bx = (w, h, d, dx, y, dz, color, b = paint) => { const [px, pz] = P(dx, dz); b.box(w, h, d, px, y, pz, color, ry); };
    bx(1.7, 0.55, 3.0, 0, 0.62, 0, 0xf2f2f0); bx(1.72, 0.12, 3.02, 0, 0.36, 0, 0x2b2f33);
    bx(1.6, 0.5, 1.2, 0, 1.12, -0.8, 0xf2f2f0); bx(1.62, 0.08, 1.22, 0, 1.0, -0.8, 0xe8590c);
    bx(1.5, 0.05, 1.3, 0, 0.92, 0.6, 0x555b61, plate); // deck
    bx(0.5, 0.12, 0.5, 0, 1.15, 0.5, 0x222222); bx(0.5, 0.55, 0.1, 0, 1.45, 0.78, 0x222222); // seat
    { const [px, pz] = P(0, -0.1); metal.rod(new THREE.Vector3(px, 0.95, pz), new THREE.Vector3(px, 1.45, pz + 0.15 * Math.cos(ry)), 0.025, 0x333333); metal.add(place(new THREE.TorusGeometry(0.17, 0.02, 5, 16), px, 1.48, pz, Math.PI / 2 - 0.5, ry), 0x222222); }
    for (const dx of [-0.85, 0.85]) for (const dz of [-1.0, 1.0]) { const [px, pz] = P(dx, dz); rubber.cyl(0.36, 0.36, 0.3, px, 0.36, pz, 0x1a1a1a, 18, 0, ry, Math.PI / 2); metal.cyl(0.2, 0.2, 0.31, px, 0.36, pz, 0xbfc5ca, 12, 0, ry, Math.PI / 2); }
    { const [px, pz] = P(0, -1.3); glow.cyl(0.08, 0.1, 0.14, px, 1.45, pz, new THREE.Color(1, 0.45, 0.05).multiplyScalar(4), 10); }
    bx(0.3, 0.2, 0.25, 0, 0.5, 1.6, 0x2b2f33); // hitch
    // tow bar lying on the floor beside it
    const [tx, tz] = P(1.7, 0.6); paint.box(0.08, 0.08, 3.4, tx, 0.18, tz, 0xe8590c, ry); rubber.cyl(0.12, 0.12, 0.08, tx - 0.15, 0.12, tz + 1.4, 0x1a1a1a, 10, 0, ry, Math.PI / 2);
    this.foot(x, z, 2.0, 3.4, ry, 1.0);
  }

  // ---------- outside: apron, runway, grass, buildings, hills, sky ----------
  buildOutside() {
    const { ground, apron, marks, paint, clad, glow, metal, sign } = this.B, r = rng(3);
    const quad = (batch, x0, z0, x1, z1, y, color, seg = 1) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, seg, seg); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y, (z0 + z1) / 2); return batch.add(g, color); };
    quad(apron, -260, -170, 260, -HD - 0.35, -0.01, 0xd8d6d0);
    quad(apron, -1800, -345, 1800, -295, -0.02, 0x76797d); // runway (along x)
    quad(apron, -12, -295, 12, -170, -0.015, 0xa9aaac); // taxiway to the runway
    // grass with a little colour variation
    const gg = new THREE.PlaneGeometry(3800, 3800, 48, 48); gg.rotateX(-Math.PI / 2); gg.translate(0, -0.05, -1850);
    { const geo = ground.add(gg, 0xffffff), c = geo.attributes.color, a = new THREE.Color(0x5b7a3a), b = new THREE.Color(0x7d8f48), t = new THREE.Color(); for (let i = 0; i < c.count; i += 3) { t.copy(a).lerp(b, r()); for (let k = 0; k < 3; k++) c.setXYZ(i + k, t.r, t.g, t.b); } }
    // markings: taxi line out of the door, apron edge, runway centreline and edges, threshold bars
    quad(marks, -0.15, -170, 0.15, -HD - 0.4, 0.0, 0xe8a20c); quad(marks, -0.15, -300, 0.15, -170, 0.0, 0xe8a20c);
    for (const z of [-169.5, -HD - 0.6]) quad(marks, -258, z - 0.15, 258, z + 0.15, 0.0, 0xe8a20c);
    for (let x = -1780; x < 1780; x += 50) quad(marks, x, -320.45, x + 30, -319.55, 0.0, 0xf2f2f2);
    for (const z of [-344, -296]) quad(marks, -1800, z - 0.45, 1800, z + 0.45, 0.0, 0xf2f2f2);
    for (const x0 of [-1200, 1170]) for (let i = 0; i < 12; i++) { const z = -342 + i * 3.8 + (i >= 6 ? 6 : 0); quad(marks, x0, z, x0 + 30, z + 1.8, 0.0, 0xf2f2f2); }
    // runway / taxiway edge lights
    for (let x = -1400; x < 1400; x += 60) for (const z of [-347, -293]) glow.box(0.3, 0.3, 0.3, x, 0.15, z, new THREE.Color(1, 0.9, 0.6).multiplyScalar(2));
    for (let z = -290; z < -175; z += 15) for (const x of [-13, 13]) glow.box(0.25, 0.25, 0.25, x, 0.12, z, new THREE.Color(0.2, 0.4, 1).multiplyScalar(2));
    // buildings across the apron and around the field
    const shed = (x, z, w, d, h, color, ry = 0) => {
      clad.box(w, h, d, x, h / 2, z, color, ry);
      const roof = new THREE.CylinderGeometry(w * 0.6, w * 0.6, d, 18, 1, false, -0.85, 1.7); roof.rotateX(Math.PI / 2); roof.rotateZ(0); roof.translate(0, h - w * 0.6 * Math.cos(0.85), 0);
      clad.add(place(roof, x, 0, z, 0, ry), 0x8f99a3);
      // the facade towards us: door leaves, a window band, a number
      const fz = z + d / 2 + 0.15, n = Math.max(3, Math.round(w / 12));
      for (let i = 0; i < n; i++) this.B.door.box(w * 0.85 / n - 0.3, h * 0.72, 0.25, x - w * 0.425 + (i + 0.5) * w * 0.85 / n, h * 0.36, fz, 0xb9c6d2);
      this.B.sky.box(w * 0.85, 0.8, 0.1, x, h * 0.72 + 0.8, fz + 0.1, 0xffffff);
      paint.box(w, 0.6, 0.4, x, h * 0.72 + 0.1, fz, 0x50606e);
    };
    shed(-150, -215, 60, 40, 14, 0xe6ecf0); shed(-75, -215, 50, 36, 12, 0xf0ebe0); shed(120, -220, 70, 44, 16, 0xdde6ee);
    shed(-420, -700, 80, 50, 18, 0xb8c2cc); shed(380, -800, 60, 40, 14, 0xd0ccc0);
    // control tower
    paint.box(8, 22, 8, 210, 11, -190, 0xe8e4dc); paint.cyl(7, 6, 4.5, 210, 24.2, -190, 0x37474f, 8); glow.cyl(6.6, 6.6, 2.8, 210, 24.4, -190, new THREE.Color(0.55, 0.7, 0.8).multiplyScalar(0.8), 8); paint.cyl(7.6, 7.6, 0.6, 210, 26.8, -190, 0xe8e4dc, 8);
    metal.rod(new THREE.Vector3(210, 27, -190), new THREE.Vector3(210, 33, -190), 0.12, 0x999999);
    // windsock
    metal.rod(new THREE.Vector3(-60, 0, -180), new THREE.Vector3(-60, 7, -180), 0.08, 0xdddddd);
    for (let i = 0; i < 5; i++) paint.cyl(0.42 - i * 0.05, 0.47 - i * 0.05, 0.8, -60 + 0.4 + i * 0.8, 6.6 - i * 0.1, -180, i % 2 ? 0xffffff : 0xff5a14, 10, 0, 0, Math.PI / 2 + 0.12, true);
    // apron flood light masts
    for (const x of [-120, 0, 120]) { metal.rod(new THREE.Vector3(x, 0, -168), new THREE.Vector3(x, 22, -168), 0.25, 0xa0a5aa); paint.box(4, 1.2, 0.6, x, 22, -168, 0x50565c); glow.box(3.6, 0.9, 0.05, x, 22, -167.65, new THREE.Color(1, 0.95, 0.85).multiplyScalar(3)); }
    // the fuel bowser parked on the apron
    {
      const x = -32, z = -66, ry = 0.35, c = Math.cos(ry), s = Math.sin(ry), P = (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
      const bx = (w, h, d, dx, y, dz, color, b = paint) => { const [px, pz] = P(dx, dz); b.box(w, h, d, px, y, pz, color, ry); };
      bx(2.5, 2.2, 2.2, 0, 1.6, -3.4, 0xf2f2f0); bx(2.3, 0.9, 0.05, 0, 2.1, -4.52, 0x30404c); bx(2.5, 0.4, 8.6, 0, 0.75, 0, 0x2b2f33);
      { const [px, pz] = P(0, 1.2); paint.add(place(new THREE.CylinderGeometry(1.25, 1.25, 6, 24).rotateX(Math.PI / 2), px, 2.25, pz, 0, ry), 0xf4f4f4); paint.add(place(new THREE.CylinderGeometry(1.27, 1.27, 0.5, 24).rotateX(Math.PI / 2), px, 2.25, pz, 0, ry), 0xc8102e); }
      for (const side of [-1, 1]) { const [px, pz] = P(side * 1.27, 1.6); sign.add(place(signQuad(this.atlas.R, 'jeta1', 2.4, 0.6), px, 2.35, pz, 0, ry + side * Math.PI / 2), 0xffffff, true); }
      for (const dz of [-3.3, 1.2, 2.8]) for (const dx of [-1.1, 1.1]) { const [px, pz] = P(dx, dz); this.B.rubber.cyl(0.5, 0.5, 0.4, px, 0.5, pz, 0x1a1a1a, 16, 0, ry, Math.PI / 2); }
    }
    // a parked light aircraft (simple shapes) on the apron
    {
      const x = 46, z = -82, ry = -2.3;
      const M = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1));
      const add = (geo, color) => paint.add(geo.applyMatrix4(M), color);
      add(new THREE.CylinderGeometry(0.55, 0.25, 7, 14).rotateX(Math.PI / 2).translate(0, 1.6, 0.6), 0xf4f4f4);
      add(new THREE.BoxGeometry(10.5, 0.12, 1.5).translate(0, 2.3, -0.9), 0xf4f4f4);
      add(new THREE.BoxGeometry(3.4, 0.08, 1.0).translate(0, 1.7, 3.7), 0xf4f4f4); add(new THREE.BoxGeometry(0.08, 1.3, 1.0).translate(0, 2.3, 3.8), 0xc8102e);
      add(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6).translate(0, 0.7, -2.4), 0x333333);
      for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 6).rotateZ(sx * 0.6).translate(sx * 0.6, 0.7, -0.4), 0x333333);
      add(new THREE.BoxGeometry(0.1, 1.8, 0.12).translate(0, 1.6, -2.95), 0x222222);
    }
  }
}
// one point for the corners that are the same in everything (each triangle came with three of its own)
function weld(g) {
  const A = Object.values(g.attributes), n = A[0].count, seen = new Map(), idx = new Uint32Array(n), first = [];
  for (let i = 0; i < n; i++) { let k = ''; for (const a of A) k += Buffer.from(a.array.buffer, a.array.byteOffset + i * a.itemSize * 4, a.itemSize * 4).toString('latin1'); let at = seen.get(k); if (at === undefined) { seen.set(k, (at = first.length)); first.push(i); } idx[i] = at; }
  const o = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) { const z = a.itemSize, v = new Float32Array(first.length * z); first.forEach((i, j) => { for (let c = 0; c < z; c++) v[j * z + c] = a.array[i * z + c]; }); o.setAttribute(k, new THREE.BufferAttribute(v, z)); }
  o.setIndex(new THREE.BufferAttribute(first.length > 65535 ? idx : Uint16Array.from(idx), 1)); return o;
}
// => { mesh: { material: geometry }, feet: [[x, z, w, d, rot, strength]], lamps: [[x, z]] }
export function hangar() { const H = new Hangar(), mesh = {}; for (const k in H.B) { const g = H.B[k].merged(); if (g) mesh[k] = g; } return { mesh, feet: H.footprints, lamps: H.lamps }; }
