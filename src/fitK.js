// The page's side of kern/fit.cpp: a vehicle's parts and their meshes put in as numbers; what makes one built machine of them read out and put on: fillets,
// pylons, canopy sills and wells, landing gear on its way to the skin, doors, aerials, exhausts, fenders, a car's axles and links, feet.
// (planeDetail.js assembleGen)
import * as THREE from 'three';
import { GEAR, MATS, MSIZE, PSIZE, flags, frame, legOf, meshOf, mod, nums, put, read, strutsOf } from './gearK.js';
import { PARTS } from './parts.js';
import { partScale, linScale } from './design.js';
import { M } from './materials.js';
import { floats3 } from './threeFast.js';
import { interiorOf, numbersOf } from './interior.js';
import { addTubObstacle } from './skinBlend.js';
import { Rig, cornerLinks } from './carRig.js';
import { RAMJET, TC } from './supersonicParts.js';
import { EXHAUST_ROUTES } from './partDetail.js';

const PART = { VALID: 1, BODYISH: 2, FUSELAGE: 4, WINGED: 8, MAIN: 16, GEARED: 32, ROTOR: 64, MOUNTED: 128, CAR: 256, ALLMOVING: 512, FLAPS: 1024, SOLIDAXLE: 2048, CORNER: 4096, BIKEWHEEL: 8192, SEATED: 1 << 14, FIGHTERBODY: 1 << 15, AIRLINER: 1 << 16, BOOM: 1 << 17, MIRROR: 1 << 18, EXHAUSTED: 1 << 19, TUBBED: 1 << 20, HUBBED: 1 << 21 };
const MESH = { SOLID: 1, GLASSY: 2, STANDS: 4, MOVES: 8, NEARBY: 16, JOINT: 32, OPAQUE: 128, ONESIDED: 256, FOOTING: 512, HOLDS: 1024, OLDPIPE: 1 << 12, WHEELY: 1 << 13, OLDLEG: 1 << 15 };
const G_LEG = 1, G_FIXED = 2, G_WHEELS = 3, G_DOOR = 5, G_DOOR2 = 6, G_WELL = 7, G_PIPE = 8, G_AXLE = 16; // (its groups; 0: the part itself)
const ROUTE = 1, DOORS = 2, PIPES = 3, AXLE = 4, CORNER = 5, LINK = 6, TUB = 7; // (the log's records)
const CANOPY = { ck_bubble: 1, ck_open: 2, ck_fighter: 3, ck_tandem: 4 }, BODY = new Set(['fuselage', 'cockpit']), BODY_X = new Set(['x_nosecone', 'x_tailcone']), STORES = new Set(['x_tank', 'x_rcs', 'x_smoke']);
export const isBody = (id) => BODY.has(PARTS[id].cat) || BODY_X.has(id);
export const POD = { // engines and stores: radius and length along z (front, back) for pylons; what's left of it where its nacelle starts; where its exhaust comes out, for soot
  e_piston: { r: 0.5, z0: 0, z1: 1.1, aft: 0.92, ex: [0.23, -0.51, 0.84], soot: 1.6 }, e_radial: { r: 0.75, z0: 0, z1: 1.6, aft: 0.7, ex: [0.555, -0.45, 1.9], soot: 2.4 }, e_turboprop: { r: 0.55, z0: 0, z1: 2.6, aft: 0.92, ex: [0.616, 0.033, 1.46], soot: 2.6 },
  e_electric: { r: 0.47, z0: -0.3, z1: 0.5 }, e_jet_small: { r: 0.38, z0: 0, z1: 2.2 }, e_jet_ab: { r: 0.55, z0: 0, z1: 4.2 }, e_turbofan: { r: 1.17, z0: 0, z1: 4.0 },
  e_rocket: { r: 0.32, z0: 0, z1: 3.2 }, e_ramjet: { r: RAMJET.R, z0: 0, z1: RAMJET.L }, x_tank: { r: 0.3, z0: -1.3, z1: 1.5 }, x_smoke: { r: 0.1, z0: -0.5, z1: 0.5 },
};

