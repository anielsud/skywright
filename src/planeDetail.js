// What a vehicle's parts become once they are together: their skins joined (skinBlend.js), everything that joins them up or stands on them added (fillets, pylons,
// landing gear, aerials, a car's axles: fitK.js, kern/fit.cpp), other parts kept out of its cabins (interior.js), its crew seated, its livery put on. All of it is cosmetic: the
// physics reads partInfo(), which never sees any of this. Also here: how much of it shows from how far, its meshes merged for flight, the per-frame visual hook
// (doors, slats, spoilers, gear forks) and the hangar's control-surface preview.
import * as THREE from 'three';
import { PARTS, partInfo } from './parts.js';
import { partMatrix, partScale, scaleSurface } from './design.js';
import { V, norm, kitMaterial, kitSlot, kitUV, navColour } from './partDetail.js';
import { clamp, lerp } from './noise.js';
import { applyLivery } from './liveries.js';
import { mergeGeometries } from './shapes.js';
import { JOIN } from './skinBlend.js';
import { POD, fitK } from './fitK.js';
import { addCrew } from './crew.js';
import { crewLodGeos, CREW_LOD_ERR } from './crewLod.js';
import { keepOutGen } from './interior.js';
import { bikeSync, wireRiders, riderInput } from './bikeParts.js';
import { RAMJET } from './supersonicParts.js';

// world-space geometry -> local space of obj (flipping the winding back for mirrored parts)
function toLocal(geo, obj) {
  const inv = obj.matrixWorld.clone().invert();
  geo.applyMatrix4(inv);
  if (inv.determinant() < 0) {
    const idx = geo.index;
    if (idx) for (let i = 0; i < idx.count; i += 3) { const t = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, t); }
    else { const p = geo.attributes.position; for (const k of Object.keys(geo.attributes)) { const a = geo.attributes[k], n = a.itemSize; for (let t = 0; t < p.count; t += 3) for (let c = 0; c < n; c++) { const x = a.array[(t + 1) * n + c]; a.array[(t + 1) * n + c] = a.array[(t + 2) * n + c]; a.array[(t + 2) * n + c] = x; } } }
  }
  return geo;
}
function addTo(obj, geo, mat, { near = false, shadow = true } = {}) {
  const m = new THREE.Mesh(norm(toLocal(geo, obj)), mat);
  m.userData.joint = true; m.userData.cosmetic = true; m.castShadow = shadow && !near && !mat.transparent; m.receiveShadow = true;
  if (near) m.userData.near = true;
  obj.add(m); return m;
}
const smooth = (t) => t * t * (3 - 2 * t);
export const FIT = { run: fitK }; // (tools/test/fitk.js: the JavaScript it was, in its place)
function setDoors(dd, gearT) {
  const open = smooth(clamp(gearT / 0.2, 0, 1));
  for (const d of dd.doors) d.piv.quaternion.setFromAxisAngle(d.axis, d.sign * open * 1.55);
  dd.well.visible = open > 0.02;
}

// A position light: its lens shows the colour of its side (red left, green right, white on the centreline: the rule
// aircraft.js colours the bulb by in flight) and its teardrop head turns to face the airflow, flattened onto the skin it
// sits on, however the part was turned.
function navLight(obj, fw, rootInv) {
  const u = obj.userData, W = obj.matrixWorld, x = V().setFromMatrixPosition(W).applyMatrix4(rootInv).x, col = navColour(x);
  u.navLens.material.color.setHex(col); u.navLens.material.emissive.setHex(col);
  if (u.bulb) u.bulb.material.color.setHex(col).multiplyScalar(6);
  const f = fw.clone().transformDirection(W.clone().invert()); f.y = 0;
  if (f.lengthSq() > 1e-4) { f.normalize(); u.navHead.rotation.y = Math.atan2(-f.x, -f.z); }
}

