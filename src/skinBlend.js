// One skin where a vehicle's parts meet: which parts take part and how each is described to the compiled code that works the joints out
// (kern/join.h: bodies swelling onto what they carry, canopies seated, tubes faired end to end), and what comes back put on the
// vehicle. Everything here is cosmetic: physics reads partInfo(), which never sees it.
import * as THREE from 'three';
import { PARTS } from './parts.js';
import { PM } from './planeMaterials.js';
import { V, fighterGlassLine, leatherMat } from './partDetail.js';
import { joinK, seamK } from './skinK.js';
import { floats3 } from './threeFast.js';

const NONE = 0, BODY = 1, POD = 2, SEAT = 3, WING = 4, GEAR = 5, MAST = 6, YN = 256, TN = 1024; // (join.h's)
const DECKS = ['ck_bubble', 'ck_fighter', 'ck_open', 'ck_glassnose'], HIGH = { r_main: 0.7, r_main4: 0.9 }, GLASS = Float64Array.from(fighterGlassLine().flat());
// an engine's rear radius as a share of its front one, just inside the real cowl
const TAPER = { e_radial: 0.7, e_piston: 0.92, e_turboprop: 0.92, e_jet_small: 0.8, e_jet_ab: 0.8, e_turbofan: 0.62, e_electric: 0.82, e_ramjet: 1, x_tank: 0.6, x_smoke: 0.6 };
const along = (n, z0, z1, f) => { const o = new Float64Array(n + 1); if (f) for (let i = 0; i <= n; i++) o[i] = f(z0 + (z1 - z0) * (i / n)); return o; };
// design part p (object o) in join.h's numbers
function partOf(p, o, pods) {
  const d = PARTS[p.id], u = o.userData, b = u.body?.skin ? u.body : null, t = u.tube || u.body, w = d.wing, pod = pods[p.id], q = { W: o.matrixWorld, parent: p.parent ?? -1, kind: NONE, a: new Float64Array(8) };
  if (b) { const z = b.prof; q.kind = BODY; q.prof = Float64Array.from(z.flat()); q.rise = along(YN, z[0][0], z.at(-1)[0], b.yOff); q.segs = b.segs; q.box = new THREE.Box3().setFromObject(b.skin); q.a.set([b.sx, b.sy]); }
  else if (pod && !w) { q.kind = POD; q.a.set([pod.r, pod.z0, pod.z1, TAPER[p.id] ?? 1]); } else if (DECKS.includes(p.id)) { q.kind = SEAT; q.a[0] = DECKS.indexOf(p.id); }
  else if (w) { q.kind = WING; q.box = new THREE.Box3().setFromObject(o); } else if (d.gear?.retract) { q.kind = GEAR; q.a[0] = d.gear.r; } else if (HIGH[p.id]) { q.kind = MAST; q.a[0] = HIGH[p.id]; }
  if (w) { const fin = d.attach === 'fin'; q.w = [fin ? 1 : 0, w.planform === 'ellipse' ? 1 : 0, w.tip, w.root, w.sweep, w.span, fin ? 0 : THREE.MathUtils.degToRad(w.dihedral || 0), w.thick ?? 0.12, fin ? 0 : w.camber ?? 0.02]; }
  if (t?.sec) { q.joins = 2; q.tz = [t.z0, t.z1]; q.tube = new Float64Array(3 * (TN + 1)); for (let i = 0; i <= TN; i++) q.tube.set(t.sec(t.z0 + (t.z1 - t.z0) * (i / TN)), i * 3); }
  else if (t?.prof) { const z = t.prof.map((r) => r[0]); q.joins = 1; q.tz = [Math.min(...z), Math.max(...z)]; q.tube = Float64Array.from(t.prof.flat()); q.tubeRise = along(YN, ...q.tz, t.yOff); q.a[6] = t.sx ?? 1; q.a[7] = t.sy ?? 1; }
  return q;
}
// a mesh in join.h's numbers: names, the attributes past its points and normals, side by side
function meshOf(m, role, part, names = []) {
  const A = m.geometry.attributes, n = A.position.count, size = names.reduce((s, k) => s + A[k].itemSize, 0), more = size ? new Float32Array(n * size) : null; let at = 0;
  for (const k of names) { const a = A[k], z = a.itemSize; for (let i = 0; i < n; i++) for (let c = 0; c < z; c++) more[i * size + at + c] = a.getComponent(i, c); at += z; }
  return { m, role, part, W: m.matrixWorld, P: floats3(A.position), N: A.normal ? floats3(A.normal) : null, ix: names.length || role === 2 ? (m.geometry.index ? Uint32Array.from(m.geometry.index.array) : Uint32Array.from({ length: n }, (_, i) => i)) : null, more, size, names: names.map((k) => [k, A[k].itemSize]), decal: m.userData.decal };
}
const F32 = (A, n) => new THREE.BufferAttribute(A, n);
function geometryOf(G, names = []) {
  const g = new THREE.BufferGeometry(), n = G.P.length / 3, size = names.reduce((s, q) => s + q[1], 0); let at = 0; g.setAttribute('position', F32(G.P, 3)); g.setAttribute('normal', F32(G.N, 3));
  for (const [k, z] of names) { const o = new Float32Array(n * z); for (let i = 0; i < n; i++) for (let c = 0; c < z; c++) o[i * z + c] = G.more[i * size + at + c]; g.setAttribute(k, F32(o, z)); at += z; } g.setIndex(F32(G.ix, 1)); return g;
}
const into = (a, A) => { if (a.array instanceof Float32Array && a.array.length === A.length && !a.isInterleavedBufferAttribute) a.array.set(A); else for (let i = 0; i < a.count; i++) a.setXYZ(i, A[i * 3], A[i * 3 + 1], A[i * 3 + 2]); a.needsUpdate = true; };
const bounds = (g) => { g.computeBoundingSphere(); g.computeBoundingBox(); };
const replace = (m, g) => { const old = m.geometry; m.geometry = g; old.dispose(); };
const isGlass = (m) => m.isMesh && !m.userData.near && m.material?.transparent && m.material.blending !== THREE.AdditiveBlending && !m.userData.isDisc && !m.userData.screenGlass;