// ---- numbers in
const glows = (m) => m.material.blending === THREE.AdditiveBlending;
// design part p (object o) in kern/fit.h's numbers: { a: 92 of them, arrays, ints }
function partOf(E, p, i, o, ids, feetMats, seated, riveted, quick) {
  const d = PARTS[p.id], u = o.userData, w = d.wing, fin = d.attach === 'fin', pod = POD[p.id], gi = d.gear, b = u.body, c = u.corner, a = new Float64Array(92), W = o.matrixWorld, sc = partScale(p); let lf = 0;
  frame(a, 0, W); a.set(p.pos, 12); a.set(p.quat, 15); a.set(sc, 19); a[22] = linScale(p);
  if (w) a.set([fin ? 1 : 0, w.planform === 'ellipse' ? 1 : 0, w.tip, w.root, w.sweep, w.span, fin ? 0 : THREE.MathUtils.degToRad(w.dihedral || 0), w.thick ?? 0.12, fin ? 0 : w.camber ?? 0.02, w.hinge ?? 0.72], 23);
  if (pod) a.set([pod.r, pod.z0, pod.z1, pod.aft || 0, pod.soot || 0, ...(pod.ex || [])], 34);
  if (u.gearLeg && d.cat !== 'car') { const l = legOf(u.gearLeg.opts); a.set(l.g, 42); lf = l.f; } if (gi) { a[45] = gi.r || 0; a[46] = gi.len || 0; } if (u.strutLegs) a.set(strutsOf(u.strutLegs), 48);
  if (b) a.set([b.sx, b.sy, d.ramp?.z0 ?? 0, d.ramp?.z1 ?? 0, d.ramp?.door ?? NaN], 53); if (c) { a.set([c.r, c.w, c.len, c.arm, c.steer ? 1 : 0], 61); frame(a, 68, c.strut.matrix); } if (u.exhaust) a[66] = u.exhaust.r;
  if (d.cat === 'rotor') a[67] = o.children.find((m) => m.isMesh && m.geometry?.type === 'CylinderGeometry' && m.material === M.steel())?.geometry.parameters.radiusBottom || 0; if (u.wheelsFixed) frame(a, 80, u.wheelsFixed.matrixWorld);
  let I = null; if (!quick && (u.fit || riveted.has(i))) try { I = interiorOf(o); } catch (e) { console.warn('fitK interior', p.id, e); } const N = I && numbersOf(I);
  const fits = u.fit?.flatMap((f) => [f.kind === 'seat' ? 1 : 0, f.noTub ? 1 : 0, ...f.p, f.w, f.d]), feet = u.feet?.flatMap((f) => { let k = feetMats.indexOf(f.mat); if (k < 0) k = feetMats.push(f.mat) - 1; return [...f.p, ...f.d, f.r, f.back ?? 0.3, f.reach ?? 1.2, k, f.on === 'self' ? 2 : f.on === 'body' ? 1 : 0, f.kind === 'sq' ? 1 : 0]; });
  const f = flags(PART, { VALID: true, BODYISH: isBody(p.id), FUSELAGE: d.cat === 'fuselage', WINGED: w, MAIN: d.cat === 'wing', GEARED: gi, ROTOR: d.cat === 'rotor', MOUNTED: d.cat === 'engine' || STORES.has(p.id), CAR: d.cat === 'car', ALLMOVING: d.allMoving, FLAPS: d.mudFlaps, SOLIDAXLE: d.axles === 'solid' || d.axle === 'solid',
    CORNER: c, BIKEWHEEL: u.bikeWheel, SEATED: seated.has(i), FIGHTERBODY: p.id === 'fus_fighter', AIRLINER: p.id === 'fus_airliner', BOOM: p.id === 'fus_boom', MIRROR: p.mirror, EXHAUSTED: u.exhaust, TUBBED: u.tubWell, HUBBED: u.wheelsFixed });
  const gf = gi ? lf | flags(GEAR, { RETRACTS: gi.retract, FOURWHEEL: gi.wheels, NOSEFOLD: gi.steer, FLOATS: gi.float, STRUTTED: u.strutLegs, SKID: u.strutLegs?.kind === 'skid' }) : 0;
  return { a, at: [nums(E, b?.prof?.flat()), nums(E, b && (b.rise || new Float64Array(257))), nums(E, N && [...N.bx, ...N.d]), nums(E, fits), nums(E, feet)], n: [b?.prof?.length || 0, N ? N.d.length + 8 : 0, N?.wide || 0, fits ? fits.length / 7 : 0, feet ? feet.length / 12 : 0, f, p.parent ?? -1, p.color ?? 0, gf, CANOPY[p.id] || 0, 0, ids.indexOf(p.id)] };
}
// every mesh of a part, and what it counts as: { m, names (what its other numbers a point are), rec }
function meshesOf(E, p, i, o, L, same) {
  const d = PARTS[p.id], u = o.userData, skip = new Set(), moves = new Set(), wheels = new Set(), old = new Set(), pipe = new Set(), all = (s, q) => q?.traverse((m) => s.add(m));
  for (const k of ['prop', 'fan', 'flame', 'flameCore']) all(skip, u[k]); for (const v of [u, o.children[0]?.userData || {}]) for (const c of [...(v.controls || []), ...(v.slats || []), ...(v.spoilers || [])]) all(moves, c.obj);
  all(wheels, u.wheels); all(pipe, o.children.find((c) => c.userData.route)); if (u.gearLeg) for (const g of u.gearLeg.into) for (const c of g.children) if (!c.isGroup) old.add(c); all(old, u.strutLegs && u.strutGroup);
  const body = isBody(p.id), stands = !d.gear && d.cat !== 'rotor';
  const walk = (m, shown) => {
    shown &&= m.visible; const A = m.geometry?.attributes;
    if (m.isMesh && A?.position && !Array.isArray(m.material)) {
      const q = m.userData, s = skip.has(m), clear = m.material.transparent, glow = glows(m), disc = !!q.isDisc, rays = !disc && !glow, solid = rays && !s && !clear && !q.cosmetic && !q.joint && !q.near;
      const f = flags(MESH, { SOLID: solid, GLASSY: rays && m.visible && clear, STANDS: rays && stands && shown && !s && !q.near && !clear, MOVES: moves.has(m), NEARBY: q.near, JOINT: q.joint, OPAQUE: rays && m.visible && !clear && !s, ONESIDED: m.material.side === THREE.FrontSide, FOOTING: q.footTarget, HOLDS: rays && m.visible && !q.near, OLDPIPE: pipe.has(m), WHEELY: wheels.has(m), OLDLEG: old.has(m) });
      const cut = body && solid && A.normal, names = cut ? Object.keys(A).filter((k) => k !== 'position' && k !== 'normal').map((k) => [k, A[k].itemSize]) : [], g = m.geometry; let r = same.get(g);
      if (!r || (cut && !r.cut)) { const n = A.position.count, size = names.reduce((t, q) => t + q[1], 0), more = size ? new Float32Array(n * size) : null; let at = 0, uv1 = -1; for (const [k, z] of names) { if (k === 'uv1') uv1 = at; for (let v = 0; v < n; v++) for (let c = 0; c < z; c++) more[v * size + at + c] = A[k].getComponent(v, c); at += z; }
        const ix = g.index?.array, tri = f & (MESH.SOLID | MESH.GLASSY | MESH.STANDS | MESH.OPAQUE | MESH.FOOTING | MESH.HOLDS) ? ix : null; r = { cut, at: [put(E, floats3(A.position)), cut ? put(E, floats3(A.normal)) : 0, put(E, more), put(E, tri)], n: [ix ? ix.BYTES_PER_ELEMENT : 4, n, tri ? ix.length : 0, size, uv1] }; same.set(g, r); }
      L.push({ m, names, W: m.matrixWorld, at: r.at, n: [...r.n, i, f, 0] });
    }
    for (const c of m.children) walk(c, shown);
  }; let up = true; for (let q = o.parent; q; q = q.parent) up &&= q.visible; walk(o, up);
}