// ---------- LOD ----------
// The view the crew's detail is judged against (main.js, each frame): the drawing buffer's height in pixels and the
// quality tier.
const VIEW = { h: 800, low: false };
export function setCrewView(h, tier) { VIEW.h = h || 800; VIEW.low = tier === 'low'; }
// One per aircraft: hides the small near-only detail beyond a distance (the renderer calls update() for isLOD objects).
// Vehicles that opt in (crewDetail(): other players' planes, and our own in flight) also draw each person lighter as
// they get smaller on screen: level k of a figure (crewLod.js crewLodGeos) is within CREW_LOD_ERR (metres) of the full
// one, and it's used once that error is under CREW_PX pixels (1, 1.5 on Low), with a margin either way so it doesn't
// flicker between levels. Up close it's always the full figure: our own vehicle's people are full in its cockpit views
// whatever their size, and the chase view zoomed right in draws the 6 mm level at most. At the usual chase distance a
// light plane's pilot (about 40 px tall) draws its 15 mm level (35 mm on Low), a few thousand triangles instead of 58k,
// and an airliner's crew, further off, the 35 mm one. (Below a pixel the layered clothes don't show the
// simplification: a strap a millimetre or two over the vest may go under it, but only by a fraction of a pixel.)
//
// Posing follows its own opt-in (crewDetail({ pose: true }): every vehicle, ours too since #469; crewPose, from
// updateDetail before the frame is drawn, with the camera of the frame before): a vehicle off screen, or past where its
// people are hidden, isn't posed at all (the pose waits where it was; margins all round, so it's posed again before it
// can be seen); one whose people are small on screen (under POSE_FAR.px pixels a metre, a person under about 40 px tall;
// on Low under 40 px a metre, about 70 px tall) is posed POSE_FAR.hz times a second, each time with all the time since
// the last, and without the arms' search for their most comfortable angles (crew.js comfortArm keeps the last answer:
// the hands stay exactly on the controls); otherwise POSE_NEAR.hz times a second. Only our own cockpit views pose every
// frame: the hands on the controls fill the view there.
const POSE_FAR = { px: 25, low: 40, hz: 5 }, POSE_NEAR = { hz: 20 }, CREW_PX = { px: 1, low: 1.5 };
const _frus = new THREE.Frustum(), _pm = new THREE.Matrix4(), _poseSph = new THREE.Sphere();
class DetailLOD extends THREE.Object3D {
  constructor(items, radius) { super(); this.isLOD = true; this.autoUpdate = true; this.items = items; this.far = 40 + radius * 1.2; this.radius = radius; this.on = true; this._p = V(); this.figs = null; this.poseLod = false; this.cam = null; this.poseDt = 0; }
  // this frame: { dt } to pose with (the time since the last pose), or null to leave them be; coarse: skip the arms' search
  crewPose(dt) {
    this.poseDt += dt;
    const cam = this.cam, out = { dt: this.poseDt, coarse: false };
    if (!this.figs || !cam?.isPerspectiveCamera) { this.poseDt = 0; return out; }
    const at = this._p.setFromMatrixPosition(this.matrixWorld), d = at.distanceTo(cam.position);
    if (d * (cam.zoom ? 1 / cam.zoom : 1) * (cam.fov / 50) > this.far * 1.25) return null; // (hidden: update() shows them from far * 0.9)
    _frus.setFromProjectionMatrix(_pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    if (!_frus.intersectsSphere(_poseSph.set(at, this.radius * 1.3 + 4))) return null;
    const pxPerM = VIEW.h * (cam.zoom || 1) / (2 * Math.tan(cam.fov * Math.PI / 360)) / Math.max(d - this.radius, 0.1);
    if (this.own && cam.userData.cockpit) { this.poseDt = 0; return out; }
    const far = pxPerM < (VIEW.low ? POSE_FAR.low : POSE_FAR.px);
    if (this.poseDt < 1 / (far ? POSE_FAR : POSE_NEAR).hz) return null;
    out.coarse = far; this.poseDt = 0; return out;
  }
  // pose: also pose the crew less often far away, not at all unseen (other players' planes); own: the player's vehicle,
  // whose people are all full in its cockpit views
  crewDetail({ pose = true, own = false } = {}) {
    this.poseLod = pose; this.own = own;
    const by = new Map();
    for (const m of this.items) if (m.isSkinnedMesh && m.userData.crew && m.parent) { if (!by.has(m.parent)) by.set(m.parent, []); by.get(m.parent).push({ m, geos: crewLodGeos(m) }); }
    this.figs = [...by].map(([root, meshes]) => ({ root, meshes, level: 0 }));
  }
  update(camera) {
    if (!this.items.length) return;
    if (camera.isPerspectiveCamera) this.cam = camera;
    const d = this._p.setFromMatrixPosition(this.matrixWorld).distanceTo(camera.position) * (camera.zoom ? 1 / camera.zoom : 1) * (camera.fov ? camera.fov / 50 : 1);
    const on = this.on ? d < this.far * 1.1 : d < this.far * 0.9;
    if (on !== this.on) { this.on = on; for (const m of this.items) { m.visible = on; showTris(m, on); } }
    if (this.figs && on && camera.isPerspectiveCamera) {
      const pxPerM = VIEW.h * (camera.zoom || 1) / (2 * Math.tan(camera.fov * Math.PI / 360)), lim = VIEW.low ? CREW_PX.low : CREW_PX.px;
      for (const f of this.figs) {
        const r = this._p.setFromMatrixPosition(f.root.matrixWorld).distanceTo(camera.position), s = f.root.matrixWorld.getMaxScaleOnAxis(), px = (e) => (e * s * pxPerM) / Math.max(r, 0.1);
        let lv = f.level;
        if (this.own && camera.userData.cockpit) lv = 0;
        else {
          while (lv < CREW_LOD_ERR.length && px(CREW_LOD_ERR[lv]) < lim * 0.9) lv++; // (CREW_LOD_ERR[lv]: level lv+1's error)
          while (lv > 0 && px(CREW_LOD_ERR[lv - 1]) > lim * 1.1) lv--;
        }
        if (lv !== f.level) { f.level = lv; for (const x of f.meshes) if (x.geos.includes(x.m.geometry)) { x.m.geometry = x.geos[lv]; showTris(x.m, this.on); } } // (one swapped by anything else is left alone; a piece simplified away to no triangles not drawn, #474)
      }
    }
  }
}

// (a crew piece whose level has no triangles left: hidden while it has none, shown again (as `on`) once it has)
const showTris = (m, on) => { const none = m.geometry.index?.count === 0; if (none && m.visible) { m.visible = false; m.userData.noTris = true; } else if (!none && m.userData.noTris) { m.userData.noTris = false; m.visible = on; } };
// ---------- entry point ----------
// design: { parts }, objs[i]: the built object of design part i (already placed, all under `root`).
// opts.near: build the small near-only furniture and the LOD switch (flight/hangar), false for merged static planes.
// (a generator, a stage a step: the airport's parked planes and the moored boats after the start, traffic.js buildStaticGen;
// assemble runs it to its end)
export function* assembleGen(design, objs, root, { near = true, quick = false } = {}) {
  root.updateMatrixWorld(true);
  const out = { doors: [], parts: objs, rootW: root.matrixWorld.clone() };
  const parts = design.parts, valid = (i) => i >= 0 && objs[i] && PARTS[parts[i]?.id];
  // a body with its own nose (userData.noseCap) puts it away when another part covers its front (a Bubble Nose bolted
  // to a Heli Cabin is then the nose), and its seats go with it
  objs.forEach((o, i) => {
    const nc = valid(i) && o.userData.noseCap; if (!nc) return;
    o.updateMatrixWorld(true); const f = V(...nc.front).applyMatrix4(o.matrixWorld);
    const covers = (q) => { let hit = false; q.traverse((m) => { if (!hit && m.isMesh && !m.userData.isDisc && new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position).applyMatrix4(m.matrixWorld).containsPoint(f)) hit = true; }); return hit; };
    if (objs.some((q, j) => j !== i && valid(j) && !PARTS[parts[j].id].gear && PARTS[parts[j].id].cat !== 'rotor' && covers(q))) {
      o.remove(nc.obj); nc.obj.traverse((m) => m.geometry?.dispose()); o.userData.seats = null;
    }
  });
  const tm = (out.timing = {}), T = (k, f) => { const t0 = performance.now(); const r = f(); tm[k] = (tm[k] || 0) + performance.now() - t0; return r; }, rivets = []; let seated = new Set(); const t0 = performance.now();
  /* (the canopies' rows of rivets are found on the joined skin's field: each is put on the built skin, or left out, kern/fit.cpp) */
  try { seated = yield* JOIN.run(design, objs, { pods: POD, addTo, quick, rivets: (obj, pts, n) => { const i = objs.indexOf(obj); if (near) pts.forEach((p, k) => rivets.push([i, ...p.toArray(), ...n[k].toArray()])); } }); } catch (e) { console.warn('skinBlend', e); }
  tm.skin = performance.now() - t0; yield;
  // everything that joins the parts up or stands on them, in one go (fitK.js)
  try { Object.assign(out, T('fit', () => FIT.run(parts, objs, root, { seated, rivets, near, quick }))); for (const d of out.doors) setDoors(d, 1); } catch (e) { console.warn('fitK', e); }
  { const fw = V(0, 0, -1).transformDirection(root.matrixWorld), inv = root.matrixWorld.clone().invert(); for (const o of objs) if (o?.userData.navHead) navLight(o, fw, inv); }
  yield;
  // interiors are inviolate: every other part's geometry cut away inside each cockpit's or cabin's interior (interior.js)
  if (!quick) try { root.updateMatrixWorld(true); const t0 = performance.now(); out.keptOut = (yield* keepOutGen(objs)).cut; tm.interior = (tm.interior || 0) + performance.now() - t0; } catch (e) { console.warn('interior', e); }
  yield; // (not while a slider is dragged: the full rebuild after it does it)
  if (near) try { T('crew', () => { addCrew(design, objs); wireRiders(objs); }); } catch (e) { console.warn('crew', e); } // pilots and drivers on the declared seats (crew.js), riders' hands on the bars
  yield;
  // near-only items: everything tagged near anywhere in the plane
  const items = [];
  for (const o of objs) if (o) o.traverse((m) => { if (m.isMesh && m.userData.near) { m.castShadow = false; if (near) items.push(m); else m.visible = false; } });
  if (near) { let r = 2; root.updateMatrixWorld(true); const box = new THREE.Box3(); for (const o of objs) if (o) box.expandByObject(o); if (!box.isEmpty()) r = box.getSize(V()).length() / 2; const lod = new DetailLOD(items, r); root.add(lod); out.lod = lod; }
  applyLivery(design, objs, root); // paint scheme over the skins (liveries.js)
  root.userData.detail = out;
  return out;
}
export function assemble(...a) { const g = assembleGen(...a); for (;;) { const r = g.next(); if (r.done) return r.value; } }