// what came back for one canopy (F), its object: its sill, its windscreen, rivets, its tub
function seat(F, cobj, part, bodyColor, addTo, rivets) {
  const W = cobj.matrixWorld, inv = W.clone().invert(), open = part.id === 'ck_open', p3 = (A, i) => V(A[i], A[i + 1], A[i + 2]);
  addTo(cobj, geometryOf(F.sill, [['uv', 2]]), open ? leatherMat(part.color) : PM.skin(bodyColor)); // (a leather coaming on an open cockpit)
  if (cobj.userData.screen) cobj.userData.screen.position.set(0, F.scr[0], F.scr[1]);
  if (F.rivets) { const P = [], N = []; for (let i = 0; i < F.rivets.length; i += 6) { P.push(p3(F.rivets, i)); N.push(p3(F.rivets, i + 3)); } rivets(cobj, P, N); }
  if (!F.tub) return; addTo(cobj, geometryOf(F.tub), PM.seat(), { shadow: false });
  const rings = [0, 1, 2].map((r) => Array.from({ length: 64 }, (_, k) => p3(F.rings, (r * 64 + k) * 3))); addTubObstacle(cobj, rings, inv);
  // furniture that follows the tub (a cockpit's userData.tubFit(the rings in its own frame) -> [[geometry, material]] in that frame: side panels, consoles pressed onto the walls, a floor)
  if (cobj.userData.tubFit) try { for (const [geo, mat] of cobj.userData.tubFit(rings.map((r) => r.map((p) => p.clone().applyMatrix4(inv))))) addTo(cobj, geo.applyMatrix4(W), mat, { shadow: false }); } catch (e) { console.warn('tubFit', e); }
}
// The tub just built (rings of world points round its wall, top first) as an obstacle for the crew of seats that declare
// obstacles (crew.js: { well }), in the cockpit's own coordinates, every other point round
export function addTubObstacle(cobj, rings, inv) {
  const well = rings.map((r) => r.filter((_, k) => k % 2 === 0).map((p) => p.clone().applyMatrix4(inv).toArray().map((x) => +x.toFixed(4))));
  for (const st of cobj.userData.seats || []) if (st.obstacles) st.obstacles = [...st.obstacles.filter((o) => o.name !== 'tub'), { name: 'tub', well }];
  cobj.userData.tubWell = rings.map((r) => r.map((p) => p.clone().applyMatrix4(inv).toArray())); // (every point: interior.js keeps other parts out of it)
}