const clear = (list) => { for (const m of list) { m.removeFromParent(); m.geometry?.dispose(); } }, IDLE = { a: new Float64Array(92), at: [0, 0, 0, 0, 0], n: [0, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1] }, ONE = new THREE.Matrix4();
let TW, TH; // (the tandem canopy's width and height along it, [z v])
// The whole vehicle: parts (design.parts), objs[i] built and placed under root, seated: canopies already joined to their bodies (skinBlend.js), rivets: [part, point, normal]
// in the world, along those joints. near: the small pieces too. -> { doors: [{ gobj, doors, well }], rig: a car's moving links or null }
export function fitK(parts, objs, root, { seated, rivets, near, quick }) {
  const E = mod(); if (!E) return { doors: [], rig: null }; E.areset(); const ids = Object.keys(PARTS), given = [], L = [], same = new Map(), riveted = new Set(rivets.map((r) => r[0])), valid = (i) => i >= 0 && objs[i] && PARTS[parts[i]?.id];
  parts.forEach((_, i) => { if (valid(i) && objs[i].userData.corner) for (const q of objs[i].children.slice()) if (q.userData.rigFallback) { q.removeFromParent(); q.traverse((m) => m.geometry?.dispose()); } }); root.updateMatrixWorld(true);
  const P = parts.map((p, i) => (valid(i) ? partOf(E, p, i, objs[i], ids, given, seated, riveted, quick) : IDLE)); parts.forEach((p, i) => { if (valid(i)) meshesOf(E, p, i, objs[i], L, same); });
  if (!TW) { const zs = Array.from({ length: 301 }, (_, i) => TC.z0 + (TC.z1 - TC.z0) * (i / 300)); TW = Float64Array.from(zs.flatMap((z) => [z, TC.w(z)])); TH = Float64Array.from(zs.flatMap((z) => [z, TC.h(z)])); }
  const R = new Float64Array(12); frame(R, 0, root.matrixWorld); const r = put(E, R), rv = nums(E, rivets.flat()), tw = put(E, TW), th = put(E, TH), pa = E.room(P.length * PSIZE + 8) >>> 0, ma = E.room(L.length * MSIZE + 8) >>> 0;
  { const F = new Float64Array(E.memory.buffer), I = new Int32Array(E.memory.buffer); P.forEach((p, i) => { const f = (pa + i * PSIZE) / 8; F.set(p.a, f); I.set(p.at, f * 2 + 184); I.set(p.n, f * 2 + 189); }); L.forEach((m, i) => { const f = (ma + i * MSIZE) / 8; frame(F, f, m.W); I.set(m.at, f * 2 + 24); I.set(m.n, f * 2 + 28); }); }
  const { runs, cuts, log } = read(E, E.assemble(pa, P.length, ma, L.length, r, rv, rivets.length, tw, th, 301, near ? 1 : 0, quick ? 1 : 0));
  for (const q of cuts) { const { m, names } = L[q.mesh], was = m.geometry; m.geometry = q.geo(names); was.dispose(); }
  const doors = new Map(), pipes = new Map(), axles = [], rig = new Rig(root), v3 = (at) => new THREE.Vector3(log[at], log[at + 1], log[at + 2]), s0 = Math.cbrt(Math.abs(root.matrixWorld.determinant()));
  const anchor = (at) => { const k = log[at + 1], q = log[at]; return { o: q === 0 ? objs[k] : q === 1 ? objs[k].userData.wheelsFixed : axles[k], p: v3(at + 2), noRot: !!log[at + 5] }; };
  for (let at = 0; at < log.length; at += log[at + 1] + 2) {
    const a = at + 2, o = objs[log[a]], u = o?.userData;
    switch (log[at]) {
      case ROUTE: { const [, nl, nb, nf] = log.subarray(a, a + 4); let q = a + 4; const legs = Array.from({ length: nl }, () => { const l = { a: v3(q), knee: log[q + 3] ? v3(q + 4) : null, top: v3(q + 7), n: log[q + 10] ? v3(q + 11) : null }; q += 14; return l; }), pair = () => { const s = { a: v3(q), b: v3(q + 3) }; q += 6; return s; }, two = (n) => Array.from({ length: n }, pair);
        u.gearRoute = { legs, braces: two(nb), ...(u.strutLegs ? { free: two(nf) } : {}) }; /* (tools/test/gearcheck.js) */ if (u.strutLegs) clear(u.strutGroup.children.slice()); else { for (const g of u.gearLeg.into) clear(g.children.filter((c) => !c.isGroup)); standUp(parts[log[a]], u.gearLeg); } break; }
      case DOORS: { const D = { gobj: o, doors: [], well: null }; for (const q of [a + 1, a + 8]) { const piv = new THREE.Object3D(); piv.position.copy(v3(q)); o.add(piv); D.doors.push({ piv, axis: v3(q + 3), sign: log[q + 6] }); } doors.set(o, D); break; }
      case PIPES: { const old = o.children.find((c) => c.userData.route), way = EXHAUST_ROUTES[log[a + 1]]; if (old) { old.removeFromParent(); old.traverse((m) => m.geometry?.dispose()); } if (way) { const g = new THREE.Group(); g.userData.route = way.name; o.add(g); pipes.set(o, g); } u.exhaustPaths = way ? [1, -1].map((s) => way.pts.map(([x, y, z]) => new THREE.Vector3(s * x, y, z).applyMatrix4(o.matrixWorld).toArray())) : []; /* (tools/test/meshcheck.js) */ break; }
      case AXLE: { const obj = new THREE.Object3D(), hub = (i) => ({ o: objs[i].userData.wheelsFixed, p: new THREE.Vector3(), noRot: true }); root.add(obj); axles[log[a]] = obj; rig.axle({ obj, a: hub(log[a + 2]), b: hub(log[a + 3]), up: new THREE.Vector3(0, 1, 0).applyQuaternion(objs[log[a + 1]].quaternion) }); break; }
      case CORNER: { const k = log[a + 1]; for (const l of cornerLinks(u.corner, { solid: k >= 0 ? { o: axles[k], p: v3(a + 2) } : null, scale: Math.cbrt(Math.abs(o.matrixWorld.determinant())) / s0 }).links) rig.link(l); break; }
      case LINK: { const l = { a: anchor(a), b: anchor(a + 6), kind: 'rod', mat: MATS[log[a + 12]](), r: log[a + 13] }; if (log[a + 14]) l.len = log[a + 14]; rig.link(l); break; }
      case TUB: { const n = log[a + 1]; addTubObstacle(o, [0, 1, 2].map((k) => Array.from({ length: n }, (_, i) => v3(a + 2 + (k * n + i) * 3))), ONE); o.traverse((q) => { if (q.userData.ownTub) q.visible = false; }); break; }
    }
  }
  for (const q of runs) {
    const m = meshOf(q, given), o = objs[q.part], u = o?.userData, D = doors.get(o); if (q.group === G_WELL && D) D.well = m;
    (q.group >= G_AXLE ? axles[q.group - G_AXLE] : q.group === G_LEG ? (u.gearLeg ? u.gearLeg.into[0] : u.strutGroup) : q.group === G_FIXED ? u.wheelsFixed : q.group === G_WHEELS ? u.wheels : q.group === G_DOOR ? D.doors[0].piv : q.group === G_DOOR2 ? D.doors[1].piv : q.group === G_PIPE ? pipes.get(o) : o).add(m);
  }
  const moving = axles.length || rig.links.length; if (moving) rig.build(near); return { doors: [...doors.values()], rig: moving ? rig : null };
}
// a leg's wheels turned upright, whatever angle the part was put on at: the turn that undoes its own (mirrored: the mirror image of one that does). ZYX, so that the
// spin comes first (aircraft.js)
function standUp(p, { opts: { r, w, bogie }, into }) {
  const [x, y, z, t] = p.quat, q = p.mirror ? new THREE.Quaternion(-x, y, z, t) : new THREE.Quaternion(-x, -y, -z, t), W = into[2].children.filter((c) => c.isGroup);
  if (!bogie) { const e = new THREE.Euler().setFromQuaternion(q, 'ZYX'); W[0].rotation.set(0, e.y, e.z, 'ZYX'); return; }
  W.forEach((c, i) => { c.position.set((i & 1 ? 1 : -1) * (w || r * 0.6) * 0.75, 0, (i & 2 ? 1 : -1) * r * 1.2).applyQuaternion(q); c.quaternion.copy(q); });
}
