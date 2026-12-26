// Who is aboard a vehicle and at its controls, and how much of it shows from how far: its small pieces go beyond a distance (built.js: rows of the renderer's
// table), its people too, and they are posed no more often than anyone could tell. How light each is drawn: kern/folk/show.h, by its size on the screen.
// (the JavaScript that kern/aboard.h was ported from, as it was: tools/test/aboardk.js. sit: a frame of one of them, which was crew.js Crew.step)
import * as THREE from 'three';
import { folk } from '../../../src/crew.js';
export const TOLD = new WeakMap(); // (what each was last told: rig.h step's numbers)
export function sit(who, c, dt, coarse = false) {
  const E = folk(); E.areset(); const at = E.aalloc(33 * 8) >>> 0, d = new Float64Array(E.memory.buffer, at, 33), i = d.subarray(3), h = c.hands, g = c.gf; d.fill(0); d[0] = who.p; d[1] = dt || 0; d[2] = coarse ? 1 : 0;
  i[0] = c.pitch || 0; i[1] = c.roll || 0; i[2] = c.yaw || 0; i[3] = c.throttle ?? 0.4; i[4] = c.steer || 0; i[5] = c.lean || 0; i[6] = c.tuck || 0; i[7] = c.foot || 0; i[8] = c.bikeLean || 0; i[9] = c.shift || 0; i[10] = g ? 1 : 0; if (g) { i[11] = g.x; i[12] = g.y; i[13] = g.z; }
  i[14] = h ? 1 : 0; if (h) for (let k = 0; k < 2; k++) { const a = h[k]; i[15 + k] = a ? 1 : 0; if (a) { i[17 + k * 3] = a.x; i[18 + k * 3] = a.y; i[19 + k * 3] = a.z; } } TOLD.set(who, [dt || 0, coarse ? 1 : 0, ...i.subarray(0, 23)]); E.fkSit(at, 1); return !!(new Float64Array(E.memory.buffer, at, 33)[26] & 1);
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// The view they are judged against (main.js, each frame): the drawing buffer's height in pixels and the quality tier.
const VIEW = { h: 800, low: false };
export function setCrewView(h, tier) { VIEW.h = h || 800; VIEW.low = tier === 'low'; }
// how many pixels a metre is, a metre off, in this camera; how many of them a lighter figure's surface may be out by
export const pixels = (camera) => VIEW.h * (camera.zoom || 1) / (2 * Math.tan(camera.fov * Math.PI / 360));
export const crewPx = () => (VIEW.low ? 1.5 : 1);
// Posing (crewDetail({ pose: true }): other players' vehicles, and ours in flight), from the camera of the frame before: a vehicle off screen, or past where its people are hidden, isn't
// posed at all (the pose waits where it was; margins all round, so it's posed again before it can be seen); one whose people are small on screen (under POSE_FAR.px pixels a metre, a person
// under about 40 px tall; on Low under 40 px a metre, about 70 px tall) is posed POSE_FAR.hz times a second, each time with all the time since the last, and without the arms' search for their
// most comfortable angles (the hands stay exactly on the controls); otherwise POSE_NEAR.hz times a second. Only our own cockpit views pose every frame: the hands on the controls fill the view there.
const POSE_FAR = { px: 25, low: 40, hz: 5 }, POSE_NEAR = { hz: 20 };
const _frus = new THREE.Frustum(), _pm = new THREE.Matrix4(), _poseSph = new THREE.Sphere();
export class Aboard {
  // built: the vehicle; radius: half its box's diagonal
  constructor(built, radius) { this.built = built; this.far = 40 + radius * 1.2; this.radius = radius; this.on = true; this._p = V(); this.poseLod = this.own = false; this.cam = null; this.poseDt = 0; }
  // this frame: { dt } to pose with (the time since the last pose), or null to leave them be; coarse: skip the arms' search
  crewPose(dt) {
    this.poseDt += dt;
    const cam = this.cam, out = { dt: this.poseDt, coarse: false };
    if (!cam?.isPerspectiveCamera) { this.poseDt = 0; return out; }
    const at = this._p.setFromMatrixPosition(this.built.root.matrixWorld), d = at.distanceTo(cam.position);
    if (d * (cam.zoom ? 1 / cam.zoom : 1) * (cam.fov / 50) > this.far * 1.25) return null; // (hidden: update() shows them from far * 0.9)
    _frus.setFromProjectionMatrix(_pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    if (!_frus.intersectsSphere(_poseSph.set(at, this.radius * 1.3 + 4))) return null;
    const pxPerM = pixels(cam) / Math.max(d - this.radius, 0.1);
    if (this.own && cam.userData.cockpit) { this.poseDt = 0; return out; }
    const far = pxPerM < (VIEW.low ? POSE_FAR.low : POSE_FAR.px);
    if (this.poseDt < 1 / (far ? POSE_FAR : POSE_NEAR).hz) return null;
    out.coarse = far; this.poseDt = 0; return out;
  }
  // pose: its people posed less often far away, not at all unseen; own: the player's vehicle, whose people are whole in its cockpit views
  crewDetail({ pose = true, own = false } = {}) { this.poseLod = pose; this.own = own; }
  // its people as they sit, roughly (their lightest level): [{ p: 9 numbers a triangle }] in the world, for a shadow on the floor
  *shapes() { this.built.root.updateMatrixWorld(true); for (const c of this.built.crew) if (this.on && c.root.visible) yield { p: c.who.triangles(4, c.root.matrixWorld) }; }
  // a frame drawn: what shows from here
  update(camera) {
    if (camera.isPerspectiveCamera) this.cam = camera;
    const d = this._p.setFromMatrixPosition(this.built.root.matrixWorld).distanceTo(camera.position) * (camera.zoom ? 1 / camera.zoom : 1) * (camera.fov ? camera.fov / 50 : 1), on = this.on ? d < this.far * 1.1 : d < this.far * 0.9;
    if (on !== this.on) { this.on = on; this.built.craft.near(on); for (const q of this.built.solos) if (q.near) q.seen = on; }
  }
  // its people for the screen (crew.js Shown), once update() has run
  people(camera, shown) { for (let o = this.built.root; shown && o; o = o.parent) shown = o.visible; const all = this.own && !!camera.userData.cockpit; return this.built.crew.map((c) => ({ crew: c.who, on: shown && this.on && c.root.visible, all })); }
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


// the people at the controls, a visual frame on (once the pieces they hold are where they should be): ac: whose numbers it flies by -> any of them moving
export function pose(built, ac, dt) {
  const A = built.aboard; if (!A) return false; let moving = false; const gW = specificForce(ac, dt), P = A.poseLod ? A.crewPose(dt) : { dt, coarse: false }; if (!P) return false; // (other players' crews: less often far away, not at all unseen)
  const c = ac.ctl, steer = ac.isCar && ac.steerAngle ? ac.steerAngle() * 2.6 : ac.crewSteer ?? 0;
  for (const q of built.crew) { if (!q.root.visible || q.off) continue; const r = q.who; if (sit(r, { pitch: c.pitch, roll: c.roll, yaw: c.yaw, throttle: c.throttle, steer, gf: crewForce(r, gW), ...(q.ctl === 'bars' ? riding(built, ac, q) : null) }, P.dt, P.coarse)) moving = true; }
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