// ---------- draw-call merge (flight / remote planes) ----------
// Every rigid piece of a part (the part itself, each hinged surface, slat, spoiler, door, fan, gear strut, fork, wheel)
// gets one mesh per material: everything that moves with it is merged into it. Pieces that blink, flicker or come and
// go on their own (flames, bulbs, prop discs, wheel wells, propeller blades) stay separate. Near-only detail is merged
// separately and stays under the LOD switch. Parts still break off as a whole.
export function mergeStatic(objs, root) {
  const D = root.userData.detail, items = [];
  for (const obj of objs) {
    if (!obj) continue;
    const u = obj.userData, rigid = new Set([obj]), skip = new Set();
    for (const c of u.controls || obj.children[0]?.userData?.controls || []) rigid.add(c.obj);
    for (const s of [...(u.slats || []), ...(u.spoilers || [])]) rigid.add(s.obj);
    for (const k of ['fan', 'strut', 'wheelsFixed', 'spike']) if (u[k]) rigid.add(u[k]);
    for (const r of u.rigid || []) rigid.add(r); // a part's own moving pieces (bike forks, swingarms, shocks)
    if (u.wheels) { if (PARTS_BOGIE(u)) rigid.add(u.wheels); else for (const c of u.wheels.children) rigid.add(c); }
    for (const k of ['flame', 'flameCore', 'bulb', 'prop']) if (u[k]) skip.add(u[k]);
    for (const dd of D?.doors || []) if (dd.gobj === obj) { skip.add(dd.well); for (const d of dd.doors) rigid.add(d.piv); }
    obj.updateMatrixWorld(true);
    for (const r of rigid) {
      const inv = r.matrixWorld.clone().invert(), m = new THREE.Matrix4(), buckets = new Map(), victims = [];
      const walk = (o) => {
        if (skip.has(o) || (o !== r && rigid.has(o)) || o.userData.isDisc || o.userData.live || o.isSkinnedMesh) return; // crew: skinned, posed every frame; live instruments (liveDisplays.js): rewritten every frame
        if (o.isMesh && o.visible && !o.isInstancedMesh) {
          const slot = kitSlot(o.material), mat = slot >= 0 ? kitMaterial() : o.material;
          const ga = o.geometry.attributes, key = mat.uuid + (o.castShadow ? 's' : '') + (o.userData.near ? 'n' : '') + (o.userData.planeLight ? 'l' : '') + (ga.cabinLight ? 'c' : '') + (ga.cabinLamp ? 'L' : ''); // (cabin-lit meshes only merge with each other: the same attributes)
          if (!buckets.has(key)) buckets.set(key, { mat, geos: [], shadow: o.castShadow, near: !!o.userData.near, light: !!o.userData.planeLight, recv: o.receiveShadow });
          m.multiplyMatrices(inv, o.matrixWorld);
          const g = norm(o.geometry.clone()); g.applyMatrix4(m); if (slot >= 0) kitUV(g, slot);
          if (m.determinant() < 0) { const idx = g.index; for (let i = 0; i < idx.count; i += 3) { const t = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, t); } }
          buckets.get(key).geos.push(g); victims.push(o);
        }
        for (const c of o.children.slice()) walk(c);
      };
      walk(r);
      if (!victims.length || (victims.length < 2 && kitSlot(victims[0].material) < 0)) continue;
      for (const v of victims) v.parent.remove(v);
      for (const b of buckets.values()) {
        const mesh = new THREE.Mesh(b.geos.length > 1 ? mergeGeometries(b.geos) : b.geos[0], b.mat);
        mesh.castShadow = b.shadow; mesh.receiveShadow = b.recv; mesh.userData.cosmetic = true;
        if (b.near) { mesh.userData.near = true; items.push(mesh); }
        if (b.light) mesh.userData.planeLight = true;
        r.add(mesh);
      }
    }
  }
  if (D?.lod) { D.lod.items = D.lod.items.filter((m) => m.parent).concat(items); for (const m of D.lod.items) m.visible = D.lod.on; }
}
const PARTS_BOGIE = (u) => u.wheels.children.length > 1 && !u.wheelsFixed;

