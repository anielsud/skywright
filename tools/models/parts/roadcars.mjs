// The street's cars as someone drives them (#875): the parked one's own body and wheels (roadcars.json, tools/traffic/roadcars.mjs), its windows glazed, and inside it what is seen through them and from the
// driver's seat: floor, dash with its dials, seats, door cards. (index.mjs: how these become models.) The part's middle is Y0 over the ground, so its wheels hang from it as any car's do
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as CK from './cabkit.mjs';
import { M } from '../../../src/materials.js';
import { Bag, V, bar, seatGeo } from '../../../src/partDetail.js';
import { cabinLining, roadCarBody, roadCarGlass } from '../../../src/partMaterials.js';
import { PM } from '../../../src/planeMaterials.js';
import { NAMED } from '../../../src/named.js';
import { STREET, bodyId, wheelId } from '../../../src/roadCar.js';

export const MODELS = {}, Y0 = 0.45;
const FILE = JSON.parse(readFileSync(new URL('./roadcars.json', import.meta.url), 'utf8'));
const bytes = (s, T) => { const b = Buffer.from(s, 'base64'); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
// a stored piece as a geometry; some: only the triangles whose middle that takes
function piece(o, up = 0, some = null) {
  const g = new THREE.BufferGeometry(), v = Float32Array.from(bytes(o.v, Int16Array), (x) => x / 1000), n = Float32Array.from(bytes(o.n, Int8Array), (x) => x / 127), u = Float32Array.from(bytes(o.u, Uint16Array), (x) => x / 65535); let i = bytes(o.i, Uint16Array);
  if (some) { const L = []; for (let k = 0; k < i.length; k += 3) { const at = (e) => (v[i[k] * 3 + e] + v[i[k + 1] * 3 + e] + v[i[k + 2] * 3 + e]) / 3; if (some(at(0), at(1), at(2))) L.push(i[k], i[k + 1], i[k + 2]); } i = Uint16Array.from(L); }
  for (let k = 1; k < v.length; k += 3) v[k] -= up; g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setIndex(new THREE.BufferAttribute(i, 1)); g.computeBoundingBox(); return g;
}

// the same skin seen from inside: turned about, 8 mm in
function lined(g) { const P = g.attributes.position, N = g.attributes.normal, I = g.index.array; for (let i = 0; i < P.count; i++) for (const e of ['X', 'Y', 'Z']) { P[`set${e}`](i, P[`get${e}`](i) - 0.008 * N[`get${e}`](i)); N[`set${e}`](i, -N[`get${e}`](i)); } for (let k = 0; k < I.length; k += 3) [I[k], I[k + 1]] = [I[k + 1], I[k]]; return g; }

// what a cabin is measured by, over the ground: floor; front and back of the inside; where the dash's face is and how high; half its width at the belt; under the roof; the mirror; the front seats
// (z, across), the back one (none: no room for it). The sedan's was set by hand; the others' are its own, by where their windows are
const SEDAN = { floor: 0.27, z0: -0.98, z1: 1.38, belt: 0.88, hw: 0.74, roof: 1.27, mirror: -0.33, dash: [-0.56, 0.6, 0.86], seat: { x: 0.36, y: 0.4, z: 0.2, dims: [0.5, 0.56, 0.46, 0.36] }, back: { y: 0.42, z: 1.0, dims: [1.24, 0.5, 0.46, 0.38] } };
// (a low roof: the seat on the floor, leaning well back, and a smaller driver, or their eyes would be up against it)
function measured(F, back = Infinity) {
  const at = (o) => { const v = bytes(o.v, Int16Array), L = []; for (let k = 0; k < v.length; k += 3) L.push([v[k] / 1000, v[k + 1] / 1000, v[k + 2] / 1000]); return L; }, lo = (L, e) => Math.min(...L.map((p) => p[e])), hi = (L, e) => Math.max(...L.map((p) => p[e])), top = hi(at(F.glass).filter((p) => p[2] < back && Math.abs(p[0]) > 0.4), 1);
  const G = at(F.glass).filter((p) => p[1] > 0.6 * Math.min(F.H, top + 0.1) && p[2] < back), side = G.filter((p) => Math.abs(p[0]) > 0.45), front = G.filter((p) => p[1] > top - 0.05); /* (not the glass over its lamps) */
  const belt = lo(side, 1) - 0.02, z0 = lo(G, 2) + 0.03, z1 = hi(G, 2) - 0.05, hw = hi(side.filter((p) => p[1] < belt + 0.08), 0) - 0.029, roof = top - 0.02, low0 = lo(at(F.body).filter((p) => Math.abs(p[0]) < 0.5 && Math.abs(p[2]) < 0.6), 1) + 0.085, floor = low0 > belt - 0.4 ? belt - 0.72 : Math.max(belt - 0.72, low0), /* (a truck's cab: over its frame) */ low = roof - floor < 0.8, y = low ? floor + 0.03 : Math.max(floor + 0.05, Math.min(floor + 0.3, roof - 0.87)), z = Math.min(z0 + 0.42 + (low ? 0.64 : 0.76), z1 - 0.34, lo(front, 2) + 0.8), /* (an upright windscreen: near it, or the roof is all there is to see) */ zf = Math.max(z0 + 0.12, z - (low ? 0.64 : 0.76)), /* (a short cab: all of it closer) */ x = 0.36 / 0.74 * hw, w = Math.min(0.5, 2 * (hw - x) - 0.04), zb = Math.min(z1 - 0.36, z + 0.86);
  return { floor, z0, z1, belt, hw, roof, mirror: lo(front, 2) + 0.12, dash: [zf, belt - 0.28, belt - 0.02], seat: { x, y, z, dims: [w, Math.min(0.56, roof - y - 0.3), 0.46, low ? 0.75 : 0.36], s: low ? 0.7 : 0.82 }, rows: z1 - z > 2.6 ? Math.floor((z1 - z - 0.9) / 0.85) : 0, back: z1 - z > 2.6 || zb - z < 0.66 ? null : { y: y + 0.02, z: zb, dims: [2 * hw - 0.24, Math.min(0.5, roof - y - 0.34), 0.46, 0.38] } };
}
export const cabinOf = (car) => (car === 'sedan' ? SEDAN : FILE[car].glass.tris ? measured(FILE[car], FILE[car].cab) : null); // (the airport's tug: its windows are painted on, and nobody sees in)

function cabin(g, C) {
  const b = new Bag(), nb = new Bag(), Y = (y) => y - Y0, dz = C.seat.z - SEDAN.seat.z, up = C.floor - SEDAN.floor, plastic = (c) => NAMED['made.paint'](c, 0, 0.75, 1, false), trim = plastic(0x8d8e8c), soft = plastic(0x6f7173), cloth = CK.suede(0x9a9b9c), black = CK.satinBlack(), top = plastic(0x55585c); // (light: little of the day gets in, and dark trim shows as black)
  CK.box(b, null, [0, Y(C.floor), (C.z0 + C.z1) / 2], [2 * C.hw - 0.06, 0.02, C.z1 - C.z0], CK.foam(0x6a6c70)); // carpet
  CK.box(b, null, [0, Y(C.floor + 0.09), C.back ? 0.1 + dz : C.rows ? C.seat.z - 0.2 : (C.dash[0] + C.z1) / 2 - 0.05], [0.2, 0.18, C.back ? 1.5 : C.rows ? 0.8 : C.z1 - C.dash[0] - 0.1], trim); // the tunnel, with its lever and handbrake
  nb.add(bar(V(0, Y(C.floor + 0.18), -0.12 + dz), V(0, Y(C.floor + 0.32), -0.09 + dz), 0.018, 0.014, true, 8), M.chrome()); { const k = new THREE.SphereGeometry(0.026, 12, 8); k.translate(0, Y(C.floor + 0.33), -0.088 + dz); nb.add(k, black); }
  nb.add(bar(V(0.05, Y(C.floor + 0.19), 0.28 + dz), V(0.05, Y(C.floor + 0.25), 0.06 + dz), 0.026, 0.022, true, 8), black);
  // bulkhead and dash: a rounded profile across, a hood over the dials, a screen in the middle, vents and a glovebox line
  const [zf, y0, y1] = C.dash; CK.box(b, null, [0, Y((C.floor + y1) / 2), C.z0 + 0.03], [2 * C.hw - 0.08, y1 - C.floor, 0.02], trim);
  { const sh = new THREE.Shape(); [[C.z0 + 0.02, y0], [zf - 0.07, y0 - 0.02], [zf - 0.01, y0 + 0.03], [zf, y0 + 0.08], [zf - 0.035, y1 - 0.03], [zf - 0.07, y1], [C.z0 + 0.02, y1 + 0.015]].forEach(([z, y], i) => (i ? sh.lineTo(z, Y(y)) : sh.moveTo(z, Y(y))));
    const d = new THREE.ExtrudeGeometry(sh, { depth: 2 * C.hw - 0.08, bevelEnabled: false }); d.rotateY(-Math.PI / 2); d.translate(C.hw - 0.04, 0, 0); b.add(d, top); }
  const x = -C.seat.x, tiltN = V(0, 0.25, 0.97).normalize(), lp = CK.livePanel(), on = (px, py, off) => CK.faceM(V(px, Y(py), zf + off), tiltN);
  CK.box(b, on(x, y1 - 0.015, -0.03), [0, 0, 0], [0.4, 0.17, 0.06], black); for (const sx of [-1, 1]) CK.gauge(nb, on(x + sx * 0.095, y1 - 0.012, 0.003), 0.062, sx < 0 ? 'tach' : 'gauge', null, sx < 0 ? { live: lp, src: ['rpm', 9000] } : { val: 0.4 });
  lp.screen(on(x, y1 - 0.025, 0.006), 0.062, 0.05, { px: [96, 78], z: 0.0015, hz: 6, glow: 0.8, draw: 'raceDash' });
  CK.screen(b, nb, on(0.02, y1 - 0.03, 0.0), 0.19, 0.12, 'chart', { live: { panel: lp, draw: 'chartRoad', px: [256, 160], hz: 4, key: 'chartKey' }, fittings: false }); lp.to(g);
  for (const px of [0.11 - C.hw, 0.2, C.hw - 0.11]) { const m = on(px, y1 - 0.075, -0.012); CK.box(b, m, [0, 0, 0], [0.12, 0.05, 0.02], black); for (let k = -1; k < 2; k++) CK.box(nb, m, [0, k * 0.014, 0.011], [0.106, 0.003, 0.004], M.darkMetal()); }
  // seats: shells with a headrest on two posts; the back one across the car
  const seat = (sx, S, rests, mat) => { const s = seatGeo(...S.dims); s.translate(sx, Y(S.y), S.z); b.add(s, mat); const [, h, , t] = S.dims; for (const r of rests) { const at = V(sx + r, Y(S.y) + (h + 0.1) * Math.cos(t), S.z + (h + 0.1) * Math.sin(t)), c = new THREE.CapsuleGeometry(0.055, 0.14, 4, 10); c.rotateZ(Math.PI / 2); c.scale(1, 1.2, 0.8); c.rotateX(t); c.translate(at.x, at.y, at.z); b.add(c, mat);
    for (const q of [-0.05, 0.05]) nb.add(bar(V(sx + r + q, Y(S.y) + (h - 0.04) * Math.cos(t), S.z + (h - 0.04) * Math.sin(t) + 0.015), V(sx + r + q, at.y, at.z), 0.01, 0.01, true, 6), M.chrome()); }
    CK.box(b, null, [sx, Y((S.y - 0.05 + C.floor) / 2), S.z - S.dims[2] * 0.45], [S.dims[0] * 0.8, Math.max(0.02, S.y - 0.05 - C.floor), S.dims[2] * 0.7], trim); };
  for (const sx of [-1, 1]) seat(sx * C.seat.x, C.seat, [0], cloth); if (C.back) seat(0, C.back, [-C.seat.x, C.seat.x], cloth); else if (C.rows) { /* (a bus's: a bench either side of the aisle, one behind another) */ for (let k = 0; k < C.rows; k++) for (const sx of [-1, 1]) seat(sx * (C.hw - 0.42), { y: C.seat.y, z: C.seat.z + 0.95 + k * 0.85, dims: [0.76, 0.5, 0.42, 0.2] }, [], cloth); } else CK.box(b, null, [0, Y((C.floor + C.belt) / 2), C.z1 - 0.01], [2 * C.hw - 0.08, C.belt - C.floor, 0.03], trim); // (or the wall behind the front ones)
  CK.box(b, null, [0, Y(C.belt), C.z1 + 0.02], [2 * C.hw - 0.16, 0.02, 0.36], trim); // the shelf behind it
  // door cards with an armrest and a handle
  for (const sx of [-1, 1]) for (const [za, zb] of [[C.dash[0] + 0.06, C.seat.z + 0.12], ...(C.back ? [[C.seat.z + 0.2, C.back.z - 0.02]] : [])]) { CK.box(b, null, [sx * (C.hw - 0.01), Y((C.floor + 0.05 + C.belt) / 2), (za + zb) / 2], [0.02, C.belt - C.floor - 0.05, zb - za], trim);
    CK.box(b, null, [sx * (C.hw - 0.045), Y(0.64 + up), (za + zb) / 2 + 0.05], [0.06, 0.045, (zb - za) * 0.6], soft); nb.add(bar(V(sx * (C.hw - 0.028), Y(C.belt - 0.11), za + 0.1), V(sx * (C.hw - 0.028), Y(C.belt - 0.11), za + 0.2), 0.016, 0.012, true, 6), M.chrome()); }
  { const m = CK.faceM(V(0, Y(C.roof - 0.07), C.mirror), V(0, -0.15, 1).normalize()); CK.box(b, m, [0, 0, 0], [0.22, 0.055, 0.02], black); CK.box(nb, m, [0, 0, 0.011], [0.205, 0.043, 0.002], M.chrome()); nb.add(bar(V(0, Y(C.roof - 0.07), C.mirror - 0.01), V(0, Y(C.roof), C.mirror - 0.07), 0.012, 0.012, true, 6), black); } // the mirror
  b.to(g); nb.to(g, true);
  g.userData.interior = [{ box: [0, Y((C.floor + C.roof) / 2), (C.z0 + C.z1) / 2], size: [2 * C.hw - 0.02, C.roof - C.floor, C.z1 - C.z0] }]; // (what the light through its windows falls in: kern/build/cabins.h)
  // the driver, on the left: on the seat's surfaces, feet on the pedals
  const S = C.seat, p = [x, Y(S.y + 0.04), S.z - 0.12];
  g.userData.seats = [{ p, s: S.s || 0.82, fit: { at: [x, Y(S.y), S.z], dims: S.dims, floor: Y(C.floor + 0.012), feet: 'pedals' }, controls: { col: [0, 0.36, -0.44], tilt: 0.4, pedZ: -0.74, pedY: C.floor + 0.03 - S.y - 0.04 },
    obstacles: [{ name: 'dash', box: [0, Y((y0 + y1) / 2), (C.z0 + zf) / 2], size: [2 * C.hw, y1 - y0, zf - C.z0] }, { name: 'roof', plane: [0, -1, 0], at: [0, Y(C.roof), 0], parts: ['head'] }, { name: 'door', plane: [1, 0, 0], at: [-(C.hw - 0.02), 0, 0], parts: ['arms', 'hands'] }] }];
}

for (const car of STREET) {
  const F = FILE[car], C = cabinOf(car);
  MODELS[bodyId(car)] = (c, lv) => {
    const g = new THREE.Group(), sk = new THREE.Mesh(piece(F.body, Y0), roadCarBody(c, car)); sk.userData.openOk = 'its windows (glazed) and its underside'; g.add(sk); if (C) g.add(new THREE.Mesh(piece(F.glass, Y0), roadCarGlass()));
    if (lv && C) { const lining = cabinLining(0xd0cdc6, 0, 0.9), inner = new THREE.Mesh(F.rear ? lined(piece(F.body, Y0, (x, y, z) => y > C.belt - 0.04 && z > C.z0 - 0.25 && z < C.z1 + 0.3 && Math.abs(x) < C.hw + 0.12)) : piece(F.inner, Y0), lining) /* (a supercar comes without an inside: its skin seen from there) */, sides = new THREE.Mesh(lined(piece(F.body, Y0, (x, y, z) => y > C.floor && y < C.belt + 0.06 && Math.abs(x) > C.hw - 0.24 && z > C.z0 && z < C.z1 + 0.1)), lining); for (const m of [inner, sides]) { m.castShadow = false; g.add(m); }
      CK.cabFinish([inner, sides, ...CK.collect(g, () => cabin(g, C))], [[-C.hw, C.floor - Y0, C.z0], [C.hw, C.roof - Y0, C.z1]]); }
    if (!C && car === 'formula') { const p = [0, 0.2 - Y0, 0.02], dims = [0.4, 0.5, 0.44, 0.7]; g.userData.seats = [{ p, s: 0.7, fit: { at: [0, 0.16 - Y0, 0.12], dims, floor: 0.1 - Y0, feet: 'pedals' }, controls: { col: [0, 0.34, -0.42], tilt: 0.3, pedZ: -0.86, pedY: 0.02 } }]; } /* (lying in the middle of it, in the open) */
    else if (!C) { const p = [-0.4, 1.39 - Y0, 0.62], dims = [0.5, 0.56, 0.46, 0.2]; g.userData.seats = [{ p, s: 0.82, fit: { at: [p[0], 1.35 - Y0, p[2] + 0.12], dims, floor: 0.86 - Y0, feet: 'pedals' }, controls: { col: [0, 0.34, -0.46], tilt: 0.5, pedZ: -0.72, pedY: -0.48 } }]; } /* (the tug has seats and a wheel of its own, in the open) */
    return g;
  };
  for (const steer of [false, true]) MODELS[wheelId(car, steer)] = (c) => {
    const g = new THREE.Group(), strut = new THREE.Group(), wheels = new THREE.Group(), wh = new THREE.Group(), { len } = { len: 0.3 }; wheels.position.y = -len; const w = piece(F.rear && !steer ? F.rear : F.wheel); w.rotateY(Math.PI); wh.add(new THREE.Mesh(w, roadCarBody(c, car))); wheels.add(wh); strut.add(wheels); g.add(strut); /* (the first wheel is a left one: a part is made for the right, and mirrored) */
    Object.assign(g.userData, { strut, wheels, steer }); return g;
  };
}
