// Boat parts (the Boat tab): four hulls, three ways to push a boat along and a few boat fittings. They register into
// PARTS like parts.js's own (same fields, same build(color, { detail }) contract), so the hangar, physics and save codes
// treat them like any other part.
//
// A hull is any part with `boatHull`: a build with one makes the whole vehicle a boat (boat.js floats it). Its meshes
// tagged userData.hull are what floats: boat.js measures them once per part (hullColumns) with vertical rays, so a
// resized or rotated hull, or a kid's own mix of hulls, floats by its real shape.
// The motors carry engine.type 'marine' (boat.js pushes the boat with them, only while their propeller or jet intake
// is under water): an outboard that swivels to steer, a propeller and rudder under the hull, and a water jet whose
// nozzle swivels. Their swivelling piece is userData.strut and the propeller userData.fan (spun by aircraft.js like a
// jet's fan), so the draw-call merge keeps both moving.
//
// The hulls are lofted from stations (bow to stern): keel, chine, gunwale and, inside the gunwale, a deck that drops
// into a cockpit or a working deck behind bulwarks where the stations say so. Painted bottom, a boot stripe, topsides,
// a white gunwale cap and deck, each one strip so the creases stay crisp; the transom closes the stern.
import * as THREE from 'three';
import { mergeVertices } from './mergeVerts.js';
import { def } from './parts.js';
import { M } from './materials.js';
import { PM } from './planeMaterials.js';
import { V, bar, pipe, Bag, seatGeo, ringLoft } from './partDetail.js';
import * as CK from './cabKit.js';
import * as LS from './liveScreens.js';
import { carpetM, floorMat, gel, nonSkid, vinyl } from './partMaterials.js';

// An upholstered cushion: a rounded box (corner radius r) whose faces bulge out by `bulge`; `pleats` horizontal channels
// sewn across the front face (backrests). Centred on the origin, w x h x d.
function cushion(w, h, d, r = 0.05, bulge = 0.02, pleats = 0) {
  const g = new THREE.BoxGeometry(w, h, d, 16, 12, 12), p = g.attributes.position, hw = w / 2, hh = h / 2, hd = d / 2, q = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    q.fromBufferAttribute(p, i); c.set(THREE.MathUtils.clamp(q.x, -hw + r, hw - r), THREE.MathUtils.clamp(q.y, -hh + r, hh - r), THREE.MathUtils.clamp(q.z, -hd + r, hd - r));
    const n = q.clone().sub(c); const L = n.length() || 1; n.divideScalar(L); q.copy(c).addScaledVector(n, r);
    const ux = q.x / hw, uy = q.y / hh, uz = q.z / hd; // bulge: the stuffing pushes each face out in the middle
    q.addScaledVector(n, bulge * Math.max(0, 1 - ux * ux) * Math.max(0, 1 - uy * uy) * Math.max(0, 1 - uz * uz) * 4);
    if (pleats && n.z < -0.5) { const t = (q.y / h + 0.5) * (pleats + 1); q.z += 0.012 * Math.exp(-(((t - Math.round(t)) / 0.08) ** 2)) * (Math.round(t) > 0 && Math.round(t) <= pleats ? 1 : 0); }
    p.setXYZ(i, q.x, q.y, q.z);
  }
  g.deleteAttribute('normal'); const m = mergeVertices(g, 1e-4); m.computeVertexNormals(); return m;
}
// piping: a thin welted cord round a cushion's top edge (a rounded rectangle at height y)
function piping(w, d, r, y, rad = 0.008) {
  const pts = [], hw = w / 2 - r, hd = d / 2 - r;
  for (const [cx, cz, a0] of [[hw, hd, 0], [-hw, hd, Math.PI / 2], [-hw, -hd, Math.PI], [hw, -hd, Math.PI * 1.5]]) for (let k = 0; k <= 6; k++) { const a = a0 + (k / 6) * Math.PI / 2; pts.push(V(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r)); }
  pts.push(pts[0].clone()); return pipe(pts, rad, 6, 120);
}
export const WHITE = 0xf4f4f0, TEAK = 0xb8956a;