// Parked planes: swap stock fitting materials for the kit material (before traffic.mergeByMaterial).
export function kitify(root) {
  root.traverse((o) => { if (!o.isMesh) return; const s = kitSlot(o.material); if (s < 0) return; o.geometry = kitUV(norm(o.geometry.clone()), s); o.material = kitMaterial(); });
  return root;
}

// The specific force on the vehicle (acceleration minus gravity, world frame, in g): (0, 1, 0) at rest on the ground or
// in level flight. From the change in velocity since the last frame, lightly smoothed (contact forces chatter at 60 Hz).
const _gf = new THREE.Vector3(), _gq = new THREE.Quaternion();
function specificForce(ac, dt) {
  if (!ac.v?.isVector3) return null; // (the hangar's preview: standing still)
  const st = ac._crewG ||= { v: ac.v.clone(), f: new THREE.Vector3(0, 1, 0) };
  if (dt > 1e-4 && dt < 0.25 && !ac.dead) {
    _gf.copy(ac.v).sub(st.v).divideScalar(dt * 9.81); _gf.y += 1;
    if (_gf.lengthSq() > 400) _gf.setLength(20); // (a crash's one-frame spike; the crew's spring caps it again)
    st.f.lerp(_gf, Math.min(1, dt * 20));
  }
  st.v.copy(ac.v);
  return st.f;
}
// ...in a crew's own frame (the figure may sit at any angle in its part)
function crewForce(r, gW) { if (!gW) return null; r.root.getWorldQuaternion(_gq).invert(); return gW.clone().applyQuaternion(_gq); }