// two tubes' meshes onto the fair skin across their seam. A geometry meshes share is moved once where they're in one place; one placed elsewhere too gets its own
function fair(S, P, objs) {
  const L = []; [S.i, S.j].forEach((i, role) => objs[i].traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || m.userData.keepShape || !m.geometry?.attributes.position) return; // (a frame or flange ring that stands proud on purpose keeps its shape)
    m.updateMatrixWorld(true); const was = L.find((q) => q.m.geometry === m.geometry && q.W.equals(m.matrixWorld)); if (was) was.also.push(m); else L.push({ ...meshOf(m, role, 0), first: !L.some((q) => q.m.geometry === m.geometry), also: [] });
  }));
  const out = seamK(P[S.i], P[S.j], S, L); if (!out) return;
  L.forEach((q, k) => { const o = out[k]; if (!o) return; if (!q.first) { const g = q.m.geometry.clone(); for (const m of [q.m, ...q.also]) m.geometry = g; } const g = q.m.geometry; into(g.attributes.position, o.P); if (o.N) into(g.attributes.normal, o.N); bounds(g); });
}

// ---------- entry point ----------
// Reshapes every body that carries something, seats its canopies. Returns the set of cockpit part indices it seated
// (planeDetail skips its own canopy skirt for those). pods: POD table (radius/length of engine and store pods),
// addTo: planeDetail's world-geometry -> part mesh helper, quick: coarser while a slider is dragged.
// (a generator: it yields after the sums, each body and each seam, for a build spread over frames, #530)
export const JOIN = { run: blendSkinsGen }; // (tools/test/skink.js: the JavaScript it was, in its place)
export function* blendSkinsGen(design, objs, { pods, addTo, quick = false, rivets = null }) {
  const parts = design.parts, seated = new Set(), idle = { W: new THREE.Matrix4(), parent: -1, kind: NONE, a: [] };
  const P = parts.map((p, i) => { if (!objs[i] || !PARTS[p.id]) return idle; objs[i].updateMatrixWorld(true); return partOf(p, objs[i], pods); }), L = [];
  P.forEach((q, i) => {
    if (q.kind === BODY) for (const m of objs[i].children) if (m.isMesh && m !== objs[i].userData.body.skin && m.userData.cosmetic && m.geometry.attributes.normal) L.push(meshOf(m, 1, i));
    if (q.kind === SEAT && P[q.parent]?.kind === BODY) objs[i].traverse((m) => { if (isGlass(m)) L.push(meshOf(m, 2, i, Object.keys(m.geometry.attributes).filter((k) => k !== 'position' && k !== 'normal'))); });
  });
  const J = joinK(P, L, GLASS, quick, !!rivets && !quick); if (!J) return seated; yield;
  for (const S of J.skins) {
    const i = S.part, skin = objs[i].userData.body.skin, g = geometryOf(S.geo, [['uv', 2], ['uv1', 2]]); bounds(g); replace(skin, g); if (S.opened) skin.userData.openOk = 'cockpit opening: the sill and the tub close it';
    L.forEach((q, k) => { if (q.role === 1 && q.part === i && J.cut[k]) { into(q.m.geometry.attributes.position, J.cut[k].P); q.m.geometry.computeBoundingSphere(); } }); // (the letters ride the swollen skin)
    for (const F of J.fits) if (P[F.part].parent === i) {
      const c = objs[F.part]; L.forEach((q, k) => { if (q.role !== 2 || q.part !== F.part) return; if (J.cut[k] && !J.cut[k].ix.length) { q.m.removeFromParent(); q.m.geometry.dispose(); return; } if (J.cut[k]) replace(q.m, geometryOf(J.cut[k], q.names)); if (q.m.userData.glassSkirt) q.m.visible = true; }); if (c.userData.rim) c.userData.rim.visible = false; // (the glass trimmed inside the skin; its skirt below the base shows once it is)
      if (F.seated) { seated.add(F.part); try { seat(F, c, parts[F.part], parts[i].color, addTo, rivets); } catch (e) { console.warn('skinBlend seat', parts[F.part].id, e); } }
    }
    yield;
  }
  for (const S of J.seams) for (const [i, s] of [[S.i, S.sA], [S.j, S.sB]]) { // a part faired onto a body's front covers its own nose (planeDetail's rule)
    const o = objs[i], nc = o.userData.noseCap; if (nc && s === 1 && nc.obj.parent === o) { o.remove(nc.obj); nc.obj.traverse((m) => m.geometry?.dispose()); o.userData.seats = null; }
  }
  for (const S of J.seams) { try { fair(S, P, objs); } catch (e) { console.warn('skinBlend seam', parts[S.i].id, parts[S.j].id, e); } yield; }
  return seated;
}
