// Who is aboard a vehicle and at its controls, and how much of it shows from how far: its small pieces go beyond a distance (built.js: rows of the renderer's
// table), its people get lighter as they get small, and are posed no more often than anyone could tell. (The renderer calls update() for isLOD objects.)
import * as THREE from 'three';
import { crewLodGeos, CREW_LOD_ERR } from './crewLod.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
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
// updateCrew before the frame is drawn, with the camera of the frame before): a vehicle off screen, or past where its
// people are hidden, isn't posed at all (the pose waits where it was; margins all round, so it's posed again before it
// can be seen); one whose people are small on screen (under POSE_FAR.px pixels a metre, a person under about 40 px tall;
// on Low under 40 px a metre, about 70 px tall) is posed POSE_FAR.hz times a second, each time with all the time since
// the last, and without the arms' search for their most comfortable angles (crew.js comfortArm keeps the last answer:
// the hands stay exactly on the controls); otherwise POSE_NEAR.hz times a second. Only our own cockpit views pose every
// frame: the hands on the controls fill the view there.
const POSE_FAR = { px: 25, low: 40, hz: 5 }, POSE_NEAR = { hz: 20 }, CREW_PX = { px: 1, low: 1.5 };
const _frus = new THREE.Frustum(), _pm = new THREE.Matrix4(), _poseSph = new THREE.Sphere();
export class Aboard extends THREE.Object3D {
  // built: the vehicle; radius: half its box's diagonal
  constructor(built, radius) {
    super(); this.isLOD = true; this.autoUpdate = true; this.built = built; this.items = []; for (const c of built.crew) c.root.traverse((m) => { if (m.isSkinnedMesh) this.items.push(m); }); this.far = 40 + radius * 1.2; this.radius = radius; this.on = true; this._p = V(); this.figs = null; this.poseLod = false; this.cam = null; this.poseDt = 0;
  }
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
  // its people as they sit, roughly (their lightest level): [{ p, index }] in the world, for a shadow on the floor
  *shapes() { const v = V(); for (const m of this.items) { if (!m.visible || !m.userData.crew) continue; const g = [...crewLodGeos(m)].reverse().find((x) => x.index?.count) || m.geometry, was = m.geometry, n = g.attributes.position.count, p = new Float32Array(n * 3); m.geometry = g; m.updateWorldMatrix(true, false); try { for (let i = 0; i < n; i++) m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).toArray(p, i * 3); } finally { m.geometry = was; } yield { p, index: g.index?.array }; } }
  update(camera) {
    if (camera.isPerspectiveCamera) this.cam = camera;
    const d = this._p.setFromMatrixPosition(this.matrixWorld).distanceTo(camera.position) * (camera.zoom ? 1 / camera.zoom : 1) * (camera.fov ? camera.fov / 50 : 1);
    const on = this.on ? d < this.far * 1.1 : d < this.far * 0.9;
    if (on !== this.on) { this.on = on; this.built.craft.near(on); for (const q of this.built.solos) if (q.near) q.seen = on; for (const m of this.items) { m.visible = on; showTris(m, on); } }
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


// the people at the controls, a visual frame on (once the pieces they hold are where they should be): ac: whose numbers it flies by -> any of them moving
export function pose(built, ac, dt) {
  const A = built.aboard; if (!A) return false; let moving = false; const gW = specificForce(ac, dt), P = A.poseLod ? A.crewPose(dt) : { dt, coarse: false }; if (!P) return false; // (other players' crews: less often far away, not at all unseen)
  const c = ac.ctl, steer = ac.isCar && ac.steerAngle ? ac.steerAngle() * 2.6 : ac.crewSteer ?? 0;
  for (const q of built.crew) { if (!q.root.visible || q.off) continue; const r = q.rig; r.rig.coarse = P.coarse; if (r.update({ pitch: c.pitch, roll: c.roll, yaw: c.yaw, throttle: c.throttle, steer, gf: crewForce(r, gW), ...(q.ctl === 'bars' ? riding(built, ac, q) : null) }, P.dt)) moving = true; }
  return moving;
}
const _inv = new THREE.Matrix4(), _at = new THREE.Matrix4();
// a rider's part in it: hands on the grips (rig space), the extra lean into a turn, the tuck at speed, a foot down when stopped
function riding(built, ac, q) {
  const b = ac.bike, out = { lean: 0, bikeLean: 0, tuck: 0, foot: 0, shift: 0, hands: null };
  if (b) { out.bikeLean = b.lean; out.lean = clamp(b.lean * 0.5, -0.45, 0.45); out.tuck = b.tuck; out.shift = b.shift || 0; out.foot = ac.onGround ? 1 - clamp((Math.abs(ac.groundSpeed) - 0.4) / 1.2, 0, 1) : 0; }
  if (!q.grips.length) return out; _inv.copy(q.root.matrix).invert();
  out.hands = q.grips.map(({ node, p }) => (!built.off.has(built.parts[node]) && built.craft.at(node, _at) ? p.clone().applyMatrix4(_at).applyMatrix4(_inv) : null)); return out; // ([left, right]; null for a grip no longer on this vehicle, its fork broken off: that hand lets go)
}