// ---------- per-frame visual hook (flight and remote planes) ----------
// The crew at the controls (called by Aircraft.updateVisuals, and by updateDetail).
export function updateCrew(ac, dt) {
  const D = ac.root.userData.detail; if (!D) return false; let crewMoving = false;
  const gW = specificForce(ac, dt); // (what the seat pushes the crew with, world frame, in g: they sway against it)
  const pose = D.lod?.poseLod ? D.lod.crewPose(dt) : { dt, coarse: false }; if (!pose) return false; // (other players' crews: less often far away, not at all unseen)
  for (const p of ac.parts) {
    const u = p.obj.userData; if (!p.alive || !u.crew) continue;
    const c = ac.ctl, steer = ac.isCar && ac.steerAngle ? ac.steerAngle() * 2.6 : ac.crewSteer ?? 0;
    for (const r of u.crew) { r.rig.coarse = pose.coarse; if (r.update({ pitch: c.pitch, roll: c.roll, yaw: c.yaw, throttle: c.throttle, steer, gf: crewForce(r, gW), ...(r.bars ? riderInput(ac, r) : null) }, pose.dt)) crewMoving = true; }
  }
  return crewMoving;
}
// The hangar's preview: gear doors follow gearT, slats ride out with the flaps, spoilers rise with roll (on the wing whose
// aileron goes up) and on the ground after landing, gear forks follow the wheels. (In flight kern/craft.h does this.)
export function updateDetail(ac, dt) {
  const D = ac.root.userData.detail; if (!D) return;
  for (const dd of D.doors) setDoors(dd, ac.gearT);
  const k = Math.min(1, dt * 4), spd = ac.v?.length?.() || 0;
  bikeSync(ac); // bike forks steer and slide, swingarms swing (before the riders reach for the bars)
  const crewMoving = updateCrew(ac, dt);
  const ground = ac.onGround && (ac.ctl.throttle || 0) < 0.1 && spd > 6 ? 1 : 0;
  for (const p of ac.parts) {
    if (!p.alive) continue;
    const u = p.obj.userData;
    if (u.wheelsFixed && u.wheels) { u.wheelsFixed.position.copy(u.wheels.position); u.wheelsFixed.rotation.y = u.wheels.rotation.y; }
    if (u.spike) u.spike.position.z = RAMJET.spikeTravel * smooth(clamp(((ac.mach || 0) - 1.6) / 1.6, 0, 1)); // inlet spike: locked forward to Mach 1.6, fully back by 3.2
    if (u.slats) { const t = ac.flaps > 0 ? 1 : 0; for (const s of u.slats) { s.t = lerp(s.t || 0, t, k * 0.6); s.obj.position.set(0, -0.022 * s.chord * s.t, -0.05 * s.chord * s.t); } }
    if (u.spoilers) {
      const ail = p.surfaces.find((s) => s.role === 'aileron'), roll = ail ? Math.max(0, -ail.delta) * 1.6 : 0, tgt = Math.max(ground * 0.9, roll);
      for (const s of u.spoilers) s.obj.rotation.x = lerp(s.obj.rotation.x, -tgt, k * 2);
    }
  }
  D.rig?.update(); // suspension links follow the wheels (carRig.js)
  return crewMoving;
}