// ---------- hull lofting ----------
// A station: { z, yk (keel), hc, yc (chine half-width, height), hg, ys (gunwale), yd (deck / cockpit floor), t (gunwale
// cap width) }. dense(): stations every `step` metres, linear between the given ones, then the shape lines (not the
// deck drops) eased with a light smoothing pass.
const KEYS = ['yk', 'hc', 'yc', 'hg', 'ys', 't'];
export function dense(S, step = 0.1) {
  const out = [];
  for (let i = 0; i < S.length - 1; i++) {
    const a = S[i], b = S[i + 1], n = Math.max(1, Math.round((b.z - a.z) / step));
    for (let k = 0; k < n; k++) { const t = k / n, o = { z: a.z + (b.z - a.z) * t }; for (const key of [...KEYS, 'yd']) o[key] = a[key] + (b[key] - a[key]) * t; out.push(o); }
  }
  out.push({ ...S.at(-1) });
  for (let pass = 0; pass < 3; pass++) {
    const prev = out.map((s) => ({ ...s }));
    for (let i = 1; i < out.length - 1; i++) for (const key of KEYS) out[i][key] = (prev[i - 1][key] + 2 * prev[i][key] + prev[i + 1][key]) / 4;
  }
  return out;
}
// the points of one station's half section (x >= 0): keel, chine, boot-stripe top, gunwale, cap inner edge, deck edge, deck middle
function section(s) {
  const K = [0, s.yk], C = [s.hc, s.yc], G = [s.hg, s.ys], B = [s.hc + (s.hg - s.hc) * 0.16, s.yc + (s.ys - s.yc) * 0.16];
  const flare = Math.min(0.06, (s.ys - s.yc) * 0.08), mid = [(s.hc + s.hg) / 2 + flare, (s.yc + s.ys) / 2];
  const I = [Math.max(0, s.hg - s.t), s.ys], F = [Math.max(0, s.hg - s.t), Math.min(s.ys, s.yd)], Mid = [0, Math.min(s.ys, s.yd)];
  return { K, C, B, mid, G, I, F, Mid };
}
// a strip through the stations: cols = which section points, left to right; sx = +1 / -1 (side)
function strip(S, cols, sx) {
  const pos = [], uv = [], idx = [], n = cols.length;
  for (const s of S) {
    const sec = section(s); let arc = 0, prev = null;
    for (const c of cols) {
      const p = sec[c], x = p[0] * sx, y = p[1];
      if (prev) arc += Math.hypot(x - prev[0], y - prev[1]); prev = [x, y];
      pos.push(x, y, s.z); uv.push(s.z, arc);
    }
  }
  for (let j = 0; j < S.length - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = j * n + i + 1, c = (j + 1) * n + i + 1, d = (j + 1) * n + i;
    if (sx > 0) idx.push(a, c, d, a, b, c); else idx.push(a, d, c, a, c, b); // (outward)
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// the transom: the last station's whole section as a flat polygon facing aft
function transom(s) {
  const sec = section(s), ring = [];
  for (const c of ['K', 'C', 'B', 'mid', 'G', 'I', 'F']) ring.push(sec[c]);
  ring.push(sec.Mid);
  for (const c of ['F', 'I', 'G', 'mid', 'B', 'C']) ring.push([-sec[c][0], sec[c][1]]);
  const pts = []; for (const p of ring) if (!pts.length || Math.hypot(p[0] - pts.at(-1).x, p[1] - pts.at(-1).y) > 1e-4) pts.push(new THREE.Vector2(p[0], p[1]));
  if (pts[0].distanceTo(pts.at(-1)) < 1e-4) pts.pop();
  let tris = THREE.ShapeUtils.triangulateShape(pts, []);
  const pos = [], uv = []; for (const p of pts) { pos.push(p.x, p.y, s.z); uv.push(p.x, p.y); }
  const idx = []; for (const t of tris) { const [a, b, c] = t, ax = pts[b].x - pts[a].x, ay = pts[b].y - pts[a].y, bx = pts[c].x - pts[a].x, by = pts[c].y - pts[a].y; if (ax * by - ay * bx > 0) idx.push(a, b, c); else idx.push(a, c, b); }
  tris = null;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// The hull's skin as meshes on g (all tagged hull: they are what floats). o: { bottom, stripe, side, deck, floor } colours.
export function hullSkin(g, S, o) {
  const add = (geo, m) => { const mesh = new THREE.Mesh(geo, m); mesh.userData.hull = true; mesh.userData.openOk = 'hull skin: bottom, topsides, gunwale, deck and transom meet edge to edge'; g.add(mesh); return mesh; };
  const b = new Bag();
  for (const sx of [1, -1]) {
    b.add(strip(S, ['K', 'C'], sx), gel(o.bottom));
    b.add(strip(S, ['C', 'B'], sx), gel(o.stripe));
    b.add(strip(S, ['B', 'mid', 'G'], sx), o.sideMat || gel(o.side));
    b.add(strip(S, ['G', 'I'], sx), gel(o.deck));
    b.add(strip(S, ['I', 'F'], sx), gel(o.deck));
  }
  b.add(strip(S, ['F', 'Mid'], 1), nonSkid(o.floor)); b.add(strip(S, ['F', 'Mid'], -1), nonSkid(o.floor));
  b.add(transom(S.at(-1)), gel(o.side === o.bottom ? o.deck : o.side));
  for (const [m, geos] of b.b) { const merged = geos.length > 1 ? mergeAll(geos) : geos[0]; add(merged, m); }
  b.b.clear();
}
function mergeAll(geos) {
  let n = 0, ni = 0; for (const g of geos) { n += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = new Uint32Array(ni); let o = 0, oi = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); uv.set(g.attributes.uv.array, o * 2);
    const I = g.index.array; for (let k = 0; k < I.length; k++) idx[oi + k] = I[k] + o; o += g.attributes.position.count; oi += I.length;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.BufferAttribute(uv.slice(), 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}
// station lookup (interpolated) at z
export function stationAt(S, z) {
  if (z <= S[0].z) return S[0]; if (z >= S.at(-1).z) return S.at(-1);
  for (let i = 1; i < S.length; i++) if (S[i].z >= z) { const a = S[i - 1], b = S[i], t = (z - a.z) / (b.z - a.z || 1), o = { z }; for (const k of [...KEYS, 'yd']) o[k] = a[k] + (b[k] - a[k]) * t; return o; }
  return S.at(-1);
}
export const st = (z, yk, hc, yc, hg, ys, yd, t) => ({ z, yk, hc, yc, hg, ys, yd, t });

// ---------- the hulls ----------
// Speedboat: a deep-V bowrider. Foredeck, windscreen, a cockpit with two bucket seats and a bench, a helm console.
const SPEED = dense([
  st(-3.3, 0.62, 0.0, 0.62, 0.0, 1.02, 1.02, 0.0), st(-3.05, 0.25, 0.3, 0.45, 0.42, 1.0, 1.0, 0.06), st(-2.6, 0.02, 0.62, 0.3, 0.78, 0.97, 0.97, 0.08),
  st(-1.9, -0.16, 0.88, 0.17, 1.0, 0.94, 0.94, 0.09), st(-1.25, -0.25, 1.0, 0.1, 1.1, 0.92, 0.92, 0.09), st(-1.15, -0.26, 1.01, 0.09, 1.11, 0.92, 0.42, 0.1),
  st(0.0, -0.29, 1.05, 0.07, 1.14, 0.9, 0.4, 0.12), st(1.6, -0.3, 1.06, 0.06, 1.14, 0.88, 0.4, 0.12), st(2.3, -0.3, 1.06, 0.06, 1.14, 0.87, 0.4, 0.12),
  st(2.4, -0.3, 1.06, 0.06, 1.14, 0.87, 0.8, 0.12), st(3.2, -0.29, 1.04, 0.07, 1.1, 0.86, 0.8, 0.12),
]);
export const SPEED_TRANSOM = { y: 0.86, z: 3.2 }; // where an outboard clamps on
function speedHull(c, lv) {
  const g = new THREE.Group();
  hullSkin(g, SPEED, { bottom: WHITE, stripe: 0x15161a, side: c, deck: WHITE, floor: 0xd8d6cf });
  const b = new Bag(), nb = new Bag(), chrome = M.chrome(), seatM = vinyl(WHITE), seatM2 = vinyl(c);
  // windscreen: a raked, wrap-around pane on the front of the cockpit, its foot on the deck
  { const n = 16, rows = [[], []];
    for (let i = 0; i <= n; i++) {
      const u = i / n * 2 - 1, x = u * 1.0, z = -1.3 + 0.22 * u * u, s = stationAt(SPEED, z), y0 = s.ys - 0.012;
      rows[0].push(V(x, y0, z)); rows[1].push(V(x * 0.92, y0 + 0.42, z + 0.28));
    }
    const pos = [], idx = []; for (const r of rows) for (const p of r) pos.push(p.x, p.y, p.z);
    for (let i = 0; i < n; i++) idx.push(i, i + 1, n + 2 + i, i, n + 2 + i, n + 1 + i);
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wg.setIndex(idx); wg.computeVertexNormals();
    g.add(new THREE.Mesh(wg, M.glass(0x6f8fa8)));
    b.add(pipe(rows[1], 0.018, 6, 48), chrome); // top frame
    for (const k of [0, n]) b.add(bar(rows[0][k], rows[1][k], 0.03, 0.03, true, 6), chrome);
  }
  // helm console (starboard) and the passenger's glovebox (port), on the cockpit floor, 67 cm tall (the wheel is
  // mounted on the helm console's back face: seats[0].helm)
  for (const sx of [1, -1]) {
    const w = 0.62, x = sx * 0.5, z0 = -1.12, z1 = -0.55, y0 = 0.38, y1 = 1.1;
    const geo = new THREE.BoxGeometry(w, y1 - y0, z1 - z0); geo.translate(x, (y0 + y1) / 2, (z0 + z1) / 2); b.add(geo, gel(WHITE));
    const dash = new THREE.BoxGeometry(w * 0.92, 0.04, 0.3); dash.rotateX(-0.35); dash.translate(x, y1 + 0.005, z1 - 0.14); b.add(dash, M.black());
  }
  // bucket seats on pedestals (cushion 42 cm above the deck, a helm seat's height), a bench across the back
  for (const sx of [1, -1]) {
    const ped = new THREE.CylinderGeometry(0.08, 0.12, 0.38, 12); ped.translate(sx * 0.5, 0.58, 0.25); b.add(ped, chrome);
    const s = seatGeo(0.5, 0.55, 0.46, 0.2); s.translate(sx * 0.5, 0.77, 0.42); b.add(s, sx > 0 ? seatM2 : seatM);
    if (lv) { const pc = cushion(0.44, 0.1, 0.42, 0.045, 0.014); pc.translate(sx * 0.5, 0.8, 0.2); b.add(pc, sx > 0 ? seatM2 : seatM); b.add(piping(0.43, 0.41, 0.045, 0.845).translate(sx * 0.5, 0, 0.2), sx > 0 ? seatM : seatM2); }
  }
  { // the bench: a moulded gelcoat base, three upholstered seat cushions with piping, three pleated back cushions
    const base = new THREE.BoxGeometry(1.94, 0.26, 0.56); base.translate(0, 0.53, 2.06); b.add(base, gel(WHITE));
    for (const cx of [-0.63, 0, 0.63]) {
      const sc = cushion(0.61, 0.16, 0.54, 0.055, 0.018); sc.translate(cx, 0.74, 2.04); b.add(sc, seatM);
      b.add(piping(0.6, 0.53, 0.055, 0.81).translate(cx, 0, 2.04), seatM2);
      const bk = cushion(0.61, 0.46, 0.13, 0.05, 0.016, 2); bk.rotateX(-0.12); bk.translate(cx, 1.05, 2.31); b.add(bk, seatM2); // (its lower edge on the seat cushion's back)
    }
  }
  // rub rail along the gunwale, bow rails, cleats
  { const rail = []; for (let k = 0; k <= 40; k++) { const s = stationAt(SPEED, -3.28 + 6.46 * (k / 40)); rail.push(V(s.hg + 0.01, s.ys - 0.02, s.z)); }
    for (const sx of [1, -1]) b.add(pipe(rail.map((p) => V(p.x * sx, p.y, p.z)), 0.035, 6, 120), M.darkMetal()); }
  if (lv) {
    // the helm's engine display in a binnacle on the console's dash, raised and turned to the driver (as a bowrider's
    // glass dash): the revs, the speed, trim and fuel, live (liveDisplays.js)
    { const lp = CK.livePanel(), m = CK.faceM(V(0.5, 1.2, -0.64), V(0, 0.42, 0.91));
      CK.screen(b, nb, m, 0.2, 0.1, 'engine', { d: 0.035, border: 0.012, housing: M.black(), fittings: false, live: { panel: lp, draw: CK.boatDash, px: [256, 128] } }); // (in the dash's own black: no extra draw call but the display's)
      lp.to(g); }
    for (const sx of [1, -1]) { // bow rail on stanchions
      const pts = []; for (let k = 0; k <= 8; k++) { const z = -3.0 + 1.6 * (k / 8), s = stationAt(SPEED, z); pts.push(V(sx * Math.max(0.05, s.hg - 0.08), s.ys + 0.38, z)); }
      b.add(pipe(pts, 0.016, 6, 40), chrome);
      for (const k of [0, 4, 8]) { const p = pts[k], s = stationAt(SPEED, p.z); b.add(bar(V(p.x, s.ys - 0.01, p.z), p, 0.03, 0.03, true, 6), chrome); }
    }
    for (const [sx, z] of [[1, -2.5], [-1, -2.5], [1, 2.9], [-1, 2.9]]) { const s = stationAt(SPEED, z), cl = new THREE.BoxGeometry(0.05, 0.05, 0.2); cl.translate(sx * (s.hg - 0.06), s.ys + 0.02, z); nb.add(cl, chrome); }
    // the cockpit's furniture: upholstered side bolsters along both inner gunwales, a snap-in carpet, cup holders in the
    // gunwale tops, speaker grilles low on the side panels and a grab handle for the passenger
    const carpet = carpetM();
    { const m = new THREE.Shape(), hw = 0.82, z0 = -0.52, z1 = 1.74, rr = 0.12; m.moveTo(-hw + rr, z0); m.lineTo(hw - rr, z0); m.quadraticCurveTo(hw, z0, hw, z0 + rr); m.lineTo(hw, z1 - rr); m.quadraticCurveTo(hw, z1, hw - rr, z1); m.lineTo(-hw + rr, z1); m.quadraticCurveTo(-hw, z1, -hw, z1 - rr); m.lineTo(-hw, z0 + rr); m.quadraticCurveTo(-hw, z0, -hw + rr, z0);
      const mg = new THREE.ExtrudeGeometry(m, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.006, bevelSegments: 2, curveSegments: 6 }); mg.rotateX(Math.PI / 2); mg.translate(0, 0.418, 0); b.add(mg, carpet); }
    for (const sx of [1, -1]) {
      const bl = cushion(0.09, 0.2, 2.25, 0.04, 0.012); bl.translate(sx * 0.975, 0.74, 0.63); b.add(bl, seatM);
      b.add(piping(0.09, 2.25, 0.04, 0.84).translate(sx * 0.975, 0, 0.63), seatM2);
      for (const z of [0.25, 1.45]) { const ys = stationAt(SPEED, z).ys; // (on the gunwale top, which falls towards the stern)
        const ring = new THREE.TorusGeometry(0.045, 0.008, 8, 24); ring.rotateX(Math.PI / 2); ring.translate(sx * 1.05, ys + 0.007, z); nb.add(ring, chrome);
        const cup = new THREE.CylinderGeometry(0.042, 0.04, 0.012, 20); cup.translate(sx * 1.05, ys + 0.002, z); nb.add(cup, M.black()); }
      for (const z of [0.55, 1.45]) { const s = stationAt(SPEED, z), wx = s.hg - s.t; // (flush on the inner side panel, wherever the hull puts it)
        const g2 = new THREE.CylinderGeometry(0.075, 0.075, 0.01, 28); g2.rotateZ(Math.PI / 2); g2.translate(sx * (wx - 0.005), 0.54, z); nb.add(g2, M.black());
        const r2 = new THREE.TorusGeometry(0.078, 0.008, 6, 28); r2.rotateY(Math.PI / 2); r2.translate(sx * (wx - 0.007), 0.54, z); nb.add(r2, chrome); }
    }
    { const hpts = []; for (let k = 0; k <= 10; k++) { const t = k / 10; hpts.push(V(-1.02, 0.905 + Math.sin(t * Math.PI) * 0.07, -0.55 + t * 0.32)); } b.add(pipe(hpts, 0.013, 8, 30), chrome); } // grab handle
    // spray strakes along the bottom (each half sunk into the skin)
    for (const f of [0.35, 0.68]) for (const sx of [1, -1]) {
      const pts = []; for (let k = 0; k <= 20; k++) { const z = -2.4 + 5.4 * (k / 20), s = stationAt(SPEED, z); pts.push(V(sx * s.hc * f, s.yk + (s.yc - s.yk) * f - 0.004, z)); }
      b.add(pipe(pts, 0.022, 4, 40), gel(WHITE));
    }
  }
  b.to(g); nb.to(g, true);
  g.userData.seats = [{ p: [0.5, 0.82, 0.3], s: 1, fit: { at: [0.5, 0.77, 0.42], dims: [0.5, 0.55, 0.46, 0.2], floor: 0.433 }, helm: { col: [0, 0.36, -0.5], tilt: 0.42 } }, { p: [-0.5, 0.82, 0.3], s: 1, role: 'crew', fit: { at: [-0.5, 0.77, 0.42], dims: [0.5, 0.55, 0.46, 0.2], floor: 0.433 } }]; // driver to starboard (fit: the bucket seats' seatGeo and the carpet's top, so the crew sit on them, feet on the floor)
  return g;
}

export const SKI_TRANSOM = { y: -0.12, z: 1.6 };

export const PONTOON_TRANSOM = { y: 0.55, z: 3.25 };

// Workboat: a beamy, high-bowed hull with a working deck behind bulwarks, a fat rubber fender all round and a bow pudding.
export const WORK = dense([
  st(-5.0, 1.15, 0.0, 1.25, 0.0, 2.05, 2.05, 0.0), st(-4.6, 0.35, 0.8, 0.65, 1.0, 1.95, 1.6, 0.16), st(-3.8, -0.25, 1.45, 0.28, 1.6, 1.8, 1.42, 0.16),
  st(-2.5, -0.52, 1.7, 0.12, 1.78, 1.66, 1.3, 0.16), st(0.0, -0.6, 1.76, 0.06, 1.82, 1.55, 1.24, 0.16), st(3.5, -0.56, 1.72, 0.06, 1.78, 1.5, 1.2, 0.16),
  st(4.75, -0.44, 1.62, 0.1, 1.68, 1.5, 1.2, 0.16), st(4.85, -0.42, 1.61, 0.11, 1.67, 1.5, 1.5, 0.16), st(5.0, -0.38, 1.6, 0.13, 1.65, 1.5, 1.5, 0.16),
]);
export const WORK_DECK = (z) => stationAt(WORK, z).yd;
export const WORK_BOTTOM = (x, z) => { const s = stationAt(WORK, z); return s.yk + (s.yc - s.yk) * Math.min(1, Math.abs(x) / Math.max(0.01, s.hc)); };

// ---------- propulsion ----------
// Outboard motor. Origin: where its clamp bracket sits on the transom's top edge (the transom face at z = 0, the motor
// behind it at +z). The whole motor swivels about the steering axis to steer; the propeller is at the foot of the leg.
export const OB = { pivotZ: 0.32, prop: [0, -1.22, 0.66], legBot: -1.2 };
// Propeller and rudder under the hull (an inboard engine drives it through the shaft). Origin: the strut's foot on the
// hull bottom. The rudder blade (behind the propeller) turns to steer.
export const IB = { prop: [0, -0.42, 0.42], rudder: [0, -0.42, 0.85] };
// Water jet: an intake under the hull, a pump behind it and a nozzle out of the transom that swivels to steer.
// Origin: the bottom of the transom on the keel line (the transom face at z = 0).
export const WJ = { intake: [0, -0.02, -0.75], nozzle: [0, 0.1, 0.34], pivotZ: 0.12 };

// ---------- fittings ----------
// Wheelhouse: a cabin with glass all round, a helm inside, a roof with a mast, a searchlight and work lights. Laid
// out after fireboat, tug and pilot-boat wheelhouses: the front windows raked out at the top (no glare, spray runs
// off) with pantograph wipers, framed panes all round, a dark non-skid sole, a full-width helm console whose sloped
// face carries the radar, the chart plotter and the engine monitor, a VHF radio, the fire-monitor panel and its
// joystick, a switch panel, twin throttles and a compass binnacle on the dash top; an overhead console with the
// radios and the searchlight's control; the helm chair on a pedestal with armrests; teak sills, a bench aft and the
// door in the after bulkhead. The helmsman's declaration (chair surfaces, wheel, floor) and obstacles match it.
const WH = { W: 2.4, D: 2.4, H0: 1.05, H1: 2.1, RK: 0.14, FL: 0.04 };
function wheelhouse(c, lv) {
  const g = new THREE.Group(), b = new Bag(), nb = new Bag(), paint = gel(c), white = gel(WHITE), { W, D, H0, H1, RK, FL } = WH;
  const frame = CK.satinBlack(), glassM = M.glass(0x5f7f96);
  for (const [x, z, w, d] of [[0, -D / 2, W, 0.08], [0, D / 2, W, 0.08], [-W / 2, 0, 0.08, D], [W / 2, 0, 0.08, D]]) { const p = new THREE.BoxGeometry(w, H0, d); p.translate(x, H0 / 2 - 0.02, z); b.add(p, paint); }
  // the front glass leans out towards the top (z of the front plane at height y)
  const zF = (y) => -D / 2 - RK * (y - H0) / (H1 - H0);
  for (const sx of [-1, 1]) {
    b.add(bar(V(sx * (W / 2 - 0.01), H0 - 0.01, -D / 2 + 0.01), V(sx * (W / 2 - 0.01), H1 + 0.01, zF(H1) + 0.01), 0.1, 0.1), white); // front corner posts, raked
    const p = new THREE.BoxGeometry(0.1, H1 - H0 + 0.02, 0.1); p.translate(sx * (W / 2 - 0.01), (H0 + H1) / 2, D / 2 - 0.01); b.add(p, white);
  }
  { const roof = new THREE.BoxGeometry(W + 0.3, 0.12, D + 0.3); roof.translate(0, H1 + 0.05, 0); b.add(roof, white); }
  // panes (thin slabs between four corners) and their frames: three raked panes in front, two each side, two aft
  // either side of the door
  const pane = (a, e, f, h) => { const n = e.clone().sub(a).cross(h.clone().sub(a)).normalize().multiplyScalar(0.006), q = [a, e, f, h];
    g.add(new THREE.Mesh(ringLoft([q.map((p) => p.clone().add(n)), q.map((p) => p.clone().sub(n))], true, true), glassM)); };
  const MW = 0.05;
  for (const [x0, x1] of [[-W / 2 + 0.06, -0.4 - MW / 2], [-0.4 + MW / 2, 0.4 - MW / 2], [0.4 + MW / 2, W / 2 - 0.06]]) pane(V(x0, H0, zF(H0)), V(x1, H0, zF(H0)), V(x1, H1, zF(H1)), V(x0, H1, zF(H1)));
  for (const sx of [-1, 1]) {
    const X = sx * W / 2;
    pane(V(X, H0, zF(H0) + 0.06), V(X, H0, -MW / 2), V(X, H1, -MW / 2), V(X, H1, zF(H1) + 0.06));
    pane(V(X, H0, MW / 2), V(X, H0, D / 2 - 0.06), V(X, H1, D / 2 - 0.06), V(X, H1, MW / 2));
    b.add(bar(V(sx * 0.4, H0, zF(H0)), V(sx * 0.4, H1, zF(H1)), MW, MW), frame); // front mullions
    { const m = new THREE.BoxGeometry(MW, H1 - H0, MW); m.translate(X, (H0 + H1) / 2, 0); b.add(m, frame); } // side mullion
    { const m = new THREE.BoxGeometry(MW, H1 - H0, MW); m.translate(sx * 0.4, (H0 + H1) / 2, D / 2); b.add(m, frame); } // door posts
  }
  pane(V(-W / 2 + 0.06, H0, D / 2), V(-0.4 - MW / 2, H0, D / 2), V(-0.4 - MW / 2, H1, D / 2), V(-W / 2 + 0.06, H1, D / 2));
  pane(V(0.4 + MW / 2, H0, D / 2), V(W / 2 - 0.06, H0, D / 2), V(W / 2 - 0.06, H1, D / 2), V(0.4 + MW / 2, H1, D / 2));
  pane(V(-0.4 + MW / 2, H0, D / 2), V(0.4 - MW / 2, H0, D / 2), V(0.4 - MW / 2, H1, D / 2), V(-0.4 + MW / 2, H1, D / 2)); // the door's window
  for (const z of [D / 2 - 0.0475, D / 2 + 0.0475]) { // the door in the after bulkhead: its frame strips and handles, inside and out
    for (const x of [-0.38, 0.38]) { const f = new THREE.BoxGeometry(0.04, H0 - 0.03, 0.015); f.translate(x, H0 / 2 - 0.005, z); b.add(f, frame); }
    b.add(bar(V(0.28, 0.82, z + Math.sign(z - D / 2) * 0.003), V(0.28, 0.97, z + Math.sign(z - D / 2) * 0.003), 0.022, 0.022, true, 8), M.steel()); } // (handles on the door's faces)
  b.add(bar(V(-W / 2, H0 + 0.01, zF(H0)), V(W / 2, H0 + 0.01, zF(H0)), 0.06, 0.04), frame); // front sill
  for (const sx of [-1, 1]) b.add(bar(V(sx * W / 2, H0 + 0.01, -D / 2), V(sx * W / 2, H0 + 0.01, D / 2), 0.04, 0.06), frame);
  b.add(bar(V(-W / 2, H0 + 0.01, D / 2), V(W / 2, H0 + 0.01, D / 2), 0.06, 0.04), frame);
  // mast, searchlight, the blue and red lights
  { const mast = new THREE.CylinderGeometry(0.06, 0.08, 1.4, 10); mast.translate(0, H1 + 0.8, 0.5); b.add(mast, white);
    const yard = bar(V(-0.6, H1 + 1.3, 0.5), V(0.6, H1 + 1.3, 0.5), 0.06, 0.06, true, 8); b.add(yard, white);
    const sl = new THREE.CylinderGeometry(0.16, 0.13, 0.3, 14); sl.rotateX(Math.PI / 2); sl.translate(0, H1 + 0.3, -0.7); b.add(sl, M.black());
    const base = new THREE.CylinderGeometry(0.08, 0.1, 0.2, 10); base.translate(0, H1 + 0.16, -0.7); b.add(base, M.black());
    for (const [sx, col] of [[-1, 0xff2020], [1, 0x2050ff]]) { const l = new THREE.SphereGeometry(0.09, 10, 8); l.translate(sx * 0.55, H1 + 1.42, 0.5); b.add(l, PM.light(col)); } }
  // inside: the dark non-skid sole, teak sills on the bulkheads' tops
  { const f = new THREE.BoxGeometry(W - 0.16, FL - 0.02, D - 0.16); f.translate(0, (FL + 0.02) / 2, 0); b.add(f, nonSkid(0x33373c)); }
  for (const [x, z, w, d] of [[-0.77, D / 2 - 0.1, 0.7, 0.12], [0.77, D / 2 - 0.1, 0.7, 0.12], [-(W / 2 - 0.1), 0.19, 0.12, 1.7], [W / 2 - 0.1, 0.19, 0.12, 1.7]]) { const s = new THREE.BoxGeometry(w, 0.025, d); s.translate(x, H0 - 0.005, z); b.add(s, gel(TEAK)); }
  // the helm console: a cabinet across the front, its face sloping up towards the glass, a shelf along the glass
  const CON = { z0: -D / 2 + 0.045, z1: -0.7, top: 1.04, knee: 0.86 };
  { const sh = new THREE.Shape(); [[CON.z0, FL], [CON.z1, FL], [CON.z1, CON.knee], [CON.z1 - 0.06, CON.knee + 0.04], [-1.06, CON.top], [CON.z0, CON.top]].forEach(([z, y], i) => (i ? sh.lineTo(z, y) : sh.moveTo(z, y)));
    const cg = new THREE.ExtrudeGeometry(sh, { depth: W - 0.17, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 }); cg.rotateY(-Math.PI / 2); cg.translate(W / 2 - 0.085, 0, 0); b.add(cg, gel(0xc9ccd0)); }
  const A = V(0, CON.knee + 0.04, CON.z1 - 0.06), Bp = V(0, CON.top, -1.06), L = A.distanceTo(Bp), U = Bp.clone().sub(A).divideScalar(L), N = V(0, -U.z, U.y);
  const fm = (x, s, off = 0) => CK.faceM(A.clone().setX(x).addScaledVector(U, s).addScaledVector(N, off), N, U);
  CK.box(b, fm(0, L / 2, 0.004), [0, 0, 0], [W - 0.25, L - 0.02, 0.008], CK.satinBlack()); // the instrument face: a black panel on the slope
  if (lv) {
    const lp = CK.livePanel(); // (the engine monitor shows the engines live: liveDisplays.js)
    const LV = { radar: { draw: LS.boatRadar, px: [256, 200], hz: 8 }, chart: { draw: LS.chartBoat, px: [256, 200], hz: 6, key: LS.chartKey }, engine: { draw: CK.engineMonitor, px: [256, 192] } }; // (radar, chart plotter, engines: all live)
    for (const [x, w, h, t] of [[0.18, 0.28, 0.22, 'radar'], [0.53, 0.28, 0.22, 'chart'], [0.9, 0.2, 0.15, 'engine']]) CK.screen(b, nb, fm(x, L / 2, 0.008), w, h, t, { live: { panel: lp, ...LV[t] } });
    CK.screws(nb, fm(0, L / 2, 0.008), W - 0.28, L - 0.05, 0.0005); CK.placard(nb, fm(-0.58, L / 2 + 0.105, 0.0085), 0.08, 0.03, 0); CK.placard(nb, fm(-0.95, L / 2 + 0.105, 0.0085), 0.08, 0.03, 2);
    { const m = fm(-0.2, L / 2 + 0.03, 0.009); CK.screen(b, nb, m, 0.19, 0.095, 'vhf', { d: 0.04, border: 0.012 }); // VHF radio and its handset
      const hs = new THREE.CapsuleGeometry(0.022, 0.07, 4, 8); hs.applyMatrix4(fm(-0.36, L / 2, 0.035)); nb.add(hs, CK.blackM()); }
    { const m = fm(-0.58, L / 2, 0.009); CK.face(nb, m, 0.26, 0.13, 'monitor'); } // fire monitor panel
    { const m = fm(-0.95, L / 2, 0.009), w = 0.26, h = 0.13; CK.face(nb, m, w, h, 'switches'); for (let i = 0; i < 8; i++) CK.toggle(nb, m, (40 + i * 62) / 512 * w - w / 2, (0.5 - 69 / 256) * h, M.chrome()); }
    // the fire monitor's joystick (it aims the roof cannon) and twin throttle / gear levers on a control head
    { const m = fm(-0.3, 0.05, 0.009); const boot = new THREE.CylinderGeometry(0.02, 0.035, 0.04, 12); boot.rotateX(Math.PI / 2); boot.applyMatrix4(CK.local(m, 0, 0, 0.02)); nb.add(boot, CK.blackM());
      nb.add(bar(V(0, 0, 0.03), V(0, 0, 0.12), 0.012, 0.012, true, 6).applyMatrix4(m), M.steel()); const kn = new THREE.CapsuleGeometry(0.018, 0.04, 4, 8); kn.rotateX(Math.PI / 2); kn.applyMatrix4(CK.local(m, 0, 0, 0.14)); nb.add(kn, M.paint(0xc8102e)); }
    { const m = fm(0.8, 0.07, 0.009); CK.box(b, m, [0, 0, 0.03], [0.13, 0.1, 0.06], CK.blackM());
      for (const dx of [-0.03, 0.03]) { nb.add(bar(V(dx, 0, 0.05), V(dx, 0.08, 0.17), 0.01, 0.01, true, 6).applyMatrix4(m), M.chrome()); const k = new THREE.SphereGeometry(0.02, 10, 8); k.applyMatrix4(CK.local(m, dx, 0.085, 0.18)); nb.add(k, dx < 0 ? M.paint(0xc8102e) : M.paint(0x2a7d3a)); } }
    // compass binnacle on the dash top, in front of the helm
    { const by = CON.top, bz = -1.1; const base = new THREE.CylinderGeometry(0.058, 0.068, 0.04, 20); base.translate(0.4, by + 0.02, bz); b.add(base, CK.blackM());
      lp.screen(new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0.4, by + 0.05, bz), 0.1, 0.1, { px: [128, 128], hz: 10, z: 0, dark: true, round: true, draw: LS.compassRose, key: LS.compassKey }); // (its card: turning to stay on north)
      const dome = new THREE.SphereGeometry(0.058, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2); dome.translate(0.4, by + 0.04, bz); g.add(new THREE.Mesh(dome, M.glass(0xdfe8ee))); }
    lp.to(g); // (the live displays and the compass card: one draw call)
    // the column's boss where it goes into the console
    { const boss = new THREE.CylinderGeometry(0.085, 0.09, 0.03, 20); boss.rotateX(Math.PI / 2); boss.translate(0.4, 0.757, CON.z1 + 0.015); b.add(boss, CK.blackM()); }
    // overhead console under the roof's front: radios, a loud hailer, the searchlight's joystick, gauges
    { const sh = new THREE.Shape(); [[-1.16, H1 - 0.01], [-0.86, H1 - 0.01], [-0.86, 2.03], [-1.0, 1.9], [-1.16, 1.9]].forEach(([z, y], i) => (i ? sh.lineTo(z, y) : sh.moveTo(z, y)));
      const og = new THREE.ExtrudeGeometry(sh, { depth: 1.8, bevelEnabled: false }); og.rotateY(-Math.PI / 2); og.translate(0.9, 0, 0); b.add(og, gel(0xc9ccd0));
      const oa = V(0, 2.03, -0.86), ob = V(0, 1.9, -1.0), oL = oa.distanceTo(ob), oU = ob.clone().sub(oa).divideScalar(oL), oN = V(0, oU.z, -oU.y);
      const om = (x, s, off = 0.004) => CK.faceM(oa.clone().setX(x).addScaledVector(oU, s).addScaledVector(oN, off), oN, oU.clone().negate());
      for (const x of [0.4, 0.05]) CK.screen(b, nb, om(x, oL / 2), 0.19, 0.095, 'vhf', { border: 0.012 });
      CK.face(nb, om(-0.35, oL / 2), 0.24, 0.12, 'switches');
      for (const x of [-0.68, -0.82]) CK.gauge(nb, om(x, oL / 2, 0.006), 0.045, 'gauge');
      CK.knob(nb, om(0.7, oL / 2), 0, 0, 0.03, CK.blackM()); nb.add(bar(V(0, 0, 0.02), V(0, 0, 0.09), 0.012, 0.012, true, 6).applyMatrix4(om(0.7, oL / 2)), M.steel()); }
    // wipers on the three front panes: a pivot under each, the arm and blade parked across the glass
    { const Ug = V(0, H1 - H0, zF(H1) - zF(H0)).normalize(), Ng = V(0, Ug.z, -Ug.y); // (up the glass, out of it)
      for (const x of [-0.78, 0, 0.78]) { const piv = V(x - 0.06, H0 + 0.07, zF(H0 + 0.07)).addScaledVector(Ng, 0.03), dir = V(1, 0, 0).multiplyScalar(Math.cos(1.3)).addScaledVector(Ug, Math.sin(1.3));
        const cap = new THREE.CylinderGeometry(0.02, 0.02, 0.03, 10); cap.rotateX(Math.PI / 2); cap.applyMatrix4(CK.faceM(piv, Ng)); nb.add(cap, CK.blackM());
        nb.add(bar(piv, piv.clone().addScaledVector(dir, 0.45), 0.014, 0.014), CK.blackM());
        nb.add(bar(piv.clone().addScaledVector(dir, 0.04).addScaledVector(Ng, -0.012), piv.clone().addScaledVector(dir, 0.5).addScaledVector(Ng, -0.012), 0.012, 0.02), M.rubber()); } }
    // the console cabinet's doors (seams, latches) on its vertical face, a rubber mat in the helmsman's footwell
    for (const [x0, x1] of [[-1.06, -0.6], [-0.54, -0.06], [0.68, 1.06]]) { const z = CON.z1 + 0.0015, y0d = FL + 0.08, y1d = 0.66;
      CK.seam(nb, [V(x0, y0d, z), V(x1, y0d, z), V(x1, y1d, z), V(x0, y1d, z), V(x0, y0d, z)]); CK.box(nb, null, [x1 - 0.05, y1d - 0.06, z + 0.006], [0.05, 0.016, 0.012], M.steel()); }
    { const mt = new THREE.BoxGeometry(0.8, 0.006, 0.4); mt.translate(0.4, FL + 0.003, -0.47); b.add(mt, floorMat());
      for (let k = 0; k < 9; k++) { const rb = new THREE.BoxGeometry(0.76, 0.004, 0.012); rb.translate(0.4, FL + 0.007, -0.65 + k * 0.045); b.add(rb, floorMat()); } }
    CK.placard(nb, CK.faceM(V(-0.25, 0.95, D / 2 - 0.041), V(0, 0, -1)), 0.12, 0.06, 2); // data plate on the door, under its window
    for (const [x0, x1] of [[-1.0, 0.12], [0.68, 1.05]]) { // a stainless grab rail along the console's front, clear of the wheel
      b.add(pipe([V(x0, 0.78, CON.z1 + 0.045), V(x1, 0.78, CON.z1 + 0.045)], 0.012, 8, 2), M.steel());
      for (const x of [x0 + 0.03, x1 - 0.03]) b.add(bar(V(x, 0.78, CON.z1), V(x, 0.78, CON.z1 + 0.045), 0.02, 0.02, true, 8), M.steel()); }
    // a bench along the after bulkhead, to port of the door
    { const bs = cushion(0.7, 0.1, 0.4, 0.04, 0.012); bs.translate(-0.78, 0.45, D / 2 - 0.27); b.add(bs, vinyl(0x2b2d31));
      const bb = new THREE.BoxGeometry(0.7, 0.36, 0.38); bb.translate(-0.78, 0.22, D / 2 - 0.27); b.add(bb, gel(0xc9ccd0));
      const bk = cushion(0.7, 0.36, 0.08, 0.035, 0.01, 2); bk.translate(-0.78, 0.74, D / 2 - 0.08); b.add(bk, vinyl(0x2b2d31)); } // (its back against the bulkhead)
  }
  // the helm chair: a pedestal on a base plate, a slide under the seat, upholstered cushions and armrests
  const SEAT = { at: [0.4, 0.42, 0.1], dims: [0.5, 0.55, 0.46, 0.2] }, [sx0, sy0, sz0] = SEAT.at, [sw, sbH, spL, stl] = SEAT.dims, spt = sy0 + 0.02 + 0.126 * sw;
  { const base = new THREE.CylinderGeometry(0.22, 0.24, 0.02, 24); base.translate(sx0, FL + 0.01, -0.05); b.add(base, CK.blackM());
    const ped = new THREE.CylinderGeometry(0.055, 0.065, 0.32, 14); ped.translate(sx0, FL + 0.18, -0.05); b.add(ped, PM.metal('brushed'));
    const sl = new THREE.BoxGeometry(0.34, 0.05, 0.36); sl.translate(sx0, spt - 0.125, -0.1); b.add(sl, CK.blackM()); }
  const seatM = vinyl(0x2b2d31), seatM2 = vinyl(0x1d1e21);
  { const pc = cushion(sw, 0.1, spL, 0.045, 0.014); pc.translate(sx0, spt - 0.05, sz0 + 0.03 - spL / 2); b.add(pc, seatM); // the cushion, its top on the declared pan
    if (lv) b.add(piping(sw - 0.01, spL - 0.01, 0.045, spt - 0.005).translate(sx0, 0, sz0 + 0.03 - spL / 2), seatM2);
    const bk = cushion(sw - 0.02, sbH, 0.1, 0.045, 0.014, 3); bk.translate(0, sbH / 2, 0.05); bk.rotateX(stl); bk.translate(sx0, sy0 + 0.05, sz0 + 0.03); b.add(bk, seatM); // the back, its face on the declared one
    const shl = new THREE.BoxGeometry(sw - 0.04, sbH * 0.9, 0.03); shl.translate(0, sbH * 0.47, 0.115); shl.rotateX(stl); shl.translate(sx0, sy0 + 0.05, sz0 + 0.03); b.add(shl, CK.blackM()); }
  const ARM = []; for (const s of [-1, 1]) { const ax = sx0 + s * 0.3, a = new THREE.CapsuleGeometry(0.035, 0.26, 4, 10); a.rotateX(Math.PI / 2); a.translate(ax, 0.685, -0.02); b.add(a, seatM);
    b.add(bar(V(ax, 0.66, 0.07), V(ax, spt - 0.115, 0.07), 0.03, 0.03), CK.blackM()); b.add(bar(V(ax + s * 0.015, spt - 0.1, 0.07), V(sx0 + s * 0.16, spt - 0.1, 0.07), 0.03, 0.03), CK.blackM());
    ARM.push({ name: 'armrest', capsule: [[ax, 0.685, -0.17], [ax, 0.685, 0.13]], r: 0.035, parts: ['arms', 'hands', 'torso'] }); }
  { const kinds = new Map([[nonSkid(0x33373c), 'floor'], [gel(TEAK), 'brushed'], [vinyl(0x2b2d31), 'leather'], [vinyl(0x1d1e21), 'leather']]);
    CK.cabFinish(CK.collect(g, () => { b.to(g); nb.to(g, true); }), [[-W / 2 + 0.04, FL, -D / 2 + 0.04], [W / 2 - 0.04, H1 - 0.01, D / 2 - 0.04]], { key: 'wheelhouse', kinds, fallback: 'gel' }); } // (grain, scuffs and occlusion into its corners)
  // the helmsman: on the chair's surfaces, feet on the sole, hands on the wheel on the console's face (seats[0].helm)
  const st = { p: [0.4, 0.47, -0.05], s: 1, ctl: 'wheel', fit: { at: SEAT.at, dims: SEAT.dims, floor: FL }, helm: { col: [0, 0.36, -0.5], tilt: 0.42 } };
  st.obstacles = [{ name: 'console', box: [0, (FL + CON.top) / 2, (CON.z0 + CON.z1) / 2], size: [W - 0.17, CON.top - FL, CON.z1 - CON.z0] },
    { name: 'overhead', box: [0, 1.995, -1.01], size: [1.8, 0.19, 0.3] }, { name: 'grab rail', capsule: [[0.68, 0.78, CON.z1 + 0.045], [1.05, 0.78, CON.z1 + 0.045]], r: 0.015 }, { name: 'grab rail', capsule: [[-1.0, 0.78, CON.z1 + 0.045], [0.12, 0.78, CON.z1 + 0.045]], r: 0.015 }, ...ARM];
  g.userData.seats = [st];
  g.userData.interior = [{ box: [0, (0.12 + H1) / 2, 0], size: [W - 0.16, H1 - 0.12, D - 0.16] }]; // the cabin, inside its walls and glass, from 12 cm over its base (the deck it stands on is its floor): nothing else shows in it (interior.js)
  return g;
}
// Water cannon (a fire monitor): a pedestal, a swivel body and a nozzle aimed forward and up. The smoke button turns
// the water on (main.js / boatFX.js shoot it from userData-free data: d.cannon).
export const CANNON = { tip: [0, 0.88, -0.86], dir: [0, 0.42, -0.91] };

// ---------- the parts ----------
// boatHull: { planing (0 = a displacement hull, 1 = gets up on the plane), cp (bottom pressure coefficient), lat (keel
// grip against sliding sideways), turn (how hard Arcade/Pilot let it turn, rad/s at speed), bank (lean into a turn) }
def({ id: 'h_speed', cat: 'boat', name: 'Speedboat Hull', desc: 'Deep-V speedboat with a windscreen, bucket seats and a helm. Add an Outboard at the back!', mass: 700, hp: 2400, color: 0xc8102e,
  boatHull: { planing: 1, cp: 0.42, lat: 2.6, turn: 0.75, bank: 0.42 }, build: (c, lv) => speedHull(c, lv) });
def({ id: 'h_pontoon', cat: 'boat', name: 'Pontoon Deck', desc: 'Two big tubes under a party deck with couches and a fence. Slow, steady and very hard to tip.', mass: 820, hp: 2600, color: 0x1d4e89,
  boatHull: { planing: 0.55, cp: 0.3, lat: 1.8, turn: 0.55, bank: 0.12 } });
def({ id: 'h_jetski', cat: 'boat', name: 'Jet Ski Hull', desc: 'A little hull you ride like a motorbike. Put a Water Jet at the back. Zoom!', mass: 260, hp: 1100, color: 0xf2b705,
  boatHull: { planing: 1, cp: 0.42, lat: 2.4, turn: 1.1, bank: 0.55 } });
def({ id: 'h_work', cat: 'boat', name: 'Workboat Hull', desc: 'Big tough hull for tugs and fireboats, with a rubber fender all round. Put a Wheelhouse on deck.', mass: 3800, hp: 9000, color: 0xc8102e,
  boatHull: { planing: 0.3, cp: 0.3, lat: 3.2, turn: 0.45, bank: 0.16 } });

// marine: { kind, thrust (N), vmax (m/s), propAt (what must be under water), thrustAt, steer (rad of swivel / rudder),
// pivotZ (the steering axis, part-local z) }
def({ id: 'm_outboard', cat: 'boat', name: 'Outboard Motor', desc: 'Clamps on the back of a boat and swivels to steer. Its propeller must be in the water.', mass: 220, hp: 900, color: 0x15161a,
  engine: { type: 'marine', kind: 'swivel', thrust: 7600, vmax: 25, propAt: OB.prop, thrustAt: OB.prop, steer: 0.5, pivotZ: OB.pivotZ, sound: 'outboard', idleRpm: 750, maxRpm: 3400, cyl: 6 } });
def({ id: 'm_inboard', cat: 'boat', name: 'Prop & Rudder', desc: 'An inboard engine turns a big propeller under the hull; the rudder behind it steers. Fit it underneath, at the back.', mass: 420, hp: 1400, color: 0x2b2d31,
  engine: { type: 'marine', kind: 'rudder', thrust: 12000, vmax: 17, propAt: IB.prop, thrustAt: IB.prop, rudderAt: IB.rudder, rudderArea: 0.18, steer: 0.6, pivotZ: IB.rudder[2], sound: 'inboard', idleRpm: 600, maxRpm: 2600, cyl: 8 } });
def({ id: 'm_jet', cat: 'boat', name: 'Water Jet', desc: 'Sucks water in underneath and squirts it out the back. The nozzle swivels to steer. Great for jet skis.', mass: 90, hp: 700, color: 0x8b9097,
  engine: { type: 'marine', kind: 'swivel', thrust: 4400, vmax: 27, propAt: WJ.intake, thrustAt: WJ.nozzle, steer: 0.42, pivotZ: WJ.pivotZ, sound: 'jetski', idleRpm: 1200, maxRpm: 4200, cyl: 3 } });
def({ id: 'b_wheelhouse', cat: 'boat', name: 'Wheelhouse', desc: 'A cabin with windows all round and the captain at the wheel. Put it on a big deck.', mass: 650, hp: 2000, color: 0xc8102e,
  build: (c, lv) => wheelhouse(c, lv) });
def({ id: 'b_cannon', cat: 'boat', name: 'Water Cannon', desc: 'A fire monitor. Press the smoke button (or Space) to squirt water!', mass: 60, hp: 500, color: 0xc8102e, smoke: true, cannon: CANNON });

// ---------- where things go on the stock boats (design.js presets) ----------
export const BOAT_AT = {
  speedOutboard: [0, SPEED_TRANSOM.y, SPEED_TRANSOM.z],
  skiJet: [0, SKI_TRANSOM.y, SKI_TRANSOM.z],
  pontoonOutboard: [0, PONTOON_TRANSOM.y, PONTOON_TRANSOM.z],
  workDeck: WORK_DECK, workBottom: WORK_BOTTOM,
};