// ---------- hangar: control-surface preview ----------
// Mirrors Aircraft's control mixing so the hangar can move the surfaces like a pre-flight control check:
// arrow keys / WASD = stick, Q/E = rudder, F = flaps. A short automatic check plays when a plane is loaded.
export class ControlPreview {
  constructor() {
    this.ctl = { pitch: 0, roll: 0, yaw: 0 }; this.flaps = 0; this.keys = new Set(); this.surfs = []; this.demo = 0; this.moving = false;
    window.addEventListener('keydown', (e) => this.key(e, true)); window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => this.keys.clear());
  }
  key(e, down) {
    if (!this.enabled || (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) || e.metaKey || e.ctrlKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'q', 'e', 'f'].includes(k)) return;
    if (down && k === 'f' && !this.keys.has('f')) this.flaps = (this.flaps + 1) % 4;
    if (down) this.keys.add(k); else this.keys.delete(k);
    this.demo = 0; this.moving = true;
  }
  // rebuild the surface list after the hangar rebuilt the plane (objs[i] for design part i, com from analyze())
  attach(design, objs, com) {
    this.surfs = []; this.parts = [];
    const m = new THREE.Matrix4(), maxs = { pitch: 1e-6, roll: 1e-6, yaw: 1e-6 };
    design.parts.forEach((p, i) => {
      const d = PARTS[p.id], obj = objs[i]; if (!d || !obj) return;
      const ctrl = obj.userData.controls || obj.children[0]?.userData?.controls || [], info = partInfo(p.id); partMatrix(p, m);
      const surfaces = [];
      info.surfaces.forEach((s0, si) => {
        const s = scaleSurface(s0, partScale(p)), pos = V(...s.pos).applyMatrix4(m), n = V(...s.n).transformDirection(m);
        const r = pos.clone().sub(com), t = r.cross(n), tn = t.length(), sv = { role: s.role, flaps: !!d.wing?.flaps, obj: ctrl.find((c) => c.strip === si)?.obj, mix: { pitch: 0, roll: 0, yaw: 0 }, delta: 0 };
        if (!(tn < 0.05 || s.role === 'fixed' || s.role === 'flap')) { t.divideScalar(tn); sv.mix = { pitch: t.x, yaw: -t.y, roll: -t.z }; for (const k in maxs) maxs[k] = Math.max(maxs[k], Math.abs(sv.mix[k])); }
        surfaces.push(sv); this.surfs.push(sv);
      });
      this.parts.push({ obj, surfaces, alive: true });
    });
    for (const s of this.surfs) for (const k in maxs) { s.mix[k] /= maxs[k]; if (Math.abs(s.mix[k]) < 0.12) s.mix[k] = 0; }
    this.objs = objs; this.root = objs.find(Boolean)?.parent;
  }
  playCheck() { this.demo = 0.001; this.moving = true; }
  // returns true while anything is still moving (the hangar renders on demand)
  update(dt) {
    if (!this.surfs.length && !this.parts?.length) return false;
    dt = Math.min(0.1, Math.max(0, dt || 0));
    const c = this.ctl, K = this.keys;
    let tgt = { pitch: (K.has('ArrowDown') || K.has('s') ? 1 : 0) - (K.has('ArrowUp') || K.has('w') ? 1 : 0), roll: (K.has('ArrowRight') || K.has('d') ? 1 : 0) - (K.has('ArrowLeft') || K.has('a') ? 1 : 0), yaw: (K.has('e') ? 1 : 0) - (K.has('q') ? 1 : 0) };
    let flaps = this.flaps;
    if (this.demo > 0) { // stick right, left, back, forward, rudder right, left, flaps down and up again
      this.demo += dt; const T = [[0, 0, 0, 0], [0, 1, 0, 0], [0, -1, 0, 0], [1, 0, 0, 0], [-1, 0, 0, 0], [0, 0, 1, 0], [0, 0, -1, 0], [0, 0, 0, 3], [0, 0, 0, 0]], i = Math.floor(this.demo / 0.7);
      if (!(i >= 0 && i < T.length)) this.demo = 0; else { const [pi, ro, ya, fl] = T[i]; tgt = { pitch: pi, roll: ro, yaw: ya }; flaps = fl; }
    }
    const k = Math.min(1, dt * 6); let moving = this.demo > 0 || K.size > 0;
    for (const a of ['pitch', 'roll', 'yaw']) { c[a] = lerp(c[a], tgt[a], k); if (Math.abs(c[a] - tgt[a]) > 0.002) moving = true; }
    const flapDefl = [0, 0.18, 0.35, 0.6][flaps];
    for (const s of this.surfs) {
      const want = clamp(c.pitch * s.mix.pitch + c.roll * s.mix.roll + c.yaw * s.mix.yaw, -1, 1) * 0.38 + (s.role === 'flap' && s.flaps ? flapDefl : 0);
      s.delta = lerp(s.delta, want, k);
      if (Math.abs(s.delta - want) > 0.002) moving = true;
      if (s.obj) s.obj.rotation.x = s.delta;
    }
    // slats and spoilers through the same hook as in flight
    if (this.root) {
      const fake = { root: this.root, gearT: 1, ctl: { throttle: 1, pitch: c.pitch, roll: c.roll, yaw: c.yaw }, onGround: false, v: null, flaps, parts: this.parts, crewSteer: -(c.roll + c.yaw) * 1.2 };
      if (updateDetail(fake, dt)) moving = true; // the crew follows the stick / wheel
    }
    const was = this.moving; this.moving = moving;
    return moving || was;
  }
}
